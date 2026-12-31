import os
import uuid
import json
from datetime import datetime, date, timezone, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status, Body
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_

from backend.app.core.database import get_db
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.core.security import get_password_hash
from backend.app.core.config import settings
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import CustomerActivity
from backend.app.models.hr_dashboard.hr import EmployeePaySlip, EmployeeLeaveRequest
from backend.app.dependencies.auth import get_current_hr
from backend.app.helpers.employee_sync import sync_employee_updates

router = APIRouter(prefix="/api/v1/hr", tags=["HR Portal"])


# -------------------------------------------------------------------------
# HR File Upload (Payslip images / PDFs)
# -------------------------------------------------------------------------
@router.post("/upload-payslip", status_code=status.HTTP_201_CREATED, summary="Upload payslip image or PDF")
async def upload_payslip_file(
    file: UploadFile = File(...),
    current_hr: User = Depends(get_current_hr),
):
    """
    Upload payslip image or PDF document. Accepts JPEG, PNG, WEBP, and PDF up to 10MB.
    """
    content_type = file.content_type.lower() if file.content_type else ""
    allowed_mimes = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "application/pdf": ".pdf",
    }

    if content_type not in allowed_mimes:
        filename_lower = (file.filename or "").lower()
        if filename_lower.endswith(".pdf"):
            ext = ".pdf"
        elif filename_lower.endswith(".png"):
            ext = ".png"
        elif filename_lower.endswith(".webp"):
            ext = ".webp"
        elif filename_lower.endswith(".jpg") or filename_lower.endswith(".jpeg"):
            ext = ".jpg"
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid file format. Please upload JPEG, PNG, WebP image or PDF document.",
            )
    else:
        ext = allowed_mimes[content_type]

    from backend.app.utils.media_storage import get_canonical_media_dir
    media_dir = get_canonical_media_dir()
    os.makedirs(media_dir, exist_ok=True)
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 10MB limit.")

    filename = f"payslip_{uuid.uuid4().hex[:12]}{ext}"
    file_path = os.path.join(media_dir, filename)
    with open(file_path, "wb") as f:
        f.write(contents)

    rel_url = f"/uploads/{filename}"
    return {
        "url": rel_url,
        "file_url": rel_url,
        "filename": filename,
        "message": "Payslip uploaded successfully",
    }


# -------------------------------------------------------------------------
# Branches & Statistics
# -------------------------------------------------------------------------
@router.get("/stats", summary="Get overall HR stats across branches")
def get_hr_stats(
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    total_employees = db.query(Employee).filter(Employee.status == "active").count()
    total_branches = db.query(Branch).count()
    from sqlalchemy import and_
    pending_leaves = (
        db.query(EmployeeLeaveRequest)
        .filter(
            EmployeeLeaveRequest.status == "PENDING",
            or_(
                EmployeeLeaveRequest.assigned_to_role.is_(None),
                and_(
                    EmployeeLeaveRequest.assigned_to_role == "HR",
                    or_(
                        EmployeeLeaveRequest.assigned_to_user_id.is_(None),
                        EmployeeLeaveRequest.assigned_to_user_id == current_hr.id,
                    ),
                ),
            ),
        )
        .count()
    )
    total_payslips = db.query(EmployeePaySlip).count()
    total_customers = db.query(CustomerActivity).count()

    # Branch employee & revenue distribution
    branches = db.query(Branch).all()
    branch_stats = []
    total_rev = 0.0
    for b in branches:
        emp_count = db.query(Employee).filter(Employee.branch_id == b.id, Employee.status == "active").count()
        b_rev = db.query(func.coalesce(func.sum(CustomerActivity.product_value), 0.0))\
            .filter(CustomerActivity.branch_id == b.id, CustomerActivity.status.in_(["Sold", "Exchange"]))\
            .scalar()
        b_rev_float = round(float(b_rev), 2)
        total_rev += b_rev_float
        branch_stats.append({
            "branch_id": b.id,
            "branch_code": b.code,
            "branch_name": b.name,
            "employee_count": emp_count,
            "revenue": b_rev_float,
        })

    return {
        "total_employees": total_employees,
        "total_branches": total_branches,
        "total_revenue": round(total_rev, 2),
        "pending_leaves": pending_leaves,
        "total_payslips": total_payslips,
        "total_customers": total_customers,
        "branch_distribution": branch_stats,
    }


@router.get("/branches", summary="List branches with employee breakdown for HR")
def get_hr_branches(
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    branches = db.query(Branch).order_by(Branch.id).all()
    results = []
    for b in branches:
        emp_count = db.query(Employee).filter(Employee.branch_id == b.id, Employee.status == "active").count()
        managers = db.query(User).filter(User.branch_id == b.id, User.role == "MANAGER").all()
        results.append({
            "id": b.id,
            "code": b.code,
            "name": b.name,
            "city": b.city,
            "address": b.address,
            "phone": b.phone,
            "is_active": b.is_active,
            "employee_count": emp_count,
            "managers": [
                {"id": m.id, "full_name": m.full_name, "username": m.username, "manager_code": m.manager_code}
                for m in managers
            ],
        })
    return results


# -------------------------------------------------------------------------
# Employees Management (All Branches)
# -------------------------------------------------------------------------
@router.get("/employees", summary="List all employees across all branches with filters")
def get_hr_employees(
    branch_id: Optional[int] = None,
    branch_code: Optional[str] = None,
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    query = db.query(Employee)

    if branch_id:
        query = query.filter(Employee.branch_id == branch_id)
    elif branch_code:
        branch = db.query(Branch).filter(func.upper(Branch.code) == branch_code.strip().upper()).first()
        if branch:
            query = query.filter(Employee.branch_id == branch.id)

    if status_filter and status_filter.lower() != "all":
        query = query.filter(Employee.status == status_filter.lower())

    if search:
        s = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(Employee.full_name).like(s),
                func.lower(Employee.employee_code).like(s),
                func.lower(Employee.designation).like(s),
                func.lower(Employee.phone).like(s),
            )
        )

    from backend.app.helpers.employee_sort import employee_code_sort_key

    employees = query.order_by(Employee.branch_id, Employee.full_name).all()
    employees.sort(key=employee_code_sort_key)

    # Enrich with branch info
    branches_map = {b.id: b for b in db.query(Branch).all()}
    results = []
    for emp in employees:
        branch = branches_map.get(emp.branch_id)
        results.append({
            "id": emp.id,
            "branch_id": emp.branch_id,
            "branch_code": branch.code if branch else "UNKNOWN",
            "branch_name": branch.name if branch else "Unknown Branch",
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "phone": emp.phone or "",
            "email": emp.email or "",
            "email_verified": bool(getattr(emp, "email_verified", False)),
            "designation": emp.designation or "Sales Executive",
            "department": emp.department or "Sales & Showroom Operations",
            "date_of_joining": emp.date_of_joining.isoformat() if emp.date_of_joining else None,
            "status": emp.status,
            "notes": emp.notes or "",
            "created_at": emp.created_at.isoformat() if emp.created_at else None,
        })
    return results


@router.post("/employees", status_code=status.HTTP_201_CREATED, summary="Add new employee via HR")
def create_hr_employee(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    branch_id = payload.get("branch_id")
    if not branch_id:
        branch_code = payload.get("branch_code")
        if branch_code:
            branch = db.query(Branch).filter(func.upper(Branch.code) == branch_code.strip().upper()).first()
            if branch:
                branch_id = branch.id
    if not branch_id:
        default_b = db.query(Branch).first()
        branch_id = default_b.id if default_b else 1

    emp_code = (payload.get("employee_code") or "").strip().upper()
    full_name = (payload.get("full_name") or "").strip()

    if not full_name:
        raise HTTPException(status_code=400, detail="Employee full name is required.")

    if not emp_code:
        raise HTTPException(status_code=400, detail="Employee code is required.")

    # Check duplicate
    existing = db.query(Employee).filter(
        Employee.branch_id == branch_id,
        func.upper(Employee.employee_code) == emp_code,
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Employee code '{emp_code}' already exists in this branch.")

    doj_str = payload.get("date_of_joining")
    doj = date.today()
    if doj_str:
        try:
            doj = datetime.strptime(doj_str[:10], "%Y-%m-%d").date()
        except Exception:
            pass

    raw_pwd = (payload.get("password") or "").strip()
    if raw_pwd and len(raw_pwd) < 6:
        raise HTTPException(status_code=400, detail="Employee password must be at least 6 characters.")

    new_emp = Employee(
        branch_id=branch_id,
        employee_code=emp_code,
        full_name=full_name,
        phone=(payload.get("phone") or "").strip(),
        email=(payload.get("email") or "").strip() or None,
        hashed_password=get_password_hash(raw_pwd) if raw_pwd else None,
        designation=(payload.get("designation") or "Sales Executive").strip(),
        department=(payload.get("department") or "Sales & Showroom Operations").strip(),
        date_of_joining=doj,
        status="active",
        notes=payload.get("notes") or "",
    )
    db.add(new_emp)
    commit_or_rollback(db, "Failed to create employee.")
    db.refresh(new_emp)
    sync_employee_updates(db, new_emp)

    return {
        "id": new_emp.id,
        "branch_id": new_emp.branch_id,
        "employee_code": new_emp.employee_code,
        "full_name": new_emp.full_name,
        "message": f"Employee {new_emp.full_name} ({new_emp.employee_code}) added successfully.",
    }


@router.post("/managers", status_code=status.HTTP_201_CREATED, summary="Add new manager via HR")
def create_hr_manager(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    branch_id = payload.get("branch_id")
    if not branch_id:
        branch_code = payload.get("branch_code")
        if branch_code:
            branch = db.query(Branch).filter(func.upper(Branch.code) == branch_code.strip().upper()).first()
            if branch:
                branch_id = branch.id
    if not branch_id:
        default_b = db.query(Branch).first()
        branch_id = default_b.id if default_b else 1

    full_name = (payload.get("full_name") or "").strip()
    username = (payload.get("username") or "").strip()
    raw_pwd = (payload.get("password") or "").strip()
    emp_code = (payload.get("employee_code") or "").strip().upper()
    designation = (payload.get("designation") or "FLOOR MANAGER").strip()
    notes = (payload.get("notes") or "").strip()

    if not full_name:
        raise HTTPException(status_code=400, detail="Manager full name is required.")
    if not username:
        raise HTTPException(status_code=400, detail="Manager login username is required.")
    if not raw_pwd or len(raw_pwd) < 6:
        raise HTTPException(status_code=400, detail="Manager password must be at least 6 characters.")

    existing_user = db.query(User).filter(func.upper(User.username) == username.upper()).first()
    if existing_user:
        raise HTTPException(status_code=400, detail=f"Username '{username}' already exists.")

    if not emp_code:
        raise HTTPException(status_code=400, detail="Employee code is required.")

    existing_emp = db.query(Employee).filter(
        Employee.branch_id == branch_id,
        func.upper(Employee.employee_code) == emp_code,
    ).first()
    if existing_emp:
        raise HTTPException(status_code=400, detail=f"Employee code '{emp_code}' already exists in this branch.")

    doj_str = payload.get("date_of_joining")
    doj = date.today()
    if doj_str:
        try:
            doj = datetime.strptime(doj_str[:10], "%Y-%m-%d").date()
        except Exception:
            pass

    email_val = (payload.get("email") or "").strip() or f"{username.lower()}@sirisamruddhigold.com"
    pwd_hash = get_password_hash(raw_pwd)

    new_user = User(
        username=username,
        email=email_val,
        full_name=full_name,
        role="MANAGER",
        branch_id=branch_id,
        hashed_password=pwd_hash,
        is_active=True,
    )
    db.add(new_user)

    new_emp = Employee(
        branch_id=branch_id,
        employee_code=emp_code,
        full_name=full_name,
        phone=(payload.get("phone") or "").strip(),
        email=(payload.get("email") or "").strip() or None,
        hashed_password=pwd_hash,
        designation=designation,
        department="Management",
        date_of_joining=doj,
        status="active",
        notes=notes,
    )
    db.add(new_emp)
    commit_or_rollback(db, "Failed to create manager.")
    db.refresh(new_user)
    db.refresh(new_emp)
    sync_employee_updates(db, new_emp)

    return {
        "id": new_user.id,
        "employee_id": new_emp.id,
        "employee_code": new_emp.employee_code,
        "username": new_user.username,
        "full_name": new_user.full_name,
        "branch_id": new_user.branch_id,
        "designation": new_emp.designation,
        "notes": new_emp.notes,
        "message": f"Manager {new_user.full_name} ({new_user.username}) added successfully.",
    }


@router.get("/me", summary="Get current logged in HR profile")
def get_hr_me(
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    branch = db.query(Branch).filter(Branch.id == current_hr.branch_id).first() if current_hr.branch_id else None
    return {
        "id": current_hr.id,
        "username": current_hr.username,
        "full_name": current_hr.full_name,
        "email": current_hr.email or "",
        "email_verified": bool(getattr(current_hr, "email_verified", False)),
        "role": "HR",
        "branch_id": current_hr.branch_id or 1,
        "branch_code": branch.code if branch else "ALL",
        "branch_name": branch.name if branch else "All Showrooms",
        "is_active": True,
        "created_at": current_hr.created_at.isoformat() if getattr(current_hr, "created_at", None) else None,
    }


@router.put("/me", summary="Update current logged in HR profile")
def update_hr_me(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    full_name = (payload.get("full_name") or "").strip()
    if not full_name:
        raise HTTPException(status_code=400, detail="Full name is required.")
    current_hr.full_name = full_name
    commit_or_rollback(db, "Failed to update HR profile.")
    db.refresh(current_hr)
    branch = db.query(Branch).filter(Branch.id == current_hr.branch_id).first() if current_hr.branch_id else None
    return {
        "id": current_hr.id,
        "username": current_hr.username,
        "full_name": current_hr.full_name,
        "email": current_hr.email or "",
        "email_verified": bool(getattr(current_hr, "email_verified", False)),
        "role": "HR",
        "branch_id": current_hr.branch_id or 1,
        "branch_code": branch.code if branch else "ALL",
        "branch_name": branch.name if branch else "All Showrooms",
        "is_active": True,
        "message": "HR profile updated successfully.",
    }


@router.get("/employees/{employee_id}", summary="Get employee detailed profile & overview for HR")
def get_hr_employee_overview(
    employee_id: int,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")

    prev_branch_id = emp.branch_id
    prev_full_name = emp.full_name

    branch = db.query(Branch).filter(Branch.id == emp.branch_id).first()

    # Calculate statistics
    activities = db.query(CustomerActivity).filter(CustomerActivity.employee_id == emp.id).all()
    total_customers_attended = len(activities)
    sold_activities = [a for a in activities if a.status in ["Sold", "Exchange"] or (a.product_value or 0) > 0]
    total_sold_count = len(sold_activities)
    total_sales_value = sum(float(a.product_value or 0) for a in sold_activities)

    # Count schemes enrolled
    schemes_count = 0
    schemes_amount = 0.0
    for a in activities:
        if a.breakdown:
            try:
                items = json.loads(a.breakdown)
                if isinstance(items, list):
                    for it in items:
                        if isinstance(it, dict) and (it.get("has_scheme") or it.get("scheme_name")):
                            schemes_count += 1
                            schemes_amount += float(it.get("scheme_amount") or 0.0)
            except Exception:
                pass

    # Review & Scheme/Conversion Points
    from backend.app.services.shared.points_service import calculate_employee_points
    pts = calculate_employee_points(db, emp.id)
    g_pts = pts["google_review_points"]
    v_pts = pts["video_review_points"]
    f_pts = pts["feedback_points"]

    # Payslips issued count
    payslips_count = db.query(EmployeePaySlip).filter(EmployeePaySlip.employee_id == emp.id).count()

    # Leaves count
    leaves = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.employee_id == emp.id).all()
    approved_leaves = len([l for l in leaves if l.status == "APPROVED"])
    pending_leaves = len([l for l in leaves if l.status == "PENDING"])

    # Recent 5 activities
    recent_acts = []
    for a in sorted(activities, key=lambda x: (x.activity_date, x.id), reverse=True)[:5]:
        recent_acts.append({
            "id": a.id,
            "date": a.activity_date.isoformat() if a.activity_date else "",
            "customer_name": a.customer_name or "Walk-in Customer",
            "phone_number": a.phone_number or "",
            "status": a.status or "Walkin",
            "product_value": a.product_value or 0.0,
            "approval_status": a.approval_status or "PENDING",
        })

    return {
        "id": emp.id,
        "branch_id": emp.branch_id,
        "branch_code": branch.code if branch else "UNKNOWN",
        "branch_name": branch.name if branch else "Unknown Branch",
        "employee_code": emp.employee_code,
        "full_name": emp.full_name,
        "phone": emp.phone or "",
        "email": emp.email or "",
        "email_verified": bool(getattr(emp, "email_verified", False)),
        "designation": emp.designation or "Sales Executive",
        "department": emp.department or "Sales & Showroom Operations",
        "date_of_joining": emp.date_of_joining.isoformat() if emp.date_of_joining else None,
        "status": emp.status,
        "notes": emp.notes or "",
        "created_at": emp.created_at.isoformat() if emp.created_at else None,
        "metrics": {
            "total_customers_attended": total_customers_attended,
            "total_sold_count": total_sold_count,
            "total_sales_value": round(total_sales_value, 2),
            "schemes_count": schemes_count,
            "schemes_amount": round(schemes_amount, 2),
            "google_review_points": g_pts,
            "video_review_points": v_pts,
            "feedback_points": f_pts,
            "scheme_points": pts["scheme_points"],
            "conversion_points": pts["conversion_points"],
            "total_points": pts["total_points"],
            "payslips_issued": payslips_count,
            "approved_leaves": approved_leaves,
            "pending_leaves": pending_leaves,
        },
        "recent_activities": recent_acts,
    }


@router.put("/employees/{employee_id}", summary="Edit / Update employee details via HR")
def update_hr_employee(
    employee_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")

    prev_branch_id = emp.branch_id
    prev_full_name = emp.full_name

    if "full_name" in payload and payload["full_name"]:
        emp.full_name = str(payload["full_name"]).strip()

    if "employee_code" in payload and payload["employee_code"]:
        new_code = str(payload["employee_code"]).strip().upper()
        if new_code != emp.employee_code:
            existing = db.query(Employee).filter(
                Employee.branch_id == emp.branch_id,
                Employee.employee_code == new_code,
                Employee.id != emp.id,
            ).first()
            if existing:
                raise HTTPException(status_code=400, detail=f"Employee code '{new_code}' already exists.")
            emp.employee_code = new_code

    if "phone" in payload:
        emp.phone = str(payload["phone"] or "").strip()

    if "email" in payload:
        emp.email = str(payload["email"] or "").strip() or None

    if "designation" in payload and payload["designation"]:
        emp.designation = str(payload["designation"]).strip()

    if "department" in payload and payload["department"]:
        emp.department = str(payload["department"]).strip()

    if "status" in payload and payload["status"]:
        emp.status = str(payload["status"]).strip().lower()

    if "notes" in payload:
        emp.notes = str(payload["notes"] or "").strip()

    if "date_of_joining" in payload and payload["date_of_joining"]:
        try:
            emp.date_of_joining = datetime.strptime(str(payload["date_of_joining"])[:10], "%Y-%m-%d").date()
        except Exception:
            pass

    if "branch_id" in payload and payload["branch_id"]:
        new_b_id = int(payload["branch_id"])
        b_exists = db.query(Branch).filter(Branch.id == new_b_id).first()
        if b_exists:
            emp.branch_id = new_b_id
    elif "branch_code" in payload and payload["branch_code"]:
        b_exists = db.query(Branch).filter(func.upper(Branch.code) == str(payload["branch_code"]).strip().upper()).first()
        if b_exists:
            emp.branch_id = b_exists.id

    commit_or_rollback(db, "Failed to update employee.")
    db.refresh(emp)
    sync_employee_updates(db, emp, prev_branch_id=prev_branch_id, prev_full_name=prev_full_name)

    return {
        "id": emp.id,
        "employee_code": emp.employee_code,
        "full_name": emp.full_name,
        "branch_id": emp.branch_id,
        "designation": emp.designation,
        "status": emp.status,
        "message": f"Employee {emp.full_name} updated successfully.",
    }


@router.delete("/employees/{employee_id}", summary="Delete employee record via HR")
def delete_hr_employee(
    employee_id: int,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")

    prev_branch_id = emp.branch_id
    prev_full_name = emp.full_name

    emp_name = emp.full_name
    emp_code = emp.employee_code

    # Clean up dependent foreign keys and cascades safely
    from backend.app.services.shared.employee_cleanup import delete_employee_with_dependencies
    delete_employee_with_dependencies(db, emp)

    return {
        "message": f"Employee {emp_name} ({emp_code}) deleted successfully.",
        "id": employee_id,
    }


# -------------------------------------------------------------------------
# Customer Records Across All Branches
# -------------------------------------------------------------------------
@router.get("/customers", summary="List customer activities across all branches for HR")
def get_hr_customers(
    branch_id: Optional[int] = None,
    branch_code: Optional[str] = None,
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    limit: int = Query(500, ge=1, le=5000),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    query = db.query(CustomerActivity).outerjoin(Employee, CustomerActivity.employee_id == Employee.id)

    if branch_id:
        query = query.filter(CustomerActivity.branch_id == branch_id)
    elif branch_code:
        branch = db.query(Branch).filter(func.upper(Branch.code) == branch_code.strip().upper()).first()
        if branch:
            query = query.filter(CustomerActivity.branch_id == branch.id)

    if status_filter and status_filter.lower() != "all":
        query = query.filter(CustomerActivity.status == status_filter)

    if search:
        s = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(CustomerActivity.customer_name).like(s),
                func.lower(CustomerActivity.phone_number).like(s),
                func.lower(CustomerActivity.whatsapp_number).like(s),
                func.lower(CustomerActivity.visit_source).like(s),
                func.lower(CustomerActivity.visit_source_note).like(s),
                func.lower(Employee.full_name).like(s),
                func.lower(Employee.employee_code).like(s),
                func.lower(CustomerActivity.notes).like(s),
            )
        )

    actual_limit = int(limit.default if hasattr(limit, "default") else limit)
    activities = query.order_by(desc(CustomerActivity.activity_date), desc(CustomerActivity.id)).limit(actual_limit).all()

    branches_map = {b.id: b for b in db.query(Branch).all()}
    employees_map = {e.id: e for e in db.query(Employee).all()}
    managers_map = {u.id: u for u in db.query(User).all()}
    results = []
    for act in activities:
        b = branches_map.get(act.branch_id)
        emp = employees_map.get(act.employee_id)
        rev = managers_map.get(act.reviewed_by_id) if act.reviewed_by_id else None
        results.append({
            "id": act.id,
            "branch_id": act.branch_id,
            "branch_name": b.name if b else "Showroom",
            "branch_code": b.code if b else "SHOWROOM",
            "employee_id": act.employee_id,
            "employee_name": emp.full_name if emp else "",
            "employee_code": emp.employee_code if emp else "",
            "customer_name": act.customer_name or "Walk-in Customer",
            "phone_number": act.phone_number or "",
            "whatsapp_number": getattr(act, "whatsapp_number", "") or "",
            "visit_source": getattr(act, "visit_source", None),
            "visit_source_note": getattr(act, "visit_source_note", None),
            "supported_by_type": getattr(act, "supported_by_type", None),
            "supported_by_note": getattr(act, "supported_by_note", None),
            "referred_to_other_counter": bool(getattr(act, "referred_to_other_counter", False)),
            "referred_counter_note": getattr(act, "referred_counter_note", None),
            "is_random_visit": bool(getattr(act, "is_random_visit", False)),
            "activity_date": act.activity_date.isoformat() if act.activity_date else "",
            "status": act.status or "Walkin",
            "product_value": act.product_value or 0.0,
            "product_id": "",
            "approval_status": act.approval_status or "PENDING",
            "approved_by_name": rev.full_name if rev else "",
            "notes": act.notes or "",
            "breakdown": act.breakdown,
            "customers_count": act.customers_count or 1,
            "created_at": act.created_at.isoformat() if act.created_at else "",
        })
    return results


# -------------------------------------------------------------------------
# Revenue & Sales Intelligence Across Branches (HR)
# -------------------------------------------------------------------------
@router.get("/revenue", summary="Get consolidated and branch-segregated revenue for HR")
def get_hr_revenue(
    branch_id: Optional[int] = None,
    branch_code: Optional[str] = None,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    date_filter: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(2500, ge=1, le=10000),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    """
    Returns segregated and consolidated revenue metrics, customer purchase transactions,
    and savings scheme records across all 3 showroom branches (Yelahanka, Kolar, Udupi).
    """
    query = db.query(CustomerActivity).outerjoin(Employee, CustomerActivity.employee_id == Employee.id)

    if branch_id:
        query = query.filter(CustomerActivity.branch_id == branch_id)
    elif branch_code and branch_code.strip().upper() != "ALL":
        branch = db.query(Branch).filter(func.upper(Branch.code) == branch_code.strip().upper()).first()
        if branch:
            query = query.filter(CustomerActivity.branch_id == branch.id)

    # Date filter presets
    today = date.today()
    parsed_from = None
    parsed_to = None

    if date_filter:
        df = date_filter.lower().strip()
        if df == "today":
            parsed_from = today
            parsed_to = today
        elif df == "yesterday":
            parsed_from = today - timedelta(days=1)
            parsed_to = today - timedelta(days=1)
        elif df == "this_week":
            parsed_from = today - timedelta(days=7)
            parsed_to = today
        elif df == "this_month":
            parsed_from = date(today.year, today.month, 1)
            parsed_to = today
        elif df == "last_month":
            first_this_month = date(today.year, today.month, 1)
            last_prev_month = first_this_month - timedelta(days=1)
            first_prev_month = date(last_prev_month.year, last_prev_month.month, 1)
            parsed_from = first_prev_month
            parsed_to = last_prev_month

    if from_date:
        try:
            parsed_from = datetime.strptime(from_date.strip()[:10], "%Y-%m-%d").date()
        except ValueError:
            pass

    if to_date:
        try:
            parsed_to = datetime.strptime(to_date.strip()[:10], "%Y-%m-%d").date()
        except ValueError:
            pass

    if parsed_from:
        query = query.filter(CustomerActivity.activity_date >= parsed_from)
    if parsed_to:
        query = query.filter(CustomerActivity.activity_date <= parsed_to)

    if search:
        s = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(CustomerActivity.customer_name).like(s),
                func.lower(CustomerActivity.phone_number).like(s),
                func.lower(CustomerActivity.whatsapp_number).like(s),
                func.lower(CustomerActivity.visit_source).like(s),
                func.lower(CustomerActivity.visit_source_note).like(s),
                func.lower(Employee.full_name).like(s),
                func.lower(Employee.employee_code).like(s),
                func.lower(CustomerActivity.notes).like(s),
            )
        )

    actual_limit = int(limit.default if hasattr(limit, "default") else limit)
    activities = query.order_by(desc(CustomerActivity.activity_date), desc(CustomerActivity.id)).limit(actual_limit).all()

    branches_map = {b.id: b for b in db.query(Branch).all()}
    employees_map = {e.id: e for e in db.query(Employee).all()}
    managers_map = {u.id: u for u in db.query(User).all()}

    total_gross_revenue = 0.0
    total_sold_count = 0
    total_schemes_volume = 0.0
    total_schemes_count = 0

    branch_breakdown = {}
    for b_id, b_obj in branches_map.items():
        branch_breakdown[b_obj.code] = {
            "branch_id": b_id,
            "branch_code": b_obj.code,
            "branch_name": b_obj.name,
            "city": b_obj.city or "",
            "revenue": 0.0,
            "sold_count": 0,
            "schemes_volume": 0.0,
            "schemes_count": 0,
        }

    formatted_activities = []
    for act in activities:
        b = branches_map.get(act.branch_id)
        emp = employees_map.get(act.employee_id)
        rev = managers_map.get(act.reviewed_by_id) if act.reviewed_by_id else None

        val = float(act.product_value or 0.0)
        status_norm = (act.status or "").strip()
        is_sold_or_exchange = status_norm in ["Sold", "Exchange"] or val > 0

        if is_sold_or_exchange:
            total_gross_revenue += val
            if status_norm == "Sold":
                total_sold_count += 1
            if b and b.code in branch_breakdown:
                branch_breakdown[b.code]["revenue"] += val
                if status_norm == "Sold":
                    branch_breakdown[b.code]["sold_count"] += 1

        # Check breakdown for savings schemes
        if act.breakdown:
            try:
                items = json.loads(act.breakdown)
                if isinstance(items, list):
                    for it in items:
                        if isinstance(it, dict) and (it.get("has_scheme") or it.get("scheme_name")):
                            amt = float(it.get("scheme_amount") or 0.0)
                            total_schemes_volume += amt
                            total_schemes_count += 1
                            if b and b.code in branch_breakdown:
                                branch_breakdown[b.code]["schemes_volume"] += amt
                                branch_breakdown[b.code]["schemes_count"] += 1
            except Exception:
                pass

        # Extract product_id and product_name if available in breakdown
        prod_id = ""
        prod_name = ""
        if act.breakdown:
            try:
                items = json.loads(act.breakdown)
                if isinstance(items, list):
                    for it in items:
                        if isinstance(it, dict):
                            if it.get("product_id") and not prod_id:
                                prod_id = str(it.get("product_id"))
                            if it.get("product_name") and not prod_name:
                                prod_name = str(it.get("product_name"))
            except Exception:
                pass

        formatted_activities.append({
            "id": act.id,
            "branch_id": act.branch_id,
            "branch_name": b.name if b else "Showroom",
            "branch_code": b.code if b else "SHOWROOM",
            "employee_id": act.employee_id,
            "employee_name": emp.full_name if emp else "",
            "employee_code": emp.employee_code if emp else "",
            "customer_name": act.customer_name or "Walk-in Customer",
            "phone_number": act.phone_number or "",
            "whatsapp_number": getattr(act, "whatsapp_number", "") or "",
            "visit_source": getattr(act, "visit_source", None),
            "visit_source_note": getattr(act, "visit_source_note", None),
            "supported_by_type": getattr(act, "supported_by_type", None),
            "supported_by_note": getattr(act, "supported_by_note", None),
            "referred_to_other_counter": bool(getattr(act, "referred_to_other_counter", False)),
            "referred_counter_note": getattr(act, "referred_counter_note", None),
            "is_random_visit": bool(getattr(act, "is_random_visit", False)),
            "activity_date": act.activity_date.isoformat() if act.activity_date else "",
            "status": act.status or "Walkin",
            "product_value": val,
            "product_id": prod_id,
            "product_name": prod_name,
            "approval_status": act.approval_status or "PENDING",
            "approved_by_name": rev.full_name if rev else "",
            "notes": act.notes or "",
            "breakdown": act.breakdown,
            "customers_count": act.customers_count or 1,
            "created_at": act.created_at.isoformat() if act.created_at else "",
        })

    return {
        "summary": {
            "total_gross_revenue": round(total_gross_revenue, 2),
            "total_sold_count": total_sold_count,
            "total_schemes_volume": round(total_schemes_volume, 2),
            "total_schemes_count": total_schemes_count,
            "total_records": len(formatted_activities),
        },
        "branch_breakdown": list(branch_breakdown.values()),
        "activities": formatted_activities,
    }


# -------------------------------------------------------------------------
# Pay Slips Management
# -------------------------------------------------------------------------
@router.get("/payslips", summary="List all issued employee pay slips")
def get_hr_payslips(
    branch_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    month: Optional[str] = None,
    year: Optional[int] = None,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    query = db.query(EmployeePaySlip)

    if branch_id:
        query = query.filter(EmployeePaySlip.branch_id == branch_id)
    if employee_id:
        query = query.filter(EmployeePaySlip.employee_id == employee_id)
    if month:
        query = query.filter(func.lower(EmployeePaySlip.month) == month.strip().lower())
    if year:
        query = query.filter(EmployeePaySlip.year == year)

    records = query.order_by(desc(EmployeePaySlip.year), desc(EmployeePaySlip.id)).all()

    branches_map = {b.id: b for b in db.query(Branch).all()}
    employees_map = {e.id: e for e in db.query(Employee).all()}

    results = []
    for slip in records:
        branch = branches_map.get(slip.branch_id)
        emp = employees_map.get(slip.employee_id)
        results.append({
            "id": slip.id,
            "branch_id": slip.branch_id,
            "branch_name": branch.name if branch else "Showroom",
            "branch_code": branch.code if branch else "SHOWROOM",
            "employee_id": slip.employee_id,
            "employee_name": emp.full_name if emp else "Employee",
            "employee_code": emp.employee_code if emp else "",
            "employee_designation": emp.designation if emp else "Staff",
            "month": slip.month,
            "year": slip.year,
            "pay_period": slip.pay_period or f"{slip.month} {slip.year}",
            "amount": slip.amount or 0.0,
            "notes": slip.notes or "",
            "file_url": slip.file_url,
            "issued_date": slip.issued_date.isoformat() if slip.issued_date else "",
            "created_at": slip.created_at.isoformat() if slip.created_at else "",
        })
    return results


@router.post("/payslips", status_code=status.HTTP_201_CREATED, summary="Create and issue pay slip")
def create_hr_payslip(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    employee_id = payload.get("employee_id")
    file_url = (payload.get("file_url") or "").strip()
    month = (payload.get("month") or "").strip()
    year = payload.get("year") or datetime.now().year

    if not employee_id:
        raise HTTPException(status_code=400, detail="Employee selection is required.")
    if not file_url:
        raise HTTPException(status_code=400, detail="Pay slip document/image file is required.")
    if not month:
        raise HTTPException(status_code=400, detail="Pay period month is required.")

    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")

    prev_branch_id = emp.branch_id
    prev_full_name = emp.full_name

    amount = float(payload.get("amount") or 0.0)
    notes = (payload.get("notes") or "").strip()
    pay_period = (payload.get("pay_period") or f"{month} {year}").strip()

    payslip = EmployeePaySlip(
        branch_id=emp.branch_id,
        employee_id=emp.id,
        month=month,
        year=int(year),
        pay_period=pay_period,
        amount=amount,
        notes=notes,
        file_url=file_url,
        issued_date=date.today(),
    )
    db.add(payslip)
    commit_or_rollback(db, "Failed to create pay slip.")
    db.refresh(payslip)

    return {
        "id": payslip.id,
        "employee_id": payslip.employee_id,
        "employee_name": emp.full_name,
        "pay_period": payslip.pay_period,
        "month": payslip.month,
        "year": payslip.year,
        "amount": payslip.amount,
        "notes": payslip.notes,
        "file_url": payslip.file_url,
        "message": f"Pay slip for {emp.full_name} ({payslip.pay_period}) issued successfully.",
    }


@router.put("/payslips/{slip_id}", summary="Edit / Update an issued pay slip")
def update_hr_payslip(
    slip_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    slip = db.query(EmployeePaySlip).filter(EmployeePaySlip.id == slip_id).first()
    if not slip:
        raise HTTPException(status_code=404, detail="Pay slip record not found.")

    if "employee_id" in payload and payload["employee_id"]:
        new_emp = db.query(Employee).filter(Employee.id == int(payload["employee_id"])).first()
        if new_emp:
            slip.employee_id = new_emp.id
            slip.branch_id = new_emp.branch_id

    if "month" in payload and payload["month"]:
        slip.month = str(payload["month"]).strip()
    if "year" in payload and payload["year"]:
        slip.year = int(payload["year"])
    if "amount" in payload and payload["amount"] is not None:
        try:
            slip.amount = float(payload["amount"])
        except (ValueError, TypeError):
            pass
    if "notes" in payload:
        slip.notes = str(payload["notes"] or "").strip()
    if "file_url" in payload and payload["file_url"]:
        slip.file_url = str(payload["file_url"]).strip()

    # Recompute pay_period if month or year updated
    if "pay_period" in payload and payload["pay_period"]:
        slip.pay_period = str(payload["pay_period"]).strip()
    else:
        slip.pay_period = f"{slip.month} {slip.year}"

    commit_or_rollback(db, "Failed to update pay slip.")
    db.refresh(slip)

    emp = db.query(Employee).filter(Employee.id == slip.employee_id).first()
    return {
        "id": slip.id,
        "employee_id": slip.employee_id,
        "employee_name": emp.full_name if emp else "",
        "pay_period": slip.pay_period,
        "month": slip.month,
        "year": slip.year,
        "amount": slip.amount,
        "notes": slip.notes,
        "file_url": slip.file_url,
        "message": "Pay slip record updated successfully.",
    }


@router.delete("/payslips/{slip_id}", summary="Delete an issued pay slip")
def delete_hr_payslip(
    slip_id: int,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    slip = db.query(EmployeePaySlip).filter(EmployeePaySlip.id == slip_id).first()
    if not slip:
        raise HTTPException(status_code=404, detail="Pay slip record not found.")

    db.delete(slip)
    commit_or_rollback(db, "Failed to delete pay slip.")
    return {"message": "Pay slip deleted successfully.", "id": slip_id}


@router.get("/payslips/{slip_id}/file", summary="Stream or download payslip file directly")
def download_hr_payslip_file(
    slip_id: int,
    download: bool = Query(False, description="Set to true to force attachment download"),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    slip = db.query(EmployeePaySlip).filter(EmployeePaySlip.id == slip_id).first()
    if not slip:
        raise HTTPException(status_code=404, detail="Pay slip record not found.")

    file_url = (slip.file_url or "").strip()
    if not file_url:
        raise HTTPException(status_code=404, detail="No file attached to this payslip.")

    from backend.app.utils.media_storage import resolve_media_file_path
    file_path = resolve_media_file_path(file_url)
    if not file_path:
        raise HTTPException(status_code=404, detail="Payslip file does not exist on server storage.")

    media_type = "application/pdf" if file_path.lower().endswith(".pdf") else "image/jpeg"
    emp = db.query(Employee).filter(Employee.id == slip.employee_id).first()
    clean_name = (emp.employee_code or emp.full_name if emp else "Employee").replace(" ", "_")
    clean_period = (slip.pay_period or f"{slip.month}_{slip.year}").replace(" ", "_")
    ext = file_path.split(".")[-1]
    download_filename = f"Payslip_{clean_name}_{clean_period}.{ext}"

    headers = {}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{download_filename}"'
    else:
        headers["Content-Disposition"] = f'inline; filename="{download_filename}"'

    return FileResponse(file_path, media_type=media_type, headers=headers)


# -------------------------------------------------------------------------
# Leave Requests Queue & Approvals (HR)
# -------------------------------------------------------------------------
@router.get("/leaves", summary="List leave requests across all branches for HR")
def get_hr_leaves(
    branch_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    date_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    query = db.query(EmployeeLeaveRequest)

    if branch_id:
        query = query.filter(EmployeeLeaveRequest.branch_id == branch_id)
    if status_filter and status_filter.lower() != "all":
        query = query.filter(EmployeeLeaveRequest.status == status_filter.upper())

    today_dt = date.today()
    if date_filter == "today":
        query = query.filter(EmployeeLeaveRequest.from_date == today_dt)
    elif date_filter == "yesterday":
        query = query.filter(EmployeeLeaveRequest.from_date == today_dt - timedelta(days=1))
    elif date_filter == "this_week":
        query = query.filter(EmployeeLeaveRequest.from_date >= today_dt - timedelta(days=7))
    elif date_filter == "this_month":
        query = query.filter(EmployeeLeaveRequest.from_date >= today_dt.replace(day=1))
    elif date_filter == "last_month":
        first_this_month = today_dt.replace(day=1)
        last_prev_month = first_this_month - timedelta(days=1)
        first_prev_month = last_prev_month.replace(day=1)
        query = query.filter(
            EmployeeLeaveRequest.from_date >= first_prev_month,
            EmployeeLeaveRequest.from_date <= last_prev_month,
        )

    if from_date:
        query = query.filter(EmployeeLeaveRequest.from_date >= from_date)
    if to_date:
        query = query.filter(EmployeeLeaveRequest.from_date <= to_date)

    records = query.order_by(
        desc(EmployeeLeaveRequest.status == "PENDING"),
        desc(EmployeeLeaveRequest.created_at),
    ).all()

    branches_map = {b.id: b for b in db.query(Branch).all()}
    employees_map = {e.id: e for e in db.query(Employee).all()}

    results = []
    for req in records:
        branch = branches_map.get(req.branch_id)
        emp = employees_map.get(req.employee_id)
        assigned_role = getattr(req, "assigned_to_role", None)
        assigned_uid = getattr(req, "assigned_to_user_id", None)
        can_review = (assigned_role is None) or (
            assigned_role == "HR" and (assigned_uid is None or assigned_uid == current_hr.id)
        )
        results.append({
            "id": req.id,
            "branch_id": req.branch_id,
            "branch_name": branch.name if branch else "Showroom",
            "branch_code": branch.code if branch else "SHOWROOM",
            "employee_id": req.employee_id,
            "employee_name": emp.full_name if emp else "Staff Member",
            "employee_code": emp.employee_code if emp else "",
            "employee_designation": emp.designation if emp else "Sales Executive",
            "leave_type": req.leave_type,
            "subject": req.subject,
            "message": req.message,
            "from_date": req.from_date.isoformat() if req.from_date else "",
            "to_date": req.to_date.isoformat() if req.to_date else "",
            "days_count": req.days_count,
            "status": req.status,
            "reviewed_by_id": req.reviewed_by_id,
            "reviewed_by_name": req.reviewed_by_name,
            "rejection_reason": req.rejection_reason,
            "assigned_to_role": assigned_role,
            "assigned_to_user_id": assigned_uid,
            "assigned_to_name": getattr(req, "assigned_to_name", None),
            "assigned_by_name": getattr(req, "assigned_by_name", None),
            "assignment_history": json.loads(req.assignment_history) if getattr(req, "assignment_history", None) else [],
            "can_review": can_review,
            "created_at": req.created_at.isoformat() if req.created_at else "",
            "updated_at": req.updated_at.isoformat() if req.updated_at else "",
        })
    return results


@router.get("/leaves/assignees", summary="List valid assignees (Admin, all Managers) for HR leave requests")
def get_hr_leave_assignees(
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.services.hr_dashboard.leave_service import list_leave_assignees
    return [
        a for a in list_leave_assignees(db)
        if str(a.get("role") or "").upper() != "HR"
    ]


@router.post("/leaves/{leave_id}/assign", summary="Assign a pending leave request by HR")
def assign_hr_leave(
    leave_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.services.hr_dashboard.leave_service import assign_leave_request
    req = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.id == leave_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Leave request not found.")
    updated = assign_leave_request(
        db=db,
        req=req,
        target_role=payload.get("target_role", ""),
        target_user_id=payload.get("target_user_id"),
        actor_role="HR",
        actor_user_id=current_hr.id,
        actor_label=f"HR ({current_hr.full_name})",
    )
    return {
        "id": updated.id,
        "assigned_to_role": updated.assigned_to_role,
        "assigned_to_user_id": updated.assigned_to_user_id,
        "assigned_to_name": updated.assigned_to_name,
        "assigned_by_name": updated.assigned_by_name,
        "message": f"Leave request #{updated.id} assigned to {updated.assigned_to_name}.",
    }


@router.post("/leaves/{leave_id}/review", summary="Approve or reject leave request by HR")
def review_hr_leave(
    leave_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.services.hr_dashboard.leave_service import ensure_can_review_leave
    req = db.query(EmployeeLeaveRequest).filter(EmployeeLeaveRequest.id == leave_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Leave request not found.")
    ensure_can_review_leave(req, "HR", current_hr.id)

    decision = (payload.get("status") or "").strip().upper()
    if decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(status_code=400, detail="Status must be either 'APPROVED' or 'REJECTED'.")

    reason = (payload.get("rejection_reason") or payload.get("notes") or "").strip()

    req.status = decision
    req.reviewed_by_id = current_hr.id
    req.reviewed_by_name = f"HR ({current_hr.full_name})"
    req.rejection_reason = reason or None
    req.updated_at = datetime.now(timezone.utc)

    commit_or_rollback(db, "Failed to update leave request.")
    db.refresh(req)

    return {
        "id": req.id,
        "status": req.status,
        "reviewed_by_name": req.reviewed_by_name,
        "rejection_reason": req.rejection_reason,
        "message": f"Leave request #{req.id} marked as {decision}.",
    }


# -------------------------------------------------------------------------
# Review Points Leaderboard & Verification (HR)
# -------------------------------------------------------------------------
@router.get("/review-points", summary="Get employee review points leaderboard and review submissions across branches")
def get_hr_review_points(
    branch_id: Optional[int] = Query(None, description="Filter by branch ID"),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.models.shared.activity import GoogleReview, VideoReview
    from backend.app.models.shared.feedback import CustomerFeedback

    branches = db.query(Branch).filter(Branch.is_active == True).order_by(Branch.id.asc()).all()
    branches_map = {b.id: b for b in branches}

    emp_query = db.query(Employee).filter(Employee.status == "active")
    if branch_id:
        emp_query = emp_query.filter(Employee.branch_id == branch_id)
    all_emps = emp_query.order_by(Employee.full_name.asc()).all()

    known_managers = {
        "GAGAN", "ADARSHA", "DILEEP H E", "BASAVARAJ BARADDI", "MANJUNATH P S",
        "VIJAY SARATHY", "PRADEEP KUMAR B N", "ASLAM PASHA A", "SIVA R",
        "SANDEEPA", "PRITHVIRAJ", "PRITHVIRAJU B V", "SHIVAKUMAR M K", "SHIVAKUMAR",
    }
    # Keep Sales Executive EMP-YEL-214 GAGAN while excluding manager-role rows
    def _is_manager_row(emp: Employee) -> bool:
        desig = (emp.designation or "").lower()
        if "manager" in desig:
            return True
        code = (emp.employee_code or "").upper()
        if "MGR" in code or "MANAGER" in code:
            return True
        name = (emp.full_name or "").strip().upper()
        if name in known_managers and code != "EMP-YEL-214":
            return True
        return False

    valid_emps = [e for e in all_emps if not _is_manager_row(e)]
    emp_map = {e.id: e for e in valid_emps}

    g_query = db.query(GoogleReview)
    v_query = db.query(VideoReview)
    f_query = db.query(CustomerFeedback)
    if branch_id:
        g_query = g_query.filter(GoogleReview.branch_id == branch_id)
        v_query = v_query.filter(VideoReview.branch_id == branch_id)
        f_query = f_query.filter(CustomerFeedback.branch_id == branch_id)

    g_reviews = g_query.order_by(GoogleReview.review_date.desc(), GoogleReview.id.desc()).all()
    v_reviews = v_query.order_by(VideoReview.review_date.desc(), VideoReview.id.desc()).all()
    f_records = f_query.order_by(CustomerFeedback.feedback_date.desc(), CustomerFeedback.id.desc()).all()

    approved_statuses = {"APPROVED", "VERIFIED", "PUBLISHED"}

    g_pts_map: dict[int, int] = {}
    v_pts_map: dict[int, int] = {}
    f_pts_map: dict[int, int] = {}
    g_cnt_map: dict[int, int] = {}
    v_cnt_map: dict[int, int] = {}
    f_cnt_map: dict[int, int] = {}
    pending_cnt_map: dict[int, int] = {}

    google_items = []
    for r in g_reviews:
        if r.employee_id not in emp_map:
            continue
        emp = emp_map[r.employee_id]
        br = branches_map.get(r.branch_id)
        st = (r.status or "PENDING").upper()
        pts = r.points if r.points is not None else (r.customers_count or 1)
        g_cnt_map[r.employee_id] = g_cnt_map.get(r.employee_id, 0) + 1
        if st in approved_statuses:
            g_pts_map[r.employee_id] = g_pts_map.get(r.employee_id, 0) + pts
        elif st == "PENDING":
            pending_cnt_map[r.employee_id] = pending_cnt_map.get(r.employee_id, 0) + 1
        google_items.append({
            "id": r.id,
            "branch_id": r.branch_id,
            "branch_name": br.name if br else "Showroom",
            "employee_id": r.employee_id,
            "employee_name": emp.full_name,
            "customers_count": getattr(r, "customers_count", 1) or 1,
            "customer_name": r.customer_name or "Google Customer",
            "review_date": r.review_date.isoformat() if r.review_date else "",
            "rating": r.rating,
            "review_text": r.review_text,
            "notes": r.notes,
            "screenshot_url": r.screenshot_url,
            "status": r.status,
            "rejection_reason": getattr(r, "rejection_reason", None),
            "points": pts,
        })

    video_items = []
    for v in v_reviews:
        if v.employee_id not in emp_map:
            continue
        emp = emp_map[v.employee_id]
        br = branches_map.get(v.branch_id)
        st = (v.status or "PENDING").upper()
        pts = v.points if v.points is not None else ((v.videos_count or 1) * 5)
        v_cnt_map[v.employee_id] = v_cnt_map.get(v.employee_id, 0) + 1
        if st in approved_statuses:
            v_pts_map[v.employee_id] = v_pts_map.get(v.employee_id, 0) + pts
        elif st == "PENDING":
            pending_cnt_map[v.employee_id] = pending_cnt_map.get(v.employee_id, 0) + 1
        video_items.append({
            "id": v.id,
            "branch_id": v.branch_id,
            "branch_name": br.name if br else "Showroom",
            "employee_id": v.employee_id,
            "employee_name": emp.full_name,
            "videos_count": getattr(v, "videos_count", 1) or 1,
            "customer_name": v.customer_name or "Customer",
            "video_title": getattr(v, "video_title", None),
            "video_url": getattr(v, "video_url", None),
            "review_date": v.review_date.isoformat() if v.review_date else "",
            "notes": v.notes,
            "screenshot_url": v.screenshot_url,
            "status": v.status,
            "rejection_reason": getattr(v, "rejection_reason", None),
            "points": pts,
        })

    feedback_items = []
    for fb in f_records:
        if fb.employee_id not in emp_map:
            continue
        emp = emp_map[fb.employee_id]
        br = branches_map.get(fb.branch_id)
        st = (fb.status or "Pending").upper()
        pts = 1 if st in approved_statuses else 0
        f_cnt_map[fb.employee_id] = f_cnt_map.get(fb.employee_id, 0) + 1
        if st in approved_statuses:
            f_pts_map[fb.employee_id] = f_pts_map.get(fb.employee_id, 0) + 1
        elif st == "PENDING":
            pending_cnt_map[fb.employee_id] = pending_cnt_map.get(fb.employee_id, 0) + 1
        feedback_items.append({
            "id": fb.id,
            "branch_id": fb.branch_id,
            "branch_name": br.name if br else "Showroom",
            "employee_id": fb.employee_id,
            "employee_name": emp.full_name,
            "customer_name": fb.customer_name or "Customer",
            "customer_phone": fb.customer_phone or "",
            "feedback_date": fb.feedback_date.isoformat() if fb.feedback_date else "",
            "rating": fb.rating,
            "category": fb.category,
            "feedback_text": fb.feedback_text,
            "screenshot_url": getattr(fb, "screenshot_url", None),
            "notes": fb.notes,
            "status": fb.status,
            "points": 1,
        })

    from backend.app.services.shared.points_service import calculate_employee_points

    employee_items = []
    for emp in valid_emps:
        br = branches_map.get(emp.branch_id)
        pts = calculate_employee_points(db, emp.id)
        employee_items.append({
            "id": emp.id,
            "branch_id": emp.branch_id,
            "branch_name": br.name if br else "Showroom",
            "branch_code": br.code if br else "SHOWROOM",
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "designation": emp.designation or "Sales Executive",
            "google_points": pts["google_review_points"],
            "video_points": pts["video_review_points"],
            "feedback_points": pts["feedback_points"],
            "scheme_points": pts["scheme_points"],
            "conversion_points": pts["conversion_points"],
            "total_points": pts["total_points"],
            "google_count": g_cnt_map.get(emp.id, 0),
            "video_count": v_cnt_map.get(emp.id, 0),
            "feedback_count": f_cnt_map.get(emp.id, 0),
            "pending_count": pending_cnt_map.get(emp.id, 0),
        })

    employee_items.sort(key=lambda x: (-x["total_points"], -x["pending_count"], x["full_name"]))

    return {
        "branches": [{"id": b.id, "name": b.name, "code": b.code} for b in branches],
        "employees": employee_items,
        "google_reviews": google_items,
        "video_reviews": video_items,
        "customer_feedbacks": feedback_items,
    }


@router.post("/google-reviews/{review_id}/review", summary="Approve or reject a Google review by HR")
def review_hr_google_review(
    review_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.models.shared.activity import GoogleReview

    rev = db.query(GoogleReview).filter(GoogleReview.id == review_id).first()
    if not rev:
        raise HTTPException(status_code=404, detail="Google review not found.")

    action = (payload.get("action") or payload.get("status") or "").strip().upper()
    if action in ("APPROVE", "APPROVED"):
        rev.status = "APPROVED"
        rev.rejection_reason = None
    elif action in ("REJECT", "REJECTED"):
        rev.status = "REJECTED"
        rev.rejection_reason = (payload.get("rejection_reason") or "Rejected by HR.").strip()
    else:
        raise HTTPException(status_code=400, detail="Action must be APPROVE or REJECT.")

    rev.reviewed_by_id = current_hr.id
    rev.reviewed_at = datetime.now(timezone.utc)
    commit_or_rollback(db, "Failed to review Google review.")
    return {"id": rev.id, "status": rev.status, "message": f"Google review #{rev.id} marked as {rev.status}."}


@router.post("/video-reviews/{review_id}/review", summary="Approve or reject a Video review by HR")
def review_hr_video_review(
    review_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.models.shared.activity import VideoReview

    vid = db.query(VideoReview).filter(VideoReview.id == review_id).first()
    if not vid:
        raise HTTPException(status_code=404, detail="Video review not found.")

    action = (payload.get("action") or payload.get("status") or "").strip().upper()
    if action in ("APPROVE", "APPROVED"):
        vid.status = "APPROVED"
        vid.rejection_reason = None
    elif action in ("REJECT", "REJECTED"):
        vid.status = "REJECTED"
        vid.rejection_reason = (payload.get("rejection_reason") or "Rejected by HR.").strip()
    else:
        raise HTTPException(status_code=400, detail="Action must be APPROVE or REJECT.")

    vid.reviewed_by_id = current_hr.id
    vid.reviewed_at = datetime.now(timezone.utc)
    commit_or_rollback(db, "Failed to review video review.")
    return {"id": vid.id, "status": vid.status, "message": f"Video review #{vid.id} marked as {vid.status}."}


@router.post("/customer-feedbacks/{feedback_id}/review", summary="Approve or reject a customer feedback by HR")
def review_hr_customer_feedback(
    feedback_id: int,
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.models.shared.feedback import CustomerFeedback

    fb = db.query(CustomerFeedback).filter(CustomerFeedback.id == feedback_id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="Customer feedback not found.")

    action = (payload.get("action") or payload.get("status") or "").strip().upper()
    if action in ("APPROVE", "APPROVED", "VERIFIED"):
        fb.status = "Verified"
    elif action in ("REJECT", "REJECTED"):
        fb.status = "Rejected"
        reason = (payload.get("rejection_reason") or "Rejected by HR.").strip()
        if reason:
            fb.notes = f"{fb.notes or ''}\n[HR Rejected]: {reason}".strip()
    else:
        raise HTTPException(status_code=400, detail="Action must be APPROVE or REJECT.")

    commit_or_rollback(db, "Failed to review customer feedback.")
    return {"id": fb.id, "status": fb.status, "points": fb.points, "message": f"Customer feedback #{fb.id} marked as {fb.status}."}


@router.post("/change-password", summary="Change HR account password")
def change_hr_password(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.core.security import verify_password, get_password_hash
    from backend.app.core.config import settings
    import hmac

    current_password = (payload.get("current_password") or "").strip()
    new_password = (payload.get("new_password") or "").strip()

    if not current_password or not new_password:
        raise HTTPException(status_code=400, detail="Current password and new password are required.")
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")
    if current_password == new_password:
        raise HTTPException(status_code=400, detail="New password must be different from current password.")

    is_customized = current_hr.manager_code == "HR_PWD_CUSTOM"

    valid_current = False
    if current_hr.hashed_password and verify_password(current_password, current_hr.hashed_password):
        valid_current = True
    elif not is_customized:
        hr_env_pwd = (settings.HR_PASSWORD or "hr_siri_2026").strip().strip('"').strip("'") or "hr_siri_2026"
        if hmac.compare_digest(current_password.encode("utf-8"), hr_env_pwd.encode("utf-8")):
            valid_current = True

    if not valid_current:
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    current_hr.hashed_password = get_password_hash(new_password)
    current_hr.manager_code = "HR_PWD_CUSTOM"

    commit_or_rollback(db, "Failed to update HR password.")
    return {"message": "HR password updated successfully."}


def _resolve_hr_date_bounds(
    date_filter: Optional[str],
    from_date: Optional[date],
    to_date: Optional[date],
):
    from datetime import timedelta
    today_dt = date.today()
    df = (date_filter or "all").strip().lower()
    if df == "today":
        return today_dt, today_dt
    if df == "yesterday":
        y = today_dt - timedelta(days=1)
        return y, y
    if df == "this_week":
        return today_dt - timedelta(days=today_dt.weekday()), today_dt
    if df == "this_month":
        return today_dt.replace(day=1), today_dt
    if df == "last_month":
        first_this = today_dt.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        return last_prev.replace(day=1), last_prev
    return from_date, to_date


@router.get("/sales-report", summary="Employee-wise sales & referrals report for HR")
def get_hr_sales_report(
    branch_id: Optional[int] = Query(None),
    employee_id: Optional[int] = Query(None),
    date_filter: Optional[str] = Query("all"),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    import json

    start_dt, end_dt = _resolve_hr_date_bounds(date_filter, from_date, to_date)

    emp_q = db.query(Employee).filter(Employee.status == "active")
    if branch_id:
        emp_q = emp_q.filter(Employee.branch_id == branch_id)
    if employee_id:
        emp_q = emp_q.filter(Employee.id == employee_id)
    employees = emp_q.order_by(Employee.full_name.asc()).all()
    branches_map = {b.id: b.name for b in db.query(Branch).all()}

    act_q = db.query(CustomerActivity)
    if branch_id:
        act_q = act_q.filter(CustomerActivity.branch_id == branch_id)
    if employee_id:
        act_q = act_q.filter(CustomerActivity.employee_id == employee_id)
    if start_dt:
        act_q = act_q.filter(CustomerActivity.activity_date >= start_dt)
    if end_dt:
        act_q = act_q.filter(CustomerActivity.activity_date <= end_dt)
    activities = act_q.order_by(CustomerActivity.activity_date.desc(), CustomerActivity.id.desc()).all()

    emp_stats: dict = {}
    for emp in employees:
        emp_stats[emp.id] = {
            "employee_id": emp.id,
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "designation": emp.designation or "Sales Executive",
            "branch_id": emp.branch_id,
            "branch_name": branches_map.get(emp.branch_id, "Showroom"),
            "sold_count": 0,
            "advance_paid_count": 0,
            "exchange_count": 0,
            "total_sales_value": 0.0,
            "referred_to_other_sections_count": 0,
            "reference_referrals_count": 0,
            "sales_items": [],
        }

    for act in activities:
        bucket = emp_stats.get(act.employee_id)
        if not bucket:
            continue

        parsed_items = []
        if act.breakdown:
            try:
                raw = json.loads(act.breakdown)
                if isinstance(raw, list):
                    parsed_items = [x for x in raw if isinstance(x, dict)]
            except Exception:
                parsed_items = []

        if not parsed_items:
            parsed_items = [
                {
                    "name": act.customer_name,
                    "phone": act.phone_number,
                    "status": act.status,
                    "product_id": getattr(act, "product_id", None),
                    "product_value": act.product_value or 0.0,
                    "referred_to_other_counter": getattr(act, "referred_to_other_counter", False),
                    "referred_counter_note": getattr(act, "referred_counter_note", None),
                    "visit_source": getattr(act, "visit_source", None),
                }
            ]

        for idx, item in enumerate(parsed_items):
            st = str(item.get("status") or act.status or "").strip().lower()
            try:
                val = float(item.get("product_value") or (act.product_value if idx == 0 else 0) or 0)
            except Exception:
                val = 0.0

            is_ref_other = bool(item.get("referred_to_other_counter")) or (idx == 0 and bool(getattr(act, "referred_to_other_counter", False)))
            is_ref_source = str(item.get("visit_source") or (act.visit_source if idx == 0 else "") or "").strip().lower() == "reference"

            if st in ("sold", "purchased", "closed", "sale"):
                bucket["sold_count"] += 1
                bucket["total_sales_value"] += val
            elif st in ("advance paid", "advance", "booking advance", "token advance"):
                bucket["advance_paid_count"] += 1
                bucket["total_sales_value"] += val
            elif "exchange" in st:
                bucket["exchange_count"] += 1
                bucket["total_sales_value"] += val

            if is_ref_other:
                bucket["referred_to_other_sections_count"] += 1
            if is_ref_source:
                bucket["reference_referrals_count"] += 1

            if st in ("sold", "purchased", "closed", "sale", "advance paid", "advance", "booking advance", "token advance") or "exchange" in st or is_ref_other:
                bucket["sales_items"].append({
                    "activity_id": act.id,
                    "activity_date": act.activity_date.isoformat() if act.activity_date else None,
                    "customer_name": str(item.get("name") or act.customer_name or "Customer").strip(),
                    "phone_number": str(item.get("phone") or item.get("whatsapp_number") or act.phone_number or "").strip(),
                    "status": str(item.get("status") or act.status or "Sold").strip(),
                    "product_id": str(item.get("product_id") or getattr(act, "product_id", None) or "").strip(),
                    "product_value": round(val, 2),
                    "referred_to_other_counter": is_ref_other,
                    "referred_counter_note": str(item.get("referred_counter_note") or getattr(act, "referred_counter_note", None) or "").strip(),
                    "approval_status": act.approval_status or "PENDING",
                })

    rows = list(emp_stats.values())
    if search and search.strip():
        q_low = search.strip().lower()
        rows = [
            r for r in rows
            if q_low in (r["full_name"] or "").lower()
            or q_low in (r["employee_code"] or "").lower()
            or q_low in (r["branch_name"] or "").lower()
        ]

    for r in rows:
        r["total_sales_value"] = round(r["total_sales_value"], 2)

    rows.sort(key=lambda r: (r["sold_count"], r["total_sales_value"], r["referred_to_other_sections_count"]), reverse=True)

    summary = {
        "total_employees": len(rows),
        "total_sold": sum(r["sold_count"] for r in rows),
        "total_advance_paid": sum(r["advance_paid_count"] for r in rows),
        "total_exchange": sum(r["exchange_count"] for r in rows),
        "total_sales_value": round(sum(r["total_sales_value"] for r in rows), 2),
        "total_referred_to_other_sections": sum(r["referred_to_other_sections_count"] for r in rows),
    }

    return {"summary": summary, "employees": rows}


@router.get("/schemes-report", summary="Employee-wise jewellery schemes report for HR")
def get_hr_schemes_report(
    branch_id: Optional[int] = Query(None),
    employee_id: Optional[int] = Query(None),
    scheme_name: Optional[str] = Query(None),
    date_filter: Optional[str] = Query("all"),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.models.shared.activity import SchemeRecord
    from backend.app.services.shared.points_service import get_scheme_points

    start_dt, end_dt = _resolve_hr_date_bounds(date_filter, from_date, to_date)

    emp_q = db.query(Employee).filter(Employee.status == "active")
    if branch_id:
        emp_q = emp_q.filter(Employee.branch_id == branch_id)
    if employee_id:
        emp_q = emp_q.filter(Employee.id == employee_id)
    employees = emp_q.order_by(Employee.full_name.asc()).all()
    emp_map = {e.id: e for e in employees}
    branches_map = {b.id: b.name for b in db.query(Branch).all()}

    sch_q = db.query(SchemeRecord)
    if branch_id:
        sch_q = sch_q.filter(SchemeRecord.branch_id == branch_id)
    if employee_id:
        sch_q = sch_q.filter(SchemeRecord.employee_id == employee_id)
    if scheme_name and scheme_name.lower() != "all":
        sch_q = sch_q.filter(SchemeRecord.scheme_name == scheme_name)
    if start_dt:
        sch_q = sch_q.filter(SchemeRecord.record_date >= start_dt)
    if end_dt:
        sch_q = sch_q.filter(SchemeRecord.record_date <= end_dt)
    records = sch_q.order_by(SchemeRecord.record_date.desc(), SchemeRecord.id.desc()).all()

    emp_stats: dict = {}
    for emp in employees:
        emp_stats[emp.id] = {
            "employee_id": emp.id,
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "branch_id": emp.branch_id,
            "branch_name": branches_map.get(emp.branch_id, "Showroom"),
            "schemes_count": 0,
            "total_amount": 0.0,
            "scheme_points": 0,
            "dreams_count": 0,
            "ambari_count": 0,
            "nidhi_count": 0,
        }

    entries = []
    for rec in records:
        emp = emp_map.get(rec.employee_id)
        if not emp:
            emp = db.query(Employee).filter(Employee.id == rec.employee_id).first()
            if not emp:
                continue
            if branch_id and emp.branch_id != branch_id:
                continue
        b_name = branches_map.get(rec.branch_id or emp.branch_id, "Showroom")
        s_name = str(rec.scheme_name or "").strip()
        amt = float(getattr(rec, "amount", None) or 0.0)
        phone_val = str(getattr(rec, "phone_number", None) or "").strip()
        pts = get_scheme_points(s_name, 1)

        if search and search.strip():
            q_low = search.strip().lower()
            if not (
                q_low in (emp.full_name or "").lower()
                or q_low in (emp.employee_code or "").lower()
                or q_low in (rec.customer_name or "").lower()
                or q_low in phone_val.lower()
                or q_low in s_name.lower()
            ):
                continue

        if emp.id in emp_stats:
            st = emp_stats[emp.id]
            st["schemes_count"] += 1
            st["total_amount"] += amt
            st["scheme_points"] += pts
            if "DREAM" in s_name.upper():
                st["dreams_count"] += 1
            elif "AMBARI" in s_name.upper():
                st["ambari_count"] += 1
            elif "NIDHI" in s_name.upper():
                st["nidhi_count"] += 1

        entries.append({
            "id": rec.id,
            "record_date": rec.record_date.isoformat() if rec.record_date else None,
            "employee_id": emp.id,
            "employee_name": emp.full_name,
            "employee_code": emp.employee_code,
            "branch_name": b_name,
            "customer_name": rec.customer_name or "Customer",
            "phone_number": phone_val,
            "scheme_name": s_name,
            "scheme_amount": round(amt, 2),
            "scheme_points": pts,
            "notes": rec.notes or "",
        })

    emp_rows = list(emp_stats.values())
    if search and search.strip():
        q_low = search.strip().lower()
        emp_rows = [
            r for r in emp_rows
            if r["schemes_count"] > 0
            or q_low in (r["full_name"] or "").lower()
            or q_low in (r["employee_code"] or "").lower()
        ]

    for r in emp_rows:
        r["total_amount"] = round(r["total_amount"], 2)

    emp_rows.sort(key=lambda r: (r["schemes_count"], r["total_amount"]), reverse=True)

    summary = {
        "total_schemes_closed": len(entries),
        "total_scheme_amount": round(sum(e["scheme_amount"] for e in entries), 2),
        "total_scheme_points": sum(e["scheme_points"] for e in entries),
        "dreams_count": sum(1 for e in entries if "DREAM" in e["scheme_name"].upper()),
        "ambari_count": sum(1 for e in entries if "AMBARI" in e["scheme_name"].upper()),
        "nidhi_count": sum(1 for e in entries if "NIDHI" in e["scheme_name"].upper()),
    }

    return {"summary": summary, "employees": emp_rows, "entries": entries}


@router.get("/scheme-management", summary="Organization-wide scheme management records for HR")
def get_hr_scheme_management(
    branch_id: Optional[int] = Query(None),
    employee_id: Optional[int] = Query(None),
    scheme_name: Optional[str] = Query(None),
    group_code: Optional[str] = Query(None),
    member_type: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    date_filter: Optional[str] = Query("all"),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_hr: User = Depends(get_current_hr),
):
    from backend.app.helpers.scheme_management_helper import query_scheme_management_entries

    return query_scheme_management_entries(
        db,
        branch_id=branch_id,
        employee_id=employee_id,
        scheme_name=scheme_name,
        group_code=group_code,
        member_type=member_type,
        approval_status=approval_status,
        date_filter=date_filter,
        from_date=from_date,
        to_date=to_date,
        search=search,
    )

