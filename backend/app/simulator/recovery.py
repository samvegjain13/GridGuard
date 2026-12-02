import asyncio
import logging
from app.database import AsyncSessionLocal
from app.simulator.wal import WALManager, upsert_power_reading_batch

logger = logging.getLogger("gridguard.wal.recovery")


class WALRecoveryService:
    """
    Replays all unacknowledged WAL batches into the database on startup,
    strictly before the simulation tick loop starts.
    """

    @staticmethod
    async def recover_pending_batches(wal_dir: str | None = None) -> int:
        wal = WALManager(wal_dir=wal_dir)
        pending = wal.list_unacknowledged_batches()
        if not pending:
            logger.info("WAL Recovery: No unacknowledged batches found.")
            return 0

        logger.info("WAL Recovery: Found %d unacknowledged batch(es). Replaying...", len(pending))
        recovered_count = 0

        async with AsyncSessionLocal() as db:
            for batch in pending:
                try:
                    await upsert_power_reading_batch(db, batch)
                    await db.commit()
                    wal.acknowledge_batch(batch)
                    recovered_count += 1
                except Exception as exc:
                    await db.rollback()
                    logger.error(
                        "WAL Recovery failed for %s: %s", batch.wal_filename, exc
                    )

        logger.info("WAL Recovery: Successfully recovered %d/%d batch(es).", recovered_count, len(pending))
        return recovered_count


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(WALRecoveryService.recover_pending_batches())
