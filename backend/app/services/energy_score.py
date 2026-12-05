"""
Organization Energy Score.

A composite 0–100 score per building so dissimilar facilities can be compared
fairly. Components (weighted):

  - Efficiency (50 pts): area-normalized EUI vs the building's benchmark median.
  - Stability   (25 pts): open anomaly / wastage alerts on the building's meters.
  - Load factor (25 pts): average vs peak draw — steadier operation scores higher.

Ratings: >= 80 Leading · >= 60 Steady · >= 40 Improving · else Needs attention.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.alert import Alert
from app.models.building import Building
from app.models.enums import AlertType, MeterType
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.user import User

# Per-building-type 30-day kWh/m² medians, calibrated so a mixed portfolio
# spreads across performance bands instead of everything failing one shared
# office median. Ranges follow typical intensities for each facility class:
# Grade-A office ~15-25, R&D/lab ~40-60 (process loads), data center
# ~250-350 (always-on IT load). Name-based classification until a
# building_type column exists (demo portfolio: HQ office / R&D / data center).
EUI_BENCHMARK_OFFICE = 20.0
EUI_BENCHMARK_RND = 60.0
EUI_BENCHMARK_DATA = 350.0
ALERT_PENALTY_COUNT = 5.0     # alerts at which stability hits zero
LOAD_FACTOR_LOW = 0.15
LOAD_FACTOR_HIGH = 0.60


def benchmark_median_for(building_name: str) -> float:
    """30-day kWh/m² benchmark median for a building's facility class."""
    n = (building_name or "").lower()
    if "data" in n:
        return EUI_BENCHMARK_DATA
    if "r&d" in n or "lab" in n:
        return EUI_BENCHMARK_RND
    return EUI_BENCHMARK_OFFICE


def _clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, v))


def _rating(score: float) -> str:
    if score >= 80:
        return "Leading"
    if score >= 60:
        return "Steady"
    if score >= 40:
        return "Improving"
    return "Needs attention"


class EnergyScoreService:
    @staticmethod
    async def compute(db: AsyncSession, user: User) -> dict:
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=30)

        if not user.org_id:
            return {"items": [], "org_average": None, "best": None, "weakest": None,
                    "checked_at": now.isoformat(), "is_simulated": True,
                    "disclaimer": "No organization found for this account."}

        blds = (await db.execute(select(Building).where(Building.org_id == user.org_id))).scalars().all()
        if not blds:
            return {"items": [], "org_average": None, "best": None, "weakest": None,
                    "checked_at": now.isoformat(), "is_simulated": True,
                    "disclaimer": "No buildings registered yet."}

        building_ids = [b.id for b in blds]
        items = []

        for b in blds:
            meters = (await db.execute(
                select(Meter).where(Meter.building_id == b.id, Meter.meter_type == MeterType.MAIN)
            )).scalars().all()

            total_kwh = 0.0
            sum_w = 0.0
            max_w = 0.0
            samples = 0
            for m in meters:
                readings = (await db.execute(
                    select(PowerReading)
                    .where(PowerReading.meter_id == m.id, PowerReading.recorded_at >= since)
                )).scalars().all()
                for r in readings:
                    total_kwh += r.energy_kwh
                    sum_w += r.avg_power_w
                    max_w = max(max_w, r.max_power_w or 0.0)
                    samples += 1

            area = b.area_sqm or 1000.0
            eui = round(total_kwh / area, 2)
            benchmark = benchmark_median_for(b.name)

            # Efficiency: at/below benchmark → full 50; 1.6× benchmark → 0
            eui_ratio = eui / benchmark if benchmark else 0
            eui_score = round(50 * _clamp((1.6 - eui_ratio) / 0.8), 1)

            # Stability: open alerts on this building's meters (any type that matters)
            alert_count = 0
            for m in meters:
                alerts = (await db.execute(
                    select(Alert.id).where(
                        Alert.meter_id == m.id,
                        Alert.is_read == False,  # noqa: E712
                        Alert.created_at >= since,
                    )
                )).scalars().all()
                alert_count += len(alerts)
            stability_score = round(25 * _clamp(1 - alert_count / ALERT_PENALTY_COUNT), 1)

            # Load factor: steadier draw scores higher
            avg_w = (sum_w / samples) if samples else 0.0
            load_factor = (avg_w / max_w) if max_w > 0 else 0.0
            load_score = round(25 * _clamp((load_factor - LOAD_FACTOR_LOW) / (LOAD_FACTOR_HIGH - LOAD_FACTOR_LOW)), 1)

            score = round(min(100.0, eui_score + stability_score + load_score), 0)

            # Biggest lever for this building
            components = {"efficiency": eui_score, "stability": stability_score, "load factor": load_score}
            lever = min(components, key=components.get)
            lever_gap = round(50 - eui_score if lever == "efficiency" else
                              25 - stability_score if lever == "stability" else
                              25 - load_score, 1)

            items.append({
                "building_id": str(b.id),
                "building_name": b.name,
                "area_sqm": area,
                "total_kwh_30d": round(total_kwh, 1),
                "eui": eui,
                "eui_benchmark": benchmark,
                "eui_score": eui_score,
                "stability_score": stability_score,
                "open_alerts": alert_count,
                "load_factor": round(load_factor, 2),
                "load_score": load_score,
                "score": score,
                "rating": _rating(score),
                "biggest_lever": lever,
                "lever_points_available": lever_gap,
            })

        items.sort(key=lambda x: x["score"], reverse=True)
        org_average = round(sum(i["score"] for i in items) / len(items)) if items else None
        best = items[0] if items else None
        weakest = items[-1] if items else None

        return {
            "items": items,
            "org_average": org_average,
            "best": {"name": best["building_name"], "score": best["score"]} if best else None,
            "weakest": {
                "name": weakest["building_name"],
                "score": weakest["score"],
                "biggest_lever": weakest["biggest_lever"],
                "lever_points_available": weakest["lever_points_available"],
            } if weakest else None,
            "checked_at": now.isoformat(),
            "is_simulated": True,
            "disclaimer": (
                "Scores are normalized by floor area and drawn from simulated meter data. "
                "Buildings with different purposes are compared on relative performance, not raw kWh."
            ),
        }
