import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, JSON, ForeignKey, CheckConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.models.enums import InsightType, AlertSource


class Insight(Base):
    __tablename__ = "insights"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    meter_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("meters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    insight_type: Mapped[InsightType] = mapped_column(String(50), nullable=False)
    source: Mapped[AlertSource] = mapped_column(String(50), default=AlertSource.RULE_ENGINE, nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    disclaimer: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False, index=True
    )

    __table_args__ = (
        CheckConstraint("source IN ('rule_engine', 'ml_model')", name="chk_insight_source_valid"),
    )

    # Relationships
    user = relationship("User", back_populates="insights")
    meter = relationship("Meter", back_populates="insights")
