"""Admin: the shared sign-up codes for staff and HMC member accounts."""
from typing import Literal

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_admin
from app.models.user import User
from app.schemas.staff_signup import SignupCodeIssued, SignupCodeStatus
from app.services import staff_signup_service

router = APIRouter(prefix="/admin/signup-codes", tags=["Admin sign-up codes"])

AccountType = Literal["staff", "hmc"]


@router.get("", response_model=list[SignupCodeStatus], summary="Whether staff and HMC sign-up are on")
def list_signup_codes(db: Session = Depends(get_db), _admin: User = Depends(require_admin)) -> list[SignupCodeStatus]:
    return staff_signup_service.list_codes(db)


@router.post(
    "/{account_type}/generate",
    response_model=SignupCodeIssued,
    summary="Generate a new code (the old one stops working). The code is shown only in this response.",
)
def generate_signup_code(
    account_type: AccountType,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> SignupCodeIssued:
    return staff_signup_service.issue_code(db, admin, account_type)


@router.post(
    "/{account_type}/disable",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Turn this sign-up off (no code works until a new one is generated)",
)
def disable_signup_code(
    account_type: AccountType,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Response:
    staff_signup_service.disable_code(db, account_type)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
