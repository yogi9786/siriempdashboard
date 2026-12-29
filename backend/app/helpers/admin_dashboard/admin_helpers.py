import csv
import io
import json
from typing import List, Optional, Any, Dict
from datetime import datetime, date, timedelta, timezone
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, desc, asc
from backend.app.core.database import get_db, engine, commit_or_rollback
from backend.app.core.security import get_password_hash
from backend.app.core.config import settings
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import (
    CustomerActivity,
    SchemeRecord,
    EmployeeFormMedia,
    GoogleReview,
    VideoReview,
    AttireRecord,
    EmployeeCallLog,
)
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.manager_dashboard.outdoor_marketing import (
    OutdoorMarketingArea,
    OutdoorMarketingDuty,
    OutdoorMarketingCustomer,
    OutdoorMarketingScheme,
    OutdoorMarketingActivity,
)
from backend.app.models.admin_dashboard.audit import AuditLog
from backend.app.schemas.shared.auth import LoginRequest, TokenResponse, ManagerProfile, MessageResponse
from backend.app.schemas.admin_dashboard.admin import (
    RefreshTokenRequest,
    AdminDashboardOverview,
    AdminBranchMetric,
    AdminActivityFeedItem,
    SparklineDay,
    AdminBranchSummary,
    AdminBranchDetail,
    AdminBranchUpdate,
    BranchManagerInfo,
    AdminManagerResponse,
    AdminManagerCreate,
    AdminManagerUpdate,
    AdminResetPasswordRequest,
    AdminEmployeeResponse,
    AdminEmployeeCreate,
    AdminEmployeeUpdate,
    AdminEmployeeReassignBranch,
    AdminEmployeePerformance,
    AdminCustomerSummary,
    AdminSchemeAnalytics,
    AdminGoogleReviewSummary,
    AdminAttireSummary,
    AdminReportResponse,
    AdminAuditLogItem,
    AdminAuditLogResponse,
    AdminSettingsResponse,
    AdminEmployeeDetailResponse,
)
from pydantic import BaseModel
from backend.app.services.shared.auth_service import AuthService
from backend.app.dependencies.auth import get_current_super_admin, SuperAdminIdentity

def utcnow():
    return datetime.now(timezone.utc)


def _format_clean_breakdown(breakdown_str: Optional[str], default_status: str = "Attended") -> str:
    """Safely format breakdown string into human-readable text, preventing raw JSON display."""
    if not breakdown_str or not breakdown_str.strip():
        return default_status
    text = breakdown_str.strip()
    if text.startswith("[") or text.startswith("{"):
        try:
            import json
            parsed = json.loads(text)
            if isinstance(parsed, list):
                names = []
                for item in parsed:
                    if isinstance(item, dict):
                        n = item.get("name") or item.get("customer_name")
                        st = item.get("status") or default_status
                        if n and n.strip():
                            names.append(f"{n.strip()} ({st})")
                        else:
                            names.append(st)
                if names:
                    return ", ".join(names[:3])
            elif isinstance(parsed, dict):
                n = parsed.get("name") or parsed.get("customer_name")
                st = parsed.get("status") or default_status
                return f"{n.strip()} ({st})" if n and n.strip() else st
        except Exception:
            return default_status
    if "{" in text or "[" in text:
        return default_status
    return text


def _get_cust_closed_count(c: CustomerActivity) -> int:
    closed_statuses = {"closed", "sold", "purchased", "sale"}
    if c.breakdown and c.breakdown.strip():
        text = c.breakdown.strip()
        if text.startswith("[") or text.startswith("{"):
            try:
                import json
                parsed = json.loads(text)
                if isinstance(parsed, list):
                    cnt = sum(
                        1
                        for item in parsed
                        if isinstance(item, dict)
                        and str(item.get("status") or "").strip().lower() in closed_statuses
                    )
                    if cnt > 0:
                        return cnt
                elif isinstance(parsed, dict):
                    if str(parsed.get("status") or "").strip().lower() in closed_statuses:
                        return c.customers_count or 1
            except Exception:
                pass
        else:
            parts = text.split("|")
            closed_parts = [
                p for p in parts
                if any(f": {st}" in p.lower() or p.strip().lower() == st for st in closed_statuses)
            ]
            if closed_parts:
                return len(closed_parts)
    return (c.customers_count or 1) if str(c.status or "").strip().lower() in closed_statuses else 0


