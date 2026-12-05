"""
Ghost Consumption Detection.

Finds appliances that are drawing real power while their room is empty:
  - room presence sensor reports nobody inside (fresh reading required)
  - the room has been vacant for at least WASTAGE_VACANCY_MINUTES
  - the appliance is not always-on (fridges, routers, servers run day and night)
  - the appliance is drawing at least GHOST_MIN_WATTS right now

The result is "potential avoidable consumption" — never presented as confirmed
waste, per the product spec. Every detection also upserts a WASTAGE alert for
the user (one open alert per room+appliance, so ticks never spam).
"""

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.alert import Alert
from app.models.appliance import Appliance
from app.models.building import Building
from app.models.enums import AlertSeverity, AlertSource, AlertType
from app.models.meter import Meter
from app.models.occupancy_event import OccupancyEvent
from app.models.occupancy_sensor import OccupancySensor
from app.models.power_reading import PowerReading
from app.models.room import Room
from app.models.user import User
from app.models.enums import MeterType

# Below this the draw counts as normal standby, not ghost power.
GHOST_MIN_WATTS = 40.0
# Blended domestic slab, consistent with the bill estimator (<300 kWh tier).
TARIFF_INR_PER_KWH = 6.5
# A reading is "live" if it is newer than this.
READING_FRESH_SECONDS = 90


def _as_utc(dt: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _empty_result(now: datetime) -> dict:
    return {
        "scanned_sensors": 0,
        "vacant_rooms": 0,
        "items": [],
        "total_ghost_watts": 0.0,
        "total_potential_kwh": 0.0,
        "total_potential_inr": 0.0,
        "checked_at": now.isoformat(),
        "is_simulated": True,
        "disclaimer": (
            "Potential avoidable consumption, not confirmed wastage. Always-on "
            "appliances (fridges, routers, servers) are excluded."
        ),
    }


class GhostConsumptionDetector:
    """Rule-based occupancy × power correlation engine."""

    @staticmethod
    async def scan(db: AsyncSession, user: User) -> dict:
        now = datetime.now(timezone.utc)
        freshness_cutoff = now - timedelta(minutes=settings.SENSOR_FRESHNESS_MINUTES)
        reading_cutoff = now - timedelta(seconds=READING_FRESH_SECONDS)

        # 1. Buildings visible to this user's organization
        if not user.org_id:
            return _empty_result(now)
        blds = (
            await db.execute(select(Building).where(Building.org_id == user.org_id))
        ).scalars().all()
        if not blds:
            return _empty_result(now)
        building_ids = [b.id for b in blds]

        # 2. Active presence sensors in those buildings
        sensors = (
            await db.execute(
                select(OccupancySensor).where(
                    OccupancySensor.building_id.in_(building_ids),
                    OccupancySensor.is_active == True,  # noqa: E712
                )
            )
        ).scalars().all()
        if not sensors:
            return _empty_result(now)

        result = _empty_result(now)
        result["scanned_sensors"] = len(sensors)

        for sensor in sensors:
            # 3. Latest occupancy event — is the room empty?
            #    (sensor liveness comes from last_event_at, which the simulator
            #    heartbeats every tick; events are only written on state changes,
            #    so an old event does NOT mean a dead sensor)
            if sensor.last_event_at is None or _as_utc(sensor.last_event_at) < freshness_cutoff:
                continue  # stale sensor — do not judge the room
            latest_event = (
                await db.execute(
                    select(OccupancyEvent)
                    .where(OccupancyEvent.sensor_id == sensor.id)
                    .order_by(OccupancyEvent.recorded_at.desc())
                    .limit(1)
                )
            ).scalars().first()
            if not latest_event or latest_event.is_occupied:
                continue

            # 4. How long has the room been empty? (time since someone was last seen)
            last_occupied = (
                await db.execute(
                    select(OccupancyEvent)
                    .where(OccupancyEvent.sensor_id == sensor.id, OccupancyEvent.is_occupied == True)  # noqa: E712
                    .order_by(OccupancyEvent.recorded_at.desc())
                    .limit(1)
                )
            ).scalars().first()
            vacancy_start = _as_utc(last_occupied.recorded_at) if last_occupied else _as_utc(latest_event.recorded_at)
            vacancy_minutes = max(0.0, (now - vacancy_start).total_seconds() / 60.0)
            if vacancy_minutes < settings.WASTAGE_VACANCY_MINUTES:
                continue

            room = await db.get(Room, sensor.room_id)
            room_name = room.name if room else "Room"

            # 5. Appliance meters in this room that are drawing real power right now
            appliance_meters = (
                await db.execute(
                    select(Meter, Appliance)
                    .join(Appliance, Meter.appliance_id == Appliance.id)
                    .where(
                        Meter.room_id == sensor.room_id,
                        Meter.meter_type == MeterType.APPLIANCE,
                    )
                )
            ).all()

            for meter, appliance in appliance_meters:
                if appliance.always_on:
                    continue  # fridges and routers are allowed to run in empty rooms

                reading = (
                    await db.execute(
                        select(PowerReading)
                        .where(
                            PowerReading.meter_id == meter.id,
                            PowerReading.recorded_at >= reading_cutoff,
                        )
                        .order_by(PowerReading.recorded_at.desc())
                        .limit(1)
                    )
                ).scalars().first()
                if not reading:
                    continue
                power_w = float(reading.avg_power_w or 0.0)
                if power_w < GHOST_MIN_WATTS:
                    continue

                vacancy_hours = vacancy_minutes / 60.0
                potential_kwh = round((power_w / 1000.0) * vacancy_hours, 3)
                potential_inr = round(potential_kwh * TARIFF_INR_PER_KWH, 2)

                result["items"].append({
                    "room_name": room_name,
                    "appliance_name": appliance.name,
                    "meter_id": str(meter.id),
                    "sensor_id": str(sensor.id),
                    "power_w": round(power_w, 1),
                    "vacancy_minutes": round(vacancy_minutes),
                    "person_count": latest_event.person_count or 0,
                    "potential_kwh": potential_kwh,
                    "potential_inr": potential_inr,
                    "sensor_fresh": True,
                })
                result["total_ghost_watts"] += power_w
                result["total_potential_kwh"] += potential_kwh
                result["total_potential_inr"] += potential_inr

                # 6. Upsert one open alert per room+appliance — no spam on every scan
                await GhostConsumptionDetector._upsert_alert(
                    db, user, sensor, meter, room_name, appliance.name,
                    power_w, vacancy_minutes, potential_kwh, potential_inr, now,
                )

        result["total_ghost_watts"] = round(result["total_ghost_watts"], 1)
        result["total_potential_kwh"] = round(result["total_potential_kwh"], 2)
        result["total_potential_inr"] = round(result["total_potential_inr"], 2)
        result["vacant_rooms"] = len({i["room_name"] for i in result["items"]})
        return result

    @staticmethod
    async def _upsert_alert(
        db: AsyncSession,
        user: User,
        sensor: OccupancySensor,
        meter: Meter,
        room_name: str,
        appliance_name: str,
        power_w: float,
        vacancy_minutes: float,
        potential_kwh: float,
        potential_inr: float,
        now: datetime,
    ) -> None:
        existing = (
            await db.execute(
                select(Alert).where(
                    Alert.user_id == user.id,
                    Alert.alert_type == AlertType.WASTAGE,
                    Alert.sensor_id == sensor.id,
                    Alert.meter_id == meter.id,
                    Alert.is_read == False,  # noqa: E712
                )
            )
        ).scalars().first()

        message = (
            f"{appliance_name} is using about {power_w:.0f} W in {room_name}, "
            f"which has been empty for {vacancy_minutes:.0f} minutes. "
            f"Roughly {potential_kwh:.2f} kWh (₹{potential_inr:.0f}) may be avoidable."
        )
        meta = {
            "kind": "ghost_consumption",
            "room_name": room_name,
            "appliance_name": appliance_name,
            "power_w": power_w,
            "vacancy_minutes": round(vacancy_minutes),
            "potential_kwh": potential_kwh,
            "potential_inr": potential_inr,
        }

        if existing:
            existing.title = f"Ghost power: {appliance_name} in an empty {room_name}"
            existing.message = message
            existing.metadata_json = meta
            existing.created_at = now
        else:
            db.add(
                Alert(
                    user_id=user.id,
                    meter_id=meter.id,
                    sensor_id=sensor.id,
                    severity=AlertSeverity.WARNING,
                    alert_type=AlertType.WASTAGE,
                    source=AlertSource.RULE_ENGINE,
                    title=f"Ghost power: {appliance_name} in an empty {room_name}",
                    message=message,
                    is_simulated=True,
                    metadata_json=meta,
                )
            )
        await db.commit()
