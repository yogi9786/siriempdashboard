import json
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.app.core.config import Settings
from backend.app.core.database import commit_or_rollback, get_db
from backend.app.core.security import (
    check_login_rate_limit,
    create_access_token,
    record_failed_login,
    reset_failed_login,
)
from backend.app.dependencies.auth import TelecallerIdentity, get_current_telecaller
from backend.app.models.activity import CustomerActivity
from backend.app.models.branch import Branch
from backend.app.models.employee import Employee
from backend.app.models.telecaller import TelecallerCallRecord
from backend.app.schemas.telecaller import (
    TelecallerBatchCallCreate,
    TelecallerCallResponse,
    TelecallerCallUpdate,
    TelecallerCustomerSyncItem,
    TelecallerLoginRequest,
)

logger = logging.getLogger("telecaller_router")
router = APIRouter(prefix="/api/v1/telecaller", tags=["Telecaller Follow-Up Portal"])


# =========================================================================
# 1. Dedicated Telecaller Authentication (ENV-Based, Separate from Home)
# =========================================================================
@router.post("/auth/login", summary="Telecaller Portal Login")
def telecaller_login(login_data: TelecallerLoginRequest, request: Request):
    live_settings = Settings()
    client_ip = request.client.host if request.client else "unknown"
    username_clean = login_data.username.strip()
    password_clean = login_data.password.strip()

    check_login_rate_limit(client_ip)
    check_login_rate_limit(username_clean)

    env_user = (getattr(live_settings, "TELECALLER_USERNAME", "telecaller_siri") or "telecaller_siri").strip().strip('"').strip("'")
    env_pwd = (getattr(live_settings, "TELECALLER_PASSWORD", "telecaller@siri2026") or "telecaller@siri2026").strip().strip('"').strip("'")
    env_name = (getattr(live_settings, "TELECALLER_NAME", "Telecaller Executive") or "Telecaller Executive").strip().strip('"').strip("'")

    if username_clean.lower() != env_user.lower() or password_clean != env_pwd:
        record_failed_login(client_ip)
        record_failed_login(username_clean)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Telecaller username or password.",
        )

    reset_failed_login(client_ip)
    reset_failed_login(username_clean)

    expires_delta = timedelta(days=7) if login_data.remember_me else timedelta(minutes=max(2880, live_settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    token = create_access_token(
        subject="env-telecaller",
        branch_id=None,
        branch_code="ALL",
        role="TELECALLER",
        user_type="env_telecaller",
        expires_delta=expires_delta,
        extra_claims={
            "username": env_user,
            "full_name": env_name,
            "role": "TELECALLER",
        },
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": int(expires_delta.total_seconds()),
        "user_id": 0,
        "username": env_user,
        "full_name": env_name,
        "role": "TELECALLER",
        "user_type": "env_telecaller",
    }


@router.get("/me", summary="Get current telecaller identity")
def get_telecaller_me(current_tc: TelecallerIdentity = Depends(get_current_telecaller)):
    return {
        "id": current_tc.id,
        "username": current_tc.username,
        "full_name": current_tc.full_name,
        "role": current_tc.role,
    }


# =========================================================================
# 2. Automatic Synced Customer Follow-Ups from Customer Logs
# =========================================================================
def _build_synced_customers(
    db: Session,
    branch_id: Optional[int] = None,
    status_val: Optional[str] = None,
    visit_source: Optional[str] = None,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    search: Optional[str] = None,
) -> List[TelecallerCustomerSyncItem]:
    q = db.query(CustomerActivity)
    if branch_id:
        q = q.filter(CustomerActivity.branch_id == branch_id)
    if from_date:
        q = q.filter(CustomerActivity.activity_date >= from_date)
    if to_date:
        q = q.filter(CustomerActivity.activity_date <= to_date)

    acts = q.order_by(CustomerActivity.activity_date.desc(), CustomerActivity.id.desc()).all()
    branches = {b.id: b.name for b in db.query(Branch).all()}
    employees = {e.id: e.full_name for e in db.query(Employee).all()}

    # Map latest telecaller call record by (activity_id, customer_name_lower)
    call_map: Dict[str, TelecallerCallRecord] = {}
    for tc in db.query(TelecallerCallRecord).order_by(TelecallerCallRecord.id.desc()).all():
        key = f"{tc.activity_id or 0}::{(tc.customer_name or '').strip().lower()}"
        if key not in call_map:
            call_map[key] = tc

    items: List[TelecallerCustomerSyncItem] = []
    search_l = search.strip().lower() if search and search.strip() else ""
    status_l = status_val.strip().lower() if status_val and status_val != "all" else ""
    vs_l = visit_source.strip().lower() if visit_source and visit_source != "all" else ""

    for act in acts:
        b_name = branches.get(act.branch_id, "Showroom")
        staff_name = employees.get(act.employee_id, "Showroom Staff")
        act_date_str = act.activity_date.strftime("%Y-%m-%d") if act.activity_date else ""

        parsed_bd: List[Dict[str, Any]] = []
        if act.breakdown and act.breakdown.strip().startswith("["):
            try:
                raw = json.loads(act.breakdown)
                if isinstance(raw, list):
                    parsed_bd = [x for x in raw if isinstance(x, dict)]
            except Exception:
                parsed_bd = []

        if parsed_bd:
            for idx, entry in enumerate(parsed_bd):
                c_name = (entry.get("name") or entry.get("customer_name") or act.customer_name or f"Customer #{idx + 1}").strip()
                c_phone = (entry.get("phone") or entry.get("phone_number") or (act.phone_number if idx == 0 else "") or "").strip() or None
                c_wa = (entry.get("whatsapp_number") or (act.whatsapp_number if idx == 0 else "") or "").strip() or None
                c_vs = (entry.get("visit_source") or act.visit_source or "").strip() or None
                c_vs_note = (entry.get("visit_source_note") or (getattr(act, "visit_source_note", None) if idx == 0 else "") or "").strip() or None
                c_status = (entry.get("status") or act.status or "Walkin").strip()
                c_notes = (entry.get("notes") or act.notes or "").strip() or None
                try:
                    c_val = float(entry.get("product_value") or 0.0)
                except Exception:
                    c_val = 0.0

                if status_l and c_status.lower() != status_l:
                    continue
                if vs_l:
                    norm_vs = (c_vs or "").lower()
                    if vs_l in ("direct walk-in", "direct walkin"):
                        if norm_vs not in ("direct walk-in", "direct walkin"):
                            continue
                    elif norm_vs != vs_l:
                        continue
                if search_l:
                    hay = f"{c_name} {c_phone or ''} {c_wa or ''} {staff_name} {b_name} {c_vs or ''} {c_vs_note or ''} {c_notes or ''}".lower()
                    if search_l not in hay:
                        continue

                tc_rec = call_map.get(f"{act.id}::{c_name.lower()}")
                items.append(
                    TelecallerCustomerSyncItem(
                        uid=f"{act.id}-{idx}",
                        activity_id=act.id,
                        branch_id=act.branch_id,
                        branch_name=b_name,
                        employee_id=act.employee_id,
                        staff_name=staff_name,
                        customer_name=c_name,
                        phone_number=c_phone,
                        whatsapp_number=c_wa,
                        visit_source=c_vs,
                        visit_source_note=c_vs_note,
                        status=c_status,
                        product_value=c_val,
                        activity_date=act_date_str,
                        approval_status=getattr(act, "approval_status", "PENDING") or "PENDING",
                        notes=c_notes,
                        existing_call_id=tc_rec.id if tc_rec else None,
                        existing_call_status=tc_rec.call_status if tc_rec else None,
                    )
                )
        else:
            c_name = (act.customer_name or "Walk-in Customer").strip()
            c_phone = (act.phone_number or "").strip() or None
            c_wa = (act.whatsapp_number or "").strip() or None
            c_vs = (act.visit_source or "").strip() or None
            c_vs_note = (getattr(act, "visit_source_note", None) or "").strip() or None
            c_status = (act.status or "Walkin").strip()

            if status_l and c_status.lower() != status_l:
                continue
            if vs_l:
                norm_vs = (c_vs or "").lower()
                if vs_l in ("direct walk-in", "direct walkin"):
                    if norm_vs not in ("direct walk-in", "direct walkin"):
                        continue
                elif norm_vs != vs_l:
                    continue
            if search_l:
                hay = f"{c_name} {c_phone or ''} {c_wa or ''} {staff_name} {b_name} {c_vs or ''} {c_vs_note or ''} {act.notes or ''}".lower()
                if search_l not in hay:
                    continue

            tc_rec = call_map.get(f"{act.id}::{c_name.lower()}")
            items.append(
                TelecallerCustomerSyncItem(
                    uid=f"{act.id}-0",
                    activity_id=act.id,
                    branch_id=act.branch_id,
                    branch_name=b_name,
                    employee_id=act.employee_id,
                    staff_name=staff_name,
                    customer_name=c_name,
                    phone_number=c_phone,
                    whatsapp_number=c_wa,
                    visit_source=c_vs,
                    visit_source_note=c_vs_note,
                    status=c_status,
                    product_value=float(getattr(act, "product_value", 0.0) or 0.0),
                    activity_date=act_date_str,
                    approval_status=getattr(act, "approval_status", "PENDING") or "PENDING",
                    notes=act.notes,
                    existing_call_id=tc_rec.id if tc_rec else None,
                    existing_call_status=tc_rec.call_status if tc_rec else None,
                )
            )

    return items


@router.get("/dashboard", summary="Telecaller Customer Follow-Ups Dashboard & KPIs")
def get_telecaller_dashboard(
    branch_id: Optional[int] = Query(None),
    status_val: Optional[str] = Query(None, alias="status"),
    visit_source: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    customers = _build_synced_customers(
        db=db,
        branch_id=branch_id,
        status_val=status_val,
        visit_source=visit_source,
        from_date=from_date,
        to_date=to_date,
        search=search,
    )
    all_calls = db.query(TelecallerCallRecord).all()
    now = datetime.now(timezone.utc)
    due_reminders = sum(
        1
        for c in all_calls
        if not c.reminder_done
        and c.reminder_at is not None
        and (c.reminder_at if c.reminder_at.tzinfo else c.reminder_at.replace(tzinfo=timezone.utc)) <= now
    )
    return {
        "kpis": {
            "total_customers": len(customers),
            "in_hold_customers": sum(1 for c in customers if "hold" in c.status.lower() or "follow" in c.status.lower()),
            "attended_calls": sum(1 for c in all_calls if c.call_status == "ATTENDED"),
            "pending_calls": sum(1 for c in all_calls if c.call_status == "PENDING"),
            "draft_calls": sum(1 for c in all_calls if c.call_status == "DRAFT"),
            "due_reminders": due_reminders,
        },
        "branches": [{"id": b.id, "name": b.name, "code": b.code} for b in db.query(Branch).filter(Branch.is_active == True).all()],
        "customers": customers,
    }


@router.get("/customers", response_model=List[TelecallerCustomerSyncItem], summary="List synced customers from Customer Logs")
def list_telecaller_customers(
    branch_id: Optional[int] = Query(None),
    status_val: Optional[str] = Query(None, alias="status"),
    visit_source: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    search: Optional[str] = Query(None),
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    return _build_synced_customers(
        db=db,
        branch_id=branch_id,
        status_val=status_val,
        visit_source=visit_source,
        from_date=from_date,
        to_date=to_date,
        search=search,
    )


# =========================================================================
# 3. Call Activities, Drafts, Attended Calls, Pending Calls & Reminders
# =========================================================================
def _to_call_response(r: TelecallerCallRecord) -> TelecallerCallResponse:
    return TelecallerCallResponse(
        id=r.id,
        activity_id=r.activity_id,
        branch_id=r.branch_id,
        branch_name=r.branch_name,
        customer_name=r.customer_name,
        phone_number=r.phone_number,
        whatsapp_number=r.whatsapp_number,
        visit_source=r.visit_source,
        customer_status=r.customer_status,
        staff_name=r.staff_name,
        activity_date=r.activity_date.strftime("%Y-%m-%d") if r.activity_date else None,
        call_status=r.call_status,
        notes=r.notes,
        reminder_at=r.reminder_at,
        reminder_done=bool(r.reminder_done),
        attended_at=r.attended_at,
        telecaller_username=r.telecaller_username,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


@router.get("/calls", response_model=List[TelecallerCallResponse], summary="List telecaller call records (DRAFT, PENDING, ATTENDED)")
def list_telecaller_calls(
    call_status: Optional[str] = Query(None),
    branch_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    from_date: Optional[date] = Query(None),
    to_date: Optional[date] = Query(None),
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    q = db.query(TelecallerCallRecord)
    if call_status and call_status.upper() != "ALL":
        q = q.filter(TelecallerCallRecord.call_status == call_status.upper())
    if branch_id:
        q = q.filter(TelecallerCallRecord.branch_id == branch_id)
    if from_date:
        q = q.filter(func.date(TelecallerCallRecord.created_at) >= from_date)
    if to_date:
        q = q.filter(func.date(TelecallerCallRecord.created_at) <= to_date)
    if search and search.strip():
        s = f"%{search.strip().lower()}%"
        q = q.filter(
            or_(
                func.lower(TelecallerCallRecord.customer_name).like(s),
                func.lower(TelecallerCallRecord.phone_number).like(s),
                func.lower(TelecallerCallRecord.whatsapp_number).like(s),
                func.lower(TelecallerCallRecord.staff_name).like(s),
                func.lower(TelecallerCallRecord.notes).like(s),
            )
        )
    rows = q.order_by(TelecallerCallRecord.updated_at.desc(), TelecallerCallRecord.id.desc()).all()
    return [_to_call_response(r) for r in rows]


@router.post("/calls", response_model=List[TelecallerCallResponse], status_code=status.HTTP_201_CREATED, summary="Create or save draft/pending/attended call activities")
def create_telecaller_calls(
    payload: TelecallerBatchCallCreate,
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    created_records: List[TelecallerCallRecord] = []
    try:
        for item in payload.items:
            st = (item.call_status or "DRAFT").upper()
            rec = TelecallerCallRecord(
                activity_id=item.activity_id,
                branch_id=item.branch_id,
                branch_name=(item.branch_name or "Showroom").strip(),
                customer_name=item.customer_name.strip(),
                phone_number=(item.phone_number or "").strip() or None,
                whatsapp_number=(item.whatsapp_number or "").strip() or None,
                visit_source=(item.visit_source or "").strip() or None,
                customer_status=(item.customer_status or "").strip() or None,
                staff_name=(item.staff_name or "").strip() or None,
                activity_date=item.activity_date,
                call_status=st,
                notes=(item.notes or "").strip() or None,
                reminder_at=item.reminder_at,
                reminder_done=(st == "ATTENDED"),
                attended_at=now if st == "ATTENDED" else None,
                telecaller_username=current_tc.username,
            )
            db.add(rec)
            db.flush()
            created_records.append(rec)
        commit_or_rollback(db, "Failed to save telecaller call activities.")
        for rec in created_records:
            db.refresh(rec)
        return [_to_call_response(r) for r in created_records]
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to save call records: {str(exc)}")


@router.put("/calls/{call_id}", response_model=TelecallerCallResponse, summary="Update a telecaller call activity (status, notes, reminder)")
def update_telecaller_call(
    call_id: int,
    payload: TelecallerCallUpdate,
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    rec = db.query(TelecallerCallRecord).filter(TelecallerCallRecord.id == call_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call record not found.")

    try:
        if payload.call_status is not None:
            st = payload.call_status.upper()
            rec.call_status = st
            if st == "ATTENDED":
                rec.attended_at = datetime.now(timezone.utc)
                rec.reminder_done = True
        if payload.notes is not None:
            rec.notes = payload.notes.strip() or None
        if payload.reminder_at is not None:
            rec.reminder_at = payload.reminder_at
            rec.reminder_done = False
        if payload.reminder_done is not None:
            rec.reminder_done = payload.reminder_done

        commit_or_rollback(db, "Failed to update telecaller call record.")
        db.refresh(rec)
        return _to_call_response(rec)
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to update call record: {str(exc)}")


@router.delete("/calls/{call_id}", summary="Delete a telecaller call record")
def delete_telecaller_call(
    call_id: int,
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    rec = db.query(TelecallerCallRecord).filter(TelecallerCallRecord.id == call_id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call record not found.")
    try:
        db.delete(rec)
        commit_or_rollback(db, "Failed to delete telecaller call record.")
        return {"message": "Call record deleted successfully."}
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to delete call record: {str(exc)}")


@router.get("/reminders", summary="Get active due and upcoming telecaller reminders")
def get_telecaller_reminders(
    current_tc: TelecallerIdentity = Depends(get_current_telecaller),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    rows = (
        db.query(TelecallerCallRecord)
        .filter(
            TelecallerCallRecord.reminder_at.isnot(None),
            TelecallerCallRecord.reminder_done == False,
        )
        .order_by(TelecallerCallRecord.reminder_at.asc())
        .all()
    )
    results = []
    due_count = 0
    for r in rows:
        rem = r.reminder_at if r.reminder_at.tzinfo else r.reminder_at.replace(tzinfo=timezone.utc)
        is_due = rem <= now
        if is_due:
            due_count += 1
        results.append({
            "id": r.id,
            "customer_name": r.customer_name,
            "phone_number": r.phone_number,
            "whatsapp_number": r.whatsapp_number,
            "branch_name": r.branch_name,
            "call_status": r.call_status,
            "notes": r.notes,
            "reminder_at": r.reminder_at.isoformat() if r.reminder_at else None,
            "is_due": is_due,
        })
    return {"due_count": due_count, "total_count": len(results), "reminders": results}
