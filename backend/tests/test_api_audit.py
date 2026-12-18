"""Comprehensive API health, security, and GET-endpoint audit across all roles."""


def test_api_security_requires_auth_and_enforces_role_isolation(client, employee_auth_headers, manager_auth_headers):
    """Protected endpoints must reject unauthenticated callers and enforce role boundaries."""
    protected_gets = [
        "/api/v1/admin/dashboard/overview",
        "/api/v1/admin/employees",
        "/api/v1/hr/stats",
        "/api/v1/hr/employees",
        "/api/v1/employees",
        "/api/v1/customers",
        "/api/v1/employee/dashboard",
    ]
    for path in protected_gets:
        res = client.get(path)
        assert res.status_code in (401, 403), f"{path} should require auth, got {res.status_code}"

    # Employee token must NOT access Manager, HR, or Admin routes
    for path in ["/api/v1/admin/dashboard/overview", "/api/v1/hr/stats", "/api/v1/employees"]:
        res = client.get(path, headers=employee_auth_headers)
        assert res.status_code in (401, 403), f"{path} allowed employee token: {res.status_code}"

    # Manager token must NOT access Admin or HR routes
    for path in ["/api/v1/admin/dashboard/overview", "/api/v1/hr/stats"]:
        res = client.get(path, headers=manager_auth_headers)
        assert res.status_code in (401, 403), f"{path} allowed manager token: {res.status_code}"


def test_all_role_get_endpoints_return_200(
    client, employee_auth_headers, manager_auth_headers, hr_auth_headers, admin_auth_headers
):
    """Verify all primary GET APIs across Public, Employee, Manager, HR, and Admin return 200 OK."""
    emps_res = client.get("/api/v1/admin/employees", headers=admin_auth_headers)
    assert emps_res.status_code == 200
    emp_id = emps_res.json()[0]["id"] if emps_res.json() else 1

    public_endpoints = [
        "/api/health",
        "/api/v1/health",
        "/api/v1/auth/branches",
        "/api/v1/auth/branches/YELAHANKA/employees",
        "/api/v1/products/sold/catalog",
        "/api/v1/products/lookup?q=723",
    ]
    for path in public_endpoints:
        r = client.get(path)
        assert r.status_code == 200, f"GET {path} failed: {r.status_code} {r.text}"

    employee_endpoints = [
        "/api/v1/employee/dashboard",
        "/api/v1/employee/customers",
        "/api/v1/employee/calls",
        "/api/v1/employee/reviews/points",
        "/api/v1/employee/reviews/google",
        "/api/v1/employee/reviews/video",
        "/api/v1/employee/payslips",
        "/api/v1/employee/leaves",
        "/api/v1/employee/outdoor/duty",
        "/api/v1/employee/outdoor/history",
        "/api/v1/employee/outdoor/customers",
        "/api/v1/employee/reference-staff",
        "/api/v1/employee/performance",
        "/api/v1/employee/attire",
        "/api/v1/employee/forms",
    ]
    for path in employee_endpoints:
        r = client.get(path, headers=employee_auth_headers)
        assert r.status_code == 200, f"GET {path} failed: {r.status_code} {r.text}"

    manager_endpoints = [
        "/api/v1/dashboard/overview",
        "/api/v1/dashboard/notifications",
        "/api/v1/employees",
        "/api/v1/employees/points-ranking",
        "/api/v1/customers",
        "/api/v1/customers/pending",
        "/api/v1/customers/reference-staff",
        "/api/v1/customers/reports",
        "/api/v1/google-reviews",
        "/api/v1/video-reviews",
        "/api/v1/outdoor-marketing/customers",
        "/api/v1/outdoor-marketing/employees",
    ]
    for path in manager_endpoints:
        r = client.get(path, headers=manager_auth_headers)
        assert r.status_code == 200, f"GET {path} failed: {r.status_code} {r.text}"

    hr_endpoints = [
        "/api/v1/hr/stats",
        "/api/v1/hr/employees",
        "/api/v1/hr/payslips",
        "/api/v1/hr/leaves",
        "/api/v1/hr/customers",
        "/api/v1/hr/revenue",
        "/api/v1/hr/review-points",
    ]
    for path in hr_endpoints:
        r = client.get(path, headers=hr_auth_headers)
        assert r.status_code == 200, f"GET {path} failed: {r.status_code} {r.text}"

    admin_endpoints = [
        "/api/v1/admin/dashboard/overview",
        "/api/v1/admin/notifications",
        "/api/v1/admin/branches",
        "/api/v1/admin/managers",
        "/api/v1/admin/employees",
        f"/api/v1/admin/employees/{emp_id}",
        "/api/v1/admin/points-leaderboard",
        "/api/v1/admin/performance/leaderboard",
        "/api/v1/admin/customers",
        "/api/v1/admin/customer-activities",
        "/api/v1/admin/reports",
        "/api/v1/admin/gold-schemes",
        "/api/v1/admin/outdoor-marketing/customers",
        "/api/v1/admin/google-reviews",
        "/api/v1/admin/video-reviews",
        "/api/v1/admin/cache/status",
    ]
    for path in admin_endpoints:
        r = client.get(path, headers=admin_auth_headers)
        assert r.status_code == 200, f"GET {path} failed: {r.status_code} {r.text}"

    # Verify sensitive password hashes never leak in employee/manager API payloads
    for path, hdrs in [
        ("/api/v1/employees", manager_auth_headers),
        ("/api/v1/admin/employees", admin_auth_headers),
        ("/api/v1/admin/managers", admin_auth_headers),
    ]:
        body_text = client.get(path, headers=hdrs).text
        assert "hashed_password" not in body_text, f"{path} leaked hashed_password!"
