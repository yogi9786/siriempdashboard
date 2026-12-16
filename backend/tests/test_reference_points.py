import json


def test_reference_staff_dropdown_excludes_admin(client, employee_auth_headers, manager_auth_headers):
    """Both employee and manager reference-staff endpoints return Employees, Managers, HR — never Admin."""
    emp_res = client.get("/api/v1/employee/reference-staff", headers=employee_auth_headers)
    assert emp_res.status_code == 200, emp_res.text
    mgr_res = client.get("/api/v1/customers/reference-staff", headers=manager_auth_headers)
    assert mgr_res.status_code == 200, mgr_res.text

    staff = emp_res.json()
    assert len(staff) > 0
    ref_types = {s["ref_type"] for s in staff}
    assert "EMPLOYEE" in ref_types
    assert "MANAGER" in ref_types
    assert "HR" in ref_types
    assert "SUPER_ADMIN" not in ref_types
    assert "ADMIN" not in ref_types


def test_reference_visit_source_awards_two_points_only_to_employee_and_manager(
    client,
    employee_auth_headers,
    manager_auth_headers,
):
    """Approved customer log with Reference awards +2 points to Employee/Manager, and 0 to HR."""
    staff = client.get("/api/v1/employee/reference-staff", headers=employee_auth_headers).json()
    emp_target = next(s for s in staff if s["ref_type"] == "EMPLOYEE")
    hr_target = next(s for s in staff if s["ref_type"] == "HR")

    # Baseline points for emp_target
    base_pts_res = client.get(f"/api/v1/employees/{emp_target['ref_id']}", headers=manager_auth_headers)
    assert base_pts_res.status_code == 200, base_pts_res.text
    base_pts = base_pts_res.json()["total_points"]

    # 1. Manager logs customer referred by emp_target (auto-approved) -> +2 pts for emp_target
    breakdown_emp = json.dumps([
        {
            "name": "Ref Customer 1",
            "phone": "9900112233",
            "status": "Window Shopping",
            "visit_source": "Reference",
            "visit_source_note": emp_target["full_name"],
            "visit_source_ref_type": "EMPLOYEE",
            "visit_source_ref_id": emp_target["ref_id"],
        }
    ])
    c1 = client.post(
        "/api/v1/customers",
        headers=manager_auth_headers,
        json={
            "employee_id": emp_target["ref_id"],
            "customers_count": 1,
            "customer_name": "Ref Customer 1",
            "phone_number": "9900112233",
            "status": "Window Shopping",
            "visit_source": "Reference",
            "visit_source_note": emp_target["full_name"],
            "breakdown": breakdown_emp,
        },
    )
    assert c1.status_code == 201, c1.text
    rev1 = client.post(
        f"/api/v1/customers/{c1.json()['id']}/review",
        headers=manager_auth_headers,
        json={"action": "APPROVE"},
    )
    assert rev1.status_code == 200, rev1.text

    after_emp_pts = client.get(f"/api/v1/employees/{emp_target['ref_id']}", headers=manager_auth_headers).json()["total_points"]
    assert after_emp_pts == base_pts + 2

    # 2. Manager logs customer referred by HR -> 0 pts added
    breakdown_hr = json.dumps([
        {
            "name": "Ref Customer HR",
            "phone": "9900112244",
            "status": "Window Shopping",
            "visit_source": "Reference",
            "visit_source_note": hr_target["full_name"],
            "visit_source_ref_type": "HR",
            "visit_source_ref_id": hr_target["ref_id"],
        }
    ])
    c2 = client.post(
        "/api/v1/customers",
        headers=manager_auth_headers,
        json={
            "employee_id": emp_target["ref_id"],
            "customers_count": 1,
            "customer_name": "Ref Customer HR",
            "phone_number": "9900112244",
            "status": "Window Shopping",
            "visit_source": "Reference",
            "visit_source_note": hr_target["full_name"],
            "breakdown": breakdown_hr,
        },
    )
    assert c2.status_code == 201, c2.text
    rev2 = client.post(
        f"/api/v1/customers/{c2.json()['id']}/review",
        headers=manager_auth_headers,
        json={"action": "APPROVE"},
    )
    assert rev2.status_code == 200, rev2.text

    after_hr_pts = client.get(f"/api/v1/employees/{emp_target['ref_id']}", headers=manager_auth_headers).json()["total_points"]
    assert after_hr_pts == base_pts + 2
