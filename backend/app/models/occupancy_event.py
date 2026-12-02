import uuid
from datetime import datetime
from sqlalchemy import BigInteger, Boolean, Integer, DateTime, ForeignKey, Index, CheckConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class OccupancyEvent(Base):
    __tablename__ = "occupancy_events"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    sensor_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("occupancy_sensors.id", ondelete="CASCADE"), nullable=False, index=True
    )
    is_occupied: Mapped[bool] = mapped_column(Boolean, nullable=False)
    person_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)

    __table_args__ = (
        Index("ix_occupancy_events_sensor_recorded", "sensor_id", "recorded_at"),
        CheckConstraint("is_simulated = true", name="chk_occ_simulated_true"),
    )

    # Relationships
    sensor = relationship("OccupancySensor", back_populates="events")
