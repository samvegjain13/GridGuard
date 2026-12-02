import uuid
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.building import Building
from app.models.floor import Floor
from app.models.appliance import Appliance
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.enums import UserRole, SubscriptionTier, MeterType
from app.schemas.analytics import (
    DailyConsumptionResponse,
    DailyConsumptionItem,
    HourlyConsumptionResponse,
    HourlyConsumptionItem,
    ApplianceBreakdownResponse,
    ApplianceBreakdownItem,
    BuildingComparisonResponse,
    BuildingComparisonItem,
    FloorHeatmapResponse,
    FloorHeatmapItem,
)
from app.auth.dependencies import get_current_user, require_tier
from app.services.hierarchy_validator import HierarchyValidator

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/consumption/daily", response_model=DailyConsumptionResponse)
async def get_daily_consumption(
    meter_id: uuid.UUID,
    days: int = Query(30, ge=1, le=90),
    current_user: User = Depends(get_current_user),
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
    readings = res.scalars().all()

    by_day = defaultdict(list)
    for r in readings:
        day_str = r.recorded_at.strftime("%Y-%m-%d")
        by_day[day_str].append(r)

    items = []
    total_kwh = 0.0
    for day_str in sorted(by_day.keys()):
        rows = by_day[day_str]
        day_kwh = round(sum(r.energy_kwh for r in rows), 2)
        avg_w = round(sum(r.avg_power_w for r in rows) / len(rows), 2)
        peak_w = round(max(r.max_power_w for r in rows), 2)
        total_kwh += day_kwh
        items.append(
            DailyConsumptionItem(
                date=day_str, energy_kwh=day_kwh, avg_power_w=avg_w, peak_power_w=peak_w
            )
        )

    return DailyConsumptionResponse(
        meter_id=str(meter_id), items=items, total_kwh=round(total_kwh, 2)
    )


@router.get("/consumption/hourly", response_model=HourlyConsumptionResponse)
async def get_hourly_consumption(
    meter_id: uuid.UUID,
    days_ago: int = Query(1, ge=0, le=89),
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    target_date = (datetime.now(timezone.utc) - timedelta(days=days_ago)).date()
    start_dt = datetime(target_date.year, target_date.month, target_date.day, tzinfo=timezone.utc)
    end_dt = start_dt + timedelta(days=1)

    res = await db.execute(
        select(PowerReading)
        .where(
            PowerReading.meter_id == meter_id,
            PowerReading.recorded_at >= start_dt,
            PowerReading.recorded_at < end_dt,
        )
        .order_by(PowerReading.recorded_at.asc())
    )
    readings = res.scalars().all()

    by_hour = defaultdict(list)
    for r in readings:
        by_hour[r.recorded_at.hour].append(r)

    items = []
    total_kwh = 0.0
    for hr in range(24):
        rows = by_hour.get(hr, [])
        if rows:
            hr_kwh = round(sum(r.energy_kwh for r in rows), 3)
            avg_w = round(sum(r.avg_power_w for r in rows) / len(rows), 2)
        else:
            hr_kwh = 0.0
            avg_w = 0.0
        total_kwh += hr_kwh
        items.append(HourlyConsumptionItem(hour=hr, energy_kwh=hr_kwh, avg_power_w=avg_w))

    return HourlyConsumptionResponse(
        meter_id=str(meter_id),
        date=target_date.isoformat(),
        items=items,
        total_kwh=round(total_kwh, 2),
    )


@router.get("/appliance-breakdown", response_model=ApplianceBreakdownResponse)
async def get_appliance_breakdown(
    building_id: uuid.UUID,
    days: int = Query(30, ge=1, le=90),
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    """
    Zero double-counting:
    - Total building energy comes strictly from the MAIN meter.
    - Appliance meters are expressed as percentages of the MAIN meter total.
    - Unmonitored remainder = main_total - sum(appliances), clamped >= 0.
    """
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, building_id)

    since = datetime.now(timezone.utc) - timedelta(days=days)

    meters_res = await db.execute(select(Meter).where(Meter.building_id == building_id))
    meters = meters_res.scalars().all()

    main_meter = next((m for m in meters if m.meter_type == MeterType.MAIN), None)
    if not main_meter:
        raise HTTPException(status_code=404, detail="Main meter not found for building.")

    main_res = await db.execute(
        select(PowerReading).where(
            PowerReading.meter_id == main_meter.id, PowerReading.recorded_at >= since
        )
    )
    main_total_kwh = round(sum(r.energy_kwh for r in main_res.scalars().all()), 2)

    app_meters = [m for m in meters if m.meter_type == MeterType.APPLIANCE and m.appliance_id]
    app_res = await db.execute(select(Appliance).where(Appliance.building_id == building_id))
    appliances = {a.id: a for a in app_res.scalars().all()}

    items = []
    monitored_total = 0.0
    for am in app_meters:
        app_obj = appliances.get(am.appliance_id)
        if not app_obj:
            continue
        r_res = await db.execute(
            select(PowerReading).where(
                PowerReading.meter_id == am.id, PowerReading.recorded_at >= since
            )
        )
        app_kwh = round(sum(r.energy_kwh for r in r_res.scalars().all()), 2)
        monitored_total += app_kwh
        pct = round((app_kwh / main_total_kwh) * 100.0, 1) if main_total_kwh > 0 else 0.0
        items.append(
            ApplianceBreakdownItem(
                appliance_id=str(app_obj.id),
                appliance_name=app_obj.name,
                category=app_obj.category,
                energy_kwh=app_kwh,
                percentage=pct,
            )
        )

    items.sort(key=lambda x: x.energy_kwh, reverse=True)
    unmonitored_kwh = round(max(0.0, main_total_kwh - monitored_total), 2)
    unmonitored_pct = (
        round((unmonitored_kwh / main_total_kwh) * 100.0, 1) if main_total_kwh > 0 else 0.0
    )

    return ApplianceBreakdownResponse(
        main_meter_id=str(main_meter.id),
        main_total_kwh=main_total_kwh,
        monitored_total_kwh=round(monitored_total, 2),
        unmonitored_kwh=unmonitored_kwh,
        unmonitored_percentage=unmonitored_pct,
        items=items,
    )


@router.get("/building-comparison", response_model=BuildingComparisonResponse)
async def get_building_comparison(
    days: int = Query(30, ge=1, le=90),
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.org_id:
        raise HTTPException(status_code=400, detail="User is not attached to an enterprise organization.")

    since = datetime.now(timezone.utc) - timedelta(days=days)
    blds_res = await db.execute(select(Building).where(Building.org_id == current_user.org_id))
    buildings = blds_res.scalars().all()

    items = []
    for b in buildings:
        m_res = await db.execute(
            select(Meter).where(Meter.building_id == b.id, Meter.meter_type == MeterType.MAIN)
        )
        main_m = m_res.scalar_one_or_none()
        if not main_m:
            continue

        r_res = await db.execute(
            select(PowerReading).where(
                PowerReading.meter_id == main_m.id, PowerReading.recorded_at >= since
            )
        )
        readings = r_res.scalars().all()
        total_kwh = round(sum(r.energy_kwh for r in readings), 2)
        peak_kw = round(max((r.max_power_w for r in readings), default=0.0) / 1000.0, 2)
        area = b.area_sqm or 1000.0
        kwh_per_sqm = round(total_kwh / area, 2)

        items.append(
            BuildingComparisonItem(
                building_id=str(b.id),
                building_name=b.name,
                total_energy_kwh=total_kwh,
                area_sqm=area,
                kwh_per_sqm=kwh_per_sqm,
                peak_power_kw=peak_kw,
            )
        )

    return BuildingComparisonResponse(org_id=str(current_user.org_id), items=items)


@router.get("/floor-heatmap", response_model=FloorHeatmapResponse)
async def get_floor_heatmap(
    building_id: uuid.UUID,
    days_ago: int = Query(1, ge=0, le=89),
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, building_id)

    target_date = (datetime.now(timezone.utc) - timedelta(days=days_ago)).date()
    start_dt = datetime(target_date.year, target_date.month, target_date.day, tzinfo=timezone.utc)
    end_dt = start_dt + timedelta(days=1)

    floors_res = await db.execute(
        select(Floor).where(Floor.building_id == building_id).order_by(Floor.floor_number)
    )
    floors = floors_res.scalars().all()

    items = []
    max_kw_global = 0.0
    raw_entries = []

    for flr in floors:
        m_res = await db.execute(
            select(Meter).where(
                Meter.building_id == building_id,
                Meter.floor_id == flr.id,
                Meter.meter_type == MeterType.FLOOR,
            )
        )
        f_meter = m_res.scalar_one_or_none()
        if not f_meter:
            continue

        r_res = await db.execute(
            select(PowerReading).where(
                PowerReading.meter_id == f_meter.id,
                PowerReading.recorded_at >= start_dt,
                PowerReading.recorded_at < end_dt,
            )
        )
        by_hour = defaultdict(list)
        for r in r_res.scalars().all():
            by_hour[r.recorded_at.hour].append(r.avg_power_w)

        for hr in range(24):
            vals = by_hour.get(hr, [0.0])
            avg_kw = round((sum(vals) / len(vals)) / 1000.0, 2)
            if avg_kw > max_kw_global:
                max_kw_global = avg_kw
            raw_entries.append((flr, hr, avg_kw))

    for flr, hr, avg_kw in raw_entries:
        intensity = round(avg_kw / max_kw_global, 2) if max_kw_global > 0 else 0.0
        items.append(
            FloorHeatmapItem(
                floor_id=str(flr.id),
                floor_number=flr.floor_number,
                label=flr.label or f"Floor {flr.floor_number}",
                hour=hr,
                avg_power_kw=avg_kw,
                intensity=intensity,
            )
        )

    return FloorHeatmapResponse(
        building_id=str(building_id), date=target_date.isoformat(), items=items
    )
