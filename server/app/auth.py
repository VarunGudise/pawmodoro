"""Anonymous device tokens. Only a hash is stored, so a database leak reveals no tokens."""

import hashlib
import secrets
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import Device, get_db

bearer = HTTPBearer(auto_error=False)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_device(db: Session) -> str:
    token = secrets.token_urlsafe(32)
    db.add(Device(token_hash=hash_token(token)))
    db.commit()
    return token


def find_device(db: Session, token: str) -> Device | None:
    return db.scalar(select(Device).where(Device.token_hash == hash_token(token)))


def current_device(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> Device:
    device = find_device(db, credentials.credentials) if credentials else None
    if device is None:
        raise HTTPException(401, "Unknown or missing device token")
    return device
