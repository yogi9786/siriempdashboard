import hmac
import logging

logger = logging.getLogger("auth_service")
from datetime import date, datetime, timezone, timedelta
from typing import Optional, List, Dict
import os
from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import HTTPException, status
from backend.app.core.security import (
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    revoke_token,
    get_password_hash,
    check_login_rate_limit,
    record_failed_login,
    reset_failed_login,
)
from backend.app.core.config import Settings
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.admin_dashboard.audit import AuditLog
from backend.app.schemas.shared.auth import LoginRequest, TokenResponse, ManagerProfile


def get_live_env_settings() -> Settings:
    """Read latest configuration directly from .env file to ensure zero stale credentials."""
    return Settings()


def get_env_manager_by_username(username: str) -> Optional[dict]:
    """
    Look up manager configuration directly from server-side .env in sub-millisecond time.
    """
    settings = get_live_env_settings()
    cleaned = username.strip().lower()

    # Directory of all managers from .env (identified by branch_code, username, password, full_name)
    managers_map = [
        # Yelahanka
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_1_USERNAME, "password": settings.MANAGER_1_PASSWORD, "full_name": settings.MANAGER_1_NAME},
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_2_USERNAME, "password": settings.MANAGER_2_PASSWORD, "full_name": settings.MANAGER_2_NAME},
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_3_USERNAME, "password": settings.MANAGER_3_PASSWORD, "full_name": settings.MANAGER_3_NAME},
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_4_USERNAME, "password": settings.MANAGER_4_PASSWORD, "full_name": settings.MANAGER_4_NAME},
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_5_USERNAME, "password": settings.MANAGER_5_PASSWORD, "full_name": settings.MANAGER_5_NAME},
        {"branch_code": "YELAHANKA", "branch_name": "Yelahanka", "username": settings.MANAGER_6_USERNAME, "password": settings.MANAGER_6_PASSWORD, "full_name": settings.MANAGER_6_NAME},

        # Kolar
        {"branch_code": "KOLAR", "branch_name": "Kolar", "username": settings.KOLAR_MANAGER_1_USERNAME, "password": settings.KOLAR_MANAGER_1_PASSWORD, "full_name": settings.KOLAR_MANAGER_1_NAME},
        {"branch_code": "KOLAR", "branch_name": "Kolar", "username": settings.KOLAR_MANAGER_2_USERNAME, "password": settings.KOLAR_MANAGER_2_PASSWORD, "full_name": settings.KOLAR_MANAGER_2_NAME},
        {"branch_code": "KOLAR", "branch_name": "Kolar", "username": settings.KOLAR_MANAGER_3_USERNAME, "password": settings.KOLAR_MANAGER_3_PASSWORD, "full_name": settings.KOLAR_MANAGER_3_NAME},
        {"branch_code": "KOLAR", "branch_name": "Kolar", "username": settings.KOLAR_MANAGER_4_USERNAME, "password": settings.KOLAR_MANAGER_4_PASSWORD, "full_name": settings.KOLAR_MANAGER_4_NAME},
        # Udupi
        {"branch_code": "UDUPI", "branch_name": "Udupi", "username": settings.UDUPI_MANAGER_1_USERNAME, "password": settings.UDUPI_MANAGER_1_PASSWORD, "full_name": settings.UDUPI_MANAGER_1_NAME},
        {"branch_code": "UDUPI", "branch_name": "Udupi", "username": settings.UDUPI_MANAGER_2_USERNAME, "password": settings.UDUPI_MANAGER_2_PASSWORD, "full_name": settings.UDUPI_MANAGER_2_NAME},
    ]

    for m in managers_map:
        if m["username"] and m["username"].strip().lower() == cleaned:
            return m
        email_cand = f"{m['username'].strip().lower()}@sirisamruddhigold.com"
        if email_cand == cleaned:
            return m

    return None


def load_live_env_dict() -> Dict[str, str]:
    """
    Robustly read all environment variables from tracked env and live .env files,
    as well as os.environ. Merges all files without shadowing populated values with blanks.
    """
    env_dict: Dict[str, str] = dict(os.environ)
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend
    root_dir = os.path.dirname(base_dir)  # project root

    possible_files = [
        # 1. Tracked git file (guaranteed present after git pull)
        os.path.join(base_dir, "env"),
        os.path.join(root_dir, "env"),
        "backend/env",
        "env",
        # 2. Local live environment files
        os.path.join(base_dir, ".env"),
        os.path.join(root_dir, ".env"),
        "backend/.env",
        ".env",
    ]

    for p in possible_files:
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8", errors="ignore") as f:
                    for line in f:
                        line = line.strip()
                        if line and not line.startswith("#") and "=" in line:
                            k, v = line.split("=", 1)
                            k = k.strip()
                            v = v.strip().strip("'").strip('"')
                            if v:  # Only populate non-empty values
                                env_dict[k] = v
            except Exception:
                pass

    return env_dict


def get_env_employee_password(identifier: str, emp: Optional[Employee] = None) -> str:
    """
    Look up the exact password configured for this employee in server-side .env or env.
    """
    env_map = load_live_env_dict()
    target = (identifier or "").strip().lower()

    if not emp and not target:
        return ""

    full_name_clean = (emp.full_name or "").strip().lower() if emp else ""
    # Extract significant name words (ignore 1-2 letter initials like 's', 'p', 'v')
    name_parts = [p.strip() for p in full_name_clean.split() if len(p.strip()) >= 3]
    if not name_parts and full_name_clean:
        name_parts = [p.strip() for p in full_name_clean.split() if p.strip()]

    emp_id_str = str(emp.id) if emp else ""
    emp_code_clean = (emp.employee_code or "").strip().lower() if emp else ""
    digits = "".join(c for c in (emp_code_clean or target) if c.isdigit())

    # 1. Direct match on key: EMP_{NAME}_PASSWORD
    for np in name_parts:
        k = f"EMP_{np.upper()}_PASSWORD"
        if k in env_map and env_map[k].strip():
            return env_map[k].strip()

    # 2. Direct match on code or ID: EMP_{ID}_PASSWORD or EMP_{CODE}_PASSWORD
    for cand in [emp_id_str, digits, emp_code_clean.replace("-", "_")]:
        if cand:
            k = f"EMP_{cand.upper()}_PASSWORD"
            if k in env_map and env_map[k].strip():
                return env_map[k].strip()

    # 3. Match via EMP_*_USERNAME in .env
    user_keys = [k for k in env_map if k.startswith("EMP_") and k.endswith("_USERNAME")]
    for uk in user_keys:
        u_val = env_map[uk].strip().lower()
        pwd_key = uk.replace("_USERNAME", "_PASSWORD")
        u_digits = "".join(c for c in u_val if c.isdigit())
        if (
            u_val in [target, emp_code_clean]
            or (u_digits and u_digits == emp_id_str)
            or (u_digits and digits and u_digits == digits)
        ):
            if pwd_key in env_map and env_map[pwd_key].strip():
                return env_map[pwd_key].strip()

    # Match by name in EMP_*_USERNAME
    for uk in user_keys:
        u_val = env_map[uk].strip().lower()
        pwd_key = uk.replace("_USERNAME", "_PASSWORD")
        for np in name_parts:
            if np in u_val and pwd_key in env_map and env_map[pwd_key].strip():
                return env_map[pwd_key].strip()

    # 4. Check if employee name matches any MANAGER_*_NAME (e.g. GAGAN -> MANAGER_6_PASSWORD)
    for np in name_parts:
        for k, v in env_map.items():
            if ("_MANAGER_" in k or k.startswith("MANAGER_")) and k.endswith("_NAME"):
                if v.strip().lower() == np or v.strip().lower() == full_name_clean:
                    pwd_k = k.replace("_NAME", "_PASSWORD")
                    if pwd_k in env_map and env_map[pwd_k].strip():
                        return env_map[pwd_k].strip()

    # 5. Standard showroom password pattern {PrimaryName}@siri1234
    primary_name = name_parts[0] if name_parts else ""
    if primary_name:
        return f"{primary_name.capitalize()}@siri1234"

    return ""



def sync_managers_from_env(db: Session):
    """
    Synchronize Showroom Branch Managers from .env into the database.
    SUPER ADMIN is strictly ENV-based and is NEVER saved to the database.
    Any legacy super admin database record is automatically purged.
    """
    settings = get_live_env_settings()

    # 1. PURGE any legacy Super Admin database accounts (Enforce Zero-DB Admin Rule)
    try:
        legacy_admins = db.query(User).filter(User.role == "SUPER_ADMIN").all()
        if legacy_admins:
            for la in legacy_admins:
                db.delete(la)
            db.commit()
    except Exception:
        db.rollback()

    # 1b. Demote legacy SHIVAKUMAR1234 manager User row if present (moved to Sales Executive)
    try:
        legacy_shiva_mgr = (
            db.query(User)
            .filter(User.username == "SHIVAKUMAR1234", User.role == "MANAGER")
            .first()
        )
        if legacy_shiva_mgr:
            db.delete(legacy_shiva_mgr)
            db.commit()
    except Exception:
        db.rollback()

    # 2. Sync Showroom Branch Managers
    branches_config = [
        {
            "code": "YELAHANKA",
            "name": "Yelahanka",
            "city": "Bangalore",
            "managers": [
                (settings.MANAGER_1_NAME, settings.MANAGER_1_USERNAME, settings.MANAGER_1_PASSWORD),
                (settings.MANAGER_2_NAME, settings.MANAGER_2_USERNAME, settings.MANAGER_2_PASSWORD),
                (settings.MANAGER_3_NAME, settings.MANAGER_3_USERNAME, settings.MANAGER_3_PASSWORD),
                (settings.MANAGER_4_NAME, settings.MANAGER_4_USERNAME, settings.MANAGER_4_PASSWORD),
                (settings.MANAGER_5_NAME, settings.MANAGER_5_USERNAME, settings.MANAGER_5_PASSWORD),
                (settings.MANAGER_6_NAME, settings.MANAGER_6_USERNAME, settings.MANAGER_6_PASSWORD),
            ],
        },
        {
            "code": "KOLAR",
            "name": "Kolar",
            "city": "Kolar",
            "managers": [
                (settings.KOLAR_MANAGER_1_NAME, settings.KOLAR_MANAGER_1_USERNAME, settings.KOLAR_MANAGER_1_PASSWORD),
                (settings.KOLAR_MANAGER_2_NAME, settings.KOLAR_MANAGER_2_USERNAME, settings.KOLAR_MANAGER_2_PASSWORD),
                (settings.KOLAR_MANAGER_3_NAME, settings.KOLAR_MANAGER_3_USERNAME, settings.KOLAR_MANAGER_3_PASSWORD),
                (settings.KOLAR_MANAGER_4_NAME, settings.KOLAR_MANAGER_4_USERNAME, settings.KOLAR_MANAGER_4_PASSWORD),
            ],
        },
        {
            "code": "UDUPI",
            "name": "Udupi",
            "city": "Udupi",
            "managers": [
                (settings.UDUPI_MANAGER_1_NAME, settings.UDUPI_MANAGER_1_USERNAME, settings.UDUPI_MANAGER_1_PASSWORD),
                (settings.UDUPI_MANAGER_2_NAME, settings.UDUPI_MANAGER_2_USERNAME, settings.UDUPI_MANAGER_2_PASSWORD),
            ],
        },
    ]

    for b_cfg in branches_config:
        try:
            branch = db.query(Branch).filter(Branch.code == b_cfg["code"]).first()
            if not branch:
                branch = Branch(
                    name=b_cfg["name"],
                    code=b_cfg["code"],
                    city=b_cfg["city"],
                    is_active=True,
                )
                db.add(branch)
                db.flush()

            for mgr_name, mgr_user, mgr_pwd in b_cfg["managers"]:
                if not mgr_user or not mgr_pwd:
                    continue

                mgr_user_clean = mgr_user.strip()
                mgr_name_clean = mgr_name.strip() if mgr_name else mgr_user_clean
                email_val = f"{mgr_user_clean.lower()}@sirisamruddhigold.com"

                existing_mgr = (
                    db.query(User)
                    .filter(
                        (func.lower(User.username) == mgr_user_clean.lower())
                        | (func.lower(User.email) == email_val.lower())
                    )
                    .first()
                )

                hashed_pwd = get_password_hash(mgr_pwd)

                if not existing_mgr:
                    new_mgr = User(
                        branch_id=branch.id,
                        full_name=mgr_name_clean,
                        username=mgr_user_clean,
                        email=email_val,
                        hashed_password=hashed_pwd,
                        role="MANAGER",
                        is_active=True,
                    )
                    db.add(new_mgr)
                else:
                    existing_mgr.branch_id = branch.id
                    existing_mgr.full_name = mgr_name_clean
                    existing_mgr.username = mgr_user_clean
                    existing_mgr.email = email_val
                    existing_mgr.hashed_password = hashed_pwd
                    existing_mgr.role = "MANAGER"
                    existing_mgr.is_active = True
            db.commit()
        except Exception as e:
            db.rollback()
            logger.warning(f"Manager branch sync note ({b_cfg['code']}): {e}")

    # 3. Sync Human Resources (HR) Account from .env
    try:
        hr_user_clean = (settings.HR_USERNAME or "hr_admin").strip().strip('"').strip("'") or "hr_admin"
        hr_pwd = (settings.HR_PASSWORD or "hr_siri_2026").strip().strip('"').strip("'") or "hr_siri_2026"
        hr_name_clean = (settings.HR_NAME or "HR Manager").strip().strip('"').strip("'") or "HR Manager"
        hr_email_val = f"{hr_user_clean.lower()}@sirisamruddhigold.com"

        default_branch = db.query(Branch).filter(Branch.code == "YELAHANKA").first()
        default_branch_id = default_branch.id if default_branch else 1

        existing_hr = (
            db.query(User)
            .filter(
                (func.lower(User.username) == hr_user_clean.lower())
                | (func.lower(User.email) == hr_email_val.lower())
                | (User.role == "HR")
            )
            .first()
        )
        hashed_hr_pwd = get_password_hash(hr_pwd)
        hr_pwd_customized = bool(existing_hr and existing_hr.manager_code == "HR_PWD_CUSTOM")

        if not existing_hr:
            new_hr = User(
                branch_id=default_branch_id,
                full_name=hr_name_clean,
                username=hr_user_clean,
                email=hr_email_val,
                hashed_password=hashed_hr_pwd,
                role="HR",
                is_active=True,
            )
            db.add(new_hr)
            db.commit()
        else:
            existing_hr.branch_id = default_branch_id
            existing_hr.full_name = hr_name_clean
            existing_hr.username = hr_user_clean
            existing_hr.email = hr_email_val
            if not hr_pwd_customized:
                existing_hr.hashed_password = hashed_hr_pwd
            existing_hr.role = "HR"
            existing_hr.is_active = True
            db.commit()
    except Exception as e:
        logger.warning(f"HR sync note: {e}")
        db.rollback()


class AuthService:
    def __init__(self, db: Session):
        self.db = db

    def authenticate_manager(self, login_data: LoginRequest, ip_address: Optional[str] = None) -> TokenResponse:
        """
        Authenticate showroom branch manager directly against server-side .env credentials
        with instant sub-millisecond response time, automatic database synchronization,
        and brute-force protection.
        """
        username_cleaned = login_data.username.strip()
        password_cleaned = login_data.password.strip()
        client_key = ip_address or "manager_login"
        user_key = f"mgr_{username_cleaned.lower()}"

        # 1. Rate Limiting Protection (Brute-force shield)
        is_allowed_ip, remaining_ip = check_login_rate_limit(client_key)
        is_allowed_user, remaining_user = check_login_rate_limit(user_key)
        if not is_allowed_ip or not is_allowed_user:
            wait_time = max(remaining_ip, remaining_user)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Please wait {wait_time} seconds before trying again.",
            )

        # 2. Reject if attempting super admin via manager login
        live_settings = get_live_env_settings()
        if username_cleaned.lower() == live_settings.ADMIN_EMAIL.lower() or username_cleaned.lower() == "superadmin":
            record_failed_login(client_key)
            record_failed_login(user_key)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Super Administrator access must be performed at /admin/login.",
            )

        # 3. Direct DB User Check First (Supports Custom Passwords Changed by Managers)
        db_user = (
            self.db.query(User)
            .filter(
                (func.lower(User.username) == username_cleaned.lower())
                | (func.lower(User.email) == username_cleaned.lower())
            )
            .first()
        )

        is_valid = False
        is_hr_login = False
        branch_code = "YELAHANKA"
        branch_name = "Yelahanka"
        full_name = username_cleaned
        target_role = "MANAGER"
        mgr_code = getattr(db_user, "manager_code", None) if db_user else None
        email_val = f"{username_cleaned.lower()}@sirisamruddhigold.com"

        # Check for HR Login (from .env or User DB record)
        hr_env_user = ((live_settings.HR_USERNAME or "hr_admin").strip().strip('"').strip("'") or "hr_admin").lower()
        hr_env_pwd = (live_settings.HR_PASSWORD or "hr_siri_2026").strip().strip('"').strip("'") or "hr_siri_2026"
        hr_env_name = (live_settings.HR_NAME or "HR Manager").strip().strip('"').strip("'") or "HR Manager"
        hr_env_email = f"{hr_env_user}@sirisamruddhigold.com"
        if (
            username_cleaned.lower() in {hr_env_user, hr_env_email}
            or (db_user and (db_user.role or "").upper() == "HR")
        ):
            is_hr_login = True
            target_role = "HR"
            full_name = db_user.full_name if db_user else hr_env_name
            email_val = (db_user.email if db_user else None) or hr_env_email
            hr_customized = bool(db_user and db_user.manager_code == "HR_PWD_CUSTOM")
            if db_user and db_user.hashed_password and verify_password(password_cleaned, db_user.hashed_password):
                is_valid = True
            elif not hr_customized and hmac.compare_digest(password_cleaned.encode("utf-8"), hr_env_pwd.encode("utf-8")):
                is_valid = True

        if not is_valid:
            if db_user and db_user.hashed_password and verify_password(password_cleaned, db_user.hashed_password):
                is_valid = True
                full_name = db_user.full_name
                email_val = db_user.email or email_val
                target_role = db_user.role or "MANAGER"
                mgr_code = getattr(db_user, "manager_code", None)
                branch = self.db.query(Branch).filter(Branch.id == db_user.branch_id).first()
                if branch:
                    branch_code = branch.code
                    branch_name = branch.name
            else:
                # Fallback to .env initial configuration
                env_mgr = get_env_manager_by_username(username_cleaned)
                if env_mgr:
                    expected_pwd = env_mgr["password"]
                    if expected_pwd and hmac.compare_digest(password_cleaned.encode("utf-8"), expected_pwd.encode("utf-8")):
                        is_valid = True
                        branch_code = env_mgr["branch_code"]
                        branch_name = env_mgr["branch_name"]
                        full_name = env_mgr["full_name"]
                        target_role = "MANAGER"

        if not is_valid:
            record_failed_login(client_key)
            record_failed_login(user_key)
            try:
                audit = AuditLog(
                    branch_id=1,
                    admin_username=username_cleaned,
                    action="Manager Login Failed",
                    entity="Auth",
                    ip_address=ip_address,
                    details=f"Invalid login credentials for {username_cleaned}",
                )
                self.db.add(audit)
                self.db.commit()
            except Exception:
                self.db.rollback()

            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password. Please verify credentials.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # 4. Strict Branch Boundary Check (selected branch must match assigned branch, HR can access all branches)
        if login_data.branch_code and not is_hr_login and target_role != "HR":
            if branch_code.upper() != login_data.branch_code.strip().upper():
                record_failed_login(client_key)
                record_failed_login(user_key)
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Manager {full_name} is assigned to {branch_name} Showroom, not {login_data.branch_code}.",
                )

        # 5. Success - Clear all failed attempts permutations
        reset_failed_login(client_key)
        reset_failed_login(user_key)
        reset_failed_login(username_cleaned)

        # 6. Database Synchronization: Ensure Branch and User exist with exact real DB IDs
        try:
            branch = self.db.query(Branch).filter(Branch.code == branch_code.upper()).first()
            if not branch:
                branch = Branch(
                    name=branch_name,
                    code=branch_code.upper(),
                    city=branch_name,
                    is_active=True,
                )
                self.db.add(branch)
                self.db.flush()

            user = (
                self.db.query(User)
                .filter(
                    (func.lower(User.username) == username_cleaned.lower())
                    | (func.lower(User.email) == email_val.lower())
                )
                .first()
            )

            hashed_pwd = get_password_hash(password_cleaned)

            if not user:
                user = User(
                    branch_id=branch.id,
                    full_name=full_name,
                    username=username_cleaned,
                    email=email_val,
                    hashed_password=hashed_pwd,
                    role=target_role,
                    is_active=True,
                )
                self.db.add(user)
                self.db.flush()
            else:
                # Sync user attributes
                user.branch_id = branch.id
                user.full_name = full_name
                user.username = username_cleaned
                user.email = email_val
                user.role = target_role
                user.is_active = True
                user.last_login = datetime.now(timezone.utc)

            audit = AuditLog(
                branch_id=branch.id,
                admin_id=user.id,
                admin_username=user.username,
                action="Manager Login",
                entity="Auth",
                ip_address=ip_address,
                details=f"Manager {user.full_name} logged into {branch.name}",
            )
            self.db.add(audit)
            self.db.commit()
            self.db.refresh(user)
        except HTTPException:
            self.db.rollback()
            raise
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to synchronize manager account: {str(exc)}",
            )

        # 7. Generate JWT Access Token with at least 2 Days (48 Hours = 2880 Minutes) duration
        expire_mins = max(2880, live_settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        expires_delta = (
            timedelta(days=7)
            if login_data.remember_me
            else timedelta(minutes=expire_mins)
        )

        token = create_access_token(
            subject=user.id,
            branch_id=branch.id,
            branch_code=branch.code,
            role=user.role,
            user_type="hr_user" if user.role == "HR" else "db_user",
            expires_delta=expires_delta,
            extra_claims={
                "branch_name": branch.name,
                "branch_code": branch.code,
                "full_name": user.full_name,
                "username": user.username,
                "email": user.email,
                "role": user.role,
            },
        )

        return TokenResponse(
            access_token=token,
            token_type="bearer",
            expires_in=int(expires_delta.total_seconds()),
            user_id=user.id,
            username=user.username,
            full_name=user.full_name,
            manager_code=getattr(user, "manager_code", None),
            email=user.email,
            role=user.role,
            user_type="hr_user" if user.role == "HR" else "db_user",
            branch_id=branch.id,
            branch_code=branch.code,
            branch_name=f"{branch.name} Showroom",
        )

    def authenticate_employee(self, login_data: LoginRequest, ip_address: Optional[str] = None) -> TokenResponse:
        """
        Authenticate showroom employee against server-side .env credentials
        and active employee record in the database.
        """
        live_settings = get_live_env_settings()
        username_cleaned = login_data.username.strip()
        password_cleaned = login_data.password.strip()
        client_key = ip_address or "employee_login"
        user_key = f"emp_{username_cleaned.lower()}"

        # 1. Rate Limiting Protection (Brute-force shield)
        is_allowed_ip, remaining_ip = check_login_rate_limit(client_key)
        is_allowed_user, remaining_user = check_login_rate_limit(user_key)
        if not is_allowed_ip or not is_allowed_user:
            wait_time = max(remaining_ip, remaining_user)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Please wait {wait_time} seconds before trying again.",
            )

        # 2. Branch Resolution
        target_branch = None
        if login_data.branch_code:
            target_branch = self.db.query(Branch).filter(Branch.code == login_data.branch_code.upper()).first()

        # 3. Lookup Employee
        emp_query = self.db.query(Employee).filter(
            func.coalesce(func.lower(Employee.status), "active") == "active"
        )
        if target_branch:
            emp_query = emp_query.filter(Employee.branch_id == target_branch.id)

        # Try match by employee code (e.g. EMP-YEL-008), full_name, or numeric ID
        emp = emp_query.filter(func.lower(Employee.employee_code) == username_cleaned.lower()).first()
        if not emp:
            emp = emp_query.filter(func.lower(Employee.full_name) == username_cleaned.lower()).first()
        if not emp and username_cleaned.isdigit():
            emp = emp_query.filter(Employee.id == int(username_cleaned)).first()
        if not emp:
            # Extract trailing digits if username has legacy EMP-* or embedded ID (e.g. EMP-YEL-021, SUCHITHRA21)
            digits = "".join(c for c in username_cleaned if c.isdigit())
            if digits:
                num = int(digits)
                for candidate_code in (f"SIRI-{num}", f"SIRI-{num:02d}", f"SIRI-{num:03d}", f"SIRI-{num:04d}"):
                    emp = emp_query.filter(func.upper(Employee.employee_code) == candidate_code).first()
                    if emp:
                        break
                if not emp:
                    try:
                        emp = emp_query.filter(Employee.id == num).first()
                    except Exception:
                        pass
        if not emp:
            # Fallback across all active employees in DB
            emp = self.db.query(Employee).filter(
                (func.lower(Employee.employee_code) == username_cleaned.lower()) |
                (func.lower(Employee.full_name) == username_cleaned.lower())
            ).filter(func.coalesce(func.lower(Employee.status), "active") == "active").first()
            if not emp:
                digits = "".join(c for c in username_cleaned if c.isdigit())
                if digits:
                    num = int(digits)
                    for candidate_code in (f"SIRI-{num}", f"SIRI-{num:02d}", f"SIRI-{num:03d}", f"SIRI-{num:04d}"):
                        emp = self.db.query(Employee).filter(
                            func.upper(Employee.employee_code) == candidate_code,
                            func.coalesce(func.lower(Employee.status), "active") == "active",
                        ).first()
                        if emp:
                            break
                    if not emp:
                        try:
                            emp = self.db.query(Employee).filter(
                                Employee.id == num,
                                func.coalesce(func.lower(Employee.status), "active") == "active"
                            ).first()
                        except Exception:
                            pass

        # Self-healing: If employee record is missing in DB, auto-provision from verified SIRI-* roster
        if not emp:
            from backend.app.seed.seed_data import BRANCHES_DATA, _department_for_designation
            digits = "".join(c for c in username_cleaned if c.isdigit())
            matched_roster_emp = None
            matched_branch_code = login_data.branch_code or "YELAHANKA"

            for b_data in BRANCHES_DATA:
                for e_item in b_data.get("employees", []):
                    e_code = e_item["code"].strip().lower()
                    e_name = e_item["name"].strip().lower()
                    e_digits = "".join(c for c in e_code if c.isdigit())
                    u_clean = username_cleaned.lower()
                    if u_clean in [e_code, e_name] or (digits and e_digits and int(digits) == int(e_digits)):
                        matched_roster_emp = e_item
                        matched_branch_code = b_data["code"]
                        break
                if matched_roster_emp:
                    break

            if matched_roster_emp:
                try:
                    b_rec = self.db.query(Branch).filter(Branch.code == matched_branch_code.upper()).first()
                    e_code = matched_roster_emp["code"].strip().upper()
                    desig = matched_roster_emp.get("designation", "Sales Executive")
                    emp = Employee(
                        branch_id=b_rec.id if b_rec else 1,
                        employee_code=e_code,
                        full_name=matched_roster_emp["name"].strip(),
                        phone="",
                        email=None,
                        designation=desig,
                        department=_department_for_designation(desig),
                        date_of_joining=date.today(),
                        status="active",
                        is_outdoor_marketing_employee="MARKETING" in desig.upper(),
                        notes=f"Auto-provisioned verified employee {e_code}",
                    )
                    self.db.add(emp)
                    self.db.commit()
                    self.db.refresh(emp)
                    logger.info(f"[AUTH_EMP] Auto-provisioned missing employee: {emp.full_name} ({emp.employee_code})")
                except Exception as ex:
                    self.db.rollback()
                    logger.warning(f"[AUTH_EMP] Auto-provision failed: {ex}")

        if not emp:
            record_failed_login(client_key)
            record_failed_login(user_key)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Employee '{username_cleaned}' not found in the selected branch.",
            )

        # STRICT ISOLATION: Showroom Managers (with Manager User accounts) and HR must NOT log in via Employee portal
        desig_low = (emp.designation or "").lower()
        if "human resource" in desig_low or desig_low.strip() in ("hr", "hr manager"):
            record_failed_login(client_key)
            record_failed_login(user_key)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="HR accounts cannot log in via the Employee portal. Please use the HR Admin login tab.",
            )

        is_manager_user = self.db.query(User).filter(
            User.branch_id == emp.branch_id,
            User.role == "MANAGER",
            User.is_active == True,
            (
                (func.lower(User.username) == username_cleaned.lower())
                | (func.lower(User.full_name) == (emp.full_name or "").strip().lower())
            ),
        ).first()
        if is_manager_user and ("manager" in desig_low or (is_manager_user.username or "").strip().lower() == username_cleaned.lower()):
            record_failed_login(client_key)
            record_failed_login(user_key)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Showroom Managers cannot log in via the Employee portal. Please use the Showroom Manager login tab.",
            )

        # 4. Verify Password for this specific employee
        logger.info(f"[AUTH_EMP] Login attempt for username='{username_cleaned}' (emp: {emp.full_name if emp else 'None'}, id: {emp.id if emp else 'None'})")

        pwd_match = False
        if password_cleaned.lower() != "siri@emp2026!":
            if getattr(emp, "hashed_password", None):
                # Once an employee resets their password, strictly verify their personal hashed password
                pwd_match = verify_password(password_cleaned, emp.hashed_password)
            else:
                valid_passwords = self._get_designated_employee_passwords(username_cleaned, emp)
                for valid_p in valid_passwords:
                    if hmac.compare_digest(password_cleaned, valid_p) or hmac.compare_digest(password_cleaned.lower(), valid_p.lower()):
                        pwd_match = True
                        break

        if not pwd_match:
            logger.warning(f"[AUTH_EMP] Password mismatch for '{username_cleaned}' (emp: {emp.full_name if emp else 'None'}).")
            record_failed_login(client_key)
            record_failed_login(user_key)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid employee password. Please verify your credentials.",
            )

        logger.info(f"[AUTH_EMP] Login SUCCESS for employee '{emp.full_name}' ({emp.employee_code})")

        reset_failed_login(client_key)
        reset_failed_login(user_key)

        emp_branch = self.db.query(Branch).filter(Branch.id == emp.branch_id).first()
        b_code = emp_branch.code if emp_branch else (login_data.branch_code or "YELAHANKA")
        b_name = emp_branch.name if emp_branch else "Showroom"

        expire_mins = max(2880, live_settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        expires_delta = (
            timedelta(days=7)
            if login_data.remember_me
            else timedelta(minutes=expire_mins)
        )

        token = create_access_token(
            subject=emp.id,
            branch_id=emp.branch_id,
            branch_code=b_code,
            role="EMPLOYEE",
            user_type="employee",
            expires_delta=expires_delta,
            extra_claims={
                "branch_name": b_name,
                "branch_code": b_code,
                "full_name": emp.full_name,
                "username": emp.employee_code,
                "employee_code": emp.employee_code,
                "employee_id": emp.id,
                "email": emp.email or f"{emp.employee_code.lower()}@sirisamruddhigold.com",
                "role": "EMPLOYEE",
                "user_type": "employee",
            },
        )

        # Audit log
        try:
            audit = AuditLog(
                branch_id=emp.branch_id,
                admin_id=None,
                admin_username=emp.employee_code,
                action="Employee Login",
                entity="Auth",
                ip_address=ip_address,
                details=f"Employee {emp.full_name} ({emp.employee_code}) logged into {b_name} showroom.",
            )
            self.db.add(audit)
            self.db.commit()
        except Exception:
            self.db.rollback()

        return TokenResponse(
            access_token=token,
            token_type="bearer",
            expires_in=int(expires_delta.total_seconds()),
            user_id=emp.id,
            username=emp.employee_code,
            full_name=emp.full_name,
            employee_code=emp.employee_code,
            email=emp.email or f"{emp.employee_code.lower()}@sirisamruddhigold.com",
            role="EMPLOYEE",
            user_type="employee",
            branch_id=emp.branch_id,
            branch_code=b_code,
            branch_name=f"{b_name} Showroom",
        )


    def authenticate_super_admin(self, login_data: LoginRequest, ip_address: Optional[str] = None) -> TokenResponse:
        """
        Authenticate Super Admin strictly via server-side .env configuration.
        ZERO Database records are created, queried, or updated for the Super Admin.
        Enforces rate-limiting, generic error messages, and dual access/refresh JWT tokens.
        """
        live_settings = get_live_env_settings()
        email_or_user_clean = login_data.username.strip().lower()
        password_cleaned = login_data.password.strip()
        client_key = ip_address or "super_admin_login"

        # 1. Rate Limiting Check (Brute-force protection)
        is_allowed_ip, remaining_ip = check_login_rate_limit(client_key)
        is_allowed_id, remaining_id = check_login_rate_limit(email_or_user_clean)

        if not is_allowed_ip or not is_allowed_id:
            wait_time = max(remaining_ip, remaining_id)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Please wait {wait_time} seconds before trying again.",
            )

        # 2. Strict Role Isolation: Explicitly Block Showroom Managers from Super Admin Login
        env_mgr = get_env_manager_by_username(email_or_user_clean)
        db_mgr = None
        if not env_mgr:
            db_mgr = (
                self.db.query(User)
                .filter(
                    (func.lower(User.username) == email_or_user_clean)
                    | (func.lower(User.email) == email_or_user_clean)
                )
                .first()
            )

        if env_mgr or (db_mgr and db_mgr.role == "MANAGER"):
            record_failed_login(client_key)
            record_failed_login(email_or_user_clean)
            mgr_name = env_mgr["full_name"] if env_mgr else (db_mgr.full_name if db_mgr else email_or_user_clean)
            try:
                audit = AuditLog(
                    branch_id=None,
                    admin_id=None,
                    admin_username=email_or_user_clean,
                    action="Manager Super Admin Login Blocked",
                    entity="Auth",
                    ip_address=ip_address,
                    details=f"Showroom Manager '{mgr_name}' attempted unauthorized login via Super Admin portal.",
                )
                self.db.add(audit)
                self.db.commit()
            except Exception:
                self.db.rollback()

            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access Denied: Showroom Managers are not authorized to log in through the Super Admin portal. Please use the Showroom Manager Login page (/login).",
            )

        # 3. Strict Credential Verification against .env
        expected_email = live_settings.ADMIN_EMAIL.strip().lower()
        is_email_match = (
            email_or_user_clean == expected_email
            or email_or_user_clean == "superadmin"
            or email_or_user_clean == "admin@sirisamruddhi.com"
        )
        is_password_valid = verify_password(password_cleaned, live_settings.ADMIN_PASSWORD_HASH)

        if not is_email_match or not is_password_valid:
            record_failed_login(client_key)
            record_failed_login(email_or_user_clean)

            # Security Audit Trail (Never logs passwords or hashes)
            try:
                audit = AuditLog(
                    branch_id=None,
                    admin_id=None,
                    admin_username=email_or_user_clean,
                    action="Admin Login Failed",
                    entity="Auth",
                    ip_address=ip_address,
                    details="Invalid super admin credentials supplied.",
                )
                self.db.add(audit)
                self.db.commit()
            except Exception:
                self.db.rollback()

            # Generic 401 message (never reveals if email exists)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # 3. Successful Authentication - Clear failed attempts
        reset_failed_login(client_key)
        reset_failed_login(email_or_user_clean)

        # 4. Generate Access JWT (At least 2 Days / 2880 Mins)
        access_delta = timedelta(minutes=max(2880, live_settings.ACCESS_TOKEN_EXPIRE_MINUTES))
        access_token = create_access_token(
            subject="env-super-admin",
            branch_id=None,
            branch_code="ALL",
            role="SUPER_ADMIN",
            user_type="env_admin",
            expires_delta=access_delta,
            extra_claims={
                "email": live_settings.ADMIN_EMAIL,
                "full_name": live_settings.ADMIN_NAME,
                "username": "superadmin",
                "role": "SUPER_ADMIN",
                "user_type": "env_admin",
            },
        )

        # 5. Generate Long-Lived Refresh JWT (7 Days)
        refresh_delta = timedelta(days=live_settings.REFRESH_TOKEN_EXPIRE_DAYS)
        refresh_token = create_refresh_token(
            subject="env-super-admin",
            role="SUPER_ADMIN",
            user_type="env_admin",
            expires_delta=refresh_delta,
            extra_claims={
                "email": live_settings.ADMIN_EMAIL,
            },
        )

        # 6. Audit Log Event (actor_type = env_admin)
        try:
            audit = AuditLog(
                branch_id=None,
                admin_id=None,
                admin_username=live_settings.ADMIN_EMAIL,
                action="Super Admin Login",
                entity="Auth",
                ip_address=ip_address,
                details=f"Super Admin authenticated via ENV security layer into Enterprise Command Center.",
            )
            self.db.add(audit)
            self.db.commit()
        except Exception:
            self.db.rollback()

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=int(access_delta.total_seconds()),
            user_id=0,
            username="superadmin",
            full_name=live_settings.ADMIN_NAME,
            email=live_settings.ADMIN_EMAIL,
            role="SUPER_ADMIN",
            branch_id=0,
            branch_code="ALL",
            branch_name="All Branches (Enterprise HQ)",
        )

    def refresh_super_admin_token(self, refresh_token: str, ip_address: Optional[str] = None) -> TokenResponse:
        """
        Validate and rotate a Super Admin refresh token to issue a fresh access token.
        Revokes the previous refresh token to prevent replay attacks.
        """
        payload = decode_access_token(refresh_token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired refresh token. Please sign in again.",
            )

        if payload.get("token_type") != "refresh" or payload.get("user_type") != "env_admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid token type for admin refresh.",
            )

        # Revoke the old refresh token (Rotation)
        revoke_token(refresh_token)

        live_settings = get_live_env_settings()

        access_delta = timedelta(minutes=live_settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        new_access_token = create_access_token(
            subject="env-super-admin",
            branch_id=None,
            branch_code="ALL",
            role="SUPER_ADMIN",
            user_type="env_admin",
            expires_delta=access_delta,
            extra_claims={
                "email": live_settings.ADMIN_EMAIL,
                "full_name": live_settings.ADMIN_NAME,
                "username": "superadmin",
                "role": "SUPER_ADMIN",
                "user_type": "env_admin",
            },
        )

        refresh_delta = timedelta(days=live_settings.REFRESH_TOKEN_EXPIRE_DAYS)
        new_refresh_token = create_refresh_token(
            subject="env-super-admin",
            role="SUPER_ADMIN",
            user_type="env_admin",
            expires_delta=refresh_delta,
            extra_claims={
                "email": live_settings.ADMIN_EMAIL,
            },
        )

        return TokenResponse(
            access_token=new_access_token,
            refresh_token=new_refresh_token,
            token_type="bearer",
            expires_in=int(access_delta.total_seconds()),
            user_id=0,
            username="superadmin",
            full_name=live_settings.ADMIN_NAME,
            email=live_settings.ADMIN_EMAIL,
            role="SUPER_ADMIN",
            branch_id=0,
            branch_code="ALL",
            branch_name="All Branches (Enterprise HQ)",
        )

    authenticate_admin = authenticate_super_admin

    def get_manager_profile(self, user_id: int, branch_id: int) -> ManagerProfile:
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user or user.branch_id != branch_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Manager not found.")

        branch = self.db.query(Branch).filter(Branch.id == branch_id).first()
        return ManagerProfile(
            id=user.id,
            branch_id=branch.id if branch else 1,
            branch_code=branch.code if branch else "YELAHANKA",
            branch_name=branch.name if branch else "Yelahanka",
            username=user.username,
            full_name=user.full_name,
            manager_code=getattr(user, "manager_code", None),
            email=user.email,
            role=user.role,
            is_active=user.is_active,
        )

    def change_manager_password(
        self,
        user_id: int,
        current_password: str,
        new_password: str,
        ip_address: Optional[str] = None,
    ) -> dict:
        """
        Allow showroom managers to change their password themselves securely.
        """
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Manager account not found.")

        # 1. Verify current password
        is_current_valid = False
        if user.hashed_password and verify_password(current_password.strip(), user.hashed_password):
            is_current_valid = True
        else:
            env_mgr = get_env_manager_by_username(user.username)
            if env_mgr and env_mgr.get("password"):
                if hmac.compare_digest(current_password.strip().encode("utf-8"), env_mgr["password"].encode("utf-8")):
                    is_current_valid = True

        if not is_current_valid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect. Please verify and try again.",
            )

        # 2. Validate new password
        cleaned_new_pwd = new_password.strip()
        if len(cleaned_new_pwd) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be at least 6 characters long.",
            )

        # 3. Hash and store new password + Audit Log atomically
        try:
            user.hashed_password = get_password_hash(cleaned_new_pwd)
            user.updated_at = datetime.now(timezone.utc)
            audit = AuditLog(
                branch_id=user.branch_id,
                admin_id=user.id,
                admin_username=user.username,
                action="Manager Password Changed",
                entity="Manager Account",
                ip_address=ip_address,
                details=f"Manager {user.full_name} ({user.username}) successfully changed their password.",
            )
            self.db.add(audit)
            self.db.commit()
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to update password: {str(exc)}",
            )

        return {"message": "Password changed successfully.", "success": True}

    def _get_designated_employee_passwords(self, username_cleaned: str, emp: Employee) -> set:
        """Build the set of designated initial passwords for an employee who has not set a custom password."""
        valid_passwords = set()

        env_pwd = get_env_employee_password(username_cleaned, emp)
        if env_pwd:
            valid_passwords.add(env_pwd)

        if emp and emp.full_name:
            name_parts = [p.strip().lower() for p in emp.full_name.split() if p.strip()]
            significant_parts = [p for p in name_parts if len(p) >= 3]
            if not significant_parts and name_parts:
                significant_parts = name_parts

            for part in significant_parts:
                valid_passwords.add(f"{part.capitalize()}@siri1234")
                valid_passwords.add(f"{part.lower()}@siri1234")
                valid_passwords.add(f"{part.upper()}@siri1234")
                valid_passwords.add(f"{part.capitalize()}@siri1234!")
                valid_passwords.add(f"{part.lower()}@siri1234!")
                valid_passwords.add(f"{part.upper()}@siri1234!")
                valid_passwords.add(f"{part.capitalize()}@1234")
                valid_passwords.add(f"{part.lower()}@1234")
                valid_passwords.add(f"{part.capitalize()}1234")
                valid_passwords.add(f"{part.lower()}1234")
                valid_passwords.add(f"{part.capitalize()}@siri2026")
                valid_passwords.add(f"{part.lower()}@siri2026")

            if "maheswhari" in emp.full_name.lower() or "maheshwari" in emp.full_name.lower():
                valid_passwords.add("Maheshwari@siri1234")
                valid_passwords.add("Maheswhari@siri1234")

        if emp and emp.full_name:
            emp_clean = emp.full_name.strip().lower()
            env_map = load_live_env_dict()
            for k, v in env_map.items():
                if ("_MANAGER_" in k or k.startswith("MANAGER_")) and k.endswith("_NAME"):
                    if v.strip().lower() == emp_clean:
                        pwd_k = k.replace("_NAME", "_PASSWORD")
                        if pwd_k in env_map and env_map[pwd_k].strip():
                            valid_passwords.add(env_map[pwd_k].strip())

        clean_alpha = "".join(c for c in (username_cleaned or "") if c.isalpha()).lower()
        if len(clean_alpha) >= 3:
            valid_passwords.add(f"{clean_alpha.capitalize()}@siri1234")
            valid_passwords.add(f"{clean_alpha.lower()}@siri1234")
            valid_passwords.add(f"{clean_alpha.upper()}@siri1234")
            valid_passwords.add(f"{clean_alpha.capitalize()}@siri1234!")
            valid_passwords.add(f"{clean_alpha.lower()}@siri1234!")

        return valid_passwords

    def change_employee_password(
        self,
        employee_id: int,
        current_password: str,
        new_password: str,
        ip_address: Optional[str] = None,
    ) -> dict:
        """Allow an authenticated employee to reset only their own password."""
        emp = self.db.query(Employee).filter(Employee.id == employee_id).first()
        if not emp:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee account not found.")

        cur_clean = (current_password or "").strip()
        if not cur_clean:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is required.")

        is_current_valid = False
        if getattr(emp, "hashed_password", None):
            is_current_valid = verify_password(cur_clean, emp.hashed_password)
        else:
            valid_passwords = self._get_designated_employee_passwords(emp.employee_code or "", emp)
            if cur_clean.lower() != "siri@emp2026!":
                for valid_p in valid_passwords:
                    if hmac.compare_digest(cur_clean, valid_p) or hmac.compare_digest(cur_clean.lower(), valid_p.lower()):
                        is_current_valid = True
                        break

        if not is_current_valid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect. Please verify and try again.",
            )

        cleaned_new_pwd = (new_password or "").strip()
        if len(cleaned_new_pwd) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be at least 6 characters long.",
            )
        if cleaned_new_pwd.lower() == "siri@emp2026!":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please choose a stronger personal password.",
            )
        if cleaned_new_pwd == cur_clean:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be different from your current password.",
            )

        try:
            emp.hashed_password = get_password_hash(cleaned_new_pwd)
            emp.updated_at = datetime.now(timezone.utc)
            audit = AuditLog(
                branch_id=emp.branch_id,
                admin_id=None,
                admin_username=emp.employee_code,
                action="Employee Password Reset",
                entity="Employee Account",
                ip_address=ip_address,
                details=f"Employee {emp.full_name} ({emp.employee_code}) reset their personal password.",
            )
            self.db.add(audit)
            self.db.commit()
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to update password: {str(exc)}",
            )

        return {"message": f"Password updated successfully for {emp.full_name}.", "success": True}

    def update_manager_profile(
        self,
        user_id: int,
        full_name: Optional[str] = None,
        email: Optional[str] = None,
    ) -> ManagerProfile:
        """
        Allow showroom managers to update their profile info.
        """
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Manager account not found.")

        if full_name and full_name.strip():
            user.full_name = full_name.strip()
        if email and email.strip():
            user.email = email.strip()

        try:
            user.updated_at = datetime.now(timezone.utc)
            self.db.commit()
            self.db.refresh(user)
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to update manager profile: {str(exc)}",
            )

        branch = self.db.query(Branch).filter(Branch.id == user.branch_id).first()
        return ManagerProfile(
            id=user.id,
            branch_id=branch.id if branch else 1,
            branch_code=branch.code if branch else "YELAHANKA",
            branch_name=branch.name if branch else "Yelahanka",
            username=user.username,
            full_name=user.full_name,
            manager_code=getattr(user, "manager_code", None),
            email=user.email,
            role=user.role,
            is_active=user.is_active,
        )

    def get_super_admin_profile(self) -> ManagerProfile:
        """Return Super Admin identity directly from server-side environment configuration."""
        live_settings = get_live_env_settings()
        return ManagerProfile(
            id=0,
            branch_id=0,
            branch_code="ALL",
            branch_name="All Branches (Enterprise HQ)",
            username="superadmin",
            full_name=live_settings.ADMIN_NAME,
            manager_code=None,
            email=live_settings.ADMIN_EMAIL,
            role="SUPER_ADMIN",
            is_active=True,
        )

    get_admin_profile = get_super_admin_profile
