import uuid
from datetime import datetime
from pydantic import BaseModel, EmailStr
from app.models.enums import SubscriptionTier, UserRole
from app.schemas.common import BaseSimulatedResponse


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    display_name: str
    tier: SubscriptionTier = SubscriptionTier.BASIC
    org_name: str | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int


class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: UserRole
    org_id: uuid.UUID | None
    effective_tier: SubscriptionTier
    is_demo_account: bool
    created_at: datetime


class WSTicketResponse(BaseModel):
    ticket: str
    expires_in_seconds: int = 30


class SSETicketResponse(BaseModel):
    ticket: str
    expires_in_seconds: int = 60
