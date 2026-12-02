import uuid
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict
from jose import jwt, JWTError
from passlib.context import CryptContext
from app.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# In-memory ticket stores with TTL
_ws_tickets: Dict[str, Dict[str, Any]] = {}
_sse_tickets: Dict[str, Dict[str, Any]] = {}


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "iat": now})
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except JWTError:
        return None


def generate_ws_ticket(user_id: uuid.UUID, org_id: uuid.UUID | None, tier: str) -> str:
    ticket = secrets.token_urlsafe(32)
    _ws_tickets[ticket] = {
        "user_id": user_id,
        "org_id": org_id,
        "tier": tier,
        "expires_at": datetime.now(timezone.utc) + timedelta(seconds=settings.WS_TICKET_EXPIRE_SECONDS)
    }
    return ticket


def validate_and_consume_ws_ticket(ticket: str) -> dict | None:
    data = _ws_tickets.pop(ticket, None)
    if not data:
        return None
    if datetime.now(timezone.utc) > data["expires_at"]:
        return None
    return data


def generate_sse_ticket(user_id: uuid.UUID, org_id: uuid.UUID | None, tier: str) -> str:
    ticket = secrets.token_urlsafe(32)
    _sse_tickets[ticket] = {
        "user_id": user_id,
        "org_id": org_id,
        "tier": tier,
        "expires_at": datetime.now(timezone.utc) + timedelta(seconds=settings.SSE_TICKET_EXPIRE_SECONDS)
    }
    return ticket


def validate_and_consume_sse_ticket(ticket: str) -> dict | None:
    data = _sse_tickets.pop(ticket, None)
    if not data:
        return None
    if datetime.now(timezone.utc) > data["expires_at"]:
        return None
    return data
