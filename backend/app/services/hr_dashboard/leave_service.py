import json
from datetime import datetime, timezone
from typing import Dict, List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import commit_or_rollback
from backend.app.models.shared.branch import Branch, User
from backend.app.models.hr_dashboard.hr import EmployeeLeaveRequest


def list_leave_assignees(db: Session) -> List[Dict]:
    """Return all valid leave assignment targets: Admin, HR, and all active Managers."""
    assignees: List[Dict] = [
        {
            "role": "ADMIN",
            "user_id": None,
            "name": "Admin",
            "label": "Admin (Super Admin)",
        }
    ]

    branches_map = {b.id: b.name for b in db.query(Branch).all()}
    users = (
        db.query(User)
        .filter(User.is_active == True, User.role.in_(["HR", "MANAGER"]))
        .order_by(User.role.asc(), User.full_name.asc())
        .all()
    )

    hr_added = False
    for u in users:
        role_u = (u.role or "").upper()
        if role_u == "HR":
            hr_added = True
            assignees.append(
                {
                    "role": "HR",
                    "user_id": u.id,
                    "name": u.full_name or "HR",
                    "label": f"HR ({u.full_name or u.username})",
                }
            )
        elif role_u == "MANAGER":
            b_name = branches_map.get(u.branch_id, "Showroom")
            assignees.append(
                {
                    "role": "MANAGER",
                    "user_id": u.id,
                    "branch_id": u.branch_id,
                    "name": u.full_name,
                    "label": f"Manager: {u.full_name} ({b_name})",
                }
            )

    if not hr_added:
        assignees.insert(
            1,
            {
                "role": "HR",
                "user_id": None,
                "name": getattr(settings, "HR_NAME", "HR") or "HR",
                "label": f"HR ({getattr(settings, 'HR_NAME', 'HR') or 'HR'})",
            },
        )

    return assignees


def assign_leave_request(
    db: Session,
    req: EmployeeLeaveRequest,
    target_role: str,
    target_user_id: Optional[int],
    actor_role: str,
    actor_user_id: Optional[int],
    actor_label: str,
) -> EmployeeLeaveRequest:
    """Assign a pending leave request to Admin, HR, or a specific Manager."""
    if req.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending leave requests can be assigned.",
        )

    # If already assigned, only the current assignee can reassign it
    if req.assigned_to_role:
        is_current_assignee = False
        if actor_role == "ADMIN" and req.assigned_to_role == "ADMIN":
            is_current_assignee = True
        elif actor_role == "HR" and req.assigned_to_role == "HR" and (
            req.assigned_to_user_id is None or req.assigned_to_user_id == actor_user_id
        ):
            is_current_assignee = True
        elif actor_role == "MANAGER" and req.assigned_to_role == "MANAGER" and req.assigned_to_user_id == actor_user_id:
            is_current_assignee = True
        if not is_current_assignee:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This leave request is already assigned to {req.assigned_to_name}. Only the assigned person can act on it.",
            )

    role_norm = (target_role or "").strip().upper()
    if role_norm not in ("ADMIN", "HR", "MANAGER"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_role must be ADMIN, HR, or MANAGER.",
        )

    resolved_name = "Admin"
    resolved_user_id: Optional[int] = None

    if role_norm == "ADMIN":
        resolved_name = "Admin"
        resolved_user_id = None
    elif role_norm == "HR":
        if target_user_id:
            hr_user = db.query(User).filter(User.id == target_user_id, User.role == "HR").first()
            if not hr_user:
                raise HTTPException(status_code=404, detail="Selected HR user not found.")
            resolved_user_id = hr_user.id
            resolved_name = f"HR ({hr_user.full_name or hr_user.username})"
        else:
            resolved_name = f"HR ({getattr(settings, 'HR_NAME', 'HR') or 'HR'})"
            resolved_user_id = None
    elif role_norm == "MANAGER":
        if not target_user_id:
            raise HTTPException(status_code=400, detail="Please select a manager to assign this leave request.")
        mgr = db.query(User).filter(User.id == target_user_id, User.role == "MANAGER", User.is_active == True).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Selected manager not found.")
        if req.branch_id and mgr.branch_id != req.branch_id:
            raise HTTPException(
                status_code=400,
                detail="Leave requests can only be assigned to a manager of the employee's branch.",
            )
        branch = db.query(Branch).filter(Branch.id == mgr.branch_id).first()
        resolved_user_id = mgr.id
        resolved_name = f"Manager: {mgr.full_name} ({branch.name if branch else 'Showroom'})"

    now_utc = datetime.now(timezone.utc)
    req.assigned_to_role = role_norm
    req.assigned_to_user_id = resolved_user_id
    req.assigned_to_name = resolved_name
    req.assigned_by_name = actor_label
    req.assigned_at = now_utc
    req.updated_at = now_utc

    try:
        hist = json.loads(req.assignment_history) if getattr(req, "assignment_history", None) else []
        if not isinstance(hist, list):
            hist = []
    except Exception:
        hist = []
    hist.append({"from": actor_label, "to": resolved_name, "at": now_utc.isoformat()})
    req.assignment_history = json.dumps(hist)

    commit_or_rollback(db, "Failed to assign leave request.")
    db.refresh(req)
    return req


def ensure_can_review_leave(
    req: EmployeeLeaveRequest,
    actor_role: str,
    actor_user_id: Optional[int],
) -> None:
    """Enforce that if a leave request is assigned, ONLY the assigned person can approve or reject it."""
    if not req.assigned_to_role:
        return
    if actor_role == "ADMIN" and req.assigned_to_role == "ADMIN":
        return
    if actor_role == "HR" and req.assigned_to_role == "HR" and (
        req.assigned_to_user_id is None or req.assigned_to_user_id == actor_user_id
    ):
        return
    if actor_role == "MANAGER" and req.assigned_to_role == "MANAGER" and req.assigned_to_user_id == actor_user_id:
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"This leave request is assigned to {req.assigned_to_name}. Only they can approve or reject it.",
    )


def assign_customer_activity(
    db: Session,
    record,
    target_role: str,
    target_user_id: Optional[int],
    actor_role: str,
    actor_user_id: Optional[int],
    actor_label: str,
):
    """Assign a pending customer activity log to Admin, HR, or a specific Manager."""
    if (getattr(record, "approval_status", "PENDING") or "PENDING").upper() != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only pending customer activities can be assigned.",
        )

    eff_role = getattr(record, "assigned_to_role", None) or (
        "ADMIN" if getattr(record, "assigned_to_admin", False) else None
    )
    eff_name = getattr(record, "assigned_to_name", None) or ("Admin" if eff_role == "ADMIN" else None)

    if eff_role:
        is_current_assignee = False
        if actor_role == "ADMIN" and eff_role == "ADMIN":
            is_current_assignee = True
        elif actor_role == "HR" and eff_role == "HR" and (
            getattr(record, "assigned_to_user_id", None) is None or record.assigned_to_user_id == actor_user_id
        ):
            is_current_assignee = True
        elif actor_role == "MANAGER" and eff_role == "MANAGER" and getattr(record, "assigned_to_user_id", None) == actor_user_id:
            is_current_assignee = True
        if not is_current_assignee:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This customer log is already assigned to {eff_name}. Only the assigned person can act on it.",
            )

    role_norm = (target_role or "").strip().upper()
    if role_norm not in ("ADMIN", "MANAGER"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Customer logs can only be assigned to ADMIN or MANAGER.",
        )

    resolved_name = "Admin"
    resolved_user_id: Optional[int] = None

    if role_norm == "ADMIN":
        resolved_name = "Admin"
        resolved_user_id = None
    elif role_norm == "HR":
        if target_user_id:
            hr_user = db.query(User).filter(User.id == target_user_id, User.role == "HR").first()
            if not hr_user:
                raise HTTPException(status_code=404, detail="Selected HR user not found.")
            resolved_user_id = hr_user.id
            resolved_name = f"HR ({hr_user.full_name or hr_user.username})"
        else:
            resolved_name = f"HR ({getattr(settings, 'HR_NAME', 'HR') or 'HR'})"
            resolved_user_id = None
    elif role_norm == "MANAGER":
        if not target_user_id:
            raise HTTPException(status_code=400, detail="Please select a manager to assign this customer log.")
        mgr = db.query(User).filter(User.id == target_user_id, User.role == "MANAGER", User.is_active == True).first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Selected manager not found.")
        branch = db.query(Branch).filter(Branch.id == mgr.branch_id).first()
        resolved_user_id = mgr.id
        resolved_name = f"Manager: {mgr.full_name} ({branch.name if branch else 'Showroom'})"

    now_utc = datetime.now(timezone.utc)
    record.assigned_to_role = role_norm
    record.assigned_to_user_id = resolved_user_id
    record.assigned_to_name = resolved_name
    record.assigned_by_name = actor_label
    record.assigned_at = now_utc
    record.assigned_to_admin = (role_norm == "ADMIN")
    record.assigned_to_admin_by = actor_label if role_norm == "ADMIN" else None
    record.assigned_to_admin_at = now_utc if role_norm == "ADMIN" else None
    record.updated_at = now_utc

    try:
        hist = json.loads(record.assignment_history) if getattr(record, "assignment_history", None) else []
        if not isinstance(hist, list):
            hist = []
    except Exception:
        hist = []
    hist.append({"from": actor_label, "to": resolved_name, "at": now_utc.isoformat()})
    record.assignment_history = json.dumps(hist)

    commit_or_rollback(db, "Failed to assign customer activity.")
    db.refresh(record)
    return record


def ensure_can_review_activity(
    record,
    actor_role: str,
    actor_user_id: Optional[int],
) -> None:
    """Enforce that if a customer activity is assigned, ONLY the assigned person can act on it."""
    eff_role = getattr(record, "assigned_to_role", None) or (
        "ADMIN" if getattr(record, "assigned_to_admin", False) else None
    )
    if not eff_role:
        return
    if actor_role == "ADMIN" and eff_role == "ADMIN":
        return
    if actor_role == "HR" and eff_role == "HR" and (
        getattr(record, "assigned_to_user_id", None) is None or record.assigned_to_user_id == actor_user_id
    ):
        return
    if actor_role == "MANAGER" and eff_role == "MANAGER" and getattr(record, "assigned_to_user_id", None) == actor_user_id:
        return

    eff_name = getattr(record, "assigned_to_name", None) or ("Admin" if eff_role == "ADMIN" else eff_role)
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"This customer log is assigned to {eff_name}. Only they can approve or act on it.",
    )
