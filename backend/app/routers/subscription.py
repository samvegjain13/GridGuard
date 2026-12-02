"""Self-serve subscription management (Basic ↔ Pro). Enterprise is contact-only."""

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.subscription import Subscription
from app.models.user import User
from app.models.enums import SubscriptionTier, UserRole
from app.auth.dependencies import get_current_user, get_effective_tier

router = APIRouter(tags=["Subscription"])


class SubscriptionResponse(BaseModel):
    tier: str
    started_at: str | None
    is_active: bool
    can_self_serve: bool


class ChangePlanRequest(BaseModel):
    tier: str


@router.get("/api/subscription", response_model=SubscriptionResponse)
async def get_my_subscription(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    effective = await get_effective_tier(current_user, db)
    sub = (
        await db.execute(
            select(Subscription).where(Subscription.user_id == current_user.id, Subscription.is_active == True)  # noqa: E712
        )
    ).scalar_one_or_none()

    return SubscriptionResponse(
        tier=effective.value if hasattr(effective, "value") else str(effective),
        started_at=sub.started_at.isoformat() if sub else (date.today().isoformat()),
        is_active=True,
        # Enterprise / org plans are managed by the GridGuard team, not self-serve.
        can_self_serve=current_user.role == UserRole.CUSTOMER
        and (sub is not None or current_user.effective_tier != "ENTERPRISE"),
    )


@router.post("/api/subscription/change", response_model=SubscriptionResponse)
async def change_my_plan(
    payload: ChangePlanRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Switch between Basic and Pro. Enterprise plans are contact-only."""
    target = (payload.tier or "").upper()
    if target not in ("BASIC", "PRO"):
        raise HTTPException(
            status_code=400,
            detail="Choose Basic or Pro. For Enterprise pricing, please contact us.",
        )
    if current_user.role != UserRole.CUSTOMER:
        raise HTTPException(
            status_code=400,
            detail="Organization plans are managed by the GridGuard team. Please contact us.",
        )

    sub = (
        await db.execute(
            select(Subscription).where(Subscription.user_id == current_user.id, Subscription.is_active == True)  # noqa: E712
        )
    ).scalar_one_or_none()

    if not sub:
        # First self-serve plan selection
        sub = Subscription(
            user_id=current_user.id,
            tier=SubscriptionTier(target),
            started_at=date.today(),
            is_active=True,
        )
        db.add(sub)
    else:
        sub.tier = SubscriptionTier(target)

    await db.commit()

    effective = await get_effective_tier(current_user, db)
    return SubscriptionResponse(
        tier=effective.value if hasattr(effective, "value") else str(effective),
        started_at=sub.started_at.isoformat(),
        is_active=True,
        can_self_serve=True,
    )
