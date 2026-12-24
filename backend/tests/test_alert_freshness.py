"""
QA: alert freshness rules.

- Bill-spike alerts are re-derived from the meter's actual readings at read
  time and must quote exactly the projection the Bill Analysis page shows
  (GET /api/insights/bill-estimate) — never a stale seeded figure.
- Wastage (ghost-power) alerts must describe ONE appliance: the title, the
  body and the metadata all carry the same current catalog name.
- Wastage alerts whose avoidable savings round to ₹0 are suppressed.
"""

import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD


@pytest.mark.asyncio
async def test_bill_spike_alert_matches_bill_estimate():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/api/auth/login", json={"email": "basic@demo.gridguard", "password": DEMO_PASSWORD}
        )
        hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

        meters = (await client.get("/api/meters", headers=hdr)).json()
        main_m = next(m for m in meters if m["meter_type"] == "main")
        bill = (
            await client.get(f"/api/insights/bill-estimate?meter_id={main_m['id']}", headers=hdr)
        ).json()

        alerts = (await client.get("/api/alerts", headers=hdr)).json()
        spikes = [a for a in alerts["items"] if a["alert_type"] == "bill_spike"]

        if bill["bill_spike_detected"]:
            # the page flags a spike → the alert must exist and quote the page
            assert len(spikes) == 1
            body = spikes[0]["message"]
            expected = f"₹{bill['projected_cost_inr']:,.0f}"
            assert expected in body, f"alert body {body!r} lacks the page projection {expected!r}"
            # the stale seeded figure must be gone
            assert "₹4,850" not in body and "₹4,850" not in spikes[0]["title"]
        else:
            # the page no longer flags a spike → the alert must be suppressed
            assert spikes == []


@pytest.mark.asyncio
async def test_wastage_alerts_consistent_and_nonzero():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/api/auth/login", json={"email": "pro@demo.gridguard", "password": DEMO_PASSWORD}
        )
        hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

        alerts = (await client.get("/api/alerts", headers=hdr)).json()
        wastage = [a for a in alerts["items"] if a["alert_type"] == "wastage"]
        assert wastage, "demo pro org should have ghost-power wastage alerts"

        for a in wastage:
            meta = a.get("metadata_json") or {}
            name = meta.get("appliance_name")
            room = meta.get("room_name")
            if name and room:
                # title, body and metadata describe the same appliance
                assert name in a["title"], f"title {a['title']!r} lacks current name {name!r}"
                assert name in a["message"], f"body lacks current name {name!r}"
            # savings must not round to ₹0
            assert round(float(meta.get("potential_inr", 0.0))) > 0, (
                f"wastage alert with ₹0 avoidable savings surfaced: {a['title']!r}"
            )
