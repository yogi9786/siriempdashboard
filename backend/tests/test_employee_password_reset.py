def test_employee_password_reset_isolated_per_employee(client, employee_auth_headers, manager_auth_headers):
    """
    Each employee can reset only their own password; once reset, their new password works,
    their old default password is rejected, and other employees remain unaffected.
    """
    # 1. Unauthenticated request is rejected
    unauth = client.post(
        "/api/v1/employee/reset-password",
        json={"current_password": "Suchithra@siri1234", "new_password": "MyNewPass@999"},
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
        json={"current_password": "Suchithra@siri1234", "new_password": "123"},
    )
    assert short_new.status_code == 400

    # 4. Valid password reset for SIRI-021
    ok = client.post(
        "/api/v1/employee/reset-password",
        headers=employee_auth_headers,
        json={"current_password": "Suchithra@siri1234", "new_password": "SuchithraCustom@2027"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["success"] is True

    # 5. Old default password no longer works for SIRI-021
    old_login = client.post(
        "/api/v1/auth/employee/login",
        json={"username": "SIRI-021", "password": "Suchithra@siri1234", "branch_code": "YELAHANKA"},
    )
    assert old_login.status_code == 401

    # 6. New custom password works for SIRI-021
    new_login = client.post(
        "/api/v1/auth/employee/login",
        json={"username": "SIRI-021", "password": "SuchithraCustom@2027", "branch_code": "YELAHANKA"},
    )
    assert new_login.status_code == 200, new_login.text
    new_headers = {"Authorization": f"Bearer {new_login.json()['access_token']}"}

    # 7. Restore SIRI-021 password back to Suchithra@siri1234 so shared test fixtures stay valid
    restore = client.post(
        "/api/v1/employee/reset-password",
        headers=new_headers,
        json={"current_password": "SuchithraCustom@2027", "new_password": "Suchithra@siri1234"},
    )
    assert restore.status_code == 200, restore.text

    # 8. Another regular employee in the same branch is completely unaffected
    emps = client.get("/api/v1/employees", headers=manager_auth_headers).json()
    other_emp = next(
        e for e in emps
        if e["employee_code"] != "SIRI-021"
        and e["employee_code"] == "SIRI-094"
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
