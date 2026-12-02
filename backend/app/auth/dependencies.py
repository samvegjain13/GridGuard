import uuid
from typing import List
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.config import settings
from app.auth.jwt import decode_access_token
from app.models.user import User
from app.models.subscription import Subscription
from app.models.enums import SubscriptionTier, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def get_effective_tier(user: User, db: AsyncSession) -> SubscriptionTier:
    """
    Tier resolution logic:
    1. Check individual subscription (BASIC / PRO)
    2. Check organization-level subscription (ENTERPRISE)
    3. Default to BASIC if no active record found
    """
    # 1. Individual subscription
    sub_query = select(Subscription).where(
        Subscription.user_id == user.id,
        Subscription.is_active == True
    )
    result = await db.execute(sub_query)
    indiv_sub = result.scalar_one_or_none()
    if indiv_sub:
        return indiv_sub.tier

    # 2. Org-level subscription
    if user.org_id:
        org_sub_query = select(Subscription).where(
            Subscription.org_id == user.org_id,
            Subscription.is_active == True
        )
        result = await db.execute(org_sub_query)
        org_sub = result.scalar_one_or_none()
        if org_sub:
            return org_sub.tier

    return SubscriptionTier.BASIC


async def get_current_user(
    request: Request,
    token: str | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    # Check header token or cookie token
    if not token:
        token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = uuid.UUID(payload["sub"])
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account associated with this token no longer exists.",
        )
    return user


def require_roles(allowed_roles: List[UserRole]):
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role == UserRole.ADMIN:
            return current_user  # Platform admin always allowed
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: requires one of {allowed_roles} role(s).",
            )
        return current_user
    return role_checker


def require_tier(required_tier: SubscriptionTier):
    async def tier_checker(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db)
    ) -> User:
        tier_order = {
            SubscriptionTier.BASIC: 1,
            SubscriptionTier.PRO: 2,
            SubscriptionTier.ENTERPRISE: 3,
        }
        effective_tier = await get_effective_tier(current_user, db)
        eff_val = effective_tier.value if hasattr(effective_tier, "value") else str(effective_tier)
        req_val = required_tier.value if hasattr(required_tier, "value") else str(required_tier)
        if tier_order.get(effective_tier, 1) < tier_order.get(required_tier, 1):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Feature requires {req_val} tier. Your account is on {eff_val} tier.",
            )
        return current_user
    return tier_checker
