import logging
import os
import threading
import time
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import HTTPException, status

from backend.app.core.config import settings

logger = logging.getLogger("developer_stock_service")

_EXCEL_LOCK = threading.Lock()
_EXCEL_CACHE: Dict[str, Any] = {"mtime": None, "path": None, "rows": []}

_BILLING_TOKEN_LOCK = threading.Lock()
_BILLING_TOKEN_CACHE: Dict[str, Any] = {"token": None, "expires_at": 0.0}

_BILLING_INDEX_LOCK = threading.Lock()
_BILLING_INDEX_CACHE: Dict[str, Any] = {
    "expires_at": 0.0,
    "stock_by_tag": {},
    "sales_by_tag": {},
}

_EXCEL_EPOCH = datetime(1899, 12, 30)


def _norm_tag(tag: Any) -> str:
    s = str(tag or "").strip().upper()
    return s.lstrip("0") or s


def _to_float(val: Any) -> float:
    if val is None or val == "":
        return 0.0
    try:
        return round(float(val), 3)
    except Exception:
        return 0.0


def _to_int(val: Any) -> int:
    if val is None or val == "":
        return 0
    try:
        return int(float(val))
    except Exception:
        return 0


def _format_excel_date(raw: Any) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if "/" in s or "-" in s:
        return s
    try:
        serial = float(s)
        if 20000 < serial < 80000:
            return (_EXCEL_EPOCH + timedelta(days=int(serial))).strftime("%Y-%m-%d")
    except Exception:
        pass
    return s


def _resolve_stock_full_path() -> Optional[Path]:
    backend_dir = Path(__file__).resolve().parent.parent.parent
    candidates = [
        backend_dir / "stock full.xlsx",
        backend_dir.parent / "stock full.xlsx",
    ]
    for p in candidates:
        if p.exists() and p.is_file():
            return p
    return None


def _parse_stock_full_xlsx(xlsx_path: Path) -> List[Dict[str, Any]]:
    """Parse stock full.xlsx via zipfile + ElementTree (fast, zero external openpyxl dependency)."""
    ns_main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    shared_strings: List[str] = []

    with zipfile.ZipFile(xlsx_path, "r") as z:
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(f"{{{ns_main}}}si"):
                shared_strings.append("".join(t.text or "" for t in si.iter(f"{{{ns_main}}}t")))

        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in z.namelist():
            ws_files = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
            if not ws_files:
                return []
            sheet_name = ws_files[0]

        ws_root = ET.fromstring(z.read(sheet_name))

        def _col_index(cell_ref: str) -> int:
            idx = 0
            for ch in cell_ref:
                if ch.isalpha():
                    idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
                else:
                    break
            return max(0, idx - 1)

        headers: List[str] = []
        parsed_rows: List[Dict[str, Any]] = []

        for row_el in ws_root.iter(f"{{{ns_main}}}row"):
            row_vals: Dict[int, str] = {}
            max_idx = 0
            for c_el in row_el.findall(f"{{{ns_main}}}c"):
                ref = c_el.get("r", "")
                c_idx = _col_index(ref) if ref else len(row_vals)
                if c_idx > max_idx:
                    max_idx = c_idx
                c_type = c_el.get("t", "")
                v_el = c_el.find(f"{{{ns_main}}}v")
                val = v_el.text if v_el is not None and v_el.text is not None else ""
                if c_type == "s" and val.isdigit():
                    s_i = int(val)
                    val = shared_strings[s_i] if 0 <= s_i < len(shared_strings) else ""
                elif c_type == "inlineStr":
                    val = "".join(t.text or "" for t in c_el.iter(f"{{{ns_main}}}t"))
                row_vals[c_idx] = val.strip()

            dense = [row_vals.get(i, "") for i in range(max_idx + 1)]
            if not headers:
                upper_set = {v.upper() for v in dense if v}
                if "TAGNO" in upper_set or "ITEM NAME" in upper_set:
                    headers = [h.upper().strip() for h in dense]
                continue

            if not any(dense):
                continue

            raw_map = {headers[i]: (dense[i] if i < len(dense) else "") for i in range(len(headers)) if headers[i]}
            tagno = raw_map.get("TAGNO", "")
            item_name = raw_map.get("ITEM NAME", "")
            if not tagno and not item_name:
                continue

            parsed_rows.append({
                "item_id": raw_map.get("ITEM.ID", ""),
                "tagno": tagno,
                "item_name": item_name,
                "subitem": raw_map.get("SUBITEM", ""),
                "itemtype": raw_map.get("ITEMTYPE", ""),
                "pcs": _to_int(raw_map.get("PCS")),
                "grs_wt": _to_float(raw_map.get("GRS WT")),
                "net_wt": _to_float(raw_map.get("NET WT")),
                "wastper": _to_float(raw_map.get("WASTPER")),
                "wastage": _to_float(raw_map.get("WASTAGE")),
                "mcgrm": _to_float(raw_map.get("MCGRM")),
                "mc": _to_float(raw_map.get("MC")),
                "diapcs": _to_int(raw_map.get("DIAPCS")),
                "diawt": _to_float(raw_map.get("DIAWT")),
                "diaamt": _to_float(raw_map.get("DIAAMT")),
                "stnpcs": _to_int(raw_map.get("STNPCS")),
                "stnwt": _to_float(raw_map.get("STNWT")),
                "stnamt": _to_float(raw_map.get("STNAMT")),
                "recdate": _format_excel_date(raw_map.get("RECDATE")),
                "counter": raw_map.get("COUNTER", ""),
                "size": raw_map.get("SIZE", ""),
                "extrawt": _to_float(raw_map.get("EXTRAWT")),
            })

    return parsed_rows


def _get_cached_full_stock() -> Dict[str, Any]:
    path = _resolve_stock_full_path()
    if not path:
        return {"rows": [], "file_found": False, "file_path": None}

    mtime = path.stat().st_mtime
    with _EXCEL_LOCK:
        if _EXCEL_CACHE["path"] != str(path) or _EXCEL_CACHE["mtime"] != mtime:
            rows = _parse_stock_full_xlsx(path)
            _EXCEL_CACHE["path"] = str(path)
            _EXCEL_CACHE["mtime"] = mtime
            _EXCEL_CACHE["rows"] = rows
        return {"rows": _EXCEL_CACHE["rows"], "file_found": True, "file_path": str(path)}


def _segregate_stock_rows(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    totals = {
        "total_items": len(rows),
        "total_pcs": 0,
        "total_grs_wt": 0.0,
        "total_net_wt": 0.0,
        "total_wastage": 0.0,
        "total_mc": 0.0,
        "total_dia_pcs": 0,
        "total_dia_wt": 0.0,
        "total_dia_amt": 0.0,
        "total_stn_pcs": 0,
        "total_stn_wt": 0.0,
        "total_stn_amt": 0.0,
    }
    by_itemtype: Dict[str, Dict[str, Any]] = {}
    by_counter: Dict[str, Dict[str, Any]] = {}
    by_item_name: Dict[str, Dict[str, Any]] = {}

    def _acc(bucket: Dict[str, Dict[str, Any]], key: str, r: Dict[str, Any]) -> None:
        k = key or "Unspecified"
        entry = bucket.setdefault(k, {
            "name": k,
            "count": 0,
            "pcs": 0,
            "grs_wt": 0.0,
            "net_wt": 0.0,
            "mc": 0.0,
            "dia_amt": 0.0,
            "stn_amt": 0.0,
        })
        entry["count"] += 1
        entry["pcs"] += r.get("pcs", 0)
        entry["grs_wt"] += r.get("grs_wt", 0.0)
        entry["net_wt"] += r.get("net_wt", 0.0)
        entry["mc"] += r.get("mc", 0.0)
        entry["dia_amt"] += r.get("diaamt", 0.0)
        entry["stn_amt"] += r.get("stnamt", 0.0)

    for r in rows:
        totals["total_pcs"] += r.get("pcs", 0)
        totals["total_grs_wt"] += r.get("grs_wt", 0.0)
        totals["total_net_wt"] += r.get("net_wt", 0.0)
        totals["total_wastage"] += r.get("wastage", 0.0)
        totals["total_mc"] += r.get("mc", 0.0)
        totals["total_dia_pcs"] += r.get("diapcs", 0)
        totals["total_dia_wt"] += r.get("diawt", 0.0)
        totals["total_dia_amt"] += r.get("diaamt", 0.0)
        totals["total_stn_pcs"] += r.get("stnpcs", 0)
        totals["total_stn_wt"] += r.get("stnwt", 0.0)
        totals["total_stn_amt"] += r.get("stnamt", 0.0)
        _acc(by_itemtype, r.get("itemtype", ""), r)
        _acc(by_counter, r.get("counter", ""), r)
        _acc(by_item_name, r.get("item_name", ""), r)

    for k in ("total_grs_wt", "total_net_wt", "total_wastage", "total_mc", "total_dia_wt", "total_dia_amt", "total_stn_wt", "total_stn_amt"):
        totals[k] = round(totals[k], 2)

    def _finalize(bucket: Dict[str, Dict[str, Any]], limit: int = 40) -> List[Dict[str, Any]]:
        out = list(bucket.values())
        for e in out:
            e["grs_wt"] = round(e["grs_wt"], 2)
            e["net_wt"] = round(e["net_wt"], 2)
            e["mc"] = round(e["mc"], 2)
            e["dia_amt"] = round(e["dia_amt"], 2)
            e["stn_amt"] = round(e["stn_amt"], 2)
        out.sort(key=lambda x: x["net_wt"], reverse=True)
        return out[:limit]

    return {
        "totals": totals,
        "by_itemtype": _finalize(by_itemtype),
        "by_counter": _finalize(by_counter),
        "by_item_name": _finalize(by_item_name),
    }


def query_full_stock(
    search: Optional[str] = None,
    item_name: Optional[str] = None,
    itemtype: Optional[str] = None,
    counter: Optional[str] = None,
    subitem: Optional[str] = None,
    min_net_wt: Optional[float] = None,
    max_net_wt: Optional[float] = None,
    page: int = 1,
    page_size: int = 50,
) -> Dict[str, Any]:
    cached = _get_cached_full_stock()
    all_rows: List[Dict[str, Any]] = cached["rows"]

    item_names = sorted({r["item_name"] for r in all_rows if r["item_name"]})
    itemtypes = sorted({r["itemtype"] for r in all_rows if r["itemtype"]})
    counters = sorted({r["counter"] for r in all_rows if r["counter"]})
    subitems = sorted({r["subitem"] for r in all_rows if r["subitem"]})

    q = (search or "").strip().lower()
    in_f = (item_name or "").strip().lower()
    it_f = (itemtype or "").strip().lower()
    ct_f = (counter or "").strip().lower()
    sub_f = (subitem or "").strip().lower()

    filtered: List[Dict[str, Any]] = []
    for r in all_rows:
        if in_f and r["item_name"].lower() != in_f:
            continue
        if it_f and r["itemtype"].lower() != it_f:
            continue
        if ct_f and r["counter"].lower() != ct_f:
            continue
        if sub_f and r["subitem"].lower() != sub_f:
            continue
        if min_net_wt is not None and r["net_wt"] < min_net_wt:
            continue
        if max_net_wt is not None and r["net_wt"] > max_net_wt:
            continue
        if q:
            hay = f"{r['tagno']} {r['item_name']} {r['subitem']} {r['counter']} {r['itemtype']} {r['item_id']}".lower()
            if q not in hay:
                continue
        filtered.append(r)

    segregated = _segregate_stock_rows(filtered)
    safe_size = max(10, min(200, page_size))
    safe_page = max(1, page)
    start = (safe_page - 1) * safe_size
    end = start + safe_size

    return {
        "file_found": cached["file_found"],
        "total_in_file": len(all_rows),
        "filtered_count": len(filtered),
        "page": safe_page,
        "page_size": safe_size,
        "total_pages": max(1, (len(filtered) + safe_size - 1) // safe_size),
        "items": filtered[start:end],
        "filters": {
            "item_names": item_names,
            "itemtypes": itemtypes,
            "counters": counters,
            "subitems": subitems,
        },
        **segregated,
    }


# ---------------------------------------------------------------------------
# Billing Team External API Integration (Auth/Gettoken, ITEMWISE_STOCK, SALES_DETAIL)
# ---------------------------------------------------------------------------

def _extract_token(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        if isinstance(data, str):
            return data.strip()
        if isinstance(data, dict):
            for k in ("token", "access_token", "Token", "jwt", "data"):
                v = data.get(k)
                if isinstance(v, str) and v.strip():
                    return v.strip()
    except Exception:
        pass
    txt = resp.text.strip().strip('"')
    if not txt:
        raise HTTPException(status_code=503, detail="Billing API returned an empty auth token.")
    return txt


def get_billing_token(force_refresh: bool = False) -> str:
    base_url = (getattr(settings, "BILLING_API_BASE_URL", "http://106.51.74.166:92") or "").rstrip("/")
    username = getattr(settings, "BILLING_API_USERNAME", "1")
    password = getattr(settings, "BILLING_API_PASSWORD", "1")

    with _BILLING_TOKEN_LOCK:
        now = time.monotonic()
        if not force_refresh and _BILLING_TOKEN_CACHE["token"] and now < _BILLING_TOKEN_CACHE["expires_at"]:
            return _BILLING_TOKEN_CACHE["token"]

        try:
            resp = httpx.post(
                f"{base_url}/Auth/Gettoken",
                json={"username": username, "password": password},
                timeout=15.0,
            )
            resp.raise_for_status()
        except httpx.HTTPError as exc:
            logger.error(f"[Billing API] Token request failed: {exc}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Unable to authenticate with Billing API ({base_url}): {str(exc)}",
            )

        tok = _extract_token(resp)
        _BILLING_TOKEN_CACHE["token"] = tok
        _BILLING_TOKEN_CACHE["expires_at"] = now + 1800  # 30 minutes
        return tok


def _extract_rows_payload(data: Any) -> List[Dict[str, Any]]:
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(data, dict):
        for k in ("result1", "Result1", "data", "Data", "Table", "table", "result", "Result", "items", "Items", "rows", "Rows"):
            val = data.get(k)
            if isinstance(val, list):
                return [r for r in val if isinstance(r, dict)]
        return [data]
    return []


def _post_billing_api(path: str, payload: Any) -> List[Dict[str, Any]]:
    base_url = (getattr(settings, "BILLING_API_BASE_URL", "http://106.51.74.166:92") or "").rstrip("/")
    token = get_billing_token(force_refresh=False)

    try:
        resp = httpx.post(
            f"{base_url}{path}",
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
            timeout=60.0,
        )
        if resp.status_code == 401:
            token = get_billing_token(force_refresh=True)
            resp = httpx.post(
                f"{base_url}{path}",
                json=payload,
                headers={"Authorization": f"Bearer {token}"},
                timeout=60.0,
            )
        resp.raise_for_status()
        return _extract_rows_payload(resp.json())
    except httpx.HTTPError as exc:
        logger.error(f"[Billing API] Request {path} failed: {exc}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Billing API request {path} failed: {str(exc)}",
        )


def fetch_billing_stock(filters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    f = filters or {}
    payload = [
        {
            "fdate": str(f.get("fdate") or ""),
            "tdate": str(f.get("tdate") or ""),
            "tagno": str(f.get("tagno") or ""),
            "styleno": str(f.get("styleno") or ""),
            "metalid": str(f.get("metalid") or ""),
            "itemid": str(f.get("itemid") or ""),
            "subitemid": str(f.get("subitemid") or ""),
            "studdeditemid": "",
            "studdedsubitemid": "",
            "itemgroup": str(f.get("itemgroup") or ""),
            "itemtypeid": str(f.get("itemtypeid") or ""),
            "itemsizeid": "",
            "itemctrid": str(f.get("itemctrid") or ""),
            "trayid": "",
            "attribute": "",
            "supplierid": "",
            "costid": "",
            "companyid": "",
            "fpcs": "",
            "tpcs": "",
            "grsnet_wt": str(f.get("grsnet_wt") or "NET"),
            "fwt": "",
            "twt": "",
            "frate": "",
            "trate": "",
            "fstnpcs": "",
            "tstnpcs": "",
            "fstnwt": "",
            "tstnwt": "",
            "fdiapcs": "",
            "tdiapcs": "",
            "fdiawt": "",
            "tdiawt": "",
            "fdays": "",
            "tdays": "",
            "flotno": "",
            "tlotno": "",
            "narration": "",
            "withapproval": "N",
            "withattribute": "Y",
            "withimage": "N",
            "withcummulative": "N",
            "withpurchase": "N",
            "authorised": "Y",
            "multimetal": "",
            "itemshortname": "N",
            "suppliershortname": "N",
            "hallmark": "NH",
            "entrytype": "",
            "invoiceno": "",
            "datebasedon": "R",
            "groupby": "",
            "searchfield": "",
            "searchkey": "",
            "searchdata": "",
            "orderby": "",
            "data": "STOCK",
            "output": "DETAIL",
            "page": "",
            "size": "",
            "tempid": "Tempname",
        }
    ]
    rows = _post_billing_api("/ITEMTAG/ITEMWISE_STOCK", payload)
    columns = list(rows[0].keys()) if rows else []

    # Compute numeric column sums dynamically for summary cards
    numeric_totals: Dict[str, float] = {}
    for col in columns:
        total_v = 0.0
        any_num = False
        for r in rows:
            val = r.get(col)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                total_v += float(val)
                any_num = True
        if any_num and any(k in col.lower() for k in ("pcs", "wt", "amt", "amount", "mc", "val", "total", "qty")):
            numeric_totals[col] = round(total_v, 2)

    return {
        "count": len(rows),
        "columns": columns,
        "items": rows,
        "numeric_totals": numeric_totals,
    }


def fetch_billing_sales(fdate: str, tdate: str) -> Dict[str, Any]:
    rows = _post_billing_api("/AGM_POS_BILLING/SALES_DETAIL", {"fdate": fdate, "tdate": tdate})
    columns = list(rows[0].keys()) if rows else []

    numeric_totals: Dict[str, float] = {}
    for col in columns:
        total_v = 0.0
        any_num = False
        for r in rows:
            val = r.get(col)
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                total_v += float(val)
                any_num = True
        if any_num and any(k in col.lower() for k in ("pcs", "wt", "amt", "amount", "net", "grs", "tax", "gst", "total", "val", "qty", "rate")):
            numeric_totals[col] = round(total_v, 2)

    return {
        "count": len(rows),
        "columns": columns,
        "items": rows,
        "numeric_totals": numeric_totals,
    }


def compare_full_stock_with_billing(
    tdate: str = "2026-07-28",
    grsnet_wt: str = "NET",
    match_filter: str = "all",
    search: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> Dict[str, Any]:
    """Compare stock full.xlsx against live Billing API ITEMWISE_STOCK by TAGNO."""
    cached = _get_cached_full_stock()
    excel_rows = cached["rows"]
    billing_res = fetch_billing_stock({"tdate": tdate, "grsnet_wt": grsnet_wt})
    billing_rows = billing_res.get("items", [])

    excel_by_tag: Dict[str, Dict[str, Any]] = {}
    for r in excel_rows:
        tag = _norm_tag(r.get("tagno"))
        if tag:
            excel_by_tag[tag] = r

    billing_by_tag: Dict[str, Dict[str, Any]] = {}
    for b in billing_rows:
        tag = _norm_tag(b.get("TAGNO") or b.get("tagno"))
        if tag:
            billing_by_tag[tag] = b

    all_tags = sorted(set(excel_by_tag.keys()) | set(billing_by_tag.keys()))

    similar_count = 0
    exact_wt_match_count = 0
    only_excel_count = 0
    only_billing_count = 0

    compared_rows: List[Dict[str, Any]] = []
    q = (search or "").strip().lower()
    mf = (match_filter or "all").strip().lower()

    for tag in all_tags:
        ex = excel_by_tag.get(tag)
        bl = billing_by_tag.get(tag)
        if ex and bl:
            status_key = "similar"
            similar_count += 1
            ex_net = _to_float(ex.get("net_wt"))
            bl_net = _to_float(bl.get("NETWT") or bl.get("net_wt"))
            if abs(ex_net - bl_net) < 0.01:
                exact_wt_match_count += 1
        elif ex:
            status_key = "only_excel"
            only_excel_count += 1
        else:
            status_key = "only_billing"
            only_billing_count += 1

        if mf != "all" and mf != status_key:
            continue

        item_name = (ex.get("item_name") if ex else None) or (bl.get("ITEMNAME") if bl else "") or ""
        counter = (ex.get("counter") if ex else None) or (bl.get("ITEMCTRNAME") if bl else "") or ""
        itemtype = (ex.get("itemtype") if ex else None) or (bl.get("ITEMTYPENAME") if bl else "") or ""

        if q:
            hay = f"{tag} {item_name} {counter} {itemtype}".lower()
            if q not in hay:
                continue

        compared_rows.append({
            "tagno": tag,
            "match_status": status_key,
            "item_name": item_name,
            "counter": counter,
            "itemtype": itemtype,
            "excel_pcs": _to_int(ex.get("pcs")) if ex else None,
            "billing_pcs": _to_int(bl.get("PCS")) if bl else None,
            "excel_grs_wt": _to_float(ex.get("grs_wt")) if ex else None,
            "billing_grs_wt": _to_float(bl.get("GRSWT")) if bl else None,
            "excel_net_wt": _to_float(ex.get("net_wt")) if ex else None,
            "billing_net_wt": _to_float(bl.get("NETWT")) if bl else None,
            "excel_mc": _to_float(ex.get("mc")) if ex else None,
            "billing_mc": _to_float(bl.get("MC")) if bl else None,
        })

    safe_size = max(10, min(200, page_size))
    safe_page = max(1, page)
    start = (safe_page - 1) * safe_size
    end = start + safe_size

    total_excel_tags = len(excel_by_tag)
    total_billing_tags = len(billing_by_tag)
    similarity_pct = round((similar_count / total_billing_tags) * 100, 1) if total_billing_tags > 0 else 0.0

    return {
        "summary": {
            "excel_total_rows": len(excel_rows),
            "excel_unique_tags": total_excel_tags,
            "billing_total_rows": len(billing_rows),
            "billing_unique_tags": total_billing_tags,
            "similar_count": similar_count,
            "exact_wt_match_count": exact_wt_match_count,
            "only_excel_count": only_excel_count,
            "only_billing_count": only_billing_count,
            "similarity_pct_of_billing": similarity_pct,
        },
        "filtered_count": len(compared_rows),
        "page": safe_page,
        "page_size": safe_size,
        "total_pages": max(1, (len(compared_rows) + safe_size - 1) // safe_size),
        "items": compared_rows[start:end],
    }


def get_billing_tag_index(force_refresh: bool = False) -> Dict[str, Dict[str, Dict[str, Any]]]:
    """
    Returns cached {stock_by_tag, sales_by_tag} from the Billing API (10-min TTL).
    Read-only; never modifies billing system data.
    """
    if os.environ.get("PYTEST_CURRENT_TEST") and not force_refresh:
        return {"stock_by_tag": {}, "sales_by_tag": {}}

    now = time.monotonic()
    with _BILLING_INDEX_LOCK:
        if (
            not force_refresh
            and _BILLING_INDEX_CACHE["expires_at"] > now
            and (_BILLING_INDEX_CACHE["stock_by_tag"] or _BILLING_INDEX_CACHE["sales_by_tag"])
        ):
            return {
                "stock_by_tag": _BILLING_INDEX_CACHE["stock_by_tag"],
                "sales_by_tag": _BILLING_INDEX_CACHE["sales_by_tag"],
            }

        today_str = datetime.now().strftime("%Y-%m-%d")
        stock_by_tag: Dict[str, Dict[str, Any]] = {}
        sales_by_tag: Dict[str, Dict[str, Any]] = {}
        try:
            stock_res = fetch_billing_stock({"tdate": today_str, "grsnet_wt": "NET"})
            for row in stock_res.get("items", []):
                tag = _norm_tag(row.get("TAGNO") or row.get("tagno"))
                if tag:
                    stock_by_tag[tag] = row
        except Exception as exc:
            logger.warning(f"[Billing Index] Stock fetch failed: {exc}")
            stock_by_tag = _BILLING_INDEX_CACHE.get("stock_by_tag", {})

        try:
            sales_res = fetch_billing_sales("2026-01-01", today_str)
            for row in sales_res.get("items", []):
                tag = _norm_tag(row.get("TAGNO") or row.get("tagno"))
                if tag:
                    sales_by_tag[tag] = row
        except Exception as exc:
            logger.warning(f"[Billing Index] Sales fetch failed: {exc}")
            sales_by_tag = _BILLING_INDEX_CACHE.get("sales_by_tag", {})

        _BILLING_INDEX_CACHE["stock_by_tag"] = stock_by_tag
        _BILLING_INDEX_CACHE["sales_by_tag"] = sales_by_tag
        _BILLING_INDEX_CACHE["expires_at"] = time.monotonic() + 600
        return {"stock_by_tag": stock_by_tag, "sales_by_tag": sales_by_tag}


def get_billing_tag_status(tag_no: str) -> Optional[str]:
    """Return 'Sold', 'Unsold', or None for a given tag_no using the cached Billing API index."""
    clean = _norm_tag(tag_no)
    if not clean:
        return None
    idx = get_billing_tag_index(force_refresh=False)
    in_stock = clean in idx["stock_by_tag"]
    in_sales = clean in idx["sales_by_tag"]
    if in_sales and not in_stock:
        return "Sold"
    if in_stock:
        return "Unsold"
    return None


def search_billing_tags(query: str, limit: int = 10, exclude_tags: Optional[set] = None) -> List[Dict[str, Any]]:
    """Search live Billing API stock (Unsold) and sales (Sold) by TAGNO or item name."""
    clean_q = (query or "").strip().upper()
    clean_q_norm = _norm_tag(clean_q)
    if not clean_q:
        return []
    excl = {_norm_tag(t) for t in (exclude_tags or set())}
    idx = get_billing_tag_index(force_refresh=False)
    results: List[Dict[str, Any]] = []
    seen = set(excl)
    synth_id = -1

    # 1. Search Unsold Billing Stock first
    for norm_tag, row in idx["stock_by_tag"].items():
        if norm_tag in seen:
            continue
        raw_tag = str(row.get("TAGNO") or row.get("tagno") or norm_tag).strip().upper()
        item_name = str(row.get("ITEMNAME") or row.get("DETAILS") or row.get("Z_ITEMID") or "Billing Stock Item").strip()
        if clean_q in raw_tag or clean_q_norm in norm_tag or clean_q in item_name.upper():
            seen.add(norm_tag)
            results.append({
                "id": synth_id,
                "tag_no": raw_tag,
                "item_id": str(row.get("Z_ITEMID") or ""),
                "item_name": item_name,
                "sub_item": str(row.get("SUBITEMNAME") or ""),
                "item_type": str(row.get("ITEMTYPENAME") or ""),
                "gross_weight": _to_float(row.get("GRSWT")),
                "net_weight": _to_float(row.get("NETWT")),
                "pcs": _to_int(row.get("PCS")) or 1,
                "making_charges": _to_float(row.get("MC")),
                "counter": str(row.get("ITEMCTRNAME") or "Billing Stock"),
                "is_sold": False,
                "billing_status": "Unsold",
                "source": "billing_stock",
            })
            synth_id -= 1
            if len(results) >= limit:
                return results

    # 2. Search Sold Billing Sales
    for norm_tag, row in idx["sales_by_tag"].items():
        if norm_tag in seen:
            continue
        raw_tag = str(row.get("TAGNO") or row.get("tagno") or norm_tag).strip().upper()
        item_name = str(row.get("ITEMNAME") or f"Item #{row.get('Z_ITEMID') or ''}").strip()
        if clean_q in raw_tag or clean_q_norm in norm_tag or clean_q in item_name.upper():
            seen.add(norm_tag)
            results.append({
                "id": synth_id,
                "tag_no": raw_tag,
                "item_id": str(row.get("Z_ITEMID") or ""),
                "item_name": item_name,
                "sub_item": str(row.get("Z_SUBITEMID") or ""),
                "item_type": str(row.get("TRANTYPE") or "SA"),
                "gross_weight": _to_float(row.get("GRSWT")),
                "net_weight": _to_float(row.get("NETWT")),
                "pcs": _to_int(row.get("PCS")) or 1,
                "making_charges": 0.0,
                "counter": str(row.get("PREFIX") or "Billing Sales"),
                "is_sold": True,
                "billing_status": "Sold",
                "source": "billing_sales",
            })
            synth_id -= 1
            if len(results) >= limit:
                return results

    return results
