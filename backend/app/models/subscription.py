import uuid
from datetime import date
from sqlalchemy import String, Date, Boolean, ForeignKey, CheckConstraint
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.models.enums import SubscriptionTier


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, unique=True
    )
    org_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, unique=True
    )
    tier: Mapped[SubscriptionTier] = mapped_column(
        String(50), default=SubscriptionTier.BASIC, nullable=False
    )
    started_at: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)
    expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Constraints
    __table_args__ = (
        CheckConstraint(
            "(user_id IS NOT NULL AND org_id IS NULL) OR (user_id IS NULL AND org_id IS NOT NULL)",
            name="chk_subscription_owner",
        ),
        CheckConstraint(
            "tier != 'ENTERPRISE' OR org_id IS NOT NULL",
            name="chk_enterprise_needs_org",
        ),
        CheckConstraint(
            "tier NOT IN ('BASIC', 'PRO') OR user_id IS NOT NULL",
            name="chk_individual_needs_user",
        ),
        CheckConstraint(
            "tier IN ('BASIC', 'PRO', 'ENTERPRISE')",
            name="chk_tier_valid",
        ),
    )

    # Relationships
    user = relationship("User", back_populates="subscription")
    organization = relationship("Organization", back_populates="subscription")
