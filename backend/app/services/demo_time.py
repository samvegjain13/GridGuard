"""
Demo-data time catch-up.

The demo database holds a fixed slice of simulated history: the seed plus
live simulator ticks, ending at whichever moment the backend was last
stopped. After any downtime the slice ends in the past, and every "today",
"last 24 hours" and trailing chart day renders zeros — honest, but a dead
demo experience.

`catch_up_demo_time` slides the WHOLE timeline forward by the exact downtime
gap, so the newest reading is "now" again:

- no trailing zeros anywhere (the gap closes at the front, where old
  history simply starts a little later),
- energy values and hierarchies are untouched (only timestamps move),
- history and the freshly started live simulator stay contiguous,
- alert/occupancy freshness windows keep working.

Demo/dev environments only — the caller gates that.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger("gridguard.demo_time")

# Shift the demo timeline when the newest reading is older than this.
STALENESS_THRESHOLD = timedelta(hours=4)

# Time-keyed demo tables: (table, columns to shift). Columns may be NULL —
# SQLite's datetime(NULL, ...) stays NULL.
_SHIFT_TABLES: list[tuple[str, list[str]]] = [
    ("power_readings", ["recorded_at", "window_start", "window_end"]),
    ("occupancy_events", ["recorded_at"]),
    ("occupancy_sensors", ["last_event_at"]),
    ("alerts", ["created_at"]),
    ("insights", ["created_at"]),
]


def _parse_utc(raw: str | None) -> datetime | None:
    if raw is None:
        return None
    dt = datetime.fromisoformat(str(raw))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


async def catch_up_demo_time(
    db: AsyncSession,
    *,
    now: datetime | None = None,
    threshold_hours: float = 4.0,
    force: bool = False,
) -> dict:
    """
    Slide the demo timeline forward so the newest reading lands at `now`.

    Two stale patterns are healed:

    1. Plain staleness — nobody ticked since the crash: the newest reading is
       simply old → shift everything by (now - newest).
    2. Sparse trickle — a brief later boot wrote a handful of live ticks at
       real timestamps, so the newest reading looks fresh while the bulk of
       history ends days earlier (a huge hole behind a thin tail). Detected
       via the trailing 24h having fewer than 20 distinct hour-buckets with
       data; the trickle is dropped and the bulk is shifted to end at now.

    Returns a summary dict: {"shifted": bool, "rule": str|None,
    "gap_hours": float|None, "latest_before": iso|None,
    "latest_after": iso|None, "rows": {table: n}}.
    """
    now = now or datetime.now(timezone.utc)

    latest_raw = (await db.execute(text("SELECT MAX(recorded_at) FROM power_readings"))).scalar()
    latest = _parse_utc(latest_raw)
    if latest is None:
        return {"shifted": False, "reason": "no readings", "gap_hours": None,
                "latest_before": None, "latest_after": None, "rows": {}}

    gap = now - latest
    rule: str | None = None
    delete_from: datetime | None = None

    if force or gap > timedelta(hours=threshold_hours):
        rule = "stale-newest"
    else:
        # Trailing-24h density: a healthy timeline fills ~24 hour-buckets;
        # a thin trickle over a long hole fills only a couple.
        buckets = (await db.execute(text(
            "SELECT COUNT(DISTINCT strftime('%Y-%m-%d %H', recorded_at)) "
            "FROM power_readings WHERE recorded_at >= :since"
        ), {"since": (now - timedelta(hours=24)).isoformat(sep=" ")})).scalar() or 0
        if buckets < 20:
            # Only heal when there IS a bulk to shift in — a brand-new demo
            # (a few minutes of data) must never be wiped by this rule.
            oldest = _parse_utc((await db.execute(text(
                "SELECT MIN(recorded_at) FROM power_readings WHERE recorded_at < :since"
            ), {"since": (now - timedelta(hours=24)).isoformat(sep=" ")})).scalar())
            if oldest is None or (now - timedelta(hours=24)) - oldest < timedelta(hours=24):
                return {"shifted": False, "reason": "thin demo, nothing to shift in",
                        "gap_hours": round(gap.total_seconds() / 3600, 3),
                        "latest_before": latest_raw, "latest_after": latest_raw, "rows": {}}
            rule = "sparse-trickle"
            delete_from = now - timedelta(hours=24)

    if rule is None:
        return {"shifted": False, "reason": "fresh enough", "gap_hours": round(gap.total_seconds() / 3600, 3),
                "latest_before": latest_raw, "latest_after": latest_raw, "rows": {}}

    if delete_from is not None:
        # Drop the trickle (readings + anything derived during those brief
        # boots); the shifted bulk will re-cover the window.
        await db.execute(text("DELETE FROM power_readings WHERE recorded_at >= :since"),
                         {"since": delete_from.isoformat(sep=" ")})
        await db.execute(text("DELETE FROM alerts WHERE created_at >= :since"),
                         {"since": delete_from.isoformat(sep=" ")})
        await db.execute(text("DELETE FROM occupancy_events WHERE recorded_at >= :since"),
                         {"since": delete_from.isoformat(sep=" ")})
        latest_raw = (await db.execute(text("SELECT MAX(recorded_at) FROM power_readings"))).scalar()
        latest = _parse_utc(latest_raw)
        if latest is None:
            return {"shifted": False, "reason": "no readings after trickle cleanup", "gap_hours": None,
                    "latest_before": None, "latest_after": None, "rows": {}}
        gap = now - latest

    gap_hours = gap.total_seconds() / 3600.0
    modifier = f"'+{gap_hours:.6f} hours'"
    rows: dict[str, int] = {}

    for table, cols in _SHIFT_TABLES:
        assignments = ", ".join(f"{col} = datetime({col}, {modifier})" for col in cols)
        res = await db.execute(text(f"UPDATE {table} SET {assignments}"))
        rows[table] = res.rowcount or 0
    await db.commit()

    latest_after_raw = (await db.execute(text("SELECT MAX(recorded_at) FROM power_readings"))).scalar()
    logger.info(
        "Demo timeline shifted forward by %.2f h (rule=%s, was stale since %s); "
        "newest reading now %s. Rows moved: %s",
        gap_hours, rule, latest_raw, latest_after_raw, rows,
    )
    return {
        "shifted": True,
        "rule": rule,
        "gap_hours": round(gap_hours, 3),
        "latest_before": latest_raw,
        "latest_after": latest_after_raw,
        "rows": rows,
    }
