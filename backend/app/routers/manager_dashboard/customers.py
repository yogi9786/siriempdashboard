import re
import os
import uuid
import json
import calendar
import logging
from typing import List, Optional, Dict, Any
from datetime import date, datetime, timezone, timedelta
from pydantic import BaseModel
from fastapi import APIRouter, Body, Depends, HTTPException, Query, status, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
from backend.app.core.config import settings
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.core.cache import cache
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity, SchemeRecord, GoogleReview, VideoReview, SchemePaymentReminder
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.hr_dashboard.hr import EmployeeLeaveRequest
from backend.app.schemas.shared.activity import (
    CustomerActivityCreate,
    CustomerActivityUpdate,
    CustomerActivityResponse,
    CustomerApprovalAction,
    SendWhatsAppRequest,
    PendingCountsResponse,
    ReportFollowupUpdate,
)
from backend.app.services.shared.aisensy_service import AiSensyService
from backend.app.dependencies.auth import get_current_manager
from backend.app.helpers.manager_dashboard.customers_helpers import (
    dispatch_approval_whatsapp_and_feedback,
    _add_months,
    _clamp_scheme_day_28,
    _sync_activity_subrecords,
    _apply_activity_update,
    _commit_activity_update,
    _build_activity_response,
)


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/customers", tags=["Customer Activity"])


@router.get("/reference-staff", summary="List branch employees and managers for Reference dropdown (excludes HR and Admin)")
def list_manager_reference_staff(
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.shared.points_service import list_reference_staff
    return list_reference_staff(db, branch_id=current_user.branch_id)


@router.get("/lookup", summary="Search existing customers by name or phone for Existing Customer auto-fill")
def lookup_manager_existing_customers(
    q: Optional[str] = Query(None, description="Search by customer name or phone"),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    query = db.query(CustomerActivity).filter(CustomerActivity.branch_id == current_user.branch_id)
    if q and q.strip():
        like_q = f"%{q.strip()}%"
        query = query.filter(
            or_(
                CustomerActivity.customer_name.ilike(like_q),
                CustomerActivity.phone_number.ilike(like_q),
                CustomerActivity.whatsapp_number.ilike(like_q),
            )
        )
    rows = query.order_by(CustomerActivity.id.desc()).limit(100).all()
    seen = set()
    results = []
    for r in rows:
        name = (r.customer_name or "").strip()
        phone = (r.phone_number or "").strip()
        wa = (r.whatsapp_number or "").strip()
        if not name or name.lower().startswith("customer interaction"):
            continue
        key = (name.lower(), phone)
        if key in seen:
            continue
        seen.add(key)
        results.append({
            "activity_id": r.id,
            "customer_name": name,
            "phone_number": phone,
            "whatsapp_number": wa,
            "last_status": r.status,
            "last_visit_date": r.activity_date.isoformat() if r.activity_date else None,
        })
        if len(results) >= 25:
            break
    return results


@router.post("/{record_id:int}/mark-sold", response_model=CustomerActivityResponse, summary="Move an Advance Paid customer log to Sold and dispatch Sold WhatsApp")
def mark_manager_customer_sold(
    record_id: int,
    payload: Optional[dict] = Body(default=None),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.branch_id == current_user.branch_id,
        )
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity record not found.")

    p = payload or {}
    new_pid = (p.get("product_id") or "").strip()
    new_pval = p.get("product_value")
    extra_notes = (p.get("notes") or "").strip()

    record.status = "Sold"
    if new_pval is not None and str(new_pval).strip() != "":
        try:
            record.product_value = float(new_pval)
        except Exception:
            pass
    if record.breakdown:
        try:
            items = json.loads(record.breakdown)
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, dict):
                        st_u = (item.get("status") or "").strip().lower()
                        if "advance" in st_u or not st_u:
                            item["status"] = "Sold"
                        if new_pid and not item.get("product_id"):
                            item["product_id"] = new_pid
                        if new_pval is not None and str(new_pval).strip() != "":
                            item["product_value"] = new_pval
                record.breakdown = json.dumps(items)
        except Exception:
            pass
    if extra_notes:
        record.notes = f"{record.notes or ''}\n[Completed Sale]: {extra_notes}".strip()

    record.approval_status = "APPROVED"
    record.reviewed_by_id = current_user.id
    record.reviewed_at = datetime.now(timezone.utc)
    record.rejection_reason = None

    try:
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
        cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to mark as Sold: {str(exc)}")

    dispatch_approval_whatsapp_and_feedback(db, record, approval_label="Sale Completed")
    mgr_map = {current_user.id: current_user.full_name}
    return _build_activity_response(record, mgr_map)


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


@router.post("/{record_id:int}/review", response_model=CustomerActivityResponse, summary="Approve or Reject an employee-submitted customer activity")
def review_customer_activity(
    record_id: int,
    action_data: CustomerApprovalAction,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.core.concurrency import acquire_key_lock
    from backend.app.services.hr_dashboard.leave_service import ensure_can_review_activity

    with acquire_key_lock(f"review_activity:{record_id}", ttl_seconds=15):
        return _review_customer_activity_impl(record_id, action_data, current_user, db)


def _review_customer_activity_impl(
    record_id: int,
    action_data: CustomerApprovalAction,
    current_user: User,
    db: Session,
):
    from backend.app.services.hr_dashboard.leave_service import ensure_can_review_activity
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

    # Idempotency guard: if already in the target state, return cleanly without re-sending WhatsApp
    target_status = "APPROVED" if act == "APPROVE" else "REJECTED"
    if (record.approval_status or "").strip().upper() == target_status:
        mgr_map = {current_user.id: current_user.full_name}
        return _build_activity_response(record, mgr_map)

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
    cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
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
        has_report=bool(getattr(activity_data, "has_report", False)),
        report_description=(activity_data.report_description or "").strip() or None if getattr(activity_data, "has_report", False) else None,
        report_images=(
            json.dumps([str(u).strip() for u in (activity_data.report_images or []) if str(u).strip()])
            if getattr(activity_data, "has_report", False) and getattr(activity_data, "report_images", None)
            else None
        ),
        report_followup_date=activity_data.report_followup_date if getattr(activity_data, "has_report", False) else None,
        report_followup_status=(activity_data.report_followup_status or "Pending").strip() if getattr(activity_data, "has_report", False) else "Pending",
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
        cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to record customer activity: {str(e)}",
        )

    return _build_activity_response(record)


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
    from backend.app.services.hr_dashboard.leave_service import assign_customer_activity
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
    from backend.app.services.hr_dashboard.leave_service import assign_customer_activity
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
    cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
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
    cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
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
            from backend.app.services.shared.feedback_form_service import schedule_feedback_links_for_activity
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
        from backend.app.services.shared.stock_service import StockService
        StockService.clear_activity_sold_products(db, record.id)
        branch_id = record.branch_id
        emp_id = record.employee_id
        db.delete(record)
        db.commit()
        cache.invalidate_activity_scopes(branch_id=branch_id, employee_id=emp_id)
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


@router.post("/upload-report-image", status_code=status.HTTP_201_CREATED, summary="Upload report image for customer log (Manager)")
async def upload_manager_report_image(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_manager),
):
    """Uploads an image for a customer log report. Accepts JPEG, PNG, or WebP up to 10MB."""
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
    filename = f"report_img_{uuid.uuid4().hex[:12]}{ext}"
    file_path = os.path.join(settings.MEDIA_DIR, filename)
    with open(file_path, "wb") as f:
        f.write(contents)
    rel_url = f"/uploads/{filename}"
    return {"url": rel_url, "photo_url": rel_url, "message": "Report image uploaded successfully"}


@router.get("/reports", response_model=List[CustomerActivityResponse], summary="List all customer log reports & follow-up reminders for manager's branch")
def list_manager_customer_reports(
    followup_status: Optional[str] = Query(None, description="Filter: Pending, Followed Up, Completed, due, all"),
    search: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    query = (
        db.query(CustomerActivity)
        .join(Employee, CustomerActivity.employee_id == Employee.id)
        .filter(
            CustomerActivity.has_report == True,
            or_(
                CustomerActivity.branch_id == current_user.branch_id,
                and_(
                    CustomerActivity.assigned_to_role == "MANAGER",
                    CustomerActivity.assigned_to_user_id == current_user.id,
                ),
            ),
        )
    )

    today_dt = date.today()
    if followup_status and followup_status.lower() != "all":
        st_lower = followup_status.strip().lower()
        if st_lower == "due":
            query = query.filter(
                CustomerActivity.report_followup_date.isnot(None),
                CustomerActivity.report_followup_date <= today_dt,
                or_(
                    CustomerActivity.report_followup_status.is_(None),
                    CustomerActivity.report_followup_status != "Completed",
                ),
            )
        else:
            query = query.filter(CustomerActivity.report_followup_status == followup_status.strip())

    if from_date:
        query = query.filter(CustomerActivity.activity_date >= from_date)
    if to_date:
        query = query.filter(CustomerActivity.activity_date <= to_date)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        from sqlalchemy import func
        query = query.filter(
            or_(
                func.lower(CustomerActivity.customer_name).like(term),
                func.lower(CustomerActivity.phone_number).like(term),
                func.lower(CustomerActivity.report_description).like(term),
                func.lower(Employee.full_name).like(term),
            )
        )

    records = query.order_by(
        CustomerActivity.report_followup_date.asc().nullslast(),
        CustomerActivity.created_at.desc(),
    ).all()
    mgr_map = {u.id: u.full_name for u in db.query(User).all()}
    return [_build_activity_response(r, mgr_map, current_user_id=current_user.id) for r in records]


@router.post("/{record_id:int}/report-followup", response_model=CustomerActivityResponse, summary="Update report follow-up status and note by manager")
def update_report_followup_by_manager(
    record_id: int,
    payload: ReportFollowupUpdate,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.has_report == True,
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
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer report record not found.")

    now_utc = datetime.now(timezone.utc)
    record.report_followup_status = (payload.status or "Followed Up").strip()
    if payload.note is not None:
        record.report_followup_note = payload.note.strip() or None
    if payload.next_followup_date is not None:
        record.report_followup_date = payload.next_followup_date
    record.report_followup_by = current_user.full_name
    record.report_followup_at = now_utc
    record.updated_at = now_utc

    commit_or_rollback(db, "Failed to update report follow-up.")
    db.refresh(record)
    cache.invalidate_activity_scopes(branch_id=record.branch_id, employee_id=record.employee_id)
    mgr_map = {u.id: u.full_name for u in db.query(User).all()}
    return _build_activity_response(record, mgr_map, current_user_id=current_user.id)


# -------------------------------------------------------------------------
# Branch Manager Pending Leaves Review
# -------------------------------------------------------------------------
@router.get("/leaves/assignees", summary="List valid assignees (HR, Managers) for manager leave requests")
def get_branch_leave_assignees(
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.services.hr_dashboard.leave_service import list_leave_assignees
    return [
        a for a in list_leave_assignees(db)
        if str(a.get("role") or "").upper() not in ("ADMIN", "SUPER_ADMIN")
    ]


@router.get("/leaves/pending", summary="List pending employee leave requests for manager's branch or assigned to this manager")
def get_branch_pending_leaves(
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.models.shared.branch import Branch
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
    from backend.app.services.hr_dashboard.leave_service import assign_leave_request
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
    payload: dict = Body(...),
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.core.concurrency import acquire_key_lock
    from backend.app.services.hr_dashboard.leave_service import ensure_can_review_leave

    with acquire_key_lock(f"review_leave:{leave_id}", ttl_seconds=15):
        req = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.id == leave_id).first()
        if not req:
            raise HTTPException(status_code=404, detail="Leave request not found.")
        if not req.assigned_to_role and req.branch_id != current_manager.branch_id:
            raise HTTPException(status_code=404, detail="Leave request not found for this branch.")

        ensure_can_review_leave(req, "MANAGER", current_manager.id)

        raw_decision = (payload.get("status") or payload.get("action") or "").strip().upper()
        if raw_decision in ("APPROVE", "APPROVED"):
            decision = "APPROVED"
        elif raw_decision in ("REJECT", "REJECTED"):
            decision = "REJECTED"
        else:
            raise HTTPException(status_code=400, detail="Status must be either 'APPROVED' or 'REJECTED'.")

        if (req.status or "").strip().upper() == decision:
            return {
                "id": req.id,
                "status": req.status,
                "reviewed_by_name": req.reviewed_by_name,
                "rejection_reason": req.rejection_reason,
                "message": f"Leave request #{req.id} already {decision.lower()}.",
            }

        req.status = decision
        req.reviewed_by_id = current_manager.id
        req.reviewed_by_name = f"Manager ({current_manager.full_name})"
        note_clean = (payload.get("rejection_reason") or payload.get("notes") or "").strip()
        if decision == "REJECTED":
            req.rejection_reason = note_clean or "Leave request declined by branch manager."
        else:
            req.rejection_reason = note_clean or None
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


@router.get("/scheme-management", summary="Branch scheme management records for Manager")
def get_manager_scheme_management(
    employee_id: Optional[int] = Query(None),
    scheme_name: Optional[str] = Query(None),
    group_code: Optional[str] = Query(None),
    member_type: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    date_filter: Optional[str] = Query("all"),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    current_manager: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    from backend.app.helpers.scheme_management_helper import query_scheme_management_entries

    return query_scheme_management_entries(
        db,
        branch_id=current_manager.branch_id,
        employee_id=employee_id,
        scheme_name=scheme_name,
        group_code=group_code,
        member_type=member_type,
        approval_status=approval_status,
        date_filter=date_filter,
        from_date=from_date,
        to_date=to_date,
        search=search,
    )


