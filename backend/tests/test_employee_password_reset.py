def test_employee_password_reset_isolated_per_employee(client, employee_auth_headers, manager_auth_headers):
    """
    Each employee can reset only their own password; once reset, their new password works,
    their old default password is rejected, and other employees remain unaffected.
    """
    # 1. Unauthenticated request is rejected
    unauth = client.post(
        "/api/v1/employee/reset-password",
        json={"current_password": "Shylaja@siri1234", "new_password": "MyNewPass@999"},
    )
    assert unauth.status_code in (401, 403)

    # 2. Wrong current password is rejected
    bad_cur = client.post(
        "/api/v1/employee/reset-password",
        headers=employee_auth_headers,
        json={"current_password": "WrongPassword123", "new_password": "MyNewPass@999"},
    )
    assert bad_cur.status_code == 400

    # 3. Short new password is rejected
    short_new = client.post(
        "/api/v1/employee/reset-password",
        headers=employee_auth_headers,
        json={"current_password": "Shylaja@siri1234", "new_password": "123"},
    )
    assert short_new.status_code == 400

    # 4. Valid password reset for EMP-YEL-008
    ok = client.post(
        "/api/v1/employee/reset-password",
        headers=employee_auth_headers,
        json={"current_password": "Shylaja@siri1234", "new_password": "ShylajaCustom@2027"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["success"] is True

    # 5. Old default password no longer works for EMP-YEL-008
    old_login = client.post(
        "/api/v1/auth/employee/login",
        json={"username": "EMP-YEL-008", "password": "Shylaja@siri1234", "branch_code": "YELAHANKA"},
    )
    assert old_login.status_code == 401

    # 6. New custom password works for EMP-YEL-008
    new_login = client.post(
        "/api/v1/auth/employee/login",
        json={"username": "EMP-YEL-008", "password": "ShylajaCustom@2027", "branch_code": "YELAHANKA"},
    )
    assert new_login.status_code == 200, new_login.text
    new_headers = {"Authorization": f"Bearer {new_login.json()['access_token']}"}

    # 7. Restore EMP-YEL-008 password back to Shylaja@siri1234 so shared test fixtures stay valid
    restore = client.post(
        "/api/v1/employee/reset-password",
        headers=new_headers,
        json={"current_password": "ShylajaCustom@2027", "new_password": "Shylaja@siri1234"},
    )
    assert restore.status_code == 200, restore.text

    # 8. Another regular employee in the same branch is completely unaffected
    emps = client.get("/api/v1/employees", headers=manager_auth_headers).json()
    mgr_names = {"ADARSHA", "DILEEP H E", "BASAVARAJ BARADDI", "MANJUNATH P S", "VIJAY SARATHY", "GAGAN"}
    other_emp = next(
        e for e in emps
        if e["employee_code"] != "EMP-YEL-008" and e["full_name"].strip().upper() not in mgr_names
    )
    first_token = next((p for p in other_emp["full_name"].split() if len(p) >= 3), other_emp["full_name"])
    other_login = client.post(
        "/api/v1/auth/employee/login",
        json={
            "username": other_emp["employee_code"],
            "password": f"{first_token.capitalize()}@siri1234",
            "branch_code": "YELAHANKA",
        },
    )
    assert other_login.status_code == 200, other_login.text
