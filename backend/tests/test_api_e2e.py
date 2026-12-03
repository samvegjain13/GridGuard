import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD


@pytest.mark.asyncio
async def test_e2e_auth_tier_gating_and_analytics():
    await seed_demo_data()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Health check
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        # 2. Login as BASIC user
        login_basic = await client.post(
            "/api/auth/login",
            json={"email": "basic@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login_basic.status_code == 200
        basic_token = login_basic.json()["access_token"]
        basic_hdr = {"Authorization": f"Bearer {basic_token}"}

        # 3. Verify /me & effective tier = BASIC
        me_basic = await client.get("/api/auth/me", headers=basic_hdr)
        assert me_basic.status_code == 200
        assert me_basic.json()["effective_tier"] == "BASIC"

        # 4. BASIC user can list meters and view daily consumption, but is 403 blocked on ENTERPRISE
        meters_basic = await client.get("/api/meters", headers=basic_hdr)
        assert meters_basic.status_code == 200
        assert len(meters_basic.json()) >= 1
        m_id = meters_basic.json()[0]["id"]

        daily = await client.get(f"/api/analytics/consumption/daily?meter_id={m_id}&days=30", headers=basic_hdr)
        assert daily.status_code == 200
        assert daily.json()["is_simulated"] is True
        assert len(daily.json()["items"]) >= 28

        ent_blocked = await client.get("/api/analytics/building-comparison", headers=basic_hdr)
        assert ent_blocked.status_code == 403

        # 5. Login as ENTERPRISE user & verify 90-day SARIMAX forecast
        login_ent = await client.post(
            "/api/auth/login",
            json={"email": "enterprise@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login_ent.status_code == 200
        ent_hdr = {"Authorization": f"Bearer {login_ent.json()['access_token']}"}

        comp = await client.get("/api/analytics/building-comparison", headers=ent_hdr)
        assert comp.status_code == 200
        assert len(comp.json()["items"]) == 3

        ent_meters = await client.get("/api/meters", headers=ent_hdr)
        main_ent_meter = next(m for m in ent_meters.json() if m["meter_type"] == "main")
        fc = await client.get(f"/api/forecast/consumption?meter_id={main_ent_meter['id']}&days=7", headers=ent_hdr)
        assert fc.status_code == 200
        fc_json = fc.json()
        assert fc_json["forecast_type"].startswith("ML Forecast (SARIMAX)") or (
            fc_json["forecast_type"] == "Seasonal Profile Forecast"
        )
        # Weather-aware runs append the suffix; temperature-free fallback does not.
        assert fc_json["forecast_type"] in (
            "ML Forecast (SARIMAX)",
            "ML Forecast (SARIMAX) · weather-aware",
            "Seasonal Profile Forecast",
        )
        assert len(fc_json["points"]) == 7
        assert "_disclaimer" in fc_json["model_info"]["eval_metrics"]

        # 6. WS & SSE tickets
        ws_t = await client.post("/api/auth/ws-ticket", headers=ent_hdr)
        assert ws_t.status_code == 200 and "ticket" in ws_t.json()
        sse_t = await client.post("/api/auth/sse-ticket", headers=ent_hdr)
        assert sse_t.status_code == 200 and "ticket" in sse_t.json()

        # 7. Login as PRO user & verify Pro endpoints
        login_pro = await client.post(
            "/api/auth/login",
            json={"email": "pro@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login_pro.status_code == 200
        pro_hdr = {"Authorization": f"Bearer {login_pro.json()['access_token']}"}

        pro_bld = await client.get("/api/org/buildings", headers=pro_hdr)
        assert pro_bld.status_code == 200 and len(pro_bld.json()) >= 1
        b_id = pro_bld.json()[0]["id"]

        pro_brk = await client.get(f"/api/analytics/appliance-breakdown?building_id={b_id}&days=30", headers=pro_hdr)
        assert pro_brk.status_code == 200 and len(pro_brk.json()["items"]) > 0

        pro_opt = await client.get("/api/insights/optimization", headers=pro_hdr)
        assert pro_opt.status_code == 200 and len(pro_opt.json()["suggestions"]) > 0

        # 8. Login as ADMIN and verify simulator controls
        login_adm = await client.post(
            "/api/auth/login",
            json={"email": "admin@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login_adm.status_code == 200
        adm_hdr = {"Authorization": f"Bearer {login_adm.json()['access_token']}"}

        sim_status = await client.get("/api/simulator/status", headers=adm_hdr)
        assert sim_status.status_code == 200
        assert "readings" in sim_status.json()
