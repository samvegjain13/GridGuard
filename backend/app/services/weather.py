"""
Weather context for forecasting, powered by the free open-meteo APIs (no key).

- Geocoding:  https://geocoding-api.open-meteo.com/v1/search
- History:    https://archive-api.open-meteo.com/v1/archive   (daily mean temperature)
- Forecast:   https://api.open-meteo.com/v1/forecast          (daily mean temperature)

Replay weather: meters fed by imported datasets (BDG2) have the site's REAL
historical weather saved alongside the data (same calendar shift). That
co-occurring real weather is the honest regressor for those meters and takes
priority over open-meteo. Future temps for replayed meters use same-site
climatology (the same calendar days one year earlier in the record).

Every call degrades gracefully: any failure returns None and the forecaster
falls back to a temperature-free model.
"""

import asyncio
import json
from datetime import date, datetime, timedelta
from pathlib import Path

import httpx

WEATHER_REPLAY_DIR = Path(__file__).resolve().parents[2] / "data" / "weather_replay"

_GEO_CACHE: dict[str, dict | None] = {}
_TEMP_CACHE: dict[str, list[float] | None] = {}
_CLIENT_TIMEOUT = 8.0


def load_replay_weather(meter_id) -> dict | None:
    """The replayed real weather saved by a dataset importer, if any."""
    path = WEATHER_REPLAY_DIR / f"{meter_id}.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if data.get("daily") else None
    except Exception:
        return None


def replay_weather_context(
    replay: dict, series_dates: list[str], forecast_start: date, forecast_days: int
) -> dict | None:
    """
    Align replayed daily temperatures to the (complete-day) series dates and
    build forecast temperatures from same-site climatology: the same calendar
    days one year earlier in the replayed record.
    """
    daily = replay.get("daily") or {}
    if len(daily) < 30:
        return None

    values = [daily.get(d) for d in series_dates]
    known = [v for v in values if v is not None]
    if len(known) < max(30, int(0.9 * len(series_dates))):
        return None
    mean_v = sum(known) / len(known)
    history = [v if v is not None else round(mean_v, 2) for v in values]

    # Climatology lookup: (month, day) -> values across all replayed years.
    by_md: dict[tuple[int, int], list[float]] = {}
    for d, v in daily.items():
        try:
            dd = date.fromisoformat(d)
        except ValueError:
            continue
        by_md.setdefault((dd.month, dd.day), []).append(v)
    base_year = min(int(d[:4]) for d in daily)

    future = []
    for i in range(forecast_days):
        fdate = forecast_start + timedelta(days=i)
        # Same (month, day) in the replayed record's base year, with the
        # nearest calendar days as fallback (handles missing/Feb-29 edges).
        try:
            anchor = date(base_year, fdate.month, fdate.day)
        except ValueError:  # Feb 29
            anchor = date(base_year, 2, 28)
        got = None
        for delta in (0, 1, -1, 2, -2, 3, -3):
            cand = anchor + timedelta(days=delta)
            vals = by_md.get((cand.month, cand.day))
            if vals:
                got = sum(vals) / len(vals)
                break
        future.append(round(got, 2) if got is not None else round(mean_v, 2))

    return {
        "history": history,
        "future": future,
        "source": replay.get("source") or "replayed site weather",
        "forecast_source": replay.get("forecast_source") or "site climatology",
    }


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
