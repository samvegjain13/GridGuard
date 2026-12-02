import uuid
from datetime import datetime
from typing import List
from pydantic import BaseModel
from app.models.enums import AlertSeverity, AlertType, AlertSource
from app.schemas.common import BaseSimulatedResponse


class AlertResponse(BaseSimulatedResponse):
    id: uuid.UUID
    user_id: uuid.UUID
    meter_id: uuid.UUID | None
    sensor_id: uuid.UUID | None
    severity: AlertSeverity
    alert_type: AlertType
    source: AlertSource
    title: str
    message: str
    is_read: bool
    metadata_json: dict | None
    created_at: datetime


class AlertListResponse(BaseSimulatedResponse):
    items: List[AlertResponse]
    unread_count: int
    total: int


class AlertMarkReadResponse(BaseModel):
    success: bool
    id: uuid.UUID
    is_read: bool
