"""
Data isolation tests for the live telemetry feed (WS / SSE / status polling).

Regression coverage: the WS ticket carried org_id as a UUID object while the
reading payloads carry it as a string, so the org comparison silently failed
and every WebSocket connection received every organization's meters.
"""
import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD
from app.simulator.engine import simulator_engine
from app.routers.realtime import _scope_readings
from app.auth.jwt import generate_ws_ticket

BASIC_ORG = "9d8c67a5-140e-4a6e-ac0a-d22a5a3debd1"
OTHER_ORG = "11111111-2222-3333-4444-555555555555"


def test_scope_readings_filters_by_org():
    event = {
        "event": "live_tick",
        "readings": [
            {"meter_id": "m-basic", "org_id": BASIC_ORG, "power_w": 100.0},
            {"meter_id": "m-other", "org_id": OTHER_ORG, "power_w": 200.0},
            {"meter_id": "m-noorg", "org_id": None, "power_w": 300.0},
        ],
    }
    scoped = _scope_readings(event, BASIC_ORG)
    ids = [r["meter_id"] for r in scoped["readings"]]
    assert ids == ["m-basic"]

    # A connection without an org receives nothing (fail closed).
    assert _scope_readings(event, None)["readings"] == []

    # Events without readings pass through untouched.
    assert _scope_readings({"event": "ping"}, BASIC_ORG) == {"event": "ping"}


@pytest.mark.asyncio
async def test_ws_snapshot_scoped_to_ticket_org(monkeypatch):
    """
    Full WS handshake: the ticket's org (stored as a UUID object by
    generate_ws_ticket) must match the string org_id on the readings.
    """
    await seed_demo_data()

    # TestClient(app) runs the app lifespan (unlike the httpx ASGITransport
    # tests) — never auto-start the simulator inside a test process.
    from app.config import settings
    monkeypatch.setattr(settings, "SIMULATOR_AUTO_START", False)
    monkeypatch.setattr(settings, "GRIDGUARD_ENV", "testing")

    # Pre-populate the engine's ring buffers as if the simulator had ticked.
    simulator_engine.ring_buffers.clear()
    simulator_engine.ring_buffers["m-basic-main"] = [{
        "meter_id": "m-basic-main",
        "label": "Whole-House Smart Meter",
        "meter_type": "main",
        "org_id": BASIC_ORG,
        "power_w": 1234.0,
        "timestamp": "2026-12-03T12:00:00+00:00",
        "is_simulated": True,
    }]
    simulator_engine.ring_buffers["m-enterprise-main"] = [{
        "meter_id": "m-enterprise-main",
        "label": "Tower A - HQ Main",
        "meter_type": "main",
        "org_id": OTHER_ORG,
        "power_w": 43000.0,
        "timestamp": "2026-12-03T12:00:00+00:00",
        "is_simulated": True,
    }]

    basic_org_uuid = BASIC_ORG  # generate_ws_ticket stores whatever type it gets
    ticket = generate_ws_ticket(
        user_id=__import__("uuid").uuid4(), org_id=basic_org_uuid, tier="BASIC"
    )

    try:
        with TestClient(app) as client:
            with client.websocket_connect(f"/ws/dashboard?ticket={ticket}") as ws:
                msg = ws.receive_json()
                assert msg["event"] == "initial_snapshot"
                ids = [r["meter_id"] for r in msg["readings"]]
                # Only the basic org's meter — never the other org's.
                assert ids == ["m-basic-main"]
    finally:
        simulator_engine.ring_buffers.clear()


@pytest.mark.asyncio
async def test_status_polling_scoped_to_user_org():
    """The REST polling fallback must also only expose the caller's org."""
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            json={"email": "basic@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login.status_code == 200
        hdr = {"Authorization": f"Bearer {login.json()['access_token']}"}

        status = await client.get("/api/simulator/status", headers=hdr)
        assert status.status_code == 200
        body = status.json()
        # All readings returned must belong to the caller's org.
        for r in body.get("readings", []):
            assert r.get("org_id") == BASIC_ORG
