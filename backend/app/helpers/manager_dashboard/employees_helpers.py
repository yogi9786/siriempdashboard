from typing import List, Optional
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.models.shared.branch import User, Branch
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity, SchemeRecord, EmployeeFormMedia, AttireRecord, GoogleReview, EmployeeCallLog
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.schemas.shared.employee import (
    EmployeeCreate,
    EmployeeUpdate,
    EmployeeResponse,
    EmployeeDetailResponse,
    EmployeeCallLogCreate,
    EmployeeCallLogUpdate,
    EmployeeCallLogResponse,
)
from backend.app.dependencies.auth import get_current_manager

def get_manager_exclusions(db: Session):
    """Returns manager names, usernames, and codes to exclude pure manager accounts from employee rosters."""
    manager_users = db.query(User).filter(User.role == "MANAGER").all()
    manager_names = {u.full_name.strip().lower() for u in manager_users if u.full_name}
    manager_usernames = {u.username.strip().lower() for u in manager_users if u.username}
    manager_codes = {getattr(u, "manager_code", "").strip().lower() for u in manager_users if getattr(u, "manager_code", None)}
    known_manager_names = {
        "adarsha", "dileep h e", "basavaraj baraddi", "manjunath p s",
        "vijay sarathy", "pradeep kumar b n", "aslam pasha a",
        "siva r", "sandeepa", "prithviraj", "prithviraju b v", "shivakumar m k", "shivakumar"
    }
    manager_names.update(known_manager_names)
    return manager_names, manager_usernames, manager_codes


def is_manager_staff(emp: Employee, manager_names: set, manager_usernames: set, manager_codes: set) -> bool:
    desig = (emp.designation or "").lower()
    if "manager" in desig:
        return True
    code = (emp.employee_code or "").strip().lower()
    if code in manager_codes or code in manager_usernames:
        return True
    # Only exclude by name when there isn't an explicit non-manager showroom employee badge
    name = (emp.full_name or "").strip().lower()
    if name in manager_names and not code.startswith("emp-"):
        return True
    return False


