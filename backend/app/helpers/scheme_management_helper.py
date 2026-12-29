"""Shared helper for Scheme Management across Employee, Manager, HR, and Admin portals."""
import json
import re
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from backend.app.models.shared.activity import CustomerActivity, SchemeRecord
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.services.shared.points_service import get_scheme_points


def _resolve_date_bounds(
    date_filter: Optional[str],
    from_date: Optional[date],
    to_date: Optional[date],
) -> Tuple[Optional[date], Optional[date]]:
    today = date.today()
    df = (date_filter or "all").strip().lower()
    if from_date or to_date:
        return from_date, to_date
    if df == "today":
        return today, today
    if df == "yesterday":
        y = today - timedelta(days=1)
        return y, y
    if df == "week":
        return today - timedelta(days=today.weekday()), today
    if df == "month":
        return today.replace(day=1), today
    return None, None


def extract_scheme_payload_from_activity(act: CustomerActivity) -> Dict[str, Any]:
    """Extract rich scheme form fields from CustomerActivity.breakdown JSON."""
    data: Dict[str, Any] = {}
    if act.breakdown:
        try:
            parsed = json.loads(act.breakdown)
            if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
                data = dict(parsed[0])
        except Exception:
            pass
    return data


def _matches_scheme_filter(entry_scheme: str, filter_scheme: Optional[str]) -> bool:
    if not filter_scheme or filter_scheme.strip().lower() == "all":
        return True
    es = (entry_scheme or "").upper()
    fs = filter_scheme.strip().upper()
    if es == fs:
        return True
    if "DREAM" in fs and "DREAM" in es:
        return True
    if "AMBARI" in fs and "AMBARI" in es:
        return True
    if "NIDHI" in fs and "NIDHI" in es:
        return True
    return False


def query_scheme_management_entries(
    db: Session,
    *,
    branch_id: Optional[int] = None,
    employee_id: Optional[int] = None,
    scheme_name: Optional[str] = None,
    group_code: Optional[str] = None,
    member_type: Optional[str] = None,
    approval_status: Optional[str] = None,
    date_filter: Optional[str] = "all",
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    search: Optional[str] = None,
) -> Dict[str, Any]:
    start_dt, end_dt = _resolve_date_bounds(date_filter, from_date, to_date)

    branches_map = {b.id: b.name for b in db.query(Branch).all()}
    emp_map = {e.id: e for e in db.query(Employee).all()}
    mgr_map = {u.id: u.full_name for u in db.query(User).all()}

    act_q = db.query(CustomerActivity).filter(
        CustomerActivity.visit_source == "Scheme Entry"
    )
    if branch_id:
        act_q = act_q.filter(CustomerActivity.branch_id == branch_id)
    if employee_id:
        act_q = act_q.filter(CustomerActivity.employee_id == employee_id)
    if start_dt:
        act_q = act_q.filter(CustomerActivity.activity_date >= start_dt)
    if end_dt:
        act_q = act_q.filter(CustomerActivity.activity_date <= end_dt)

    scheme_activities = act_q.order_by(
        CustomerActivity.activity_date.desc(), CustomerActivity.id.desc()
    ).all()

    seen_activity_ids = set()
    entries: List[Dict[str, Any]] = []
    available_group_codes = set()

    for act in scheme_activities:
        seen_activity_ids.add(act.id)
        meta = extract_scheme_payload_from_activity(act)
        emp = emp_map.get(act.employee_id)
        s_name = str(meta.get("scheme_name") or "SAMRUDDHI GOLDEN DREAM").strip()
        grp_code = str(meta.get("group_code") or "").strip()
        reg_no = str(meta.get("reg_no") or "").strip()
        mem_type = str(meta.get("member_type") or "New").strip()
        app_stat = str(act.approval_status or "PENDING").upper()

        if grp_code:
            available_group_codes.add(grp_code)

        try:
            amt = float(meta.get("scheme_amount") or act.product_value or 0)
        except Exception:
            amt = float(act.product_value or 0)
        try:
            total_amt = float(meta.get("total_amount") or amt or 0)
        except Exception:
            total_amt = amt

        pts = get_scheme_points(s_name, 1) if app_stat == "APPROVED" else 0

        row = {
            "id": act.id,
            "activity_id": act.id,
            "source_type": "scheme_entry",
            "record_date": act.activity_date.isoformat() if act.activity_date else None,
            "branch_id": act.branch_id,
            "branch_name": branches_map.get(act.branch_id, "Showroom"),
            "employee_id": act.employee_id,
            "employee_name": emp.full_name if emp else "Staff",
            "employee_code": emp.employee_code if emp else "",
            "customer_name": act.customer_name or meta.get("name") or "Customer",
            "phone_number": act.phone_number or meta.get("mobile_1") or meta.get("phone") or "",
            "whatsapp_number": act.whatsapp_number or meta.get("whatsapp_number") or "",
            "scheme_name": s_name,
            "member_type": mem_type,
            "group_code": grp_code,
            "reg_no": reg_no,
            "no_of_instalments": meta.get("no_of_instalments") or "1",
            "amount": round(amt, 2),
            "total_amount": round(total_amt, 2),
            "gold_rate": meta.get("gold_rate") or "",
            "gold_weight": meta.get("gold_weight") or "",
            "pur_date": meta.get("pur_date") or "",
            "pur_no": meta.get("pur_no") or "",
            "payment_mode": meta.get("payment_mode") or "Cash",
            "father_spouse_name": meta.get("father_spouse_name") or "",
            "door_no": meta.get("door_no") or "",
            "street_details": meta.get("street_details") or "",
            "area": meta.get("area") or "",
            "city": meta.get("city") or "",
            "state": meta.get("state") or "",
            "country": meta.get("country") or "",
            "pincode": meta.get("pincode") or "",
            "phone_1": meta.get("phone_1") or "",
            "phone_2": meta.get("phone_2") or "",
            "mobile_1": meta.get("mobile_1") or act.phone_number or "",
            "mobile_2": meta.get("mobile_2") or "",
            "email_id": meta.get("email_id") or "",
            "pan_no": meta.get("pan_no") or "",
            "need_sms_1": bool(meta.get("need_sms_1", True)),
            "need_sms_2": bool(meta.get("need_sms_2", False)),
            "need_email": bool(meta.get("need_email", False)),
            "neft": bool(meta.get("neft", False)),
            "introducer_id": meta.get("introducer_id") or "",
            "introducer_name": meta.get("introducer_name") or "",
            "home_collect": meta.get("home_collect") or "No",
            "kyc": meta.get("kyc") or "",
            "scheme_reminder_date": meta.get("scheme_reminder_date") or None,
            "notes": meta.get("notes") or act.notes or "",
            "scheme_points": pts,
            "status": act.status or "Sold",
            "approval_status": app_stat,
            "reviewed_by_name": mgr_map.get(act.reviewed_by_id) if getattr(act, "reviewed_by_id", None) else None,
            "whatsapp_sent": bool(getattr(act, "whatsapp_sent", False)),
            "whatsapp_status": getattr(act, "whatsapp_status", None) or "Queued (Sold)",
        }
        entries.append(row)

    # Also include SchemeRecord rows from Customer Log entries that aren't already in seen_activity_ids
    sr_q = db.query(SchemeRecord)
    if branch_id:
        sr_q = sr_q.filter(SchemeRecord.branch_id == branch_id)
    if employee_id:
        sr_q = sr_q.filter(SchemeRecord.employee_id == employee_id)
    if start_dt:
        sr_q = sr_q.filter(SchemeRecord.record_date >= start_dt)
    if end_dt:
        sr_q = sr_q.filter(SchemeRecord.record_date <= end_dt)

    for sr in sr_q.order_by(SchemeRecord.record_date.desc(), SchemeRecord.id.desc()).all():
        linked_id = None
        if sr.notes:
            m = re.search(r"Activity #(\d+)", sr.notes)
            if m:
                linked_id = int(m.group(1))
        if linked_id and linked_id in seen_activity_ids:
            continue

        emp = emp_map.get(sr.employee_id)
        s_name = str(sr.scheme_name or "SAMRUDDHI GOLDEN DREAM").strip()
        amt = float(sr.amount or 0)
        app_stat = "APPROVED"
        phone_val = ""
        if linked_id:
            la = db.query(CustomerActivity).filter(CustomerActivity.id == linked_id).first()
            if la:
                app_stat = str(la.approval_status or "APPROVED").upper()
                phone_val = la.phone_number or ""
        pts = get_scheme_points(s_name, sr.customers_count or 1) if app_stat == "APPROVED" else 0

        entries.append({
            "id": linked_id or (1000000 + sr.id),
            "activity_id": linked_id,
            "source_type": "scheme_record",
            "record_date": sr.record_date.isoformat() if sr.record_date else None,
            "branch_id": sr.branch_id,
            "branch_name": branches_map.get(sr.branch_id, "Showroom"),
            "employee_id": sr.employee_id,
            "employee_name": emp.full_name if emp else "Staff",
            "employee_code": emp.employee_code if emp else "",
            "customer_name": sr.customer_name or "Customer",
            "phone_number": phone_val,
            "whatsapp_number": phone_val,
            "scheme_name": s_name,
            "member_type": "New",
            "group_code": "",
            "reg_no": "",
            "no_of_instalments": "1",
            "amount": round(amt, 2),
            "total_amount": round(amt, 2),
            "gold_rate": "",
            "gold_weight": "",
            "pur_date": "",
            "pur_no": "",
            "payment_mode": "Cash",
            "father_spouse_name": "",
            "door_no": "",
            "street_details": "",
            "area": "",
            "city": "",
            "state": "",
            "country": "",
            "pincode": "",
            "phone_1": "",
            "phone_2": "",
            "mobile_1": phone_val,
            "mobile_2": "",
            "email_id": "",
            "pan_no": "",
            "need_sms_1": False,
            "need_sms_2": False,
            "need_email": False,
            "neft": False,
            "introducer_id": "",
            "introducer_name": "",
            "home_collect": "No",
            "kyc": "",
            "scheme_reminder_date": None,
            "notes": sr.notes or "",
            "scheme_points": pts,
            "status": "Sold",
            "approval_status": app_stat,
            "reviewed_by_name": None,
            "whatsapp_sent": False,
            "whatsapp_status": "Logged",
        })

    # Apply filters
    filtered: List[Dict[str, Any]] = []
    q_low = (search or "").strip().lower()
    gc_filter = (group_code or "").strip().upper()
    mt_filter = (member_type or "").strip().upper()
    as_filter = (approval_status or "").strip().upper()

    for r in entries:
        if not _matches_scheme_filter(r["scheme_name"], scheme_name):
            continue
        if gc_filter and gc_filter != "ALL":
            if gc_filter not in (r["group_code"] or "").upper():
                continue
        if mt_filter and mt_filter != "ALL":
            if (r["member_type"] or "").upper() != mt_filter:
                continue
        if as_filter and as_filter != "ALL":
            if (r["approval_status"] or "").upper() != as_filter:
                continue
        if q_low:
            haystack = " ".join([
                str(r["customer_name"] or ""),
                str(r["phone_number"] or ""),
                str(r["group_code"] or ""),
                str(r["reg_no"] or ""),
                str(r["employee_name"] or ""),
                str(r["employee_code"] or ""),
                str(r["scheme_name"] or ""),
                str(r["area"] or ""),
                str(r["city"] or ""),
            ]).lower()
            if q_low not in haystack:
                continue
        filtered.append(r)

    total_amount = sum(float(r["total_amount"] or 0) for r in filtered)
    total_points = sum(int(r["scheme_points"] or 0) for r in filtered if r["approval_status"] == "APPROVED")
    pending_count = sum(1 for r in filtered if r["approval_status"] == "PENDING")
    approved_count = sum(1 for r in filtered if r["approval_status"] == "APPROVED")
    nidhi_count = sum(1 for r in filtered if "NIDHI" in (r["scheme_name"] or "").upper())
    dream_count = sum(1 for r in filtered if "DREAM" in (r["scheme_name"] or "").upper())
    ambari_count = sum(1 for r in filtered if "AMBARI" in (r["scheme_name"] or "").upper())

    return {
        "summary": {
            "total_schemes": len(filtered),
            "total_amount": round(total_amount, 2),
            "total_points": total_points,
            "pending_count": pending_count,
            "approved_count": approved_count,
            "nidhi_count": nidhi_count,
            "dream_count": dream_count,
            "ambari_count": ambari_count,
        },
        "group_codes": sorted(available_group_codes),
        "entries": filtered,
    }
