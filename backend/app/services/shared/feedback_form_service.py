import json
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.models.shared.feedback_form import CustomerFeedbackFormLink
from backend.app.services.shared.aisensy_service import AiSensyService

logger = logging.getLogger("feedback_form_service")


def build_feedback_url(token: str) -> str:
    base_url = (getattr(settings, "FRONTEND_BASE_URL", None) or "https://ssgpdashboard.in").strip().rstrip("/")
    return f"{base_url}/feedback/{token}"


def create_feedback_link(
    db: Session,
    customer_name: str,
    phone_number: Optional[str] = None,
    whatsapp_number: Optional[str] = None,
    staff_name: Optional[str] = None,
    branch_name: Optional[str] = None,
    visit_source: Optional[str] = None,
    activity_id: Optional[int] = None,
    branch_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    customer_index: int = 0,
    delay_hours: Optional[float] = None,
) -> CustomerFeedbackFormLink:
    """Creates a unique per-customer feedback form link and schedules 12-hour delayed WhatsApp delivery."""
    if activity_id is not None:
        existing = (
            db.query(CustomerFeedbackFormLink)
            .filter(
                CustomerFeedbackFormLink.activity_id == activity_id,
                CustomerFeedbackFormLink.customer_index == customer_index,
            )
            .first()
        )
        if existing:
            return existing

    if branch_id is None and branch_name and branch_name.strip():
        from sqlalchemy import func
        from backend.app.models.shared.branch import Branch
        b_row = db.query(Branch).filter(func.lower(Branch.name) == branch_name.strip().lower()).first()
        if b_row:
            branch_id = b_row.id

    now = datetime.now(timezone.utc)
    hours = float(
        delay_hours
        if delay_hours is not None
        else getattr(settings, "AISENSY_FEEDBACK_DELAY_HOURS", 12.0)
    )
    token = secrets.token_urlsafe(24)
    link = CustomerFeedbackFormLink(
        token=token,
        activity_id=activity_id,
        branch_id=branch_id,
        employee_id=employee_id,
        customer_index=customer_index,
        customer_name=(customer_name or "Valued Customer").strip(),
        phone_number=(phone_number or "").strip() or None,
        whatsapp_number=(whatsapp_number or "").strip() or None,
        staff_name=(staff_name or "Showroom Staff").strip(),
        branch_name=(branch_name or "Siri Samruddhi Gold Palace").strip(),
        visit_source=(visit_source or "").strip() or None,
        initial_whatsapp_sent_at=now,
        scheduled_send_at=now + timedelta(hours=hours),
        feedback_whatsapp_status="PENDING",
        is_submitted=False,
    )
    try:
        db.add(link)
        db.commit()
        db.refresh(link)
    except Exception as exc:
        db.rollback()
        logger.error(f"Failed to create feedback link: {exc}")
        raise
    return link


def schedule_feedback_links_for_activity(
    db: Session,
    activity: Any,
    wa_results: List[Dict[str, Any]],
) -> List[CustomerFeedbackFormLink]:
    """
    Creates scheduled (12h) feedback form links for each customer in an approved activity
    whose initial WhatsApp message was dispatched.
    """
    branch_name = activity.branch.name if getattr(activity, "branch", None) else "Siri Samruddhi Gold Palace"
    staff_name = activity.employee.full_name if getattr(activity, "employee", None) else "Showroom Staff"

    breakdown_items: List[Dict[str, Any]] = []
    if getattr(activity, "breakdown", None):
        try:
            raw = json.loads(activity.breakdown)
            if isinstance(raw, list):
                breakdown_items = raw
        except Exception:
            breakdown_items = []

    created: List[CustomerFeedbackFormLink] = []
    for res in wa_results or []:
        if not res.get("success"):
            continue
        idx = int(res.get("customer_index") or 0)
        item = breakdown_items[idx] if idx < len(breakdown_items) and isinstance(breakdown_items[idx], dict) else {}

        cust_name = (
            res.get("customer_name")
            or item.get("name")
            or item.get("customer_name")
            or getattr(activity, "customer_name", None)
            or f"Customer #{idx + 1}"
        )
        phone_num = item.get("phone") or item.get("phone_number") or getattr(activity, "phone_number", None)
        wa_num = item.get("whatsapp_number") or getattr(activity, "whatsapp_number", None) or res.get("phone") or phone_num
        visit_src = item.get("visit_source") or getattr(activity, "visit_source", None)

        link = create_feedback_link(
            db=db,
            customer_name=cust_name,
            phone_number=phone_num,
            whatsapp_number=wa_num,
            staff_name=staff_name,
            branch_name=branch_name,
            visit_source=visit_src,
            activity_id=getattr(activity, "id", None),
            branch_id=getattr(activity, "branch_id", None),
            employee_id=getattr(activity, "employee_id", None),
            customer_index=idx,
        )
        created.append(link)

    return created


def dispatch_feedback_link_now(db: Session, link: CustomerFeedbackFormLink) -> Dict[str, Any]:
    """Dispatches a feedback form link via AiSensy WhatsApp immediately and updates status."""
    destination = link.whatsapp_number or link.phone_number
    try:
        if not destination:
            link.feedback_whatsapp_status = "SKIPPED"
            link.feedback_whatsapp_error = "No valid phone or WhatsApp number."
            db.commit()
            db.refresh(link)
            return {"success": False, "error": link.feedback_whatsapp_error}

        feedback_url = build_feedback_url(link.token)
        res = AiSensyService.send_feedback_form_whatsapp(
            destination=destination,
            customer_name=link.customer_name,
            feedback_url=feedback_url,
            staff_name=link.staff_name,
            branch_name=link.branch_name,
        )
        if res.get("success"):
            link.feedback_whatsapp_status = "SENT"
            link.feedback_whatsapp_sent_at = datetime.now(timezone.utc)
            link.feedback_whatsapp_error = None
        else:
            link.feedback_whatsapp_status = "FAILED"
            link.feedback_whatsapp_error = res.get("error") or "WhatsApp dispatch failed."

        db.commit()
        db.refresh(link)
        return {**res, "feedback_url": feedback_url}
    except Exception as exc:
        db.rollback()
        logger.error(f"Failed to update feedback link dispatch status: {exc}")
        raise


def process_due_feedback_links(db: Session) -> int:
    """Processes all PENDING feedback links whose 12-hour scheduled_send_at has elapsed."""
    now = datetime.now(timezone.utc)
    due_links = (
        db.query(CustomerFeedbackFormLink)
        .filter(
            CustomerFeedbackFormLink.feedback_whatsapp_status == "PENDING",
            CustomerFeedbackFormLink.is_submitted == False,
            CustomerFeedbackFormLink.scheduled_send_at.isnot(None),
            CustomerFeedbackFormLink.scheduled_send_at <= now,
        )
        .order_by(CustomerFeedbackFormLink.scheduled_send_at.asc())
        .limit(50)
        .all()
    )
    sent_count = 0
    for link in due_links:
        try:
            res = dispatch_feedback_link_now(db, link)
            if res.get("success"):
                sent_count += 1
        except Exception as exc:
            logger.error(f"Error dispatching due feedback link #{link.id}: {exc}")
    return sent_count
