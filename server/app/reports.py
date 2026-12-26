"""Turns saved sessions into the weekly report. The database does the counting."""

from datetime import date, timedelta

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from .db import Distraction, FocusSession
from .schemas import DayTotal, ReportOut, SiteCount

MIN_DISTRACTIONS_FOR_PATTERN = 5


def build_report(db: Session, device_id: int, today: date, days: int) -> ReportOut:
    first_day = today - timedelta(days=days - 1)
    in_range = (
        FocusSession.device_id == device_id,
        FocusSession.local_day.between(first_day, today),
    )

    seconds, sessions, completed = db.execute(
        select(
            func.coalesce(func.sum(FocusSession.focused_seconds), 0),
            func.count(),
            func.coalesce(func.sum(case((FocusSession.completed, 1), else_=0)), 0),
        ).where(*in_range)
    ).one()

    per_day = dict(
        db.execute(
            select(FocusSession.local_day, func.sum(FocusSession.focused_seconds))
            .where(*in_range)
            .group_by(FocusSession.local_day)
        ).all()
    )

    count = func.count()
    sites = db.execute(
        select(Distraction.domain, count)
        .join(FocusSession)
        .where(*in_range)
        .group_by(Distraction.domain)
        .order_by(count.desc(), Distraction.domain)
        .limit(5)
    ).all()

    hours = dict(
        db.execute(
            select(Distraction.local_hour, func.count())
            .join(FocusSession)
            .where(*in_range)
            .group_by(Distraction.local_hour)
        ).all()
    )
    by_hour = [hours.get(hour, 0) for hour in range(24)]
    all_days = [first_day + timedelta(days=offset) for offset in range(days)]

    return ReportOut(
        total_minutes=int(seconds) // 60,
        sessions=sessions,
        completed=int(completed),
        daily=[DayTotal(day=day, minutes=int(per_day.get(day, 0)) // 60) for day in all_days],
        top_sites=[SiteCount(domain=domain, count=total) for domain, total in sites],
        by_hour=by_hour,
        insight=describe_pattern(by_hour, sites[0][0] if sites else None),
    )


def describe_pattern(by_hour: list[int], top_site: str | None) -> str:
    if sum(by_hour) < MIN_DISTRACTIONS_FOR_PATTERN or top_site is None:
        return "Not enough data for a pattern yet. Keep going!"
    hour = by_hour.index(max(by_hour))
    clock = f"{hour % 12 or 12} {'AM' if hour < 12 else 'PM'}"
    return f"You get distracted most around {clock}, and most often by {top_site}."
