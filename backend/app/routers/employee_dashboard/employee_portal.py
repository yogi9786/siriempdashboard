import os
import re
import uuid
import logging
from typing import List, Optional
from datetime import date, datetime, timezone, timedelta
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status, Body, Request
from sqlalchemy.orm import Session
import json
from sqlalchemy import or_, func, case
from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingDuty, OutdoorMarketingCustomer
from backend.app.schemas.manager_dashboard.outdoor_marketing import OutdoorDutyResponse, OutdoorDutyUpdate
from backend.app.routers.manager_dashboard.outdoor_marketing import format_duty_response, _sync_outdoor_customer_to_activity


from backend.app.core.config import settings
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.core.cache import cache
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity, EmployeeCallLog, GoogleReview, VideoReview, SchemeRecord, AttireRecord, SchemePaymentReminder, EmployeeFormMedia
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.hr_dashboard.hr import EmployeePaySlip, EmployeeLeaveRequest
from backend.app.schemas.shared.activity import (
    CustomerActivityCreate,
    CustomerActivityResponse,
    GoogleReviewCreate,
    GoogleReviewResponse,
    VideoReviewCreate,
    VideoReviewResponse,
    EmployeePointsSummary,
    AttireRecordResponse,
    FormMediaResponse,
)
from backend.app.schemas.shared.employee import (
    EmployeeCallLogCreate,
    EmployeeCallLogResponse,
)
from backend.app.schemas.employee_dashboard.employee_portal import (
    EmployeeDashboardSummary,
    EmployeeNotificationItem,
    EmployeeNotificationResponse,
)
from backend.app.dependencies.auth import get_current_employee
from backend.app.routers.manager_dashboard.customers import _sync_activity_subrecords, SendWhatsAppRequest
from backend.app.services.shared.aisensy_service import AiSensyService
from backend.app.helpers.employee_dashboard.employee_portal_helpers import (
    _build_emp_activity_response,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/employee", tags=["Employee Portal"])


@router.get("/reference-staff", summary="List branch employees and managers for Reference dropdown (excludes HR and Admin)")
def list_employee_reference_staff(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    from backend.app.services.shared.points_service import list_reference_staff
    return list_reference_staff(db, branch_id=current_emp.branch_id)


@router.get("/customers/lookup", summary="Search existing customers by name or phone for Existing Customer auto-fill")
def lookup_employee_existing_customers(
    q: Optional[str] = Query(None, description="Search by customer name or phone"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = db.query(CustomerActivity).filter(CustomerActivity.branch_id == current_emp.branch_id)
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


@router.post("/customers/{record_id}/mark-sold", summary="Move an Advance Paid customer log to Sold")
def mark_employee_customer_sold(
    record_id: int,
    payload: Optional[dict] = Body(default=None),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.employee_id == current_emp.id,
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

    record.approval_status = "PENDING"
    record.reviewed_by_id = None
    record.reviewed_at = None
    record.rejection_reason = None

    try:
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
        cache.invalidate_activity_scopes(branch_id=current_emp.branch_id, employee_id=current_emp.id)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to mark as Sold: {str(exc)}")

    return _build_emp_activity_response(record, current_emp)


@router.get("/schemes", summary="List separate scheme entries for logged-in employee")
def list_employee_schemes(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    from backend.app.helpers.scheme_management_helper import extract_scheme_payload_from_activity
    from backend.app.services.shared.points_service import get_scheme_points

    activities = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.employee_id == current_emp.id,
            CustomerActivity.visit_source == "Scheme Entry",
        )
        .order_by(CustomerActivity.activity_date.desc(), CustomerActivity.id.desc())
        .limit(200)
        .all()
    )
    out = []
    for a in activities:
        meta = extract_scheme_payload_from_activity(a)
        scheme_name = str(meta.get("scheme_name") or "SAMRUDDHI GOLDEN DREAM").strip()
        try:
            scheme_amount = float(meta.get("scheme_amount") or a.product_value or 0)
        except Exception:
            scheme_amount = float(a.product_value or 0)
        try:
            total_amount = float(meta.get("total_amount") or scheme_amount or 0)
        except Exception:
            total_amount = scheme_amount

        out.append({
            "id": a.id,
            "customer_name": a.customer_name,
            "phone_number": a.phone_number,
            "whatsapp_number": a.whatsapp_number,
            "scheme_name": scheme_name,
            "scheme_amount": scheme_amount,
            "total_amount": total_amount,
            "scheme_reminder_date": meta.get("scheme_reminder_date") or None,
            "member_type": meta.get("member_type") or "New",
            "group_code": meta.get("group_code") or "",
            "reg_no": meta.get("reg_no") or "",
            "no_of_instalments": meta.get("no_of_instalments") or "1",
            "gold_rate": meta.get("gold_rate") or "",
            "gold_weight": meta.get("gold_weight") or "",
            "pur_date": meta.get("pur_date") or "",
            "pur_no": meta.get("pur_no") or "",
            "payment_mode": meta.get("payment_mode") or "Cash",
            "father_spouse_name": meta.get("father_spouse_name") or "",
            "door_no": meta.get("door_no") or "",
            "street_details": meta.get("street_details") or "",
            "area": meta.get("area") or "",
            "city": meta.get("city") or "",
            "state": meta.get("state") or "",
            "country": meta.get("country") or "",
            "pincode": meta.get("pincode") or "",
            "phone_1": meta.get("phone_1") or "",
            "phone_2": meta.get("phone_2") or "",
            "mobile_1": meta.get("mobile_1") or a.phone_number or "",
            "mobile_2": meta.get("mobile_2") or "",
            "email_id": meta.get("email_id") or "",
            "pan_no": meta.get("pan_no") or "",
            "need_sms_1": bool(meta.get("need_sms_1", True)),
            "need_sms_2": bool(meta.get("need_sms_2", False)),
            "need_email": bool(meta.get("need_email", False)),
            "neft": bool(meta.get("neft", False)),
            "introducer_id": meta.get("introducer_id") or "",
            "introducer_name": meta.get("introducer_name") or "",
            "home_collect": meta.get("home_collect") or "No",
            "kyc": meta.get("kyc") or "",
            "scheme_points": get_scheme_points(scheme_name, 1) if (a.approval_status or "").upper() == "APPROVED" else 0,
            "activity_date": a.activity_date.isoformat() if a.activity_date else None,
            "status": a.status or "Sold",
            "approval_status": a.approval_status or "PENDING",
            "whatsapp_sent": bool(getattr(a, "whatsapp_sent", False)),
            "whatsapp_status": getattr(a, "whatsapp_status", None) or "Queued (Sold)",
            "notes": meta.get("notes") or a.notes,
        })
    return out


@router.post("/schemes", status_code=status.HTTP_201_CREATED, summary="Create a separate Scheme entry (uses Sold WhatsApp message)")
def create_employee_scheme_entry(
    payload: dict = Body(...),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    customer_name = (payload.get("customer_name") or "").strip()
    phone_number = (payload.get("phone_number") or payload.get("mobile_1") or "").strip()
    whatsapp_number = (payload.get("whatsapp_number") or phone_number).strip()
    scheme_name = (payload.get("scheme_name") or "SAMRUDDHI GOLDEN DREAM").strip()
    notes = (payload.get("notes") or "").strip()
    rem_date_raw = (payload.get("scheme_reminder_date") or "").strip()
    try:
        scheme_amount = float(payload.get("scheme_amount") or 0)
    except Exception:
        scheme_amount = 0.0
    try:
        total_amount = float(payload.get("total_amount") or scheme_amount or 0)
    except Exception:
        total_amount = scheme_amount

    if not customer_name:
        raise HTTPException(status_code=400, detail="Customer name is required.")
    if not phone_number:
        raise HTTPException(status_code=400, detail="Mobile / Phone number is required.")

    group_code = str(payload.get("group_code") or "").strip().upper()
    reg_no = str(payload.get("reg_no") or "").strip()
    member_type = str(payload.get("member_type") or "New").strip()

    breakdown_items = [
        {
            "name": customer_name,
            "phone": phone_number,
            "whatsapp_number": whatsapp_number,
            "status": "Sold",
            "has_scheme": True,
            "scheme_name": scheme_name,
            "scheme_amount": str(scheme_amount) if scheme_amount else "",
            "total_amount": str(total_amount) if total_amount else "",
            "scheme_reminder_date": rem_date_raw,
            "member_type": member_type,
            "group_code": group_code,
            "reg_no": reg_no,
            "no_of_instalments": str(payload.get("no_of_instalments") or "1").strip(),
            "gold_rate": str(payload.get("gold_rate") or "").strip(),
            "gold_weight": str(payload.get("gold_weight") or "").strip(),
            "pur_date": str(payload.get("pur_date") or "").strip(),
            "pur_no": str(payload.get("pur_no") or "").strip(),
            "payment_mode": str(payload.get("payment_mode") or "Cash").strip(),
            "father_spouse_name": str(payload.get("father_spouse_name") or "").strip(),
            "door_no": str(payload.get("door_no") or "").strip(),
            "street_details": str(payload.get("street_details") or "").strip(),
            "area": str(payload.get("area") or "").strip(),
            "city": str(payload.get("city") or "").strip(),
            "state": str(payload.get("state") or "").strip(),
            "country": str(payload.get("country") or "INDIA").strip(),
            "pincode": str(payload.get("pincode") or "").strip(),
            "phone_1": str(payload.get("phone_1") or "").strip(),
            "phone_2": str(payload.get("phone_2") or "").strip(),
            "mobile_1": phone_number,
            "mobile_2": str(payload.get("mobile_2") or "").strip(),
            "email_id": str(payload.get("email_id") or "").strip(),
            "pan_no": str(payload.get("pan_no") or "").strip().upper(),
            "need_sms_1": bool(payload.get("need_sms_1", True)),
            "need_sms_2": bool(payload.get("need_sms_2", False)),
            "need_email": bool(payload.get("need_email", False)),
            "neft": bool(payload.get("neft", False)),
            "introducer_id": str(payload.get("introducer_id") or "").strip(),
            "introducer_name": str(payload.get("introducer_name") or "").strip(),
            "home_collect": str(payload.get("home_collect") or "No").strip(),
            "kyc": str(payload.get("kyc") or "").strip(),
            "notes": notes,
        }
    ]
    note_summary = notes or f"Scheme Entry: {scheme_name}" + (f" | Group: {group_code}" if group_code else "") + (f" | Reg: {reg_no}" if reg_no else "")
    record = CustomerActivity(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        customers_count=1,
        customer_name=customer_name,
        phone_number=phone_number,
        whatsapp_number=whatsapp_number,
        visit_source="Scheme Entry",
        product_value=total_amount or scheme_amount,
        activity_date=date.today(),
        status="Sold",
        notes=note_summary,
        breakdown=json.dumps(breakdown_items),
        approval_status="PENDING",
        created_by_role="EMPLOYEE",
        created_by_id=current_emp.id,
    )
    try:
        db.add(record)
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
        cache.invalidate_activity_scopes(branch_id=current_emp.branch_id, employee_id=current_emp.id)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to save scheme entry: {str(exc)}")

    return _build_emp_activity_response(record, current_emp)


@router.post("/reset-password", summary="Self-service password reset for the logged-in employee only")
def reset_own_employee_password(
    request: Request,
    payload: dict = Body(...),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    from backend.app.services.shared.auth_service import AuthService

    current_password = str(payload.get("current_password") or "")
    new_password = str(payload.get("new_password") or "")
    ip_addr = request.client.host if request.client else None
    return AuthService(db).change_employee_password(
        employee_id=current_emp.id,
        current_password=current_password,
        new_password=new_password,
        ip_address=ip_addr,
    )

ALLOWED_IMAGE_MIMES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


@router.put("/profile", summary="Update logged-in employee's own name, phone, and email")
def update_own_employee_profile(
    payload: dict = Body(...),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    full_name = payload.get("full_name")
    phone = payload.get("phone")
    email = payload.get("email")

    if full_name is not None:
        cleaned_name = str(full_name).strip()
        if not cleaned_name:
            raise HTTPException(status_code=400, detail="Full name cannot be empty.")
        current_emp.full_name = cleaned_name[:150]

    if phone is not None:
        current_emp.phone = str(phone).strip()[:20]

    if email is not None:
        cleaned_email = str(email).strip().lower()[:100]
        if (current_emp.email or "").strip().lower() != cleaned_email:
            current_emp.email_verified = False
        current_emp.email = cleaned_email or None

    try:
        db.commit()
        db.refresh(current_emp)
        cache.invalidate_activity_scopes(branch_id=current_emp.branch_id, employee_id=current_emp.id)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update profile: {str(exc)}")

    return {
        "id": current_emp.id,
        "employee_code": current_emp.employee_code,
        "full_name": current_emp.full_name,
        "phone": current_emp.phone or "",
        "email": current_emp.email or "",
        "message": "Profile updated successfully.",
    }


@router.get("/dashboard", response_model=EmployeeDashboardSummary, summary="Get summary statistics for the logged in employee")
def get_employee_dashboard(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    branch = db.query(Branch).filter(Branch.id == current_emp.branch_id).first()
    b_name = branch.name if branch else "Showroom"
    b_code = branch.code if branch else "SHOWROOM"

    # Fast Single-Pass Aggregation for Customer Activities
    act_counts = db.query(
        func.count(CustomerActivity.id).label("total"),
        func.count(case((CustomerActivity.approval_status == "PENDING", 1))).label("pending"),
        func.count(case((CustomerActivity.approval_status == "APPROVED", 1))).label("approved"),
        func.count(case((CustomerActivity.approval_status == "REJECTED", 1))).label("rejected"),
    ).filter(CustomerActivity.employee_id == current_emp.id).first()

    total_act = (act_counts.total or 0) if act_counts else 0
    pending_act = (act_counts.pending or 0) if act_counts else 0
    approved_act = (act_counts.approved or 0) if act_counts else 0
    rejected_act = (act_counts.rejected or 0) if act_counts else 0

    # Fast Single-Pass Aggregation for Call Logs
    call_counts = db.query(
        func.count(EmployeeCallLog.id).label("total"),
        func.count(case((EmployeeCallLog.call_status == "Done", 1))).label("done"),
        func.count(case((EmployeeCallLog.call_status == "Pending", 1))).label("pending"),
    ).filter(EmployeeCallLog.employee_id == current_emp.id).first()

    total_calls = (call_counts.total or 0) if call_counts else 0
    done_calls = (call_counts.done or 0) if call_counts else 0
    pending_calls = (call_counts.pending or 0) if call_counts else 0

    # Fast Single-Pass Aggregation for Outdoor Marketing Duties
    outdoor_counts = db.query(
        func.count(OutdoorMarketingDuty.id).label("total_duties"),
        func.coalesce(func.sum(OutdoorMarketingDuty.customers_attended_count), 0).label("total_customers"),
        func.count(case((OutdoorMarketingDuty.status.in_(["Pending Review", "PENDING", "In Progress", "Assigned"]), 1))).label("pending_duties"),
    ).filter(OutdoorMarketingDuty.employee_id == current_emp.id).first()

    total_outdoor_duties = (outdoor_counts.total_duties or 0) if outdoor_counts else 0
    total_outdoor_cust = int(outdoor_counts.total_customers or 0) if outdoor_counts else 0
    pending_outdoor_duties = (outdoor_counts.pending_duties or 0) if outdoor_counts else 0

    # Review Points & Approvals
    approved_g_reviews = db.query(GoogleReview).filter(
        GoogleReview.employee_id == current_emp.id,
        func.upper(GoogleReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    google_points = sum(max(1, r.customers_count or 1) for r in approved_g_reviews)

    approved_v_reviews = db.query(VideoReview).filter(
        VideoReview.employee_id == current_emp.id,
        func.upper(VideoReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    video_points = sum(max(1, v.videos_count or 1) * 5 for v in approved_v_reviews)

    approved_feedbacks_list = db.query(CustomerFeedback).filter(
        CustomerFeedback.employee_id == current_emp.id,
        func.upper(CustomerFeedback.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    feedback_points = len(approved_feedbacks_list)

    # Robust aggregation: also account for approved CustomerActivity records with review breakdown
    approved_acts = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.employee_id == current_emp.id,
            CustomerActivity.approval_status == "APPROVED",
            CustomerActivity.breakdown.isnot(None),
        )
        .all()
    )

    g_act_notes = {r.notes for r in approved_g_reviews if r.notes}
    v_act_notes = {v.notes for v in approved_v_reviews if v.notes}
    f_act_notes = {f.notes for f in approved_feedbacks_list if f.notes}

    extra_g_pts = 0
    extra_v_pts = 0
    extra_f_pts = 0

    for act in approved_acts:
        tag = f"Activity #{act.id}"
        has_g = any(tag in n for n in g_act_notes)
        has_v = any(tag in n for n in v_act_notes)
        has_f = any(tag in n for n in f_act_notes)
        try:
            items = json.loads(act.breakdown)
            if isinstance(items, list):
                for item in items:
                    if not has_g and (item.get("has_google_review") or item.get("google_review_text")):
                        extra_g_pts += 1
                    if not has_v and (item.get("has_video_review") or item.get("video_title") or item.get("video_screenshot")):
                        v_cnt = max(1, int(item.get("videos_count") or 1))
                        extra_v_pts += v_cnt * 5
                    if not has_f and (item.get("has_customer_feedback") or item.get("feedback_text")):
                        extra_f_pts += 1
        except Exception:
            pass

    from backend.app.services.shared.points_service import calculate_employee_points
    pts = calculate_employee_points(db, current_emp.id)
    google_points = pts["google_review_points"]
    video_points = pts["video_review_points"]
    feedback_points = pts["feedback_points"]
    total_points = pts["total_points"]

    # Pending review counts
    review_counts = db.query(
        func.count(case((func.upper(GoogleReview.status) == "PENDING", 1))).label("pending_g"),
    ).filter(GoogleReview.employee_id == current_emp.id).first()
    pending_g_count = (review_counts.pending_g or 0) if review_counts else 0

    video_counts = db.query(
        func.count(case((func.upper(VideoReview.status) == "PENDING", 1))).label("pending_v"),
    ).filter(VideoReview.employee_id == current_emp.id).first()
    pending_v_count = (video_counts.pending_v or 0) if video_counts else 0

    pending_f_count = db.query(CustomerFeedback).filter(
        CustomerFeedback.employee_id == current_emp.id,
        func.upper(CustomerFeedback.status) == "PENDING",
    ).count()

    return EmployeeDashboardSummary(
        employee_id=current_emp.id,
        employee_code=current_emp.employee_code,
        employee_name=current_emp.full_name,
        designation=current_emp.designation or "Sales Executive",
        department=current_emp.department or "Sales & Showroom Operations",
        branch_id=current_emp.branch_id,
        branch_name=b_name,
        branch_code=b_code,
        total_customer_activities=total_act,
        pending_customer_activities=pending_act,
        approved_customer_activities=approved_act,
        rejected_customer_activities=rejected_act,
        total_calls=total_calls,
        completed_calls=done_calls,
        pending_calls=pending_calls,
        total_points=total_points,
        google_review_points=google_points,
        video_review_points=video_points,
        feedback_points=feedback_points,
        scheme_points=pts["scheme_points"],
        conversion_points=pts["conversion_points"],
        approved_google_reviews=len(approved_g_reviews),
        approved_video_reviews=len(approved_v_reviews),
        approved_feedbacks=len(approved_feedbacks_list),
        pending_reviews_count=pending_g_count + pending_v_count + pending_f_count,
        pending_google_reviews=pending_g_count,
        pending_video_reviews=pending_v_count,
        pending_feedbacks=pending_f_count,
        total_outdoor_duties=total_outdoor_duties,
        total_outdoor_customers=total_outdoor_cust,
        pending_outdoor_duties=pending_outdoor_duties,
    )


# ---------------------------------------------------------------------------
# Employee Customer Activity Routes
# ---------------------------------------------------------------------------
@router.get("/customers", response_model=List[CustomerActivityResponse], summary="List customer activities submitted by this employee")
def list_employee_customer_activities(
    approval_status: Optional[str] = Query(None, description="Filter: PENDING, APPROVED, REJECTED, all"),
    status: Optional[str] = Query(None, description="Outcome status: Sold, Exchange, Walkin, etc."),
    search: Optional[str] = Query(None, description="Search by customer name or phone"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = db.query(CustomerActivity).filter(CustomerActivity.employee_id == current_emp.id)

    if approval_status and approval_status.upper() != "ALL":
        query = query.filter(CustomerActivity.approval_status == approval_status.upper())

    if status and status.upper() != "ALL":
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
        elif st_clean in ["window shopping", "walkin", "walk-in"]:
            query = query.filter(or_(CustomerActivity.status.ilike("%walk%"), CustomerActivity.status.ilike("%window%")))
        elif st_clean in ["outdoor marketing", "outdoor"]:
            query = query.filter(or_(CustomerActivity.status.ilike("%outdoor%"), CustomerActivity.notes.ilike("%[outdoor%")))
        else:
            query = query.filter(CustomerActivity.status.ilike(f"%{st_clean}%"))

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                CustomerActivity.customer_name.ilike(term),
                CustomerActivity.phone_number.ilike(term),
                CustomerActivity.notes.ilike(term),
            )
        )

    records = query.order_by(CustomerActivity.activity_date.desc(), CustomerActivity.id.desc()).all()
    mgr_ids = {r.reviewed_by_id for r in records if r.reviewed_by_id} | {
        r.created_by_id for r in records if r.created_by_id and getattr(r, "created_by_role", "") == "MANAGER"
    }
    mgr_map = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(mgr_ids)).all()} if mgr_ids else {}
    return [_build_emp_activity_response(r, current_emp, mgr_map) for r in records]


@router.post("/customers", response_model=CustomerActivityResponse, status_code=status.HTTP_201_CREATED, summary="Submit a customer interaction log by employee (Pending Manager Approval)")
def create_employee_customer_activity(
    activity_data: CustomerActivityCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    import math
    raw_val = float(activity_data.product_value or 0.0)
    safe_val = raw_val if math.isfinite(raw_val) else 0.0

    record = CustomerActivity(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        customers_count=activity_data.customers_count if activity_data.customers_count is not None else 1,
        breakdown=activity_data.breakdown,
        customer_name=(activity_data.customer_name or "Customer Interaction").strip()[:150],
        phone_number=(activity_data.phone_number or "").strip()[:50],
        whatsapp_number=(activity_data.whatsapp_number or "").strip()[:50],
        visit_source=((activity_data.visit_source or "").strip()[:100]) or None,
        visit_source_note=(activity_data.visit_source_note or "").strip() or None,
        dob=activity_data.dob,
        anniversary=activity_data.anniversary,
        product_value=safe_val,
        activity_date=activity_data.activity_date or date.today(),
        status=(activity_data.status or "Walkin").strip()[:100],
        approval_status="PENDING",  # Employee additions start in PENDING approval status
        created_by_role="EMPLOYEE",
        created_by_id=current_emp.id,
        notes=activity_data.notes,
        supported_by_type=((activity_data.supported_by_type or "").strip()[:50]) or None,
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
        report_followup_status=((activity_data.report_followup_status or "Pending").strip()[:30]) if getattr(activity_data, "has_report", False) else "Pending",
    )
    try:
        db.add(record)
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
        cache.invalidate_activity_scopes(branch_id=current_emp.branch_id, employee_id=current_emp.id)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to submit customer activity: {str(e)}",
        )

    return _build_emp_activity_response(record, current_emp)


@router.put("/customers/{activity_id}", response_model=CustomerActivityResponse, summary="Update own customer interaction log by employee")
def update_employee_customer_activity(
    activity_id: int,
    activity_data: CustomerActivityCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = db.query(CustomerActivity).filter(
        CustomerActivity.id == activity_id,
        CustomerActivity.employee_id == current_emp.id,
    ).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity not found.")
    if (getattr(record, "approval_status", "") or "").upper() == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot edit an approved customer log. Please contact your Showroom Manager.",
        )

    record.customer_name = (activity_data.customer_name or "Walk-in Customer").strip()
    record.phone_number = (activity_data.phone_number or "").strip()
    if activity_data.whatsapp_number is not None:
        record.whatsapp_number = activity_data.whatsapp_number.strip()
    if activity_data.visit_source is not None:
        record.visit_source = activity_data.visit_source.strip() or None
    if activity_data.visit_source_note is not None:
        record.visit_source_note = activity_data.visit_source_note.strip() or None
    if activity_data.customers_count is not None:
        record.customers_count = activity_data.customers_count
    if activity_data.activity_date is not None:
        record.activity_date = activity_data.activity_date
    record.status = activity_data.status or record.status or "Walkin"
    record.product_value = activity_data.product_value or 0.0
    record.dob = activity_data.dob
    record.anniversary = activity_data.anniversary
    record.notes = activity_data.notes
    if activity_data.breakdown is not None:
        record.breakdown = activity_data.breakdown
    record.has_report = bool(getattr(activity_data, "has_report", False))
    if record.has_report:
        record.report_description = (activity_data.report_description or "").strip() or None
        clean_imgs = [str(u).strip() for u in (activity_data.report_images or []) if str(u).strip()]
        record.report_images = json.dumps(clean_imgs) if clean_imgs else None
        record.report_followup_date = activity_data.report_followup_date
        if activity_data.report_followup_status:
            record.report_followup_status = activity_data.report_followup_status.strip()
    else:
        record.report_description = None
        record.report_images = None
        record.report_followup_date = None

    # Any customer log update resets status to PENDING so manager reviews and approves
    record.approval_status = "PENDING"
    record.reviewed_by_id = None
    record.reviewed_at = None
    record.rejection_reason = None

    try:
        db.flush()
        _sync_activity_subrecords(record, db)
        db.commit()
        db.refresh(record)
        cache.invalidate_activity_scopes(branch_id=current_emp.branch_id, employee_id=current_emp.id)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update customer activity: {str(e)}",
        )

    return _build_emp_activity_response(record, current_emp)


@router.post("/customers/upload-report-image", status_code=status.HTTP_201_CREATED, summary="Upload report image for customer log (Employee)")
async def upload_employee_report_image(
    file: UploadFile = File(...),
    current_emp: Employee = Depends(get_current_employee),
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


@router.post("/customers/{record_id}/send-whatsapp", summary="Send WhatsApp notification for customer activity")
def send_employee_customer_activity_whatsapp(
    record_id: int,
    req: SendWhatsAppRequest = SendWhatsAppRequest(),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.id == record_id,
            CustomerActivity.employee_id == current_emp.id,
        )
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer activity record not found.",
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
    return {
        "success": success_count > 0,
        "record_id": record.id,
        "total_attempted": len(results),
        "total_sent": success_count,
        "results": results,
    }


@router.delete("/customers/{activity_id}", status_code=status.HTTP_200_OK, summary="Delete own pending customer activity")
def delete_employee_customer_activity(
    activity_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = db.query(CustomerActivity).filter(
        CustomerActivity.id == activity_id,
        CustomerActivity.employee_id == current_emp.id,
    ).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer activity not found.")
    if (getattr(record, "approval_status", "") or "").upper() == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot edit an approved customer log. Please contact your Showroom Manager.",
        )

    if (getattr(record, "approval_status", "") or "").upper() == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an approved customer activity. Please contact your Showroom Manager.",
        )

    # Clean up linked subrecords created from this activity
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
    except Exception as cleanup_err:
        logger.warning(f"Cleaning subrecords for activity #{record.id}: {cleanup_err}")

    from backend.app.services.shared.stock_service import StockService
    StockService.clear_activity_sold_products(db, record.id)

    db.delete(record)
    commit_or_rollback(db, "Failed to delete customer activity.")
    return {"message": "Customer activity deleted successfully."}


# ---------------------------------------------------------------------------
# Employee Call Log Routes
# ---------------------------------------------------------------------------
@router.get("/calls", response_model=List[EmployeeCallLogResponse], summary="List customer calls logged by this employee")
def list_employee_calls(
    call_status: Optional[str] = Query(None, description="Done, Pending, or all"),
    search: Optional[str] = Query(None, description="Search by customer name or phone"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = db.query(EmployeeCallLog).filter(
        EmployeeCallLog.employee_id == current_emp.id,
        EmployeeCallLog.branch_id == current_emp.branch_id,
    )

    if call_status and call_status.lower() != "all":
        st = "Done" if call_status.strip().lower() in ["done", "completed"] else "Pending"
        query = query.filter(EmployeeCallLog.call_status == st)

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                EmployeeCallLog.customer_name.ilike(term),
                EmployeeCallLog.phone_number.ilike(term),
                EmployeeCallLog.purpose.ilike(term),
            )
        )

    logs = query.order_by(EmployeeCallLog.call_date.desc(), EmployeeCallLog.id.desc()).all()
    return [
        EmployeeCallLogResponse(
            id=log.id,
            branch_id=log.branch_id,
            employee_id=log.employee_id,
            employee_name=current_emp.full_name,
            customer_name=log.customer_name,
            phone_number=log.phone_number,
            customers_count=log.customers_count or 1,
            call_status=log.call_status,
            call_date=log.call_date,
            call_time=log.call_time,
            purpose=log.purpose,
            notes=log.notes,
            created_at=log.created_at,
            updated_at=log.updated_at,
        )
        for log in logs
    ]


@router.post("/calls", response_model=EmployeeCallLogResponse, status_code=status.HTTP_201_CREATED, summary="Log a customer call activity by employee")
def create_employee_call(
    call_in: EmployeeCallLogCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    st = "Done" if (call_in.call_status or "").strip().lower() in ["done", "completed"] else "Pending"
    call_dt = call_in.call_date or date.today()
    if isinstance(call_dt, str):
        try:
            call_dt = date.fromisoformat(call_dt.split("T")[0])
        except Exception:
            call_dt = date.today()

    log = EmployeeCallLog(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        customer_name=call_in.customer_name.strip(),
        phone_number=call_in.phone_number.strip(),
        customers_count=call_in.customers_count or 1,
        call_status=st,
        call_date=call_dt,
        call_time=call_in.call_time,
        purpose=call_in.purpose or "Follow-up Call",
        notes=call_in.notes,
    )
    db.add(log)
    commit_or_rollback(db, "Failed to create call log.")
    db.refresh(log)

    return EmployeeCallLogResponse(
        id=log.id,
        branch_id=log.branch_id,
        employee_id=log.employee_id,
        employee_name=current_emp.full_name,
        customer_name=log.customer_name,
        phone_number=log.phone_number,
        customers_count=log.customers_count,
        call_status=log.call_status,
        call_date=log.call_date,
        call_time=log.call_time,
        purpose=log.purpose,
        notes=log.notes,
        created_at=log.created_at,
        updated_at=log.updated_at,
    )


@router.patch("/calls/{call_id}/toggle", response_model=EmployeeCallLogResponse, summary="Toggle employee call status Done/Pending")
def toggle_employee_call(
    call_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    log = db.query(EmployeeCallLog).filter(
        EmployeeCallLog.id == call_id,
        EmployeeCallLog.employee_id == current_emp.id,
    ).first()
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call log not found.")

    log.call_status = "Pending" if log.call_status == "Done" else "Done"
    commit_or_rollback(db, "Failed to update call log status.")
    db.refresh(log)

    return EmployeeCallLogResponse(
        id=log.id,
        branch_id=log.branch_id,
        employee_id=log.employee_id,
        employee_name=current_emp.full_name,
        customer_name=log.customer_name,
        phone_number=log.phone_number,
        customers_count=log.customers_count,
        call_status=log.call_status,
        call_date=log.call_date,
        call_time=log.call_time,
        purpose=log.purpose,
        notes=log.notes,
        created_at=log.created_at,
        updated_at=log.updated_at,
    )


@router.delete("/calls/{call_id}", status_code=status.HTTP_200_OK, summary="Delete own call log")
def delete_employee_call(
    call_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    log = db.query(EmployeeCallLog).filter(
        EmployeeCallLog.id == call_id,
        EmployeeCallLog.employee_id == current_emp.id,
    ).first()
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call log not found.")

    db.delete(log)
    commit_or_rollback(db, "Failed to delete call log.")
    return {"message": "Call log deleted successfully."}


# ---------------------------------------------------------------------------
# Employee Review Points & Submissions (Google Review & Video Review)
# ---------------------------------------------------------------------------
@router.post("/reviews/upload-proof", status_code=status.HTTP_201_CREATED, summary="Upload proof screenshot for review or video")
async def upload_employee_review_proof(
    file: UploadFile = File(...),
    current_emp: Employee = Depends(get_current_employee),
):
    """Allows employees to upload proof image/screenshot for Google reviews and video reviews."""
    content_type = file.content_type.lower() if file.content_type else ""
    if content_type not in ALLOWED_IMAGE_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image format. Please upload a JPEG, PNG, or WebP photo proof.",
        )

    os.makedirs(settings.MEDIA_DIR, exist_ok=True)
    contents = await file.read()
    file_size = len(contents)
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if file_size > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image size exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.",
        )
    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded photo proof is empty.",
        )

    ext = ALLOWED_IMAGE_MIMES.get(content_type, ".jpg")
    filename = f"emp_proof_{current_emp.id}_{uuid.uuid4().hex[:12]}{ext}"
    file_path = os.path.join(settings.MEDIA_DIR, filename)
    with open(file_path, "wb") as f:
        f.write(contents)

    screenshot_url = f"/media/{filename}"
    return {
        "screenshot_url": screenshot_url,
        "photo_url": screenshot_url,
        "filename": filename,
        "file_size": file_size,
    }


@router.get("/reviews/points", response_model=EmployeePointsSummary, summary="Get review points breakdown for logged in employee")
def get_employee_review_points(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    # Approved Google reviews
    approved_g = db.query(GoogleReview).filter(
        GoogleReview.employee_id == current_emp.id,
        func.upper(GoogleReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    google_points = sum(max(1, r.customers_count or 1) for r in approved_g)

    # Approved Video reviews
    approved_v = db.query(VideoReview).filter(
        VideoReview.employee_id == current_emp.id,
        func.upper(VideoReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    video_points = sum(max(1, v.videos_count or 1) * 5 for v in approved_v)

    approved_f = db.query(CustomerFeedback).filter(
        CustomerFeedback.employee_id == current_emp.id,
        func.upper(CustomerFeedback.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]),
    ).all()
    feedback_points = len(approved_f)

    pending_g = db.query(GoogleReview).filter(
        GoogleReview.employee_id == current_emp.id,
        func.upper(GoogleReview.status) == "PENDING",
    ).count()

    pending_v = db.query(VideoReview).filter(
        VideoReview.employee_id == current_emp.id,
        func.upper(VideoReview.status) == "PENDING",
    ).count()

    pending_f = db.query(CustomerFeedback).filter(
        CustomerFeedback.employee_id == current_emp.id,
        func.upper(CustomerFeedback.status) == "PENDING",
    ).count()

    from backend.app.services.shared.points_service import calculate_employee_points
    pts = calculate_employee_points(db, current_emp.id)

    return EmployeePointsSummary(
        employee_id=current_emp.id,
        employee_name=current_emp.full_name,
        google_review_points=pts["google_review_points"],
        video_review_points=pts["video_review_points"],
        feedback_points=pts["feedback_points"],
        scheme_points=pts["scheme_points"],
        conversion_points=pts["conversion_points"],
        total_points=pts["total_points"],
        approved_google_reviews=len(approved_g),
        approved_video_reviews=len(approved_v),
        approved_feedbacks=len(approved_f),
        pending_google_reviews=pending_g,
        pending_video_reviews=pending_v,
        pending_feedbacks=pending_f,
    )


@router.get("/reviews/google", response_model=List[GoogleReviewResponse], summary="List Google reviews submitted by this employee")
def list_employee_google_reviews(
    status: Optional[str] = Query(None, description="APPROVED, PENDING, REJECTED, or all"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = db.query(GoogleReview).filter(GoogleReview.employee_id == current_emp.id)

    if status and status.lower() != "all":
        st_clean = status.strip()
        if st_clean.upper() in ["APPROVED", "VERIFIED", "PUBLISHED"]:
            query = query.filter(func.upper(GoogleReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]))
        elif st_clean.upper() == "PENDING":
            query = query.filter(func.upper(GoogleReview.status) == "PENDING")
        elif st_clean.upper() == "REJECTED":
            query = query.filter(func.upper(GoogleReview.status) == "REJECTED")
        else:
            query = query.filter(GoogleReview.status == st_clean)

    records = query.order_by(GoogleReview.review_date.desc(), GoogleReview.id.desc()).all()
    mgr_ids = {r.reviewed_by_id for r in records if r.reviewed_by_id}
    mgr_map = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(mgr_ids)).all()} if mgr_ids else {}
    return [
        GoogleReviewResponse(
            id=r.id,
            branch_id=r.branch_id,
            employee_id=r.employee_id,
            employee_name=current_emp.full_name,
            customers_count=getattr(r, "customers_count", 1) or 1,
            customer_name=r.customer_name or "Google Customer",
            review_date=r.review_date,
            rating=r.rating,
            review_text=r.review_text,
            notes=r.notes,
            screenshot_url=r.screenshot_url,
            status=r.status,
            rejection_reason=r.rejection_reason,
            reviewed_by_id=r.reviewed_by_id,
            reviewed_at=r.reviewed_at,
            reviewed_by_name=mgr_map.get(r.reviewed_by_id) or ("Showroom Manager" if r.status in ["APPROVED", "REJECTED"] else None),
            submitted_by_role=r.submitted_by_role,
            points=r.points,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in records
    ]


@router.post("/reviews/google", response_model=GoogleReviewResponse, status_code=status.HTTP_201_CREATED, summary="Submit a Google review for manager verification")
def create_employee_google_review(
    review_in: GoogleReviewCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    if not review_in.screenshot_url or not review_in.screenshot_url.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google Review photo proof is required for verification.",
        )

    record = GoogleReview(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        customers_count=max(1, review_in.customers_count or 1),  # 1 customer = 1 point
        customer_name=(review_in.customer_name or "Google Customer").strip(),
        review_date=review_in.review_date or date.today(),
        rating=review_in.rating,
        review_text=review_in.review_text.strip(),
        notes=review_in.notes,
        screenshot_url=review_in.screenshot_url.strip(),
        status="PENDING",  # Starts in PENDING for manager verification
        submitted_by_role="EMPLOYEE",
    )
    db.add(record)
    commit_or_rollback(db, "Failed to create Google review submission.")
    db.refresh(record)

    return GoogleReviewResponse(
        id=record.id,
        branch_id=record.branch_id,
        employee_id=record.employee_id,
        employee_name=current_emp.full_name,
        customers_count=record.customers_count,
        customer_name=record.customer_name,
        review_date=record.review_date,
        rating=record.rating,
        review_text=record.review_text,
        notes=record.notes,
        screenshot_url=record.screenshot_url,
        status=record.status,
        rejection_reason=record.rejection_reason,
        reviewed_by_id=record.reviewed_by_id,
        reviewed_at=record.reviewed_at,
        submitted_by_role=record.submitted_by_role,
        points=record.points,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


@router.delete("/reviews/google/{record_id}", status_code=status.HTTP_200_OK, summary="Delete own pending Google review")
def delete_employee_google_review(
    record_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = db.query(GoogleReview).filter(
        GoogleReview.id == record_id,
        GoogleReview.employee_id == current_emp.id,
    ).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Google review not found.")

    if (record.status or "").upper() in ["APPROVED", "VERIFIED", "PUBLISHED"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an approved Google review. Please contact your Showroom Manager.",
        )

    db.delete(record)
    commit_or_rollback(db, "Failed to delete Google review submission.")
    return {"message": "Google review submission deleted successfully."}


@router.get("/reviews/video", response_model=List[VideoReviewResponse], summary="List Video reviews submitted by this employee")
def list_employee_video_reviews(
    status: Optional[str] = Query(None, description="APPROVED, PENDING, REJECTED, or all"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = db.query(VideoReview).filter(VideoReview.employee_id == current_emp.id)

    if status and status.lower() != "all":
        st_clean = status.strip()
        if st_clean.upper() in ["APPROVED", "VERIFIED", "PUBLISHED"]:
            query = query.filter(func.upper(VideoReview.status).in_(["APPROVED", "VERIFIED", "PUBLISHED"]))
        elif st_clean.upper() == "PENDING":
            query = query.filter(func.upper(VideoReview.status) == "PENDING")
        elif st_clean.upper() == "REJECTED":
            query = query.filter(func.upper(VideoReview.status) == "REJECTED")
        else:
            query = query.filter(VideoReview.status == st_clean)

    records = query.order_by(VideoReview.review_date.desc(), VideoReview.id.desc()).all()
    mgr_ids = {r.reviewed_by_id for r in records if r.reviewed_by_id}
    mgr_map = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(mgr_ids)).all()} if mgr_ids else {}
    return [
        VideoReviewResponse(
            id=r.id,
            branch_id=r.branch_id,
            employee_id=r.employee_id,
            employee_name=current_emp.full_name,
            customer_name=r.customer_name or "Video Customer",
            videos_count=getattr(r, "videos_count", 1) or 1,
            video_title=r.video_title,
            video_url=r.video_url,
            review_date=r.review_date,
            notes=r.notes,
            screenshot_url=r.screenshot_url,
            status=r.status,
            rejection_reason=r.rejection_reason,
            reviewed_by_id=r.reviewed_by_id,
            reviewed_at=r.reviewed_at,
            reviewed_by_name=mgr_map.get(r.reviewed_by_id) or ("Showroom Manager" if r.status in ["APPROVED", "REJECTED"] else None),
            submitted_by_role=r.submitted_by_role,
            points=r.points,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in records
    ]


@router.post("/reviews/video", response_model=VideoReviewResponse, status_code=status.HTTP_201_CREATED, summary="Submit a Video review for manager verification")
def create_employee_video_review(
    review_in: VideoReviewCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    if not review_in.screenshot_url or not review_in.screenshot_url.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Video Review photo proof is required for verification.",
        )

    count = max(1, review_in.videos_count or 1)  # 1 video = 1 point, 2 videos = 2 points
    record = VideoReview(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        customer_name=(review_in.customer_name or "Video Customer").strip(),
        videos_count=count,
        video_title=(review_in.video_title or f"Customer Review Video ({count})").strip(),
        video_url=review_in.video_url,
        review_date=review_in.review_date or date.today(),
        notes=review_in.notes,
        screenshot_url=review_in.screenshot_url.strip(),
        status="PENDING",  # Starts in PENDING for manager verification
        submitted_by_role="EMPLOYEE",
    )
    db.add(record)
    commit_or_rollback(db, "Failed to create Google review submission.")
    db.refresh(record)

    return VideoReviewResponse(
        id=record.id,
        branch_id=record.branch_id,
        employee_id=record.employee_id,
        employee_name=current_emp.full_name,
        customer_name=record.customer_name,
        videos_count=record.videos_count,
        video_title=record.video_title,
        video_url=record.video_url,
        review_date=record.review_date,
        notes=record.notes,
        screenshot_url=record.screenshot_url,
        status=record.status,
        rejection_reason=record.rejection_reason,
        reviewed_by_id=record.reviewed_by_id,
        reviewed_at=record.reviewed_at,
        submitted_by_role=record.submitted_by_role,
        points=record.points,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


@router.delete("/reviews/video/{record_id}", status_code=status.HTTP_200_OK, summary="Delete own pending Video review")
def delete_employee_video_review(
    record_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    record = db.query(VideoReview).filter(
        VideoReview.id == record_id,
        VideoReview.employee_id == current_emp.id,
    ).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video review not found.")

    if (record.status or "").upper() in ["APPROVED", "VERIFIED", "PUBLISHED"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete an approved Video review. Please contact your Showroom Manager.",
        )

    db.delete(record)
    commit_or_rollback(db, "Failed to delete video review submission.")
    return {"message": "Video review submission deleted successfully."}


@router.get("/notifications", response_model=EmployeeNotificationResponse, summary="Get employee notifications for attire checks & review approvals")
def get_employee_notifications(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    notifications: List[EmployeeNotificationItem] = []

    # Map manager id to manager full name
    managers = (
        db.query(User)
        .filter(User.role == "MANAGER")
        .all()
    )
    mgr_map = {m.id: m.full_name.strip() for m in managers if m.full_name}
    branch_mgr = next((m.full_name.strip() for m in managers if m.branch_id == current_emp.branch_id), "Showroom Manager")

    # 1. Attire Checks logged by manager for this employee
    attire_records = (
        db.query(AttireRecord)
        .filter(AttireRecord.employee_id == current_emp.id)
        .order_by(AttireRecord.check_date.desc(), AttireRecord.id.desc())
        .limit(20)
        .all()
    )
    for a in attire_records:
        st = a.status or "Proper"
        st_lower = st.lower()
        color = "green" if st_lower == "proper" else ("amber" if "attention" in st_lower else "red")
        notes_str = f" • Manager Remarks: {a.notes}" if a.notes and a.notes.strip() else ""
        date_str = a.check_date.strftime("%d %b %Y") if hasattr(a.check_date, "strftime") else str(a.check_date)
        mgr_name = branch_mgr
        notifications.append(
            EmployeeNotificationItem(
                id=f"attire_{a.id}",
                category="attire",
                title=f"Attire Check: {st}",
                status=st,
                message=f"Grooming & attire inspection completed by Manager {mgr_name} for {date_str}: {st}.{notes_str}",
                date=date_str,
                created_at=a.created_at.isoformat() if a.created_at else str(a.check_date),
                badge_color=color,
            )
        )

    # 2. Google Reviews submitted by this employee
    google_reviews = (
        db.query(GoogleReview)
        .filter(GoogleReview.employee_id == current_emp.id)
        .order_by(GoogleReview.created_at.desc(), GoogleReview.id.desc())
        .limit(20)
        .all()
    )
    for g in google_reviews:
        st_raw = (g.status or "PENDING").upper()
        mgr_name = mgr_map.get(g.reviewed_by_id) or branch_mgr
        if st_raw in ["APPROVED", "VERIFIED", "PUBLISHED"]:
            st = "APPROVED"
            color = "green"
            msg = f"Google review for {g.customer_name or 'Customer'} was APPROVED by Manager {mgr_name} (+{g.customers_count or 1} point credited)."
        elif st_raw == "REJECTED":
            st = "REJECTED"
            color = "red"
            rej = (g.rejection_reason or g.notes or "").strip()
            reason = f" (Reason: {rej})" if rej else ""
            msg = f"Google review for {g.customer_name or 'Customer'} was REJECTED by Manager {mgr_name}{reason}."
        else:
            st = "PENDING"
            color = "amber"
            msg = f"Google review for {g.customer_name or 'Customer'} is pending manager verification."

        rev_date = g.review_date.strftime("%d %b %Y") if g.review_date and hasattr(g.review_date, "strftime") else (g.created_at.strftime("%d %b %Y") if g.created_at else "")
        notifications.append(
            EmployeeNotificationItem(
                id=f"google_{g.id}",
                category="google_review",
                title=f"Google Review: {st.title()}",
                status=st,
                message=msg,
                date=rev_date,
                created_at=g.created_at.isoformat() if g.created_at else None,
                badge_color=color,
            )
        )

    # 3. Video Reviews submitted by this employee
    video_reviews = (
        db.query(VideoReview)
        .filter(VideoReview.employee_id == current_emp.id)
        .order_by(VideoReview.created_at.desc(), VideoReview.id.desc())
        .limit(20)
        .all()
    )
    for v in video_reviews:
        st_raw = (v.status or "PENDING").upper()
        mgr_name = mgr_map.get(v.reviewed_by_id) or branch_mgr
        v_pts = (v.videos_count or 1) * 5
        if st_raw in ["APPROVED", "VERIFIED", "PUBLISHED"]:
            st = "APPROVED"
            color = "green"
            msg = f"Video review for {v.customer_name or 'Customer'} was APPROVED by Manager {mgr_name} (+{v_pts} points credited)."
        elif st_raw == "REJECTED":
            st = "REJECTED"
            color = "red"
            rej = (v.rejection_reason or v.notes or "").strip()
            reason = f" (Reason: {rej})" if rej else ""
            msg = f"Video review for {v.customer_name or 'Customer'} was REJECTED by Manager {mgr_name}{reason}."
        else:
            st = "PENDING"
            color = "amber"
            msg = f"Video review for {v.customer_name or 'Customer'} is pending manager verification."

        v_date = v.review_date.strftime("%d %b %Y") if v.review_date and hasattr(v.review_date, "strftime") else (v.created_at.strftime("%d %b %Y") if v.created_at else "")
        notifications.append(
            EmployeeNotificationItem(
                id=f"video_{v.id}",
                category="video_review",
                title=f"Video Review: {st.title()}",
                status=st,
                message=msg,
                date=v_date,
                created_at=v.created_at.isoformat() if v.created_at else None,
                badge_color=color,
            )
        )

    # 4. Customer Activity Approval Updates
    recent_activities = (
        db.query(CustomerActivity)
        .filter(CustomerActivity.employee_id == current_emp.id)
        .order_by(CustomerActivity.created_at.desc(), CustomerActivity.id.desc())
        .limit(20)
        .all()
    )
    for act in recent_activities:
        st = (act.approval_status or "PENDING").upper()
        mgr_name = mgr_map.get(act.reviewed_by_id) or branch_mgr
        color = "green" if st == "APPROVED" else ("red" if st == "REJECTED" else "amber")
        reason = f" (Reason: {act.rejection_reason})" if act.rejection_reason and act.rejection_reason.strip() else ""
        if st == "APPROVED":
            msg = f"Customer log for {act.customer_name or 'Customer'} was APPROVED by Manager {mgr_name}."
        elif st == "REJECTED":
            msg = f"Customer log for {act.customer_name or 'Customer'} was REJECTED by Manager {mgr_name}{reason}."
        else:
            msg = f"Customer log for {act.customer_name or 'Customer'} is pending manager approval."

        notifications.append(
            EmployeeNotificationItem(
                id=f"activity_{act.id}",
                category="customer_activity",
                title=f"Customer Log: {st.title()}",
                status=st,
                message=msg,
                date=act.activity_date.strftime("%d %b %Y") if act.activity_date and hasattr(act.activity_date, "strftime") else str(act.activity_date),
                created_at=act.created_at.isoformat() if act.created_at else None,
                badge_color=color,
                activity_id=act.id,
            )
        )
        if getattr(act, "manager_note", None) and str(act.manager_note).strip():
            note_by = getattr(act, "manager_note_by", None) or branch_mgr
            note_at = getattr(act, "manager_note_at", None) or act.updated_at or act.created_at
            notifications.append(
                EmployeeNotificationItem(
                    id=f"activity_note_{act.id}",
                    category="customer_activity",
                    title=f"Manager Note: {act.customer_name or 'Customer Log'}",
                    status="NOTE",
                    message=f"Manager {note_by}: {str(act.manager_note).strip()}",
                    date=act.activity_date.strftime("%d %b %Y") if act.activity_date and hasattr(act.activity_date, "strftime") else str(act.activity_date),
                    created_at=note_at.isoformat() if note_at and hasattr(note_at, "isoformat") else None,
                    badge_color="amber",
                    activity_id=act.id,
                )
            )

    # 5. Outdoor Customer Follow-up Notifications
    today_val = date.today()
    outdoor_custs = (
        db.query(OutdoorMarketingCustomer)
        .filter(
            OutdoorMarketingCustomer.marketing_employee_id == current_emp.id,
            OutdoorMarketingCustomer.follow_up_date.isnot(None),
        )
        .order_by(OutdoorMarketingCustomer.follow_up_date.asc())
        .limit(20)
        .all()
    )
    for oc in outdoor_custs:
        f_date = oc.follow_up_date
        f_str = f_date.strftime("%d %b %Y") if hasattr(f_date, "strftime") else str(f_date)
        is_today = f_date == today_val
        is_past = f_date < today_val
        st_label = "Due Today" if is_today else ("Overdue" if is_past else "Upcoming")
        b_color = "red" if is_past else ("amber" if is_today else "blue")
        notifications.append(
            EmployeeNotificationItem(
                id=f"outdoor_followup_{oc.id}",
                category="outdoor_followup",
                title=f"Outdoor Follow-up: {oc.customer_name}",
                status=st_label,
                message=f"Follow-up scheduled for {oc.customer_name} ({oc.phone or 'No phone'}) in {oc.area_name or 'Field area'}. Remarks: {oc.notes or 'No remarks'}",
                date=f_str,
                created_at=oc.created_at.isoformat() if hasattr(oc.created_at, "isoformat") else str(oc.created_at),
                badge_color=b_color,
            )
        )

    # 6. Leave Requests submitted by this employee (Approval / Rejection Status)
    leave_requests = (
        db.query(EmployeeLeaveRequest)
        .filter(EmployeeLeaveRequest.employee_id == current_emp.id)
        .order_by(EmployeeLeaveRequest.created_at.desc(), EmployeeLeaveRequest.id.desc())
        .limit(20)
        .all()
    )
    for lr in leave_requests:
        st_raw = (lr.status or "PENDING").upper()
        reviewer = (lr.reviewed_by_name or "").strip()
        if "HR" in reviewer.upper():
            approver_str = "HR"
            approver_approved_tag = "HR Approved"
        elif reviewer:
            clean_mgr = re.sub(r"^Manager\s*\(?|\)?$", "", reviewer).strip()
            approver_str = f"Manager {clean_mgr}"
            approver_approved_tag = f"Approved by Manager {clean_mgr}"
        else:
            approver_str = f"Manager {branch_mgr}"
            approver_approved_tag = f"Approved by Manager {branch_mgr}"

        if st_raw == "APPROVED":
            st = "APPROVED"
            color = "green"
            msg = f"Leave request for {lr.leave_type} ({lr.days_count} day(s): {lr.from_date} to {lr.to_date}) was {approver_approved_tag}."
        elif st_raw == "REJECTED":
            st = "REJECTED"
            color = "red"
            rej = (lr.rejection_reason or "").strip()
            reason = f" (Reason: {rej})" if rej else ""
            msg = f"Leave request for {lr.leave_type} was REJECTED by {approver_str}{reason}."
        else:
            st = "PENDING"
            color = "amber"
            msg = f"Leave request for {lr.leave_type} ({lr.days_count} day(s): {lr.from_date} to {lr.to_date}) is pending review by Showroom Manager / HR."

        l_date = lr.from_date.strftime("%d %b %Y") if hasattr(lr.from_date, "strftime") else str(lr.from_date)
        notifications.append(
            EmployeeNotificationItem(
                id=f"leave_{lr.id}",
                category="leave",
                title=f"Leave Request: {st.title()}",
                status=st,
                message=msg,
                date=l_date,
                created_at=lr.created_at.isoformat() if lr.created_at else None,
                badge_color=color,
            )
        )

    # 7. Monthly Gold Scheme Payment Reminders for the employee who logged/updated the scheme
    scheme_reminders = (
        db.query(SchemePaymentReminder)
        .filter(
            SchemePaymentReminder.employee_id == current_emp.id,
            SchemePaymentReminder.status == "Pending",
            SchemePaymentReminder.due_date <= today_val + timedelta(days=5),
        )
        .order_by(SchemePaymentReminder.due_date.asc(), SchemePaymentReminder.id.asc())
        .limit(30)
        .all()
    )
    for sr in scheme_reminders:
        due_d = sr.due_date
        due_str = due_d.strftime("%d %b %Y") if hasattr(due_d, "strftime") else str(due_d)
        is_today = due_d == today_val
        is_past = due_d < today_val
        st_label = "Due Today" if is_today else ("Overdue" if is_past else "Upcoming")
        b_color = "red" if is_past else ("amber" if is_today else "blue")
        phone_str = f" ({sr.phone})" if sr.phone else ""
        amt_str = f" • ₹{int(sr.amount):,}" if sr.amount else ""
        notif_created = (
            f"{today_val.isoformat()}T23:59:59"
            if due_d <= today_val
            else (sr.created_at.isoformat() if sr.created_at else due_d.isoformat())
        )
        notifications.append(
            EmployeeNotificationItem(
                id=f"scheme_rem_{sr.id}",
                category="scheme_reminder",
                title=f"Scheme Reminder: {sr.customer_name} (Inst. {sr.installment_no}/{sr.total_installments})",
                status=st_label,
                message=f"Monthly scheme installment reminder for {sr.customer_name}{phone_str} — {sr.scheme_name}{amt_str}. Due on {due_str}.",
                date=due_str,
                created_at=notif_created,
                badge_color=b_color,
                activity_id=sr.customer_activity_id,
            )
        )

    # Sort notifications by created_at descending
    notifications.sort(key=lambda x: x.created_at or x.date or "", reverse=True)

    return EmployeeNotificationResponse(
        unread_count=len(notifications),
        notifications=notifications,
    )


@router.get("/attire", response_model=List[AttireRecordResponse], summary="List attire compliance records for logged in employee")
def list_employee_attire(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    records = (
        db.query(AttireRecord)
        .filter(AttireRecord.employee_id == current_emp.id)
        .order_by(AttireRecord.check_date.desc(), AttireRecord.id.desc())
        .all()
    )
    return [
        AttireRecordResponse(
            id=r.id,
            branch_id=r.branch_id,
            employee_id=r.employee_id,
            employee_name=current_emp.full_name,
            check_date=r.check_date,
            status=r.status,
            notes=r.notes,
            image_url=r.image_url,
            created_at=r.created_at,
        )
        for r in records
    ]


@router.get("/forms", response_model=List[FormMediaResponse], summary="List uploaded forms/documents for logged in employee")
def list_employee_forms(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    records = (
        db.query(EmployeeFormMedia)
        .filter(EmployeeFormMedia.employee_id == current_emp.id)
        .order_by(EmployeeFormMedia.upload_date.desc(), EmployeeFormMedia.id.desc())
        .all()
    )
    return [
        FormMediaResponse(
            id=r.id,
            branch_id=r.branch_id,
            employee_id=r.employee_id,
            employee_name=current_emp.full_name,
            form_type=r.form_type,
            file_path=r.file_path,
            file_url=r.file_url,
            mime_type=r.mime_type,
            file_size=r.file_size,
            notes=r.notes,
            upload_date=r.upload_date,
            created_at=r.created_at,
        )
        for r in records
    ]


@router.get("/performance", summary="Get comprehensive performance score combining sales, points, leaves, and attire")
def get_employee_performance(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    from backend.app.services.shared.points_service import calculate_employee_points, APPROVED_STATUSES

    today = date.today()
    month_start = today.replace(day=1)
    thirty_days_ago = today - timedelta(days=30)

    # 1. Branch info
    branch = db.query(Branch).filter(Branch.id == current_emp.branch_id).first()

    # 2. Customer Activities & Sales Calculation
    activities = (
        db.query(CustomerActivity)
        .filter(CustomerActivity.employee_id == current_emp.id)
        .all()
    )

    total_activities = len(activities)
    approved_activities = 0
    pending_activities = 0
    sold_count = 0
    exchange_count = 0
    total_sales_value = 0.0
    monthly_sales_value = 0.0
    monthly_sold_count = 0
    total_customers_handled = 0
    converted_customers = 0

    # Prepare 6-month bucket map (YYYY-MM -> stats)
    month_keys: List[str] = []
    cur_y, cur_m = today.year, today.month
    for i in range(5, -1, -1):
        m = cur_m - i
        y = cur_y
        while m <= 0:
            m += 12
            y -= 1
        month_keys.append(f"{y:04d}-{m:02d}")

    trend_map = {
        mk: {
            "month_key": mk,
            "label": date(int(mk[:4]), int(mk[5:7]), 1).strftime("%b %y"),
            "sales_value": 0.0,
            "sold_count": 0,
            "activities": 0,
            "leave_days": 0,
            "attire_proper": 0,
            "attire_total": 0,
        }
        for mk in month_keys
    }

    sold_statuses = {"SOLD", "CLOSED", "CONVERTED"}
    exchange_statuses = {"EXCHANGE"}

    for act in activities:
        ap_status = (act.approval_status or "PENDING").strip().upper()
        act_date = act.activity_date or today
        mk = act_date.strftime("%Y-%m")
        if mk in trend_map:
            trend_map[mk]["activities"] += 1

        if ap_status in APPROVED_STATUSES:
            approved_activities += 1
        elif ap_status == "PENDING":
            pending_activities += 1

        # Count customers handled and sales from approved records
        if ap_status not in APPROVED_STATUSES:
            continue

        cust_cnt = max(1, int(act.customers_count or 1))
        total_customers_handled += cust_cnt

        parsed_items = None
        if act.breakdown:
            try:
                raw = json.loads(act.breakdown)
                if isinstance(raw, list) and len(raw) > 0:
                    parsed_items = raw
            except Exception:
                parsed_items = None

        act_val = float(act.product_value or 0.0)
        act_status_u = (act.status or "").strip().upper()
        act_is_sold = False
        act_is_exchange = False

        if parsed_items:
            item_sales_sum = 0.0
            any_item_val = False
            for item in parsed_items:
                if not isinstance(item, dict):
                    continue
                st_u = (item.get("status") or act_status_u).strip().upper()
                item_val = 0.0
                try:
                    raw_val = item.get("product_value")
                    if raw_val not in (None, ""):
                        item_val = float(raw_val)
                        any_item_val = True
                except (TypeError, ValueError):
                    item_val = 0.0

                if st_u in sold_statuses or "SOLD" in st_u:
                    sold_count += 1
                    converted_customers += 1
                    act_is_sold = True
                    item_sales_sum += item_val
                    if act_date >= thirty_days_ago:
                        monthly_sold_count += 1
                elif st_u in exchange_statuses or "EXCHANGE" in st_u:
                    exchange_count += 1
                    converted_customers += 1
                    act_is_exchange = True
                    item_sales_sum += item_val
            sale_for_act = item_sales_sum if any_item_val else (act_val if (act_is_sold or act_is_exchange) else 0.0)
        else:
            if act_status_u in sold_statuses or "SOLD" in act_status_u:
                sold_count += 1
                converted_customers += 1
                act_is_sold = True
                if act_date >= thirty_days_ago:
                    monthly_sold_count += 1
                sale_for_act = act_val
            elif act_status_u in exchange_statuses or "EXCHANGE" in act_status_u:
                exchange_count += 1
                converted_customers += 1
                act_is_exchange = True
                sale_for_act = act_val
            else:
                sale_for_act = 0.0

        total_sales_value += sale_for_act
        if act_date >= thirty_days_ago:
            monthly_sales_value += sale_for_act
        if mk in trend_map:
            trend_map[mk]["sales_value"] += sale_for_act
            if act_is_sold or act_is_exchange:
                trend_map[mk]["sold_count"] += 1

    conversion_rate = round((converted_customers / total_customers_handled * 100.0), 1) if total_customers_handled > 0 else 0.0
    conversion_score = min(100.0, (conversion_rate / 35.0) * 100.0) if total_customers_handled > 0 else 0.0
    sales_volume_score = min(100.0, (total_sales_value / 200000.0) * 100.0) if total_sales_value > 0 else 0.0
    sales_component_score = round(min(100.0, (conversion_score * 0.6) + (sales_volume_score * 0.4)), 1)

    # 3. Points Calculation
    pts = calculate_employee_points(db, current_emp.id)
    total_points = int(pts.get("total_points", 0))
    # Smooth scoring benchmark: 50 pts = 100%
    points_component_score = round(min(100.0, (total_points / 50.0) * 100.0), 1) if total_points > 0 else 0.0

    # 4. Leaves Calculation (using IST current month)
    from datetime import timezone as _tz
    _ist_tz = _tz(timedelta(hours=5, minutes=30))
    _today_ist = datetime.now(_ist_tz).date()
    _ist_month_start = _today_ist.replace(day=1)

    leaves = (
        db.query(EmployeeLeaveRequest)
        .filter(EmployeeLeaveRequest.employee_id == current_emp.id)
        .all()
    )
    total_leave_requests = len(leaves)
    approved_leaves_count = 0
    pending_leaves_count = 0
    rejected_leaves_count = 0
    total_approved_leave_days = 0.0
    month_leave_days = 0.0
    month_pending_leaves = 0
    year_leave_days = 0.0

    for lv in leaves:
        st_u = (lv.status or "PENDING").strip().upper()
        lt_low = (lv.leave_type or "").strip().lower()
        if "half" in lt_low:
            days_cnt = 0.5
        elif "hourly" in lt_low:
            days_cnt = 0.25
        else:
            days_cnt = float(max(1, int(lv.days_count or 1)))
        lv_date = lv.from_date or _today_ist
        if st_u == "APPROVED":
            approved_leaves_count += 1
            total_approved_leave_days += days_cnt
            if lv_date.year == _today_ist.year:
                year_leave_days += days_cnt
            if lv_date >= _ist_month_start and lv_date.month == _today_ist.month and lv_date.year == _today_ist.year:
                month_leave_days += days_cnt
            mk = lv_date.strftime("%Y-%m")
            if mk in trend_map:
                trend_map[mk]["leave_days"] += days_cnt
        elif st_u == "PENDING":
            pending_leaves_count += 1
            if lv_date >= _ist_month_start and lv_date.month == _today_ist.month and lv_date.year == _today_ist.year:
                month_pending_leaves += 1
        elif st_u == "REJECTED":
            rejected_leaves_count += 1

    monthly_leave_quota = 1.0
    month_leave_days = round(month_leave_days, 2)
    month_remaining_leaves = round(max(0.0, monthly_leave_quota - month_leave_days), 2)

    # Fair leave discipline score based on current month approved leave days (0=100, 1=95, 2=88, 3=78, 4=66, ...)
    if month_leave_days == 0:
        leave_component_score = 100.0
    elif month_leave_days == 1:
        leave_component_score = 95.0
    elif month_leave_days == 2:
        leave_component_score = 88.0
    else:
        leave_component_score = max(25.0, round(88.0 - ((month_leave_days - 2) * 10.0), 1))

    # 5. Attire Compliance Calculation
    attire_records = (
        db.query(AttireRecord)
        .filter(AttireRecord.employee_id == current_emp.id)
        .order_by(AttireRecord.check_date.desc(), AttireRecord.id.desc())
        .all()
    )
    total_attire = len(attire_records)
    proper_count = 0
    attention_count = 0
    not_proper_count = 0
    attire_credit = 0.0

    for ar in attire_records:
        st_l = (ar.status or "").strip().lower()
        mk = (ar.check_date or today).strftime("%Y-%m")
        if mk in trend_map:
            trend_map[mk]["attire_total"] += 1
        if "not" in st_l:
            not_proper_count += 1
        elif "attention" in st_l or "need" in st_l:
            attention_count += 1
            attire_credit += 0.5
        else:
            proper_count += 1
            attire_credit += 1.0
            if mk in trend_map:
                trend_map[mk]["attire_proper"] += 1

    attire_compliance_rate = round((attire_credit / total_attire) * 100.0, 1) if total_attire > 0 else 100.0
    attire_component_score = attire_compliance_rate
    latest_attire = attire_records[0] if attire_records else None

    # 6. Uploaded Forms Count
    forms_count = db.query(EmployeeFormMedia).filter(EmployeeFormMedia.employee_id == current_emp.id).count()

    # 7. Call Logs Summary
    calls = db.query(EmployeeCallLog).filter(EmployeeCallLog.employee_id == current_emp.id).all()
    total_calls = len(calls)
    completed_calls = sum(1 for c in calls if (c.call_status or "").lower() == "done")

    # 8. Overall Weighted Performance Score (0 - 100)
    # Weights: Sales & Conversions 35%, Points 25%, Leave Discipline 20%, Attire Compliance 20%
    overall_score = round(
        max(0.0, min(100.0,
            (sales_component_score * 0.35)
            + (points_component_score * 0.25)
            + (leave_component_score * 0.20)
            + (attire_component_score * 0.20)
        )),
        1,
    )

    if overall_score >= 85:
        grade = "Outstanding"
        grade_color = "emerald"
    elif overall_score >= 70:
        grade = "Excellent"
        grade_color = "gold"
    elif overall_score >= 55:
        grade = "Good"
        grade_color = "blue"
    elif overall_score >= 40:
        grade = "Developing"
        grade_color = "amber"
    else:
        grade = "Needs Focus"
        grade_color = "rose"

    return {
        "employee": {
            "id": current_emp.id,
            "employee_code": current_emp.employee_code,
            "full_name": current_emp.full_name,
            "designation": current_emp.designation or "Sales Executive",
            "department": current_emp.department or "Sales & Showroom Operations",
            "phone": current_emp.phone or "",
            "email": current_emp.email or "",
            "email_verified": bool(getattr(current_emp, "email_verified", False)),
            "has_custom_password": bool(getattr(current_emp, "hashed_password", None)),
            "date_of_joining": current_emp.date_of_joining.isoformat() if current_emp.date_of_joining else None,
            "branch_name": branch.name if branch else "Showroom",
            "branch_code": branch.code if branch else "SHOWROOM",
            "profile_photo_url": current_emp.profile_photo_url,
            "status": current_emp.status,
        },
        "overall_score": overall_score,
        "grade": grade,
        "grade_color": grade_color,
        "components": [
            {
                "key": "sales",
                "label": "Sales & Conversions",
                "weight": 35,
                "score": sales_component_score,
                "weighted_contribution": round(sales_component_score * 0.35, 1),
            },
            {
                "key": "points",
                "label": "Points Earned",
                "weight": 25,
                "score": points_component_score,
                "weighted_contribution": round(points_component_score * 0.25, 1),
            },
            {
                "key": "leaves",
                "label": "Leave Discipline",
                "weight": 20,
                "score": leave_component_score,
                "weighted_contribution": round(leave_component_score * 0.20, 1),
            },
            {
                "key": "attire",
                "label": "Attire Compliance",
                "weight": 20,
                "score": attire_component_score,
                "weighted_contribution": round(attire_component_score * 0.20, 1),
            },
        ],
        "sales": {
            "total_sales_value": round(total_sales_value, 2),
            "monthly_sales_value": round(monthly_sales_value, 2),
            "sold_count": sold_count,
            "monthly_sold_count": monthly_sold_count,
            "exchange_count": exchange_count,
            "total_activities": total_activities,
            "approved_activities": approved_activities,
            "pending_activities": pending_activities,
            "total_customers_handled": total_customers_handled,
            "converted_customers": converted_customers,
            "conversion_rate": conversion_rate,
            "total_calls": total_calls,
            "completed_calls": completed_calls,
        },
        "points": {
            "total_points": total_points,
            "scheme_points": int(pts.get("scheme_points", 0)),
            "conversion_points": int(pts.get("conversion_points", 0)),
            "google_review_points": int(pts.get("google_review_points", 0)),
            "video_review_points": int(pts.get("video_review_points", 0)),
            "feedback_points": int(pts.get("feedback_points", 0)),
            "pending_points": int(pts.get("pending_points", 0)),
        },
        "leaves": {
            "total_requests": total_leave_requests,
            "approved_leaves": approved_leaves_count,
            "pending_leaves": pending_leaves_count,
            "rejected_leaves": rejected_leaves_count,
            "total_approved_days": round(total_approved_leave_days, 2),
            "month_leave_days": month_leave_days,
            "month_pending_leaves": month_pending_leaves,
            "monthly_quota": monthly_leave_quota,
            "month_remaining_leaves": month_remaining_leaves,
            "year_leave_days": round(year_leave_days, 2),
        },
        "attire": {
            "total_checks": total_attire,
            "proper_count": proper_count,
            "attention_count": attention_count,
            "not_proper_count": not_proper_count,
            "compliance_rate": attire_compliance_rate,
            "latest_status": latest_attire.status if latest_attire else None,
            "latest_date": latest_attire.check_date.isoformat() if latest_attire and latest_attire.check_date else None,
            "latest_notes": latest_attire.notes if latest_attire else None,
        },
        "forms_count": forms_count,
        "monthly_trend": [trend_map[mk] for mk in month_keys],
    }


# ---------------------------------------------------------------------------
# Employee Outdoor Marketing Routes (Fast, Non-Generalized, Zero WhatsApp)
# ---------------------------------------------------------------------------
@router.get("/outdoor/duty", response_model=Optional[OutdoorDutyResponse], summary="Get employee's outdoor duty for a specific date")
def get_employee_outdoor_duty(
    date_filter: Optional[date] = Query(None, description="Duty date (defaults to today)"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    target_date = date_filter or date.today()
    duty = (
        db.query(OutdoorMarketingDuty)
        .filter(
            OutdoorMarketingDuty.employee_id == current_emp.id,
            OutdoorMarketingDuty.date == target_date,
        )
        .first()
    )
    if not duty:
        return None
    return format_duty_response(duty)


@router.post("/outdoor/duty", response_model=OutdoorDutyResponse, summary="Save or update employee's outdoor customer log (Sends to Pending Review, NO WhatsApp)")
def save_employee_outdoor_duty(
    payload: OutdoorDutyUpdate,
    duty_date: Optional[date] = Query(None, description="Duty date (defaults to today)"),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    target_date = duty_date or date.today()
    duty = (
        db.query(OutdoorMarketingDuty)
        .filter(
            OutdoorMarketingDuty.employee_id == current_emp.id,
            OutdoorMarketingDuty.date == target_date,
        )
        .first()
    )

    if not duty:
        duty = OutdoorMarketingDuty(
            branch_id=current_emp.branch_id,
            employee_id=current_emp.id,
            date=target_date,
            status="Pending Review",
        )
        db.add(duty)
        db.flush()

    if payload.area is not None and payload.area.strip():
        duty.area = payload.area.strip()
    elif payload.customers and any(c.area_name for c in payload.customers if c.area_name):
        first_area = next((c.area_name for c in payload.customers if c.area_name and c.area_name.strip()), None)
        if first_area:
            duty.area = first_area.strip()
    elif not duty.area:
        duty.area = "Field Marketing"

    if payload.customers_attended_count is not None:
        duty.customers_attended_count = payload.customers_attended_count
    if payload.converted_customers_count is not None:
        duty.converted_customers_count = payload.converted_customers_count
    if payload.google_ratings_count is not None:
        duty.google_ratings_count = payload.google_ratings_count
    if payload.photo_urls is not None and payload.photo_urls:
        duty.photo_urls = json.dumps(payload.photo_urls)
        if not duty.photo_url:
            duty.photo_url = payload.photo_urls[0]
    elif payload.photo_url is not None:
        duty.photo_url = payload.photo_url
    if payload.notes is not None:
        duty.notes = payload.notes.strip() if payload.notes else None

    # CRITICAL: Always set status to 'Pending Review' upon employee save/update
    duty.status = "Pending Review"

    # Save customer entries if provided
    if payload.customers is not None:
        db.query(OutdoorMarketingCustomer).filter(
            OutdoorMarketingCustomer.duty_id == duty.id,
            OutdoorMarketingCustomer.marketing_employee_id == current_emp.id,
        ).delete(synchronize_session=False)

        cust_photos = []
        for c in payload.customers:
            if not c.customer_name or not c.customer_name.strip():
                continue
            if c.photo_url:
                cust_photos.append(c.photo_url)
            new_cust = OutdoorMarketingCustomer(
                branch_id=current_emp.branch_id,
                marketing_employee_id=current_emp.id,
                duty_id=duty.id,
                customer_name=c.customer_name.strip(),
                phone=c.phone.strip() if c.phone else None,
                dob=c.dob,
                anniversary_date=c.anniversary_date,
                follow_up_date=c.follow_up_date,
                photo_url=c.photo_url,
                area_name=c.area_name or duty.area or "Field Marketing",
                scheme_name=getattr(c, "scheme_name", None) or duty.scheme_name,
                date=duty.date,
                is_converted=c.is_converted,
                has_google_review=c.has_google_review,
                google_review_rating=c.google_review_rating or 5,
                google_review_text=c.google_review_text,
                google_review_screenshot=getattr(c, "google_review_screenshot", None),
                has_video_review=getattr(c, "has_video_review", False) or False,
                video_review_title=getattr(c, "video_review_title", None),
                video_review_url=getattr(c, "video_review_url", None),
                video_review_proof=getattr(c, "video_review_proof", None),
                has_customer_feedback=getattr(c, "has_customer_feedback", False) or False,
                feedback_rating=getattr(c, "feedback_rating", 5) or 5,
                feedback_text=getattr(c, "feedback_text", None),
                customer_feedback_proof=getattr(c, "customer_feedback_proof", None),
                status="Converted" if c.is_converted else "Contacted",
                interested_in=c.interested_in,
                notes=c.notes,
                note_notification_date=getattr(c, "note_notification_date", None),
                updated_by_manager=getattr(c, "updated_by_manager", False) or False,
            )
            db.add(new_cust)
            db.flush()
            _sync_outdoor_customer_to_activity(new_cust, db, approval_status="PENDING")

        if cust_photos and not duty.photo_url:
            duty.photo_url = cust_photos[0]
            duty.photo_urls = json.dumps(cust_photos)

    # Strictly NO WhatsApp sending here!
    try:
        db.commit()
        db.refresh(duty)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save outdoor customer log: {str(e)}",
        )

    return format_duty_response(duty)


@router.post("/outdoor/upload-photo", status_code=status.HTTP_201_CREATED, summary="Upload outdoor activity field photo by employee")
async def upload_employee_outdoor_photo(
    file: UploadFile = File(...),
    current_emp: Employee = Depends(get_current_employee),
):
    if file.content_type not in ALLOWED_IMAGE_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{file.content_type}'. Please upload JPG, PNG, or WEBP images.",
        )

    upload_dir = os.path.join(settings.MEDIA_DIR, "outdoor", "photos")
    os.makedirs(upload_dir, exist_ok=True)

    file_ext = ALLOWED_IMAGE_MIMES[file.content_type]
    file_id = f"outdoor_emp_{current_emp.id}_{uuid.uuid4().hex[:10]}{file_ext}"
    file_path = os.path.join(upload_dir, file_id)

    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Photo file size exceeds 10MB limit.")

    with open(file_path, "wb") as f:
        f.write(contents)

    rel_url = f"/uploads/outdoor/photos/{file_id}"
    return {"url": rel_url, "photo_url": rel_url, "message": "Photo uploaded successfully."}


@router.post("/outdoor/upload-proof", status_code=status.HTTP_201_CREATED, summary="Upload outdoor customer review or feedback proof by employee")
async def upload_employee_outdoor_proof(
    file: UploadFile = File(...),
    current_emp: Employee = Depends(get_current_employee),
):
    content_type = file.content_type.lower() if file.content_type else ""
    allowed_proof_exts = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "video/quicktime": ".mov",
        "video/x-msvideo": ".avi",
    }
    if content_type not in allowed_proof_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format. Please upload an image (JPEG, PNG, WebP) or video (MP4, WebM, MOV)."
        )

    upload_dir = os.path.join(settings.MEDIA_DIR, "outdoor", "proofs")
    os.makedirs(upload_dir, exist_ok=True)

    file_ext = allowed_proof_exts[content_type]
    file_id = f"proof_emp_{current_emp.id}_{uuid.uuid4().hex[:12]}{file_ext}"
    file_path = os.path.join(upload_dir, file_id)

    contents = await file.read()
    if len(contents) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 50MB limit.")

    with open(file_path, "wb") as f:
        f.write(contents)

    rel_url = f"/media/outdoor/proofs/{file_id}"
    return {"url": rel_url, "proof_url": rel_url, "message": "Proof uploaded successfully."}


@router.get("/outdoor/history", response_model=List[OutdoorDutyResponse], summary="List employee's past outdoor duties")
def get_employee_outdoor_history(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    duties = (
        db.query(OutdoorMarketingDuty)
        .filter(OutdoorMarketingDuty.employee_id == current_emp.id)
        .order_by(OutdoorMarketingDuty.date.desc())
        .limit(100)
        .all()
    )
    return [format_duty_response(d) for d in duties]


@router.get("/outdoor/customers", summary="Get all outdoor customers logged by employee with approval status")
def get_employee_outdoor_customers(
    status: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    query = (
        db.query(OutdoorMarketingCustomer)
        .filter(OutdoorMarketingCustomer.marketing_employee_id == current_emp.id)
    )

    if status and status != "ALL":
        if status.lower() == "converted":
            query = query.filter(OutdoorMarketingCustomer.is_converted == True)
        else:
            query = query.filter(OutdoorMarketingCustomer.status == status)

    if search and search.strip():
        q = f"%{search.strip()}%"
        query = query.filter(
            or_(
                OutdoorMarketingCustomer.customer_name.ilike(q),
                OutdoorMarketingCustomer.phone.ilike(q),
                OutdoorMarketingCustomer.area_name.ilike(q),
                OutdoorMarketingCustomer.scheme_name.ilike(q),
                OutdoorMarketingCustomer.notes.ilike(q),
            )
        )

    customers = query.order_by(OutdoorMarketingCustomer.date.desc(), OutdoorMarketingCustomer.id.desc()).all()

    results = []
    for c in customers:
        tag = f"[Outdoor Customer #{c.id}]"
        act = (
            db.query(CustomerActivity)
            .filter(
                CustomerActivity.branch_id == current_emp.branch_id,
                CustomerActivity.notes.like(f"%{tag}%")
            )
            .first()
        )

        app_status = act.approval_status if act else ("APPROVED" if c.status in ("Approved", "Converted") else "PENDING")
        reviewed_by = None
        if act and getattr(act, "reviewed_by_id", None):
            rev_user = db.query(User).filter(User.id == act.reviewed_by_id).first()
            if rev_user:
                reviewed_by = rev_user.full_name
        rej_reason = getattr(act, "rejection_reason", None) if act else None

        if approval_status and approval_status != "ALL":
            if approval_status == "PENDING" and app_status != "PENDING":
                continue
            if approval_status == "APPROVED" and app_status != "APPROVED":
                continue
            if approval_status == "REJECTED" and app_status != "REJECTED":
                continue

        results.append({
            "id": c.id,
            "duty_id": c.duty_id,
            "customer_name": c.customer_name,
            "phone": c.phone,
            "dob": str(c.dob) if c.dob else None,
            "anniversary_date": str(c.anniversary_date) if c.anniversary_date else None,
            "follow_up_date": str(c.follow_up_date) if c.follow_up_date else None,
            "area_name": c.area_name or (c.duty.area if c.duty else "Field Marketing"),
            "scheme_name": c.scheme_name,
            "scheme_amount": getattr(c, "scheme_amount", 0.0) or 0.0,
            "scheme_notes": getattr(c, "scheme_notes", "") or "",
            "scheme_reminder_date": str(c.scheme_reminder_date) if getattr(c, "scheme_reminder_date", None) else None,
            "note_notification_date": str(c.note_notification_date) if getattr(c, "note_notification_date", None) else None,
            "note_notification_time": getattr(c, "note_notification_time", None) or None,
            "date": str(c.date) if c.date else None,
            "is_converted": c.is_converted,
            "has_google_review": c.has_google_review,
            "google_review_rating": c.google_review_rating or 5,
            "google_review_text": c.google_review_text,
            "google_review_screenshot": c.google_review_screenshot,
            "has_video_review": c.has_video_review,
            "video_review_title": c.video_review_title,
            "video_review_url": c.video_review_url,
            "video_review_proof": c.video_review_proof,
            "has_customer_feedback": c.has_customer_feedback,
            "feedback_rating": c.feedback_rating or 5,
            "feedback_text": c.feedback_text,
            "customer_feedback_proof": c.customer_feedback_proof,
            "photo_url": c.photo_url,
            "status": c.status or ("Converted" if c.is_converted else "Lead"),
            "interested_in": c.interested_in or "",
            "notes": c.notes or "",
            "approval_status": app_status,
            "reviewed_by_name": reviewed_by,
            "rejection_reason": rej_reason,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })

    return results


@router.post("/outdoor/customer", summary="Create or update an individual outdoor customer lead")
def save_individual_outdoor_customer(
    payload: dict = Body(...),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    cust_id = payload.get("id")
    target_date_str = payload.get("date")
    target_date = date.fromisoformat(target_date_str) if target_date_str else date.today()
    area_name = (payload.get("area_name") or "").strip() or "Field Marketing"

    # Find or create duty for this date
    duty = (
        db.query(OutdoorMarketingDuty)
        .filter(
            OutdoorMarketingDuty.employee_id == current_emp.id,
            OutdoorMarketingDuty.date == target_date,
        )
        .first()
    )
    if not duty:
        duty = OutdoorMarketingDuty(
            branch_id=current_emp.branch_id,
            employee_id=current_emp.id,
            date=target_date,
            area=area_name,
            status="Pending Review",
        )
        db.add(duty)
        db.flush()
    else:
        duty.status = "Pending Review"

    customer = None
    if cust_id:
        customer = (
            db.query(OutdoorMarketingCustomer)
            .filter(
                OutdoorMarketingCustomer.id == cust_id,
                OutdoorMarketingCustomer.marketing_employee_id == current_emp.id,
            )
            .first()
        )

    dob_val = date.fromisoformat(payload["dob"]) if payload.get("dob") else None
    anniv_val = date.fromisoformat(payload["anniversary_date"]) if payload.get("anniversary_date") else None
    follow_val = date.fromisoformat(payload["follow_up_date"]) if payload.get("follow_up_date") else None
    scheme_rem_val = date.fromisoformat(payload["scheme_reminder_date"]) if payload.get("scheme_reminder_date") else None
    if scheme_rem_val and scheme_rem_val.day > 28:
        scheme_rem_val = scheme_rem_val.replace(day=28)
    note_notif_val = date.fromisoformat(payload["note_notification_date"]) if payload.get("note_notification_date") else None
    note_time_val = (payload.get("note_notification_time") or "").strip() or None
    scheme_amt = float(payload.get("scheme_amount") or 0.0)
    scheme_notes_val = (payload.get("scheme_notes") or "").strip() or None

    if not customer:
        customer = OutdoorMarketingCustomer(
            branch_id=current_emp.branch_id,
            marketing_employee_id=current_emp.id,
            duty_id=duty.id,
            customer_name=(payload.get("customer_name") or "").strip(),
            phone=(payload.get("phone") or "").strip() or None,
            dob=dob_val,
            anniversary_date=anniv_val,
            follow_up_date=follow_val,
            photo_url=payload.get("photo_url") or None,
            area_name=area_name,
            scheme_name=payload.get("scheme_name") or None,
            scheme_amount=scheme_amt,
            scheme_notes=scheme_notes_val,
            scheme_reminder_date=scheme_rem_val,
            note_notification_date=note_notif_val,
            note_notification_time=note_time_val,
            date=target_date,
            is_converted=bool(payload.get("is_converted", False)),
            has_google_review=bool(payload.get("has_google_review", False)),
            google_review_rating=int(payload.get("google_review_rating", 5) or 5),
            google_review_text=payload.get("google_review_text") or None,
            google_review_screenshot=payload.get("google_review_screenshot") or None,
            has_video_review=bool(payload.get("has_video_review", False)),
            video_review_title=payload.get("video_review_title") or None,
            video_review_url=payload.get("video_review_url") or None,
            video_review_proof=payload.get("video_review_proof") or None,
            has_customer_feedback=bool(payload.get("has_customer_feedback", False)),
            feedback_rating=int(payload.get("feedback_rating", 5) or 5),
            feedback_text=payload.get("feedback_text") or None,
            customer_feedback_proof=payload.get("customer_feedback_proof") or None,
            status=payload.get("status") or ("Converted" if payload.get("is_converted") else "Lead"),
            interested_in=payload.get("interested_in") or "",
            notes=payload.get("notes") or None,
        )
        db.add(customer)
        db.flush()
    else:
        customer.customer_name = (payload.get("customer_name") or "").strip()
        customer.phone = (payload.get("phone") or "").strip() or None
        customer.dob = dob_val
        customer.anniversary_date = anniv_val
        customer.follow_up_date = follow_val
        customer.area_name = area_name
        customer.scheme_name = payload.get("scheme_name") or None
        customer.scheme_amount = scheme_amt
        customer.scheme_notes = scheme_notes_val
        customer.scheme_reminder_date = scheme_rem_val
        customer.note_notification_date = note_notif_val
        customer.note_notification_time = note_time_val
        customer.date = target_date
        customer.duty_id = duty.id
        customer.is_converted = bool(payload.get("is_converted", False))
        customer.has_google_review = bool(payload.get("has_google_review", False))
        customer.google_review_rating = int(payload.get("google_review_rating", 5) or 5)
        customer.google_review_text = payload.get("google_review_text") or None
        if payload.get("photo_url"):
            customer.photo_url = payload.get("photo_url")
        if payload.get("google_review_screenshot"):
            customer.google_review_screenshot = payload.get("google_review_screenshot")
        customer.has_video_review = bool(payload.get("has_video_review", False))
        customer.video_review_title = payload.get("video_review_title") or None
        customer.video_review_url = payload.get("video_review_url") or None
        customer.video_review_proof = payload.get("video_review_proof") or None
        customer.has_customer_feedback = bool(payload.get("has_customer_feedback", False))
        customer.feedback_rating = int(payload.get("feedback_rating", 5) or 5)
        customer.feedback_text = payload.get("feedback_text") or None
        if payload.get("customer_feedback_proof"):
            customer.customer_feedback_proof = payload.get("customer_feedback_proof")
        customer.status = payload.get("status") or ("Converted" if payload.get("is_converted") else "Lead")
        customer.interested_in = payload.get("interested_in") or ""
        customer.notes = payload.get("notes") or None

    # Sync to CustomerActivity in PENDING status
    _sync_outdoor_customer_to_activity(customer, db, approval_status="PENDING")

    # Update duty counters
    cust_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id).count()
    conv_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id, OutdoorMarketingCustomer.is_converted == True).count()
    rev_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id, OutdoorMarketingCustomer.has_google_review == True).count()
    duty.customers_attended_count = cust_count
    duty.converted_customers_count = conv_count
    duty.google_ratings_count = rev_count

    commit_or_rollback(db, "Failed to save outdoor customer.")
    db.refresh(customer)
    return {"message": "Outdoor customer saved successfully", "id": customer.id}


@router.delete("/outdoor/customer/{customer_id}", summary="Delete an outdoor customer lead")
def delete_individual_outdoor_customer(
    customer_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    customer = (
        db.query(OutdoorMarketingCustomer)
        .filter(
            OutdoorMarketingCustomer.id == customer_id,
            OutdoorMarketingCustomer.marketing_employee_id == current_emp.id,
        )
        .first()
    )
    if not customer:
        raise HTTPException(status_code=404, detail="Outdoor customer not found")

    tag = f"[Outdoor Customer #{customer.id}]"
    act = (
        db.query(CustomerActivity)
        .filter(
            CustomerActivity.branch_id == current_emp.branch_id,
            CustomerActivity.notes.like(f"%{tag}%")
        )
        .first()
    )
    if act:
        if (getattr(act, "approval_status", "") or "").upper() == "APPROVED":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete an approved outdoor customer log.",
            )
        db.delete(act)

    duty_id = customer.duty_id
    db.delete(customer)
    db.flush()

    if duty_id:
        duty = db.query(OutdoorMarketingDuty).filter(OutdoorMarketingDuty.id == duty_id).first()
        if duty:
            duty.customers_attended_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id).count()
            duty.converted_customers_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id, OutdoorMarketingCustomer.is_converted == True).count()
            duty.google_ratings_count = db.query(OutdoorMarketingCustomer).filter(OutdoorMarketingCustomer.duty_id == duty.id, OutdoorMarketingCustomer.has_google_review == True).count()

    commit_or_rollback(db, "Failed to delete outdoor customer.")
    return {"message": "Outdoor customer deleted successfully"}


@router.post("/outdoor/customer/{customer_id}/send-whatsapp", summary="Send WhatsApp message to outdoor customer lead via AiSensy")
def send_employee_outdoor_customer_whatsapp(
    customer_id: int,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    cust = (
        db.query(OutdoorMarketingCustomer)
        .filter(
            OutdoorMarketingCustomer.id == customer_id,
            OutdoorMarketingCustomer.marketing_employee_id == current_emp.id,
        )
        .first()
    )
    if not cust:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outdoor customer lead not found in your assigned records.")
    if not cust.phone or len(re.sub(r"\D", "", cust.phone)) < 10:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Customer does not have a valid 10-digit phone number for WhatsApp.")

    branch = db.query(Branch).filter(Branch.id == cust.branch_id).first()

    result = AiSensyService.send_outdoor_lead_whatsapp(
        customer_name=cust.customer_name,
        phone_number=cust.phone,
        branch_name=branch.name if branch else "Siri Samruddhi Gold Palace",
        employee_name=current_emp.full_name,
    )
    return {
        "success": result.get("success", False),
        "customer_id": cust.id,
        "customer_name": cust.customer_name,
        "phone": cust.phone,
        "result": result,
    }


# -------------------------------------------------------------------------
# Employee Self-Service: Pay Slips
# -------------------------------------------------------------------------
@router.get("/payslips", summary="Get issued pay slips for current employee")
def get_my_payslips(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    slips = (
        db.query(EmployeePaySlip)
        .filter(EmployeePaySlip.employee_id == current_emp.id)
        .order_by(EmployeePaySlip.year.desc(), EmployeePaySlip.id.desc())
        .all()
    )
    branch = db.query(Branch).filter(Branch.id == current_emp.branch_id).first()

    return [
        {
            "id": s.id,
            "branch_id": s.branch_id,
            "branch_name": branch.name if branch else "Showroom",
            "employee_id": s.employee_id,
            "employee_name": current_emp.full_name,
            "employee_code": current_emp.employee_code,
            "month": s.month,
            "year": s.year,
            "pay_period": s.pay_period or f"{s.month} {s.year}",
            "amount": s.amount or 0.0,
            "notes": s.notes or "",
            "file_url": s.file_url,
            "issued_date": s.issued_date.isoformat() if s.issued_date else "",
            "created_at": s.created_at.isoformat() if s.created_at else "",
        }
        for s in slips
    ]


# -------------------------------------------------------------------------
# Employee Self-Service: Leave Requests
# -------------------------------------------------------------------------
def _format_ist_timestamp(dt: Optional[datetime]) -> str:
    if not dt:
        return ""
    from datetime import timedelta, timezone as _tz
    ist_tz = _tz(timedelta(hours=5, minutes=30))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=_tz.utc)
    return dt.astimezone(ist_tz).strftime("%d %b %Y, %I:%M %p IST")


def _format_time_12h(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    for fmt in ("%H:%M", "%H:%M:%S", "%I:%M %p"):
        try:
            return datetime.strptime(val, fmt).strftime("%I:%M %p")
        except Exception:
            continue
    return val


@router.get("/leaves", summary="Get leave requests submitted by current employee")
def get_my_leaves(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    reqs = (
        db.query(EmployeeLeaveRequest)
        .filter(EmployeeLeaveRequest.employee_id == current_emp.id)
        .order_by(EmployeeLeaveRequest.created_at.desc())
        .all()
    )

    return [
        {
            "id": r.id,
            "branch_id": r.branch_id,
            "employee_id": r.employee_id,
            "employee_name": current_emp.full_name,
            "employee_code": current_emp.employee_code,
            "leave_type": r.leave_type,
            "subject": r.subject,
            "message": r.message,
            "from_date": r.from_date.isoformat() if r.from_date else "",
            "to_date": r.to_date.isoformat() if r.to_date else "",
            "days_count": r.days_count,
            "status": r.status,
            "reviewed_by_name": r.reviewed_by_name,
            "rejection_reason": r.rejection_reason,
            "created_at": r.created_at.isoformat() if r.created_at else "",
            "created_at_ist": _format_ist_timestamp(r.created_at),
            "updated_at": r.updated_at.isoformat() if r.updated_at else "",
        }
        for r in reqs
    ]


@router.post("/leaves", status_code=status.HTTP_201_CREATED, summary="Submit a new leave request")
def submit_my_leave_request(
    payload: dict = Body(...),
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    subject = (payload.get("subject") or "").strip()
    message = (payload.get("message") or payload.get("reason") or "").strip()
    if not message and subject:
        message = f"Leave application: {subject}"
    leave_duration_type = (payload.get("leave_duration_type") or "").strip()
    leave_type = (leave_duration_type or payload.get("leave_type") or "Casual Leave").strip()[:50]
    from_date_str = (payload.get("from_date") or "").strip()
    to_date_str = (payload.get("to_date") or "").strip()
    from_time_raw = (payload.get("from_time") or "").strip()
    to_time_raw = (payload.get("to_time") or "").strip()

    if not subject:
        raise HTTPException(status_code=400, detail="Leave subject is required.")
    if not message:
        raise HTTPException(status_code=400, detail="Leave reason / message is required.")
    if not from_date_str:
        raise HTTPException(status_code=400, detail="Leave start date (From Date) is required.")

    try:
        from_d = datetime.strptime(from_date_str[:10], "%Y-%m-%d").date()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid from_date format. Use YYYY-MM-DD.")

    is_partial = leave_duration_type.lower() in ("half day", "hourly leave")
    if is_partial:
        to_d = from_d
        if not from_time_raw or not to_time_raw:
            raise HTTPException(
                status_code=400,
                detail=f"From time and To time (IST) are required for {leave_duration_type}.",
            )
        t_start = _format_time_12h(from_time_raw)
        t_end = _format_time_12h(to_time_raw)
        timing_tag = f"[{leave_duration_type} | {t_start} - {t_end} IST]"
        if timing_tag not in message:
            message = f"{timing_tag} {message}"
        days_count = 1
    else:
        if to_date_str:
            try:
                to_d = datetime.strptime(to_date_str[:10], "%Y-%m-%d").date()
            except Exception:
                to_d = from_d
        else:
            to_d = from_d

        if to_d < from_d:
            raise HTTPException(status_code=400, detail="End date cannot be earlier than start date.")

        days_count = max(1, (to_d - from_d).days + 1)
        if payload.get("days_count"):
            try:
                days_count = int(payload.get("days_count"))
            except Exception:
                pass
        if leave_duration_type:
            timing_tag = f"[{leave_duration_type}]"
            if timing_tag not in message:
                message = f"{timing_tag} {message}"

    leave_req = EmployeeLeaveRequest(
        branch_id=current_emp.branch_id,
        employee_id=current_emp.id,
        leave_type=leave_type,
        subject=subject,
        message=message,
        from_date=from_d,
        to_date=to_d,
        days_count=days_count,
        status="PENDING",
    )
    db.add(leave_req)
    commit_or_rollback(db, "Failed to submit leave request.")
    db.refresh(leave_req)

    return {
        "id": leave_req.id,
        "employee_id": current_emp.id,
        "employee_name": current_emp.full_name,
        "leave_type": leave_req.leave_type,
        "subject": leave_req.subject,
        "from_date": leave_req.from_date.isoformat(),
        "to_date": leave_req.to_date.isoformat(),
        "days_count": leave_req.days_count,
        "status": leave_req.status,
        "created_at_ist": _format_ist_timestamp(leave_req.created_at),
        "message": "Leave request submitted successfully. It will be reviewed by your Branch Manager and HR.",
    }
