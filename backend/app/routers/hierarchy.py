import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.organization import Organization
from app.models.building import Building
from app.models.floor import Floor
from app.models.room import Room
from app.models.appliance import Appliance
from app.models.meter import Meter
from app.models.occupancy_sensor import OccupancySensor
from app.models.enums import UserRole, MeterType
from app.schemas.hierarchy import (
    OrganizationResponse,
    BuildingCreate,
    BuildingResponse,
    FloorCreate,
    FloorResponse,
    RoomCreate,
    RoomResponse,
    ApplianceCreate,
    ApplianceResponse,
    MeterCreate,
    MeterResponse,
    OccupancySensorCreate,
    OccupancySensorResponse,
)
from app.auth.dependencies import get_current_user, require_roles
from app.services.hierarchy_validator import HierarchyValidator

router = APIRouter(tags=["Hierarchy & Assets"])


@router.get("/api/org", response_model=OrganizationResponse)
async def get_organization(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    if not current_user.org_id:
        raise HTTPException(
            status_code=404, detail="User is not associated with an organization."
        )
    org = await db.get(Organization, current_user.org_id)
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")
    return org


@router.get("/api/org/buildings", response_model=List[BuildingResponse])
async def list_buildings(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    query = select(Building)
    if current_user.role != UserRole.ADMIN:
        if not current_user.org_id:
            return []
        query = query.where(Building.org_id == current_user.org_id)
    res = await db.execute(query)
    return res.scalars().all()


@router.post("/api/org/buildings", response_model=BuildingResponse, status_code=201)
async def create_building(
    payload: BuildingCreate,
    current_user: User = Depends(require_roles([UserRole.ENTERPRISE_MANAGER, UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    if current_user.role != UserRole.ADMIN and payload.org_id != current_user.org_id:
        raise HTTPException(
            status_code=403, detail="Cannot create a building for another organization."
        )
    building = Building(**payload.model_dump())
    db.add(building)
    await db.commit()
    await db.refresh(building)
    return building


@router.get("/api/org/buildings/{building_id}/floors", response_model=List[FloorResponse])
async def list_floors(
    building_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, building_id)
    res = await db.execute(
        select(Floor).where(Floor.building_id == building_id).order_by(Floor.floor_number)
    )
    return res.scalars().all()


@router.post("/api/org/floors", response_model=FloorResponse, status_code=201)
async def create_floor(
    payload: FloorCreate,
    current_user: User = Depends(require_roles([UserRole.ENTERPRISE_MANAGER, UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, payload.building_id)
    floor = Floor(**payload.model_dump())
    db.add(floor)
    await db.commit()
    await db.refresh(floor)
    return floor


@router.get("/api/org/floors/{floor_id}/rooms", response_model=List[RoomResponse])
async def list_rooms(
    floor_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    floor = await db.get(Floor, floor_id)
    if not floor:
        raise HTTPException(status_code=404, detail="Floor not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, floor.building_id)
    res = await db.execute(select(Room).where(Room.floor_id == floor_id))
    return res.scalars().all()


@router.post("/api/org/rooms", response_model=RoomResponse, status_code=201)
async def create_room(
    payload: RoomCreate,
    current_user: User = Depends(require_roles([UserRole.ENTERPRISE_MANAGER, UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, payload.building_id)
    await HierarchyValidator.validate_floor_in_building(db, payload.floor_id, payload.building_id)
    room = Room(**payload.model_dump())
    db.add(room)
    await db.commit()
    await db.refresh(room)
    return room


@router.get("/api/org/rooms/{room_id}/appliances", response_model=List[ApplianceResponse])
async def list_appliances(
    room_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    room = await db.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, room.building_id)
    res = await db.execute(select(Appliance).where(Appliance.room_id == room_id))
    return res.scalars().all()


@router.post("/api/org/appliances", response_model=ApplianceResponse, status_code=201)
async def create_appliance(
    payload: ApplianceCreate,
    current_user: User = Depends(require_roles([UserRole.ENTERPRISE_MANAGER, UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, payload.building_id)
    await HierarchyValidator.validate_room_in_floor_and_building(
        db, payload.room_id, payload.floor_id, payload.building_id
    )
    appliance = Appliance(**payload.model_dump())
    db.add(appliance)
    await db.commit()
    await db.refresh(appliance)
    return appliance


@router.get("/api/meters", response_model=List[MeterResponse])
async def list_meters(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    query = select(Meter)
    if current_user.role != UserRole.ADMIN:
        if current_user.org_id:
            query = query.join(Building, Meter.building_id == Building.id).where(
                Building.org_id == current_user.org_id
            )
        else:
            # Household user: match building named after user or owned via org
            # For individual BASIC/PRO users, they have their own household Organization
            return []
    res = await db.execute(query)
    return res.scalars().all()


@router.post("/api/meters", response_model=MeterResponse, status_code=201)
async def create_meter(
    payload: MeterCreate,
    current_user: User = Depends(require_roles([UserRole.ENTERPRISE_MANAGER, UserRole.ADMIN])),
    db: AsyncSession = Depends(get_db),
):
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, payload.building_id)
    await HierarchyValidator.validate_meter_hierarchy(
        db=db,
        meter_type=payload.meter_type,
        building_id=payload.building_id,
        floor_id=payload.floor_id,
        room_id=payload.room_id,
        appliance_id=payload.appliance_id,
        parent_meter_id=payload.parent_meter_id,
    )
    meter = Meter(**payload.model_dump(), is_simulated=True)
    db.add(meter)
    await db.commit()
    await db.refresh(meter)
    return meter


@router.get("/api/meters/{meter_id}/children", response_model=List[MeterResponse])
async def get_meter_children(
    meter_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meter = await db.get(Meter, meter_id)
    if not meter:
        raise HTTPException(status_code=404, detail="Meter not found.")
    user_org = None if current_user.role == UserRole.ADMIN else current_user.org_id
    await HierarchyValidator.validate_org_boundary(db, user_org, meter.building_id)
    res = await db.execute(select(Meter).where(Meter.parent_meter_id == meter_id))
    return res.scalars().all()


@router.get("/api/org/tree")
async def get_org_hierarchy_tree(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """
    Returns full organization hierarchy tree for drill-down navigation:
    Org -> Buildings -> Floors -> Rooms/Zones -> Appliances -> Meters
    """
    if not current_user.org_id and current_user.role != UserRole.ADMIN:
        return {"buildings": []}

    org_id = current_user.org_id
    b_query = select(Building)
    if current_user.role != UserRole.ADMIN and org_id:
        b_query = b_query.where(Building.org_id == org_id)

    b_res = await db.execute(b_query)
    buildings = b_res.scalars().all()

    tree_buildings = []
    for b in buildings:
        f_res = await db.execute(select(Floor).where(Floor.building_id == b.id).order_by(Floor.floor_number))
        floors = f_res.scalars().all()

        m_res = await db.execute(select(Meter).where(Meter.building_id == b.id))
        all_meters = {str(m.id): m for m in m_res.scalars().all()}
        main_meter = next((m for m in all_meters.values() if m.meter_type == MeterType.MAIN), None)

        tree_floors = []
        for f in floors:
            r_res = await db.execute(select(Room).where(Room.floor_id == f.id))
            rooms = r_res.scalars().all()

            floor_meter = next((m for m in all_meters.values() if m.floor_id == f.id and m.meter_type == MeterType.FLOOR), None)

            tree_rooms = []
            for r in rooms:
                a_res = await db.execute(select(Appliance).where(Appliance.room_id == r.id))
                appliances = a_res.scalars().all()

                room_meter = next((m for m in all_meters.values() if m.room_id == r.id and m.meter_type == MeterType.ROOM), None)

                tree_apps = []
                for a in appliances:
                    app_meter = next((m for m in all_meters.values() if m.appliance_id == a.id), None)
                    tree_apps.append({
                        "id": str(a.id),
                        "name": a.name,
                        "category": a.category,
                        "rated_power_w": a.rated_power_w,
                        "meter_id": str(app_meter.id) if app_meter else None,
                    })

                tree_rooms.append({
                    "id": str(r.id),
                    "name": r.name,
                    "room_type": r.room_type.value if hasattr(r.room_type, "value") else r.room_type,
                    "area_sqm": r.area_sqm,
                    "meter_id": str(room_meter.id) if room_meter else None,
                    "appliances": tree_apps,
                })

            tree_floors.append({
                "id": str(f.id),
                "floor_number": f.floor_number,
                "label": f.label,
                "meter_id": str(floor_meter.id) if floor_meter else None,
                "rooms": tree_rooms,
            })

        tree_buildings.append({
            "id": str(b.id),
            "name": b.name,
            "address": b.address,
            "area_sqm": b.area_sqm,
            "main_meter_id": str(main_meter.id) if main_meter else None,
            "floors": tree_floors,
        })

    return {"buildings": tree_buildings}


@router.get("/api/sensors", response_model=List[OccupancySensorResponse])
async def list_sensors(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    query = select(OccupancySensor)
    if current_user.role != UserRole.ADMIN:
        if current_user.org_id:
            query = query.join(Building, OccupancySensor.building_id == Building.id).where(
                Building.org_id == current_user.org_id
            )
        else:
            return []
    res = await db.execute(query)
    return res.scalars().all()
