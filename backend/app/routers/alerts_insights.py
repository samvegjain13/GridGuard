import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.alert import Alert
from app.models.meter import Meter
from app.models.appliance import Appliance
from app.models.power_reading import PowerReading
from app.models.room import Room
from app.models.enums import SubscriptionTier, MeterType, UserRole
from app.schemas.alerts import AlertResponse, AlertListResponse, AlertMarkReadResponse
from app.services.hierarchy_validator import HierarchyValidator
from app.schemas.insights import (
    BillEstimateResponse,
    OptimizationResponse,
    OptimizationSuggestion,
    BenchmarkResponse,
    BuildingBenchmarkItem,
    BudgetResponse,
    BudgetUpdateRequest,
    GhostResponse,
    EnergyScoreResponse,
    ApplianceHealthResponse,
)
from app.models.building import Building
from app.models.budget_setting import BudgetSetting
from app.services.ghost_detector import GhostConsumptionDetector
from app.services.energy_score import EnergyScoreService
from app.services.appliance_health import ApplianceHealthService
from app.services.org_reports import OrgReportsService
from app.services.fingerprint import FingerprintService
from app.auth.dependencies import get_current_user, require_tier

router = APIRouter(tags=["Alerts & Insights"])


@router.get("/api/alerts", response_model=AlertListResponse)
async def list_alerts(
    severity: str | None = None,
    unread_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    filters = [Alert.user_id == current_user.id]
    if severity:
        filters.append(Alert.severity == severity)
    if unread_only:
        filters.append(Alert.is_read == False)

    res = await db.execute(
        select(Alert).where(*filters).order_by(Alert.created_at.desc()).limit(100)
    )
    alerts = res.scalars().all()
    unread = sum(1 for a in alerts if not a.is_read)

    # Entity consistency: ghost-power alerts carry the appliance name from
    # creation time. Resolve each alert's appliance name through the CURRENT
    # catalog (meter -> appliance) so renamed appliances never surface under
    # an old identity.
    current_names: dict[uuid.UUID, str] = {}
    meter_ids = {a.meter_id for a in alerts if a.meter_id}
    if meter_ids:
        meter_rows = await db.execute(select(Meter).where(Meter.id.in_(meter_ids)))
        meter_to_appliance = {m.id: m.appliance_id for m in meter_rows.scalars().all()}
        appliance_ids = {aid for aid in meter_to_appliance.values() if aid}
        if appliance_ids:
            app_rows = await db.execute(select(Appliance).where(Appliance.id.in_(appliance_ids)))
            id_to_name = {a.id: a.name for a in app_rows.scalars().all()}
            for a in alerts:
                if not a.meter_id:
                    continue
                aid = meter_to_appliance.get(a.meter_id)
                if aid and aid in id_to_name:
                    current_names[a.meter_id] = id_to_name[aid]

    items = []
    for a in alerts:
        item = AlertResponse.model_validate(a)
        if a.meter_id and a.meter_id in current_names:
            meta = dict(item.metadata_json or {})
            if meta.get("appliance_name"):
                meta["appliance_name"] = current_names[a.meter_id]
            item.metadata_json = meta
        items.append(item)

    return AlertListResponse(
        items=items,
        unread_count=unread,
        total=len(alerts),
    )


@router.put("/api/alerts/{alert_id}/read", response_model=AlertMarkReadResponse)
async def mark_alert_read(
    alert_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    alert = await db.get(Alert, alert_id)
    if not alert or alert.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Alert not found.")
    alert.is_read = True
    await db.commit()
    return AlertMarkReadResponse(success=True, id=alert.id, is_read=True)


@router.get("/api/insights/bill-estimate", response_model=BillEstimateResponse)
async def get_bill_estimate(
    meter_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    cycle_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    days_elapsed = max(1, (now - cycle_start).days + 1)
    days_in_month = 30
    days_remaining = max(0, days_in_month - days_elapsed)

    res = await db.execute(
        select(PowerReading).where(
            PowerReading.meter_id == meter_id, PowerReading.recorded_at >= cycle_start
        )
    )
    readings = res.scalars().all()
    current_kwh = round(sum(r.energy_kwh for r in readings), 2)
    daily_rate = current_kwh / days_elapsed
    projected_kwh = round(current_kwh + (daily_rate * days_remaining), 2)

    # Indian domestic slab tariff simulation (₹6.50 / kWh avg blended)
    tariff_rate = 6.50 if projected_kwh < 300 else 7.80
    current_cost = round(current_kwh * tariff_rate, 2)
    projected_cost = round(projected_kwh * tariff_rate, 2)
    slab = "200–400 kWh Tier (₹6.50/unit)" if projected_kwh < 300 else ">400 kWh Tier (₹7.80/unit)"

    return BillEstimateResponse(
        meter_id=str(meter_id),
        billing_cycle_start=cycle_start.strftime("%Y-%m-%d"),
        billing_cycle_end=(cycle_start + timedelta(days=29)).strftime("%Y-%m-%d"),
        days_elapsed=days_elapsed,
        days_remaining=days_remaining,
        current_kwh=current_kwh,
        projected_kwh=projected_kwh,
        current_cost_inr=current_cost,
        projected_cost_inr=projected_cost,
        tariff_slab=slab,
        bill_spike_detected=(projected_kwh > 350),
        confidence_pct=88.5,
    )


@router.get("/api/insights/budget", response_model=BudgetResponse)
async def get_budget(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the current user's monthly electricity budget (₹), if set."""
    row = await db.get(BudgetSetting, current_user.id)
    return BudgetResponse(monthly_budget_inr=row.monthly_budget_inr if row else None)


@router.put("/api/insights/budget", response_model=BudgetResponse)
async def set_budget(
    payload: BudgetUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create or update the current user's monthly electricity budget (₹)."""
    row = await db.get(BudgetSetting, current_user.id)
    if row:
        row.monthly_budget_inr = payload.monthly_budget_inr
    else:
        row = BudgetSetting(user_id=current_user.id, monthly_budget_inr=payload.monthly_budget_inr)
        db.add(row)
    await db.commit()
    return BudgetResponse(monthly_budget_inr=row.monthly_budget_inr)


@router.get("/api/insights/ghost", response_model=GhostResponse)
async def get_ghost_consumption(
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    """
    Ghost power: appliances drawing electricity in rooms that have been empty
    for a while (per presence sensors). Also raises one open alert per finding.
    """
    result = await GhostConsumptionDetector.scan(db, current_user)
    return GhostResponse(**result)


@router.get("/api/insights/energy-score", response_model=EnergyScoreResponse)
async def get_energy_score(
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    """
    Composite 0-100 score per building: EUI efficiency (50) + stability (25)
    + load factor (25). Normalized by floor area so different facilities
    compare fairly. Includes each building's biggest improvement lever.
    """
    return await EnergyScoreService.compute(db, current_user)


@router.get("/api/insights/appliance-health", response_model=ApplianceHealthResponse)
async def get_appliance_health(
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    """
    Gradual-drift detection: a 28-day linear trend per appliance meter.
    'drifting up' sustained over several weeks usually points at maintenance
    or a setting change — hypotheses are suggestions, not diagnoses.
    """
    return await ApplianceHealthService.scan(db, current_user)


@router.get("/api/insights/fingerprint")
async def get_energy_fingerprint(
    meter_id: uuid.UUID,
    days_ago: int = Query(1, ge=0, le=27),
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    """
    Energy Fingerprint: a 24-hour consumption profile learned from the last
    28 days of this meter's own data. The requested day is scored against it
    hour by hour (z-scores) — unusual means unusual for THIS meter.
    """
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)

    result = await FingerprintService.compute(db, meter_id, days_ago)
    result["meter_id"] = str(meter_id)
    result["meter_label"] = meter.label
    return result


@router.get("/api/reports/organization")
async def get_organization_reports(
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    """
    Live organizational reports, generated from the last 30 days of metered
    data: energy & emissions summary, building benchmark standings and a
    peak-demand / anomaly audit.
    """
    return await OrgReportsService.compute(db, current_user)


@router.get("/api/insights/optimization", response_model=OptimizationResponse)
async def get_optimization_insights(
    current_user: User = Depends(require_tier(SubscriptionTier.PRO)),
    db: AsyncSession = Depends(get_db),
):
    """
    Evaluates potential avoidable consumption from the meter's REAL ghost-power
    and wastage alerts (the same records that drive the Alerts page) — grouped
    per appliance, no hardcoded fixtures.
    """
    alerts_res = await db.execute(
        select(Alert).where(Alert.user_id == current_user.id, Alert.alert_type == "wastage")
    )
    wastage_alerts = alerts_res.scalars().all()

    # Group the real wastage alerts per METER (the entity), resolving the
    # current appliance/room identity from the catalog afterwards. Each alert
    # carries its ghost-power metadata (power_w, vacancy, potential savings).
    grouped: dict[tuple[str, str], dict] = {}
    appliance_category: dict[str, str] = {}
    for alert in wastage_alerts:
        meta = alert.metadata_json or {}
        name = meta.get("appliance_name") or alert.title
        room = meta.get("room_name", "—")
        meter_key = str(alert.meter_id) if alert.meter_id else f"{name}|{room}"
        key = (meter_key,)
        entry = grouped.setdefault(key, {
            "kwh": 0.0, "inr": 0.0, "power_w": 0.0,
            "vacancy_minutes": 0, "events": 0, "meter_id": alert.meter_id,
        })
        entry["kwh"] += float(meta.get("potential_kwh", 0.0))
        entry["inr"] += float(meta.get("potential_inr", 0.0))
        entry["power_w"] = max(entry["power_w"], float(meta.get("power_w", 0.0)))
        entry["vacancy_minutes"] = max(entry["vacancy_minutes"], int(meta.get("vacancy_minutes", 0)))
        entry["events"] += 1
        if alert.meter_id:
            appliance_category.setdefault(str(alert.meter_id), "")

    # Appliance categories from the DB (meters join appliances 1:1)
    if grouped:
        org_building_ids = (
            await db.execute(select(Building.id).where(Building.org_id == current_user.org_id))
        ).scalars().all() if current_user.org_id else []
        if org_building_ids:
            meter_rows = await db.execute(
                select(Meter).where(
                    Meter.building_id.in_(org_building_ids),
                    Meter.appliance_id.isnot(None),
                )
            )
            meter_to_appliance = {m.id: m.appliance_id for m in meter_rows.scalars().all()}
            if meter_to_appliance:
                app_rows = await db.execute(
                    select(Appliance).where(Appliance.id.in_(set(meter_to_appliance.values())))
                )
                id_to_category = {a.id: (a.category or "appliance") for a in app_rows.scalars().all()}
                for key, entry in grouped.items():
                    if entry["meter_id"]:
                        aid = meter_to_appliance.get(entry["meter_id"])
                        if aid and aid in id_to_category:
                            entry["category"] = id_to_category[aid] or "appliance"

    # Appliance categories from the DB (meters join appliances 1:1)
    if grouped:
        org_building_ids = (
            await db.execute(select(Building.id).where(Building.org_id == current_user.org_id))
        ).scalars().all() if current_user.org_id else []
        if org_building_ids:
            meter_rows = await db.execute(
                select(Meter).where(
                    Meter.building_id.in_(org_building_ids),
                    Meter.appliance_id.isnot(None),
                )
            )
            meter_to_appliance = {m.id: m.appliance_id for m in meter_rows.scalars().all()}
            if meter_to_appliance:
                app_rows = await db.execute(
                    select(Appliance).where(Appliance.id.in_(set(meter_to_appliance.values())))
                )
                id_to_appliance = {a.id: a for a in app_rows.scalars().all()}
                for key, entry in grouped.items():
                    if entry["meter_id"]:
                        aid = meter_to_appliance.get(entry["meter_id"])
                        if aid and aid in id_to_appliance:
                            entry["category"] = id_to_appliance[aid].category or "appliance"

    suggestions = []
    for key, entry in grouped.items():
        kwh, inr = entry["kwh"], entry["inr"]
        if kwh <= 0:
            continue
        # Resolve the CURRENT identity from the catalog: old alerts may carry
        # pre-rename appliance/room names — the DB is the source of truth.
        current_name, current_room, category = "(unknown meter)", "—", "appliance"
        if entry["meter_id"]:
            m_row = await db.get(Meter, entry["meter_id"])
            if m_row:
                a_row = await db.get(Appliance, m_row.appliance_id) if m_row.appliance_id else None
                if a_row:
                    current_name = a_row.name
                    category = a_row.category or category
                if m_row.room_id:
                    room_row = await db.get(Room, m_row.room_id)
                    if room_row:
                        current_room = room_row.name
        if kwh < 0.5:
            continue  # stale/noise alerts below the materiality floor
        priority = "High" if inr >= 400 else ("Medium" if inr >= 120 else "Low")
        vacancy_hours = entry["vacancy_minutes"] / 60.0
        vacancy_txt = (
            f"the space has been empty for about {vacancy_hours:.0f} hours"
            if vacancy_hours >= 1
            else "the space was empty at the time"
        )
        suggestions.append(OptimizationSuggestion(
            category=category.capitalize(),
            appliance_name=current_name,
            room_name=current_room,
            potential_savings_kwh_month=round(kwh, 1),
            potential_savings_inr_month=round(inr, 1),
            recommendation=(
                f"Drawn while {vacancy_txt} — about {kwh:.1f} kWh "
                f"(₹{inr:.0f}) avoidable across {entry['events']} detected event"
                f"{'s' if entry['events'] != 1 else ''}. Schedule a smart-plug cutoff "
                f"or enable auto-off for this meter."
            ),
            priority=priority,
        ))
    suggestions.sort(key=lambda s: s.potential_savings_inr_month, reverse=True)

    total_kwh = sum(s.potential_savings_kwh_month for s in suggestions)
    total_inr = sum(s.potential_savings_inr_month for s in suggestions)
    waste_score = max(15, min(95, 100 - len(wastage_alerts) * 18))

    return OptimizationResponse(
        user_id=str(current_user.id),
        waste_score=waste_score,
        monthly_avoidable_kwh=round(total_kwh, 1),
        monthly_avoidable_inr=round(total_inr, 1),
        suggestions=suggestions,
    )


@router.get("/api/insights/benchmarks", response_model=BenchmarkResponse)
async def get_enterprise_benchmarks(
    current_user: User = Depends(require_tier(SubscriptionTier.ENTERPRISE)),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.org_id:
        raise HTTPException(status_code=400, detail="Organization required.")

    since = datetime.now(timezone.utc) - timedelta(days=30)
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
        total_kwh = sum(r.energy_kwh for r in r_res.scalars().all())
        area = b.area_sqm or 1000.0
        eui = round(total_kwh / area, 2)
        median = 15.0 if "Data" not in b.name else 25.0
        rating = "Top 25%" if eui < median * 0.9 else ("Average" if eui <= median * 1.15 else "Needs Optimization")
        carbon = round(total_kwh * 0.82, 1)  # India grid emission factor ~0.82 kg CO2/kWh

        items.append(
            BuildingBenchmarkItem(
                building_id=str(b.id),
                building_name=b.name,
                energy_intensity_kwh_sqm=eui,
                benchmark_median=median,
                performance_rating=rating,
                carbon_emissions_kg=carbon,
            )
        )

    return BenchmarkResponse(org_id=str(current_user.org_id), industry="IT & Commercial", items=items)
