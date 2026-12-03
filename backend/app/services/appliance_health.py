"""
Appliance Health Intelligence.

Watches each appliance meter's daily energy over a 28-day window and fits a
linear trend. Sustained gradual drift (up or down) is flagged early — before a
bill makes it obvious. Outputs are hypotheses about possible causes, never
confirmed diagnoses: electrical readings alone cannot confirm mechanical faults.
"""

from datetime import datetime, timedelta, timezone

import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.appliance import Appliance
from app.models.building import Building
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.enums import MeterType
from app.models.user import User

WINDOW_DAYS = 28
MIN_DAYS = 14
TARIFF_INR_PER_KWH = 6.5

# % change per week at which we flag
DRIFT_WATCH = 3.0
DRIFT_STRONG = 10.0

HYPOTHESES = [
    (("hvac", "ac", "cool", "chiller", "ahu", "vrv", "vrf"),
     "Possible causes to check: thermostat or setpoint change, clogged filters, low refrigerant."),
    (("fridge", "refrig", "freezer", "cold"),
     "Possible causes to check: door seal gap, thermostat setting, dusty condenser coils."),
    (("geyser", "heater", "water"),
     "Possible causes to check: scale build-up on the element, thermostat drift, longer heating cycles."),
    (("pump", "motor", "conveyor", "compressor"),
     "Possible causes to check: bearing wear, belt tension, blocked intake."),
]


def _hypothesis(name: str, category: str) -> str:
    blob = f"{name} {category}".lower()
    for keys, text in HYPOTHESES:
        if any(k in blob for k in keys):
            return text
    return "Possible causes to check: usage pattern change, ageing components, or a stuck control."


def _health(pct_per_week: float) -> str:
    if pct_per_week >= DRIFT_STRONG:
        return "drifting up"
    if pct_per_week >= DRIFT_WATCH:
        return "watch"
    if pct_per_week <= -DRIFT_STRONG:
        return "improving"
    if pct_per_week <= -DRIFT_WATCH:
        return "drifting down"
    return "healthy"


class ApplianceHealthService:
    @staticmethod
    async def scan(db: AsyncSession, user: User) -> dict:
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=WINDOW_DAYS)

        empty = {"items": [], "summary": {"healthy": 0, "watch": 0, "drifting_up": 0, "improving": 0},
                 "checked_at": now.isoformat(), "is_simulated": True,
                 "disclaimer": "Trend-based hypotheses, not confirmed diagnoses. Small changes within normal variation are not flagged."}

        if not user.org_id:
            return empty
        blds = (await db.execute(select(Building).where(Building.org_id == user.org_id))).scalars().all()
        if not blds:
            return empty
        building_ids = [b.id for b in blds]

        rows = (await db.execute(
            select(Meter, Appliance)
            .join(Appliance, Meter.appliance_id == Appliance.id)
            .where(
                Meter.building_id.in_(building_ids),
                Meter.meter_type == MeterType.APPLIANCE,
            )
        )).all()

        items = []
        summary = {"healthy": 0, "watch": 0, "drifting_up": 0, "improving": 0}

        for meter, appliance in rows:
            readings = (await db.execute(
                select(PowerReading.recorded_at, PowerReading.energy_kwh)
                .where(PowerReading.meter_id == meter.id, PowerReading.recorded_at >= since)
            )).all()

            daily: dict[str, float] = {}
            for r in readings:
                key = r[0].strftime("%Y-%m-%d")
                daily[key] = daily.get(key, 0.0) + float(r[1])

            if len(daily) < MIN_DAYS:
                continue

            values = np.array([daily[k] for k in sorted(daily)], dtype=float)
            mean = float(values.mean())
            if mean < 0.05:
                continue  # effectively off — nothing to trend

            x = np.arange(len(values), dtype=float)
            slope = float(np.polyfit(x, values, 1)[0])  # kWh per day
            pct_per_week = round(float(slope * 7 / mean * 100), 1)
            health = _health(pct_per_week)
            summary_key = ("drifting_up" if health == "drifting up"
                           else "improving" if health == "improving"
                           else "watch" if health == "watch"
                           else "drifting down" if health == "drifting down"
                           else "healthy")
            if health == "drifting down":
                summary["improving"] += 1
            elif health in summary:
                summary[health] += 1

            monthly_delta_kwh = round(slope * 30, 2)
            items.append({
                "appliance_name": appliance.name,
                "category": appliance.category,
                "meter_id": str(meter.id),
                "days_observed": len(daily),
                "avg_daily_kwh": round(mean, 2),
                "change_pct_per_week": pct_per_week,
                "health": health,
                "est_monthly_delta_kwh": monthly_delta_kwh,
                "est_monthly_delta_inr": round(abs(monthly_delta_kwh) * TARIFF_INR_PER_KWH, 0),
                "hypothesis": _hypothesis(appliance.name, appliance.category),
            })

        items.sort(key=lambda i: -abs(i["change_pct_per_week"]))
        return {"items": items, "summary": summary, "checked_at": now.isoformat(),
                "is_simulated": True, "disclaimer": empty["disclaimer"]}
