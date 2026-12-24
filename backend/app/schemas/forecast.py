from typing import List, Dict, Any
from pydantic import BaseModel
from app.schemas.common import BaseSimulatedResponse


class ForecastPoint(BaseModel):
    date: str
    predicted_kwh: float
    lower_bound_kwh: float
    upper_bound_kwh: float


class ModelInfo(BaseModel):
    model_name: str
    model_version: str
    status: str
    trained_on: str = "simulated_data"
    training_rows: int
    trained_at: str
    eval_metrics: Dict[str, Any]
    disclaimer: str = (
        "This model was trained exclusively on simulated data. "
        "Evaluation metrics are computed against synthetic test sets and do not reflect real-world accuracy."
    )
    weather: Dict[str, Any] | None = None
    artifact: str | None = None


class ForecastResponse(BaseSimulatedResponse):
    meter_id: str
    forecast_days: int
    forecast_type: str  # "ML Forecast (SARIMAX)" or "Baseline Projection"
    points: List[ForecastPoint]
    model_info: ModelInfo


class HourlyPoint(BaseModel):
    hour_start: str
    predicted_kwh: float
    lower_bound_kwh: float
    upper_bound_kwh: float


class HourlyPeak(BaseModel):
    hour_start: str
    predicted_kwh: float
    predicted_w: float


class HourlyForecastResponse(BaseSimulatedResponse):
    meter_id: str
    horizon_hours: int
    forecast_type: str
    points: List[HourlyPoint]
    peak: HourlyPeak
    model_info: ModelInfo


class ModelStatusResponse(BaseSimulatedResponse):
    model_name: str
    model_version: str
    status: str
    eval_metrics: Dict[str, Any]
    training_rows: int
    trained_at: str
    disclaimer: str
