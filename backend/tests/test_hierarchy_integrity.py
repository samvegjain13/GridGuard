import pytest
from fastapi import HTTPException
from app.database import AsyncSessionLocal, engine, Base
from app.models.organization import Organization
from app.models.building import Building
from app.models.floor import Floor
from app.models.room import Room
from app.models.appliance import Appliance
from app.models.meter import Meter
from app.models.enums import MeterType, RoomType
from app.services.hierarchy_validator import HierarchyValidator


@pytest.mark.asyncio
async def test_hierarchy_integrity_suite():
    """
    Validates all 7 mandatory hierarchy tests (TEST-H1 to TEST-H7):
    - TEST-H1: Cross-organization building rejection (403)
    - TEST-H2: Meter referencing floor from another building (422)
    - TEST-H3: Meter referencing room from another building (422)
    - TEST-H4: Meter referencing appliance from another room (422)
    - TEST-H5: Invalid parent meter type (422)
    - TEST-H6: Skipping hierarchy levels (422)
    - TEST-H7: Circular meter parent rejection (422)
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        org_a = Organization(name="Org A")
        org_b = Organization(name="Org B")
        db.add_all([org_a, org_b])
        await db.flush()

        bld_a1 = Building(org_id=org_a.id, name="Building A1")
        bld_a2 = Building(org_id=org_a.id, name="Building A2")
        bld_b1 = Building(org_id=org_b.id, name="Building B1")
        db.add_all([bld_a1, bld_a2, bld_b1])
        await db.flush()

        flr_a1 = Floor(building_id=bld_a1.id, floor_number=1, label="F1")
        flr_a2 = Floor(building_id=bld_a2.id, floor_number=1, label="F1")
        db.add_all([flr_a1, flr_a2])
        await db.flush()

        rm_a1_1 = Room(floor_id=flr_a1.id, building_id=bld_a1.id, name="Room 1", room_type=RoomType.OFFICE)
        rm_a1_2 = Room(floor_id=flr_a1.id, building_id=bld_a1.id, name="Room 2", room_type=RoomType.OFFICE)
        db.add_all([rm_a1_1, rm_a1_2])
        await db.flush()

        app_1 = Appliance(
            room_id=rm_a1_1.id, floor_id=flr_a1.id, building_id=bld_a1.id,
            name="AC 1", category="HVAC", rated_power_w=1500.0
        )
        db.add(app_1)
        await db.flush()

        m_main = Meter(building_id=bld_a1.id, meter_type=MeterType.MAIN, label="Main A1")
        db.add(m_main)
        await db.flush()

        m_floor = Meter(
            building_id=bld_a1.id, floor_id=flr_a1.id, parent_meter_id=m_main.id,
            meter_type=MeterType.FLOOR, label="Floor A1"
        )
        db.add(m_floor)
        await db.flush()

        m_room = Meter(
            building_id=bld_a1.id, floor_id=flr_a1.id, room_id=rm_a1_1.id,
            parent_meter_id=m_floor.id, meter_type=MeterType.ROOM, label="Room 1 Meter"
        )
        db.add(m_room)
        await db.commit()

        # TEST-H1: Cross-org building rejection
        with pytest.raises(HTTPException) as exc1:
            await HierarchyValidator.validate_org_boundary(db, org_a.id, bld_b1.id)
        assert exc1.value.status_code == 403

        # TEST-H2: Meter referencing floor from another building
        with pytest.raises(HTTPException) as exc2:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.FLOOR, bld_a2.id, flr_a1.id, None, None, m_main.id
            )
        assert exc2.value.status_code == 422

        # TEST-H3: Meter referencing room from another building
        with pytest.raises(HTTPException) as exc3:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.ROOM, bld_a2.id, flr_a2.id, rm_a1_1.id, None, m_floor.id
            )
        assert exc3.value.status_code == 422

        # TEST-H4: Meter referencing appliance from another room
        with pytest.raises(HTTPException) as exc4:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.APPLIANCE, bld_a1.id, flr_a1.id, rm_a1_2.id, app_1.id, m_room.id
            )
        assert exc4.value.status_code == 422

        # TEST-H5: Invalid parent meter type (room meter parented to room meter)
        with pytest.raises(HTTPException) as exc5:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.ROOM, bld_a1.id, flr_a1.id, rm_a1_2.id, None, m_room.id
            )
        assert exc5.value.status_code == 422

        # TEST-H6: Skipping hierarchy levels (appliance meter parented directly to main meter)
        with pytest.raises(HTTPException) as exc6:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.APPLIANCE, bld_a1.id, flr_a1.id, rm_a1_1.id, app_1.id, m_main.id
            )
        assert exc6.value.status_code == 422

        # TEST-H7: Circular meter parent rejection
        with pytest.raises(HTTPException) as exc7:
            await HierarchyValidator.validate_meter_hierarchy(
                db, MeterType.FLOOR, bld_a1.id, flr_a1.id, None, None, m_room.id, meter_id=m_main.id
            )
        assert exc7.value.status_code == 422
