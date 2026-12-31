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
from backend.app.helpers.shared.auth_helpers import (
    get_env_branches_and_managers,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


@router.get("/branches", response_model=List[BranchPublicResponse], summary="List all showroom branches with their manager names from .env")
def get_branches(db: Session = Depends(get_db)):
    """Fetch all showroom branches and their respective managers directly from live .env & DB."""
    return get_env_branches_and_managers(db)


@router.get("/branches/{branch_code}/managers", response_model=List[ManagerPublicOption], summary="List managers for a specific branch directly from .env")
def get_branch_managers(branch_code: str, db: Session = Depends(get_db)):
    """Instantly return managers configured for the specified branch code."""
    all_branches = get_env_branches_and_managers(db)
    target_code = branch_code.strip().upper()
    for b in all_branches:
        if b.code == target_code:
            return b.managers

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Branch code '{branch_code}' not found in configuration.",
    )


@router.get("/branches/{branch_code}/employees", response_model=List[EmployeePublicOption], summary="List active showroom employees for a specific branch")
def get_branch_employees(branch_code: str, db: Session = Depends(get_db)):
    """Instantly return active showroom employees for the specified branch, strictly excluding Showroom Managers."""
    clean_code = branch_code.strip().upper()
    branch = (
        db.query(Branch)
        .filter(
            or_(
                func.upper(Branch.code) == clean_code,
                func.upper(Branch.name) == clean_code,
            )
        )
        .first()
    )
    if not branch:
        branch_id_map = {"YELAHANKA": 1, "KOLAR": 2, "UDUPI": 3}
        if clean_code in branch_id_map:
            branch = db.query(Branch).filter(Branch.id == branch_id_map[clean_code]).first()

    if not branch:
        branch = db.query(Branch).first()

    if not branch:
        return []

    # Gather manager usernames, names, and codes to strictly filter out Showroom Managers & HR
    manager_codes = set()
    manager_names = set()
    for m in db.query(User).filter(User.branch_id == branch.id, User.role == "MANAGER", User.is_active == True).all():
        if m.username:
            manager_codes.add(m.username.strip().lower())
        if getattr(m, "manager_code", None):
            manager_codes.add(m.manager_code.strip().lower())
        if m.full_name:
            manager_names.add(m.full_name.strip().lower())

    all_branches = get_env_branches_and_managers(db)
    for b in all_branches:
        if b.code == clean_code:
            for m in b.managers:
                if m.username:
                    manager_codes.add(m.username.strip().lower())
                if getattr(m, "manager_code", None):
                    manager_codes.add(m.manager_code.strip().lower())
                if m.full_name:
                    manager_names.add(m.full_name.strip().lower())

    employees = (
        db.query(Employee)
        .filter(Employee.branch_id == branch.id, Employee.status == "active")
        .order_by(Employee.full_name.asc())
        .all()
    )

    non_manager_employees = []
    for e in employees:
        desig = (e.designation or "").lower()
        code = (e.employee_code or "").strip().lower()
        name_low = (e.full_name or "").strip().lower()
        # Exclude actual Showroom Managers (with Manager User account) and HR; allow Accountants, Counter/Asst Managers, etc.
        if code in manager_codes:
            continue
        if name_low in manager_names and "manager" in desig:
            continue
        if "human resource" in desig or desig.strip() in ("hr", "hr manager"):
            continue
        non_manager_employees.append(e)

    from backend.app.helpers.employee_sort import employee_code_sort_key
    non_manager_employees.sort(key=employee_code_sort_key)

    return [
        EmployeePublicOption(
            id=e.id,
            full_name=e.full_name,
            employee_code=e.employee_code,
            username=e.employee_code,
            designation=e.designation or "Sales Executive",
            department=e.department or "Sales & Showroom Operations",
            branch_id=branch.id,
            branch_code=branch.code,
        )
        for e in non_manager_employees
    ]


@router.post("/employee/login", response_model=TokenResponse, summary="Authenticate showroom employee via credentials configured in .env")
def employee_login(login_data: LoginRequest, request: Request, db: Session = Depends(get_db)):
    auth_service = AuthService(db)
    client_ip = request.client.host if request.client else None
    return auth_service.authenticate_employee(login_data, ip_address=client_ip)


@router.get("/employee/me", response_model=EmployeePublicOption, summary="Get current logged in employee profile")
def get_employee_me(current_employee: Employee = Depends(get_current_employee), db: Session = Depends(get_db)):
    branch = db.query(Branch).filter(Branch.id == current_employee.branch_id).first()
    return EmployeePublicOption(
        id=current_employee.id,
        full_name=current_employee.full_name,
        employee_code=current_employee.employee_code,
        username=current_employee.employee_code,
        designation=current_employee.designation or "Sales Executive",
        department=current_employee.department or "Sales & Showroom Operations",
        branch_id=current_employee.branch_id,
        branch_code=branch.code if branch else "SHOWROOM",
    )


@router.get("/hr-accounts", response_model=List[HrPublicOption], summary="List active HR accounts configured from .env and database")
def get_hr_accounts(db: Session = Depends(get_db)):
    """Return all active HR administrator accounts from live .env and DB."""
    settings = get_live_env_settings()
    env_username = (settings.HR_USERNAME or "hr_admin").strip().strip('"').strip("'") or "hr_admin"
    env_name = (settings.HR_NAME or "HR Manager").strip().strip('"').strip("'") or "HR Manager"
    env_email = f"{env_username.lower()}@sirisamruddhigold.com"

    options: List[HrPublicOption] = []
    seen = set()

    try:
        db_hrs = (
            db.query(User)
            .filter(func.upper(User.role) == "HR", User.is_active == True)
            .order_by(User.id.asc())
            .all()
        )
        for u in db_hrs:
            uname = (u.username or "").strip()
            if not uname or uname.lower() in seen:
                continue
            seen.add(uname.lower())
            options.append(
                HrPublicOption(
                    id=u.id,
                    full_name=u.full_name or uname,
                    username=uname,
                    email=u.email or f"{uname.lower()}@sirisamruddhigold.com",
                    branch_id=u.branch_id or 1,
                    branch_code="ALL",
                )
            )
    except Exception:
        pass

    if env_username.lower() not in seen:
        options.insert(
            0,
            HrPublicOption(
                id=0,
                full_name=env_name,
                username=env_username,
                email=env_email,
                branch_id=1,
                branch_code="ALL",
            ),
        )

    return options


@router.post("/hr/login", response_model=TokenResponse, summary="Authenticate HR administrator via credentials configured in .env or database")
def hr_login(login_data: LoginRequest, request: Request, db: Session = Depends(get_db)):
    auth_service = AuthService(db)
    client_ip = request.client.host if request.client else None
    return auth_service.authenticate_manager(login_data, ip_address=client_ip)


@router.post("/login", response_model=TokenResponse, summary="Authenticate manager via username and password with security protection")
def login(login_data: LoginRequest, request: Request, db: Session = Depends(get_db)):
    auth_service = AuthService(db)
    client_ip = request.client.host if request.client else None
    return auth_service.authenticate_manager(login_data, ip_address=client_ip)


@router.get("/me", summary="Get current logged in manager or HR profile")
def get_me(current_user: User = Depends(get_current_manager_or_hr), db: Session = Depends(get_db)):
    if (current_user.role or "").upper() == "HR":
        branch = db.query(Branch).filter(Branch.id == current_user.branch_id).first() if current_user.branch_id else None
        return {
            "id": current_user.id,
            "username": current_user.username,
            "full_name": current_user.full_name,
            "email": current_user.email or f"{current_user.username.lower()}@sirisamruddhigold.com",
            "role": "HR",
            "branch_id": current_user.branch_id or 1,
            "branch_code": branch.code if branch else "ALL",
            "branch_name": branch.name if branch else "All Showrooms",
            "manager_code": None,
            "is_active": current_user.is_active,
        }
    auth_service = AuthService(db)
    return auth_service.get_manager_profile(current_user.id, current_user.branch_id)


@router.post("/change-password", response_model=MessageResponse, summary="Manager self-service change password")
def change_password(
    pwd_data: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    """
    Allow logged in showroom managers to change their password themselves.
    """
    auth_service = AuthService(db)
    client_ip = request.client.host if request.client else None
    res = auth_service.change_manager_password(
        user_id=current_user.id,
        current_password=pwd_data.current_password,
        new_password=pwd_data.new_password,
        ip_address=client_ip,
    )
    return MessageResponse(message=res["message"], success=True)


@router.put("/profile", response_model=ManagerProfile, summary="Update manager profile info")
def update_profile(
    profile_data: UpdateProfileRequest,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    """
    Update logged-in manager's name or contact email.
    """
    auth_service = AuthService(db)
    return auth_service.update_manager_profile(
        user_id=current_user.id,
        full_name=profile_data.full_name,
        email=profile_data.email,
    )


@router.post("/logout", response_model=MessageResponse, summary="Logout current manager session")
def logout(
    request: Request,
    current_user: User = Depends(get_current_manager),
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else None
    audit = AuditLog(
        branch_id=current_user.branch_id,
        admin_id=current_user.id,
        admin_username=current_user.username,
        action="Manager Logout",
        entity="Auth",
        ip_address=client_ip,
        details=f"Manager {current_user.full_name} logged out.",
    )
    db.add(audit)
    commit_or_rollback(db, "Failed to record logout audit log.")
    return MessageResponse(message="Successfully logged out.")
