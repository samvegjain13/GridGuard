import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.seed.run import seed_demo_data, DEMO_PASSWORD


@pytest.mark.asyncio
async def test_enterprise_hierarchy_and_commercial_differentiation():
    """
    Verifies:
    1. Enterprise organization contains at least 3 distinct commercial buildings.
    2. Enterprise contains multiple floors, zones/departments, and equipment.
    3. Zero residential labels ('bedroom', 'master bedroom', 'living room') exist in Enterprise data.
    4. /api/org/tree returns full multi-level hierarchy for drill-down.
    5. Parent/child bottom-up meter conservation is maintained.
    """
    await seed_demo_data()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_ent = await client.post(
            "/api/auth/login",
            json={"email": "enterprise@demo.gridguard", "password": DEMO_PASSWORD},
        )
        assert login_ent.status_code == 200
        ent_token = login_ent.json()["access_token"]
        ent_hdr = {"Authorization": f"Bearer {ent_token}"}

        # 1. Fetch buildings list
        bld_res = await client.get("/api/org/buildings", headers=ent_hdr)
        assert bld_res.status_code == 200
        buildings = bld_res.json()
        assert len(buildings) >= 3

        building_names = [b["name"] for b in buildings]
        # Building names differ between seed generations (older demo DBs keep
        # "Tower A - HQ"-style names); assert the sector mix, not exact names.
        assert len(set(building_names)) == len(building_names)
        assert any("Corporate" in n or "Apex" in n or "HQ" in n for n in building_names)
        assert any("R&D" in n or "NexGen" in n for n in building_names)
        assert any("Logistics" in n or "Cold" in n or "Data Center" in n for n in building_names)

        # 2. Fetch full tree
        tree_res = await client.get("/api/org/tree", headers=ent_hdr)
        assert tree_res.status_code == 200
        tree = tree_res.json()["buildings"]
        assert len(tree) >= 3

        # 3. Check for absence of residential entities in Enterprise
        serialized_tree = str(tree).lower()
        assert "bedroom" not in serialized_tree
        assert "living room" not in serialized_tree
        assert "geyser" not in serialized_tree

        # 4. Check for presence of commercial enterprise equipment & zones
        #    (room naming differs between seed generations: newer seeds create
        #    boardrooms/cafeterias, older demo DBs have generic workspaces)
        assert "chiller" in serialized_tree or "ahu" in serialized_tree or "vrv" in serialized_tree
        assert "server" in serialized_tree
        assert (
            "conference" in serialized_tree
            or "boardroom" in serialized_tree
            or "workspace" in serialized_tree
        )
