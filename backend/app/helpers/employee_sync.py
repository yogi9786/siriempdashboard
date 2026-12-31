from typing import Optional
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.cache import cache
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee


def sync_employee_updates(
    db: Session,
    emp: Employee,
    prev_branch_id: Optional[int] = None,
    prev_full_name: Optional[str] = None,
) -> None:
    """Invalidate branch/activity caches and keep any linked Manager User row in sync."""
    lookup_name = (prev_full_name or emp.full_name or "").strip().lower()
    if lookup_name:
        mgr_user = (
            db.query(User)
            .filter(
                User.role == "MANAGER",
                func.lower(User.full_name) == lookup_name,
            )
            .first()
        )
        if mgr_user:
            mgr_user.full_name = emp.full_name
            mgr_user.branch_id = emp.branch_id
            mgr_user.is_active = (emp.status or "active").lower() == "active"
            db.commit()

    cache.invalidate_branch(emp.branch_id)
    if prev_branch_id and prev_branch_id != emp.branch_id:
        cache.invalidate_branch(prev_branch_id)
    cache.invalidate_activity_scopes(branch_id=emp.branch_id, employee_id=emp.id)
