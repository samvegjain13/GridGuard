"""
Energy Fingerprint — a learned 24-hour consumption profile per meter.

The fingerprint is built from the last 28 days of metered data: for every
hour of the day it stores the average kWh and the natural variation (std).
Current behavior is then scored against that profile hour by hour (z-scores),
so "unusual" means unusual *for this specific meter* — not a generic threshold.

Applies to households, rooms, appliances or whole buildings: anything with a
meter id.
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.power_reading import PowerReading

WINDOW_DAYS = 28
STD_FLOOR = 0.02  # kWh — quiet hours would divide by ~0 otherwise
Z_FLAG = 2.0      # |z| above this is flagged as unusual


class FingerprintService:
    @staticmethod
    async def compute(db: AsyncSession, meter_id, days_ago: int = 1) -> dict:
        now = datetime.now(timezone.utc)
        window_start = now - timedelta(days=WINDOW_DAYS)

        rows = (await db.execute(
            select(PowerReading.recorded_at, PowerReading.energy_kwh)
            .where(PowerReading.meter_id == meter_id, PowerReading.recorded_at >= window_start)
        )).all()

        # Bucket into (date, hour) -> total kWh
        buckets: dict[tuple[str, int], float] = {}
        for recorded_at, kwh in rows:
            dt = recorded_at if recorded_at.tzinfo is None else recorded_at.astimezone(timezone.utc)
            key = (dt.strftime("%Y-%m-%d"), dt.hour)
            buckets[key] = buckets.get(key, 0.0) + float(kwh)

        # Fingerprint: average + std per hour-of-day across all observed days
        per_hour: dict[int, list[float]] = {h: [] for h in range(24)}
        for (day, hour), kwh in buckets.items():
            per_hour[hour].append(kwh)

        days_observed = len({day for day, _ in buckets})
        if days_observed < 7:
            return {
                "ready": False,
                "reason": f"Only {days_observed} days of history — a fingerprint needs at least 7.",
                "profile": [], "day": [], "deviations": [],
                "day_total_kwh": 0.0, "expected_total_kwh": 0.0, "delta_pct": None,
                "flagged_hours": 0, "window_days": WINDOW_DAYS, "days_observed": days_observed,
                "checked_at": now.isoformat(), "is_simulated": True,
            }

        profile = []
        for h in range(24):
            vals = per_hour[h]
            avg = sum(vals) / len(vals) if vals else 0.0
            variance = sum((v - avg) ** 2 for v in vals) / len(vals) if vals else 0.0
            profile.append({
                "hour": h,
                "avg_kwh": round(avg, 4),
                "std_kwh": round(variance ** 0.5, 4),
                "samples": len(vals),
            })

        # The scored day
        target_date = (now - timedelta(days=days_ago)).strftime("%Y-%m-%d")
        day = []
        for h in range(24):
            kwh = buckets.get((target_date, h))
            day.append({"hour": h, "kwh": round(kwh, 4) if kwh is not None else None})

        # Deviation scoring — for today (days_ago=0) only elapsed hours are
        # compared, otherwise a partial day always looks like massive savings.
        deviations = []
        flagged = 0
        day_total = 0.0
        expected_total = 0.0
        scored_hours = 0
        for h in range(24):
            actual = day[h]["kwh"]
            p = profile[h]
            if actual is None:
                # Only count future hours of today as "not yet scored";
                # past hours with no data are genuine zero-usage hours.
                if days_ago == 0 and h > now.hour:
                    deviations.append({"hour": h, "z": None, "actual": None, "expected": round(p["avg_kwh"], 3)})
                    continue
                expected_total += p["avg_kwh"]
                deviations.append({"hour": h, "z": None, "actual": 0.0, "expected": round(p["avg_kwh"], 3)})
                continue
            day_total += actual
            expected_total += p["avg_kwh"]
            scored_hours += 1
            z = (actual - p["avg_kwh"]) / max(p["std_kwh"], STD_FLOOR)
            z = round(z, 2)
            if abs(z) > Z_FLAG:
                flagged += 1
            deviations.append({"hour": h, "z": z, "actual": round(actual, 3), "expected": round(p["avg_kwh"], 3)})

        delta_pct = None
        if expected_total > 0.01 and scored_hours > 0:
            delta_pct = round((day_total - expected_total) / expected_total * 100, 1)

        return {
            "ready": True,
            "reason": None,
            "profile": profile,
            "day": day,
            "deviations": deviations,
            "day_total_kwh": round(day_total, 3),
            "expected_total_kwh": round(expected_total, 3),
            "delta_pct": delta_pct,
            "flagged_hours": flagged,
            "window_days": WINDOW_DAYS,
            "days_observed": days_observed,
            "checked_at": now.isoformat(),
            "is_simulated": True,
        }
