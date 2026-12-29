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
from backend.app.models.shared.activity import VideoReview
from backend.app.schemas.shared.activity import (
    VideoReviewCreate,
    VideoReviewUpdate,
    VideoReviewResponse,
    ReviewStatusUpdate,
)
from backend.app.dependencies.auth import get_current_manager

def _build_video_review_response(r: VideoReview) -> VideoReviewResponse:
    emp_name = r.employee.full_name if r.employee else None
    return VideoReviewResponse(
        id=r.id,
        branch_id=r.branch_id,
        employee_id=r.employee_id,
        employee_name=emp_name,
        customer_name=r.customer_name or "Video Customer",
        videos_count=getattr(r, "videos_count", 1) or 1,
        video_title=r.video_title,
        video_url=r.video_url,
        review_date=r.review_date,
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


