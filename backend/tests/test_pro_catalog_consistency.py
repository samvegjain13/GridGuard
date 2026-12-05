"""
Entity-consistency: the three Pro appliance pages (Appliance Meters, Appliance
History, Appliance Optimization) must all present the SAME appliance catalog.

- Appliance Meters reads /api/meters (appliance-type meters)
- Appliance History reads /analytics/appliance-breakdown (per-appliance 30d)
- Appliance Optimization reads /insights/optimization (real wastage alerts)
- Ghost power / alerts read /api/alerts (ghost consumption)

This test asserts those endpoints agree on the appliance set for the Pro org,
and that no pre-UK-DALE fixture names survive anywhere.
"""

import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD

UKDALE_SET = {
    "Kettle", "TV", "Washing Machine", "Router", "Refrigerator", "Dishwasher", "Microwave",
}
FORBIDDEN_FIXTURES = {
    "Split AC 1.5T", "Split AC 2.0T", "Desert Cooler", "Storage Geyser 25L",
    "Server Inrow AC-02", "Commercial Refrigerator", "Workstation Pod Loops",
}


@pytest.mark.asyncio
async def test_pro_pages_share_one_appliance_catalog():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/api/auth/login", json={"email": "pro@demo.gridguard", "password": DEMO_PASSWORD}
        )
        hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

        # 1. Appliance Meters source: /api/meters appliance-type meters
        meters = (await client.get("/api/meters", headers=hdr)).json()
        appliance_meters = [
            m for m in meters
            if (m["meter_type"].value if hasattr(m["meter_type"], "value") else m["meter_type"]) == "appliance"
        ]
        meter_names = {m["label"].replace(" CT", "").strip() for m in appliance_meters}

        # 2. Appliance History source: /analytics/appliance-breakdown
        buildings = (await client.get("/api/org/buildings", headers=hdr)).json()
        building_id = buildings[0]["id"]
        breakdown = (
            await client.get(
                f"/api/analytics/appliance-breakdown?building_id={building_id}&days=30",
                headers=hdr,
            )
        ).json()
        breakdown_names = {it["appliance_name"] for it in breakdown["items"]}

        # 3. Appliance Optimization source: /insights/optimization (real alerts)
        opt = (await client.get("/api/insights/optimization", headers=hdr)).json()
        opt_names = {s["appliance_name"] for s in opt["suggestions"]}

        # 4. Alerts / ghost power source: /api/alerts
        alerts = (await client.get("/api/alerts", headers=hdr)).json()
        alert_names = {
            (a.get("metadata_json") or {}).get("appliance_name")
            for a in alerts.get("items", [])
            if (a.get("metadata_json") or {}).get("appliance_name")
        }

        # The three pages must agree with the meter catalog
        assert meter_names == UKDALE_SET, f"meter catalog mismatch: {meter_names}"
        assert breakdown_names == UKDALE_SET, f"breakdown mismatch: {breakdown_names}"
        # optimization + alerts draw from the real catalog (a subset is fine —
        # only appliances with detected waste appear)
        assert opt_names <= UKDALE_SET, f"optimization has non-catalog appliances: {opt_names - UKDALE_SET}"
        assert alert_names <= UKDALE_SET, f"alerts have non-catalog appliances: {alert_names - UKDALE_SET}"

        # no orphan fixture names anywhere
        for name in FORBIDDEN_FIXTURES:
            assert name not in meter_names, f"orphan fixture '{name}' in meters"
            assert name not in breakdown_names, f"orphan fixture '{name}' in breakdown"
            assert name not in opt_names, f"orphan fixture '{name}' in optimization"
            assert name not in alert_names, f"orphan fixture '{name}' in alerts"


@pytest.mark.asyncio
async def test_pro_frontend_has_no_hardcoded_appliance_fixtures():
    """
    Static guard: the Pro page sources must not carry hardcoded appliance
    fixture arrays. Reads the TSX files directly — if someone re-introduces a
    fixture array, this fails before the pages can disagree again.
    """
    import os

    base = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "src", "pages")
    pro_pages = ["ApplianceMeters.tsx", "ApplianceHistory.tsx", "LeakDetective.tsx"]
    forbidden = [
        "Split AC 1.5T (Master BR)", "Split AC 2.0T (Boardroom)", "Server Inrow AC-02",
        "Commercial Refrigerator", "Water Heater Geyser 25L", "Workstation Pod Loops",
        "Guest Wing", "Pantry Hub",
    ]
    for f in pro_pages:
        path = os.path.join(base, f)
        assert os.path.exists(path), f"{f} missing"
        text = open(path, encoding="utf-8").read()
        for name in forbidden:
            assert name not in text, f"hardcoded fixture '{name}' found in {f}"
