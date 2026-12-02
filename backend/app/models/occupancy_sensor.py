import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, JSON, ForeignKeyConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class OccupancySensor(Base):
    __tablename__ = "occupancy_sensors"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    room_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, index=True
    )
    floor_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, index=True
    )
    building_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    sensor_model: Mapped[str] = mapped_column(String(100), default="HLK-LD2410-sim", nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sim_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    last_event_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )

    __table_args__ = (
        ForeignKeyConstraint(
            ["room_id", "floor_id", "building_id"],
            ["rooms.id", "rooms.floor_id", "rooms.building_id"],
            ondelete="CASCADE",
            name="fk_sensor_room_floor_building"
        ),
    )

    # Relationships
    room = relationship("Room", back_populates="occupancy_sensors")
    events = relationship("OccupancyEvent", back_populates="sensor", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="sensor")
