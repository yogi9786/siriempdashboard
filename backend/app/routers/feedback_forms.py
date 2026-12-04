from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional
import time
import threading

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.app.core.database import get_db, commit_or_rollback
from backend.app.dependencies.auth import get_current_manager_hr_or_admin, get_current_super_admin, SuperAdminIdentity
from backend.app.models.feedback_form import CustomerFeedbackFormLink, CustomerFeedbackFormResponse
from backend.app.schemas.feedback_form import (
    FeedbackFormLinkItem,
    FeedbackFormResponseItem,
    FeedbackFormStatsResponse,
    PublicFeedbackFormInfo,
    PublicFeedbackFormSubmit,
)
from backend.app.services.feedback_form_service import build_feedback_url, dispatch_feedback_link_now

router = APIRouter(prefix="/api/v1/feedback-forms", tags=["Customer Feedback Form"])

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


# =========================================================================
# 1. Public Customer-Facing Form Endpoints (Unique Token per Customer)
# =========================================================================
@router.get("/public/{token}", response_model=PublicFeedbackFormInfo, summary="Fetch customer details for a unique feedback form link")
def get_public_feedback_form(token: str, request: Request, db: Session = Depends(get_db)):
    _enforce_public_rate_limit(request)
    link = _validate_public_link(
        db.query(CustomerFeedbackFormLink).filter(CustomerFeedbackFormLink.token == token.strip()).first()
    )
    return PublicFeedbackFormInfo(
        token=link.token,
        customer_name=link.customer_name,
        staff_name=link.staff_name or "Showroom Staff",
        branch_name=link.branch_name or "Siri Samruddhi Gold Palace",
        visit_source=link.visit_source,
        is_submitted=bool(link.is_submitted),
        submitted_at=link.submitted_at,
    )


@router.post("/public/{token}", response_model=FeedbackFormResponseItem, status_code=status.HTTP_201_CREATED, summary="Submit customer feedback form via unique link")
def submit_public_feedback_form(
    token: str,
    payload: PublicFeedbackFormSubmit,
    request: Request,
    db: Session = Depends(get_db),
):
    _enforce_public_rate_limit(request)
    link = _validate_public_link(
        db.query(CustomerFeedbackFormLink).filter(CustomerFeedbackFormLink.token == token.strip()).first()
    )
    if link.is_submitted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Feedback has already been submitted for this link.")

    now = datetime.now(timezone.utc)
    resp = CustomerFeedbackFormResponse(
        form_link_id=link.id,
        activity_id=link.activity_id,
        branch_id=link.branch_id,
        employee_id=link.employee_id,
        customer_name=link.customer_name,
        phone_number=link.phone_number,
        whatsapp_number=link.whatsapp_number,
        branch_name=link.branch_name,
        staff_name=(payload.staff_name or "").strip(),
        staff_supported=payload.staff_supported,
        product_explained=payload.product_explained,
        how_did_you_know=payload.how_did_you_know.strip(),
        overall_rating=payload.overall_rating,
        will_recommend=payload.will_recommend,
        suggestions=(payload.suggestions or "").strip() or None,
        submitted_at=now,
    )
    link.is_submitted = True
    link.submitted_at = now
    db.add(resp)
    commit_or_rollback(db, "Failed to submit customer feedback form.")
    db.refresh(resp)

    return FeedbackFormResponseItem(
        id=resp.id,
        form_link_id=resp.form_link_id,
        token=link.token,
        activity_id=resp.activity_id,
        branch_id=resp.branch_id,
        branch_name=resp.branch_name,
        employee_id=resp.employee_id,
        customer_name=resp.customer_name,
        phone_number=resp.phone_number,
        whatsapp_number=resp.whatsapp_number,
        staff_name=resp.staff_name,
        staff_supported=resp.staff_supported,
        product_explained=resp.product_explained,
        how_did_you_know=resp.how_did_you_know,
        overall_rating=resp.overall_rating,
        will_recommend=resp.will_recommend,
        suggestions=resp.suggestions,
        submitted_at=resp.submitted_at,
    )


# =========================================================================
# 2. Manager / HR / Super Admin Dashboard Endpoints
# =========================================================================
def _apply_branch_scope(q, model, current_user, branch_id: Optional[int], db: Session):
    role = str(getattr(current_user, "role", "") or "").upper()
    if role == "MANAGER":
        mgr_branch_id = getattr(current_user, "branch_id", None)
        if mgr_branch_id:
            from backend.app.models.branch import Branch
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


@router.get("/stats", response_model=FeedbackFormStatsResponse, summary="Feedback form summary KPIs")
def get_feedback_form_stats(
    branch_id: Optional[int] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    current_user=Depends(get_current_manager_hr_or_admin),
    db: Session = Depends(get_db),
):
    resp_q = _apply_branch_scope(db.query(CustomerFeedbackFormResponse), CustomerFeedbackFormResponse, current_user, branch_id, db)
    link_q = _apply_branch_scope(db.query(CustomerFeedbackFormLink), CustomerFeedbackFormLink, current_user, branch_id, db)
    if from_date:
        resp_q = resp_q.filter(func.date(CustomerFeedbackFormResponse.submitted_at) >= from_date)
        link_q = link_q.filter(func.date(CustomerFeedbackFormLink.created_at) >= from_date)
    if to_date:
        resp_q = resp_q.filter(func.date(CustomerFeedbackFormResponse.submitted_at) <= to_date)
        link_q = link_q.filter(func.date(CustomerFeedbackFormLink.created_at) <= to_date)

    is_admin = str(getattr(current_user, "role", "") or "").upper() in ("SUPER_ADMIN", "ADMIN")
    responses = resp_q.all() if is_admin else []
    total = len(responses) if is_admin else link_q.filter(CustomerFeedbackFormLink.is_submitted == True).count()
    avg_rating = round(sum(r.overall_rating for r in responses) / total, 2) if (is_admin and total > 0) else 0.0
    sup_yes = round(sum(1 for r in responses if r.staff_supported == "Yes") / total * 100, 1) if (is_admin and total > 0) else 0.0
    exp_yes = round(sum(1 for r in responses if r.product_explained == "Yes") / total * 100, 1) if (is_admin and total > 0) else 0.0
    rec_yes = round(sum(1 for r in responses if r.will_recommend == "Yes") / total * 100, 1) if (is_admin and total > 0) else 0.0

    pending_links = link_q.filter(CustomerFeedbackFormLink.feedback_whatsapp_status == "PENDING").count()
    sent_links = link_q.filter(CustomerFeedbackFormLink.feedback_whatsapp_status == "SENT").count()

    return FeedbackFormStatsResponse(
        total_responses=total,
        average_rating=avg_rating,
        staff_supported_yes_pct=sup_yes,
        product_explained_yes_pct=exp_yes,
        will_recommend_yes_pct=rec_yes,
        pending_scheduled_links=pending_links,
        sent_links=sent_links,
    )


@router.get("/responses", response_model=List[FeedbackFormResponseItem], summary="List submitted customer feedback form responses (Super Admin only)")
def list_feedback_form_responses(
    branch_id: Optional[int] = Query(None),
    rating: Optional[int] = Query(None),
    recommend: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    current_user: SuperAdminIdentity = Depends(get_current_super_admin),
    db: Session = Depends(get_db),
):
    q = _apply_branch_scope(db.query(CustomerFeedbackFormResponse), CustomerFeedbackFormResponse, current_user, branch_id, db)
    if rating:
        q = q.filter(CustomerFeedbackFormResponse.overall_rating == rating)
    if recommend and recommend in ("Yes", "No"):
        q = q.filter(CustomerFeedbackFormResponse.will_recommend == recommend)
    if from_date:
        q = q.filter(func.date(CustomerFeedbackFormResponse.submitted_at) >= from_date)
    if to_date:
        q = q.filter(func.date(CustomerFeedbackFormResponse.submitted_at) <= to_date)
    if search and search.strip():
        s = f"%{search.strip().lower()}%"
        q = q.filter(
            or_(
                func.lower(CustomerFeedbackFormResponse.customer_name).like(s),
                func.lower(CustomerFeedbackFormResponse.staff_name).like(s),
                func.lower(CustomerFeedbackFormResponse.phone_number).like(s),
                func.lower(CustomerFeedbackFormResponse.whatsapp_number).like(s),
                func.lower(CustomerFeedbackFormResponse.how_did_you_know).like(s),
                func.lower(CustomerFeedbackFormResponse.suggestions).like(s),
            )
        )

    rows = q.order_by(CustomerFeedbackFormResponse.submitted_at.desc(), CustomerFeedbackFormResponse.id.desc()).all()
    link_tokens = {
        lk.id: lk.token
        for lk in db.query(CustomerFeedbackFormLink.id, CustomerFeedbackFormLink.token).all()
    }
    return [
        FeedbackFormResponseItem(
            id=r.id,
            form_link_id=r.form_link_id,
            token=link_tokens.get(r.form_link_id),
            activity_id=r.activity_id,
            branch_id=r.branch_id,
            branch_name=r.branch_name,
            employee_id=r.employee_id,
            customer_name=r.customer_name,
            phone_number=r.phone_number,
            whatsapp_number=r.whatsapp_number,
            staff_name=r.staff_name,
            staff_supported=r.staff_supported,
            product_explained=r.product_explained,
            how_did_you_know=r.how_did_you_know,
            overall_rating=r.overall_rating,
            will_recommend=r.will_recommend,
            suggestions=r.suggestions,
            submitted_at=r.submitted_at,
        )
        for r in rows
    ]


@router.get("/links", response_model=List[FeedbackFormLinkItem], summary="List unique per-customer feedback form links & 12h WhatsApp schedule")
def list_feedback_form_links(
    branch_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    current_user=Depends(get_current_manager_hr_or_admin),
    db: Session = Depends(get_db),
):
    q = _apply_branch_scope(db.query(CustomerFeedbackFormLink), CustomerFeedbackFormLink, current_user, branch_id, db)
    if status_filter and status_filter.lower() != "all":
        q = q.filter(CustomerFeedbackFormLink.feedback_whatsapp_status == status_filter.upper())
    if from_date:
        q = q.filter(func.date(CustomerFeedbackFormLink.created_at) >= from_date)
    if to_date:
        q = q.filter(func.date(CustomerFeedbackFormLink.created_at) <= to_date)
    if search and search.strip():
        s = f"%{search.strip().lower()}%"
        q = q.filter(
            or_(
                func.lower(CustomerFeedbackFormLink.customer_name).like(s),
                func.lower(CustomerFeedbackFormLink.staff_name).like(s),
                func.lower(CustomerFeedbackFormLink.phone_number).like(s),
                func.lower(CustomerFeedbackFormLink.whatsapp_number).like(s),
            )
        )

    links = q.order_by(CustomerFeedbackFormLink.created_at.desc(), CustomerFeedbackFormLink.id.desc()).all()
    return [
        FeedbackFormLinkItem(
            id=lk.id,
            token=lk.token,
            feedback_url=build_feedback_url(lk.token),
            activity_id=lk.activity_id,
            branch_id=lk.branch_id,
            branch_name=lk.branch_name,
            employee_id=lk.employee_id,
            staff_name=lk.staff_name,
            customer_name=lk.customer_name,
            phone_number=lk.phone_number,
            whatsapp_number=lk.whatsapp_number,
            visit_source=lk.visit_source,
            initial_whatsapp_sent_at=lk.initial_whatsapp_sent_at,
            scheduled_send_at=lk.scheduled_send_at,
            feedback_whatsapp_status=lk.feedback_whatsapp_status,
            feedback_whatsapp_sent_at=lk.feedback_whatsapp_sent_at,
            feedback_whatsapp_error=lk.feedback_whatsapp_error,
            is_submitted=bool(lk.is_submitted),
            submitted_at=lk.submitted_at,
            created_at=lk.created_at,
        )
        for lk in links
    ]


@router.post("/links/{link_id}/send-now", summary="Manually send a customer's feedback form link via WhatsApp immediately")
def send_feedback_link_immediately(
    link_id: int,
    current_user=Depends(get_current_manager_hr_or_admin),
    db: Session = Depends(get_db),
):
    link = db.query(CustomerFeedbackFormLink).filter(CustomerFeedbackFormLink.id == link_id).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback form link not found.")
    role = str(getattr(current_user, "role", "") or "").upper()
    if role == "MANAGER" and link.branch_id != getattr(current_user, "branch_id", None):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot access another branch's link.")
    return dispatch_feedback_link_now(db, link)
