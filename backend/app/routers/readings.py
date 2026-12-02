import uuid
from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.database import get_db
from app.models.user import User
from app.models.meter import Meter
from app.models.occupancy_sensor import OccupancySensor
from app.models.power_reading import PowerReading
from app.models.occupancy_event import OccupancyEvent
from app.models.enums import UserRole, SubscriptionTier
from app.schemas.readings import (
    PowerReadingResponse,
    PowerReadingListResponse,
    OccupancyEventResponse,
)
from app.auth.dependencies import get_current_user, require_tier
from app.services.hierarchy_validator import HierarchyValidator

router = APIRouter(prefix="/api/readings", tags=["Readings"])


@router.get("/power/{meter_id}", response_model=PowerReadingListResponse)
async def get_power_readings(
    meter_id: uuid.UUID,
    start: datetime | None = None,
    end: datetime | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    filters = [PowerReading.meter_id == meter_id]
    if start:
        filters.append(PowerReading.recorded_at >= start)
    if end:
        filters.append(PowerReading.recorded_at <= end)

    total_res = await db.execute(select(func.count(PowerReading.id)).where(*filters))
    total = total_res.scalar() or 0

    query = (
        select(PowerReading)
        .where(*filters)
        .order_by(PowerReading.recorded_at.desc())
        .offset((page - 1) * size)
        .limit(size)
    )
    res = await db.execute(query)
    items = [PowerReadingResponse.model_validate(r) for r in res.scalars().all()]

    return PowerReadingListResponse(items=items, total=total, page=page, size=size)


@router.get("/power/{meter_id}/latest", response_model=PowerReadingResponse)
async def get_latest_power_reading(
    meter_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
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
        .order_by(PowerReading.recorded_at.desc())
        .limit(1)
    )
    reading = res.scalar_one_or_none()
    if not reading:
        raise HTTPException(status_code=404, detail="No readings available for this meter.")
    return PowerReadingResponse.model_validate(reading)


@router.get("/occupancy/{sensor_id}", response_model=List[OccupancyEventResponse])
async def get_occupancy_events(
    sensor_id: uuid.UUID,
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    sensor = await db.get(OccupancySensor, sensor_id)
    if not sensor:
        raise HTTPException(status_code=404, detail="Occupancy sensor not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, sensor.building_id)

    res = await db.execute(
        select(OccupancyEvent)
        .where(OccupancyEvent.sensor_id == sensor_id)
        .order_by(OccupancyEvent.recorded_at.desc())
        .limit(limit)
    )
    return [OccupancyEventResponse.model_validate(e) for e in res.scalars().all()]
