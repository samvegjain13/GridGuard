import json
import os
import uuid
import logging
from dataclasses import dataclass, asdict
from datetime import datetime
from pathlib import Path
from typing import List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from app.config import settings
from app.models.power_reading import PowerReading

logger = logging.getLogger("gridguard.wal")


@dataclass
class AggregatedBatch:
    meter_id: str
    window_start: str  # ISO-8601 UTC
    window_end: str    # ISO-8601 UTC
    avg_power_w: float
    max_power_w: float
    min_power_w: float
    energy_kwh: float
    interval_seconds: int
    sample_count: int
    is_simulated: bool = True

    @property
    def wal_filename(self) -> str:
        epoch = int(datetime.fromisoformat(self.window_start).timestamp())
        return f"{self.meter_id}_{epoch}.wal"


class WALManager:
    """
    Durable Write-Ahead Log (WAL) for sealed 60-second aggregation windows.
    Guarantees zero data loss on process crash or database outage:
    - Batches are written atomically (write tmp -> fsync -> atomic rename) BEFORE cursor rollover.
    - Batches are acknowledged (unlinked) ONLY AFTER verified DB transaction COMMIT.
    """

    def __init__(self, wal_dir: str | None = None):
        self.wal_dir = Path(wal_dir or settings.SIMULATOR_WAL_DIR)
        self.wal_dir.mkdir(parents=True, exist_ok=True)

    def write_batch_atomic(self, batch: AggregatedBatch) -> Path:
        target_path = self.wal_dir / batch.wal_filename
        tmp_path = self.wal_dir / f"tmp_{batch.wal_filename}"

        payload = json.dumps(asdict(batch))
        with open(tmp_path, "w", encoding="utf-8") as f:
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())

        os.replace(tmp_path, target_path)
        return target_path

    def acknowledge_batch(self, batch: AggregatedBatch) -> None:
        """
        Called STRICTLY AFTER verified database COMMIT.
        """
        target_path = self.wal_dir / batch.wal_filename
        if target_path.exists():
            target_path.unlink()

    def list_unacknowledged_batches(self) -> List[AggregatedBatch]:
        batches: List[AggregatedBatch] = []
        if not self.wal_dir.exists():
            return batches

        for file_path in sorted(self.wal_dir.glob("*.wal")):
            if file_path.name.startswith("tmp_"):
                # Clean up incomplete temp files from mid-write crashes
                try:
                    file_path.unlink()
                except OSError:
                    pass
                continue
            try:
                data = json.loads(file_path.read_text(encoding="utf-8"))
                batches.append(AggregatedBatch(**data))
            except Exception as exc:
                logger.error("Corrupted WAL file %s: %s", file_path, exc)
        return batches


async def upsert_power_reading_batch(
    db: AsyncSession, batch: AggregatedBatch
) -> None:
    """
    Idempotent upsert keyed on (meter_id, window_start).
    Safe to retry after transient errors or crash recovery.
    """
    w_start = datetime.fromisoformat(batch.window_start)
    w_end = datetime.fromisoformat(batch.window_end)
    meter_uuid = uuid.UUID(batch.meter_id)

    values = {
        "meter_id": meter_uuid,
        "window_start": w_start,
        "window_end": w_end,
        "avg_power_w": batch.avg_power_w,
        "max_power_w": batch.max_power_w,
        "min_power_w": batch.min_power_w,
        "energy_kwh": batch.energy_kwh,
        "interval_seconds": batch.interval_seconds,
        "sample_count": batch.sample_count,
        "is_simulated": True,
        "recorded_at": w_end,
    }

    update_set = {
        "avg_power_w": values["avg_power_w"],
        "max_power_w": values["max_power_w"],
        "min_power_w": values["min_power_w"],
        "energy_kwh": values["energy_kwh"],
        "sample_count": values["sample_count"],
        "window_end": values["window_end"],
        "recorded_at": values["recorded_at"],
    }

    if settings.is_sqlite:
        stmt = sqlite_insert(PowerReading).values(**values).on_conflict_do_update(
            index_elements=["meter_id", "window_start"],
            set_=update_set,
        )
    else:
        stmt = pg_insert(PowerReading).values(**values).on_conflict_do_update(
            constraint="uq_power_reading_meter_window",
            set_=update_set,
        )

    await db.execute(stmt)
