from datetime import date
from typing import List, Dict
from pydantic import BaseModel
from app.schemas.common import BaseSimulatedResponse


class DailyConsumptionItem(BaseModel):
    date: str
    energy_kwh: float
    avg_power_w: float
    peak_power_w: float


class DailyConsumptionResponse(BaseSimulatedResponse):
    meter_id: str
    items: List[DailyConsumptionItem]
    total_kwh: float


class HourlyConsumptionItem(BaseModel):
    hour: int
    energy_kwh: float
    avg_power_w: float


class HourlyConsumptionResponse(BaseSimulatedResponse):
    meter_id: str
    date: str
    items: List[HourlyConsumptionItem]
    total_kwh: float


class ApplianceBreakdownItem(BaseModel):
    appliance_id: str
    appliance_name: str
    category: str
    energy_kwh: float
    percentage: float


class ApplianceBreakdownResponse(BaseSimulatedResponse):
    main_meter_id: str
    main_total_kwh: float
    monitored_total_kwh: float
    unmonitored_kwh: float
    unmonitored_percentage: float
    items: List[ApplianceBreakdownItem]


class BuildingComparisonItem(BaseModel):
    building_id: str
    building_name: str
    total_energy_kwh: float
    area_sqm: float
    kwh_per_sqm: float
    peak_power_kw: float


class BuildingComparisonResponse(BaseSimulatedResponse):
    org_id: str
    items: List[BuildingComparisonItem]


class FloorHeatmapItem(BaseModel):
    floor_id: str
    floor_number: int
    label: str
    hour: int
    avg_power_kw: float
    intensity: float  # 0.0 to 1.0


class FloorHeatmapResponse(BaseSimulatedResponse):
    building_id: str
    date: str
    items: List[FloorHeatmapItem]
