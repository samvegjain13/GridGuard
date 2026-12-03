"""
Weather context for forecasting, powered by the free open-meteo APIs (no key).

- Geocoding:  https://geocoding-api.open-meteo.com/v1/search
- History:    https://archive-api.open-meteo.com/v1/archive   (daily mean temperature)
- Forecast:   https://api.open-meteo.com/v1/forecast          (daily mean temperature)

Every call degrades gracefully: any failure returns None and the forecaster
falls back to a temperature-free model.
"""

import asyncio
from datetime import date, datetime, timedelta

import httpx

_GEO_CACHE: dict[str, dict | None] = {}
_TEMP_CACHE: dict[str, list[float] | None] = {}
_CLIENT_TIMEOUT = 8.0


def city_from_address(address: str | None) -> str | None:
    """Pull the most likely city out of a free-form address string."""
    if not address:
        return None
    parts = [p.strip() for p in address.split(",") if p.strip()]
    if not parts:
        return None
    city = parts[-1]
    # Drop trailing postal codes ("Gurugram 122002" -> "Gurugram")
    words = [w for w in city.split() if not (w.isdigit() and len(w) in (5, 6))]
    city = " ".join(words).strip()
    return city or None


async def resolve_location(city: str) -> dict | None:
    """Geocode a city name -> {lat, lon}. Cached in-process."""
    key = city.strip().lower()
    if key in _GEO_CACHE:
        return _GEO_CACHE[key]
    try:
        async with httpx.AsyncClient(timeout=_CLIENT_TIMEOUT) as client:
            r = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": city, "count": 1, "language": "en", "format": "json"},
            )
            r.raise_for_status()
            results = r.json().get("results") or []
            if not results:
                _GEO_CACHE[key] = None
                return None
            hit = results[0]
            out = {"lat": hit["latitude"], "lon": hit["longitude"], "name": hit.get("name", city)}
            _GEO_CACHE[key] = out
            return out
    except Exception:
        _GEO_CACHE[key] = None
        return None


async def _daily_means(url: str, params: dict) -> list[float] | None:
    try:
        async with httpx.AsyncClient(timeout=_CLIENT_TIMEOUT) as client:
            r = await client.get(url, params=params)
            r.raise_for_status()
            daily = r.json().get("daily", {})
            temps = daily.get("temperature_2m_mean") or []
            temps = [t for t in temps if t is not None]
            return temps if len(temps) >= 7 else None
    except Exception:
        return None


async def history_temps(lat: float, lon: float, start: date, end: date) -> list[float] | None:
    """Archived daily mean temperatures for the training window."""
    cache_key = f"h:{lat}:{lon}:{start}:{end}"
    if cache_key in _TEMP_CACHE:
        return _TEMP_CACHE[cache_key]
    temps = await _daily_means(
        "https://archive-api.open-meteo.com/v1/archive",
        {
            "latitude": lat,
            "longitude": lon,
            "start_date": start.isoformat(),
            "end_date": min(end, date.today() - timedelta(days=2)).isoformat(),
            "daily": "temperature_2m_mean",
            "timezone": "auto",
        },
    )
    _TEMP_CACHE[cache_key] = temps
    return temps


async def forecast_temps(lat: float, lon: float, days: int) -> list[float] | None:
    """Forecast daily mean temperatures for the prediction horizon."""
    days = max(1, min(days, 16))  # open-meteo free tier cap
    cache_key = f"f:{lat}:{lon}:{days}"
    if cache_key in _TEMP_CACHE:
        return _TEMP_CACHE[cache_key]
    temps = await _daily_means(
        "https://api.open-meteo.com/v1/forecast",
        {
            "latitude": lat,
            "longitude": lon,
            "daily": "temperature_2m_mean",
            "forecast_days": days,
            "timezone": "auto",
        },
    )
    _TEMP_CACHE[cache_key] = temps
    return temps


async def building_weather_context(address: str | None, training_days: int, forecast_days: int) -> dict | None:
    """
    Full weather context for one forecast call:
    { city, history: [...], future: [...] } — or None if anything fails.
    """
    city = city_from_address(address)
    if not city:
        return None
    loc = await resolve_location(city)
    if not loc:
        return None

    end = date.today()
    start = end - timedelta(days=max(training_days, 30))
    history, future = await asyncio.gather(
        history_temps(loc["lat"], loc["lon"], start, end),
        forecast_temps(loc["lat"], loc["lon"], forecast_days),
    )
    if not history or not future:
        return None

    return {
        "city": loc.get("name") or city,
        "lat": loc["lat"],
        "lon": loc["lon"],
        "history": history,
        "future": future,
        "source": "open-meteo",
    }
