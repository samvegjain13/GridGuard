import uuid
import tempfile
from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import select, func
from app.database import AsyncSessionLocal, engine, Base
from app.models.organization import Organization
from app.models.building import Building
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.enums import MeterType
from app.simulator.wal import WALManager, AggregatedBatch, upsert_power_reading_batch
from app.simulator.recovery import WALRecoveryService
from app.simulator.engine import SimulatorEngine, RawSample


@pytest.mark.asyncio
async def test_simulator_crash_recovery_after_seal():
    """
    TEST-S1:
    1. Simulator seals batch and writes WAL file atomically.
    2. Simulate backend crash before DB commit (WAL file exists on disk, 0 rows in DB).
    3. Run WALRecoveryService on startup.
    4. Verify batch is persisted to power_readings exactly once and WAL file is deleted.
    5. Verify idempotent re-execution does not create duplicates.
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        org = Organization(name="Crash Test Org")
        db.add(org)
        await db.flush()
        bld = Building(org_id=org.id, name="Crash Test Bldg")
        db.add(bld)
        await db.flush()
        meter = Meter(building_id=bld.id, meter_type=MeterType.MAIN, label="Recovery Meter", is_simulated=True)
        db.add(meter)
        await db.commit()
        meter_id = str(meter.id)

    with tempfile.TemporaryDirectory() as tmp_wal_dir:
        wal = WALManager(wal_dir=tmp_wal_dir)
        w_start = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
        w_end = w_start + timedelta(seconds=60)

        batch = AggregatedBatch(
            meter_id=meter_id,
            window_start=w_start.isoformat(),
            window_end=w_end.isoformat(),
            avg_power_w=450.5,
            max_power_w=510.0,
            min_power_w=390.0,
            energy_kwh=0.0075,
            interval_seconds=60,
            sample_count=12,
            is_simulated=True,
        )

        # 1. Seal to WAL before DB commit (simulates crash before DB commit)
        wal_path = wal.write_batch_atomic(batch)
        assert wal_path.exists()
        assert len(wal.list_unacknowledged_batches()) == 1

        # 2. Restart -> Startup Recovery Service runs
        recovered = await WALRecoveryService.recover_pending_batches(wal_dir=tmp_wal_dir)
        assert recovered == 1

        # 3. Verify WAL is acknowledged (deleted) and DB has exactly 1 row
        assert not wal_path.exists()
        assert len(wal.list_unacknowledged_batches()) == 0

        async with AsyncSessionLocal() as db:
            res = await db.execute(
                select(func.count(PowerReading.id)).where(
                    PowerReading.meter_id == uuid.UUID(meter_id),
                    PowerReading.window_start == w_start,
                )
            )
            assert res.scalar() == 1

            # 4. Verify idempotent retry does NOT duplicate
            await upsert_power_reading_batch(db, batch)
            await db.commit()
            res2 = await db.execute(
                select(func.count(PowerReading.id)).where(
                    PowerReading.meter_id == uuid.UUID(meter_id),
                    PowerReading.window_start == w_start,
                )
            )
            assert res2.scalar() == 1


@pytest.mark.asyncio
async def test_delayed_samples_and_missed_windows():
    """
    TEST-S2:
    1. Inject samples for 12:00 window, then simulate 180s stall jumping to 12:03.
    2. Verify 3 discrete 60s windows (12:00, 12:01, 12:02) are sealed in WAL.
    3. Inject a delayed sample for 11:59 (already past) and verify compensation WAL batch is created.
    """
    with tempfile.TemporaryDirectory() as tmp_wal_dir:
        sim = SimulatorEngine()
        sim.wal = WALManager(wal_dir=tmp_wal_dir)
        mid = str(uuid.uuid4())

        t0 = datetime(2026, 11, 28, 12, 0, 10, tzinfo=timezone.utc)
        await sim.process_sample_for_window(RawSample(meter_id=mid, power_w=300.0, timestamp=t0))

        # Jump 180 seconds forward (missed 12:01 and 12:02 boundaries)
        t_jump = datetime(2026, 11, 28, 12, 3, 5, tzinfo=timezone.utc)
        await sim.process_sample_for_window(RawSample(meter_id=mid, power_w=350.0, timestamp=t_jump))

        batches = sim.wal.list_unacknowledged_batches()
        window_starts = sorted(b.window_start for b in batches)
        assert len(batches) == 3
        assert window_starts == [
            "2026-11-28T12:00:00+00:00",
            "2026-11-28T12:01:00+00:00",
            "2026-11-28T12:02:00+00:00",
        ]

        # Delayed sample for 11:59
        t_late = datetime(2026, 11, 28, 11, 59, 45, tzinfo=timezone.utc)
        await sim.process_sample_for_window(RawSample(meter_id=mid, power_w=280.0, timestamp=t_late))
        batches_after = sim.wal.list_unacknowledged_batches()
        assert len(batches_after) == 4
        assert any(b.window_start == "2026-11-28T11:59:00+00:00" for b in batches_after)
