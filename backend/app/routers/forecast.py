import uuid
import logging
from datetime import date, datetime, timedelta, timezone
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict

import joblib
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.meter import Meter
from app.models.building import Building
from app.models.power_reading import PowerReading
from app.models.ml_model_meta import MLModelMeta
from app.models.enums import UserRole, SubscriptionTier, MLModelType, MLModelStatus
from app.schemas.forecast import ForecastResponse, HourlyForecastResponse
from app.auth.dependencies import require_tier
from app.services.hierarchy_validator import HierarchyValidator
from app.services.weather import (
    building_weather_context,
    load_replay_weather,
    replay_weather_context,
)
from app.ml.forecaster import ConsumptionForecaster
from app.ml.anomaly import AnomalyDetector
from app.ml.hourly_forecaster import HourlyConsumptionForecaster

logger = logging.getLogger("gridguard.forecast")

router = APIRouter(prefix="/api/forecast", tags=["ML & Forecasting"])

MODEL_DIR = Path("./data/ml_models")

# In-process response cache for the hourly forecast. The hourly series only
# changes when a new hour completes, so a response stays valid for its hour.
_HOURLY_RESPONSE_CACHE: Dict[tuple, Dict[str, Any]] = {}


async def _persist_sarimax(db: AsyncSession, meter_id: uuid.UUID, result: dict, training_rows: int) -> str | None:
    """Save the fitted SARIMAX artifact + upsert its MLModelMeta row."""
    try:
        MODEL_DIR.mkdir(parents=True, exist_ok=True)
        path = MODEL_DIR / f"sarimax_{meter_id}.joblib"
        joblib.dump(
            {
                "model_name": "sarimax_daily_consumption",
                "meter_id": str(meter_id),
                "trained_at": result["model_info"]["trained_at"],
                "training_rows": training_rows,
                "eval_metrics": result["model_info"]["eval_metrics"],
                "weather": result["model_info"].get("weather"),
                "note": "Params re-fit on each forecast call; artifact kept for audit and reload.",
            },
            path,
        )
        rel_path = str(path)

        meta = (
            await db.execute(
                select(MLModelMeta).where(MLModelMeta.model_name == "sarimax_daily_consumption")
            )
        ).scalar_one_or_none()
        if meta:
            meta.artifact_path = rel_path
            meta.eval_metrics = result["model_info"]["eval_metrics"]
            meta.training_rows = training_rows
            meta.trained_at = datetime.now(timezone.utc)
        else:
            db.add(
                MLModelMeta(
                    model_name="sarimax_daily_consumption",
                    model_version="1.1.0",
                    model_type=MLModelType.FORECASTING,
                    status=MLModelStatus.READY,
                    artifact_path=rel_path,
                    training_rows=training_rows,
                    eval_metrics=result["model_info"]["eval_metrics"],
                )
            )
        await db.commit()
        return rel_path
    except Exception as exc:
        logger.warning("Model persistence failed: %s", exc)
        await db.rollback()
        return None


@router.get("/consumption", response_model=ForecastResponse)
async def get_consumption_forecast(
    meter_id: uuid.UUID,
    days: int = Query(7, ge=1, le=30),
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    res = await db.execute(
        select(PowerReading)
        .where(PowerReading.meter_id == meter_id)
        .order_by(PowerReading.recorded_at.asc())
    )
    readings = res.scalars().all()

    by_day = defaultdict(float)
    for r in readings:
        by_day[r.recorded_at.strftime("%Y-%m-%d")] += r.energy_kwh

    daily_totals = [{"date": d, "energy_kwh": round(v, 3)} for d, v in sorted(by_day.items())]

    # ---- Weather context ----
    # 1) Replay weather (imported datasets): the site's REAL daily
    #    temperatures, shifted onto the demo calendar together with the meter
    #    data — the honest, co-occurring regressor. Future temps come from
    #    same-site climatology (same calendar days, previous year).
    # 2) Otherwise open-meteo (real forecast-site weather) for live meters.
    weather_ctx = None
    dates = [d["date"] for d in daily_totals]
    replay = load_replay_weather(meter_id)
    if replay and dates:
        today_key = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        # The forecaster drops today (partial) before modelling, so its first
        # forecast day is TODAY when today has (partial) data, otherwise the
        # day after the last recorded day.
        if today_key in dates:
            horizon_start = date.fromisoformat(today_key)
        else:
            horizon_start = date.fromisoformat(dates[-1]) + timedelta(days=1)
        weather_ctx = replay_weather_context(
            replay, dates, horizon_start, days
        )
    if weather_ctx is None:
        building = await db.get(Building, meter.building_id) if meter.building_id else None
        if building:
            try:
                weather_ctx = await building_weather_context(
                    building.address,
                    training_days=len(daily_totals),
                    forecast_days=days,
                )
            except Exception as exc:
                logger.warning("Weather context failed: %s", exc)

    temp_history = weather_ctx["history"] if weather_ctx else None
    temp_future = weather_ctx["future"] if weather_ctx else None

    result = ConsumptionForecaster.forecast(
        daily_totals,
        forecast_days=days,
        temp_history=temp_history,
        temp_future=temp_future,
    )

    model_info = result["model_info"]
    if weather_ctx:
        forecaster_weather = model_info.get("weather") or {}
        model_info["weather"] = {
            "enabled": (
                forecaster_weather.get("enabled")
                if forecaster_weather.get("enabled") is not None
                else result["forecast_type"].endswith("weather-aware")
            ),
            "city": weather_ctx.get("city"),
            "source": forecaster_weather.get("source") or weather_ctx.get("source"),
            "forecast_source": weather_ctx.get("forecast_source"),
            "regressor": forecaster_weather.get("regressor") or "daily mean temperature",
            # Why the temperature regressor was kept or rejected (holdout selection)
            "selected": forecaster_weather.get("selected"),
        }

    # Persist the fitted model + metadata when the ML path succeeded
    if "SARIMAX" in result["forecast_type"]:
        artifact = await _persist_sarimax(db, meter_id, result, len(daily_totals))
        if artifact:
            model_info["artifact"] = artifact

    return ForecastResponse(
        meter_id=str(meter_id),
        forecast_days=days,
        forecast_type=result["forecast_type"],
        points=result["points"],
        model_info=result["model_info"],
    )


@router.get("/hourly", response_model=HourlyForecastResponse)
async def get_hourly_forecast(
    meter_id: uuid.UUID,
    horizon_hours: int = Query(24, ge=6, le=48),
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    """
    Next-N-hours hourly consumption forecast, backtest-selected per meter
    (quantile gradient boosting vs seasonal hourly profile). Enterprise tier.
    """
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    # The hourly series only changes when a new hour completes, so a response
    # is cached until then (warm < 1s; cold re-runs the backtest).
    now_hour = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    cache_key = (str(meter_id), horizon_hours, now_hour.isoformat())
    cached = _HOURLY_RESPONSE_CACHE.get(cache_key)
    if cached is not None:
        return HourlyForecastResponse(**cached)

    # ---- Hourly energy aggregated in SQL (never pulls raw rows to Python) ----
    since = now_hour - timedelta(days=400)
    if settings.is_sqlite:
        hour_bucket = func.strftime("%Y-%m-%d %H:00:00", PowerReading.recorded_at)
    else:
        hour_bucket = func.date_trunc("hour", PowerReading.recorded_at)
    res = await db.execute(
        select(
            hour_bucket.label("hb"),
            func.sum(PowerReading.energy_kwh).label("kwh"),
        )
        .where(
            PowerReading.meter_id == meter_id,
            PowerReading.recorded_at >= since,
        )
        .group_by(hour_bucket)
        .order_by(hour_bucket)
    )
    hourly = [
        {"hour_start": f"{hb}+00:00", "energy_kwh": float(kwh or 0.0)}
        for hb, kwh in res.all()
        if hb is not None
    ]

    result = HourlyConsumptionForecaster.forecast(hourly, horizon_hours=horizon_hours)
    result["meter_id"] = str(meter_id)
    result["horizon_hours"] = horizon_hours

    model_info = result["model_info"]
    if "SARIMAX" not in result["forecast_type"] and "Gradient" not in result["forecast_type"]:
        pass  # profile/baseline winners carry no artifact
    else:
        artifact = await _persist_hourly(db, meter_id, result, model_info.get("training_rows", 0))
        if artifact:
            model_info["artifact"] = artifact

    _HOURLY_RESPONSE_CACHE[cache_key] = result
    if len(_HOURLY_RESPONSE_CACHE) > 128:
        _HOURLY_RESPONSE_CACHE.pop(next(iter(_HOURLY_RESPONSE_CACHE)))

    return HourlyForecastResponse(**result)


async def _persist_hourly(db: AsyncSession, meter_id: uuid.UUID, result: dict, training_rows: int) -> str | None:
    """Save the hourly model metadata + upsert its MLModelMeta row."""
    try:
        MODEL_DIR.mkdir(parents=True, exist_ok=True)
        path = MODEL_DIR / f"hourly_{meter_id}.joblib"
        joblib.dump(
            {
                "model_name": "hourly_consumption_ensemble",
                "meter_id": str(meter_id),
                "trained_at": result["model_info"]["trained_at"],
                "training_rows": training_rows,
                "eval_metrics": result["model_info"]["eval_metrics"],
                "note": "Backtest-selected hourly ensemble (quantile GBM vs seasonal profile); re-fit per request.",
            },
            path,
        )
        rel_path = str(path)

        meta = (
            await db.execute(
                select(MLModelMeta).where(MLModelMeta.model_name == "hourly_consumption_ensemble")
            )
        ).scalar_one_or_none()
        if meta:
            meta.artifact_path = rel_path
            meta.eval_metrics = result["model_info"]["eval_metrics"]
            meta.training_rows = training_rows
            meta.trained_at = datetime.now(timezone.utc)
        else:
            db.add(
                MLModelMeta(
                    model_name="hourly_consumption_ensemble",
                    model_version="1.0.0",
                    model_type=MLModelType.FORECASTING,
                    status=MLModelStatus.READY,
                    artifact_path=rel_path,
                    training_rows=training_rows,
                    eval_metrics=result["model_info"]["eval_metrics"],
                )
            )
        await db.commit()
        return rel_path
    except Exception as exc:
        logger.warning("Hourly model persistence failed: %s", exc)
        await db.rollback()
        return None


@router.get("/anomalies")
async def detect_ml_anomalies(
    meter_id: uuid.UUID,
    days: int = Query(14, ge=1, le=90),
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    since = datetime.now(timezone.utc) - timedelta(days=days)
    res = await db.execute(
        select(PowerReading)
        .where(PowerReading.meter_id == meter_id, PowerReading.recorded_at >= since)
        .order_by(PowerReading.recorded_at.asc())
    )
    rows = [
        {
            "timestamp": r.recorded_at.isoformat(),
            "energy_kwh": r.energy_kwh,
            "hour": r.recorded_at.hour,
        }
        for r in res.scalars().all()
    ]
    return AnomalyDetector.detect(rows)
