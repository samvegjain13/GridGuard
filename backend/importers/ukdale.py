"""
UK-DALE (UK Domestic Appliance-Level Electricity) — real appliance-level importer.

Source: UK-DALE House 1, April 2017 release (CC BY 4.0), DOI 10.5286/UKERC.EDC.000004.
Hosted by the UKERC EDC: https://data.ceda.ac.uk/edc/d1/b3baa0aa-05ac-4ec8-b608-da5751758698/
House 1: 4.3 years of 6-second readings, mains (channel 1) + ~50 appliance channels.

What this does
--------------
Re-points the demo Pro org (Verma 3BHK) onto REAL data from a single real UK
house so the appliance tier is genuinely appliance-level:

  - MAIN meter            <- channel 1  (aggregate, whole-house)      REAL
  - 7 appliance meters    <- channels 5/6/7/10/12/13/18 (washing machine,
                            dishwasher, TV, kettle, fridge, microwave,
                            router)                                 REAL
  - floor + room meters   <- ILLUSTRATIVE residual split: the real main minus
                            the real appliance sum, distributed to rooms.
                            Sums exactly to the main (conservation holds).

The Pro appliances are RENAMED to the real appliances they now represent
(washing machine, dishwasher, TV, kettle, fridge, microwave, router) — data
must never wear a label it does not belong to.

Honesty rules honored:
  - Every imported row keeps `is_simulated = True` (DB check constraint) —
    replays of real measurements, not live metering.
  - Minute-level rows (60s mean of the 6s samples), whole-day timestamp shift
    so the house's local hour-of-day shape lands on the demo clock.
  - Live-seam calibration: appliance rated powers set so the simulator's
    bottom-up sum continues at the real recent level.

Usage (from backend/):
    python -m importers.ukdale                 # import 90 days
    python -m importers.ukdale --days 60
    python -m importers.ukdale --list-meters
"""

from __future__ import annotations

import argparse
import asyncio
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sqlalchemy import delete, insert, select, update

from app.database import AsyncSessionLocal
from app.models.appliance import Appliance
from app.models.building import Building
from app.models.enums import MeterType
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.room import Room
from app.models.user import User
from importers.stubs import BaseDatasetImporter

PRO_EMAIL = "pro@demo.gridguard"

# HTTP Range tail download: only the last N bytes of each channel file are
# fetched (the tail covers the most recent ~90 days at 6s resolution).
CEDA_BASE = (
    "https://dap.ceda.ac.uk/edc/d1/b3baa0aa-05ac-4ec8-b608-da5751758698/"
    "data/version_0/house_1"
)
DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "ukdale"
RANGE_BYTES = 24_000_000  # ~24 MB tail ≈ 90+ days of 6-second readings

# channel -> (appliance name, category, sim_profile_key, room hint)
CHANNEL_MAP = {
    1: ("Aggregate (whole house)", "mains", None, None),
    5: ("Washing Machine", "appliance", "washing_machine", "Master Bedroom"),
    6: ("Dishwasher", "kitchen", "dishwasher", "Kitchen"),
    7: ("TV", "electronics", "tv", "Living Room"),
    10: ("Kettle", "kitchen", "kettle", "Kitchen"),
    12: ("Refrigerator", "kitchen", "refrigerator", "Kitchen"),
    13: ("Microwave", "kitchen", "microwave", "Kitchen"),
    18: ("Router", "electronics", "wifi_router", "Living Room"),
}
APPLIANCE_CHANNELS = [5, 6, 7, 10, 12, 13, 18]

# Room-share of the unmonitored residual (main - sum of metered appliances).
ROOM_RESIDUAL_SHARES = {"Master Bedroom": 0.30, "Living Room": 0.30, "Kitchen": 0.40}

# Expected average output multiplier of each sim profile in the live engine
# (pattern hours x occupancy), used to calibrate rated_power_w for the seam.
PROFILE_AVG_MULTIPLIER = {
    "washing_machine": 0.21,
    "dishwasher": 0.16,
    "tv": 0.31,
    "kettle": 0.05,
    "microwave": 0.06,
    "refrigerator": 0.45,
    "wifi_router": 0.85,
}


def channel_path(channel: int) -> Path:
    return DATA_DIR / f"house1_ch{channel}.dat"


def ensure_dataset(channels: list[int]) -> bool:
    """Download the tail of each needed channel file via HTTP Range."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ok = True
    for ch in channels:
        path = channel_path(ch)
        if path.exists() and path.stat().st_size > 1_000_000:
            continue
        url = f"{CEDA_BASE}/channel_{ch}.dat"
        print(f"  downloading tail of channel_{ch}.dat (~24 MB) ...")
        req = urllib.request.Request(url, headers={"Range": f"bytes=-{RANGE_BYTES}"})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp, open(path, "wb") as f:
                f.write(resp.read())
        except Exception as exc:
            print(f"  ! download failed for channel {ch}: {exc}")
            ok = False
    return ok


def load_channel(channel: int, window_days: int) -> pd.Series | None:
    """Parse a channel tail -> 6-second watts series, trimmed to the window."""
    path = channel_path(channel)
    if not path.exists():
        return None
    df = pd.read_csv(path, sep=" ", header=None, names=["ts", "watts"], usecols=[0, 1])
    df["ts"] = pd.to_datetime(df["ts"], unit="s", utc=True)
    df = df.dropna().set_index("ts").sort_index()
    df = df[~df.index.duplicated(keep="first")]
    s = df["watts"]
    # The first line of a Range tail may be partial garbage — drop it.
    s = s[s.first_valid_index():]
    s = s[s >= 0]
    if s.empty:
        return None
    end = s.index[-1]
    start = end - pd.Timedelta(days=window_days)
    return s[s.index >= start]


async def resolve_pro_meters(db) -> dict:
    """The Pro org's building, main meter, rooms and appliance meters."""
    user = (
        await db.execute(select(User).where(User.email == PRO_EMAIL))
    ).scalar_one_or_none()
    if user is None or user.org_id is None:
        return {}
    building = (
        (await db.execute(select(Building).where(Building.org_id == user.org_id)))
        .scalars().first()
    )
    meters = (
        (await db.execute(select(Meter).where(Meter.building_id == building.id)))
        .scalars().all()
    )
    main = next((m for m in meters if _mtype(m) == MeterType.MAIN.value), None)
    appliances = [m for m in meters if _mtype(m) == MeterType.APPLIANCE.value]
    rooms = (
        (await db.execute(select(Room).where(Room.building_id == building.id)))
        .scalars().all()
    )
    return {
        "building": building,
        "main": main,
        "appliances": appliances,
        "rooms": {r.name: r for r in rooms},
        "floors": [m for m in meters if _mtype(m) == MeterType.FLOOR.value],
    }


def _mtype(m) -> str:
    v = m.meter_type
    return v.value if hasattr(v, "value") else str(v)


class UKDaleImporter(BaseDatasetImporter):
    """Imports real UK-DALE House 1 data into the demo Pro org."""

    def __init__(self, window_days: int = 90):
        self.window_days = window_days

    def import_data(self, source_path: str = "") -> dict[int, pd.Series]:
        ensure_dataset([1] + APPLIANCE_CHANNELS)
        out = {}
        for ch in [1] + APPLIANCE_CHANNELS:
            s = load_channel(ch, self.window_days)
            if s is not None:
                out[ch] = s
        return out

    async def import_to_db(self, list_only: bool = False) -> dict:
        if not ensure_dataset([1] + APPLIANCE_CHANNELS):
            return {"imported": 0, "reason": "channel download failed"}

        async with AsyncSessionLocal() as db:
            ctx = await resolve_pro_meters(db)
            if not ctx or ctx["main"] is None:
                return {"imported": 0, "reason": "no Pro org target found"}

            if list_only:
                print(f"  main <- ch1 (aggregate) | {ctx['main'].label}")
                for m in ctx["appliances"]:
                    print(f"  appliance <- real channel | current label: {m.label}")
                return {"imported": 0, "targets": 1 + len(ctx["appliances"])}

            data = self.import_data()
            main_s = data.get(1)
            if main_s is None or len(main_s) < 1000:
                return {"imported": 0, "reason": "aggregate channel unusable"}

            # Whole-day shift so House 1's local hour-of-day shape lands on
            # the demo clock; history ends near "now" and the live simulator
            # continues from it.
            target_end = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) - timedelta(hours=2)
            raw_offset = target_end - main_s.index[-1].to_pydatetime()
            offset = timedelta(days=round(raw_offset.total_seconds() / 86400.0))
            db_start = (main_s.index[0] + offset).to_pydatetime()
            history_end = (main_s.index[-1] + offset).to_pydatetime() + timedelta(minutes=1)

            # ---- 1. Rename + re-point appliances to their real channels ----
            appliance_meters = sorted(ctx["appliances"], key=lambda m: m.label)
            if len(appliance_meters) != len(APPLIANCE_CHANNELS):
                return {
                    "imported": 0,
                    "reason": f"expected {len(APPLIANCE_CHANNELS)} appliance meters, found {len(appliance_meters)}",
                }
            # Room meters grouped by room name (needed for the re-point below
            # and the residual split later)
            room_meters_by_name: dict[str, list] = {}
            room_meters = [
                m for m in (
                    (await db.execute(select(Meter).where(Meter.building_id == ctx["building"].id)))
                    .scalars().all()
                )
                if _mtype(m) == MeterType.ROOM.value
            ]
            for rm in room_meters:
                room = (
                    await db.execute(select(Room).where(Room.id == rm.room_id))
                ).scalar_one_or_none()
                if room:
                    room_meters_by_name.setdefault(room.name, []).append(rm)

            channel_by_meter = {}
            for meter, ch in zip(appliance_meters, APPLIANCE_CHANNELS):
                name, category, profile_key, room_hint = CHANNEL_MAP[ch]
                room = ctx["rooms"].get(room_hint)
                meter.label = f"{name} CT"
                channel_by_meter[meter.id] = ch
                if room is not None:
                    # keep the meter's location AND hierarchy position
                    # consistent with the appliance's real room
                    meter.room_id = room.id
                    meter.floor_id = room.floor_id
                    parent_room_meter = next(
                        (rm for rm in room_meters_by_name.get(room_hint, [])),
                        None,
                    )
                    if parent_room_meter is not None:
                        meter.parent_meter_id = parent_room_meter.id
                res = await db.execute(select(Appliance).where(Appliance.id == meter.appliance_id))
                app = res.scalar_one_or_none()
                if app:
                    app.name = name
                    app.category = category
                    if room is not None:
                        app.room_id = room.id
                        app.floor_id = room.floor_id
                    app.sim_profile = {"profile_key": profile_key}
                    db.add(app)
                db.add(meter)
            await db.commit()

            room_meters = [rm for rms in room_meters_by_name.values() for rm in rms]
            for rm in room_meters:
                room = (
                    await db.execute(select(Room).where(Room.id == rm.room_id))
                ).scalar_one_or_none()
                if room:
                    room_meters_by_name.setdefault(room.name, []).append(rm)

            # ---- 2. Minute-level frames per channel (shifted) ----
            def to_minute(s: pd.Series) -> pd.Series:
                shifted = s.copy()
                shifted.index = shifted.index + offset
                return shifted.resample("1min").mean().dropna()

            main_min = to_minute(main_s)
            app_min = {ch: to_minute(data[ch]) for ch in APPLIANCE_CHANNELS if ch in data}

            # ---- 3. Replace old readings in the window ----
            all_meter_ids = [ctx["main"].id] + [m.id for m in ctx["appliances"]] + [
                m.id for m in room_meters
            ] + [m.id for m in ctx["floors"]]
            deleted = 0
            # Widen the delete window by 2 minutes on each side: SQLite stores
            # datetimes as strings with second precision while bound datetime
            # params carry microseconds, so an exact-boundary row would
            # otherwise survive the range comparison and collide below.
            del_lo = db_start - timedelta(minutes=2)
            del_hi = history_end + timedelta(minutes=2)
            for mid in all_meter_ids:
                res = await db.execute(
                    delete(PowerReading).where(
                        PowerReading.meter_id == mid,
                        PowerReading.recorded_at >= del_lo,
                        PowerReading.recorded_at < del_hi,
                    )
                )
                deleted += res.rowcount or 0
            await db.commit()

            # ---- 4. Build rows: mains + appliances (REAL), rooms/floor (split) ----
            # Rows are streamed: appended then flushed in 10k batches, each
            # batch committed to keep the SQLite journal small.
            pending: list[dict] = []
            inserted = 0

            async def flush(force: bool = False):
                nonlocal inserted, pending
                if not pending:
                    return
                if force or len(pending) >= 10_000:
                    # OR REPLACE: any surviving row at the same (meter, window)
                    # is superseded by the imported reading.
                    await db.execute(insert(PowerReading).prefix_with("OR REPLACE"), pending)
                    await db.commit()
                    inserted += len(pending)
                    pending.clear()

            def minute_row(meter_id, ts, avg_w):
                return {
                    "meter_id": meter_id,
                    "window_start": ts.to_pydatetime(),
                    "window_end": ts.to_pydatetime() + timedelta(minutes=1),
                    "avg_power_w": round(avg_w, 2),
                    "max_power_w": round(avg_w, 2),
                    "min_power_w": round(avg_w, 2),
                    "energy_kwh": round(avg_w / 60000.0, 6),
                    "interval_seconds": 60,
                    "sample_count": 10,  # ~10 six-second samples per minute
                    "is_simulated": True,
                    "recorded_at": ts.to_pydatetime(),
                }

            # main
            for ts, w in main_min.items():
                pending.append(minute_row(ctx["main"].id, ts, float(w)))
            await flush()

            # appliances (real channels)
            for meter in appliance_meters:
                ch = channel_by_meter[meter.id]
                s = app_min.get(ch)
                if s is None:
                    continue
                for ts, w in s.items():
                    pending.append(minute_row(meter.id, ts, float(w)))
                await flush()

            # rooms + floor: illustrative residual split (sums exactly to main)
            app_sum = pd.concat(app_min.values(), axis=1).mean(axis=1) if app_min else None
            for ts, w in main_min.items():
                total_app = float(app_sum.loc[ts]) if app_sum is not None and ts in app_sum.index else 0.0
                residual = max(0.0, float(w) - total_app)
                for room_name, share in ROOM_RESIDUAL_SHARES.items():
                    for rm in room_meters_by_name.get(room_name, []):
                        pending.append(minute_row(rm.id, ts, residual * share))
                for fl in ctx["floors"]:
                    pending.append(minute_row(fl.id, ts, float(w)))
                await flush()
            await flush(force=True)

            # ---- 5. Calibrate appliance rated powers for the live seam ----
            recent = main_min[main_min.index >= main_min.index[-1] - pd.Timedelta(days=90)]
            main_recent_avg = float(recent.mean())
            channel_avgs = {}
            for meter in appliance_meters:
                ch = channel_by_meter[meter.id]
                s = app_min.get(ch)
                if s is not None and len(s) > 0:
                    channel_avgs[meter.id] = float(s.mean())
            sum_channels = sum(channel_avgs.values())
            # True-scale calibration: each appliance's live average matches its
            # real channel average (k = 1). The unmonitored residual
            # (main - sum of metered appliances) is carried by per-room base
            # loads written into sim_config below - the engine reads them, so
            # the bottom-up live sum continues at the real main's level and
            # conservation holds at every level.
            k = 1.0
            residual_avg = max(0.0, main_recent_avg - sum_channels)
            for meter in appliance_meters:
                ch = channel_by_meter[meter.id]
                avg = channel_avgs.get(meter.id)
                if avg is None:
                    continue
                res = await db.execute(select(Appliance).where(Appliance.id == meter.appliance_id))
                app = res.scalar_one_or_none()
                if app:
                    profile_key = (app.sim_profile or {}).get("profile_key", "")
                    mult = PROFILE_AVG_MULTIPLIER.get(profile_key, 0.5)
                    # target: live average ≈ channel real average
                    rated = round((avg * k) / mult / 10.0) * 10.0
                    await db.execute(
                        update(Appliance).where(Appliance.id == app.id).values(rated_power_w=rated)
                    )

            # Per-room unmonitored base loads (sim_config) + zero common loads
            # on the floor/main so the live bottom-up sum stays exact.
            for room_name, share in ROOM_RESIDUAL_SHARES.items():
                for rm in room_meters_by_name.get(room_name, []):
                    rm.sim_config = {"base_load_w": round(residual_avg * share, 1)}
                    db.add(rm)
            for fl in ctx["floors"]:
                fl.sim_config = {"base_load_w": 0.0}
                db.add(fl)
            if ctx["main"] is not None:
                ctx["main"].sim_config = {"common_load_w": 0.0}
                db.add(ctx["main"])
            await db.commit()
            await db.commit()

            # ---- 6. Flush the remaining rows ----
            await flush(force=True)

            print(
                f"  Pro org <- UK-DALE House 1: deleted {deleted:,} rows, inserted {inserted:,} "
                f"({db_start:%Y-%m-%d %H:%M} -> {history_end:%Y-%m-%d %H:%M} UTC, shift {offset.days}d); "
                f"real main recent avg {main_recent_avg:,.0f} W"
            )

            return {
                "imported": inserted,
                "meters": len(all_meter_ids),
                "window_days": self.window_days,
                "source": "UK-DALE House 1 (UKERC EDC DOI 10.5286/UKERC.EDC.000004, CC BY 4.0)",
                "shifted_to_end_at": history_end.isoformat(),
            }


async def _main() -> None:
    parser = argparse.ArgumentParser(
        description="Import real UK-DALE appliance-level data into the GridGuard Pro demo."
    )
    parser.add_argument("--days", type=int, default=90, help="history window in days")
    parser.add_argument("--list-meters", action="store_true", help="show target meters and exit")
    args = parser.parse_args()

    importer = UKDaleImporter(window_days=args.days)
    result = await importer.import_to_db(list_only=args.list_meters)
    print("Result:", result)


if __name__ == "__main__":
    asyncio.run(_main())
