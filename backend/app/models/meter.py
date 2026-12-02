import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, JSON, ForeignKey, ForeignKeyConstraint, CheckConstraint, Index
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.models.enums import MeterType


class Meter(Base):
    __tablename__ = "meters"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    building_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, index=True
    )
    floor_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True, index=True
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True, index=True
    )
    appliance_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True, unique=True
    )
    parent_meter_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("meters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    meter_type: Mapped[MeterType] = mapped_column(String(50), nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sim_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )

    __table_args__ = (
        # 1. Direct building verification
        ForeignKeyConstraint(
            ["building_id"],
            ["buildings.id"],
            ondelete="CASCADE",
            name="fk_meter_building"
        ),
        # 2. Composite floor/building verification
        ForeignKeyConstraint(
            ["floor_id", "building_id"],
            ["floors.id", "floors.building_id"],
            ondelete="CASCADE",
            name="fk_meter_floor_building"
        ),
        # 3. Composite room/floor/building verification
        ForeignKeyConstraint(
            ["room_id", "floor_id", "building_id"],
            ["rooms.id", "rooms.floor_id", "rooms.building_id"],
            ondelete="CASCADE",
            name="fk_meter_room_floor_building"
        ),
        # 4. Composite appliance/room/floor/building verification
        ForeignKeyConstraint(
            ["appliance_id", "room_id", "floor_id", "building_id"],
            ["appliances.id", "appliances.room_id", "appliances.floor_id", "appliances.building_id"],
            ondelete="CASCADE",
            name="fk_meter_appliance_room_floor_building"
        ),
        # Strict meter location CHECK constraint
        CheckConstraint(
            """
            CASE meter_type
                WHEN 'main' THEN
                    building_id IS NOT NULL
                    AND floor_id IS NULL
                    AND room_id IS NULL
                    AND appliance_id IS NULL
                    AND parent_meter_id IS NULL
                WHEN 'floor' THEN
                    building_id IS NOT NULL
                    AND floor_id IS NOT NULL
                    AND room_id IS NULL
                    AND appliance_id IS NULL
                    AND parent_meter_id IS NOT NULL
                WHEN 'room' THEN
                    building_id IS NOT NULL
                    AND floor_id IS NOT NULL
                    AND room_id IS NOT NULL
                    AND appliance_id IS NULL
                    AND parent_meter_id IS NOT NULL
                WHEN 'appliance' THEN
                    building_id IS NOT NULL
                    AND floor_id IS NOT NULL
                    AND room_id IS NOT NULL
                    AND appliance_id IS NOT NULL
                    AND parent_meter_id IS NOT NULL
            END
            """,
            name="chk_meter_location"
        ),
        CheckConstraint("is_simulated = true", name="chk_meter_simulated_true"),
    )

    # Relationships
    building = relationship("Building", back_populates="meters")
    floor = relationship("Floor", back_populates="meters")
    room = relationship("Room", back_populates="meters")
    appliance = relationship("Appliance", back_populates="meter")
    parent_meter = relationship("Meter", remote_side=[id], backref="child_meters")
    readings = relationship("PowerReading", back_populates="meter", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="meter")
    insights = relationship("Insight", back_populates="meter")
