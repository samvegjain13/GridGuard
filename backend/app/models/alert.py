import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, Text, JSON, ForeignKey, CheckConstraint, Index
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.models.enums import AlertSeverity, AlertType, AlertSource


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meter_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("meters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    sensor_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("occupancy_sensors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    severity: Mapped[AlertSeverity] = mapped_column(String(50), default=AlertSeverity.INFO, nullable=False)
    alert_type: Mapped[AlertType] = mapped_column(String(50), nullable=False)
    source: Mapped[AlertSource] = mapped_column(String(50), default=AlertSource.RULE_ENGINE, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False, index=True
    )

    __table_args__ = (
        Index("ix_alerts_user_read_created", "user_id", "is_read", "created_at"),
        CheckConstraint("severity IN ('info', 'warning', 'critical')", name="chk_severity_valid"),
        CheckConstraint("source IN ('rule_engine', 'ml_model')", name="chk_source_valid"),
    )

    # Relationships
    user = relationship("User", back_populates="alerts")
    meter = relationship("Meter", back_populates="alerts")
    sensor = relationship("OccupancySensor", back_populates="alerts")
