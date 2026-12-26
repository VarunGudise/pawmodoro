"""Database tables and the per-request session."""

from collections.abc import Iterator
from datetime import UTC, date, datetime

from sqlalchemy import ForeignKey, String, UniqueConstraint, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
from sqlalchemy.pool import StaticPool

from .config import settings


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Device(Base):
    """An anonymous install. There are no emails or passwords to leak."""

    __tablename__ = "devices"
    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class FocusSession(Base):
    """One finished session. The goal text is deliberately not stored."""

    __tablename__ = "focus_sessions"
    __table_args__ = (UniqueConstraint("device_id", "client_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    client_id: Mapped[str] = mapped_column(String(64))
    local_day: Mapped[date] = mapped_column(index=True)
    planned_seconds: Mapped[int]
    focused_seconds: Mapped[int]
    completed: Mapped[bool]


class Distraction(Base):
    """One blocked page: which site and what hour, never the full address or title."""

    __tablename__ = "distractions"
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("focus_sessions.id", ondelete="CASCADE"), index=True
    )
    domain: Mapped[str] = mapped_column(String(253))
    local_hour: Mapped[int]


class CachedCheck(Base):
    """A past AI decision, keyed by a hash so page titles are never saved."""

    __tablename__ = "cached_checks"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    relevant: Mapped[bool]
    reason: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


def make_engine(url: str):
    if not url.startswith("sqlite"):
        return create_engine(url, pool_pre_ping=True)
    options = {"connect_args": {"check_same_thread": False}}
    if url in ("sqlite://", "sqlite:///:memory:"):
        options["poolclass"] = StaticPool
    engine = create_engine(url, **options)

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")

    return engine


engine = make_engine(settings.sqlalchemy_url)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db
