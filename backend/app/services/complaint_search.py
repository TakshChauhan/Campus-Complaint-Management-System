"""Search, date-range and sort helpers shared by the staff and admin complaint lists.

These only narrow a query that the caller has ALREADY limited to what the user may
see (department + hostel scope for staff). They never widen it, so search can't
reach complaints outside the caller's authorization.
"""
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal, Optional

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Query

from app.models.complaint import Complaint
from app.models.department import Department
from app.models.user import User

ListSort = Literal["newest", "oldest", "updated"]


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def parse_reference(term: str) -> Optional[int]:
    """'42', '#42' or 'CCMS-42' -> 42 (a complaint reference)."""
    cleaned = term.strip().lstrip("#")
    if cleaned.upper().startswith("CCMS-"):
        cleaned = cleaned[5:]
    if cleaned.isdecimal() and 0 < len(cleaned) <= 9:
        return int(cleaned)
    return None


def apply_text_search(query: Query, q: Optional[str], *, include_student: bool = False) -> Query:
    """Match a reference, title, description, department or location (hostel, wing, floor).

    `include_student` also matches the complainant's name or email; only admins may
    use it, because staff views never show who filed a complaint.
    """
    if not q or not q.strip():
        return query
    term = q.strip()[:100]
    pattern = f"%{_escape_like(term.lower())}%"
    conditions = [
        func.lower(Complaint.title).like(pattern, escape="\\"),
        func.lower(Complaint.description).like(pattern, escape="\\"),
        func.lower(func.coalesce(Complaint.hostel, "")).like(pattern, escape="\\"),
        func.lower(func.coalesce(Complaint.wing, "")).like(pattern, escape="\\"),
        func.lower(func.coalesce(Complaint.floor, "")).like(pattern, escape="\\"),
        Complaint.department_id.in_(
            select(Department.id).where(func.lower(Department.name).like(pattern, escape="\\"))
        ),
    ]
    if include_student:
        conditions.append(
            Complaint.created_by_id.in_(
                select(User.id).where(
                    or_(
                        func.lower(User.name).like(pattern, escape="\\"),
                        func.lower(User.email).like(pattern, escape="\\"),
                    )
                )
            )
        )
    ref_id = parse_reference(term)
    if ref_id is not None:
        conditions.append(Complaint.id == ref_id)
    return query.filter(or_(*conditions))


def apply_date_range(query: Query, date_from: Optional[date], date_to: Optional[date]) -> Query:
    """Filter by submission date, both ends inclusive (UTC days)."""
    if date_from is not None:
        query = query.filter(Complaint.created_at >= datetime.combine(date_from, time.min, tzinfo=timezone.utc))
    if date_to is not None:
        if date_to == date.max:
            end = datetime.max.replace(tzinfo=timezone.utc)
            query = query.filter(Complaint.created_at <= end)
        else:
            end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc)
            query = query.filter(Complaint.created_at < end)
    return query


def apply_sort(query: Query, sort: ListSort) -> Query:
    if sort == "oldest":
        return query.order_by(Complaint.created_at.asc(), Complaint.id.asc())
    if sort == "updated":
        return query.order_by(Complaint.updated_at.desc(), Complaint.id.desc())
    return query.order_by(Complaint.created_at.desc(), Complaint.id.desc())
