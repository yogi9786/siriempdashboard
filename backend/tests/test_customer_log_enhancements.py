import json
from datetime import date

from backend.app.services.aisensy_service import AiSensyService


def test_aisensy_advance_paid_config():
    campaign, api_key, title = AiSensyService.get_campaign_config_for_status("Advance Paid")
    assert campaign is not None
    assert "advance" in campaign.lower()
    assert "advance" in title.lower()
    media_url = AiSensyService.get_media_url_for_status("Advance Paid")
    assert media_url is None or isinstance(media_url, str)


def test_employee_customer_lookup_and_mark_sold(client, employee_auth_headers, manager_auth_headers):
    # 1. Create an Advance Paid customer log with multiple products
    payload = {
        "customers_count": 1,
        "activity_date": str(date.today()),
        "status": "Advance Paid",
        "customer_name": "Meenakshi Rao",
        "phone_number": "9876501234",
        "whatsapp_number": "9876501234",
        "product_id": "TAG-101, TAG-102",
        "product_value": 150000,
        "breakdown": json.dumps(
            [
                {
                    "id": 1,
                    "name": "Meenakshi Rao",
                    "phone": "9876501234",
                    "whatsapp_number": "9876501234",
                    "status": "Advance Paid",
                    "product_id": "TAG-101, TAG-102",
                    "product_value": 150000,
                    "products": [
                        {"product_id": "TAG-101", "product_value": 100000},
                        {"product_id": "TAG-102", "product_value": 50000},
                    ],
                }
            ]
        ),
    }

    res = client.post("/api/v1/employee/customers", json=payload, headers=employee_auth_headers)
    assert res.status_code in (200, 201), res.text
    created = res.json()
    act_id = created["id"]

    # 2. Existing customer lookup (employee + manager)
    emp_lookup = client.get(
        "/api/v1/employee/customers/lookup",
        params={"q": "Meenakshi"},
        headers=employee_auth_headers,
    )
    assert emp_lookup.status_code == 200, emp_lookup.text
    matches = emp_lookup.json()
    assert any(m["customer_name"] == "Meenakshi Rao" and m["phone_number"] == "9876501234" for m in matches)

    mgr_lookup = client.get(
        "/api/v1/customers/lookup",
        params={"q": "9876501234"},
        headers=manager_auth_headers,
    )
    assert mgr_lookup.status_code == 200, mgr_lookup.text
    assert any(m["customer_name"] == "Meenakshi Rao" for m in mgr_lookup.json())

    # 3. Employee marks Advance Paid -> Sold
    mark_emp = client.post(
        f"/api/v1/employee/customers/{act_id}/mark-sold",
        json={"product_id": "TAG-101, TAG-102", "product_value": 150000},
        headers=employee_auth_headers,
    )
    assert mark_emp.status_code == 200, mark_emp.text
    assert mark_emp.json()["status"] == "Sold"

    # 4. Manager mark-sold endpoint also works cleanly
    mark_mgr = client.post(
        f"/api/v1/customers/{act_id}/mark-sold",
        json={},
        headers=manager_auth_headers,
    )
    assert mark_mgr.status_code == 200, mark_mgr.text
    assert mark_mgr.json()["status"] == "Sold"
    assert mark_mgr.json()["approval_status"] == "APPROVED"


def test_employee_schemes_section_endpoints(client, employee_auth_headers):
    scheme_payload = {
        "customer_name": "Lakshmi Devi",
        "phone_number": "9988776655",
        "whatsapp_number": "9988776655",
        "scheme_name": "SIRISAMRUDDHI GOLDEN DREAMS",
        "scheme_amount": 5000,
        "scheme_reminder_date": "2027-01-15",
        "notes": "Monthly gold scheme",
    }
    res = client.post("/api/v1/employee/schemes", json=scheme_payload, headers=employee_auth_headers)
    assert res.status_code in (200, 201), res.text
    created = res.json()
    assert created["status"] == "Sold"
    assert "SIRISAMRUDDHI GOLDEN DREAMS" in (created.get("breakdown") or "")

    list_res = client.get("/api/v1/employee/schemes", headers=employee_auth_headers)
    assert list_res.status_code == 200, list_res.text
    rows = list_res.json()
    assert any(
        r["customer_name"] == "Lakshmi Devi"
        and r["status"] == "Sold"
        and r["scheme_name"] == "SIRISAMRUDDHI GOLDEN DREAMS"
        for r in rows
    )


def test_telecaller_feedback_form_responses_access(client, manager_auth_headers):
    from backend.app.core.config import settings

    tc_login = client.post(
        "/api/v1/telecaller/auth/login",
        json={
            "username": settings.TELECALLER_USERNAME,
            "password": settings.TELECALLER_PASSWORD,
        },
    )
    assert tc_login.status_code == 200, tc_login.text
    tc_headers = {"Authorization": f"Bearer {tc_login.json()['access_token']}"}

    stats_res = client.get("/api/v1/feedback-forms/stats", headers=tc_headers)
    assert stats_res.status_code == 200, stats_res.text

    resp_res = client.get("/api/v1/feedback-forms/responses", headers=tc_headers)
    assert resp_res.status_code == 200, resp_res.text
    assert isinstance(resp_res.json(), list)

    links_res = client.get("/api/v1/feedback-forms/links", headers=tc_headers)
    assert links_res.status_code == 200, links_res.text

    mgr_resp = client.get("/api/v1/feedback-forms/responses", headers=manager_auth_headers)
    assert mgr_resp.status_code == 403
