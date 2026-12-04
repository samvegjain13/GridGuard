"""
BDG2 (Building Data Genome Project 2) — real commercial-building importer.

Source: Zenodo record 3887306 (CC-BY-4.0), https://zenodo.org/records/3887306
3,053 hourly energy meters from 1,636 real non-residential buildings,
2016-2017. This importer uses the whole-building ELECTRICITY meters.

What this does
--------------
Reads REAL hourly whole-building electricity measurements and writes them
into `power_readings` for the demo Enterprise org's three MAIN meters
(one per site), shifted onto the current calendar so the series ends
"recently" and the live 30-second simulator continues seamlessly from
real history.

The synthetic sub-meters beneath each main (2 floor, 2 room, 2 appliance
meters per building) become a fixed-proportion ILLUSTRATIVE split of the
real main's hourly energy, so:
  - bottom-up conservation still holds exactly (subs sum to the main),
  - every sub-level page keeps working, and
  - the split is honestly labeled (is_simulated=True, "illustrative").

Honesty rules honored:
  - Every imported row keeps `is_simulated = True` (DB check constraint).
  - Main-meter rows are replays of REAL measurements; sub-meter rows are a
    labeled proportional split, documented here and in PROJECT_CONTEXT.md.
  - Appliance rated powers are calibrated so the live simulator's bottom-up
    sum continues at the real building's magnitude after the import.

Usage (from backend/):
    python -m importers.bdg2                  # import 90 days for the 3 sites
    python -m importers.bdg2 --days 180
    python -m importers.bdg2 --list-meters    # show what would be written
    python -m importers.bdg2 --list-buildings # inspect candidate buildings
"""

from __future__ import annotations

import argparse
import asyncio
import json
import urllib.request
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from sqlalchemy import delete, insert, select, update

from app.database import AsyncSessionLocal
from app.models.appliance import Appliance
from app.models.building import Building
from app.models.enums import MeterType
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from app.models.user import User
from importers.stubs import BaseDatasetImporter

DATASET_URL = (
    "https://zenodo.org/api/records/3887306/files/"
    "buds-lab/building-data-genome-project-2-v1.0.zip/content"
)
DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "bdg2"
ELECTRICITY_CSV = DATA_DIR / "electricity_cleaned.csv"  # BDG2 "cleaned" meters: standardized timestamps + kWh units
METADATA_CSV = DATA_DIR / "metadata.csv"
WEATHER_CSV = DATA_DIR / "weather.csv"  # kept for real-weather forecast work (open-meteo alternative)

ENTERPRISE_EMAIL = "enterprise@demo.gridguard"

# Demo site -> real BDG2 building_id (provenance; all >=98% hourly coverage in
# the scoring window, see backend/data/bdg2/_candidates.csv):
#   Tower A - HQ        Rat_office_Lora            real US office, ~372 kW avg, clear working-hours pattern, 100% coverage
#   Tower B - R&D       Hog_office_Betsy           real US office campus, ~446 kW avg, flatter R&D-like load, 98.4%
#   Data Center Annex   Peacock_education_Lucie    real 24/7 college laboratory (labs + server rooms), ~871 kW avg, LF 0.76, 100%
# BDG2 has no "Data Center" primary usage; a 24/7 laboratory building is the
# closest honest match for the flat, always-on load the Annex represents.
DEFAULT_BUILDING_MAP = {
    "Tower A - HQ": "Rat_office_Lora",
    "Tower B - R&D": "Hog_office_Betsy",
    "Data Center Annex": "Peacock_education_Lucie",
}

# Fixed illustrative shares of each building's REAL main-meter hourly energy.
# Per building: 2 appliance meters carry the load, room base loads and floor
# common loads make up the rest; everything sums exactly to the main.
SHARES = {
    "appliance": [0.40, 0.40],   # one per floor
    "room_base": [0.05, 0.05],   # unmonitored base inside each room meter
    "floor_common": [0.05, 0.05],  # common-area load on each floor meter
}
# appliance + room_base + floor_common = 0.50 per floor; 2 floors = 1.00.

# Expected average output multiplier of each sim profile in the live engine
# (patterns + occupancy), used to calibrate rated_power_w so the LIVE
# bottom-up sum continues at the real building's magnitude.
PROFILE_AVG_MULTIPLIER = {"commercial_hvac": 0.36, "server_rack": 0.88}


ZIP_PATH = DATA_DIR / "bdg2-v1.0.zip"


def ensure_dataset() -> None:
    """Download the Zenodo archive and extract only the needed CSVs."""
    if ELECTRICITY_CSV.exists() and METADATA_CSV.exists():
        return
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not ZIP_PATH.exists():
        print(f"Downloading BDG2 archive (~595 MB) from Zenodo ...")
        urllib.request.urlretrieve(DATASET_URL, ZIP_PATH)
    print("Extracting cleaned electricity + metadata CSVs ...")
    wanted = {"electricity_cleaned.csv": ELECTRICITY_CSV, "metadata.csv": METADATA_CSV}
    with zipfile.ZipFile(ZIP_PATH) as zf:
        for member in zf.namelist():
            name = member.rsplit("/", 1)[-1]
            if name in wanted and not wanted[name].exists():
                zf.extract(member, DATA_DIR)
                (DATA_DIR / member).rename(wanted[name])
    if not ELECTRICITY_CSV.exists():
        raise FileNotFoundError("electricity_cleaned.csv not found inside the BDG2 archive.")


def load_metadata() -> pd.DataFrame:
    return pd.read_csv(METADATA_CSV, low_memory=False)


def load_electricity(building_ids: list[str] | None = None) -> pd.DataFrame:
    """Hourly kWh series (index = timestamp) for the given buildings."""
    cols = ["timestamp"] + (building_ids or [])
    df = pd.read_csv(ELECTRICITY_CSV, usecols=cols, parse_dates=["timestamp"])
    df = df.set_index("timestamp").sort_index()
    if building_ids:
        df = df[building_ids]
    return df


def score_building(series: pd.Series, window_days: int = 90) -> dict:
    """Coverage + magnitude summary for the last `window_days` of the series."""
    s = series.dropna()
    if len(s) < 24:
        return {"coverage_pct": 0.0, "avg_kw": 0.0, "rows": len(s)}
    end = s.index[-1]
    start = end - pd.Timedelta(days=window_days)
    w = s[s.index >= start]
    expected = int(window_days * 24)
    return {
        "coverage_pct": round(100.0 * len(w) / expected, 1),
        "avg_kw": round(float(w.mean()), 1),
        "rows": len(w),
    }


def _mtype(m) -> str:
    """meter_type as a plain string (SQLite may return str, not the enum)."""
    v = m.meter_type
    return v.value if hasattr(v, "value") else str(v)


WEATHER_REPLAY_DIR = Path(__file__).resolve().parents[1] / "data" / "weather_replay"


def _site_daily_temps(site_id: str) -> pd.Series | None:
    """Daily mean air temperature (°C) for a BDG2 site, indexed by date."""
    if not WEATHER_CSV.exists():
        return None
    w = pd.read_csv(
        WEATHER_CSV,
        usecols=["timestamp", "site_id", "airTemperature"],
        parse_dates=["timestamp"],
    )
    w = w[w["site_id"] == site_id].dropna(subset=["airTemperature"])
    if w.empty:
        return None
    return w.set_index("timestamp")["airTemperature"].resample("D").mean()


def _write_weather_replay(meter_id, site_id: str, offset_days: int, series_index: pd.DatetimeIndex) -> dict | None:
    """
    Save the site's REAL daily temperatures shifted onto the demo calendar
    (same whole-day offset as the meter data). The forecast router offers
    this to the forecaster as an honest exogenous regressor: real weather
    that actually co-occurred with the real consumption.
    """
    temps = _site_daily_temps(site_id)
    if temps is None or temps.empty:
        return None
    temps.index = temps.index + pd.Timedelta(days=offset_days)
    # Keep the days that overlap the imported meter window (+ a buffer).
    lo = series_index.min() - pd.Timedelta(days=7)
    hi = series_index.max() + pd.Timedelta(days=7)
    temps = temps[(temps.index >= lo) & (temps.index <= hi)]
    if temps.empty:
        return None
    daily = {ts.strftime("%Y-%m-%d"): round(float(v), 2) for ts, v in temps.items() if pd.notna(v)}
    WEATHER_REPLAY_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": f"BDG2 replay — real {site_id} site weather, shifted with the data",
        "forecast_source": "site climatology (same calendar days, previous year of the replayed record)",
        "unit": "degC",
        "daily": daily,
    }
    path = WEATHER_REPLAY_DIR / f"{meter_id}.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    return payload


async def resolve_targets(db) -> list[dict]:
    """The Enterprise org's three buildings and their MAIN + sub meters."""
    user = (
        await db.execute(select(User).where(User.email == ENTERPRISE_EMAIL))
    ).scalar_one_or_none()
    if user is None or user.org_id is None:
        return []

    buildings = (
        (await db.execute(select(Building).where(Building.org_id == user.org_id)))
        .scalars().all()
    )
    targets = []
    for bld in buildings:
        meters = (
            (
                await db.execute(
                    select(Meter).where(
                        Meter.building_id == bld.id, Meter.is_active == True
                    )
                )
            )
            .scalars().all()
        )
        main = next((m for m in meters if _mtype(m) == MeterType.MAIN.value), None)
        subs = [m for m in meters if _mtype(m) != MeterType.MAIN.value]
        # Order sub-meters deterministically (regrouped again below by type).
        subs.sort(key=lambda m: (_mtype(m), str(m.label)))
        if main:
            targets.append(
                {
                    "building": bld,
                    "main": main,
                    "subs": subs,
                    "appliances": [
                        m for m in subs if m.meter_type == MeterType.APPLIANCE
                    ],
                }
            )
    return targets


class BDG2Importer(BaseDatasetImporter):
    """Imports real BDG2 building electricity into the demo Enterprise org."""

    def __init__(self, window_days: int = 90, building_map: dict[str, str] | None = None):
        self.window_days = window_days
        # demo building name -> real BDG2 building_id (provenance recorded above)
        self.building_map = building_map or DEFAULT_BUILDING_MAP

    def import_data(self, source_path: str = "") -> dict[str, pd.Series]:
        ensure_dataset()
        ids = list(self.building_map.values())
        df = load_electricity(ids)
        out = {}
        for demo_name, b_id in self.building_map.items():
            s = df[b_id].dropna()
            end = s.index[-1]
            start = end - pd.Timedelta(days=self.window_days)
            out[demo_name] = s[s.index >= start]
        return out

    async def import_to_db(self, list_only: bool = False) -> dict:
        ensure_dataset()
        async with AsyncSessionLocal() as db:
            targets = await resolve_targets(db)
            if not targets:
                return {"imported": 0, "reason": "no enterprise target meters found"}

            if list_only:
                for t in targets:
                    real_id = self.building_map.get(t["building"].name, "?")
                    print(
                        f"  {t['building'].name} -> BDG2:{real_id} | "
                        f"main={t['main'].label} | {len(t['subs'])} sub-meters"
                    )
                return {"imported": 0, "targets": len(targets)}

            series_by_building = self.import_data()

            # End the real history near "now", shifted by WHOLE DAYS so each
            # building's local hour-of-day shape (office peaks at working
            # hours, labs flat 24/7) is preserved on the demo's wall clock.
            # The live simulator fills the remaining hours up to now with
            # calibrated readings, so there is no gap and no insert race.
            target_end = datetime.utcnow().replace(minute=0, second=0, microsecond=0) - timedelta(hours=2)

            total_inserted = 0
            for t in targets:
                b_name = t["building"].name
                s = series_by_building.get(b_name)
                if s is None or len(s) < 24:
                    print(f"  ! {b_name}: no usable real series — skipped")
                    continue

                # Shift the real 2016/2017 timestamps by whole days.
                raw_offset = target_end - s.index[-1].to_pydatetime()
                offset = timedelta(days=round(raw_offset.total_seconds() / 86400.0))
                db_start = (s.index[0] + offset).to_pydatetime()
                history_end = (s.index[-1] + offset).to_pydatetime() + timedelta(hours=1)

                # 1. Replace main + sub history in the window (keep the recent
                #    live-simulator rows between history_end and now).
                #    Widen by 2 minutes on each side: SQLite stores datetimes
                #    as second-precision strings while bound params carry
                #    microseconds — an exact-boundary row would otherwise
                #    survive the range comparison and collide below.
                all_meter_ids = [t["main"].id] + [m.id for m in t["subs"]]
                deleted = 0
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

                # 2. Real rows for the main meter (hourly kWh -> hourly bucket).
                rows: list[dict] = []
                main_energy: list[float] = []
                for ts, kwh in s.items():
                    kwh = float(kwh)
                    if kwh < 0 or pd.isna(kwh):
                        continue
                    moment = (ts + offset).to_pydatetime()
                    main_energy.append(kwh)
                    w = round(kwh * 1000.0, 2)
                    rows.append(
                        {
                            "meter_id": t["main"].id,
                            "window_start": moment,
                            "window_end": moment + timedelta(hours=1),
                            "avg_power_w": w,
                            "max_power_w": w,
                            "min_power_w": w,
                            "energy_kwh": round(kwh, 6),
                            "interval_seconds": 3600,
                            "sample_count": 1,
                            "is_simulated": True,
                            "recorded_at": moment,
                        }
                    )

                # 3. Illustrative proportional split for the sub-meters.
                sub_order = t["subs"]  # floors, then rooms, then appliances (sorted)
                floor_meters = [m for m in sub_order if _mtype(m) == MeterType.FLOOR.value]
                room_meters = [m for m in sub_order if _mtype(m) == MeterType.ROOM.value]
                app_meters = [m for m in sub_order if _mtype(m) == MeterType.APPLIANCE.value]
                # Map each floor to its room + appliance meters via parent links.
                app_by_parent = {str(m.parent_meter_id): m for m in app_meters}
                room_by_parent = {str(m.parent_meter_id): m for m in room_meters}

                def add_sub(meter, moment, kwh):
                    w = round(kwh * 1000.0, 2)
                    rows.append(
                        {
                            "meter_id": meter.id,
                            "window_start": moment,
                            "window_end": moment + timedelta(hours=1),
                            "avg_power_w": w,
                            "max_power_w": round(w * 1.15, 2),
                            "min_power_w": round(w * 0.85, 2),
                            "energy_kwh": round(kwh, 6),
                            "interval_seconds": 3600,
                            "sample_count": 1,
                            "is_simulated": True,
                            "recorded_at": moment,
                        }
                    )

                for i, ts in enumerate(s.index):
                    kwh = main_energy[i]
                    moment = (ts + offset).to_pydatetime()
                    for f_idx, flr in enumerate(floor_meters):
                        room = room_by_parent.get(str(flr.id))
                        app = app_by_parent.get(str(room.id)) if room else None
                        app_kwh = kwh * SHARES["appliance"][f_idx]
                        if app:
                            add_sub(app, moment, app_kwh)
                        if room:
                            add_sub(room, moment, app_kwh + kwh * SHARES["room_base"][f_idx])
                        add_sub(flr, moment, app_kwh + kwh * (SHARES["room_base"][f_idx] + SHARES["floor_common"][f_idx]))

                # 4. Calibrate appliance rated power so the LIVE bottom-up sum
                #    continues at the real building's magnitude after import.
                #    The seam must match the RECENT level (the simulator
                #    continues from the series end), not the whole-window
                #    average — seasonal buildings swing 2x between summer and
                #    winter. The engine's hardcoded room/floor base loads are
                #    negligible at commercial scale, so each appliance meter
                #    carries HALF the recent average (2 appliances = 100%).
                recent_hours = main_energy[-min(2160, len(main_energy)):]
                avg_main_w = (sum(recent_hours) / max(1, len(recent_hours))) * 1000.0
                for f_idx, app_meter in enumerate(app_meters):
                    target_avg_w = avg_main_w * 0.50
                    res = await db.execute(
                        select(Appliance).where(Appliance.id == app_meter.appliance_id)
                    )
                    app = res.scalar_one_or_none()
                    if app:
                        mult = PROFILE_AVG_MULTIPLIER.get(
                            (app.sim_profile or {}).get("profile_key", ""), 0.5
                        )
                        new_rated = round(target_avg_w / mult / 100.0) * 100.0
                        await db.execute(
                            update(Appliance)
                            .where(Appliance.id == app.id)
                            .values(rated_power_w=new_rated)
                        )
                        app.rated_power_w = new_rated

                # 5. Insert in chunks.
                inserted = 0
                chunk: list[dict] = []
                for row in rows:
                    chunk.append(row)
                    if len(chunk) >= 10_000:
                        await db.execute(insert(PowerReading), chunk)
                        inserted += len(chunk)
                        chunk.clear()
                if chunk:
                    await db.execute(insert(PowerReading), chunk)
                    inserted += len(chunk)

                await db.commit()
                total_inserted += inserted

                # 6. Save the site's REAL weather shifted onto the demo
                #    calendar (same whole-day offset) so the forecast can use
                #    honestly co-occurring weather as a regressor.
                try:
                    b_id = self.building_map.get(b_name)
                    meta_df = load_metadata()
                    match = meta_df[meta_df["building_id"] == b_id]
                    if not match.empty:
                        site_id = str(match["site_id"].iloc[0])
                        payload = _write_weather_replay(
                            t["main"].id, site_id, offset.days, s.index + offset
                        )
                        if payload:
                            print(
                                f"    weather replay saved: {len(payload['daily'])} days "
                                f"of real site temperatures (site {site_id})"
                            )
                    else:
                        print(f"    ! no metadata row for BDG2:{b_id} — weather replay skipped")
                except Exception as exc:
                    print(f"    ! weather replay failed: {exc}")

                print(
                    f"  {b_name} (BDG2:{self.building_map.get(b_name, '?')}): "
                    f"deleted {deleted:,} rows, inserted {inserted:,} "
                    f"({db_start:%Y-%m-%d %H:%M} -> {history_end:%Y-%m-%d %H:%M} UTC, "
                    f"shift {offset.days}d); real avg {avg_main_w/1000.0:.1f} kW"
                )

            return {
                "imported": total_inserted,
                "buildings": len(targets),
                "window_days": self.window_days,
                "source": "Building Data Genome Project 2 (Zenodo 3887306, CC-BY-4.0)",
                "shifted_to_end_at": target_end.isoformat(),
            }


async def _list_buildings() -> None:
    ensure_dataset()
    meta = load_metadata()
    id_col = "building_id"
    usage_col = "primaryspaceusage"
    print("Loading full electricity matrix for scoring (may take a minute) ...")
    df = load_electricity()
    candidates = {"Office": [], "Education": [], "Healthcare": [], "Data Center": []}
    for b_id in df.columns:
        if b_id == "timestamp":
            continue
        score = score_building(df[b_id])
        if score["coverage_pct"] < 95 or score["rows"] < 1000:
            continue
        usage = str(meta.loc[meta[id_col] == b_id, usage_col].values)
        for key in candidates:
            if key.lower() in usage.lower():
                candidates[key].append((b_id, score["avg_kw"], score["coverage_pct"]))
                break
    for key, items in candidates.items():
        items.sort(key=lambda x: abs(x[1] - 250.0))  # prefer ~250 kW class
        print(f"\n{key} (top 8 by proximity to 250 kW avg, >=95% coverage):")
        for b_id, avg_kw, cov in items[:8]:
            print(f"  {b_id:<28} avg {avg_kw:>7.1f} kW  coverage {cov}%")


async def _main() -> None:
    parser = argparse.ArgumentParser(
        description="Import real BDG2 building electricity into the GridGuard Enterprise demo."
    )
    parser.add_argument("--days", type=int, default=90, help="history window in days")
    parser.add_argument("--list-meters", action="store_true", help="show target meters and exit")
    parser.add_argument("--list-buildings", action="store_true", help="score candidate BDG2 buildings")
    args = parser.parse_args()

    if args.list_buildings:
        await _list_buildings()
        return

    importer = BDG2Importer(window_days=args.days)
    result = await importer.import_to_db(list_only=args.list_meters)
    print("Result:", result)


if __name__ == "__main__":
    asyncio.run(_main())
