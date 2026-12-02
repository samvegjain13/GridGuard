import uuid
from datetime import datetime
from pydantic import BaseModel
from app.models.enums import RoomType, MeterType
from app.schemas.common import BaseSimulatedResponse


class OrganizationCreate(BaseModel):
    name: str
    industry: str | None = None


class OrganizationResponse(BaseModel):
    id: uuid.UUID
    name: str
    industry: str | None
    created_at: datetime


class BuildingCreate(BaseModel):
    org_id: uuid.UUID
    name: str
    address: str | None = None
    area_sqm: float | None = None
    timezone: str = "Asia/Kolkata"


class BuildingResponse(BaseModel):
    id: uuid.UUID
    org_id: uuid.UUID
    name: str
    address: str | None
    area_sqm: float | None
    timezone: str
    created_at: datetime


class FloorCreate(BaseModel):
    building_id: uuid.UUID
    floor_number: int
    label: str | None = None


class FloorResponse(BaseModel):
    id: uuid.UUID
    building_id: uuid.UUID
    floor_number: int
    label: str | None


class RoomCreate(BaseModel):
    building_id: uuid.UUID
    floor_id: uuid.UUID
    name: str
    room_type: RoomType = RoomType.OFFICE
    area_sqm: float | None = None


class RoomResponse(BaseModel):
    id: uuid.UUID
    building_id: uuid.UUID
    floor_id: uuid.UUID
    name: str
    room_type: RoomType
    area_sqm: float | None


class ApplianceCreate(BaseModel):
    building_id: uuid.UUID
    floor_id: uuid.UUID
    room_id: uuid.UUID
    name: str
    category: str = "other"
    rated_power_w: float
    always_on: bool = False
    max_continuous_minutes: int | None = None
    sim_profile: dict | None = None


class ApplianceResponse(BaseModel):
    id: uuid.UUID
    building_id: uuid.UUID
    floor_id: uuid.UUID
    room_id: uuid.UUID
    name: str
    category: str
    rated_power_w: float
    always_on: bool
    max_continuous_minutes: int | None
    sim_profile: dict | None


class MeterCreate(BaseModel):
    building_id: uuid.UUID
    floor_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None
    appliance_id: uuid.UUID | None = None
    parent_meter_id: uuid.UUID | None = None
    meter_type: MeterType
    label: str
    sim_config: dict | None = None


class MeterResponse(BaseSimulatedResponse):
    id: uuid.UUID
    building_id: uuid.UUID
    floor_id: uuid.UUID | None
    room_id: uuid.UUID | None
    appliance_id: uuid.UUID | None
    parent_meter_id: uuid.UUID | None
    meter_type: MeterType
    label: str
    is_active: bool
    created_at: datetime


class OccupancySensorCreate(BaseModel):
    building_id: uuid.UUID
    floor_id: uuid.UUID
    room_id: uuid.UUID
    label: str
    sensor_model: str = "HLK-LD2410-sim"
    sim_config: dict | None = None


class OccupancySensorResponse(BaseSimulatedResponse):
    id: uuid.UUID
    building_id: uuid.UUID
    floor_id: uuid.UUID
    room_id: uuid.UUID
    label: str
    sensor_model: str
    is_active: bool
    last_event_at: datetime | None
    created_at: datetime
