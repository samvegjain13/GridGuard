import uuid
from sqlalchemy import String, Float, ForeignKey, ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.models.enums import RoomType


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    floor_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False, index=True
    )
    building_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("buildings.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    room_type: Mapped[RoomType] = mapped_column(String(50), default=RoomType.OFFICE, nullable=False)
    area_sqm: Mapped[float | None] = mapped_column(Float, nullable=True)

    __table_args__ = (
        ForeignKeyConstraint(
            ["floor_id", "building_id"],
            ["floors.id", "floors.building_id"],
            ondelete="CASCADE",
            name="fk_room_floor_building"
        ),
        UniqueConstraint("id", "floor_id", "building_id", name="uq_room_floor_building"),
    )

    # Relationships
    floor = relationship("Floor", back_populates="rooms")
    appliances = relationship("Appliance", back_populates="room", cascade="all, delete-orphan")
    meters = relationship("Meter", back_populates="room", viewonly=True)
    occupancy_sensors = relationship("OccupancySensor", back_populates="room", cascade="all, delete-orphan")
