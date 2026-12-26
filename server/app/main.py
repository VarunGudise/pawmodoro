"""The HTTP and WebSocket API. Each route validates, checks limits, then calls one module."""

import asyncio
import hashlib
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError
from sqlalchemy import delete, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .auth import create_device, current_device, find_device
from .checker import PROMPT_VERSION, Checker, CheckerUnavailable, get_checker
from .config import settings
from .db import (
    Base,
    CachedCheck,
    Device,
    Distraction,
    FocusSession,
    SessionLocal,
    engine,
    get_db,
    utcnow,
)
from .limits import limiter
from .reports import build_report
from .rooms import Hello, StatusUpdate, rooms
from .schemas import CheckIn, CheckOut, DeviceOut, ReportOut, RoomOut, SessionIn

MINUTE, HOUR, DAY = 60, 60 * 60, 24 * 60 * 60
CACHE_LIFETIME = timedelta(days=30)
HELLO_TIMEOUT_SECONDS = 10


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Pawmodoro API", version="1.0.0", lifespan=lifespan)

# Open CORS is safe here: there are no cookies, and every private route needs a bearer token.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

Db = Annotated[Session, Depends(get_db)]
CurrentDevice = Annotated[Device, Depends(current_device)]


def limit(key: str, allowed: int, window: int, message: str) -> None:
    if not limiter.allow(key, allowed, window):
        raise HTTPException(429, message)


@app.get("/health")
def health(db: Db) -> dict:
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.post("/v1/devices", status_code=201)
def register_device(request: Request, db: Db) -> DeviceOut:
    ip = request.client.host if request.client else "unknown"
    limit(f"devices:{ip}", settings.new_devices_per_hour_per_ip, HOUR, "Too many new devices")
    return DeviceOut(token=create_device(db))


@app.delete("/v1/devices/me", status_code=204)
def delete_my_data(device: CurrentDevice, db: Db) -> None:
    db.execute(delete(Device).where(Device.id == device.id))  # sessions go with it (cascade)
    db.commit()


@app.post("/v1/checks")
def check_page(
    body: CheckIn, device: CurrentDevice, db: Db, checker: Annotated[Checker, Depends(get_checker)]
) -> CheckOut:
    limit(f"check-min:{device.id}", settings.checks_per_minute, MINUTE, "Too many checks")
    limit(f"check-day:{device.id}", settings.checks_per_day, DAY, "Daily check limit reached")

    key = cache_key(body)
    cached = db.get(CachedCheck, key)
    if cached and cached.created_at > utcnow() - CACHE_LIFETIME:
        return CheckOut(relevant=cached.relevant, reason=cached.reason, source="cache")

    limit("ai-total", settings.ai_calls_per_day_total, DAY, "The service is at its daily limit")
    try:
        verdict = checker.check(body.goal, body.domain, body.title)
    except CheckerUnavailable as error:
        raise HTTPException(503, str(error)) from error

    reason = verdict.reason[:200]
    db.merge(CachedCheck(key=key, relevant=verdict.relevant, reason=reason, created_at=utcnow()))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # another request saved the same page first
    return CheckOut(relevant=verdict.relevant, reason=reason, source="checker")


def cache_key(body: CheckIn) -> str:
    model = settings.ai_model if settings.checker == "claude" else settings.checker
    parts = [PROMPT_VERSION, model, body.goal.lower(), body.domain, body.title.lower()]
    return hashlib.sha256("\x1f".join(parts).encode()).hexdigest()


@app.post("/v1/sessions", status_code=201)
def save_session(body: SessionIn, device: CurrentDevice, db: Db) -> dict:
    """Safe to retry: sending the same client_id twice stores it once."""
    row = FocusSession(device_id=device.id, **body.model_dump(exclude={"distractions"}))
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return {"saved": False}
    db.add_all(Distraction(session_id=row.id, **d.model_dump()) for d in body.distractions)
    db.commit()
    return {"saved": True}


@app.get("/v1/report")
def report(
    device: CurrentDevice, db: Db, today: date, days: Annotated[int, Query(ge=1, le=90)] = 7
) -> ReportOut:
    return build_report(db, device.id, today, days)


@app.post("/v1/rooms", status_code=201)
async def create_room(device: CurrentDevice) -> RoomOut:
    limit(f"rooms:{device.id}", 20, HOUR, "Too many rooms")
    return RoomOut(code=rooms.create().code)


@app.websocket("/v1/rooms/{code}/ws")
async def room_socket(socket: WebSocket, code: str) -> None:
    await socket.accept()
    room = rooms.get(code)
    if room is None:
        return await socket.close(4404, "Room not found")

    try:
        raw = await asyncio.wait_for(socket.receive_json(), HELLO_TIMEOUT_SECONDS)
        hello = Hello.model_validate(raw)
    except WebSocketDisconnect:
        return
    except (TimeoutError, ValueError):  # pydantic and JSON errors are ValueErrors
        return await socket.close(4400, "Expected a hello message")

    device_id = await run_in_threadpool(device_id_for, hello.token)
    if device_id is None:
        return await socket.close(4401, "Unknown device")

    if not await rooms.join(room, device_id, hello, socket):
        return await socket.close(4403, "Room is full")
    try:
        while True:
            message = await socket.receive_json()
            if message != {"type": "ping"}:
                update = StatusUpdate.model_validate(message)
                await rooms.set_status(room, device_id, update.status)
    except WebSocketDisconnect:
        pass
    except (ValidationError, ValueError):
        await socket.close(4400, "Unexpected message")
    finally:
        await rooms.disconnect(room, device_id, socket)


def device_id_for(token: str) -> int | None:
    with SessionLocal() as db:
        device = find_device(db, token)
        return device.id if device else None
