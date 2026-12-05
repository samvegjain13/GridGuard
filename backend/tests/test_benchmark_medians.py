"""
QA: benchmark medians must be calibrated per building type so a mixed
portfolio spreads across performance bands (was: one shared 15 kWh/m²
median → every building permanently "Needs Optimization", efficiency 0/50).

Real 30-day EUIs in the demo portfolio: Tower A - HQ (office) ≈ 65,
Tower B - R&D ≈ 55, Data Center Annex ≈ 306. Medians: office 20,
R&D 60, data center 350 → the three buildings land in three different
ratings.
"""

import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD
from app.services.energy_score import benchmark_median_for


def test_benchmark_median_by_building_type():
    assert benchmark_median_for("Tower A - HQ") == 20.0          # office
    assert benchmark_median_for("Tower B - R&D") == 60.0         # R&D / lab
    assert benchmark_median_for("Data Center Annex") == 350.0    # data center
    assert benchmark_median_for("Innovation Labs") == 60.0       # name-based fallback
    assert benchmark_median_for("") == 20.0                      # default office


@pytest.mark.asyncio
async def test_benchmarks_spread_across_ratings():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/api/auth/login", json={"email": "enterprise@demo.gridguard", "password": DEMO_PASSWORD}
        )
        hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

        bm = (await client.get("/api/insights/benchmarks", headers=hdr)).json()
        items = {it["building_name"]: it for it in bm["items"]}

        assert set(items) == {"Tower A - HQ", "Tower B - R&D", "Data Center Annex"}
        # per-type medians reach the API
        assert items["Tower A - HQ"]["benchmark_median"] == 20.0
        assert items["Tower B - R&D"]["benchmark_median"] == 60.0
        assert items["Data Center Annex"]["benchmark_median"] == 350.0
        # the three buildings land in three different performance bands
        ratings = {it["performance_rating"] for it in bm["items"]}
        assert ratings == {"Top 25%", "Average", "Needs Optimization"}


@pytest.mark.asyncio
async def test_energy_score_efficiency_not_all_zero():
    await seed_demo_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/api/auth/login", json={"email": "enterprise@demo.gridguard", "password": DEMO_PASSWORD}
        )
        hdr = {"Authorization": f"Bearer {r.json()['access_token']}"}

        es = (await client.get("/api/insights/energy-score", headers=hdr)).json()
        items = es["items"]
        assert len(items) == 3
        # efficiency component is alive (was 0/50 on all three buildings)
        assert max(it["eui_score"] for it in items) > 20
        # and the portfolio spreads across more than one rating band
        assert len({it["rating"] for it in items}) >= 2
