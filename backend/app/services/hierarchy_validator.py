import uuid
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.building import Building
from app.models.floor import Floor
from app.models.room import Room
from app.models.appliance import Appliance
from app.models.meter import Meter
from app.models.enums import MeterType


class HierarchyValidator:
    """
    Enforces organizational containment and structural integrity across:
    Organization -> Building -> Floor -> Room -> Appliance / Meter
    """

    @staticmethod
    async def validate_org_boundary(
        db: AsyncSession, user_org_id: uuid.UUID | None, building_id: uuid.UUID
    ) -> Building:
        """
        Guarantees an enterprise tenant or manager can only access assets within their organization.
        """
        building = await db.get(Building, building_id)
        if not building:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Building {building_id} not found."
            )
        if user_org_id is not None and building.org_id != user_org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: Building {building_id} does not belong to your organization."
            )
        return building

    @staticmethod
    async def validate_floor_in_building(
        db: AsyncSession, floor_id: uuid.UUID, building_id: uuid.UUID
    ) -> Floor:
        """
        Verifies that floor exists and belongs to the specified building.
        """
        floor = await db.get(Floor, floor_id)
        if not floor:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Floor {floor_id} not found."
            )
        if floor.building_id != building_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Hierarchy Violation: Floor {floor_id} belongs to building {floor.building_id}, not {building_id}."
            )
        return floor

    @staticmethod
    async def validate_room_in_floor_and_building(
        db: AsyncSession, room_id: uuid.UUID, floor_id: uuid.UUID, building_id: uuid.UUID
    ) -> Room:
        """
        Verifies that room exists and belongs to the specified floor and building.
        """
        room = await db.get(Room, room_id)
        if not room:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Room {room_id} not found."
            )
        if room.floor_id != floor_id or room.building_id != building_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Hierarchy Violation: Room {room_id} does not belong to floor {floor_id} and building {building_id}."
            )
        return room

    @staticmethod
    async def validate_appliance_in_room(
        db: AsyncSession,
        appliance_id: uuid.UUID,
        room_id: uuid.UUID,
        floor_id: uuid.UUID,
        building_id: uuid.UUID,
    ) -> Appliance:
        """
        Verifies that appliance exists and belongs to the specified room, floor, and building.
        """
        appliance = await db.get(Appliance, appliance_id)
        if not appliance:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Appliance {appliance_id} not found."
            )
        if (
            appliance.room_id != room_id
            or appliance.floor_id != floor_id
            or appliance.building_id != building_id
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Hierarchy Violation: Appliance {appliance_id} does not belong to room {room_id}, floor {floor_id}, and building {building_id}."
            )
        return appliance

    @staticmethod
    async def validate_meter_hierarchy(
        db: AsyncSession,
        meter_type: MeterType,
        building_id: uuid.UUID,
        floor_id: uuid.UUID | None,
        room_id: uuid.UUID | None,
        appliance_id: uuid.UUID | None,
        parent_meter_id: uuid.UUID | None,
        meter_id: uuid.UUID | None = None,
    ):
        """
        Validates the complete topological location rules and parent-child meter types.
        """
        # 1. Structural references containment
        if meter_type == MeterType.MAIN:
            if floor_id is not None or room_id is not None or appliance_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Main meter must not have floor_id, room_id, or appliance_id."
                )
            if parent_meter_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Main meter cannot have a parent_meter_id."
                )

        elif meter_type == MeterType.FLOOR:
            if floor_id is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Floor meter requires floor_id."
                )
            if room_id is not None or appliance_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Floor meter must not have room_id or appliance_id."
                )
            await HierarchyValidator.validate_floor_in_building(db, floor_id, building_id)

        elif meter_type == MeterType.ROOM:
            if floor_id is None or room_id is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Room meter requires floor_id and room_id."
                )
            if appliance_id is not None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Room meter must not have appliance_id."
                )
            await HierarchyValidator.validate_room_in_floor_and_building(db, room_id, floor_id, building_id)

        elif meter_type == MeterType.APPLIANCE:
            if floor_id is None or room_id is None or appliance_id is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Hierarchy Violation: Appliance meter requires floor_id, room_id, and appliance_id."
                )
            await HierarchyValidator.validate_appliance_in_room(
                db, appliance_id, room_id, floor_id, building_id
            )

        # 2. Parent meter validation
        if meter_type != MeterType.MAIN:
            if parent_meter_id is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Hierarchy Violation: Meter of type {meter_type} must specify a parent_meter_id."
                )
            parent = await db.get(Meter, parent_meter_id)
            if not parent:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Parent meter {parent_meter_id} not found."
                )
            if parent.building_id != building_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Hierarchy Violation: Parent meter belongs to building {parent.building_id}, child to {building_id}."
                )

            # Check parent type alignment
            if meter_type == MeterType.FLOOR and parent.meter_type != MeterType.MAIN:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Hierarchy Violation: Floor meter parent must be a main meter (found: {parent.meter_type})."
                )
            elif meter_type == MeterType.ROOM:
                if parent.meter_type != MeterType.FLOOR:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Hierarchy Violation: Room meter parent must be a floor meter (found: {parent.meter_type})."
                    )
                if parent.floor_id != floor_id:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Hierarchy Violation: Room meter floor_id ({floor_id}) does not match parent floor_id ({parent.floor_id})."
                    )
            elif meter_type == MeterType.APPLIANCE:
                if parent.meter_type != MeterType.ROOM:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Hierarchy Violation: Appliance meter parent must be a room meter (found: {parent.meter_type})."
                    )
                if parent.room_id != room_id:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Hierarchy Violation: Appliance meter room_id ({room_id}) does not match parent room_id ({parent.room_id})."
                    )

            # Cycle detection
            if meter_id is not None:
                curr_parent = parent
                depth = 0
                while curr_parent and curr_parent.parent_meter_id:
                    depth += 1
                    if depth > 10:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Hierarchy Violation: Excessive meter ancestry depth detected."
                        )
                    if curr_parent.parent_meter_id == meter_id:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Hierarchy Violation: Circular meter ancestry loop detected."
                        )
                    curr_parent = await db.get(Meter, curr_parent.parent_meter_id)
