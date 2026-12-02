import uuid
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.enums import UserRole, SubscriptionTier
from app.schemas.forecast import ForecastResponse
from app.auth.dependencies import require_tier
from app.services.hierarchy_validator import HierarchyValidator
from app.ml.forecaster import ConsumptionForecaster
from app.ml.anomaly import AnomalyDetector

router = APIRouter(prefix="/api/forecast", tags=["ML & Forecasting"])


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
    result = ConsumptionForecaster.forecast(daily_totals, forecast_days=days)

    return ForecastResponse(
        meter_id=str(meter_id),
        forecast_days=days,
        forecast_type=result["forecast_type"],
        points=result["points"],
        model_info=result["model_info"],
    )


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
