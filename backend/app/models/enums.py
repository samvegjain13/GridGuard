import enum


class SubscriptionTier(str, enum.Enum):
    BASIC = "BASIC"
    PRO = "PRO"
    ENTERPRISE = "ENTERPRISE"


class UserRole(str, enum.Enum):
    CUSTOMER = "customer"
    ADMIN = "admin"
    ENTERPRISE_MANAGER = "enterprise_manager"


class RoomType(str, enum.Enum):
    BEDROOM = "bedroom"
    KITCHEN = "kitchen"
    LIVING = "living"
    OFFICE = "office"
    SERVER = "server"
    COMMON = "common"
    UTILITY = "utility"
    PRODUCTION = "production"
    LABORATORY = "laboratory"
    CONFERENCE = "conference"
    CAFETERIA = "cafeteria"


class MeterType(str, enum.Enum):
    MAIN = "main"
    FLOOR = "floor"
    ROOM = "room"
    APPLIANCE = "appliance"


class AlertSeverity(str, enum.Enum):
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"


class AlertType(str, enum.Enum):
    BILL_SPIKE = "bill_spike"
    ANOMALY_RULE = "anomaly_rule"
    ANOMALY_ML = "anomaly_ml"
    WASTAGE = "wastage"
    FORECAST_BREACH = "forecast_breach"
    OCCUPANCY = "occupancy"


class AlertSource(str, enum.Enum):
    RULE_ENGINE = "rule_engine"
    ML_MODEL = "ml_model"


class InsightType(str, enum.Enum):
    BILL_ESTIMATE = "bill_estimate"
    OPTIMIZATION = "optimization"
    BENCHMARK = "benchmark"
    FORECAST = "forecast"
    WASTAGE_REPORT = "wastage_report"


class MLModelType(str, enum.Enum):
    ANOMALY_DETECTION = "anomaly_detection"
    FORECASTING = "forecasting"
    OPTIMIZATION = "optimization"


class MLModelStatus(str, enum.Enum):
    TRAINING = "training"
    READY = "ready"
    FAILED = "failed"
    STALE = "stale"
