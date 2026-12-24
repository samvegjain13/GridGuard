"""
Demo-time catch-up: after downtime, the whole simulated timeline slides
forward so the newest reading lands at "now" — closing the trailing zeros
without touching any energy values.
"""

import uuid

import pytest
import pytest_asyncio
from datetime import datetime, timedelta, timezone
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models.power_reading import PowerReading
from app.models.alert import Alert
from app.services.demo_time import catch_up_demo_time


@pytest_asyncio.fixture
async def db():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    async with maker() as session:
        yield session
    await engine.dispose()


async def _insert_reading(db, meter_id: str, at: datetime, kwh: float = 0.5):
    db.add(PowerReading(
        meter_id=uuid.UUID(meter_id),
        window_start=at - timedelta(minutes=1),
        window_end=at,
        avg_power_w=500.0,
        max_power_w=600.0,
        min_power_w=400.0,
        energy_kwh=kwh,
        interval_seconds=60,
        sample_count=13,
        is_simulated=True,
        recorded_at=at,
    ))


NOW = datetime(2026, 12, 24, 12, 0, 0, tzinfo=timezone.utc)
M1 = str(uuid.uuid4())  # realistic UUIDs — an all-digit UUID (000…001) would
M2 = str(uuid.uuid4())  # trip SQLite's NUMERIC affinity on the UUID column


@pytest.mark.asyncio
async def test_stale_timeline_shifts_to_now(db):
    old = NOW - timedelta(days=19)
    for minutes in (0, 30, 60, 90):
        await _insert_reading(db, M1, old + timedelta(minutes=minutes))
    await _insert_reading(db, M2, old + timedelta(minutes=45))
    alert = Alert(
        user_id=uuid.uuid4(),
        severity="warning",
        alert_type="wastage",
        source="rule_engine",
        title="t",
        message="m",
        is_simulated=True,
        created_at=old,
    )
    db.add(alert)
    await db.commit()

    totals_before = (await db.execute(
        text("SELECT COALESCE(SUM(energy_kwh), 0) FROM power_readings")
    )).scalar()
    count_before = (await db.execute(
        text("SELECT COUNT(*) FROM power_readings")
    )).scalar()

    result = await catch_up_demo_time(db, now=NOW, force=True)
    db.expire_all()  # the raw UPDATE bypassed the ORM identity map

    assert result["shifted"] is True
    # last inserted reading is 90 min before `old + 19d`
    assert abs(result["gap_hours"] - 19 * 24) < 2.0

    # newest reading lands at ~now; nothing was lost or invented
    latest_after = (await db.execute(
        text("SELECT MAX(recorded_at) FROM power_readings")
    )).scalar()
    latest_dt = datetime.fromisoformat(str(latest_after)).replace(tzinfo=timezone.utc)
    assert abs((NOW - latest_dt).total_seconds()) < 60

    totals_after = (await db.execute(
        text("SELECT COALESCE(SUM(energy_kwh), 0) FROM power_readings")
    )).scalar()
    count_after = (await db.execute(
        text("SELECT COUNT(*) FROM power_readings")
    )).scalar()
    assert totals_after == totals_before  # energy untouched
    assert count_after == count_before

    # windows moved with the readings; alerts shifted too
    first = (await db.execute(select(PowerReading).order_by(PowerReading.recorded_at))).scalars().first()
    assert abs((first.recorded_at.replace(tzinfo=timezone.utc) - first.window_end.replace(tzinfo=timezone.utc)).total_seconds()) < 1
    shifted_alert = (await db.execute(select(Alert))).scalars().first()
    alert_dt = shifted_alert.created_at
    if alert_dt.tzinfo is None:
        alert_dt = alert_dt.replace(tzinfo=timezone.utc)
    alert_gap = (alert_dt - old).total_seconds()
    assert abs(alert_gap - result["gap_hours"] * 3600) < 60


@pytest.mark.asyncio
async def test_sparse_trickle_over_a_hole_is_healed(db):
    """The QA-reported state: bulk history ends 19 days ago, a brief later
    boot trickled a few live ticks at real timestamps. The trickle hides the
    hole from a naive newest-reading check — the catch-up must still heal."""
    bulk_end = NOW - timedelta(days=19)
    # dense bulk spanning ~30 h before the hole (so the healed trailing 24h
    # has the same bucket coverage a real demo would)
    for minutes in range(0, 60 * 30, 30):
        await _insert_reading(db, M1, bulk_end - timedelta(hours=30) + timedelta(minutes=minutes))
    # trickle: 3 live ticks at real (recent) timestamps
    for seconds in (0, 30, 60):
        await _insert_reading(db, M1, NOW - timedelta(seconds=90 - seconds), kwh=0.001)
    await db.commit()

    result = await catch_up_demo_time(db, now=NOW, threshold_hours=4.0)

    assert result["shifted"] is True
    assert result["rule"] == "sparse-trickle"
    # the trickle was dropped, the bulk now ends at ~now
    latest_after = (await db.execute(
        text("SELECT MAX(recorded_at) FROM power_readings")
    )).scalar()
    latest_dt = datetime.fromisoformat(str(latest_after)).replace(tzinfo=timezone.utc)
    assert abs((NOW - latest_dt).total_seconds()) < 120
    # trailing 24h is dense again
    buckets = (await db.execute(text(
        "SELECT COUNT(DISTINCT strftime('%Y-%m-%d %H', recorded_at)) "
        f"FROM power_readings WHERE recorded_at >= '{(NOW - timedelta(hours=24)).isoformat(sep=' ')}'"
    ))).scalar()
    assert buckets >= 20


@pytest.mark.asyncio
async def test_fresh_timeline_is_left_alone(db):
    recent = NOW - timedelta(minutes=30)
    await _insert_reading(db, M1, recent)
    await db.commit()

    result = await catch_up_demo_time(db, now=NOW, threshold_hours=4.0)
    # a thin fresh demo must never be wiped by the trickle rule
    assert result["shifted"] is False
    assert result["reason"] in ("fresh enough", "thin demo, nothing to shift in")

    row = (await db.execute(select(PowerReading))).scalars().first()
    row_at = row.recorded_at.replace(tzinfo=timezone.utc) if row.recorded_at.tzinfo is None else row.recorded_at
    assert row_at == recent  # untouched


@pytest.mark.asyncio
async def test_empty_database_is_a_noop(db):
    result = await catch_up_demo_time(db, now=NOW, force=True)
    assert result["shifted"] is False
    assert result["reason"] == "no readings"
