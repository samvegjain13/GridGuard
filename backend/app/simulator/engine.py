import asyncio
import logging
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Callable, Awaitable, Any
import numpy as np
from sqlalchemy import select, text
from app.config import settings
from app.database import AsyncSessionLocal
from app.models.meter import Meter
from app.models.building import Building
from app.models.appliance import Appliance
from app.models.occupancy_sensor import OccupancySensor
from app.models.occupancy_event import OccupancyEvent
from app.models.enums import MeterType
from app.simulator.wal import WALManager, AggregatedBatch, upsert_power_reading_batch
from app.simulator.profiles_loader import load_all_profiles
from app.simulator.calibration_uci import REAL_MAIN_HOURLY_W

logger = logging.getLogger("gridguard.simulator")


def _as_utc(dt: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def floor_to_minute(dt: datetime) -> datetime:
    return dt.replace(second=0, microsecond=0)


@dataclass
class RawSample:
    meter_id: str
    power_w: float
    timestamp: datetime


@dataclass
class AggregationWindowCursor:
    meter_id: str
    window_start: datetime
    window_end: datetime
    samples: List[RawSample] = field(default_factory=list)

    def add_sample(self, sample: RawSample) -> None:
        self.samples.append(sample)

    def seal(self) -> Optional[AggregatedBatch]:
        if not self.samples:
            return None
        powers = [s.power_w for s in self.samples]
        avg_p = float(sum(powers) / len(powers))
        max_p = float(max(powers))
        min_p = float(min(powers))
        dt_sec = settings.SIMULATOR_TICK_SECONDS
        energy_kwh = float(sum(p * dt_sec / 3_600_000.0 for p in powers))
        return AggregatedBatch(
            meter_id=self.meter_id,
            window_start=self.window_start.isoformat(),
            window_end=self.window_end.isoformat(),
            avg_power_w=round(avg_p, 2),
            max_power_w=round(max_p, 2),
            min_power_w=round(min_p, 2),
            energy_kwh=round(energy_kwh, 6),
            interval_seconds=settings.SIMULATOR_PERSIST_SECONDS,
            sample_count=len(self.samples),
            is_simulated=True,
        )


class SimulatorEngine:
    """
    Singleton Simulator Engine:
    - Non-blocking 5-second tick loop pushing to in-memory ring buffer and WS/SSE subscribers.
    - Explicit per-meter AggregationWindowCursor with 60s boundaries.
    - Durable on-disk WAL checkpointing before cursor rollover.
    - Decoupled persistence worker executing idempotent upserts with exponential backoff.
    - Bottom-up meter hierarchy consistency: appliance -> room -> floor -> main.
    """

    def __init__(self):
        self.state: str = "idle"  # idle | running | paused
        self.tick_seconds: int = settings.SIMULATOR_TICK_SECONDS
        self.persist_seconds: int = settings.SIMULATOR_PERSIST_SECONDS
        self.rng = np.random.Generator(np.random.PCG64(settings.SIMULATOR_SEED))
        self.profiles = load_all_profiles()
        self.wal = WALManager()

        # In-memory ring buffer for live 5s chart streaming
        self.ring_buffers: Dict[str, deque] = {}
        # meter_id (str) -> org_id (str) — lets WS/SSE scope the live feed per organization
        self.meter_orgs: Dict[str, Optional[str]] = {}
        self.window_cursors: Dict[str, AggregationWindowCursor] = {}
        self.pending_queue: asyncio.Queue[AggregatedBatch] = asyncio.Queue()

        # Occupancy state cache for state-change persistence
        self.last_occupancy: Dict[str, bool] = {}

        # Anomaly overrides: meter_id -> {multiplier, expires_at, scenario}
        self.anomaly_overrides: Dict[str, Dict[str, Any]] = {}

        # Broadcast callbacks (WS / SSE hubs)
        self._listeners: List[Callable[[Dict[str, Any]], Awaitable[None]]] = []

        # Background tasks
        self._tick_task: Optional[asyncio.Task] = None
        self._persist_task: Optional[asyncio.Task] = None
        self._advisory_lock_conn = None

        # Metrics
        self.ticks_processed: int = 0
        self.started_at: Optional[float] = None
        self.active_meters_count: int = 0

    def register_listener(self, callback: Callable[[Dict[str, Any]], Awaitable[None]]) -> None:
        self._listeners.append(callback)

    def unregister_listener(self, callback: Callable[[Dict[str, Any]], Awaitable[None]]) -> None:
        if callback in self._listeners:
            self._listeners.remove(callback)

    async def _broadcast(self, event: Dict[str, Any]) -> None:
        for cb in list(self._listeners):
            try:
                await cb(event)
            except Exception:
                pass

    async def acquire_advisory_lock(self) -> bool:
        if settings.is_sqlite:
            return True
        try:
            async with AsyncSessionLocal() as db:
                res = await db.execute(text("SELECT pg_try_advisory_lock(1196575044)"))  # 0x47524944
                return bool(res.scalar())
        except Exception as exc:
            logger.warning("Advisory lock check failed: %s", exc)
            return True

    async def start(self) -> None:
        if self.state == "running":
            return
        if self.state == "paused":
            self.state = "running"
            return

        locked = await self.acquire_advisory_lock()
        if not locked:
            logger.info("Another worker holds the simulator advisory lock; running as API-only worker.")
            return

        self.state = "running"
        self.started_at = time.time()
        self._tick_task = asyncio.create_task(self._tick_loop())
        self._persist_task = asyncio.create_task(self._persistence_worker_loop())
        logger.info("SimulatorEngine started (tick=%ds, persist=%ds).", self.tick_seconds, self.persist_seconds)

    async def pause(self) -> None:
        if self.state == "running":
            self.state = "paused"
            logger.info("SimulatorEngine paused.")

    async def resume(self) -> None:
        if self.state == "paused":
            self.state = "running"
            logger.info("SimulatorEngine resumed.")

    async def stop(self) -> None:
        self.state = "idle"
        if self._tick_task:
            self._tick_task.cancel()
            self._tick_task = None
        if self._persist_task:
            self._persist_task.cancel()
            self._persist_task = None
        logger.info("SimulatorEngine stopped.")

    def set_speed(self, tick_seconds: int) -> None:
        self.tick_seconds = max(1, min(60, tick_seconds))

    def inject_anomaly(self, meter_id: str, scenario: str, duration_minutes: int = 30, multiplier: float = 2.5) -> None:
        self.anomaly_overrides[meter_id] = {
            "scenario": scenario,
            "multiplier": multiplier,
            "expires_at": datetime.now(timezone.utc) + timedelta(minutes=duration_minutes),
        }

    def get_status(self, org_id: Optional[str] = None) -> Dict[str, Any]:
        latest_readings = [
            buf[-1] for buf in self.ring_buffers.values() if len(buf) > 0
        ]
        if org_id is not None:
            # Data isolation: only expose this organization's meters.
            latest_readings = [r for r in latest_readings if r.get("org_id") == org_id]
        return {
            "state": self.state,
            "tick_seconds": self.tick_seconds,
            "persist_seconds": self.persist_seconds,
            "active_meters": self.active_meters_count,
            "unflushed_batches": self.pending_queue.qsize() + len(self.wal.list_unacknowledged_batches()),
            "ticks_processed": self.ticks_processed,
            "uptime_seconds": round(time.time() - self.started_at, 1) if self.started_at else 0.0,
            "is_simulated": True,
            "readings": latest_readings,
        }

    def _compute_appliance_power(self, appliance: Appliance, meter_id: str, now: datetime, is_occupied: bool) -> float:
        profile_key = (appliance.sim_profile or {}).get("profile_key")
        profile = self.profiles.get(profile_key, {})

        base_w = float(profile.get("base_load_w", 10.0))
        rated_w = float(appliance.rated_power_w or profile.get("rated_power_w", 100.0))
        hour = now.hour

        multiplier = 0.05
        noise_std = rated_w * 0.03
        for pat in profile.get("patterns", []):
            if hour in pat.get("hours", []):
                multiplier = float(pat.get("multiplier", 0.5))
                noise_std = float(pat.get("noise_std", noise_std))
                break

        if profile.get("occupancy_correlated") and not is_occupied:
            multiplier *= 0.15  # Reduced unless left on as wastage

        # Apply anomaly override if active
        override = self.anomaly_overrides.get(meter_id)
        if override:
            if now < override["expires_at"]:
                multiplier *= override["multiplier"]
            else:
                self.anomaly_overrides.pop(meter_id, None)

        raw = max(base_w, rated_w * multiplier + float(self.rng.normal(0, noise_std)))
        return round(max(0.0, raw), 2)

    async def process_sample_for_window(self, sample: RawSample) -> None:
        """
        Routes sample deterministically by timestamp, handles delayed samples
        and missed window boundaries, and seals completed windows atomically to WAL.
        """
        mid = sample.meter_id
        sample_win_start = floor_to_minute(sample.timestamp)
        sample_win_end = sample_win_start + timedelta(seconds=self.persist_seconds)

        if mid not in self.window_cursors:
            self.window_cursors[mid] = AggregationWindowCursor(
                meter_id=mid,
                window_start=sample_win_start,
                window_end=sample_win_end,
            )

        cursor = self.window_cursors[mid]

        # Case 1: Delayed sample for an already-sealed historical window
        if sample_win_start < cursor.window_start:
            late_batch = AggregatedBatch(
                meter_id=mid,
                window_start=sample_win_start.isoformat(),
                window_end=sample_win_end.isoformat(),
                avg_power_w=sample.power_w,
                max_power_w=sample.power_w,
                min_power_w=sample.power_w,
                energy_kwh=round(sample.power_w * self.tick_seconds / 3_600_000.0, 6),
                interval_seconds=self.persist_seconds,
                sample_count=1,
                is_simulated=True,
            )
            self.wal.write_batch_atomic(late_batch)
            await self.pending_queue.put(late_batch)
            return

        # Case 2: Sample crossed one or more window boundaries (handles missed windows / tick stalls)
        while sample.timestamp >= cursor.window_end:
            sealed = cursor.seal()
            if sealed is None:
                # Missed window boundary with 0 samples: emit baseline zero-sample record
                sealed = AggregatedBatch(
                    meter_id=mid,
                    window_start=cursor.window_start.isoformat(),
                    window_end=cursor.window_end.isoformat(),
                    avg_power_w=0.0,
                    max_power_w=0.0,
                    min_power_w=0.0,
                    energy_kwh=0.0,
                    interval_seconds=self.persist_seconds,
                    sample_count=1,
                    is_simulated=True,
                )
            # Atomic WAL write BEFORE advancing cursor
            self.wal.write_batch_atomic(sealed)
            await self.pending_queue.put(sealed)

            # Advance cursor strictly by 60s
            next_start = cursor.window_end
            next_end = next_start + timedelta(seconds=self.persist_seconds)
            self.window_cursors[mid] = AggregationWindowCursor(
                meter_id=mid,
                window_start=next_start,
                window_end=next_end,
            )
            cursor = self.window_cursors[mid]

        # Case 3: Normal in-window accumulation
        cursor.add_sample(sample)

    async def _tick_loop(self) -> None:
        while self.state != "idle":
            if self.state == "paused":
                await asyncio.sleep(1)
                continue

            now = datetime.now(timezone.utc)
            try:
                async with AsyncSessionLocal() as db:
                    meters_res = await db.execute(select(Meter).where(Meter.is_active == True))
                    meters = meters_res.scalars().all()
                    appliances_res = await db.execute(select(Appliance))
                    appliances = {a.id: a for a in appliances_res.scalars().all()}
                    sensors_res = await db.execute(select(OccupancySensor).where(OccupancySensor.is_active == True))
                    sensors = sensors_res.scalars().all()

                    # Refresh meter -> org map so the live feed can be scoped per organization
                    buildings_res = await db.execute(select(Building.id, Building.org_id))
                    building_orgs = {str(bid): str(org) for bid, org in buildings_res.all() if org is not None}
                    self.meter_orgs = {
                        str(m.id): building_orgs.get(str(m.building_id))
                        for m in meters
                    }

                    self.active_meters_count = len(meters)

                    # 1. Simulate occupancy sensors (state-change persistence)
                    room_occupancy: Dict[uuid.UUID, bool] = {}
                    for sensor in sensors:
                        sid_str = str(sensor.id)
                        hour = now.hour
                        # Deterministic demo override: a sensor's sim_config may
                        # pin the state ("vacant" / "occupied") for scenarios.
                        forced = (sensor.sim_config or {}).get("force_state")
                        if forced == "vacant":
                            is_occ = False
                        elif forced == "occupied":
                            is_occ = True
                        else:
                            # Realistic daytime/evening occupancy probability
                            occ_prob = 0.85 if (8 <= hour <= 22) else 0.15
                            is_occ = bool(self.rng.random() < occ_prob)
                            # Keep stable most of the time (only ~5% chance to flip per tick)
                            if sid_str in self.last_occupancy and self.rng.random() > 0.05:
                                is_occ = self.last_occupancy[sid_str]

                        room_occupancy[sensor.room_id] = is_occ

                        if sid_str not in self.last_occupancy or self.last_occupancy[sid_str] != is_occ:
                            self.last_occupancy[sid_str] = is_occ
                            event = OccupancyEvent(
                                sensor_id=sensor.id,
                                is_occupied=is_occ,
                                person_count=int(self.rng.integers(1, 5)) if is_occ else 0,
                                is_simulated=True,
                                recorded_at=now,
                            )
                            db.add(event)
                            await db.commit()

                        # Heartbeat: keep the sensor's last_event_at fresh every tick
                        # (events themselves are only written on state changes).
                        if sensor.last_event_at is None or _as_utc(sensor.last_event_at) < now - timedelta(seconds=max(1, self.tick_seconds - 1)):
                            sensor.last_event_at = now
                            db.add(sensor)
                            await db.commit()

                    # 2. Bottom-up meter power calculation: appliance -> room -> floor -> main
                    meter_power: Dict[uuid.UUID, float] = {}

                    # Step A: Appliance meters (leaf nodes)
                    for m in meters:
                        if m.meter_type == MeterType.APPLIANCE and m.appliance_id in appliances:
                            app = appliances[m.appliance_id]
                            occ = room_occupancy.get(m.room_id, True)
                            meter_power[m.id] = self._compute_appliance_power(app, str(m.id), now, occ)

                    # Step B: Room meters = sum(child appliance meters) + unmonitored base load
                    for m in meters:
                        if m.meter_type == MeterType.ROOM:
                            child_sum = sum(
                                meter_power.get(c.id, 0.0)
                                for c in meters
                                if c.parent_meter_id == m.id
                            )
                            # Unmonitored room base load. Calibrated to the real
                            # UCI residual (whole home minus sub-circuits averages
                            # 559 W across the house) instead of an invented 15-45 W.
                            # Per-meter override: dataset importers (UK-DALE replay)
                            # know the real residual per room and set
                            # sim_config.base_load_w explicitly.
                            base_cfg = (m.sim_config or {}).get("base_load_w")
                            if base_cfg is not None:
                                meter_power[m.id] = round(child_sum + float(base_cfg), 2)
                            else:
                                meter_power[m.id] = round(child_sum + float(self.rng.uniform(100.0, 200.0)), 2)

                    # Step C: Floor meters = sum(child room meters)
                    for m in meters:
                        if m.meter_type == MeterType.FLOOR:
                            child_sum = sum(
                                meter_power.get(c.id, 0.0)
                                for c in meters
                                if c.parent_meter_id == m.id
                            )
                            # Per-meter override (see Step B): imported meters
                            # may pin their common load to 0 so the bottom-up
                            # sum stays exact.
                            base_cfg = (m.sim_config or {}).get("base_load_w")
                            if base_cfg is not None:
                                meter_power[m.id] = round(child_sum + float(base_cfg), 2)
                            else:
                                meter_power[m.id] = round(child_sum + float(self.rng.uniform(20.0, 60.0)), 2)

                    # Step D: Main building meters = sum(child floor meters) + common load (or standalone household base)
                    for m in meters:
                        if m.meter_type == MeterType.MAIN:
                            child_sum = sum(
                                meter_power.get(c.id, 0.0)
                                for c in meters
                                if c.parent_meter_id == m.id
                            )
                            if child_sum == 0:
                                # Standalone BASIC tier household meter.
                                # Follows the REAL 24-hour household curve learned
                                # from the UCI dataset (calibration_uci.py) instead
                                # of an invented flat day/night level.
                                base = float(REAL_MAIN_HOURLY_W.get(now.hour, 900.0))
                                override = self.anomaly_overrides.get(str(m.id))
                                if override and now < override["expires_at"]:
                                    base *= override["multiplier"]
                                child_sum = base + float(self.rng.normal(0, max(40.0, base * 0.3)))
                            # Per-meter override for the grid/common load on top
                            # of the children (dataset replay meters pin it so
                            # the bottom-up sum stays exact).
                            common_cfg = (m.sim_config or {}).get("common_load_w")
                            if common_cfg is not None:
                                meter_power[m.id] = round(max(0.0, child_sum + float(common_cfg)), 2)
                            else:
                                meter_power[m.id] = round(max(10.0, child_sum + float(self.rng.uniform(10.0, 30.0))), 2)

                    # 3. Push to ring buffer, broadcast live WS/SSE, and route to AggregationWindowCursor
                    tick_payloads = []
                    for m in meters:
                        mid_str = str(m.id)
                        p_val = meter_power.get(m.id, 0.0)
                        sample = RawSample(meter_id=mid_str, power_w=p_val, timestamp=now)

                        if mid_str not in self.ring_buffers:
                            self.ring_buffers[mid_str] = deque(maxlen=settings.SIMULATOR_BUFFER_SIZE)
                        self.ring_buffers[mid_str].append({
                            "meter_id": mid_str,
                            "label": m.label,
                            "meter_type": m.meter_type.value if hasattr(m.meter_type, "value") else m.meter_type,
                            "org_id": self.meter_orgs.get(mid_str),
                            "power_w": p_val,
                            "timestamp": now.isoformat(),
                            "is_simulated": True,
                        })

                        await self.process_sample_for_window(sample)
                        tick_payloads.append(self.ring_buffers[mid_str][-1])

                    self.ticks_processed += 1

                    # Non-blocking live broadcast
                    asyncio.create_task(self._broadcast({
                        "event": "live_tick",
                        "timestamp": now.isoformat(),
                        "is_simulated": True,
                        "data_disclaimer": "Simulated live 30-second telemetry",
                        "readings": tick_payloads,
                    }))

            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.error("Simulator tick error: %s", exc)

            await asyncio.sleep(self.tick_seconds)

    async def _persistence_worker_loop(self) -> None:
        """
        Decoupled background worker that persists sealed WAL batches to PostgreSQL/SQLite.
        Acknowledges (deletes WAL file) strictly after verified COMMIT.
        """
        backoff = 2
        while self.state != "idle":
            try:
                batch = await self.pending_queue.get()
                persisted = False
                while not persisted and self.state != "idle":
                    try:
                        async with AsyncSessionLocal() as db:
                            await upsert_power_reading_batch(db, batch)
                            await db.commit()
                        # Strict ACK only after verified COMMIT
                        self.wal.acknowledge_batch(batch)
                        persisted = True
                        backoff = 2
                    except Exception as exc:
                        logger.error(
                            "DB persistence failed for %s (retrying in %ds): %s",
                            batch.wal_filename, backoff, exc
                        )
                        await asyncio.sleep(backoff)
                        backoff = min(60, backoff * 2)
                self.pending_queue.task_done()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.error("Persistence worker error: %s", exc)
                await asyncio.sleep(2)


simulator_engine = SimulatorEngine()
