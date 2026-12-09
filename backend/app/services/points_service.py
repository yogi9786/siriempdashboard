import json
from typing import Dict, Set
from sqlalchemy.orm import Session

from backend.app.models.activity import CustomerActivity, GoogleReview, SchemeRecord, VideoReview
from backend.app.models.feedback import CustomerFeedback
from backend.app.models.outdoor_marketing import OutdoorMarketingCustomer

APPROVED_STATUSES: Set[str] = {"APPROVED", "VERIFIED", "PUBLISHED"}
CONVERTED_STATUSES: Set[str] = {"SOLD", "CLOSED", "CONVERTED", "EXCHANGE"}


def get_scheme_points(scheme_name: str, count: int = 1) -> int:
    """Return points for a closed/converted scheme: Dreams=5, Ambari=3, Nidhi=2."""
    name_u = (scheme_name or "").upper()
    qty = max(1, int(count or 1))
    if "DREAMS" in name_u:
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
    f_pts = sum(1 for f in f_revs if (f.status or "").upper() in APPROVED_STATUSES)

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
    pending_f = sum(1 for f in f_revs if (f.status or "").upper() == "PENDING")

    total_pts = g_pts + v_pts + f_pts + scheme_pts + conversion_pts
    return {
        "google_review_points": g_pts,
        "video_review_points": v_pts,
        "feedback_points": f_pts,
        "scheme_points": scheme_pts,
        "conversion_points": conversion_pts,
        "total_points": total_pts,
        "pending_points": pending_g + pending_v + pending_f,
    }
