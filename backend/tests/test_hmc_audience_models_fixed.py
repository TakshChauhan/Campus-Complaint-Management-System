"""Unit tests for HMC audience models to achieve 100% coverage - FIXED version."""

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.complaint_hmc_audience import ComplaintHMCAudience
from app.models.department import Department
from app.models.user import User


def test_complaint_hmc_audience_creation(db: Session):
    """Test ComplaintHMCAudience model instantiation and persistence."""
    user = User(
        name="Test Creator",
        email="creator@test.edu",
        role="staff",
        is_active=True,
    )
    db.add(user)

    dept = Department(name="Test Dept", description="Test", is_active=True)
    db.add(dept)
    db.commit()

    complaint = Complaint(
        title="Test Complaint",
        description="Test description",
        department_id=dept.id,
        created_by_id=user.id,
        status="submitted",
        is_public=False,
    )
    db.add(complaint)
    db.flush()  # Generate complaint.id before using in audience table

    hmc_audience = ComplaintHMCAudience(
        complaint_id=complaint.id,
        hmc_group_id=1,
        source="responsible_group",
        decided_by_id=user.id,
        note="Test note",
    )
    db.add(hmc_audience)
    db.commit()

    fetched = db.query(ComplaintHMCAudience).filter_by(id=hmc_audience.id).first()
    assert fetched is not None
    assert fetched.source == "responsible_group"
    assert fetched.note == "Test note"


def test_complaint_hmc_audience_relationship(db: Session):
    """Test the relationship back_populates between Complaint and ComplaintHMCAudience."""
    user = User(
        name="Test Creator 2",
        email="creator2@test.edu",
        role="staff",
        is_active=True,
    )
    db.add(user)

    dept = Department(name="Test Dept 3", description="Test", is_active=True)
    db.add(dept)
    db.commit()

    complaint = Complaint(
        title="Test Complaint 3",
        description="Test description 3",
        department_id=dept.id,
        created_by_id=user.id,
        status="submitted",
        is_public=False,
    )
    db.add(complaint)
    db.flush()  # Generate complaint.id before using in audience table

    hmc_audience = ComplaintHMCAudience(
        complaint_id=complaint.id,
        hmc_group_id=2,
        source="shared_floor",
        decided_by_id=user.id,
    )
    db.add(hmc_audience)
    db.commit()

    # Test relationship from complaint side
    db.refresh(complaint)
    assert len(complaint.hmc_audiences) == 1
    assert complaint.hmc_audiences[0].source == "shared_floor"


def test_complaint_hmc_audience_shared_floor_source(db: Session):
    """Test ComplaintHMCAudience with shared_floor source value."""
    user = User(
        name="Test Creator 3",
        email="creator3@test.edu",
        role="staff",
        is_active=True,
    )
    db.add(user)

    dept = Department(name="Test Dept 4", description="Test", is_active=True)
    db.add(dept)
    db.commit()

    complaint = Complaint(
        title="Test Complaint 4",
        description="Test description 4",
        department_id=dept.id,
        created_by_id=user.id,
        status="submitted",
        is_public=True,
    )
    db.add(complaint)
    db.flush()  # Generate complaint.id before using in audience table

    hmc_audience = ComplaintHMCAudience(
        complaint_id=complaint.id,
        hmc_group_id=3,
        source="shared_floor",
        decided_by_id=user.id,
    )
    db.add(hmc_audience)
    db.commit()

    fetched = db.query(ComplaintHMCAudience).filter_by(id=hmc_audience.id).first()
    assert fetched is not None
    assert fetched.source == "shared_floor"


def test_complaint_hmc_audience_unique_constraint(db: Session):
    """Test that complaint_id + hmc_group_id must be unique."""
    user = User(
        name="Test Creator 4",
        email="creator4@test.edu",
        role="staff",
        is_active=True,
    )
    db.add(user)

    dept = Department(name="Test Dept 5", description="Test", is_active=True)
    db.add(dept)
    db.commit()

    # Create two different complaints
    complaint1 = Complaint(
        title="Test Complaint 5",
        description="Test description 5",
        department_id=dept.id,
        created_by_id=user.id,
        status="submitted",
        is_public=False,
    )
    db.add(complaint1)

    complaint2 = Complaint(
        title="Test Complaint 6",
        description="Test description 6",
        department_id=dept.id,
        created_by_id=user.id,
        status="submitted",
        is_public=True,
    )
    db.add(complaint2)
    db.commit()

    # Create first audience
    hmc_audience1 = ComplaintHMCAudience(
        complaint_id=complaint1.id,
        hmc_group_id=5,
        source="responsible_group",
        decided_by_id=user.id,
    )
    db.add(hmc_audience1)
    db.flush()  # Generate hmc_audience1.id and ensure complaint_id is committed

    # Duplicate combination should raise IntegrityError
    hmc_audience2 = ComplaintHMCAudience(
        complaint_id=complaint1.id,
        hmc_group_id=5,  # Same hmc_group_id for same complaint
        source="shared_floor",
        decided_by_id=user.id,
    )
    db.add(hmc_audience2)

    # This should raise an IntegrityError
    with pytest.raises(IntegrityError):
        db.commit()
