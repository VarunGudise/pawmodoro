"""The shape of every request and response. FastAPI rejects anything that does not fit."""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Text = StringConstraints(strip_whitespace=True, min_length=1)
Domain = Annotated[
    str, StringConstraints(to_lower=True, max_length=253, pattern=r"^[A-Za-z0-9.-]+$")
]


class DeviceOut(BaseModel):
    token: str


class CheckIn(BaseModel):
    goal: Annotated[str, Text, Field(max_length=200)]
    domain: Domain
    title: Annotated[str, Text, Field(max_length=300)]


class CheckOut(BaseModel):
    relevant: bool
    reason: str
    source: Literal["cache", "checker"]


class DistractionIn(BaseModel):
    domain: Domain
    local_hour: int = Field(ge=0, le=23)


class SessionIn(BaseModel):
    client_id: Annotated[str, Text, Field(max_length=64)]
    local_day: date
    planned_seconds: int = Field(ge=60, le=6 * 60 * 60)
    focused_seconds: int = Field(ge=0, le=6 * 60 * 60)
    completed: bool
    distractions: list[DistractionIn] = Field(default=[], max_length=500)


class DayTotal(BaseModel):
    day: date
    minutes: int


class SiteCount(BaseModel):
    domain: str
    count: int


class ReportOut(BaseModel):
    total_minutes: int
    sessions: int
    completed: int
    daily: list[DayTotal]
    top_sites: list[SiteCount]
    by_hour: list[int]
    insight: str


class RoomOut(BaseModel):
    code: str
