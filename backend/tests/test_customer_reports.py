from datetime import date, timedelta


def test_employee_customer_log_without_report(client, employee_auth_headers):
    res = client.post(
        "/api/v1/employee/customers",
        headers=employee_auth_headers,
        json={
            "employee_id": 1,
            "customers_count": 1,
            "customer_name": "Walkin No Report",
            "phone_number": "9876543210",
            "status": "Window Shopping",
            "has_report": False,
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["has_report"] is False
    assert data["report_description"] is None
    assert data["report_images"] == []


def test_report_image_upload_requires_auth_and_validates_type(client, employee_auth_headers, manager_auth_headers):
    # Unauthenticated should fail
    unauth = client.post(
        "/api/v1/employee/customers/upload-report-image",
        files={"file": ("test.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
    )
    assert unauth.status_code in (401, 403)

    # Invalid file type should fail
    bad_type = client.post(
        "/api/v1/employee/customers/upload-report-image",
        headers=employee_auth_headers,
        files={"file": ("test.txt", b"hello", "text/plain")},
    )
    assert bad_type.status_code == 400

    # Valid employee upload
    emp_up = client.post(
        "/api/v1/employee/customers/upload-report-image",
        headers=employee_auth_headers,
        files={"file": ("design.png", b"\x89PNG\r\n\x1a\nfakepng", "image/png")},
    )
    assert emp_up.status_code == 201, emp_up.text
    assert emp_up.json()["url"].startswith("/uploads/report_img_")

    # Valid manager upload
    mgr_up = client.post(
        "/api/v1/customers/upload-report-image",
        headers=manager_auth_headers,
        files={"file": ("design.jpg", b"\xff\xd8\xff\xe0fakejpg", "image/jpeg")},
    )
    assert mgr_up.status_code == 201, mgr_up.text
    assert mgr_up.json()["url"].startswith("/uploads/report_img_")


def test_report_lifecycle_and_notifications(
    client,
    employee_auth_headers,
    manager_auth_headers,
    admin_auth_headers,
):
    today_iso = date.today().isoformat()

    # 1. Employee submits customer log with report + image + follow-up reminder today
    create_res = client.post(
        "/api/v1/employee/customers",
        headers=employee_auth_headers,
        json={
            "employee_id": 1,
            "customers_count": 1,
            "customer_name": "Custom Bridal Customer",
            "phone_number": "9988776655",
            "status": "In Hold / Follow Up",
            "has_report": True,
            "report_description": "Looking for antique temple necklace with 22k customisation.",
            "report_images": ["/uploads/report_img_sample1.png"],
            "report_followup_date": today_iso,
        },
    )
    assert create_res.status_code == 201, create_res.text
    created = create_res.json()
    act_id = created["id"]
    assert created["has_report"] is True
    assert "antique temple necklace" in created["report_description"]
    assert created["report_images"] == ["/uploads/report_img_sample1.png"]
    assert created["report_followup_date"] == today_iso
    assert created["report_followup_status"] == "Pending"

    # 2. Report appears in Customer Log GET endpoints (employee, manager, admin)
    emp_list = client.get("/api/v1/employee/customers", headers=employee_auth_headers)
    assert emp_list.status_code == 200
    assert any(r["id"] == act_id and r["has_report"] is True for r in emp_list.json())

    mgr_list = client.get("/api/v1/customers", headers=manager_auth_headers)
    assert mgr_list.status_code == 200
    assert any(r["id"] == act_id and r["has_report"] is True for r in mgr_list.json())

    adm_list = client.get("/api/v1/admin/customer-activities", headers=admin_auth_headers)
    assert adm_list.status_code == 200
    assert any(r["id"] == act_id and r["has_report"] is True for r in adm_list.json())

    # 3. Report appears in dedicated Manager & Admin Reports endpoints
    mgr_reports = client.get("/api/v1/customers/reports", headers=manager_auth_headers)
    assert mgr_reports.status_code == 200
    assert any(r["id"] == act_id for r in mgr_reports.json())

    adm_reports = client.get("/api/v1/admin/reports", headers=admin_auth_headers)
    assert adm_reports.status_code == 200
    assert any(r["id"] == act_id for r in adm_reports.json())

    # 4. Both Manager and Admin notifications include the follow-up reminder
    mgr_notif = client.get("/api/v1/dashboard/notifications", headers=manager_auth_headers)
    assert mgr_notif.status_code == 200, mgr_notif.text
    mgr_notif_data = mgr_notif.json()
    assert mgr_notif_data["report_followup_reminders_count"] >= 1
    assert any(item["id"] == act_id for item in mgr_notif_data["report_followup_reminders"])

    adm_notif = client.get("/api/v1/admin/notifications", headers=admin_auth_headers)
    assert adm_notif.status_code == 200, adm_notif.text
    adm_notif_data = adm_notif.json()
    assert adm_notif_data["report_followup_reminders_count"] >= 1
    assert any(item["id"] == f"report_followup_{act_id}" for item in adm_notif_data["items"])

    # 5. Manager marks follow-up as Completed
    followup_res = client.post(
        f"/api/v1/customers/{act_id}/report-followup",
        headers=manager_auth_headers,
        json={
            "status": "Completed",
            "note": "Called customer and confirmed design order.",
            "next_followup_date": (date.today() + timedelta(days=2)).isoformat(),
        },
    )
    assert followup_res.status_code == 200, followup_res.text
    updated = followup_res.json()
    assert updated["report_followup_status"] == "Completed"
    assert updated["report_followup_note"] == "Called customer and confirmed design order."

    # 6. Completed follow-up is removed from due notifications, but manager update appears in Admin notifications & reports
    mgr_notif_after = client.get("/api/v1/dashboard/notifications", headers=manager_auth_headers).json()
    assert not any(item["id"] == act_id for item in mgr_notif_after["report_followup_reminders"])

    adm_notif_after = client.get("/api/v1/admin/notifications", headers=admin_auth_headers).json()
    assert not any(item["id"] == f"report_followup_{act_id}" for item in adm_notif_after["items"])
    assert any(
        item["id"] == f"report_followup_update_{act_id}" and item["status"] == "COMPLETED"
        for item in adm_notif_after["items"]
    )

    adm_reports_after = client.get("/api/v1/admin/reports", headers=admin_auth_headers).json()
    matched = next(r for r in adm_reports_after if r["id"] == act_id)
    assert matched["report_followup_status"] == "Completed"
    assert matched["report_followup_by"] is not None
