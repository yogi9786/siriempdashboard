from typing import List, Optional
from fastapi import APIRouter, Depends, Request, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.core.config import Settings
from backend.app.models.shared.branch import User, Branch
from backend.app.models.shared.employee import Employee
from backend.app.models.admin_dashboard.audit import AuditLog
from backend.app.schemas.shared.auth import (
    LoginRequest,
    TokenResponse,
    ManagerProfile,
    ChangePasswordRequest,
    UpdateProfileRequest,
    MessageResponse,
    BranchPublicResponse,
    ManagerPublicOption,
    EmployeePublicOption,
    HrPublicOption,
)
from backend.app.services.shared.auth_service import AuthService, sync_managers_from_env, get_live_env_settings
from backend.app.dependencies.auth import get_current_manager, get_current_employee, get_current_manager_or_hr

def get_env_branches_and_managers(db: Optional[Session] = None) -> List[BranchPublicResponse]:
    """
    Construct public branch and manager directory from server-side .env and database.
    Ensures manager IDs match actual database user records.
    """
    settings = get_live_env_settings()

    branches_data = [
        {
            "code": "YELAHANKA",
            "name": "Yelahanka",
            "city": "Bangalore",
            "address": "",
            "phone": "",
            "description": "Main Showroom Portal, Bangalore North",
            "is_active": True,
            "managers": [
                (settings.MANAGER_1_NAME, settings.MANAGER_1_USERNAME),
                (settings.MANAGER_2_NAME, settings.MANAGER_2_USERNAME),
                (settings.MANAGER_3_NAME, settings.MANAGER_3_USERNAME),
                (settings.MANAGER_4_NAME, settings.MANAGER_4_USERNAME),
                (settings.MANAGER_5_NAME, settings.MANAGER_5_USERNAME),
                (settings.MANAGER_6_NAME, settings.MANAGER_6_USERNAME),
            ],
        },
        {
            "code": "KOLAR",
            "name": "Kolar",
            "city": "Kolar",
            "address": "",
            "phone": "",
            "description": "Showroom Management Portal, Kolar District",
            "is_active": True,
            "managers": [
                (settings.KOLAR_MANAGER_1_NAME, settings.KOLAR_MANAGER_1_USERNAME),
                (settings.KOLAR_MANAGER_2_NAME, settings.KOLAR_MANAGER_2_USERNAME),
                (settings.KOLAR_MANAGER_3_NAME, settings.KOLAR_MANAGER_3_USERNAME),
                (settings.KOLAR_MANAGER_4_NAME, settings.KOLAR_MANAGER_4_USERNAME),
            ],
        },
        {
            "code": "UDUPI",
            "name": "Udupi",
            "city": "Udupi",
            "address": "",
            "phone": "",
            "description": "Showroom Management Portal, Coastal Karnataka",
            "is_active": True,
            "managers": [
                (settings.UDUPI_MANAGER_1_NAME, settings.UDUPI_MANAGER_1_USERNAME),
                (settings.UDUPI_MANAGER_2_NAME, settings.UDUPI_MANAGER_2_USERNAME),
            ],
        },
    ]

    # Pre-fetch existing branches and users from DB if session provided
    db_branches = {}
    db_users = {}
    if db:
        try:
            for b in db.query(Branch).all():
                db_branches[b.code.upper()] = b
            for u in db.query(User).all():
                db_users[u.username.strip().lower()] = u
        except Exception:
            pass

    results = []
    default_branch_id = 1
    for b in branches_data:
        b_code = b["code"].upper()
        real_branch = db_branches.get(b_code)
        branch_id = real_branch.id if real_branch else default_branch_id
        default_branch_id += 1

        mgr_options = []
        for idx, (m_name, m_user) in enumerate(b["managers"], start=1):
            if not m_user or not m_user.strip():
                continue
            clean_user = m_user.strip()
            clean_name = m_name.strip() if m_name else clean_user
            db_u = db_users.get(clean_user.lower())
            mgr_id = db_u.id if db_u else idx
            mgr_code = getattr(db_u, "manager_code", None) if db_u else None

            mgr_options.append(
                ManagerPublicOption(
                    id=mgr_id,
                    full_name=clean_name,
                    username=clean_user,
                    manager_code=mgr_code,
                    email=f"{clean_user.lower()}@sirisamruddhigold.com",
                    branch_id=branch_id,
                    branch_code=b_code,
                )
            )

        # Also include any active DB-registered Managers (e.g. added via HR Dashboard)
        if db and real_branch:
            seen_mgr_users = {m.username.strip().lower() for m in mgr_options if m.username}
            for db_u in db_users.values():
                if (
                    db_u.branch_id == real_branch.id
                    and (db_u.role or "").upper() == "MANAGER"
                    and db_u.is_active
                    and db_u.username.strip().lower() not in seen_mgr_users
                ):
                    seen_mgr_users.add(db_u.username.strip().lower())
                    mgr_options.append(
                        ManagerPublicOption(
                            id=db_u.id,
                            full_name=db_u.full_name,
                            username=db_u.username,
                            manager_code=getattr(db_u, "manager_code", None),
                            email=db_u.email or f"{db_u.username.strip().lower()}@sirisamruddhigold.com",
                            branch_id=branch_id,
                            branch_code=b_code,
                        )
                    )

        emp_options = []
        if db and real_branch:
            try:
                mgr_users = {m.username.strip().lower() for m in mgr_options if m.username}
                mgr_names = {m.full_name.strip().lower() for m in mgr_options if m.full_name}
                for m in mgr_options:
                    if getattr(m, "manager_code", None):
                        mgr_users.add(m.manager_code.strip().lower())
                db_emps = (
                    db.query(Employee)
                    .filter(Employee.branch_id == real_branch.id, Employee.status == "active")
                    .order_by(Employee.full_name.asc())
                    .all()
                )
                from backend.app.helpers.employee_sort import employee_code_sort_key
                db_emps.sort(key=employee_code_sort_key)
                for e in db_emps:
                    desig = (e.designation or "").lower()
                    code = (e.employee_code or "").strip().lower()
                    name_low = (e.full_name or "").strip().lower()
                    if code in mgr_users:
                        continue
                    if name_low in mgr_names and "manager" in desig:
                        continue
                    if "human resource" in desig or desig.strip() in ("hr", "hr manager"):
                        continue
                    emp_options.append(
                        EmployeePublicOption(
                            id=e.id,
                            full_name=e.full_name,
                            employee_code=e.employee_code,
                            username=e.employee_code,
                            designation=e.designation or "Sales Executive",
                            department=e.department or "Sales & Showroom Operations",
                            branch_id=branch_id,
                            branch_code=b_code,
                        )
                    )
            except Exception:
                pass

        results.append(
            BranchPublicResponse(
                id=branch_id,
                code=b_code,
                name=real_branch.name if real_branch else b["name"],
                city=real_branch.city if real_branch else b["city"],
                address=real_branch.address if real_branch else b["address"],
                phone=real_branch.phone if real_branch else b["phone"],
                description=real_branch.description if real_branch else b["description"],
                is_active=True,
                managers=mgr_options,
                employees=emp_options,
            )
        )
    return results


