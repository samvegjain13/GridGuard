"""
Energy Fingerprint — a learned 24-hour consumption profile per meter.

The fingerprint is built from the last 28 days of metered data: for every
hour of the day it stores the average kWh and the natural variation (std).
Current behavior is then scored against that profile hour by hour (z-scores),
so "unusual" means unusual *for this specific meter* — not a generic threshold.

Partial-day guard: days with less than ~80% of their 24 hourly buckets
present (live-fill boundaries, backend downtime, import seams) are excluded
from BOTH the profile window and the scored-day comparison — a half-recorded
day would drag the learned averages toward nonsense. `days_used` reports the
complete days the fingerprint actually learned from.

Applies to households, rooms, appliances or whole buildings: anything with a
meter id.
"""

import math
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.power_reading import PowerReading

WINDOW_DAYS = 28
STD_FLOOR = 0.02  # kWh — quiet hours would divide by ~0 otherwise
Z_FLAG = 2.0      # |z| above this is flagged as unusual
MIN_BUCKET_COVERAGE = 0.8  # a day needs >= 80% of its 24 hourly buckets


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

        # ---- Partial-day guard ----
        # A day counts as complete when >= 80% of its 24 hourly buckets are
        # present. Today (days_ago=0) is inherently partial and only ever
        # scored through the elapsed-hours guard below — it enters the
        # profile only if it happens to reach the completeness threshold.
        min_hours = math.ceil(MIN_BUCKET_COVERAGE * 24)
        hours_with_data: dict[str, set[int]] = {}
        for (day, hour) in buckets:
            hours_with_data.setdefault(day, set()).add(hour)
        complete_days = {
            day for day, hours in hours_with_data.items()
            if len(hours) >= min_hours
        }
        days_used = len(complete_days)

        days_observed = len({day for day, _ in buckets})
        if days_used < 7:
            return {
                "ready": False,
                "reason": (
                    f"Only {days_used} complete days of history (of {days_observed} seen) — "
                    "a fingerprint needs at least 7 complete days."
                ),
                "profile": [], "day": [], "deviations": [],
                "day_total_kwh": 0.0, "expected_total_kwh": 0.0, "delta_pct": None,
                "flagged_hours": 0, "window_days": WINDOW_DAYS,
                "days_observed": days_observed, "days_used": days_used,
                "checked_at": now.isoformat(), "is_simulated": True,
            }

        # Fingerprint: average + std per hour-of-day across COMPLETE days only
        per_hour: dict[int, list[float]] = {h: [] for h in range(24)}
        for (day, hour), kwh in buckets.items():
            if day in complete_days:
                per_hour[hour].append(kwh)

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

        # Scored-day completeness: for past days, an incomplete record makes
        # the comparison noisy — refuse to score it rather than fabricate a
        # delta. For today (days_ago=0) the elapsed-hours guard below already
        # handles partialness exactly as before.
        target_hours = len(hours_with_data.get(target_date, set()))
        target_complete = target_hours >= min_hours
        if days_ago > 0 and not target_complete:
            return {
                "ready": False,
                "reason": (
                    f"The requested day's record is incomplete ({target_hours} of 24 hours "
                    f"present) — a fingerprint comparison needs at least "
                    f"{int(MIN_BUCKET_COVERAGE * 100)}% of the day."
                ),
                "profile": profile, "day": day, "deviations": [],
                "day_total_kwh": 0.0, "expected_total_kwh": 0.0, "delta_pct": None,
                "flagged_hours": 0, "window_days": WINDOW_DAYS,
                "days_observed": days_observed, "days_used": days_used,
                "checked_at": now.isoformat(), "is_simulated": True,
            }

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
            "days_used": days_used,
            "checked_at": now.isoformat(),
            "is_simulated": True,
        }
