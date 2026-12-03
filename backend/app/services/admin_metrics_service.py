"""Read-only aggregation services for the administrator metrics dashboard."""

from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.department import Department
from app.services.complaint_lifecycle_service import calculate_rolling_resolution_metrics
from app.models.complaint_feedback import ComplaintFeedback

COMPLAINT_LIFECYCLE_STATUSES = ("submitted", "in_progress", "resolved", "reopened", "rejected")
DEFAULT_ADMIN_METRICS_WINDOW_DAYS = 30

def get_admin_metrics_summary(db: Session) -> Dict[str, Any]:
    """Build the dashboard summary from all complaints and active departments.

    Total and lifecycle-status counts include every complaint record, regardless
    of feed publication visibility or whether its department is currently active.
    Department rows are limited to active departments and include departments
    with no complaints. Resolution statistics reuse the canonical lifecycle
    calculation so both admin endpoints report identical metric semantics.
    """
    grouped_status_counts = (
        db.query(Complaint.status, func.count(Complaint.id))
        .group_by(Complaint.status)
        .all()
    )
    counts_by_status = {status: count for status, count in grouped_status_counts}

    status_counts = [
        {"status": status, "count": int(counts_by_status.get(status, 0))}
        for status in COMPLAINT_LIFECYCLE_STATUSES
    ]
    total_complaints = int(sum(counts_by_status.values()))

    department_rows = (
        db.query(
            Department.id,
            Department.name,
            func.count(Complaint.id).label("complaint_count"),
        )
        .outerjoin(Complaint, Complaint.department_id == Department.id)
        .filter(Department.is_active.is_(True))
        .group_by(Department.id, Department.name)
        .order_by(Department.name.asc(), Department.id.asc())
        .all()
    )
    department_counts = [
        {
            "department_id": department_id,
            "department_name": department_name,
            "count": int(complaint_count),
        }
        for department_id, department_name, complaint_count in department_rows
    ]

    resolution_metrics = calculate_rolling_resolution_metrics(
        db,
        window_days=DEFAULT_ADMIN_METRICS_WINDOW_DAYS,
    )

    return {
        "total_complaints": total_complaints,
        "status_counts": status_counts,
        "department_counts": department_counts,
        "resolution_metrics": resolution_metrics,
    }

def get_feedback_metrics(db: Session) -> Dict[str, Any]:
    """Build all feedback metrics from one consistent database statement."""

    rows = (
        db.query(
            ComplaintFeedback.rating,
            Department.id.label("department_id"),
            Department.name.label("department_name"),
            func.count(ComplaintFeedback.id).over().label("overall_count"),
            func.avg(ComplaintFeedback.rating).over().label("overall_average"),
            func.count(ComplaintFeedback.id)
            .over(partition_by=Department.id)
            .label("department_count"),
            func.avg(ComplaintFeedback.rating)
            .over(partition_by=Department.id)
            .label("department_average"),
        )
        .join(Complaint, ComplaintFeedback.complaint_id == Complaint.id)
        .join(Department, Complaint.department_id == Department.id)
        .order_by(
            Department.name.asc(),
            Department.id.asc(),
            ComplaintFeedback.id.asc(),
        )
        .all()
    )

    distribution = {rating: 0 for rating in range(1, 6)}
    departments = {}

    if not rows:
        return {
            "count": 0,
            "average_rating": None,
            "distribution": distribution,
            "by_department": [],
        }

    for row in rows:
        distribution[int(row.rating)] += 1

        if row.department_id not in departments:
            departments[row.department_id] = {
                "department_id": row.department_id,
                "department_name": row.department_name,
                "count": int(row.department_count),
                "average_rating": round(float(row.department_average), 2),
            }

    return {
        "count": int(rows[0].overall_count),
        "average_rating": round(float(rows[0].overall_average), 2),
        "distribution": distribution,
        "by_department": list(departments.values()),
    }

# ---------------------------------------------------------------- daily heatmap

# India has no daylight saving, so a fixed offset is exact and needs no tzdata.
CAMPUS_TZ = timezone(timedelta(hours=5, minutes=30))
MAX_HEATMAP_DAYS = 366


def get_daily_complaint_activity(db: Session, days: int = 182, today: Optional[date] = None) -> Dict[str, Any]:
    """Complaints submitted per campus-local day for the last ``days`` days (today included).

    Every day in the range is returned, zero-count days too, so the heatmap
    grid needs no gap filling. Bucketing happens in Python so SQLite (tests)
    and PostgreSQL (production) give identical results.
    """
    days = max(1, min(days, MAX_HEATMAP_DAYS))
    end_day = today or datetime.now(CAMPUS_TZ).date()
    start_day = end_day - timedelta(days=days - 1)
    start_utc = datetime.combine(start_day, time.min, tzinfo=CAMPUS_TZ).astimezone(timezone.utc)

    counts: Dict[date, int] = {}
    rows = db.query(Complaint.created_at).filter(Complaint.created_at >= start_utc).all()
    for (created_at,) in rows:
        if created_at is None:
            continue
        if created_at.tzinfo is None:  # SQLite returns naive UTC
            created_at = created_at.replace(tzinfo=timezone.utc)
        local_day = created_at.astimezone(CAMPUS_TZ).date()
        if start_day <= local_day <= end_day:
            counts[local_day] = counts.get(local_day, 0) + 1

    series: List[Dict[str, Any]] = []
    for offset in range(days):
        day = start_day + timedelta(days=offset)
        series.append({"date": day.isoformat(), "count": counts.get(day, 0)})

    return {
        "start_date": start_day.isoformat(),
        "end_date": end_day.isoformat(),
        "total": sum(counts.values()),
        "max_count": max(counts.values(), default=0),
        "days": series,
    }
