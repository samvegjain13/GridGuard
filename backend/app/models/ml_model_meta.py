import uuid
from datetime import datetime
from sqlalchemy import String, Integer, DateTime, JSON
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base
from app.models.enums import MLModelType, MLModelStatus


class MLModelMeta(Base):
    __tablename__ = "ml_model_meta"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    model_version: Mapped[str] = mapped_column(String(50), nullable=False)
    model_type: Mapped[MLModelType] = mapped_column(String(50), nullable=False)
    status: Mapped[MLModelStatus] = mapped_column(String(50), default=MLModelStatus.READY, nullable=False)
    training_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    eval_metrics: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    artifact_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    training_rows: Mapped[int | None] = mapped_column(Integer, nullable=True)
    disclaimer: Mapped[str] = mapped_column(
        String(500), default="Trained on simulated data only. Not real-world accuracy.", nullable=False
    )
    trained_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )
