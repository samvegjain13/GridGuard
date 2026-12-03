import uuid
from datetime import datetime
from typing import List
from pydantic import BaseModel, Field
from app.models.enums import InsightType, AlertSource
from app.schemas.common import BaseSimulatedResponse


class InsightResponse(BaseSimulatedResponse):
    id: uuid.UUID
    user_id: uuid.UUID
    meter_id: uuid.UUID | None
    insight_type: InsightType
    source: AlertSource
    payload: dict
    disclaimer: str | None
    created_at: datetime


class BillEstimateResponse(BaseSimulatedResponse):
    meter_id: str
    billing_cycle_start: str
    billing_cycle_end: str
    days_elapsed: int
    days_remaining: int
    current_kwh: float
    projected_kwh: float
    current_cost_inr: float
    projected_cost_inr: float
    tariff_slab: str
    bill_spike_detected: bool
    confidence_pct: float


class OptimizationSuggestion(BaseModel):
    category: str
    appliance_name: str
    room_name: str
    potential_savings_kwh_month: float
    potential_savings_inr_month: float
    recommendation: str
    priority: str


class OptimizationResponse(BaseSimulatedResponse):
    user_id: str
    waste_score: int  # 0 to 100
    monthly_avoidable_kwh: float
    monthly_avoidable_inr: float
    suggestions: List[OptimizationSuggestion]


class BuildingBenchmarkItem(BaseModel):
    building_id: str
    building_name: str
    energy_intensity_kwh_sqm: float
    benchmark_median: float
    performance_rating: str  # e.g. "Top 10%", "Average", "Needs Optimization"
    carbon_emissions_kg: float


class BenchmarkResponse(BaseSimulatedResponse):
    org_id: str
    industry: str
    items: List[BuildingBenchmarkItem]


class BudgetResponse(BaseModel):
    monthly_budget_inr: float | None = None
    currency: str = "INR"


class GhostItem(BaseModel):
    room_name: str
    appliance_name: str
    meter_id: str
    sensor_id: str
    power_w: float
    vacancy_minutes: int
    person_count: int
    potential_kwh: float
    potential_inr: float
    sensor_fresh: bool


class GhostResponse(BaseSimulatedResponse):
    scanned_sensors: int
    vacant_rooms: int
    items: List[GhostItem]
    total_ghost_watts: float
    total_potential_kwh: float
    total_potential_inr: float
    checked_at: datetime
    disclaimer: str | None


class EnergyScoreItem(BaseModel):
    building_id: str
    building_name: str
    area_sqm: float
    total_kwh_30d: float
    eui: float
    eui_benchmark: float
    eui_score: float
    stability_score: float
    open_alerts: int
    load_factor: float
    load_score: float
    score: int
    rating: str
    biggest_lever: str
    lever_points_available: float


class EnergyScoreResponse(BaseSimulatedResponse):
    items: List[EnergyScoreItem]
    org_average: int | None
    best: dict | None
    weakest: dict | None
    checked_at: datetime
    disclaimer: str | None


class ApplianceHealthItem(BaseModel):
    appliance_name: str
    category: str
    meter_id: str
    days_observed: int
    avg_daily_kwh: float
    change_pct_per_week: float
    health: str
    est_monthly_delta_kwh: float
    est_monthly_delta_inr: float
    hypothesis: str


class ApplianceHealthResponse(BaseSimulatedResponse):
    items: List[ApplianceHealthItem]
    summary: dict
    checked_at: datetime
    disclaimer: str | None


class BudgetUpdateRequest(BaseModel):
    monthly_budget_inr: float = Field(gt=0, le=1_000_000, description="Monthly electricity budget in ₹")
