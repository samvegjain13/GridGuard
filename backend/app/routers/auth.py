import uuid
import secrets
from datetime import datetime, timedelta, timezone, date
from typing import Dict
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.config import settings
from app.models.user import User
from app.models.organization import Organization
from app.models.subscription import Subscription
from app.models.enums import SubscriptionTier, UserRole
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    TokenResponse,
    UserResponse,
    WSTicketResponse,
    SSETicketResponse,
)
from app.auth.jwt import (
    hash_password,
    verify_password,
    create_access_token,
    generate_ws_ticket,
    generate_sse_ticket,
)
from app.auth.dependencies import get_current_user, get_effective_tier

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

# Refresh token store (in-memory for prototype; maps token -> {user_id, expires_at})
_refresh_tokens: Dict[str, dict] = {}


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(select(User).where(User.email == payload.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered.")

    org_id = None
    role = UserRole.CUSTOMER

    if payload.tier == SubscriptionTier.ENTERPRISE:
        if not payload.org_name:
            raise HTTPException(
                status_code=400, detail="Organization name is required for ENTERPRISE tier."
            )
        org = Organization(name=payload.org_name, industry="Commercial")
        db.add(org)
        await db.flush()
        org_id = org.id
        role = UserRole.ENTERPRISE_MANAGER
    else:
        org = Organization(name=f"{payload.display_name} Household", industry="Residential")
        db.add(org)
        await db.flush()
        org_id = org.id
        role = UserRole.CUSTOMER

    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        display_name=payload.display_name,
        role=role,
        org_id=org_id,
        is_demo_account=False,
    )
    db.add(user)
    await db.flush()

    if payload.tier == SubscriptionTier.ENTERPRISE:
        sub = Subscription(
            org_id=org_id,
            tier=SubscriptionTier.ENTERPRISE,
            started_at=date.today(),
            is_active=True,
        )
    else:
        sub = Subscription(
            user_id=user.id,
            tier=payload.tier,
            started_at=date.today(),
            is_active=True,
        )
    db.add(sub)
    await db.commit()
    await db.refresh(user)

    return UserResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role,
        org_id=user.org_id,
        effective_tier=payload.tier,
        is_demo_account=user.is_demo_account,
        created_at=user.created_at,
    )


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    effective_tier = await get_effective_tier(user, db)
    access_token = create_access_token(
        data={
            "sub": str(user.id),
            "role": user.role.value if hasattr(user.role, "value") else user.role,
            "org_id": str(user.org_id) if user.org_id else None,
            "tier": effective_tier.value if hasattr(effective_tier, "value") else effective_tier,
        }
    )

    refresh_token = secrets.token_urlsafe(48)
    _refresh_tokens[refresh_token] = {
        "user_id": user.id,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    }

    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        samesite="lax",
        secure=settings.GRIDGUARD_ENV == "production",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )

    return TokenResponse(
        access_token=access_token,
        expires_in_seconds=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    request: Request, response: Response, db: AsyncSession = Depends(get_db)
):
    token = request.cookies.get("refresh_token")
    if not token or token not in _refresh_tokens:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing or invalid.",
        )

    record = _refresh_tokens.pop(token)
    if datetime.now(timezone.utc) > record["expires_at"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired.",
        )

    user = await db.get(User, record["user_id"])
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")

    effective_tier = await get_effective_tier(user, db)
    new_access_token = create_access_token(
        data={
            "sub": str(user.id),
            "role": user.role.value if hasattr(user.role, "value") else user.role,
            "org_id": str(user.org_id) if user.org_id else None,
            "tier": effective_tier.value if hasattr(effective_tier, "value") else effective_tier,
        }
    )

    new_refresh = secrets.token_urlsafe(48)
    _refresh_tokens[new_refresh] = {
        "user_id": user.id,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    }
    response.set_cookie(
        key="refresh_token",
        value=new_refresh,
        httponly=True,
        samesite="lax",
        secure=settings.GRIDGUARD_ENV == "production",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )

    return TokenResponse(
        access_token=new_access_token,
        expires_in_seconds=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if token:
        _refresh_tokens.pop(token, None)
    response.delete_cookie("refresh_token")
    return {"message": "Successfully logged out."}


@router.get("/me", response_model=UserResponse)
async def get_me(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    effective_tier = await get_effective_tier(current_user, db)
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        display_name=current_user.display_name,
        role=current_user.role,
        org_id=current_user.org_id,
        effective_tier=effective_tier,
        is_demo_account=current_user.is_demo_account,
        created_at=current_user.created_at,
    )


@router.post("/ws-ticket", response_model=WSTicketResponse)
async def create_ws_ticket(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    effective_tier = await get_effective_tier(current_user, db)
    tier_str = effective_tier.value if hasattr(effective_tier, "value") else str(effective_tier)
    ticket = generate_ws_ticket(current_user.id, current_user.org_id, tier_str)
    return WSTicketResponse(ticket=ticket, expires_in_seconds=settings.WS_TICKET_EXPIRE_SECONDS)


@router.post("/sse-ticket", response_model=SSETicketResponse)
async def create_sse_ticket(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    effective_tier = await get_effective_tier(current_user, db)
    tier_str = effective_tier.value if hasattr(effective_tier, "value") else str(effective_tier)
    ticket = generate_sse_ticket(current_user.id, current_user.org_id, tier_str)
    return SSETicketResponse(ticket=ticket, expires_in_seconds=settings.SSE_TICKET_EXPIRE_SECONDS)
