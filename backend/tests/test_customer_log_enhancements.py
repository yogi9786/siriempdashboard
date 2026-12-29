import json
from datetime import date

from backend.app.services.shared.aisensy_service import AiSensyService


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


def test_hr_reports_leave_approval_note_and_password_change(client, hr_auth_headers, employee_auth_headers):
    from backend.app.core.config import settings
    from backend.app.main import app
    from backend.app.core.database import get_db
    from backend.app.models.shared.activity import SchemeRecord
    from backend.app.models.shared.employee import Employee

    # 1. Employee submits a leave, HR approves with a note
    lv = client.post(
        "/api/v1/employee/leaves",
        json={
            "leave_type": "Casual Leave",
            "subject": "Family Function",
            "message": "Attending wedding",
            "from_date": str(date.today()),
            "to_date": str(date.today()),
        },
        headers=employee_auth_headers,
    )
    assert lv.status_code in (200, 201), lv.text
    leave_id = lv.json()["id"]

    rev = client.post(
        f"/api/v1/hr/leaves/{leave_id}/review",
        json={"status": "APPROVED", "notes": "Approved - enjoy your leave"},
        headers=hr_auth_headers,
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["status"] == "APPROVED"
    assert rev.json()["rejection_reason"] == "Approved - enjoy your leave"

    # 2. HR Sales Report & Schemes Report (including branch_id & employee_id filters)
    sales_rep = client.get("/api/v1/hr/sales-report", headers=hr_auth_headers)
    assert sales_rep.status_code == 200, sales_rep.text
    s_data = sales_rep.json()
    assert "summary" in s_data and "total_referred_to_other_sections" in s_data["summary"]
    assert isinstance(s_data["employees"], list)
    if s_data["employees"]:
        first_emp = s_data["employees"][0]
        emp_filtered = client.get(
            f"/api/v1/hr/sales-report?branch_id={first_emp['branch_id']}&employee_id={first_emp['employee_id']}",
            headers=hr_auth_headers,
        )
        assert emp_filtered.status_code == 200, emp_filtered.text
        ef_rows = emp_filtered.json()["employees"]
        assert len(ef_rows) == 1 and ef_rows[0]["employee_id"] == first_emp["employee_id"]

    # Create a SchemeRecord row directly so the schemes-report loop over SchemeRecord rows is exercised
    db = next(app.dependency_overrides[get_db]())
    try:
        emp = db.query(Employee).filter(Employee.employee_code == "EMP-YEL-008").first()
        assert emp is not None
        db.add(
            SchemeRecord(
                branch_id=emp.branch_id,
                employee_id=emp.id,
                customer_name="Scheme Test Customer",
                customers_count=1,
                scheme_name="SIRISAMRUDDHI GOLDEN DREAMS",
                amount=5000.0,
                notes="Test enrollment",
            )
        )
        db.commit()
    finally:
        db.close()

    sch_rep = client.get("/api/v1/hr/schemes-report", headers=hr_auth_headers)
    assert sch_rep.status_code == 200, sch_rep.text
    sc_data = sch_rep.json()
    assert "summary" in sc_data and sc_data["summary"]["total_schemes_closed"] >= 1
    assert isinstance(sc_data["employees"], list) and isinstance(sc_data["entries"], list)
    assert any(e["scheme_amount"] == 5000.0 for e in sc_data["entries"])
    if sc_data["employees"]:
        first_emp = sc_data["employees"][0]
        sch_filtered = client.get(
            f"/api/v1/hr/schemes-report?branch_id={first_emp['branch_id']}&employee_id={first_emp['employee_id']}",
            headers=hr_auth_headers,
        )
        assert sch_filtered.status_code == 200, sch_filtered.text
        assert len(sch_filtered.json()["employees"]) == 1

    # 3. HR Change Password
    old_pwd = settings.HR_PASSWORD
    new_pwd = "HrNewPass@2026"
    chg = client.post(
        "/api/v1/hr/change-password",
        json={"current_password": old_pwd, "new_password": new_pwd},
        headers=hr_auth_headers,
    )
    assert chg.status_code == 200, chg.text

    # Old password fails, new password succeeds
    bad_login = client.post("/api/v1/auth/login", json={"username": settings.HR_USERNAME, "password": old_pwd})
    assert bad_login.status_code == 401
    good_login = client.post("/api/v1/auth/login", json={"username": settings.HR_USERNAME, "password": new_pwd})
    assert good_login.status_code == 200, good_login.text

    # Restore original password so other tests using hr_token fixture continue working
    new_hdrs = {"Authorization": f"Bearer {good_login.json()['access_token']}"}
    restore = client.post(
        "/api/v1/hr/change-password",
        json={"current_password": new_pwd, "new_password": old_pwd},
        headers=new_hdrs,
    )
    assert restore.status_code == 200, restore.text


def test_today_production_endpoints(client, employee_auth_headers, manager_auth_headers):
    from backend.app.core.config import settings

    # 1. Employee self-service profile edit (PUT /api/v1/employee/profile)
    perf_before = client.get("/api/v1/employee/performance", headers=employee_auth_headers)
    assert perf_before.status_code == 200, perf_before.text
    orig_emp = perf_before.json()["employee"]

    upd = client.put(
        "/api/v1/employee/profile",
        json={"full_name": orig_emp["full_name"], "phone": "9998887776", "email": "emp.updated@example.com"},
        headers=employee_auth_headers,
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["phone"] == "9998887776"
    assert upd.json()["email"] == "emp.updated@example.com"

    # Restore original phone/email
    client.put(
        "/api/v1/employee/profile",
        json={"full_name": orig_emp["full_name"], "phone": orig_emp.get("phone") or "", "email": orig_emp.get("email") or ""},
        headers=employee_auth_headers,
    )

    # 2. Manager Outdoor Database & Leave Assignees (no Admin in Manager portal)
    odb = client.get("/api/v1/outdoor-marketing/database", headers=manager_auth_headers)
    assert odb.status_code == 200, odb.text
    assert "summary" in odb.json() and "duties" in odb.json() and "customers" in odb.json()

    assignees = client.get("/api/v1/customers/leaves/assignees", headers=manager_auth_headers)
    assert assignees.status_code == 200, assignees.text
    roles = {str(a.get("role") or "").upper() for a in assignees.json()}
    assert "ADMIN" not in roles and "SUPER_ADMIN" not in roles

    # 3. Developer Portal Customer List & WhatsApp Templates
    dev_login = client.post(
        "/api/v1/developer/auth/login",
        json={"username": settings.DEVELOPER_USERNAME, "password": settings.DEVELOPER_PASSWORD},
    )
    assert dev_login.status_code == 200, dev_login.text
    dev_hdrs = {"Authorization": f"Bearer {dev_login.json()['access_token']}"}

    dev_cust = client.get("/api/v1/developer/customers", headers=dev_hdrs)
    assert dev_cust.status_code == 200, dev_cust.text
    assert "items" in dev_cust.json() and "branches" in dev_cust.json()

    dev_wa = client.get("/api/v1/whatsapp/templates", headers=dev_hdrs)
    assert dev_wa.status_code == 200, dev_wa.text
    assert isinstance(dev_wa.json(), list)

    # 4. Employee Half Day / Hourly Leave with IST timings + monthly leave quota in performance
    half_lv = client.post(
        "/api/v1/employee/leaves",
        json={
            "leave_duration_type": "Half Day",
            "subject": "Doctor Visit",
            "message": "Morning clinic appointment",
            "from_date": str(date.today()),
            "to_date": str(date.today()),
            "from_time": "10:00",
            "to_time": "14:00",
        },
        headers=employee_auth_headers,
    )
    assert half_lv.status_code in (200, 201), half_lv.text
    assert half_lv.json()["leave_type"] == "Half Day"
    assert "IST" in (half_lv.json().get("created_at_ist") or "")

    # Missing timings for Hourly Leave should return 400
    bad_hourly = client.post(
        "/api/v1/employee/leaves",
        json={
            "leave_duration_type": "Hourly Leave",
            "subject": "Errand",
            "message": "Bank work",
            "from_date": str(date.today()),
        },
        headers=employee_auth_headers,
    )
    assert bad_hourly.status_code == 400

    perf_after = client.get("/api/v1/employee/performance", headers=employee_auth_headers)
    assert perf_after.status_code == 200, perf_after.text
    lv_stats = perf_after.json()["leaves"]
    assert lv_stats["monthly_quota"] == 1.0
    assert "month_remaining_leaves" in lv_stats and "month_pending_leaves" in lv_stats
