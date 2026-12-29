from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional
import time
import threading
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.dependencies.auth import get_current_manager_hr_or_admin, get_current_super_admin, SuperAdminIdentity
from backend.app.models.shared.feedback_form import CustomerFeedbackFormLink, CustomerFeedbackFormResponse
from backend.app.schemas.shared.feedback_form import (
    FeedbackFormLinkItem,
    FeedbackFormResponseItem,
    FeedbackFormStatsResponse,
    PublicFeedbackFormInfo,
    PublicFeedbackFormSubmit,
)
from backend.app.services.shared.feedback_form_service import build_feedback_url, dispatch_feedback_link_now

_PUBLIC_RATE_LOCK = threading.Lock()
_public_rate_hits: Dict[str, List[float]] = {}
_PUBLIC_RATE_LIMIT = 30
_PUBLIC_RATE_WINDOW = 60.0

def _enforce_public_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _PUBLIC_RATE_LOCK:
        hits = [t for t in _public_rate_hits.get(ip, []) if now - t < _PUBLIC_RATE_WINDOW]
        if len(hits) >= _PUBLIC_RATE_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment and try again.",
            )
        hits.append(now)
        _public_rate_hits[ip] = hits


def _validate_public_link(link: Optional[CustomerFeedbackFormLink]) -> CustomerFeedbackFormLink:
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback form link not found.")
    return link


def _apply_branch_scope(q, model, current_user, branch_id: Optional[int], db: Session):
    role = str(getattr(current_user, "role", "") or "").upper()
    if role == "MANAGER":
        mgr_branch_id = getattr(current_user, "branch_id", None)
        if mgr_branch_id:
            from backend.app.models.shared.branch import Branch
            b_row = db.query(Branch).filter(Branch.id == mgr_branch_id).first()
            if b_row and b_row.name:
                return q.filter(
                    or_(
                        model.branch_id == mgr_branch_id,
                        (model.branch_id.is_(None) & (func.lower(model.branch_name) == b_row.name.strip().lower())),
                    )
                )
            return q.filter(model.branch_id == mgr_branch_id)
        return q
    if branch_id:
        return q.filter(model.branch_id == branch_id)
    return q


