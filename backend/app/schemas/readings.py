import uuid
from datetime import datetime
from typing import List
from pydantic import BaseModel
from app.schemas.common import BaseSimulatedResponse


class PowerReadingResponse(BaseSimulatedResponse):
    id: int
    meter_id: uuid.UUID
    window_start: datetime
    window_end: datetime
    avg_power_w: float
    max_power_w: float
    min_power_w: float
    energy_kwh: float
    interval_seconds: int
    sample_count: int
    recorded_at: datetime


class OccupancyEventResponse(BaseSimulatedResponse):
    id: int
    sensor_id: uuid.UUID
    is_occupied: bool
    person_count: int | None
    recorded_at: datetime


class PowerReadingListResponse(BaseSimulatedResponse):
    items: List[PowerReadingResponse]
    total: int
    page: int
    size: int
