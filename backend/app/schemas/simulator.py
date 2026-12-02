from typing import Dict, Any
from pydantic import BaseModel
from app.schemas.common import BaseSimulatedResponse


class SimulatorStatusResponse(BaseSimulatedResponse):
    state: str  # "running", "paused", "idle"
    tick_seconds: int
    persist_seconds: int
    active_meters: int
    unflushed_batches: int
    ticks_processed: int
    uptime_seconds: float
    readings: list[dict[str, Any]] = []


class AnomalyInjectionRequest(BaseModel):
    meter_id: str
    scenario: str  # "spike", "continuous_on", "unusual_load", "vacant_wastage"
    duration_minutes: int = 30
    multiplier: float = 2.0


class AnomalyInjectionResponse(BaseSimulatedResponse):
    success: bool
    meter_id: str
    scenario: str
    message: str
