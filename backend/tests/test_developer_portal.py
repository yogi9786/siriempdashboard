from unittest.mock import patch

from backend.app.core.config import settings


def test_updated_employee_codes_for_thagellappa_and_suchithra(client, manager_auth_headers):
    """Verify THAGGELLAPPA -> EMP-YEL-005 and SUCHITHRA -> EMP-YEL-021."""
    emps = client.get("/api/v1/employees", headers=manager_auth_headers)
    assert emps.status_code == 200, emps.text
    by_name = {e["full_name"].strip().upper(): e["employee_code"] for e in emps.json()}
    assert by_name.get("THAGGELLAPPA") == "EMP-YEL-005"
    assert by_name.get("SUCHITHRA") == "EMP-YEL-021"


def test_developer_login_full_stock_and_billing_apis(client):
    """Verify Developer .env login, stock full.xlsx query/filters/segregation, and Billing API integration."""
    # 1. Invalid credentials fail
    bad = client.post(
        "/api/v1/developer/auth/login",
        json={"username": settings.DEVELOPER_USERNAME, "password": "wrong-password"},
    )
    assert bad.status_code == 401

    # 2. Valid .env credentials succeed
    ok = client.post(
        "/api/v1/developer/auth/login",
        json={"username": settings.DEVELOPER_USERNAME, "password": settings.DEVELOPER_PASSWORD},
    )
    assert ok.status_code == 200, ok.text
    dev_headers = {"Authorization": f"Bearer {ok.json()['access_token']}"}

    # 3. Full stock Excel endpoint returns rows, filters, totals, and segregated buckets
    stock_res = client.get("/api/v1/developer/stock-full?page=1&page_size=20", headers=dev_headers)
    assert stock_res.status_code == 200, stock_res.text
    sdata = stock_res.json()
    assert sdata["file_found"] is True
    assert sdata["total_in_file"] > 30000
    assert len(sdata["items"]) == 20
    assert sdata["totals"]["total_net_wt"] > 0
    assert len(sdata["by_counter"]) > 0
    assert len(sdata["by_itemtype"]) > 0

    # 4. Billing Stock & Sales APIs work cleanly via mocked httpx
    class FakeResp:
        def __init__(self, payload, status_code=200):
            self._payload = payload
            self.status_code = status_code
            self.text = "ok"

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    def fake_post(url, json=None, headers=None, timeout=None):
        if url.endswith("/Auth/Gettoken"):
            return FakeResp({"token": "fake-billing-jwt"})
        if url.endswith("/ITEMTAG/ITEMWISE_STOCK"):
            return FakeResp({"result1": [{"TAGNO": "7231412", "ITEMNAME": "STUDS", "ITEMCTRNAME": "STUDS", "ITEMTYPENAME": "916", "NETWT": 6.34, "GRSWT": 6.34, "PCS": 2, "MC": 6637.16}]})
        if url.endswith("/AGM_POS_BILLING/SALES_DETAIL"):
            return FakeResp({"result1": [{"BILLNO": "INV-101", "NETAMT": 85000.0, "NETWT": 12.5}]})
        return FakeResp([])

    with patch("backend.app.services.developer_dashboard.developer_stock_service.httpx.post", side_effect=fake_post):
        bs = client.post("/api/v1/developer/billing/stock", headers=dev_headers, json={"tagno": "7231412"})
        assert bs.status_code == 200, bs.text
        assert bs.json()["count"] == 1
        assert bs.json()["items"][0]["TAGNO"] == "7231412"

        sal = client.post(
            "/api/v1/developer/billing/sales",
            headers=dev_headers,
            json={"fdate": "2026-04-01", "tdate": "2026-12-28"},
        )
        assert sal.status_code == 200, sal.text
        assert sal.json()["count"] == 1
        assert sal.json()["items"][0]["BILLNO"] == "INV-101"

        cmp_res = client.post(
            "/api/v1/developer/stock-compare",
            headers=dev_headers,
            json={"match_filter": "similar"},
        )
        assert cmp_res.status_code == 200, cmp_res.text
        assert cmp_res.json()["summary"]["similar_count"] == 1
        assert cmp_res.json()["items"][0]["tagno"] == "7231412"
