import os
import csv
import io
import json
import uuid
from typing import List, Optional
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status, Response
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
import re
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.shared.branch import User, Branch
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity
from backend.app.schemas.shared.activity import CustomerApprovalAction
from backend.app.services.shared.aisensy_service import AiSensyService
from backend.app.models.manager_dashboard.outdoor_marketing import (
    OutdoorMarketingArea,
    OutdoorMarketingDuty,
    OutdoorMarketingCustomer,
    OutdoorMarketingScheme,
    OutdoorMarketingActivity,
)
from backend.app.schemas.manager_dashboard.outdoor_marketing import (
    OutdoorAreaCreate,
    OutdoorAreaUpdate,
    OutdoorAreaResponse,
    OutdoorCustomerDetail,
    OutdoorCustomerCreate,
    OutdoorCustomerUpdate,
    OutdoorCustomerResponse,
    OutdoorDutyAssignRequest,
    OutdoorDutyUpdate,
    OutdoorDutyResponse,
    OutdoorSchemeCreate,
    OutdoorSchemeUpdate,
    OutdoorSchemeResponse,
    OutdoorActivityCreate,
    OutdoorActivityResponse,
    OutdoorMarketingOverview,
)
from backend.app.schemas.shared.employee import EmployeeResponse
from backend.app.dependencies.auth import get_current_manager

def _sync_outdoor_customer_to_activity(customer: OutdoorMarketingCustomer, db: Session, approval_status: Optional[str] = None) -> Optional[CustomerActivity]:
    """Syncs an OutdoorMarketingCustomer record with CustomerActivity so it flows into Pending Approval and Customer Logs."""
    tag = f"[Outdoor Customer #{customer.id}]"
    activity = db.query(CustomerActivity).filter(
        CustomerActivity.branch_id == customer.branch_id,
        CustomerActivity.notes.like(f"%{tag}%")
    ).first()

    status_val = customer.status or "Outdoor Marketing"
    target_approval = approval_status
    if not target_approval:
        if activity:
            target_approval = activity.approval_status
        else:
            target_approval = "APPROVED" if customer.status in ("Approved", "Converted", "Closed") and customer.updated_by_manager else "PENDING"

    if getattr(customer, "scheme_reminder_date", None) and customer.scheme_reminder_date.day > 28:
        customer.scheme_reminder_date = customer.scheme_reminder_date.replace(day=28)

    breakdown_data = [{
        "id": 1,
        "name": customer.customer_name,
        "phone": customer.phone or "",
        "dob": str(customer.dob) if customer.dob else "",
        "anniversary": str(customer.anniversary_date) if customer.anniversary_date else "",
        "status": status_val,
        "is_outdoor": True,
        "area_name": customer.area_name or "",
        "has_scheme": bool(customer.scheme_name),
        "scheme_name": customer.scheme_name or "",
        "scheme_amount": getattr(customer, "scheme_amount", 0.0) or "",
        "scheme_notes": getattr(customer, "scheme_notes", "") or "",
        "scheme_reminder_date": str(customer.scheme_reminder_date) if getattr(customer, "scheme_reminder_date", None) else "",
        "note_notification_date": str(customer.note_notification_date) if getattr(customer, "note_notification_date", None) else "",
        "has_google_review": customer.has_google_review,
        "google_review_rating": customer.google_review_rating or 5,
        "google_review_text": customer.google_review_text or "",
        "google_review_screenshot": getattr(customer, "google_review_screenshot", None) or "",
        "has_video_review": getattr(customer, "has_video_review", False) or False,
        "video_review_title": getattr(customer, "video_review_title", None) or "",
        "video_review_url": getattr(customer, "video_review_url", None) or "",
        "video_review_proof": getattr(customer, "video_review_proof", None) or "",
        "has_customer_feedback": getattr(customer, "has_customer_feedback", False) or False,
        "feedback_rating": getattr(customer, "feedback_rating", 5) or 5,
        "feedback_text": getattr(customer, "feedback_text", None) or "",
        "customer_feedback_proof": getattr(customer, "customer_feedback_proof", None) or "",
        "photo_url": customer.photo_url or "",
        "notes": customer.notes or "",
    }]

    clean_notes = (customer.notes or "").replace(tag, "").strip()
    note_time = (getattr(customer, "note_notification_time", None) or "").strip()
    note_time_str = f" {note_time}" if note_time else ""
    note_rem_tag = f" [Note Reminder: {customer.note_notification_date}{note_time_str}]" if getattr(customer, "note_notification_date", None) else ""
    full_notes = f"[Outdoor Marketing - Area: {customer.area_name or 'Field'}]{note_rem_tag} {tag}\n{clean_notes}".strip()

    if not activity:
        activity = CustomerActivity(
            branch_id=customer.branch_id,
            employee_id=customer.marketing_employee_id,
            customer_name=customer.customer_name,
            phone_number=customer.phone or "",
            dob=customer.dob,
            anniversary=customer.anniversary_date,
            customers_count=1,
            breakdown=json.dumps(breakdown_data),
            activity_date=customer.date or date.today(),
            status="Outdoor Marketing",
            approval_status=target_approval,
            created_by_role="EMPLOYEE" if not customer.updated_by_manager else "MANAGER",
            created_by_id=customer.marketing_employee_id if not customer.updated_by_manager else None,
            notes=full_notes,
        )
        db.add(activity)
    else:
        activity.employee_id = customer.marketing_employee_id
        activity.customer_name = customer.customer_name
        activity.phone_number = customer.phone or ""
        activity.dob = customer.dob
        activity.anniversary = customer.anniversary_date
        activity.breakdown = json.dumps(breakdown_data)
        activity.activity_date = customer.date or date.today()
        if target_approval:
            activity.approval_status = target_approval
        activity.notes = full_notes

    try:
        db.flush()
        from backend.app.routers.manager_dashboard.customers import _sync_activity_subrecords
        _sync_activity_subrecords(activity, db)
    except Exception:
        pass

    return activity


def format_duty_response(d: OutdoorMarketingDuty) -> OutdoorDutyResponse:
    emp = d.employee
    cust_responses = []
    for c in d.customers:
        cust_responses.append(
            OutdoorCustomerResponse(
                id=c.id,
                branch_id=c.branch_id,
                marketing_employee_id=c.marketing_employee_id,
                marketing_employee_name=emp.full_name if emp else None,
                duty_id=c.duty_id,
                customer_name=c.customer_name,
                phone=c.phone,
                dob=c.dob,
                anniversary_date=c.anniversary_date,
                follow_up_date=c.follow_up_date,
                photo_url=c.photo_url,
                area_name=c.area_name,
                scheme_name=c.scheme_name,
                date=c.date,
                is_converted=c.is_converted,
                has_google_review=c.has_google_review or False,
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
                status=c.status,
                interested_in=getattr(c, "interested_in", None),
                notes=c.notes,
                note_notification_date=getattr(c, "note_notification_date", None),
                updated_by_manager=getattr(c, "updated_by_manager", False) or False,
                created_at=c.created_at,
                updated_at=c.updated_at,
            )
        )

    # Parse photo_urls
    p_urls = []
    if d.photo_urls:
        try:
            parsed = json.loads(d.photo_urls)
            if isinstance(parsed, list):
                p_urls = [str(x) for x in parsed if x]
        except Exception:
            p_urls = [p.strip() for p in d.photo_urls.split(",") if p.strip()]

    if not p_urls and d.photo_url:
        p_urls = [d.photo_url]

    return OutdoorDutyResponse(
        id=d.id,
        branch_id=d.branch_id,
        employee_id=d.employee_id,
        employee_name=emp.full_name if emp else None,
        employee_code=emp.employee_code if emp else None,
        designation=emp.designation if emp else None,
        department=emp.department if emp else None,
        date=d.date,
        area=d.area,
        scheme_name=d.scheme_name,
        customers_attended_count=d.customers_attended_count,
        converted_customers_count=d.converted_customers_count,
        google_ratings_count=d.google_ratings_count,
        photo_url=d.photo_url or (p_urls[0] if p_urls else None),
        photo_urls=p_urls,
        notes=d.notes,
        status=d.status,
        customers=cust_responses,
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


