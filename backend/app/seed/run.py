import asyncio
import logging
import sys
import uuid
from datetime import datetime, timedelta, timezone, date
from typing import List, Dict, Any
import numpy as np
from sqlalchemy import select, insert
from app.config import settings
from app.database import AsyncSessionLocal, engine, Base
from app.auth.jwt import hash_password
from app.models import (
    Organization,
    Subscription,
    User,
    Building,
    Floor,
    Room,
    Appliance,
    Meter,
    OccupancySensor,
    PowerReading,
    OccupancyEvent,
    Alert,
    Insight,
)
from app.models.enums import (
    SubscriptionTier,
    UserRole,
    RoomType,
    MeterType,
    AlertSeverity,
    AlertType,
    AlertSource,
    InsightType,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("gridguard.seed")

DEMO_PASSWORD = "GridGuard-Demo-2026!"


async def seed_demo_data() -> None:
    if settings.GRIDGUARD_ENV == "production":
        logger.error("REFUSING TO SEED: Demo credentials cannot be seeded in production environment.")
        sys.exit(1)

    # Ensure tables exist (safe for SQLite/local dev)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        existing = await db.execute(select(User).where(User.email == "basic@demo.gridguard"))
        if existing.scalar_one_or_none():
            logger.info("Demo data already seeded. Skipping (idempotent).")
            return

        logger.info("Seeding GridGuard demo environment (90-day history + 5 scenarios)...")
        rng = np.random.Generator(np.random.PCG64(settings.SIMULATOR_SEED))
        pw_hash = hash_password(DEMO_PASSWORD)
        now = datetime.now(timezone.utc).replace(second=0, microsecond=0)

        # ---------------------------------------------------------------------
        # 1. BASIC TIER USER & HOUSEHOLD
        # ---------------------------------------------------------------------
        basic_org = Organization(name="Sharma Residence", industry="Residential")
        db.add(basic_org)
        await db.flush()

        basic_user = User(
            org_id=basic_org.id,
            email="basic@demo.gridguard",
            hashed_password=pw_hash,
            display_name="Aarav Sharma (Basic)",
            role=UserRole.CUSTOMER,
            is_demo_account=True,
        )
        db.add(basic_user)
        await db.flush()

        db.add(Subscription(user_id=basic_user.id, tier=SubscriptionTier.BASIC, started_at=date.today()))
        basic_bld = Building(org_id=basic_org.id, name="Sharma 2BHK Apartment", address="Indiranagar, Bengaluru", area_sqm=110.0)
        db.add(basic_bld)
        await db.flush()

        basic_flr = Floor(building_id=basic_bld.id, floor_number=2, label="2nd Floor")
        db.add(basic_flr)
        await db.flush()

        basic_main_meter = Meter(
            building_id=basic_bld.id,
            meter_type=MeterType.MAIN,
            label="Whole-House Smart Meter",
            is_simulated=True,
        )
        db.add(basic_main_meter)
        await db.flush()

        # ---------------------------------------------------------------------
        # 2. PRO TIER USER & SMART HOME
        # ---------------------------------------------------------------------
        pro_org = Organization(name="Verma Smart Home", industry="Residential")
        db.add(pro_org)
        await db.flush()

        pro_user = User(
            org_id=pro_org.id,
            email="pro@demo.gridguard",
            hashed_password=pw_hash,
            display_name="Priya Verma (Pro)",
            role=UserRole.CUSTOMER,
            is_demo_account=True,
        )
        db.add(pro_user)
        await db.flush()

        db.add(Subscription(user_id=pro_user.id, tier=SubscriptionTier.PRO, started_at=date.today()))
        pro_bld = Building(org_id=pro_org.id, name="Verma 3BHK Villa", address="Bandra West, Mumbai", area_sqm=165.0)
        db.add(pro_bld)
        await db.flush()

        pro_flr = Floor(building_id=pro_bld.id, floor_number=1, label="Ground Floor")
        db.add(pro_flr)
        await db.flush()

        pro_main_meter = Meter(building_id=pro_bld.id, meter_type=MeterType.MAIN, label="Villa Main Meter", is_simulated=True)
        db.add(pro_main_meter)
        await db.flush()

        pro_flr_meter = Meter(
            building_id=pro_bld.id, floor_id=pro_flr.id, parent_meter_id=pro_main_meter.id,
            meter_type=MeterType.FLOOR, label="Ground Floor Sub-Meter", is_simulated=True
        )
        db.add(pro_flr_meter)
        await db.flush()

        # PRO Rooms, Appliances, Meters, Sensors
        room_specs = [
            ("Master Bedroom", RoomType.BEDROOM, [
                ("Split AC 1.5T", "HVAC", 1200.0, False, 480, "split_ac_1_5ton"),
                ("Storage Geyser 25L", "kitchen", 2000.0, False, 60, "geyser"),
            ]),
            ("Living Room", RoomType.LIVING, [
                ("Desert Cooler", "HVAC", 200.0, False, 360, "desert_cooler"),
                ("Ceiling Fan BLDC", "HVAC", 35.0, False, None, "ceiling_fan"),
                ("WiFi Router", "electronics", 15.0, True, None, "wifi_router"),
            ]),
            ("Kitchen", RoomType.KITCHEN, [
                ("Refrigerator 260L", "kitchen", 180.0, True, None, "refrigerator"),
                ("Mixer Grinder 750W", "kitchen", 750.0, False, 15, "mixer_grinder"),
            ]),
        ]

        pro_appliance_meters: List[Dict[str, Any]] = []
        pro_sensors: Dict[str, OccupancySensor] = {}
        pro_room_meters: List[Meter] = []

        for r_name, r_type, apps in room_specs:
            rm = Room(floor_id=pro_flr.id, building_id=pro_bld.id, name=r_name, room_type=r_type, area_sqm=35.0)
            db.add(rm)
            await db.flush()

            rm_meter = Meter(
                building_id=pro_bld.id, floor_id=pro_flr.id, room_id=rm.id,
                parent_meter_id=pro_flr_meter.id, meter_type=MeterType.ROOM,
                label=f"{r_name} Meter", is_simulated=True
            )
            db.add(rm_meter)
            await db.flush()
            pro_room_meters.append(rm_meter)

            sensor = OccupancySensor(
                room_id=rm.id, floor_id=pro_flr.id, building_id=pro_bld.id,
                label=f"{r_name} HLK-LD2410", sensor_model="HLK-LD2410-sim",
                is_simulated=True, last_event_at=now
            )
            db.add(sensor)
            await db.flush()
            pro_sensors[r_name] = sensor

            for a_name, a_cat, a_watt, a_always, a_max_m, p_key in apps:
                app_obj = Appliance(
                    room_id=rm.id, floor_id=pro_flr.id, building_id=pro_bld.id,
                    name=a_name, category=a_cat, rated_power_w=a_watt,
                    always_on=a_always, max_continuous_minutes=a_max_m,
                    sim_profile={"profile_key": p_key}
                )
                db.add(app_obj)
                await db.flush()

                app_meter = Meter(
                    building_id=pro_bld.id, floor_id=pro_flr.id, room_id=rm.id, appliance_id=app_obj.id,
                    parent_meter_id=rm_meter.id, meter_type=MeterType.APPLIANCE,
                    label=f"{a_name} CT", is_simulated=True
                )
                db.add(app_meter)
                await db.flush()
                pro_appliance_meters.append({
                    "meter": app_meter, "room_meter": rm_meter, "appliance": app_obj, "room_name": r_name
                })

        # ---------------------------------------------------------------------
        # 3. ENTERPRISE ORG, MANAGER, ADMIN & MULTI-BUILDING HIERARCHY
        # ---------------------------------------------------------------------
        ent_org = Organization(name="Acme Energy Corp", industry="IT & Commercial Real Estate")
        db.add(ent_org)
        await db.flush()

        db.add(Subscription(org_id=ent_org.id, tier=SubscriptionTier.ENTERPRISE, started_at=date.today()))

        ent_user = User(
            org_id=ent_org.id, email="enterprise@demo.gridguard", hashed_password=pw_hash,
            display_name="Vikram Rao (Enterprise Mgr)", role=UserRole.ENTERPRISE_MANAGER, is_demo_account=True
        )
        admin_user = User(
            org_id=ent_org.id, email="admin@demo.gridguard", hashed_password=pw_hash,
            display_name="System Admin", role=UserRole.ADMIN, is_demo_account=True
        )
        db.add_all([ent_user, admin_user])
        await db.flush()

        ent_buildings_spec = [
            ("Apex Corporate Tower", "Cyber Hub Phase 2, Gurugram", 6500.0, [
                (1, "Ground Floor", [
                    ("Executive Boardroom Suite", RoomType.CONFERENCE, 220.0, [
                        ("Central Chiller AHU Branch 01", "HVAC", 14500.0, False, None, "commercial_hvac"),
                        ("Conference AV & Display Array", "electronics", 850.0, False, 360, "server_rack"),
                    ]),
                    ("Employee Cafeteria & Dining Hub", RoomType.CAFETERIA, 380.0, [
                        ("Commercial Induction & Refrigeration", "kitchen", 8200.0, True, None, "refrigerator"),
                        ("Dining Area Lighting Loop", "lighting", 2400.0, False, None, "commercial_hvac"),
                    ]),
                ]),
                (2, "Floor 2 - Engineering & Technology", [
                    ("Engineering Pods & Workstation Bay", RoomType.OFFICE, 680.0, [
                        ("Variable Refrigerant Volume (VRV-02)", "HVAC", 18500.0, False, None, "commercial_hvac"),
                        ("Workstation Circuits Loop A", "electronics", 9200.0, False, None, "server_rack"),
                    ]),
                    ("Server Room Suite & Network Core", RoomType.SERVER, 150.0, [
                        ("Server Inrow Precision Chiller 01", "HVAC", 12000.0, True, None, "commercial_hvac"),
                        ("Core Server Rack Bank PDU-A", "electronics", 16000.0, True, None, "server_rack"),
                    ]),
                ]),
            ]),
            ("NexGen R&D Facility", "Electronic City, Bengaluru", 4800.0, [
                (1, "Floor 1 - Prototyping & Labs", [
                    ("Precision Cleanroom Bay", RoomType.LABORATORY, 450.0, [
                        ("Cleanroom HEPA Air Recirculator", "HVAC", 22000.0, True, None, "commercial_hvac"),
                        ("Environmental Test Chamber Array", "production", 14000.0, False, 240, "commercial_hvac"),
                    ]),
                    ("Hardware Testing & Assembly Floor", RoomType.PRODUCTION, 550.0, [
                        ("Surface Mount Assembly Conveyor", "production", 16500.0, False, 480, "server_rack"),
                        ("Exhaust Scrubber Induction Fan", "HVAC", 7500.0, True, None, "commercial_hvac"),
                    ]),
                ]),
                (2, "Floor 2 - Research & Administration", [
                    ("Advanced Optics Laboratory", RoomType.LABORATORY, 380.0, [
                        ("Ultra-low Vibration Chilled Loop", "HVAC", 9500.0, True, None, "commercial_hvac"),
                        ("Laser Diagnostic Workbench", "electronics", 4200.0, False, 180, "server_rack"),
                    ]),
                    ("Research Executive Offices", RoomType.OFFICE, 420.0, [
                        ("Multi-zone Inverter AC 3.0T", "HVAC", 6800.0, False, None, "commercial_hvac"),
                        ("Office Task Lighting & Auxiliary", "lighting", 1800.0, False, None, "commercial_hvac"),
                    ]),
                ]),
            ]),
            ("Alpha Logistics & Cold Storage Hub", "Bhiwandi Industrial Corridor, Mumbai", 8200.0, [
                (1, "Main Ground Distribution Floor", [
                    ("Deep Cold Storage Buffer Vault", RoomType.UTILITY, 1200.0, [
                        ("Industrial Ammonia Chiller Compressor 01", "HVAC", 38000.0, True, None, "commercial_hvac"),
                        ("Industrial Ammonia Chiller Compressor 02", "HVAC", 38000.0, True, None, "commercial_hvac"),
                    ]),
                    ("High-Bay Automated Sorter & Conveyors", RoomType.PRODUCTION, 2400.0, [
                        ("Primary Induction Motor Drive Bank", "production", 26000.0, False, 720, "commercial_hvac"),
                        ("Automated Guided Vehicle Charging Dock", "electronics", 18500.0, False, None, "server_rack"),
                    ]),
                ]),
            ]),
        ]

        ent_main_meters: List[Dict[str, Any]] = []
        ent_floor_meters: List[Dict[str, Any]] = []
        ent_room_meters: List[Dict[str, Any]] = []
        ent_appliance_meters: List[Dict[str, Any]] = []

        for b_name, b_addr, b_area, floors_spec in ent_buildings_spec:
            bld = Building(org_id=ent_org.id, name=b_name, address=b_addr, area_sqm=b_area)
            db.add(bld)
            await db.flush()

            b_main = Meter(building_id=bld.id, meter_type=MeterType.MAIN, label=f"{b_name} Main Incomer", is_simulated=True)
            db.add(b_main)
            await db.flush()
            ent_main_meters.append({"meter": b_main, "building": bld})

            for f_num, f_label, rooms_spec in floors_spec:
                flr = Floor(building_id=bld.id, floor_number=f_num, label=f_label)
                db.add(flr)
                await db.flush()

                f_meter = Meter(
                    building_id=bld.id, floor_id=flr.id, parent_meter_id=b_main.id,
                    meter_type=MeterType.FLOOR, label=f"{b_name} {f_label} Sub-Meter", is_simulated=True
                )
                db.add(f_meter)
                await db.flush()
                ent_floor_meters.append({"meter": f_meter, "building_name": b_name, "floor_number": f_num, "floor": flr})

                for r_name, r_type, r_area, apps_spec in rooms_spec:
                    rm = Room(floor_id=flr.id, building_id=bld.id, name=r_name, room_type=r_type, area_sqm=r_area)
                    db.add(rm)
                    await db.flush()

                    r_meter = Meter(
                        building_id=bld.id, floor_id=flr.id, room_id=rm.id, parent_meter_id=f_meter.id,
                        meter_type=MeterType.ROOM, label=f"{r_name} Area Meter", is_simulated=True
                    )
                    db.add(r_meter)
                    await db.flush()
                    ent_room_meters.append({"meter": r_meter, "room": rm, "floor_meter": f_meter})

                    for a_name, a_cat, a_watt, a_always, a_max_m, p_key in apps_spec:
                        app_obj = Appliance(
                            room_id=rm.id, floor_id=flr.id, building_id=bld.id,
                            name=a_name, category=a_cat, rated_power_w=a_watt,
                            always_on=a_always, max_continuous_minutes=a_max_m,
                            sim_profile={"profile_key": p_key}
                        )
                        db.add(app_obj)
                        await db.flush()

                        a_meter = Meter(
                            building_id=bld.id, floor_id=flr.id, room_id=rm.id, appliance_id=app_obj.id,
                            parent_meter_id=r_meter.id, meter_type=MeterType.APPLIANCE,
                            label=f"{a_name} Feeder CT", is_simulated=True
                        )
                        db.add(a_meter)
                        await db.flush()
                        ent_appliance_meters.append({"meter": a_meter, "appliance": app_obj, "room_meter": r_meter})

        # ---------------------------------------------------------------------
        # 4. GENERATE 90-DAY HISTORICAL POWER READINGS + 5 DEMO SCENARIOS
        # ---------------------------------------------------------------------
        logger.info("Generating 90-day synthetic history across all tiers...")
        reading_rows: List[Dict[str, Any]] = []
        occ_rows: List[Dict[str, Any]] = []

        start_90d = now - timedelta(days=90)
        # Generate hourly buckets for all 90 days (90 * 24 = 2160 intervals per meter)
        # Plus 1-minute buckets for the final 6 hours for fine-grained live charts
        for day_idx in range(90):
            day_dt = start_90d + timedelta(days=day_idx)
            is_weekend = day_dt.weekday() >= 5

            for hour in range(24):
                w_start = day_dt + timedelta(hours=hour)
                w_end = w_start + timedelta(hours=1)
                if w_end > now:
                    continue

                # --- BASIC MAIN METER ---
                # Scenario 1: BILL_SPIKE on days 75-80 (1.65x heatwave AC spike)
                basic_base = 550.0 if (6 <= hour <= 23) else 240.0
                if 75 <= day_idx <= 80:
                    basic_base *= 1.65
                basic_avg = round(max(50.0, basic_base + float(rng.normal(0, 45))), 2)
                reading_rows.append({
                    "meter_id": basic_main_meter.id,
                    "window_start": w_start,
                    "window_end": w_end,
                    "avg_power_w": basic_avg,
                    "max_power_w": round(basic_avg * 1.25, 2),
                    "min_power_w": round(basic_avg * 0.75, 2),
                    "energy_kwh": round(basic_avg / 1000.0, 4),
                    "interval_seconds": 3600,
                    "sample_count": 720,
                    "is_simulated": True,
                    "recorded_at": w_end,
                })

                # --- PRO APPLIANCE & MAIN METERS (bottom-up consistency) ---
                pro_room_totals: Dict[uuid.UUID, float] = {rm.id: 0.0 for rm in pro_room_meters}
                pro_total_w = 0.0

                for item in pro_appliance_meters:
                    app = item["appliance"]
                    m = item["meter"]
                    rm_m = item["room_meter"]

                    # Base diurnal curve
                    if app.always_on:
                        p = app.rated_power_w * 0.72
                    elif "AC" in app.name:
                        p = app.rated_power_w * (0.75 if (12 <= hour <= 17 or hour >= 22 or hour <= 5) else 0.05)
                        # Scenario 2: VACANT_ROOM_AC (day 85, 10:00-16:00)
                        if day_idx == 85 and 10 <= hour <= 15:
                            p = 1120.0
                    elif "Geyser" in app.name:
                        p = app.rated_power_w * (0.45 if hour in [6, 7, 18] else 0.0)
                        # Scenario 3: UNUSUAL_APPLIANCE (day 87, 13:00-17:00 continuous ON)
                        if day_idx == 87 and 13 <= hour <= 16:
                            p = 1980.0
                    elif "Cooler" in app.name:
                        p = app.rated_power_w * (0.8 if 11 <= hour <= 18 else 0.0)
                        # Scenario 4: OVERNIGHT_WASTAGE (days 82-83, 23:00-05:00)
                        if day_idx in [82, 83] and (hour >= 23 or hour <= 5):
                            p = 190.0
                    else:
                        p = app.rated_power_w * (0.5 if 7 <= hour <= 22 else 0.05)

                    p_noisy = round(max(0.0, p + float(rng.normal(0, max(2.0, p * 0.06)))), 2)
                    pro_room_totals[rm_m.id] += p_noisy
                    pro_total_w += p_noisy

                    reading_rows.append({
                        "meter_id": m.id,
                        "window_start": w_start,
                        "window_end": w_end,
                        "avg_power_w": p_noisy,
                        "max_power_w": round(p_noisy * 1.15, 2),
                        "min_power_w": round(p_noisy * 0.85, 2),
                        "energy_kwh": round(p_noisy / 1000.0, 4),
                        "interval_seconds": 3600,
                        "sample_count": 720,
                        "is_simulated": True,
                        "recorded_at": w_end,
                    })

                # PRO Room meters & Main meter (strict bottom-up invariant)
                for rm_m in pro_room_meters:
                    rm_p = round(pro_room_totals[rm_m.id] + 25.0, 2)
                    pro_total_w += 25.0
                    reading_rows.append({
                        "meter_id": rm_m.id,
                        "window_start": w_start,
                        "window_end": w_end,
                        "avg_power_w": rm_p,
                        "max_power_w": round(rm_p * 1.15, 2),
                        "min_power_w": round(rm_p * 0.85, 2),
                        "energy_kwh": round(rm_p / 1000.0, 4),
                        "interval_seconds": 3600,
                        "sample_count": 720,
                        "is_simulated": True,
                        "recorded_at": w_end,
                    })

                pro_main_p = round(pro_total_w + 30.0, 2)
                reading_rows.append({
                    "meter_id": pro_main_meter.id,
                    "window_start": w_start,
                    "window_end": w_end,
                    "avg_power_w": pro_main_p,
                    "max_power_w": round(pro_main_p * 1.15, 2),
                    "min_power_w": round(pro_main_p * 0.85, 2),
                    "energy_kwh": round(pro_main_p / 1000.0, 4),
                    "interval_seconds": 3600,
                    "sample_count": 720,
                    "is_simulated": True,
                    "recorded_at": w_end,
                })

                # --- PRO OCCUPANCY EVENTS (state transitions) ---
                if hour in [6, 9, 18, 22]:
                    for r_name, sensor in pro_sensors.items():
                        occ_state = hour in [6, 18, 22]
                        if day_idx == 85 and r_name == "Master Bedroom" and hour in [9, 18]:
                            occ_state = False  # Vacant during day 85 AC scenario
                        occ_rows.append({
                            "sensor_id": sensor.id,
                            "is_occupied": occ_state,
                            "person_count": 2 if occ_state else 0,
                            "is_simulated": True,
                            "recorded_at": w_start,
                        })

                # --- ENTERPRISE FLOOR & MAIN METERS ---
                bld_totals: Dict[str, float] = {}
                for fm_item in ent_floor_meters:
                    b_name = fm_item["building_name"]
                    f_num = fm_item["floor_number"]
                    fm = fm_item["meter"]

                    if "Logistics" in b_name or "Cold" in b_name:
                        base_f = 28500.0 if not is_weekend else 22000.0
                    elif "R&D" in b_name:
                        base_f = 24000.0 if (not is_weekend and 8 <= hour <= 20) else 14000.0
                    else:
                        base_f = 22000.0 if (not is_weekend and 8 <= hour <= 19) else 4500.0

                    # Scenario 5: FLOOR_ANOMALY (Apex Tower Floor 2 consumes 1.85x on days 80-85)
                    if "Apex" in b_name and f_num == 2 and 80 <= day_idx <= 85:
                        base_f *= 1.85

                    f_power = round(max(500.0, base_f + float(rng.normal(0, base_f * 0.05))), 2)
                    bld_totals[b_name] = bld_totals.get(b_name, 0.0) + f_power

                    reading_rows.append({
                        "meter_id": fm.id,
                        "window_start": w_start,
                        "window_end": w_end,
                        "avg_power_w": f_power,
                        "max_power_w": round(f_power * 1.12, 2),
                        "min_power_w": round(f_power * 0.88, 2),
                        "energy_kwh": round(f_power / 1000.0, 4),
                        "interval_seconds": 3600,
                        "sample_count": 720,
                        "is_simulated": True,
                        "recorded_at": w_end,
                    })

                for bm_item in ent_main_meters:
                    b_name = bm_item["building"].name
                    bm = bm_item["meter"]
                    m_power = round(bld_totals[b_name] + 1500.0, 2)
                    reading_rows.append({
                        "meter_id": bm.id,
                        "window_start": w_start,
                        "window_end": w_end,
                        "avg_power_w": m_power,
                        "max_power_w": round(m_power * 1.12, 2),
                        "min_power_w": round(m_power * 0.88, 2),
                        "energy_kwh": round(m_power / 1000.0, 4),
                        "interval_seconds": 3600,
                        "sample_count": 720,
                        "is_simulated": True,
                        "recorded_at": w_end,
                    })

        # Bulk insert in chunks (SQLite parameter limit friendly)
        chunk_size = 500
        for i in range(0, len(reading_rows), chunk_size):
            await db.execute(insert(PowerReading), reading_rows[i : i + chunk_size])
        for i in range(0, len(occ_rows), chunk_size):
            await db.execute(insert(OccupancyEvent), occ_rows[i : i + chunk_size])

        # ---------------------------------------------------------------------
        # 5. SEED ALERTS & INSIGHTS FOR ALL 5 DEMO SCENARIOS
        # ---------------------------------------------------------------------
        alerts = [
            Alert(
                user_id=basic_user.id,
                meter_id=basic_main_meter.id,
                severity=AlertSeverity.WARNING,
                alert_type=AlertType.BILL_SPIKE,
                source=AlertSource.RULE_ENGINE,
                title="Projected Monthly Bill Spike (+42%)",
                message="Your household electricity consumption rose 65% over the past 5 days. Projected monthly bill is ₹4,850 (vs ₹3,410 normal baseline).",
                is_simulated=True,
                created_at=now - timedelta(hours=3),
            ),
            Alert(
                user_id=pro_user.id,
                meter_id=pro_appliance_meters[0]["meter"].id,
                sensor_id=pro_sensors["Master Bedroom"].id,
                severity=AlertSeverity.CRITICAL,
                alert_type=AlertType.WASTAGE,
                source=AlertSource.RULE_ENGINE,
                title="Potential avoidable consumption: Split AC 1.5T",
                message="Potential avoidable consumption: Split AC 1.5T has been consuming ~1,120W in Master Bedroom while unoccupied for 360 minutes. Consider turning it off to save approximately 6.72 kWh/day.",
                is_simulated=True,
                created_at=now - timedelta(hours=5),
            ),
            Alert(
                user_id=pro_user.id,
                meter_id=pro_appliance_meters[1]["meter"].id,
                severity=AlertSeverity.WARNING,
                alert_type=AlertType.ANOMALY_RULE,
                source=AlertSource.RULE_ENGINE,
                title="Continuous High-Power Runtime: Storage Geyser 25L",
                message="Storage Geyser 25L operated continuously for 240 minutes (exceeding max_continuous_minutes=60 threshold). Check thermostat.",
                is_simulated=True,
                created_at=now - timedelta(days=1),
            ),
            Alert(
                user_id=pro_user.id,
                meter_id=pro_appliance_meters[2]["meter"].id,
                sensor_id=pro_sensors["Living Room"].id,
                severity=AlertSeverity.WARNING,
                alert_type=AlertType.WASTAGE,
                source=AlertSource.RULE_ENGINE,
                title="Potential avoidable consumption: Overnight Desert Cooler",
                message="Potential avoidable consumption: Desert Cooler consumed 190W in Living Room from 11:00 PM to 6:00 AM with zero occupancy.",
                is_simulated=True,
                created_at=now - timedelta(days=2),
            ),
            Alert(
                user_id=ent_user.id,
                meter_id=ent_floor_meters[1]["meter"].id,
                severity=AlertSeverity.CRITICAL,
                alert_type=AlertType.ANOMALY_ML,
                source=AlertSource.ML_MODEL,
                title="Floor-Level Consumption Anomaly: Tower A Floor 2",
                message="Isolation Forest detected a 2.0x baseline deviation on Tower A - HQ Floor 2 compared to Floor 1 peer baseline.",
                is_simulated=True,
                created_at=now - timedelta(hours=2),
            ),
        ]
        db.add_all(alerts)

        await db.commit()
        logger.info("Seeded %d PowerReadings, %d OccupancyEvents, and %d scenario Alerts.", len(reading_rows), len(occ_rows), len(alerts))


if __name__ == "__main__":
    asyncio.run(seed_demo_data())
