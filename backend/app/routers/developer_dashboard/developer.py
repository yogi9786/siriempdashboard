import hmac
from datetime import date, timedelta
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status

from backend.app.core.config import settings
from backend.app.services.auth_service import load_live_env_dict
from backend.app.core.security import (
    check_login_rate_limit,
    create_access_token,
    record_failed_login,
    reset_failed_login,
)
from backend.app.dependencies.auth import DeveloperIdentity, get_current_developer
from backend.app.schemas.auth import LoginRequest, TokenResponse
from backend.app.services.developer_stock_service import (
    compare_full_stock_with_billing,
    fetch_billing_sales,
    fetch_billing_stock,
    query_full_stock,
)

router = APIRouter(prefix="/api/v1/developer", tags=["Developer Portal"])


@router.post("/auth/login", response_model=TokenResponse, summary="Authenticate Developer Portal user via .env credentials")
def developer_login(request: Request, login_data: LoginRequest):
    client_ip = request.client.host if request.client else "developer_login"
    username_clean = (login_data.username or "").strip()
    password_clean = (login_data.password or "").strip()
    user_key = f"dev:{username_clean.lower()}"

    check_login_rate_limit(client_ip)
    check_login_rate_limit(user_key)

    live_env = load_live_env_dict()
    env_user = (live_env.get("DEVELOPER_USERNAME") or getattr(settings, "DEVELOPER_USERNAME", "developer_siri")).strip().strip('"').strip("'")
    env_pwd = (live_env.get("DEVELOPER_PASSWORD") or getattr(settings, "DEVELOPER_PASSWORD", "dev@siri2026")).strip().strip('"').strip("'")
    env_name = (live_env.get("DEVELOPER_NAME") or getattr(settings, "DEVELOPER_NAME", "Developer Admin")).strip().strip('"').strip("'")

    user_ok = hmac.compare_digest(username_clean.lower(), env_user.lower())
    pwd_ok = hmac.compare_digest(password_clean, env_pwd)
    if not (user_ok and pwd_ok):
        record_failed_login(client_ip)
        record_failed_login(user_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Developer username or password.",
        )

    reset_failed_login(client_ip)
    reset_failed_login(user_key)

    expire_mins = max(2880, settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    token = create_access_token(
        subject="env-developer",
        branch_id=None,
        branch_code="DEVELOPER",
        role="DEVELOPER",
        user_type="env_developer",
        expires_delta=timedelta(minutes=expire_mins),
        extra_claims={
            "username": env_user,
            "full_name": env_name,
            "role": "DEVELOPER",
        },
    )
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=expire_mins * 60,
        user_id=0,
        username=env_user,
        full_name=env_name,
        role="DEVELOPER",
        branch_id=0,
        branch_code="DEVELOPER",
        branch_name="Developer Portal",
    )


@router.get("/auth/me", summary="Get current authenticated Developer identity")
def developer_me(current_dev: DeveloperIdentity = Depends(get_current_developer)):
    return {
        "username": current_dev.username,
        "full_name": current_dev.full_name,
        "role": current_dev.role,
    }


@router.get("/stock-full", summary="Query full stock details from stock full.xlsx with filters and segregation")
def get_full_stock_details(
    search: Optional[str] = Query(None),
    item_name: Optional[str] = Query(None),
    itemtype: Optional[str] = Query(None),
    counter: Optional[str] = Query(None),
    subitem: Optional[str] = Query(None),
    min_net_wt: Optional[float] = Query(None),
    max_net_wt: Optional[float] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=10, le=200),
    current_dev: DeveloperIdentity = Depends(get_current_developer),
):
    return query_full_stock(
        search=search,
        item_name=item_name,
        itemtype=itemtype,
        counter=counter,
        subitem=subitem,
        min_net_wt=min_net_wt,
        max_net_wt=max_net_wt,
        page=page,
        page_size=page_size,
    )


@router.post("/billing/stock", summary="Fetch live stock from Billing API (ITEMWISE_STOCK)")
def get_billing_live_stock(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    current_dev: DeveloperIdentity = Depends(get_current_developer),
):
    return fetch_billing_stock(payload)


@router.post("/billing/sales", summary="Fetch live sales from Billing API (SALES_DETAIL)")
def get_billing_live_sales(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    current_dev: DeveloperIdentity = Depends(get_current_developer),
):
    p = payload or {}
    today_iso = date.today().isoformat()
    fdate = str(p.get("fdate") or date.today().replace(day=1).isoformat())
    tdate = str(p.get("tdate") or today_iso)
    return fetch_billing_sales(fdate=fdate, tdate=tdate)


@router.post("/stock-compare", summary="Compare stock full.xlsx against live Billing API ITEMWISE_STOCK")
def compare_stock_sources(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    current_dev: DeveloperIdentity = Depends(get_current_developer),
):
    p = payload or {}
    return compare_full_stock_with_billing(
        tdate=str(p.get("tdate") or "2026-07-28"),
        grsnet_wt=str(p.get("grsnet_wt") or "NET"),
        match_filter=str(p.get("match_filter") or "all"),
        search=p.get("search"),
        page=int(p.get("page") or 1),
        page_size=int(p.get("page_size") or 50),
    )
