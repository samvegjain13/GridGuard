"""
Endpoint tests for the hourly forecast route: auth, tier gating, org scoping
and response shape.
"""

import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD


async def _login(client: AsyncClient, email: str) -> dict:
    r = await client.post("/api/auth/login", json={"email": email, "password": DEMO_PASSWORD})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_hourly_endpoint_auth_tier_and_shape():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. unauthenticated -> 401
        anon = await client.get("/api/forecast/hourly", params={"horizon_hours": 24})
        assert anon.status_code in (401, 403)

        # 2. PRO tier -> 403 (hourly forecasting is enterprise-gated, like daily)
        pro_hdr = await _login(client, "pro@demo.gridguard")
        pro_res = await client.get("/api/forecast/hourly", headers=pro_hdr, params={"horizon_hours": 24})
        assert pro_res.status_code == 403

        # 3. BASIC tier -> 403
        basic_hdr = await _login(client, "basic@demo.gridguard")
        basic_res = await client.get("/api/forecast/hourly", headers=basic_hdr, params={"horizon_hours": 24})
        assert basic_res.status_code == 403

        # 4. ENTERPRISE -> 200 with the full response shape
        ent_hdr = await _login(client, "enterprise@demo.gridguard")
        meters = await client.get("/api/meters", headers=ent_hdr)
        main_meter = next(m for m in meters.json() if m["meter_type"] == "main")
        res = await client.get(
            "/api/forecast/hourly",
            headers=ent_hdr,
            params={"meter_id": main_meter["id"], "horizon_hours": 24},
        )
        assert res.status_code == 200
        body = res.json()
        assert len(body["points"]) == 24
        assert body["peak"]["hour_start"]
        assert body["peak"]["predicted_w"] >= 0
        em = body["model_info"]["eval_metrics"]
        assert em["backtest_folds"] >= 2
        assert em["wape_percent"] is not None
        assert em["reliability"] in ("stable", "moderate", "volatile")
        assert em["_disclaimer"].startswith("Rolling-origin backtest")
        # model metadata persisted
        assert body["model_info"]["model_name"] in (
            "gbm_quantile_recursive_hourly",
            "seasonal_profile_hourly",
        )


@pytest.mark.asyncio
async def test_hourly_endpoint_org_scoping():
    """An enterprise user must not forecast another org's meter."""
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ent_hdr = await _login(client, "enterprise@demo.gridguard")
        pro_hdr = await _login(client, "pro@demo.gridguard")
        pro_meters = await client.get("/api/meters", headers=pro_hdr)
        pro_main = next(m for m in pro_meters.json() if m["meter_type"] == "main")
        res = await client.get(
            "/api/forecast/hourly",
            headers=ent_hdr,
            params={"meter_id": pro_main["id"], "horizon_hours": 24},
        )
        assert res.status_code == 403


@pytest.mark.asyncio
async def test_hourly_endpoint_horizon_bounds():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        ent_hdr = await _login(client, "enterprise@demo.gridguard")
        meters = await client.get("/api/meters", headers=ent_hdr)
        main_meter = next(m for m in meters.json() if m["meter_type"] == "main")
        bad = await client.get(
            "/api/forecast/hourly",
            headers=ent_hdr,
            params={"meter_id": main_meter["id"], "horizon_hours": 100},
        )
        assert bad.status_code == 422  # horizon constrained to 6..48
