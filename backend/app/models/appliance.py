import uuid
from sqlalchemy import String, Float, Boolean, Integer, JSON, ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


class Appliance(Base):
    __tablename__ = "appliances"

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
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(100), default="other", nullable=False)
    rated_power_w: Mapped[float] = mapped_column(Float, nullable=False)
    always_on: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    max_continuous_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sim_profile: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    __table_args__ = (
        ForeignKeyConstraint(
            ["room_id", "floor_id", "building_id"],
            ["rooms.id", "rooms.floor_id", "rooms.building_id"],
            ondelete="CASCADE",
            name="fk_appliance_room_floor_building"
        ),
        UniqueConstraint("id", "room_id", "floor_id", "building_id", name="uq_appliance_room_floor_building"),
    )

    # Relationships
    room = relationship("Room", back_populates="appliances")
    meter = relationship("Meter", back_populates="appliance", uselist=False, viewonly=True)
