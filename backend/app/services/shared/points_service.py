import json
from typing import Any, Dict, List, Optional, Set
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.models.shared.activity import CustomerActivity, GoogleReview, SchemeRecord, VideoReview
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingCustomer

APPROVED_STATUSES: Set[str] = {"APPROVED", "VERIFIED", "PUBLISHED"}
CONVERTED_STATUSES: Set[str] = {"SOLD", "CLOSED", "CONVERTED", "EXCHANGE"}


def get_scheme_points(scheme_name: str, count: int = 1) -> int:
    """Return points for a closed/converted scheme: Dream/Dreams=5, Ambari=3, Nidhi=2."""
    name_u = (scheme_name or "").upper()
    qty = max(1, int(count or 1))
    if "DREAM" in name_u:
        return 5 * qty
    if "AMBARI" in name_u:
        return 3 * qty
    if "NIDHI" in name_u:
        return 2 * qty
    return 0


def _extract_activity_id_from_notes(notes: str) -> int | None:
    if not notes or "Activity #" not in notes:
        return None
    try:
        after = notes.split("Activity #", 1)[1]
        digits = ""
        for ch in after:
            if ch.isdigit():
                digits += ch
            else:
                break
        return int(digits) if digits else None
    except Exception:
        return None


def _is_activity_sold_or_converted(act: CustomerActivity, targets: Set[str]) -> bool:
    if (act.status or "").strip().upper() in targets:
        return True
    if act.breakdown:
        try:
            items = json.loads(act.breakdown)
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, dict) and (item.get("status") or "").strip().upper() in targets:
                        return True
        except Exception:
            pass
    return False


def calculate_employee_points(db: Session, employee_id: int) -> Dict[str, int]:
    """Single source of truth for employee (and manager) points calculation."""
    g_revs = db.query(GoogleReview).filter(GoogleReview.employee_id == employee_id).all()
    v_revs = db.query(VideoReview).filter(VideoReview.employee_id == employee_id).all()
    f_revs = db.query(CustomerFeedback).filter(CustomerFeedback.employee_id == employee_id).all()
    schemes = db.query(SchemeRecord).filter(SchemeRecord.employee_id == employee_id).all()
    cust_acts = db.query(CustomerActivity).filter(CustomerActivity.employee_id == employee_id).all()
    outdoor_custs = (
        db.query(OutdoorMarketingCustomer)
        .filter(OutdoorMarketingCustomer.marketing_employee_id == employee_id)
        .all()
    )

    g_pts = 0
    v_pts = 0
    f_pts = 0

    act_status_map = {a.id: (a.approval_status or "PENDING").upper() for a in cust_acts}

    scheme_pts = 0
    synced_act_ids: Set[int] = set()
    for s in schemes:
        linked_act_id = _extract_activity_id_from_notes(s.notes or "")
        if linked_act_id is not None:
            synced_act_ids.add(linked_act_id)
            if linked_act_id in act_status_map and act_status_map[linked_act_id] not in APPROVED_STATUSES:
                continue
        scheme_pts += get_scheme_points(s.scheme_name, s.customers_count or 1)

    outdoor_linked_act_ids: Set[int] = set()
    rejected_outdoor_ids: Set[int] = set()
    for act in cust_acts:
        n_txt = act.notes or ""
        if "[Outdoor Customer #" in n_txt:
            outdoor_linked_act_ids.add(act.id)
            if (act.approval_status or "").upper() == "REJECTED":
                try:
                    oc_id_str = n_txt.split("[Outdoor Customer #", 1)[1].split("]", 1)[0].strip()
                    if oc_id_str.isdigit():
                        rejected_outdoor_ids.add(int(oc_id_str))
                except Exception:
                    pass

    for act in cust_acts:
        if (act.approval_status or "").upper() not in APPROVED_STATUSES or act.id in synced_act_ids or act.id in outdoor_linked_act_ids:
            continue
        if act.breakdown:
            try:
                items = json.loads(act.breakdown)
                if isinstance(items, list):
                    for item in items:
                        if not isinstance(item, dict):
                            continue
                        s_name = (item.get("scheme_name") or "").strip()
                        if (item.get("has_scheme") or s_name) and s_name.lower() not in ("", "none", "no scheme"):
                            scheme_pts += get_scheme_points(s_name or "SIRISAMRUDDHI GOLDEN DREAMS", 1)
            except Exception:
                pass

    for oc in outdoor_custs:
        s_name = (oc.scheme_name or "").strip()
        if not s_name or s_name.lower() in ("none", "no scheme"):
            continue
        if oc.id in rejected_outdoor_ids:
            continue
        scheme_pts += get_scheme_points(s_name, 1)

    conversion_pts = 0
    for act in cust_acts:
        if (act.approval_status or "").upper() not in APPROVED_STATUSES:
            continue
        has_act_photo = bool((getattr(act, "form_image_url", None) or "").strip())
        parsed_items = False
        if act.breakdown:
            try:
                items = json.loads(act.breakdown)
                if isinstance(items, list) and len(items) > 0:
                    parsed_items = True
                    for item in items:
                        if not isinstance(item, dict):
                            continue
                        st_u = (item.get("status") or act.status or "").strip().upper()
                        has_item_photo = bool((item.get("sold_image_url") or "").strip()) or has_act_photo
                        if st_u == "SOLD" and has_item_photo:
                            conversion_pts += 2
                        if item.get("referred_to_other_counter") and st_u == "SOLD":
                            conversion_pts += 2
            except Exception:
                pass

        if not parsed_items:
            act_st_u = (act.status or "").strip().upper()
            if act_st_u == "SOLD" and has_act_photo:
                conversion_pts += 2
            if getattr(act, "referred_to_other_counter", False) and act_st_u == "SOLD":
                conversion_pts += 2

    pending_g = 0
    pending_v = 0
    pending_f = 0

    reference_pts = get_reference_points_for_employee(db, employee_id)
    conversion_pts += reference_pts

    total_pts = scheme_pts + conversion_pts
    return {
        "google_review_points": g_pts,
        "video_review_points": v_pts,
        "feedback_points": f_pts,
        "scheme_points": scheme_pts,
        "conversion_points": conversion_pts,
        "reference_points": reference_pts,
        "total_points": total_pts,
        "pending_points": pending_g + pending_v + pending_f,
    }


def list_reference_staff(db: Session, branch_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """
    Return active Employees and Managers for the specified branch for the Customer Log 'Reference' dropdown.
    HR and Admins (SUPER_ADMIN / ADMIN) are intentionally excluded.
    """
    branches = {b.id: b.name for b in db.query(Branch).all()}
    staff: List[Dict[str, Any]] = []

    emp_q = db.query(Employee).filter(func.lower(func.coalesce(Employee.status, "active")) == "active")
    if branch_id is not None:
        emp_q = emp_q.filter(Employee.branch_id == branch_id)
    employees = emp_q.order_by(Employee.full_name.asc()).all()

    for emp in employees:
        staff.append({
            "staff_key": f"EMPLOYEE:{emp.id}",
            "ref_type": "EMPLOYEE",
            "ref_id": emp.id,
            "full_name": emp.full_name,
            "role_label": "Employee",
            "branch_id": emp.branch_id,
            "branch_name": branches.get(emp.branch_id),
            "code": emp.employee_code,
        })

    mgr_q = db.query(User).filter(
        User.is_active == True,
        func.upper(User.role) == "MANAGER",
    )
    if branch_id is not None:
        mgr_q = mgr_q.filter(User.branch_id == branch_id)
    users = mgr_q.order_by(User.full_name.asc()).all()

    for u in users:
        staff.append({
            "staff_key": f"MANAGER:{u.id}",
            "ref_type": "MANAGER",
            "ref_id": u.id,
            "full_name": u.full_name,
            "role_label": "Manager",
            "branch_id": u.branch_id,
            "branch_name": branches.get(u.branch_id) if u.branch_id else None,
            "code": getattr(u, "manager_code", None) or u.username,
        })

    return staff


def get_reference_points_for_employee(db: Session, employee_id: int) -> int:
    """
    Award +2 points per approved customer item where visit_source == 'Reference'
    and the referred staff member is this Employee (or a Manager with the same name).
    HR and Admin never receive reference points.
    """
    emp = db.query(Employee).filter(Employee.id == employee_id).first()
    if not emp:
        return 0

    emp_name_norm = (emp.full_name or "").strip().lower()
    if not emp_name_norm:
        return 0

    # Preload HR/Admin names so legacy name-only matches never award points to HR/Admin
    non_point_users = (
        db.query(User)
        .filter(func.upper(User.role).in_(["HR", "ADMIN", "SUPER_ADMIN"]))
        .all()
    )
    non_point_names = {(u.full_name or "").strip().lower() for u in non_point_users if u.full_name}

    manager_name_by_id = {
        u.id: (u.full_name or "").strip().lower()
        for u in db.query(User).filter(func.upper(User.role) == "MANAGER").all()
    }

    approved_refs = (
        db.query(CustomerActivity)
        .filter(
            func.upper(CustomerActivity.approval_status).in_(list(APPROVED_STATUSES)),
        )
        .filter(
            (func.lower(func.coalesce(CustomerActivity.visit_source, "")) == "reference")
            | (CustomerActivity.breakdown.ilike('%"Reference"%'))
        )
        .all()
    )

    pts = 0
    for act in approved_refs:
        parsed_items = None
        if act.breakdown:
            try:
                raw = json.loads(act.breakdown)
                if isinstance(raw, list) and len(raw) > 0:
                    parsed_items = raw
            except Exception:
                parsed_items = None

        if parsed_items:
            for idx, item in enumerate(parsed_items):
                if not isinstance(item, dict):
                    continue
                v_src = (item.get("visit_source") or (act.visit_source if idx == 0 else "") or "").strip().lower()
                if v_src != "reference":
                    continue
                ref_type = (item.get("visit_source_ref_type") or "").strip().upper()
                if ref_type in ("HR", "ADMIN", "SUPER_ADMIN"):
                    continue
                ref_id = item.get("visit_source_ref_id")
                ref_name = (item.get("visit_source_note") or (act.visit_source_note if idx == 0 else "") or "").strip().lower()

                if ref_type == "EMPLOYEE" and ref_id is not None:
                    try:
                        if int(ref_id) == employee_id:
                            pts += 2
                    except Exception:
                        pass
                elif ref_type == "MANAGER" and ref_id is not None:
                    try:
                        mgr_name = manager_name_by_id.get(int(ref_id), "")
                        if mgr_name and mgr_name == emp_name_norm:
                            pts += 2
                    except Exception:
                        pass
                elif ref_name and ref_name == emp_name_norm and ref_name not in non_point_names:
                    pts += 2
        else:
            if (act.visit_source or "").strip().lower() == "reference":
                ref_name = (act.visit_source_note or "").strip().lower()
                if ref_name and ref_name == emp_name_norm and ref_name not in non_point_names:
                    pts += 2

    return pts
