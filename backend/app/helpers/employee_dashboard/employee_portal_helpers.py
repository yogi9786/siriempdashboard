import os
import re
import uuid
import logging
from typing import List, Optional
from datetime import date, datetime, timezone, timedelta
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status, Body
from sqlalchemy.orm import Session
import json
from sqlalchemy import or_, func, case
from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingDuty, OutdoorMarketingCustomer
from backend.app.schemas.manager_dashboard.outdoor_marketing import OutdoorDutyResponse, OutdoorDutyUpdate
from backend.app.routers.manager_dashboard.outdoor_marketing import format_duty_response, _sync_outdoor_customer_to_activity
from backend.app.core.config import settings
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity, EmployeeCallLog, GoogleReview, VideoReview, SchemeRecord, AttireRecord, SchemePaymentReminder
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

def _build_emp_activity_response(
    record: CustomerActivity,
    emp: Employee,
    mgr_map: Optional[dict] = None,
) -> CustomerActivityResponse:
    b_name = emp.branch.name if emp.branch else None
    b_code = emp.branch.code if emp.branch else None

    reviewed_name = None
    rev_id = getattr(record, "reviewed_by_id", None)
    if rev_id and mgr_map and rev_id in mgr_map:
        reviewed_name = mgr_map[rev_id]
    elif rev_id:
        reviewed_name = "Showroom Manager"
    elif getattr(record, "approval_status", "") in ["APPROVED", "REJECTED"]:
        c_role = getattr(record, "created_by_role", "")
        c_id = getattr(record, "created_by_id", None)
        if c_role == "MANAGER" and c_id and mgr_map and c_id in mgr_map:
            reviewed_name = mgr_map[c_id]
        else:
            reviewed_name = "Showroom Manager"

    return CustomerActivityResponse(
        id=record.id,
        branch_id=record.branch_id,
        branch_code=b_code,
        branch_name=b_name,
        employee_id=record.employee_id,
        employee_name=emp.full_name,
        employee_code=emp.employee_code,
        customers_count=getattr(record, "customers_count", 1) or 1,
        breakdown=getattr(record, "breakdown", None),
        customer_name=record.customer_name or "Customer Interaction",
        phone_number=record.phone_number or "",
        whatsapp_number=getattr(record, "whatsapp_number", "") or "",
        visit_source=getattr(record, "visit_source", None),
        visit_source_note=getattr(record, "visit_source_note", None),
        dob=getattr(record, "dob", None),
        anniversary=getattr(record, "anniversary", None),
        product_value=getattr(record, "product_value", 0.0) or 0.0,
        activity_date=record.activity_date,
        status=record.status,
        approval_status=getattr(record, "approval_status", "PENDING") or "PENDING",
        created_by_role=getattr(record, "created_by_role", "EMPLOYEE") or "EMPLOYEE",
        created_by_id=getattr(record, "created_by_id", emp.id),
        rejection_reason=getattr(record, "rejection_reason", None),
        reviewed_by_id=getattr(record, "reviewed_by_id", None),
        reviewed_at=getattr(record, "reviewed_at", None),
        reviewed_by_name=reviewed_name,
        notes=record.notes,
        supported_by_type=getattr(record, "supported_by_type", None),
        supported_by_note=getattr(record, "supported_by_note", None),
        referred_to_other_counter=bool(getattr(record, "referred_to_other_counter", False)),
        referred_counter_note=getattr(record, "referred_counter_note", None),
        is_random_visit=bool(getattr(record, "is_random_visit", False)),
        assigned_to_admin=bool(getattr(record, "assigned_to_admin", False)),
        assigned_to_admin_by=getattr(record, "assigned_to_admin_by", None),
        assigned_to_admin_at=getattr(record, "assigned_to_admin_at", None),
        has_report=bool(getattr(record, "has_report", False)),
        report_description=getattr(record, "report_description", None),
        report_images=(
            json.loads(record.report_images)
            if getattr(record, "report_images", None)
            else []
        ),
        report_followup_date=getattr(record, "report_followup_date", None),
        report_followup_status=getattr(record, "report_followup_status", None) or "Pending",
        report_followup_note=getattr(record, "report_followup_note", None),
        report_followup_by=getattr(record, "report_followup_by", None),
        report_followup_at=getattr(record, "report_followup_at", None),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


