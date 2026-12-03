from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User
from app.models.enums import UserRole
from app.auth.dependencies import require_roles, get_current_user
from app.schemas.simulator import (
    SimulatorStatusResponse,
    AnomalyInjectionRequest,
    AnomalyInjectionResponse,
)
from app.simulator.engine import simulator_engine

router = APIRouter(prefix="/api/simulator", tags=["Simulator Control"])


@router.get("/status", response_model=SimulatorStatusResponse)
async def get_simulator_status(current_user: User = Depends(get_current_user)):
    # Data isolation: the polling fallback only exposes this org's meters.
    org_key = str(current_user.org_id) if current_user.org_id else None
    return SimulatorStatusResponse(**simulator_engine.get_status(org_id=org_key))


@router.post("/start", response_model=SimulatorStatusResponse)
async def start_simulator(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    await simulator_engine.start()
    return SimulatorStatusResponse(**simulator_engine.get_status())


@router.post("/pause", response_model=SimulatorStatusResponse)
async def pause_simulator(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    await simulator_engine.pause()
    return SimulatorStatusResponse(**simulator_engine.get_status())


@router.post("/resume", response_model=SimulatorStatusResponse)
async def resume_simulator(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    await simulator_engine.resume()
    return SimulatorStatusResponse(**simulator_engine.get_status())


@router.post("/stop", response_model=SimulatorStatusResponse)
async def stop_simulator(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    await simulator_engine.stop()
    return SimulatorStatusResponse(**simulator_engine.get_status())


@router.put("/speed", response_model=SimulatorStatusResponse)
async def set_simulator_speed(
    tick_seconds: int = Query(5, ge=1, le=60),
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    simulator_engine.set_speed(tick_seconds)
    return SimulatorStatusResponse(**simulator_engine.get_status())


@router.post("/inject-anomaly", response_model=AnomalyInjectionResponse)
async def inject_anomaly(
    payload: AnomalyInjectionRequest,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
):
    simulator_engine.inject_anomaly(
        meter_id=payload.meter_id,
        scenario=payload.scenario,
        duration_minutes=payload.duration_minutes,
        multiplier=payload.multiplier,
    )
    return AnomalyInjectionResponse(
        success=True,
        meter_id=payload.meter_id,
        scenario=payload.scenario,
        message=f"Simulated anomaly '{payload.scenario}' injected on meter {payload.meter_id} for {payload.duration_minutes} minutes.",
    )


@router.post("/ghost-demo", response_model=AnomalyInjectionResponse)
async def stage_ghost_demo(
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    """Deterministic demo: force one room vacant and leave its AC running.

    The next ghost scans (after WASTAGE_VACANCY_MINUTES of vacancy) will flag it.
    """
    from sqlalchemy import select
    from app.models.occupancy_sensor import OccupancySensor
    from app.models.appliance import Appliance
    from app.models.meter import Meter as MeterModel
    from app.models.enums import MeterType

    # Find appliance meters in rooms that have a presence sensor
    rows = (
        await db.execute(
            select(OccupancySensor, MeterModel, Appliance)
            .join(Appliance, Appliance.room_id == OccupancySensor.room_id)
            .join(MeterModel, MeterModel.appliance_id == Appliance.id)
            .where(
                MeterModel.meter_type == MeterType.APPLIANCE,
                Appliance.always_on == False,  # noqa: E712
            )
            .limit(100)
        )
    ).all()

    # Prefer the biggest non-always-on appliance (the AC)
    best = None
    for sensor, meter, appliance in rows:
        if best is None or appliance.rated_power_w > best[2].rated_power_w:
            best = (sensor, meter, appliance)
    if not best:
        return AnomalyInjectionResponse(success=False, meter_id="", scenario="vacant_wastage", message="No suitable appliance found.")

    sensor, meter, appliance = best
    # Force the room vacant from the next tick
    sensor.sim_config = {**(sensor.sim_config or {}), "force_state": "vacant"}
    db.add(sensor)
    await db.commit()

    # Leave the appliance running despite the vacancy
    simulator_engine.inject_anomaly(
        meter_id=str(meter.id),
        scenario="vacant_wastage",
        duration_minutes=120,
        multiplier=1.5,
    )
    return AnomalyInjectionResponse(
        success=True,
        meter_id=str(meter.id),
        scenario="vacant_wastage",
        message=(
            f"Staged ghost demo: {appliance.name} left running in {sensor.label}. "
            f"Its room is now forced vacant — the ghost scan will flag it after the minimum vacancy window."
        ),
    )
