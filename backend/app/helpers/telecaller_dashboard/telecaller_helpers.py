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
from backend.app.models.shared.activity import CustomerActivity
from backend.app.models.shared.branch import Branch
from backend.app.models.shared.employee import Employee
from backend.app.models.telecaller_dashboard.telecaller import TelecallerCallRecord
from backend.app.schemas.telecaller_dashboard.telecaller import (
    TelecallerBatchCallCreate,
    TelecallerCallResponse,
    TelecallerCallUpdate,
    TelecallerCustomerSyncItem,
    TelecallerLoginRequest,
)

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


