import re
import os
import uuid
import json
import calendar
import logging
from typing import List, Optional, Dict, Any
from datetime import date, datetime, timezone
from pydantic import BaseModel
from fastapi import APIRouter, Body, Depends, HTTPException, Query, status, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
from backend.app.core.config import settings
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.models.branch import User
from backend.app.models.employee import Employee
from backend.app.models.activity import CustomerActivity, SchemeRecord, GoogleReview, VideoReview, SchemePaymentReminder
from backend.app.models.feedback import CustomerFeedback
from backend.app.models.hr import EmployeeLeaveRequest
from backend.app.schemas.activity import (
    CustomerActivityCreate,
    CustomerActivityUpdate,
    CustomerActivityResponse,
    CustomerApprovalAction,
)
from backend.app.services.aisensy_service import AiSensyService
from backend.app.dependencies.auth import get_current_manager


class SendWhatsAppRequest(BaseModel):
    customer_index: Optional[int] = None



logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/customers", tags=["Customer Activity"])


@router.get("", response_model=List[CustomerActivityResponse], summary="List customer activity logs for current manager's branch")
def list_customer_activities(
    employee_id: Optional[int] = Query(None, description="Filter by employee ID"),
    branch_id: Optional[int] = Query(None, description="Filter by branch ID"),
    status: Optional[str] = Query(None, description="Filter by status: Attended, Closed, Follow-up, Lost"),
    approval_status: Optional[str] = Query(None, description="Filter by approval status: PENDING, APPROVED, REJECTED, all"),
    search: Optional[str] = Query(None, description="Search by customer name or phone"),
    from_date: Optional[date] = Query(None, description="Filter activities from date (YYYY-MM-DD)"),
    to_date: Optional[date] = Query(None, description="Filter activities to date (YYYY-MM-DD)"),
    date_filter: Optional[str] = Query(None, description="Filter by preset: today, yesterday, this_week, this_month, last_month"),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from datetime import timedelta

    target_branch_id = branch_id if (branch_id and getattr(current_user, "role", "") in ["ADMIN", "SUPERADMIN"]) else current_user.branch_id

    query = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            or_(
                CustomerActivity.branch_id == target_branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            )
        )
    )

    if employee_id:
        query = query.filter(CustomerActivity.employee_id == employee_id)

    if status and status.lower() != "all":
        st_clean = status.strip().lower()
        if st_clean == "sold":
            query = query.filter(or_(CustomerActivity.status.ilike("%sold%"), CustomerActivity.status.ilike("%closed%")))
        elif st_clean == "exchange":
            query = query.filter(CustomerActivity.status.ilike("%exchange%"))
        elif st_clean in ["in hold", "in hold / follow up", "hold", "follow up", "follow-up"]:
            query = query.filter(or_(CustomerActivity.status.ilike("%hold%"), CustomerActivity.status.ilike("%follow%")))
        elif st_clean == "interested":
            query = query.filter(CustomerActivity.status.ilike("%interested%"))
        elif st_clean == "lost":
            query = query.filter(CustomerActivity.status.ilike("%lost%"))
        else:
            query = query.filter(CustomerActivity.status.ilike(f"%{st_clean}%"))

    if approval_status and approval_status != "all":
        query = query.filter(CustomerActivity.approval_status == approval_status.upper())

    # Date filter presets
    today_dt = date.today()
    if date_filter == "today":
        query = query.filter(CustomerActivity.activity_date == today_dt)
    elif date_filter == "yesterday":
        query = query.filter(CustomerActivity.activity_date == today_dt - timedelta(days=1))
    elif date_filter == "this_week":
        query = query.filter(CustomerActivity.activity_date >= today_dt - timedelta(days=7))
    elif date_filter == "this_month":
        query = query.filter(CustomerActivity.activity_date >= today_dt.replace(day=1))
    elif date_filter == "last_month":
        first_of_this_month = today_dt.replace(day=1)
        last_of_prev_month = first_of_this_month - timedelta(days=1)
        first_of_prev_month = last_of_prev_month.replace(day=1)
        query = query.filter(
            CustomerActivity.activity_date >= first_of_prev_month,
            CustomerActivity.activity_date <= last_of_prev_month,
        )

    # Explicit custom date range
    if from_date:
        query = query.filter(CustomerActivity.activity_date >= from_date)
    if to_date:
        query = query.filter(CustomerActivity.activity_date <= to_date)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                CustomerActivity.customer_name.ilike(term),
                CustomerActivity.phone_number.ilike(term),
                CustomerActivity.whatsapp_number.ilike(term),
                CustomerActivity.visit_source.ilike(term),
                CustomerActivity.visit_source_note.ilike(term),
                CustomerActivity.notes.ilike(term),
            )
        )

    records = query.order_by(CustomerActivity.activity_date.desc(), CustomerActivity.id.desc()).all()
    mgr_ids = {r.reviewed_by_id for r in records if r.reviewed_by_id} | {
        r.created_by_id for r in records if r.created_by_id and getattr(r, "created_by_role", "") == "MANAGER"
    }
    mgr_map = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(mgr_ids)).all()} if mgr_ids else {}
    return [_build_activity_response(r, mgr_map, current_user_id=current_user.id) for r in records]


class PendingCountsResponse(BaseModel):
    pending: int
    approved: int
    rejected: int
    total: int


@router.get("/pending-counts", response_model=PendingCountsResponse, summary="Get summary counts of customer activities by approval status")
def get_pending_counts(
    employee_id: Optional[int] = Query(None, description="Filter by employee ID"),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    base_query = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            )
        )
    )
    if employee_id:
        base_query = base_query.filter(CustomerActivity.employee_id == employee_id)

    pending_c = base_query.filter(CustomerActivity.approval_status == "PENDING").count()
    approved_c = base_query.filter(CustomerActivity.approval_status == "APPROVED").count()
    rejected_c = base_query.filter(CustomerActivity.approval_status == "REJECTED").count()
    total_c = pending_c + approved_c + rejected_c

    return PendingCountsResponse(
        pending=pending_c,
        approved=approved_c,
        rejected=rejected_c,
        total=total_c,
    )


@router.get("/pending", response_model=List[CustomerActivityResponse], summary="List employee-submitted customer activities for manager review")
def list_pending_customer_activities(
    status_filter: Optional[str] = Query("PENDING", description="Filter: PENDING, APPROVED, REJECTED, all"),
    employee_id: Optional[int] = Query(None, description="Filter by employee ID"),
    date_filter: Optional[str] = Query(None, description="Filter by preset: today, yesterday, this_week, this_month, last_month"),
    from_date: Optional[date] = Query(None, description="Filter activities from date (YYYY-MM-DD)"),
    to_date: Optional[date] = Query(None, description="Filter activities to date (YYYY-MM-DD)"),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from datetime import timedelta

    query = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            )
        )
    )

    if status_filter and status_filter.upper() != "ALL":
        query = query.filter(CustomerActivity.approval_status == status_filter.upper())

    if employee_id:
        query = query.filter(CustomerActivity.employee_id == employee_id)

    today_dt = date.today()
    if date_filter == "today":
        query = query.filter(CustomerActivity.activity_date == today_dt)
    elif date_filter == "yesterday":
        query = query.filter(CustomerActivity.activity_date == today_dt - timedelta(days=1))
    elif date_filter == "this_week":
        query = query.filter(CustomerActivity.activity_date >= today_dt - timedelta(days=7))
    elif date_filter == "this_month":
        query = query.filter(CustomerActivity.activity_date >= today_dt.replace(day=1))
    elif date_filter == "last_month":
        first_of_this_month = today_dt.replace(day=1)
        last_of_prev_month = first_of_this_month - timedelta(days=1)
        first_of_prev_month = last_of_prev_month.replace(day=1)
        query = query.filter(
            CustomerActivity.activity_date >= first_of_prev_month,
            CustomerActivity.activity_date <= last_of_prev_month,
        )

    if from_date:
        query = query.filter(CustomerActivity.activity_date >= from_date)
    if to_date:
        query = query.filter(CustomerActivity.activity_date <= to_date)

    records = query.order_by(CustomerActivity.id.desc()).all()
    mgr_ids = {r.reviewed_by_id for r in records if r.reviewed_by_id} | {
        r.created_by_id for r in records if r.created_by_id and getattr(r, "created_by_role", "") == "MANAGER"
    }
    mgr_map = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(mgr_ids)).all()} if mgr_ids else {}
    return [_build_activity_response(r, mgr_map, current_user_id=current_user.id) for r in records]


def dispatch_approval_whatsapp_and_feedback(
    db: Session,
    record: CustomerActivity,
    approval_label: str = "Manager Approval",
) -> None:
    """Dispatch queued WhatsApp messages and schedule 12h feedback links upon approval."""
    should_send_wa = False

    if record.phone_number and len(re.sub(r"\D", "", str(record.phone_number))) >= 10:
        should_send_wa = True

    if not should_send_wa and record.breakdown:
        try:
            bd_items = json.loads(record.breakdown)
            if isinstance(bd_items, list):
                for item in bd_items:
                    if isinstance(item, dict):
                        ph = item.get("phone") or item.get("phone_number")
                        if ph and len(re.sub(r"\D", "", str(ph))) >= 10:
                            should_send_wa = True
                            break
                        if item.get("send_whatsapp_on_approval") or item.get("queued_whatsapp"):
                            should_send_wa = True
                            break
        except Exception:
            pass

    if not should_send_wa and record.notes and "[WhatsApp Dispatch Queued on Manager Approval]" in record.notes:
        should_send_wa = True

    if not should_send_wa:
        return

    try:
        wa_results = AiSensyService.send_activity_whatsapp_notifications(record)
        sent_count = sum(1 for r in wa_results if r.get("success"))
        error_msgs = [r.get("error") for r in wa_results if not r.get("success") and r.get("error")]

        clean_notes = (record.notes or "").replace("[WhatsApp Dispatch Queued on Manager Approval]", "").strip()
        if sent_count > 0:
            record.notes = f"{clean_notes}\n[WhatsApp System]: {sent_count} message(s) sent successfully upon {approval_label}.".strip()
            try:
                from backend.app.services.feedback_form_service import schedule_feedback_links_for_activity
                schedule_feedback_links_for_activity(db, record, wa_results)
            except Exception as fb_sched_err:
                import logging
                logging.getLogger("aisensy_service").warning(f"Could not schedule 12h feedback link for activity #{record.id}: {fb_sched_err}")
        elif error_msgs:
            record.notes = f"{clean_notes}\n[WhatsApp System]: Delivery warning: {'; '.join(error_msgs[:2])}".strip()
        else:
            record.notes = f"{clean_notes}\n[WhatsApp System]: No messages dispatched (no valid phone numbers).".strip()
        db.commit()
        db.refresh(record)
    except Exception as wa_err:
        import logging
        logging.getLogger("aisensy_service").error(f"Failed to auto-send WhatsApp on approval for activity #{record.id}: {wa_err}")
        clean_notes = (record.notes or "").replace("[WhatsApp Dispatch Queued on Manager Approval]", "").strip()
        record.notes = f"{clean_notes}\n[WhatsApp System Error]: {str(wa_err)}".strip()
        try:
            db.commit()
            db.refresh(record)
        except Exception:
            pass


@router.post("/{record_id:int}/review", response_model=CustomerActivityResponse, summary="Approve or Reject an employee-submitted customer activity")
def review_customer_activity(
    record_id: int,
    action_data: CustomerApprovalAction,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import ensure_can_review_activity
    record = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.id == record_id,
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            ),
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity not found.")
    ensure_can_review_activity(record, "MANAGER", current_user.id)

    act = action_data.action.strip().upper()
    if act not in ["APPROVE", "REJECT"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Action must be APPROVE or REJECT.")

    if act == "APPROVE":
        record.approval_status = "APPROVED"
        record.rejection_reason = None
        record.reviewed_by_id = current_user.id
        record.reviewed_at = datetime.now(timezone.utc)
        if action_data.notes:
            existing_notes = record.notes or ""
            record.notes = f"{existing_notes}\n[Manager Approval Note]: {action_data.notes}".strip()
        try:
            db.flush()
            _sync_activity_subrecords(record, db)
            db.commit()
            db.refresh(record)
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to approve customer activity: {str(exc)}",
            )

        dispatch_approval_whatsapp_and_feedback(db, record, approval_label="Manager Approval")
    else:
        record.approval_status = "REJECTED"
        record.rejection_reason = action_data.rejection_reason or "Rejected by Showroom Manager."
        record.reviewed_by_id = current_user.id
        record.reviewed_at = datetime.now(timezone.utc)
        if action_data.notes:
            existing_notes = record.notes or ""
            record.notes = f"{existing_notes}\n[Manager Rejection Note]: {action_data.notes}".strip()
        try:
            db.flush()
            _sync_activity_subrecords(record, db)
            db.commit()
            db.refresh(record)
        except Exception as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to reject customer activity: {str(exc)}",
            )

    mgr_map = {current_user.id: current_user.full_name}
    return _build_activity_response(record, mgr_map)



@router.post("", response_model=CustomerActivityResponse, status_code=status.HTTP_201_CREATED, summary="Record a customer attended by an employee")
def create_customer_activity(
    activity_data: CustomerActivityCreate,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    # Verify employee belongs to manager's showroom branch
    employee = db.query(Employee).filter(
        Employee.id == activity_data.employee_id,
        Employee.branch_id == current_user.branch_id,
    ).first()
    if not employee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned employee not found in your showroom branch.",
        )

    record = CustomerActivity(
        branch_id=current_user.branch_id,
        employee_id=employee.id,
        customers_count=activity_data.customers_count if activity_data.customers_count is not None else 1,
        breakdown=activity_data.breakdown,
        customer_name=(activity_data.customer_name or "Customer Interaction").strip(),
        phone_number=(activity_data.phone_number or "").strip(),
        whatsapp_number=(activity_data.whatsapp_number or "").strip(),
        visit_source=(activity_data.visit_source or "").strip() or None,
        visit_source_note=(activity_data.visit_source_note or "").strip() or None,
        dob=activity_data.dob,
        anniversary=activity_data.anniversary,
        product_value=activity_data.product_value or 0.0,
        activity_date=activity_data.activity_date or date.today(),
        status=activity_data.status or "Walkin",
        notes=activity_data.notes,
        supported_by_type=(activity_data.supported_by_type or "").strip() or None,
        supported_by_note=(activity_data.supported_by_note or "").strip() or None,
        referred_to_other_counter=bool(getattr(activity_data, "referred_to_other_counter", False)),
        referred_counter_note=(activity_data.referred_counter_note or "").strip() or None,
        is_random_visit=bool(getattr(activity_data, "is_random_visit", False)),
        approval_status="PENDING",
        created_by_role="MANAGER",
        created_by_id=current_user.id,
        reviewed_by_id=None,
        reviewed_at=None,
    )
    try:
        db.add(record)
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to record customer activity: {str(e)}",
        )

    return _build_activity_response(record)


def _add_months(orig_date: date, months: int) -> date:
    """Safely adds months to a date, preserving day of month or clapping to month end."""
    year = orig_date.year + (orig_date.month + months - 1) // 12
    month = (orig_date.month + months - 1) % 12 + 1
    max_day = calendar.monthrange(year, month)[1]
    day = min(orig_date.day, max_day)
    return date(year, month, day)


def _clamp_scheme_day_28(d: date) -> date:
    """Cap reminder day to 28 so monthly reminders never hit 29, 30, 31 or leap-year issues."""
    return d.replace(day=min(d.day, 28))


def _sync_activity_subrecords(record: CustomerActivity, db: Session) -> None:
    """Sync individual customer scheme records, google reviews, direct feedbacks, and scheme payment reminders from breakdown."""
    if not record.breakdown:
        return
    try:
        items = json.loads(record.breakdown)
        if not isinstance(items, list):
            return

        # Auto-enrich product name & category from stock inventory whenever a tag number is provided
        try:
            from backend.app.services.stock_service import StockService
            if StockService.enrich_breakdown_products(db, items):
                record.breakdown = json.dumps(items)
        except Exception:
            pass

        tag = f"Activity #{record.id}"

        # Collect existing review statuses to preserve manual approvals if already verified
        existing_gr_statuses = {
            r.customer_name: (r.status or "").upper()
            for r in db.query(GoogleReview).filter(
                GoogleReview.branch_id == record.branch_id,
                GoogleReview.employee_id == record.employee_id,
                GoogleReview.notes.like(f"%{tag}%")
            ).all()
        }
        existing_vr_statuses = {
            r.customer_name: (r.status or "").upper()
            for r in db.query(VideoReview).filter(
                VideoReview.branch_id == record.branch_id,
                VideoReview.employee_id == record.employee_id,
                VideoReview.notes.like(f"%{tag}%")
            ).all()
        }

        # Remove previous subrecords generated by this customer activity (regardless of previous employee_id)
        db.query(SchemeRecord).filter(
            SchemeRecord.branch_id == record.branch_id,
            SchemeRecord.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(SchemePaymentReminder).filter(
            SchemePaymentReminder.customer_activity_id == record.id
        ).delete(synchronize_session=False)

        db.query(GoogleReview).filter(
            GoogleReview.branch_id == record.branch_id,
            GoogleReview.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(CustomerFeedback).filter(
            CustomerFeedback.branch_id == record.branch_id,
            CustomerFeedback.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(VideoReview).filter(
            VideoReview.branch_id == record.branch_id,
            VideoReview.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        is_act_approved = (record.approval_status or "").upper() == "APPROVED"
        is_act_rejected = (record.approval_status or "").upper() == "REJECTED"

        for item in items:
            c_name = (item.get("name") or record.customer_name or "Customer").strip()
            c_phone = (item.get("phone") or record.phone_number or "").strip()

            act_date = record.activity_date
            if isinstance(act_date, str):
                try:
                    act_date = date.fromisoformat(act_date)
                except Exception:
                    act_date = date.today()

            # 1. Schemes Closed & Payment Reminders
            raw_s_name = (item.get("scheme_name") or "").strip()
            if (item.get("has_scheme") or raw_s_name) and raw_s_name.lower() not in ("none", "no scheme"):
                s_name = raw_s_name or "SIRISAMRUDDHI GOLDEN DREAMS"
                try:
                    s_amt = float(item.get("scheme_amount") or 0.0)
                except (ValueError, TypeError):
                    s_amt = 0.0

                s_notes = (item.get("scheme_notes") or item.get("price_notes") or "").strip()

                if is_act_approved:
                    sr = SchemeRecord(
                        branch_id=record.branch_id,
                        employee_id=record.employee_id,
                        customer_name=c_name,
                        customers_count=1,
                        scheme_name=s_name,
                        amount=s_amt,
                        record_date=act_date,
                        notes=f"Enrolled in {s_name} with Customer #{item.get('id', 1)}. {s_notes} Linked to {tag}".strip(),
                    )
                    db.add(sr)

                # Scheme Payment Reminders: Auto-added when saved (day capped at 28 for Feb/leap-year safety)
                # Nidhi scheme is exactly 10 months; other 2 schemes are 11 months
                rem_date_str = item.get("scheme_reminder_date") or item.get("reminder_date")
                if rem_date_str:
                    try:
                        start_due = _clamp_scheme_day_28(date.fromisoformat(str(rem_date_str).split("T")[0]))
                    except Exception:
                        start_due = _clamp_scheme_day_28(_add_months(act_date, 1))
                else:
                    start_due = _clamp_scheme_day_28(_add_months(act_date, 1))

                if "NIDHI" in s_name.upper():
                    total_inst = 10
                else:
                    total_inst = 11

                for inst_no in range(1, total_inst + 1):
                    inst_due = _add_months(start_due, inst_no - 1)
                    spr = SchemePaymentReminder(
                        branch_id=record.branch_id,
                        employee_id=record.employee_id,
                        customer_activity_id=record.id,
                        customer_name=c_name,
                        phone=c_phone,
                        scheme_name=s_name,
                        installment_no=inst_no,
                        total_installments=total_inst,
                        amount=s_amt,
                        due_date=inst_due,
                        price_notes=s_notes or None,
                        status="Pending",
                    )
                    db.add(spr)

            # 2. Google Review
            if item.get("has_google_review") or item.get("google_review_text"):
                try:
                    gr_rating = int(item.get("google_review_rating") or 5)
                except (ValueError, TypeError):
                    gr_rating = 5
                gr_text = (item.get("google_review_text") or "Customer left a 5-star Google Review!").strip()
                proof_url = (item.get("google_review_screenshot") or item.get("screenshot_url") or "").strip() or None

                is_act_approved = (record.approval_status or "").upper() == "APPROVED"
                is_act_rejected = (record.approval_status or "").upper() == "REJECTED"

                if is_act_approved:
                    gr_status = "APPROVED"
                elif is_act_rejected:
                    gr_status = "REJECTED"
                else:
                    gr_status = "PENDING"

                gr = GoogleReview(
                    branch_id=record.branch_id,
                    employee_id=record.employee_id,
                    customer_name=c_name,
                    customers_count=1,
                    review_date=act_date,
                    rating=gr_rating,
                    review_text=gr_text,
                    screenshot_url=proof_url,
                    notes=f"Google review from customer interaction. Linked to {tag}",
                    status=gr_status,
                    submitted_by_role=record.created_by_role or "EMPLOYEE",
                    reviewed_by_id=record.reviewed_by_id if gr_status == "APPROVED" else None,
                    reviewed_at=record.reviewed_at if gr_status == "APPROVED" else None,
                )
                db.add(gr)

            # 3. Direct Customer Feedback (1 point per approved/verified feedback)
            if item.get("has_customer_feedback") or item.get("feedback_text"):
                try:
                    fb_rating = int(item.get("feedback_rating") or 5)
                except (ValueError, TypeError):
                    fb_rating = 5
                fb_text = item.get("feedback_text") or "Showroom direct customer feedback"
                fb_proof = (
                    item.get("feedback_screenshot")
                    or item.get("customer_feedback_proof")
                    or item.get("feedback_proof_url")
                    or ""
                ).strip() or None

                fb_status = "Verified" if is_act_approved else ("Rejected" if is_act_rejected else "Pending")

                cf = CustomerFeedback(
                    branch_id=record.branch_id,
                    employee_id=record.employee_id,
                    customer_name=c_name,
                    customer_phone=c_phone,
                    feedback_date=act_date,
                    rating=fb_rating,
                    category="Customer Service",
                    feedback_text=fb_text,
                    screenshot_url=fb_proof,
                    notes=f"Customer direct feedback from interaction. Linked to {tag}",
                    status=fb_status,
                )
                db.add(cf)

            # 4. Video Review (5 points per video)
            if item.get("has_video_review") or item.get("video_title") or item.get("video_screenshot"):
                try:
                    v_count = max(1, int(item.get("videos_count") or 1))
                except (ValueError, TypeError):
                    v_count = 1
                v_title = (item.get("video_title") or f"Customer Review Video - {c_name}").strip()
                v_url = (item.get("video_url") or "").strip() or None
                v_proof = (item.get("video_screenshot") or item.get("video_proof_url") or item.get("screenshot_url") or "").strip() or None

                is_act_approved = (record.approval_status or "").upper() == "APPROVED"
                is_act_rejected = (record.approval_status or "").upper() == "REJECTED"

                if is_act_approved:
                    vr_status = "APPROVED"
                elif is_act_rejected:
                    vr_status = "REJECTED"
                else:
                    vr_status = "PENDING"

                vr = VideoReview(
                    branch_id=record.branch_id,
                    employee_id=record.employee_id,
                    customer_name=c_name,
                    videos_count=v_count,
                    video_title=v_title,
                    video_url=v_url,
                    review_date=act_date,
                    screenshot_url=v_proof,
                    notes=f"Video review from customer interaction. Linked to {tag}",
                    status=vr_status,
                    submitted_by_role=record.created_by_role or "EMPLOYEE",
                    reviewed_by_id=record.reviewed_by_id if vr_status == "APPROVED" else None,
                    reviewed_at=record.reviewed_at if vr_status == "APPROVED" else None,
                )
                db.add(vr)

        # 5. Sync to OutdoorMarketingCustomer and Duty if linked
        if record.notes and "[Outdoor Customer #" in record.notes:
            try:
                m = re.search(r"\[Outdoor Customer #(\d+)\]", record.notes)
                if m:
                    oc_id = int(m.group(1))
                    from backend.app.models.outdoor_marketing import OutdoorMarketingCustomer, OutdoorMarketingDuty
                    oc = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.id == oc_id).first()
                    if oc:
                        if (record.approval_status or "").upper() == "APPROVED":
                            oc.status = "Approved"
                            if oc.duty_id:
                                duty = db.query(OutdoorMarketingDuty).filter(OutdoorMarketingDuty.id == oc.duty_id).first()
                                if duty:
                                    all_c = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id).all()
                                    if all(c.status in ("Approved", "Converted", "Closed") for c in all_c):
                                        duty.status = "Approved"
                        elif (record.approval_status or "").upper() == "REJECTED":
                            oc.status = "Rejected"
                            if oc.duty_id:
                                duty = db.query(OutdoorMarketingDuty).filter(OutdoorMarketingDuty.id == oc.duty_id).first()
                                if duty:
                                    duty.status = "Rejected"
            except Exception as oc_err:
                pass

        # 6. Auto-sync sold product IDs with StockProduct inventory
        try:
            from backend.app.services.stock_service import StockService
            StockService.sync_activity_sold_products(db, record)
        except Exception as stock_err:
            pass

        db.flush()
    except Exception as err:
        db.rollback()
        logger.warning(f"Failed to sync activity subrecords: {err}")


def _apply_activity_update(record: CustomerActivity, update_data: CustomerActivityUpdate, current_user_id: Optional[int] = None) -> None:
    """Apply fields from update_data onto the CustomerActivity ORM record."""
    if getattr(update_data, "employee_id", None) is not None:
        record.employee_id = update_data.employee_id
    if update_data.customers_count is not None:
        record.customers_count = update_data.customers_count
    if update_data.breakdown is not None:
        record.breakdown = update_data.breakdown
    if update_data.customer_name is not None:
        record.customer_name = update_data.customer_name.strip()
    if update_data.phone_number is not None:
        record.phone_number = update_data.phone_number.strip()
    if update_data.whatsapp_number is not None:
        record.whatsapp_number = update_data.whatsapp_number.strip()
    if update_data.visit_source is not None:
        record.visit_source = update_data.visit_source.strip() or None
    if update_data.visit_source_note is not None:
        record.visit_source_note = update_data.visit_source_note.strip() or None
    if update_data.dob is not None:
        record.dob = update_data.dob
    if update_data.anniversary is not None:
        record.anniversary = update_data.anniversary
    if update_data.product_value is not None:
        record.product_value = update_data.product_value
    if update_data.activity_date is not None:
        record.activity_date = update_data.activity_date
    if update_data.status is not None:
        record.status = update_data.status
    if update_data.notes is not None:
        record.notes = update_data.notes

    # Updating customer log sets status to PENDING so manager reviews and approves the updated record
    record.approval_status = "PENDING"
    record.reviewed_by_id = None
    record.reviewed_at = None
    record.rejection_reason = None


def _commit_activity_update(record: CustomerActivity, db: Session) -> None:
    """Commit update and refresh, rolling back on error."""
    try:
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update customer activity: {str(e)}",
        )


def _build_activity_response(
    record: CustomerActivity,
    mgr_map: Optional[dict] = None,
    current_user_id: Optional[int] = None,
) -> CustomerActivityResponse:
    """Build a CustomerActivityResponse from an ORM record."""
    emp_name = record.employee.full_name if record.employee else None
    emp_code = record.employee.employee_code if record.employee else None
    b_name = record.branch.name if record.branch else None
    b_code = record.branch.code if record.branch else None

    reviewed_name = None
    rev_id = getattr(record, 'reviewed_by_id', None)
    if rev_id and mgr_map and rev_id in mgr_map:
        reviewed_name = mgr_map[rev_id]
    elif rev_id:
        reviewed_name = "Showroom Manager"
    elif getattr(record, 'approval_status', '') in ['APPROVED', 'REJECTED']:
        c_role = getattr(record, 'created_by_role', '')
        c_id = getattr(record, 'created_by_id', None)
        if c_role == 'MANAGER' and c_id and mgr_map and c_id in mgr_map:
            reviewed_name = mgr_map[c_id]
        else:
            reviewed_name = "Showroom Manager"

    eff_role = getattr(record, 'assigned_to_role', None) or (
        "ADMIN" if getattr(record, 'assigned_to_admin', False) else None
    )
    eff_uid = getattr(record, 'assigned_to_user_id', None)
    eff_name = getattr(record, 'assigned_to_name', None) or ("Admin" if eff_role == "ADMIN" else None)
    eff_by = getattr(record, 'assigned_by_name', None) or getattr(record, 'assigned_to_admin_by', None)
    eff_at = getattr(record, 'assigned_at', None) or getattr(record, 'assigned_to_admin_at', None)
    try:
        hist = json.loads(record.assignment_history) if getattr(record, 'assignment_history', None) else []
        if not isinstance(hist, list):
            hist = []
    except Exception:
        hist = []
    if not hist and eff_role == "ADMIN" and eff_by:
        hist = [{"from": eff_by, "to": "Admin", "at": eff_at.isoformat() if eff_at else ""}]
    if current_user_id is not None:
        can_review = (eff_role is None) or (eff_role == "MANAGER" and eff_uid == current_user_id)
    else:
        can_review = (eff_role is None)

    return CustomerActivityResponse(
        id=record.id,
        branch_id=record.branch_id,
        branch_code=b_code,
        branch_name=b_name,
        employee_id=record.employee_id,
        employee_name=emp_name,
        employee_code=emp_code,
        customers_count=getattr(record, 'customers_count', 1) or 1,
        breakdown=getattr(record, 'breakdown', None),
        customer_name=record.customer_name,
        phone_number=record.phone_number,
        whatsapp_number=getattr(record, 'whatsapp_number', "") or "",
        visit_source=getattr(record, 'visit_source', None),
        visit_source_note=getattr(record, 'visit_source_note', None),
        dob=getattr(record, 'dob', None),
        anniversary=getattr(record, 'anniversary', None),
        product_value=getattr(record, 'product_value', 0.0) or 0.0,
        activity_date=record.activity_date,
        status=record.status,
        approval_status=getattr(record, 'approval_status', 'PENDING') or 'PENDING',
        created_by_role=getattr(record, 'created_by_role', 'MANAGER') or 'MANAGER',
        created_by_id=getattr(record, 'created_by_id', None),
        rejection_reason=getattr(record, 'rejection_reason', None),
        reviewed_by_id=getattr(record, 'reviewed_by_id', None),
        reviewed_at=getattr(record, 'reviewed_at', None),
        reviewed_by_name=reviewed_name,
        notes=record.notes,
        supported_by_type=getattr(record, 'supported_by_type', None),
        supported_by_note=getattr(record, 'supported_by_note', None),
        referred_to_other_counter=bool(getattr(record, 'referred_to_other_counter', False)),
        referred_counter_note=getattr(record, 'referred_counter_note', None),
        is_random_visit=bool(getattr(record, 'is_random_visit', False)),
        assigned_to_admin=bool(getattr(record, 'assigned_to_admin', False)),
        assigned_to_admin_by=getattr(record, 'assigned_to_admin_by', None),
        assigned_to_admin_at=getattr(record, 'assigned_to_admin_at', None),
        assigned_to_role=eff_role,
        assigned_to_user_id=eff_uid,
        assigned_to_name=eff_name,
        assigned_by_name=eff_by,
        assigned_at=eff_at,
        assignment_history=hist,
        can_review=can_review,
        manager_note=getattr(record, 'manager_note', None),
        manager_note_by=getattr(record, 'manager_note_by', None),
        manager_note_at=getattr(record, 'manager_note_at', None),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


@router.post("/{record_id:int}/manager-note", response_model=CustomerActivityResponse, summary="Add a manager note on a customer log and notify the employee")
def add_manager_note_to_activity(
    record_id: int,
    payload: dict = Body(...),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    note_clean = (payload.get("note") or "").strip()
    if not note_clean:
        raise HTTPException(status_code=400, detail="Please enter a note.")

    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            ),
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Customer activity record not found.")

    now_utc = datetime.now(timezone.utc)
    record.manager_note = note_clean
    record.manager_note_by = current_user.full_name
    record.manager_note_at = now_utc
    record.updated_at = now_utc
    commit_or_rollback(db, "Failed to save manager note.")
    db.refresh(record)
    return _build_activity_response(record, current_user_id=current_user.id)


@router.post("/{record_id:int}/assign", response_model=CustomerActivityResponse, summary="Assign customer log to Admin, HR, or a Manager")
def assign_customer_activity_endpoint(
    record_id: int,
    payload: dict = Body(...),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import assign_customer_activity
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            ),
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Customer activity record not found.")

    updated = assign_customer_activity(
        db=db,
        record=record,
        target_role=payload.get("target_role", ""),
        target_user_id=payload.get("target_user_id"),
        actor_role="MANAGER",
        actor_user_id=current_user.id,
        actor_label=f"Manager ({current_user.full_name})",
    )
    return _build_activity_response(updated, current_user_id=current_user.id)


@router.post("/{record_id:int}/assign-admin", response_model=CustomerActivityResponse, summary="Assign customer log to Admin for approval/review")
def assign_customer_activity_to_admin(
    record_id: int,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import assign_customer_activity
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Customer activity record not found.")

    updated = assign_customer_activity(
        db=db,
        record=record,
        target_role="ADMIN",
        target_user_id=None,
        actor_role="MANAGER",
        actor_user_id=current_user.id,
        actor_label=f"Manager ({current_user.full_name})",
    )
    return _build_activity_response(updated, current_user_id=current_user.id)


# PUT
@router.put("/{record_id:int}", response_model=CustomerActivityResponse, summary="Update a customer activity record (full replace)")
def put_customer_activity(
    record_id: int,
    update_data: CustomerActivityUpdate,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity record not found.")
    _apply_activity_update(record, update_data, current_user.id)
    _commit_activity_update(record, db)
    # WhatsApp is only sent via explicit button click (/send-whatsapp endpoint).
    return _build_activity_response(record)


@router.patch("/{record_id:int}", response_model=CustomerActivityResponse, summary="Partially update a customer activity record")
def patch_customer_activity(
    record_id: int,
    update_data: CustomerActivityUpdate,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity record not found.")
    _apply_activity_update(record, update_data, current_user.id)
    _commit_activity_update(record, db)
    # WhatsApp is only sent via explicit button click (/send-whatsapp endpoint).

    return _build_activity_response(record)


@router.post("/{record_id:int}/send-whatsapp", summary="Manually trigger WhatsApp notification for a customer activity record via AiSensy")
def send_customer_activity_whatsapp(
    record_id: int,
    req: SendWhatsAppRequest = SendWhatsAppRequest(),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer activity record not found in your showroom branch.",
        )

    results = AiSensyService.send_activity_whatsapp_notifications(
        record,
        specific_customer_index=req.customer_index,
    )

    if not results:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid phone numbers found for the selected customer(s) to send WhatsApp messages.",
        )

    success_count = sum(1 for r in results if r.get("success"))
    if success_count > 0 and (getattr(record, "approval_status", "APPROVED") or "APPROVED").upper() == "APPROVED":
        try:
            from backend.app.services.feedback_form_service import schedule_feedback_links_for_activity
            schedule_feedback_links_for_activity(db, record, results)
        except Exception:
            pass
    return {
        "success": success_count > 0,
        "record_id": record.id,
        "total_attempted": len(results),
        "total_sent": success_count,
        "results": results,
    }


@router.delete("/{record_id:int}", status_code=status.HTTP_200_OK, summary="Delete a customer activity record")
def delete_customer_activity(
    record_id: int,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found.")

    # Clean up linked subrecords
    tag = f"Activity #{record.id}"
    try:
        db.query(SchemeRecord).filter(
            SchemeRecord.branch_id == record.branch_id,
            SchemeRecord.employee_id == record.employee_id,
            SchemeRecord.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(GoogleReview).filter(
            GoogleReview.branch_id == record.branch_id,
            GoogleReview.employee_id == record.employee_id,
            GoogleReview.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(VideoReview).filter(
            VideoReview.branch_id == record.branch_id,
            VideoReview.employee_id == record.employee_id,
            VideoReview.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(CustomerFeedback).filter(
            CustomerFeedback.branch_id == record.branch_id,
            CustomerFeedback.employee_id == record.employee_id,
            CustomerFeedback.notes.like(f"%{tag}%")
        ).delete(synchronize_session=False)

        db.query(SchemePaymentReminder).filter(
            SchemePaymentReminder.customer_activity_id == record.id
        ).delete(synchronize_session=False)
    except Exception as cleanup_err:
        logger.warning(f"Cleaning subrecords for activity #{record.id}: {cleanup_err}")

    try:
        from backend.app.services.stock_service import StockService
        StockService.clear_activity_sold_products(db, record.id)
        db.delete(record)
        db.commit()
        return {"message": "Customer activity record deleted successfully."}
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete customer activity: {str(e)}",
        )


@router.post("/upload-photo", status_code=status.HTTP_201_CREATED, summary="Upload photo for sold customer activity item or invoice")
async def upload_customer_item_photo(
    file: UploadFile = File(...),
):
    """Uploads sold item or customer activity photo proof. Accepts JPEG, PNG, or WebP up to 10MB."""
    content_type = file.content_type.lower() if file.content_type else ""
    allowed_mimes = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }
    if content_type not in allowed_mimes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image format. Please upload JPEG, PNG, or WebP photo.",
        )
    os.makedirs(settings.MEDIA_DIR, exist_ok=True)
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image file size exceeds 10MB limit.")
    ext = allowed_mimes.get(content_type, ".jpg")
    filename = f"sold_photo_{uuid.uuid4().hex[:12]}{ext}"
    file_path = os.path.join(settings.MEDIA_DIR, filename)
    with open(file_path, "wb") as f:
        f.write(contents)
    rel_url = f"/uploads/{filename}"
    return {"url": rel_url, "photo_url": rel_url, "message": "Photo uploaded successfully"}


# -------------------------------------------------------------------------
# Branch Manager Pending Leaves Review
# -------------------------------------------------------------------------
@router.get("/leaves/assignees", summary="List valid assignees (Admin, HR, all Managers) for leave requests")
def get_branch_leave_assignees(
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import list_leave_assignees
    return list_leave_assignees(db)


@router.get("/leaves/pending", summary="List pending employee leave requests for manager's branch or assigned to this manager")
def get_branch_pending_leaves(
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.models.branch import Branch
    reqs = (
        db.query(EmployeeLeaveRequest)
        .filter(
            EmployeeLeaveRequest.status == "PENDING",
            or_(
                EmployeeLeaveRequest.branch_id == current_manager.branch_id,
                and_(
                    EmployeeLeaveRequest.assigned_to_role == "MANAGER",
                    EmployeeLeaveRequest.assigned_to_user_id == current_manager.id,
                ),
            ),
        )
        .order_by(EmployeeLeaveRequest.created_at.desc())
        .all()
    )

    branches_map = {b.id: b.name for b in db.query(Branch).all()}
    emp_ids = [r.employee_id for r in reqs]
    employees_map = {
        e.id: e for e in db.query(Employee).filter(Employee.id.in_(emp_ids)).all()
    } if emp_ids else {}
    return [
        {
            "id": r.id,
            "branch_id": r.branch_id,
            "branch_name": branches_map.get(r.branch_id, "Showroom"),
            "employee_id": r.employee_id,
            "employee_name": employees_map.get(r.employee_id).full_name if employees_map.get(r.employee_id) else "Staff Member",
            "employee_code": employees_map.get(r.employee_id).employee_code if employees_map.get(r.employee_id) else "",
            "employee_designation": employees_map.get(r.employee_id).designation if employees_map.get(r.employee_id) else "Sales Executive",
            "leave_type": r.leave_type,
            "subject": r.subject,
            "message": r.message,
            "from_date": r.from_date.isoformat() if r.from_date else "",
            "to_date": r.to_date.isoformat() if r.to_date else "",
            "days_count": r.days_count,
            "status": r.status,
            "assigned_to_role": getattr(r, "assigned_to_role", None),
            "assigned_to_user_id": getattr(r, "assigned_to_user_id", None),
            "assigned_to_name": getattr(r, "assigned_to_name", None),
            "assigned_by_name": getattr(r, "assigned_by_name", None),
            "assigned_at": r.assigned_at.isoformat() if getattr(r, "assigned_at", None) else None,
            "assignment_history": json.loads(r.assignment_history) if getattr(r, "assignment_history", None) else [],
            "can_review": (getattr(r, "assigned_to_role", None) is None)
            or (
                getattr(r, "assigned_to_role", None) == "MANAGER"
                and getattr(r, "assigned_to_user_id", None) == current_manager.id
            ),
            "created_at": r.created_at.isoformat() if r.created_at else "",
        }
        for r in reqs
    ]


@router.post("/leaves/{leave_id}/assign", summary="Assign a pending leave request to Admin, HR, or a Manager")
def assign_branch_leave(
    leave_id: int,
    payload: dict = Body(...),
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import assign_leave_request
    req = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.id == leave_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Leave request not found.")
    if req.assigned_to_role is None and req.branch_id != current_manager.branch_id:
        raise HTTPException(status_code=403, detail="Leave request belongs to another branch.")

    updated = assign_leave_request(
        db=db,
        req=req,
        target_role=payload.get("target_role", ""),
        target_user_id=payload.get("target_user_id"),
        actor_role="MANAGER",
        actor_user_id=current_manager.id,
        actor_label=f"Manager ({current_manager.full_name})",
    )
    return {
        "id": updated.id,
        "assigned_to_role": updated.assigned_to_role,
        "assigned_to_user_id": updated.assigned_to_user_id,
        "assigned_to_name": updated.assigned_to_name,
        "assigned_by_name": updated.assigned_by_name,
        "message": f"Leave request #{updated.id} assigned to {updated.assigned_to_name}.",
    }


@router.post("/leaves/{leave_id}/review", summary="Branch manager approve or reject employee leave")
def review_branch_leave(
    leave_id: int,
    action: CustomerApprovalAction,
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.leave_service import ensure_can_review_leave
    req = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.id == leave_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Leave request not found.")
    if not req.assigned_to_role and req.branch_id != current_manager.branch_id:
        raise HTTPException(status_code=404, detail="Leave request not found for this branch.")

    ensure_can_review_leave(req, "MANAGER", current_manager.id)

    decision = (action.status or "").strip().upper()
    if decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(status_code=400, detail="Status must be either 'APPROVED' or 'REJECTED'.")

    req.status = decision
    req.reviewed_by_id = current_manager.id
    req.reviewed_by_name = f"Manager ({current_manager.full_name})"
    if decision == "REJECTED":
        req.rejection_reason = action.rejection_reason or "Leave request declined by branch manager."
    else:
        req.rejection_reason = None
    req.updated_at = datetime.now(timezone.utc)

    commit_or_rollback(db, "Failed to update leave request.")
    db.refresh(req)

    return {
        "id": req.id,
        "status": req.status,
        "reviewed_by_name": req.reviewed_by_name,
        "rejection_reason": req.rejection_reason,
        "message": f"Leave request #{req.id} {decision.lower()} successfully.",
    }

