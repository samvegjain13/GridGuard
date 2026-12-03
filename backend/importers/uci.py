"""
UCI Individual Household Electric Power Consumption — real dataset importer.

Source: https://archive.ics.uci.edu/dataset/235 (1-minute resolution, a real
household, Dec 2006 – Nov 2010, ~2.07M readings, whole-home + 3 sub-circuits).

What this does
--------------
Reads REAL minute-level measurements and writes them into `power_readings`
for the demo household MAIN meters (Basic + Pro orgs), shifted onto the
current calendar so the series ends "now" and the live 30-second simulator
continues seamlessly from real history.

Honesty rules honored:
  - Every imported row keeps `is_simulated = True` (DB check constraint) —
    the demo is a replay of real measurements, not live metering.
  - The source dataset and window are printed and documented in
    PROJECT_CONTEXT.md.

Usage (from backend/):
    python -m importers.uci                 # import 90 days for basic+pro
    python -m importers.uci --days 60
    python -m importers.uci --list-meters   # show what would be written
"""

from __future__ import annotations

import argparse
import asyncio
import urllib.request
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from sqlalchemy import delete, insert, select

from app.database import AsyncSessionLocal
from app.models.building import Building
from app.models.enums import MeterType
from app.models.meter import Meter
from app.models.power_reading import PowerReading
from importers.stubs import BaseDatasetImporter

DATASET_URL = (
    "https://archive.ics.uci.edu/static/public/235/"
    "individual+household+electric+power+consumption.zip"
)
DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "uci"
TXT_PATH = DATA_DIR / "household_power_consumption.txt"

DEMO_ORG_EMAILS = ["basic@demo.gridguard", "pro@demo.gridguard"]
COLUMNS = ["Date", "Time", "Global_active_power"]

# Residential demo meters replay the real house at its true scale (factor 1.0).
SCALE_FACTOR = 1.0


def ensure_dataset() -> Path:
    """Download + extract the UCI dataset if it is not present yet."""
    if TXT_PATH.exists():
        return TXT_PATH
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = DATA_DIR / "household_power_consumption.zip"
    if not zip_path.exists():
        print(f"Downloading UCI dataset (~20 MB) from {DATASET_URL} ...")
        urllib.request.urlretrieve(DATASET_URL, zip_path)
    with zipfile.ZipFile(zip_path) as zf:
        zf.extractall(DATA_DIR)
    if not TXT_PATH.exists():
        raise FileNotFoundError("Dataset extracted but text file not found.")
    return TXT_PATH


def load_dataset(window_days: int) -> pd.DataFrame:
    """
    Parse the dataset and keep the last `window_days` of valid readings.
    Returns a DataFrame indexed by minute timestamp with column
    `power_kw` (real whole-home active power).
    """
    print("Parsing dataset (this takes ~1 minute on first run) ...")
    df = pd.read_csv(
        TXT_PATH,
        sep=";",
        usecols=COLUMNS,
        dtype={c: "float64" for c in COLUMNS[2:]},
        na_values=["?"],
    )
    df = df.dropna(subset=["Global_active_power"])
    dt = pd.to_datetime(
        df["Date"] + " " + df["Time"], format="%d/%m/%Y %H:%M:%S"
    )
    df = df.set_index(dt).sort_index()
    df = df[~df.index.duplicated(keep="first")]
    df = df.rename(columns={"Global_active_power": "power_kw"})

    end = df.index[-1]
    start = end - pd.Timedelta(days=window_days)
    window = df[df.index >= start][["power_kw"]]
    print(
        f"Real window: {window.index[0]} -> {window.index[-1]} "
        f"({len(window):,} minute-level readings)"
    )
    return window


async def resolve_target_meters(db) -> list[dict]:
    """Find the MAIN meters of the demo household orgs (basic + pro)."""
    from app.models.user import User

    targets: list[dict] = []
    for email in DEMO_ORG_EMAILS:
        user = (
            (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        )
        if user is None or user.org_id is None:
            print(f"  ! no user/org for {email} — skipped")
            continue
        meters = (
            (
                await db.execute(
                    select(Meter, Building)
                    .join(Building, Meter.building_id == Building.id)
                    .where(
                        Building.org_id == user.org_id,
                        Meter.meter_type == MeterType.MAIN,
                    )
                )
            )
            .all()
        )
        for meter, building in meters:
            targets.append(
                {
                    "email": email,
                    "meter_id": meter.id,
                    "meter_label": meter.label,
                    "building": building.name,
                }
            )
    return targets


class UCIHouseholdImporter(BaseDatasetImporter):
    """Imports real UCI household readings into the demo household meters."""

    def __init__(self, window_days: int = 90):
        self.window_days = window_days

    def import_data(self, source_path: str = "") -> pd.DataFrame:
        """Plain-Python entry point required by BaseDatasetImporter."""
        ensure_dataset()
        return load_dataset(self.window_days)

    async def import_to_db(self, list_only: bool = False) -> dict:
        txt = ensure_dataset()
        _ = txt  # readability: dataset presence checked before DB work

        async with AsyncSessionLocal() as db:
            targets = await resolve_target_meters(db)
            if not targets:
                return {"imported": 0, "reason": "no target meters found"}

            if list_only:
                for t in targets:
                    print(
                        f"  {t['email']}: {t['meter_label']} "
                        f"({t['building']}) -> meter {t['meter_id']}"
                    )
                return {"imported": 0, "targets": len(targets)}

            window = self.import_data()
            # Shift real timestamps so the series ends at the current minute:
            # live simulator readings then continue seamlessly from real data.
            target_end = datetime.utcnow().replace(second=0, microsecond=0)
            offset = target_end - window.index[-1].to_pydatetime()
            print(f"Shifting real readings by {offset} so history ends at {target_end} UTC")

            rows_per_meter = len(window)
            for t in targets:
                meter_id = t["meter_id"]
                db_start = (window.index[0] + offset).to_pydatetime()
                db_end = target_end

                # Replace any existing readings for this meter in the window
                res = await db.execute(
                    delete(PowerReading).where(
                        PowerReading.meter_id == meter_id,
                        PowerReading.recorded_at >= db_start,
                    )
                )
                deleted = res.rowcount or 0

                inserted = 0
                chunk: list[dict] = []
                for ts, row in window.iterrows():
                    kw = float(row["power_kw"]) * SCALE_FACTOR
                    moment = (ts + offset).to_pydatetime()
                    win_end = moment + timedelta(minutes=1)
                    chunk.append(
                        {
                            "meter_id": meter_id,
                            "window_start": moment,
                            "window_end": win_end,
                            "avg_power_w": round(kw * 1000.0, 2),
                            "max_power_w": round(kw * 1000.0, 2),
                            "min_power_w": round(kw * 1000.0, 2),
                            "energy_kwh": round(kw / 60.0, 6),
                            "interval_seconds": 60,
                            "sample_count": 1,
                            "is_simulated": True,
                            "recorded_at": moment,
                        }
                    )
                    if len(chunk) >= 10_000:
                        await db.execute(insert(PowerReading), chunk)
                        inserted += len(chunk)
                        chunk.clear()
                if chunk:
                    await db.execute(insert(PowerReading), chunk)
                    inserted += len(chunk)

                await db.commit()
                print(
                    f"  {t['meter_label']}: deleted {deleted:,} synthetic rows, "
                    f"inserted {inserted:,} REAL readings "
                    f"({db_start:%Y-%m-%d %H:%M} -> {db_end:%Y-%m-%d %H:%M} UTC)"
                )

            return {
                "imported": rows_per_meter * len(targets),
                "meters": len(targets),
                "window_days": self.window_days,
                "source": "UCI Individual Household Electric Power Consumption",
                "shifted_to_end_at": target_end.isoformat(),
            }


async def _main() -> None:
    parser = argparse.ArgumentParser(
        description="Import real UCI household readings into GridGuard demo meters."
    )
    parser.add_argument("--days", type=int, default=90, help="history window in days")
    parser.add_argument(
        "--list-meters", action="store_true", help="show target meters and exit"
    )
    args = parser.parse_args()

    importer = UCIHouseholdImporter(window_days=args.days)
    result = await importer.import_to_db(list_only=args.list_meters)
    print("Result:", result)


if __name__ == "__main__":
    asyncio.run(_main())
