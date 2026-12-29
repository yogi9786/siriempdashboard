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
)
from backend.app.services.shared.aisensy_service import AiSensyService
from backend.app.dependencies.auth import get_current_manager

logger = logging.getLogger('customers_helpers')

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
                from backend.app.services.shared.feedback_form_service import schedule_feedback_links_for_activity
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
            from backend.app.services.shared.stock_service import StockService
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
                    from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingCustomer, OutdoorMarketingDuty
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
            from backend.app.services.shared.stock_service import StockService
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
    if update_data.has_report is not None:
        record.has_report = bool(update_data.has_report)
        if not record.has_report:
            record.report_description = None
            record.report_images = None
            record.report_followup_date = None
    if update_data.report_description is not None:
        record.report_description = update_data.report_description.strip() or None
    if update_data.report_images is not None:
        clean_imgs = [str(u).strip() for u in update_data.report_images if str(u).strip()]
        record.report_images = json.dumps(clean_imgs) if clean_imgs else None
    if update_data.report_followup_date is not None:
        record.report_followup_date = update_data.report_followup_date
    if update_data.report_followup_status is not None:
        record.report_followup_status = update_data.report_followup_status.strip() or "Pending"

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
        has_report=bool(getattr(record, 'has_report', False)),
        report_description=getattr(record, 'report_description', None),
        report_images=(
            json.loads(record.report_images)
            if getattr(record, 'report_images', None)
            else []
        ),
        report_followup_date=getattr(record, 'report_followup_date', None),
        report_followup_status=getattr(record, 'report_followup_status', None) or "Pending",
        report_followup_note=getattr(record, 'report_followup_note', None),
        report_followup_by=getattr(record, 'report_followup_by', None),
        report_followup_at=getattr(record, 'report_followup_at', None),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


