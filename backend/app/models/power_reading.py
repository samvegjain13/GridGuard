import uuid
from datetime import datetime
from sqlalchemy import BigInteger, Float, Integer, Boolean, DateTime, ForeignKey, UniqueConstraint, CheckConstraint, Index
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class PowerReading(Base):
    __tablename__ = "power_readings"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    meter_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("meters.id", ondelete="CASCADE"), nullable=False, index=True
    )
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    window_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    avg_power_w: Mapped[float] = mapped_column(Float, nullable=False)
    max_power_w: Mapped[float] = mapped_column(Float, nullable=False)
    min_power_w: Mapped[float] = mapped_column(Float, nullable=False)
    energy_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    interval_seconds: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    sample_count: Mapped[int] = mapped_column(Integer, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)

    __table_args__ = (
        UniqueConstraint("meter_id", "window_start", name="uq_power_reading_meter_window"),
        Index("ix_power_readings_meter_recorded", "meter_id", "recorded_at"),
        CheckConstraint("avg_power_w >= 0 AND max_power_w >= 0 AND min_power_w >= 0", name="chk_power_positive"),
        CheckConstraint("min_power_w <= avg_power_w AND avg_power_w <= max_power_w", name="chk_power_minmax"),
        CheckConstraint("energy_kwh >= 0", name="chk_energy_positive"),
        CheckConstraint("interval_seconds > 0", name="chk_interval_positive"),
        CheckConstraint("sample_count > 0 AND sample_count <= (interval_seconds / 5) + 1", name="chk_sample_count"),
        CheckConstraint("is_simulated = true", name="chk_power_reading_simulated_true"),
    )

    # Relationships
    meter = relationship("Meter", back_populates="readings")
