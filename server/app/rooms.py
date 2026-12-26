"""Friend rooms: live pet status shared over WebSockets.

Friends only ever see a name, a pet and a status. Sites and goals are never sent here.
Rooms live in memory, so run one server process (or move this to Redis to run more).
"""

import asyncio
import secrets
import time
from dataclasses import asdict, dataclass, field
from typing import Literal

from fastapi import WebSocket
from pydantic import BaseModel, Field

from .config import settings

CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I/L to misread
Status = Literal["focusing", "break", "finished", "quit"]


class Hello(BaseModel):
    """The first message on a connection. The token stays out of the URL and server logs."""

    token: str = Field(max_length=200)
    name: str = Field(min_length=1, max_length=20)
    level: int = Field(ge=1, le=999)
    status: Status


class StatusUpdate(BaseModel):
    status: Status


@dataclass
class Member:
    name: str
    level: int
    status: Status
    online: bool = True


@dataclass
class Room:
    code: str
    created_at: float
    members: dict[int, Member] = field(default_factory=dict)
    sockets: dict[int, WebSocket] = field(default_factory=dict)
    bonus_given: bool = False

    def bonus_earned(self) -> bool:
        return len(self.members) >= 2 and all(
            member.status == "finished" for member in self.members.values()
        )

    def snapshot(self) -> dict:
        members = [asdict(member) for member in self.members.values()]
        return {"type": "room", "code": self.code, "members": members, "bonus": self.bonus_given}


class RoomManager:
    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._rooms: dict[str, Room] = {}

    def create(self) -> Room:
        self._remove_expired()
        while (code := "".join(secrets.choice(CODE_LETTERS) for _ in range(6))) in self._rooms:
            pass
        self._rooms[code] = Room(code, self._clock())
        return self._rooms[code]

    def get(self, code: str) -> Room | None:
        self._remove_expired()
        return self._rooms.get(code.upper())

    async def join(self, room: Room, device_id: int, hello: Hello, socket: WebSocket) -> bool:
        if device_id not in room.members and len(room.members) >= settings.room_max_members:
            return False
        room.members[device_id] = Member(hello.name, hello.level, hello.status)
        room.sockets[device_id] = socket
        await self._announce(room)
        return True

    async def set_status(self, room: Room, device_id: int, status: Status) -> None:
        room.members[device_id].status = status
        await self._announce(room)

    async def disconnect(self, room: Room, device_id: int, socket: WebSocket) -> None:
        # A quick reconnect may already have replaced this socket. Leave the new one alone.
        if room.sockets.get(device_id) is socket:
            del room.sockets[device_id]
            room.members[device_id].online = False
            await self._announce(room)

    async def _announce(self, room: Room) -> None:
        room.bonus_given = room.bonus_given or room.bonus_earned()
        message = room.snapshot()
        await asyncio.gather(
            *(socket.send_json(message) for socket in list(room.sockets.values())),
            return_exceptions=True,  # one broken connection must not stop the others
        )

    def _remove_expired(self) -> None:
        oldest = self._clock() - settings.room_lifetime_seconds
        self._rooms = {c: r for c, r in self._rooms.items() if r.created_at > oldest}


rooms = RoomManager()
