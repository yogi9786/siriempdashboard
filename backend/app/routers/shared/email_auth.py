import re
from typing import Optional, Tuple, Union

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.security import (
    create_email_action_token,
    decode_access_token,
    decode_email_action_token,
    get_password_hash,
    reset_failed_login,
)
from backend.app.dependencies.auth import oauth2_scheme
from backend.app.dependencies.database import get_db
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee
from backend.app.services.shared.email_service import (
    send_password_reset_email,
    send_verification_email,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Email Verification & Password Reset"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_ALLOWED_USER_ROLES = {"MANAGER", "HR"}


class EmailUpdateRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=100)


class TokenVerifyRequest(BaseModel):
    token: str = Field(..., min_length=10)


class PasswordResetRequestBody(BaseModel):
    identifier: Optional[str] = None


class PasswordResetConfirmBody(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=6, max_length=128)


def _frontend_base_url(request: Request) -> str:
    origin = request.headers.get("origin")
    if origin and ("localhost" in origin or "127.0.0.1" in origin or "ssgpdashboard.in" in origin):
        return origin.rstrip("/")
    return (settings.FRONTEND_BASE_URL or "https://ssgpdashboard.in").rstrip("/")


def _resolve_authenticated_account(
    token: Optional[str], db: Session
) -> Tuple[str, Union[Employee, User]]:
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated.")
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session.")

    role = str(payload.get("role") or "").upper()
    user_type = str(payload.get("user_type") or "").lower()
    sub = payload.get("sub")

    if user_type == "employee" or role == "EMPLOYEE":
        emp = db.query(Employee).filter(Employee.id == int(sub)).first()
        if not emp:
            raise HTTPException(status_code=404, detail="Employee account not found.")
        return "employee", emp

    if role in _ALLOWED_USER_ROLES:
        user = db.query(User).filter(User.id == int(sub)).first()
        if not user:
            raise HTTPException(status_code=404, detail="User account not found.")
        return "user", user

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Email verification and password reset are only available for Employee, HR, and Manager accounts.",
    )


def _find_account_by_identifier(identifier: str, db: Session) -> Tuple[str, Union[Employee, User]]:
    clean = identifier.strip()
    emp = (
        db.query(Employee)
        .filter((Employee.employee_code.ilike(clean)) | (Employee.email.ilike(clean)))
        .first()
    )
    if emp:
        return "employee", emp

    user = (
        db.query(User)
        .filter((User.username.ilike(clean)) | (User.email.ilike(clean)) | (User.manager_code.ilike(clean)))
        .first()
    )
    if user:
        if (user.role or "").upper() not in _ALLOWED_USER_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Password reset is not enabled for this account role.",
            )
        return "user", user

    raise HTTPException(status_code=404, detail="No matching Employee, HR, or Manager account found.")


@router.get("/email-status", summary="Get current user's email and verification status")
def get_email_status(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    entity_type, account = _resolve_authenticated_account(token, db)
    role = "EMPLOYEE" if entity_type == "employee" else (account.role or "MANAGER")
    return {
        "email": account.email or "",
        "email_verified": bool(getattr(account, "email_verified", False)),
        "role": role,
        "full_name": account.full_name,
    }


@router.put("/email", summary="Add or update email and trigger verification mail via Brevo")
def update_email_and_send_verification(
    body: EmailUpdateRequest,
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    entity_type, account = _resolve_authenticated_account(token, db)
    cleaned_email = body.email.strip().lower()
    if not _EMAIL_RE.match(cleaned_email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    if entity_type == "user":
        conflict = db.query(User).filter(User.email.ilike(cleaned_email), User.id != account.id).first()
        if conflict:
            raise HTTPException(status_code=400, detail="This email is already in use by another account.")

    changed = (account.email or "").strip().lower() != cleaned_email
    account.email = cleaned_email
    if changed or not getattr(account, "email_verified", False):
        account.email_verified = False

    try:
        db.commit()
        db.refresh(account)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to save email: {exc}")

    verify_token = create_email_action_token(
        entity_type=entity_type,
        entity_id=account.id,
        email=cleaned_email,
        action="email_verify",
        expires_minutes=1440,
    )
    verify_url = f"{_frontend_base_url(request)}/verify-email?token={verify_token}"
    sent, err = send_verification_email(cleaned_email, account.full_name, verify_url)

    return {
        "email": account.email,
        "email_verified": bool(account.email_verified),
        "verification_sent": sent,
        "message": (
            "Email saved and verification link sent to your inbox."
            if sent
            else f"Email saved. {err or 'Could not send verification email.'}"
        ),
    }


@router.post("/send-verification-email", summary="Resend email verification link via Brevo")
def resend_verification_email(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    entity_type, account = _resolve_authenticated_account(token, db)
    if not account.email:
        raise HTTPException(status_code=400, detail="Please add an email address in your profile first.")
    if getattr(account, "email_verified", False):
        return {"email": account.email, "email_verified": True, "message": "Email is already verified."}

    verify_token = create_email_action_token(
        entity_type=entity_type,
        entity_id=account.id,
        email=account.email,
        action="email_verify",
        expires_minutes=1440,
    )
    verify_url = f"{_frontend_base_url(request)}/verify-email?token={verify_token}"
    sent, err = send_verification_email(account.email, account.full_name, verify_url)
    if not sent:
        raise HTTPException(status_code=503, detail=err or "Failed to send verification email.")

    return {
        "email": account.email,
        "email_verified": False,
        "verification_sent": True,
        "message": f"Verification email sent to {account.email}.",
    }


@router.post("/verify-email", summary="Verify email using signed Brevo link token")
def verify_email_token(body: TokenVerifyRequest, db: Session = Depends(get_db)):
    payload = decode_email_action_token(body.token, expected_action="email_verify")
    if not payload:
        raise HTTPException(status_code=400, detail="Verification link is invalid or has expired.")

    entity_type = payload.get("entity_type")
    entity_id = payload.get("entity_id")
    token_email = (payload.get("email") or "").strip().lower()

    model = Employee if entity_type == "employee" else User
    account = db.query(model).filter(model.id == int(entity_id)).first()
    if not account or (account.email or "").strip().lower() != token_email:
        raise HTTPException(status_code=400, detail="Email address no longer matches this account.")

    account.email_verified = True
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to verify email: {exc}")

    return {"verified": True, "email": account.email, "message": "Email verified successfully!"}


@router.post("/request-password-reset", summary="Send password reset link to verified email (Employee, HR, Manager)")
def request_password_reset_email(
    request: Request,
    body: Optional[PasswordResetRequestBody] = None,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    if token:
        entity_type, account = _resolve_authenticated_account(token, db)
    elif body and body.identifier and body.identifier.strip():
        entity_type, account = _find_account_by_identifier(body.identifier, db)
    else:
        raise HTTPException(status_code=400, detail="Please provide your username/employee ID or sign in first.")

    if not account.email or not getattr(account, "email_verified", False):
        raise HTTPException(
            status_code=400,
            detail="Email is not added or not verified. Please add and verify your email in your profile first.",
        )

    reset_token = create_email_action_token(
        entity_type=entity_type,
        entity_id=account.id,
        email=account.email,
        action="password_reset",
        expires_minutes=30,
    )
    reset_url = f"{_frontend_base_url(request)}/reset-password?token={reset_token}"
    sent, err = send_password_reset_email(account.email, account.full_name, reset_url)
    if not sent:
        raise HTTPException(status_code=503, detail=err or "Failed to send password reset email.")

    return {
        "sent": True,
        "email": account.email,
        "message": f"Password reset link sent to {account.email}.",
    }


@router.post("/confirm-password-reset", summary="Reset password using signed email token")
def confirm_password_reset(body: PasswordResetConfirmBody, db: Session = Depends(get_db)):
    payload = decode_email_action_token(body.token, expected_action="password_reset")
    if not payload:
        raise HTTPException(status_code=400, detail="Password reset link is invalid or has expired.")

    new_pwd = body.new_password.strip()
    if len(new_pwd) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    entity_type = payload.get("entity_type")
    entity_id = payload.get("entity_id")
    token_email = (payload.get("email") or "").strip().lower()

    if entity_type == "employee":
        account = db.query(Employee).filter(Employee.id == int(entity_id)).first()
    else:
        account = db.query(User).filter(User.id == int(entity_id)).first()
        if account and (account.role or "").upper() not in _ALLOWED_USER_ROLES:
            raise HTTPException(status_code=403, detail="Password reset is not enabled for this role.")

    if not account or (account.email or "").strip().lower() != token_email or not getattr(account, "email_verified", False):
        raise HTTPException(status_code=400, detail="Reset link is invalid for this account.")

    account.hashed_password = get_password_hash(new_pwd)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update password: {exc}")

    if entity_type == "employee":
        reset_failed_login(account.employee_code)
    else:
        reset_failed_login(account.username)

    return {"reset": True, "message": "Password updated successfully! You can now sign in with your new password."}
