import os
import uuid
from typing import List, Optional
from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import GoogleReview
from backend.app.schemas.shared.activity import (
    GoogleReviewCreate,
    GoogleReviewUpdate,
    GoogleReviewResponse,
    ReviewStatusUpdate,
)
from backend.app.dependencies.auth import get_current_manager

def _build_review_response(r: GoogleReview) -> GoogleReviewResponse:
    emp_name = r.employee.full_name if r.employee else None
    return GoogleReviewResponse(
        id=r.id,
        branch_id=r.branch_id,
        employee_id=r.employee_id,
        employee_name=emp_name,
        customers_count=getattr(r, "customers_count", 1) or 1,
        customer_name=r.customer_name or "Google Customer",
        review_date=r.review_date,
        rating=r.rating,
        review_text=r.review_text,
        notes=r.notes,
        screenshot_url=r.screenshot_url,
        status=r.status,
        rejection_reason=getattr(r, "rejection_reason", None),
        reviewed_by_id=getattr(r, "reviewed_by_id", None),
        reviewed_at=getattr(r, "reviewed_at", None),
        submitted_by_role=getattr(r, "submitted_by_role", "EMPLOYEE") or "EMPLOYEE",
        points=r.points,
        created_at=r.created_at,
        updated_at=getattr(r, "updated_at", r.created_at),
    )


