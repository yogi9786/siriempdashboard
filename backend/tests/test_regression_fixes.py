import json
import os
from contextlib import contextmanager
from datetime import date
from backend.app.main import app
from backend.app.core.database import get_db
from backend.app.core.config import settings
from backend.app.core.security import get_password_hash
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.product import StockProduct
from backend.app.models.manager_dashboard.attendance import EmployeeAttendance
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.hr_dashboard.hr import EmployeePaySlip, EmployeeLeaveRequest
from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingArea, OutdoorMarketingDuty, OutdoorMarketingCustomer
from backend.app.models.shared.activity import (
    CustomerActivity,
    SchemeRecord,
    EmployeeFormMedia,
    GoogleReview,
    VideoReview,
    AttireRecord,
    EmployeeCallLog,
    SchemePaymentReminder,
)


def test_media_endpoints_headers_and_payslip_file(client, hr_auth_headers, tmp_path):
    """Verify /api/v1/uploads, /uploads, /api/v1/media, X-Frame-Options: SAMEORIGIN, and payslip file endpoint."""
    original_media_dir = settings.MEDIA_DIR
    settings.MEDIA_DIR = str(tmp_path)
    try:
        pdf_path = tmp_path / "payslip_sample.pdf"
        pdf_path.write_bytes(b"%PDF-1.4\n%test\n%%EOF\n")

        outdoor_dir = tmp_path / "outdoor" / "photos"
        outdoor_dir.mkdir(parents=True, exist_ok=True)
        img_path = outdoor_dir / "field_proof.png"
        img_path.write_bytes(b"\x89PNG\r\n\x1a\n")

        for url_path, expected_ctype in (
            ("/uploads/payslip_sample.pdf", "application/pdf"),
            ("/api/v1/uploads/payslip_sample.pdf", "application/pdf"),
            ("/api/v1/media/payslip_sample.pdf", "application/pdf"),
            ("/api/v1/uploads/outdoor/photos/field_proof.png", "image/png"),
        ):
            res = client.get(url_path)
            assert res.status_code == 200, f"Failed for {url_path}: {res.text}"
            assert res.headers.get("x-frame-options") == "SAMEORIGIN"
            assert expected_ctype in (res.headers.get("content-type") or "").lower()

        # Verify path traversal protection
        trav = client.get("/api/v1/uploads/../../backend/app/main.py")
        assert trav.status_code == 404

        # Verify HR payslip download/file endpoint
        emp_res = client.get("/api/v1/hr/employees", headers=hr_auth_headers)
        emp_id = emp_res.json()[0]["id"]
        slip_res = client.post(
            "/api/v1/hr/payslips",
            json={
                "employee_id": emp_id,
                "month": "December",
                "year": 2026,
                "amount": 25000,
                "file_url": "/uploads/payslip_sample.pdf",
                "issued_date": str(date.today()),
            },
            headers=hr_auth_headers,
        )
        assert slip_res.status_code in (200, 201), slip_res.text
        slip_id = slip_res.json()["id"]

        file_res = client.get(f"/api/v1/hr/payslips/{slip_id}/file", headers=hr_auth_headers)
        assert file_res.status_code == 200
        assert file_res.headers.get("x-frame-options") == "SAMEORIGIN"
        assert "application/pdf" in (file_res.headers.get("content-type") or "").lower()

        client.delete(f"/api/v1/hr/payslips/{slip_id}", headers=hr_auth_headers)
    finally:
        settings.MEDIA_DIR = original_media_dir


@contextmanager
def _test_db_session():
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        yield db
    finally:
        try:
            next(db_gen)
        except StopIteration:
            pass


def test_gagan_employee_visible_even_with_manager_account(client, manager_auth_headers):
    """Ensure active showroom employee GAGAN appears alongside manager GAGAN1234."""
    with _test_db_session() as db:
        emp_gagan = db.query(Employee).filter(Employee.employee_code == "SIRI-214").first()
        if not emp_gagan:
            from backend.app.models.shared.branch import Branch
            yel = db.query(Branch).filter(Branch.code == "YELAHANKA").first()
            emp_gagan = Employee(
                branch_id=yel.id,
                employee_code="SIRI-214",
                full_name="GAGAN",
                designation="Sales Executive",
                department="Sales & Showroom Operations",
                status="active",
            )
            db.add(emp_gagan)
            db.commit()
            db.refresh(emp_gagan)

        existing_mgr = db.query(User).filter(User.username == settings.MANAGER_6_USERNAME).first()
        if not existing_mgr:
            created_mgr = User(
                branch_id=emp_gagan.branch_id,
                email="gagan1234@sirisamruddhigold.com",
                username=settings.MANAGER_6_USERNAME,
                full_name=settings.MANAGER_6_NAME,
                hashed_password=get_password_hash(settings.MANAGER_6_PASSWORD),
                role="MANAGER",
                is_active=True,
            )
            db.add(created_mgr)
            db.commit()

    # Check public login branch list
    r_branch = client.get("/api/v1/auth/branches/YELAHANKA/employees")
    assert r_branch.status_code == 200
    assert any(e["employee_code"] == "SIRI-214" and e["full_name"] == "GAGAN" for e in r_branch.json())

    # Check manager roster and points-ranking
    r_list = client.get("/api/v1/employees", headers=manager_auth_headers)
    assert r_list.status_code == 200
    assert any(e["employee_code"] == "SIRI-214" for e in r_list.json())

    r_rank = client.get("/api/v1/employees/points-ranking", headers=manager_auth_headers)
    assert r_rank.status_code == 200
    assert not any((e.get("designation") or "").lower().find("manager") >= 0 for e in r_rank.json())


def _seed_full_employee_dependencies(db, branch_id: int, code: str) -> tuple[int, int, int]:
    """Create an employee and attach every foreign-key dependent table row."""
    emp = Employee(
        branch_id=branch_id,
        employee_code=code,
        full_name=f"Dep Test {code}",
        designation="Sales Executive",
        department="Sales",
        date_of_joining=date.today(),
        status="active",
    )
    db.add(emp)
    db.commit()
    db.refresh(emp)

    area = OutdoorMarketingArea(
        branch_id=branch_id,
        area_name=f"Area {code}",
        location="Yelahanka, Bangalore",
        assigned_employee_id=emp.id,
    )
    act = CustomerActivity(
        branch_id=branch_id,
        employee_id=emp.id,
        customer_name="Activity Cust",
        phone_number="9876543210",
        activity_date=date.today(),
        status="Sold",
        product_value=50000,
    )
    duty = OutdoorMarketingDuty(
        branch_id=branch_id,
        employee_id=emp.id,
        date=date.today(),
        area="Test Area",
    )
    db.add_all([area, act, duty])
    db.flush()

    reminder = SchemePaymentReminder(
        branch_id=branch_id,
        employee_id=emp.id,
        customer_activity_id=act.id,
        customer_name="Activity Cust",
        scheme_name="Gold Scheme",
        due_date=date.today(),
    )
    db.add_all([
        reminder,
        EmployeeAttendance(branch_id=branch_id, employee_id=emp.id, date=date.today(), status="Present"),
        CustomerFeedback(branch_id=branch_id, employee_id=emp.id, customer_name="FB Cust", feedback_text="Great"),
        EmployeePaySlip(branch_id=branch_id, employee_id=emp.id, month="Nov", year=2026, file_url="/uploads/x.pdf"),
        EmployeeLeaveRequest(branch_id=branch_id, employee_id=emp.id, subject="Leave", message="Msg", from_date=date.today(), to_date=date.today(), days_count=1),
        OutdoorMarketingCustomer(branch_id=branch_id, marketing_employee_id=emp.id, duty_id=duty.id, customer_name="Out Cust", date=date.today()),
        SchemeRecord(branch_id=branch_id, employee_id=emp.id, scheme_name="Gold", record_date=date.today()),
        EmployeeFormMedia(branch_id=branch_id, employee_id=emp.id, form_type="Closing", file_path="uploads/f.jpg", file_url="/uploads/f.jpg", mime_type="image/jpeg", file_size=1024),
        GoogleReview(branch_id=branch_id, employee_id=emp.id, customer_name="GR Cust", review_text="Nice", review_date=date.today()),
        VideoReview(branch_id=branch_id, employee_id=emp.id, customer_name="VR Cust", review_date=date.today()),
        AttireRecord(branch_id=branch_id, employee_id=emp.id, check_date=date.today(), status="Proper"),
        EmployeeCallLog(branch_id=branch_id, employee_id=emp.id, customer_name="Call Cust", call_date=date.today()),
    ])
    db.commit()
    return emp.id, area.id, reminder.id


def test_hr_and_manager_delete_employee_with_dependencies(client, hr_auth_headers, manager_auth_headers):
    """Both HR and Manager delete endpoints must cleanly delete employees with child records and detach nullable refs."""
    with _test_db_session() as db:
        emp_hr_id, area_id, rem_id = _seed_full_employee_dependencies(db, 1, "EMP-DEL-HR1")
        emp_mgr_id, area2_id, rem2_id = _seed_full_employee_dependencies(db, 1, "EMP-DEL-MGR1")

    res_hr = client.delete(f"/api/v1/hr/employees/{emp_hr_id}", headers=hr_auth_headers)
    assert res_hr.status_code == 200, res_hr.text

    res_mgr = client.delete(f"/api/v1/employees/{emp_mgr_id}", headers=manager_auth_headers)
    assert res_mgr.status_code == 200, res_mgr.text

    with _test_db_session() as db:
        assert db.query(Employee).filter(Employee.id.in_([emp_hr_id, emp_mgr_id])).count() == 0
        # Nullable refs should remain intact with FK set to None
        assert db.query(OutdoorMarketingArea).filter(OutdoorMarketingArea.id == area_id).first().assigned_employee_id is None
        assert db.query(OutdoorMarketingArea).filter(OutdoorMarketingArea.id == area2_id).first().assigned_employee_id is None
        assert db.query(SchemePaymentReminder).filter(SchemePaymentReminder.id == rem_id).first().employee_id is None
        assert db.query(SchemePaymentReminder).filter(SchemePaymentReminder.id == rem2_id).first().employee_id is None


def test_stock_product_lookup_slash_tags_and_auto_enrichment(client, manager_auth_headers, employee_auth_headers):
    """Verify product lookup by tag/name, route order with /products/sold/catalog, and auto-enrichment on save."""
    with _test_db_session() as db:
        for tag, name, itype, counter in (
            ("7231412", "STUDS", "916", "STUDS"),
            ("TAG/99/1", "ANTIQUE HARAM", "916", "HARA AND BANGLES"),
        ):
            if not db.query(StockProduct).filter(StockProduct.tag_no == tag).first():
                db.add(StockProduct(
                    tag_no=tag,
                    item_id="9",
                    item_name=name,
                    sub_item="GOLD",
                    item_type=itype,
                    counter=counter,
                    gross_weight=12.5,
                    net_weight=12.0,
                    pcs=1,
                    is_sold=False,
                ))
        db.commit()

    # Lookup autocomplete
    r_lookup = client.get("/api/v1/products/lookup", params={"q": "7231"})
    assert r_lookup.status_code == 200
    assert any(p["tag_no"] == "7231412" and p["counter"] == "STUDS" and p["item_type"] == "916" for p in r_lookup.json())

    # Literal route /products/sold/catalog must NOT be shadowed by /{tag_no:path}
    r_catalog = client.get("/api/v1/products/sold/catalog")
    assert r_catalog.status_code == 200, r_catalog.text
    assert "items" in r_catalog.json()

    # Special character tag via both query param and path param
    r_slash_q = client.get("/api/v1/products/by-tag", params={"tag_no": "TAG/99/1"})
    assert r_slash_q.status_code == 200
    assert r_slash_q.json()["item_name"] == "ANTIQUE HARAM"
    assert r_slash_q.json()["counter"] == "HARA AND BANGLES"

    r_slash_p = client.get("/api/v1/products/TAG/99/1")
    assert r_slash_p.status_code == 200
    assert r_slash_p.json()["item_name"] == "ANTIQUE HARAM"

    # Saving activity with product_id and blank product_name auto-enriches breakdown
    breakdown = json.dumps([
        {"id": 1, "name": "Stock Cust", "phone": "9988776655", "status": "Sold", "product_id": "7231412", "product_name": "", "product_value": 85000}
    ])
    act_res = client.post(
        "/api/v1/employee/customers",
        json={
            "customer_name": "Stock Cust",
            "phone_number": "9988776655",
            "customers_count": 1,
            "product_value": 85000,
            "breakdown": breakdown,
            "activity_date": str(date.today()),
            "status": "Sold",
        },
        headers=employee_auth_headers,
    )
    assert act_res.status_code in (200, 201), act_res.text
    saved_breakdown = json.loads(act_res.json()["breakdown"])
    assert saved_breakdown[0]["product_name"] == "STUDS"
    assert saved_breakdown[0]["product_category"] == "STUDS"
    assert saved_breakdown[0]["product_type"] == "916"


def test_sold_stock_inventory_requires_manager_approval(client, manager_auth_headers, employee_auth_headers):
    """Sold products must only appear in /products/sold/catalog after manager approval, and disappear if rejected/deleted."""
    with _test_db_session() as db:
        if not db.query(StockProduct).filter(StockProduct.tag_no == "APR-TAG-1").first():
            db.add(StockProduct(
                tag_no="APR-TAG-1",
                item_id="10",
                item_name="NECKLACE",
                sub_item="GOLD",
                item_type="916",
                counter="NECKLACE",
                gross_weight=24.0,
                net_weight=23.5,
                pcs=1,
                is_sold=False,
            ))
        db.commit()

    breakdown = json.dumps([
        {"id": 1, "name": "Approval Cust", "phone": "9900112233", "status": "Sold", "product_id": "APR-TAG-1", "product_value": 150000}
    ])
    act_res = client.post(
        "/api/v1/employee/customers",
        json={
            "customer_name": "Approval Cust",
            "phone_number": "9900112233",
            "customers_count": 1,
            "product_value": 150000,
            "breakdown": breakdown,
            "activity_date": str(date.today()),
            "status": "Sold",
        },
        headers=employee_auth_headers,
    )
    assert act_res.status_code in (200, 201), act_res.text
    act_id = act_res.json()["id"]
    assert act_res.json()["approval_status"] == "PENDING"

    # Must NOT appear in sold catalog while PENDING
    cat_pending = client.get("/api/v1/products/sold/catalog", params={"search": "APR-TAG-1"})
    assert cat_pending.status_code == 200
    assert not any(it["tag_no"] == "APR-TAG-1" for it in cat_pending.json()["items"])

    # Manager approves -> MUST appear in sold catalog
    rev_ok = client.post(
        f"/api/v1/customers/{act_id}/review",
        json={"action": "APPROVE"},
        headers=manager_auth_headers,
    )
    assert rev_ok.status_code == 200, rev_ok.text
    assert rev_ok.json()["approval_status"] == "APPROVED"

    cat_approved = client.get("/api/v1/products/sold/catalog", params={"search": "APR-TAG-1"})
    assert cat_approved.status_code == 200
    assert any(it["tag_no"] == "APR-TAG-1" for it in cat_approved.json()["items"])

    # Manager rejects -> MUST be removed from sold catalog
    rev_rej = client.post(
        f"/api/v1/customers/{act_id}/review",
        json={"action": "REJECT", "rejection_reason": "Incorrect tag"},
        headers=manager_auth_headers,
    )
    assert rev_rej.status_code == 200, rev_rej.text
    assert rev_rej.json()["approval_status"] == "REJECTED"

    cat_rejected = client.get("/api/v1/products/sold/catalog", params={"search": "APR-TAG-1"})
    assert cat_rejected.status_code == 200
    assert not any(it["tag_no"] == "APR-TAG-1" for it in cat_rejected.json()["items"])


def test_customer_log_whatsapp_and_visit_source(client, manager_auth_headers, employee_auth_headers, hr_auth_headers, admin_auth_headers):
    """Verify whatsapp_number, visit_source, and visit_source_note work across Employee, Manager, HR, and Admin customer logs."""
    emp_bd = json.dumps([
        {
            "id": 1,
            "name": "Lakshmi Source Test",
            "phone": "9845001122",
            "whatsapp_number": "9845009988",
            "visit_source": "Social Media",
            "visit_source_note": "Instagram bridal reel",
            "status": "Sold",
            "product_value": 55000,
        }
    ])
    res_emp = client.post(
        "/api/v1/employee/customers",
        json={
            "customer_name": "Lakshmi Source Test",
            "phone_number": "9845001122",
            "whatsapp_number": "9845009988",
            "visit_source": "Social Media",
            "visit_source_note": "Instagram bridal reel",
            "customers_count": 1,
            "product_value": 55000,
            "breakdown": emp_bd,
            "activity_date": str(date.today()),
            "status": "Sold",
        },
        headers=employee_auth_headers,
    )
    assert res_emp.status_code in (200, 201), res_emp.text
    emp_data = res_emp.json()
    assert emp_data["whatsapp_number"] == "9845009988"
    assert emp_data["visit_source"] == "Social Media"
    assert emp_data["visit_source_note"] == "Instagram bridal reel"

    # 2. Employee updates visit source & WhatsApp number
    emp_bd_upd = json.dumps([
        {
            "id": 1,
            "name": "Lakshmi Source Test",
            "phone": "9845001122",
            "whatsapp_number": "9845007766",
            "visit_source": "Reference",
            "visit_source_note": "Referred by Mrs. Kavya",
            "status": "Sold",
            "product_value": 55000,
        }
    ])
    res_emp_upd = client.put(
        f"/api/v1/employee/customers/{emp_data['id']}",
        json={
            "customer_name": "Lakshmi Source Test",
            "phone_number": "9845001122",
            "whatsapp_number": "9845007766",
            "visit_source": "Reference",
            "visit_source_note": "Referred by Mrs. Kavya",
            "customers_count": 1,
            "product_value": 55000,
            "breakdown": emp_bd_upd,
            "activity_date": str(date.today()),
            "status": "Sold",
        },
        headers=employee_auth_headers,
    )
    assert res_emp_upd.status_code == 200, res_emp_upd.text
    assert res_emp_upd.json()["whatsapp_number"] == "9845007766"
    assert res_emp_upd.json()["visit_source"] == "Reference"
    assert res_emp_upd.json()["visit_source_note"] == "Referred by Mrs. Kavya"

    # 3. Manager creates customer log with WhatsApp number and Tele Calling source
    mgr_bd = json.dumps([
        {
            "id": 1,
            "name": "Ramesh Tele Test",
            "phone": "9911223344",
            "whatsapp_number": "9911225566",
            "visit_source": "Tele Calling",
            "visit_source_note": "Followup call by showroom desk",
            "status": "Interested",
            "product_value": 0,
        }
    ])
    res_mgr = client.post(
        "/api/v1/customers",
        json={
            "employee_id": emp_data["employee_id"],
            "customer_name": "Ramesh Tele Test",
            "phone_number": "9911223344",
            "whatsapp_number": "9911225566",
            "visit_source": "Tele Calling",
            "visit_source_note": "Followup call by showroom desk",
            "customers_count": 1,
            "product_value": 0,
            "breakdown": mgr_bd,
            "activity_date": str(date.today()),
            "status": "Interested",
        },
        headers=manager_auth_headers,
    )
    assert res_mgr.status_code in (200, 201), res_mgr.text
    mgr_data = res_mgr.json()
    assert mgr_data["whatsapp_number"] == "9911225566"
    assert mgr_data["visit_source"] == "Tele Calling"
    assert mgr_data["visit_source_note"] == "Followup call by showroom desk"

    # 4. Manager updates with Direct Walkin
    res_mgr_upd = client.patch(
        f"/api/v1/customers/{mgr_data['id']}",
        json={
            "visit_source": "Direct Walkin",
            "whatsapp_number": "9911227788",
        },
        headers=manager_auth_headers,
    )
    assert res_mgr_upd.status_code == 200, res_mgr_upd.text
    assert res_mgr_upd.json()["visit_source"] == "Direct Walkin"
    assert res_mgr_upd.json()["whatsapp_number"] == "9911227788"

    # 5. HR and Admin endpoints also return whatsapp_number and visit_source
    hr_res = client.get("/api/v1/hr/customers", params={"search": "9845007766"}, headers=hr_auth_headers)
    assert hr_res.status_code == 200, hr_res.text
    assert any(r["id"] == emp_data["id"] and r["visit_source"] == "Reference" and r["whatsapp_number"] == "9845007766" for r in hr_res.json())

    adm_res = client.get("/api/v1/admin/customer-activities", params={"search": "9911227788"}, headers=admin_auth_headers)
    assert adm_res.status_code == 200, adm_res.text
    assert any(r["id"] == mgr_data["id"] and r["visit_source"] == "Direct Walkin" and r["whatsapp_number"] == "9911227788" for r in adm_res.json())


def test_customer_feedback_image_proof_and_one_point_reward(
    client, manager_auth_headers, employee_auth_headers, hr_auth_headers, admin_auth_headers, tmp_path
):
    """Verify optional image proof upload for customer feedback and +1 point credit across Employee, Manager, HR, and Admin."""
    original_media_dir = settings.MEDIA_DIR
    settings.MEDIA_DIR = str(tmp_path)
    try:
        # 1. Upload feedback photo proof
        upload_res = client.post(
            "/api/v1/feedback/upload-screenshot",
            files={"file": ("fb_proof.png", b"\x89PNG\r\n\x1a\n\x00\x00", "image/png")},
        )
        assert upload_res.status_code == 201, upload_res.text
        fb_proof_url = upload_res.json()["screenshot_url"]
        assert fb_proof_url.startswith("/media/")

        # Baseline employee points before feedback approval
        pts_before = client.get("/api/v1/employee/reviews/points", headers=employee_auth_headers)
        assert pts_before.status_code == 200
        before_fb_pts = pts_before.json()["feedback_points"]
        before_total = pts_before.json()["total_points"]

        # 2. Employee submits customer log with feedback + image proof
        bd = json.dumps([
            {
                "id": 1,
                "name": "Feedback Proof Cust",
                "phone": "9811223344",
                "status": "Sold",
                "product_value": 42000,
                "has_customer_feedback": True,
                "feedback_rating": 5,
                "feedback_text": "Excellent guidance and finish!",
                "feedback_screenshot": fb_proof_url,
            }
        ])
        create_res = client.post(
            "/api/v1/employee/customers",
            json={
                "customer_name": "Feedback Proof Cust",
                "phone_number": "9811223344",
                "customers_count": 1,
                "product_value": 42000,
                "breakdown": bd,
                "activity_date": str(date.today()),
                "status": "Sold",
            },
            headers=employee_auth_headers,
        )
        assert create_res.status_code in (200, 201), create_res.text
        act_id = create_res.json()["id"]
        emp_id = create_res.json()["employee_id"]

        # Pending -> 0 extra feedback points yet
        pts_pending = client.get("/api/v1/employee/reviews/points", headers=employee_auth_headers)
        assert pts_pending.json()["feedback_points"] == before_fb_pts

        # 3. Manager approves -> +1 feedback point credited and proof URL preserved
        rev_res = client.post(
            f"/api/v1/customers/{act_id}/review",
            json={"action": "APPROVE"},
            headers=manager_auth_headers,
        )
        assert rev_res.status_code == 200, rev_res.text

        pts_after = client.get("/api/v1/employee/reviews/points", headers=employee_auth_headers)
        assert pts_after.status_code == 200
        assert pts_after.json()["feedback_points"] == 0
        assert pts_after.json()["google_review_points"] == 0
        assert pts_after.json()["video_review_points"] == 0
        assert pts_after.json()["total_points"] >= before_total

        # Manager points-ranking reflects zero legacy review/feedback points
        mgr_rank = client.get("/api/v1/employees/points-ranking", headers=manager_auth_headers)
        assert mgr_rank.status_code == 200
        mgr_emp = next(r for r in mgr_rank.json() if r["employee_id"] == emp_id)
        assert mgr_emp["feedback_points"] == 0
        assert mgr_emp["total_points"] >= before_total

        # HR review-points preserves feedback screenshot_url with 0 feedback points
        hr_pts = client.get("/api/v1/hr/review-points", headers=hr_auth_headers)
        assert hr_pts.status_code == 200
        assert any(f.get("screenshot_url") == fb_proof_url and f["employee_id"] == emp_id for f in hr_pts.json()["customer_feedbacks"])
        hr_emp = next(e for e in hr_pts.json()["employees"] if e["id"] == emp_id)
        assert hr_emp["feedback_points"] == 0

        # Admin points-ranking & feedback overview preserve screenshot_url with 0 feedback points
        adm_rank = client.get("/api/v1/admin/employees/points-ranking", headers=admin_auth_headers)
        assert adm_rank.status_code == 200
        adm_emp = next(e for e in adm_rank.json() if e["employee_id"] == emp_id)
        assert adm_emp["feedback_points"] == 0

        adm_fb = client.get("/api/v1/feedback/admin/all", headers=admin_auth_headers)
        assert adm_fb.status_code == 200
        assert any(f.get("screenshot_url") == fb_proof_url for f in adm_fb.json()["records"])
    finally:
        settings.MEDIA_DIR = original_media_dir


def test_admin_employee_customers_points_and_feedback_form_flow(
    client, manager_auth_headers, hr_auth_headers, admin_auth_headers
):
    emps_res = client.get("/api/v1/employees", headers=manager_auth_headers)
    assert emps_res.status_code == 200
    emp = next(e for e in emps_res.json() if e.get("status") == "active")
    emp_id = emp["id"]
    emp_full_name = emp["full_name"]

    # Create a multi-customer activity with Sold status, whatsapp_number, and visit_source
    create_res = client.post(
        "/api/v1/customers",
        headers=manager_auth_headers,
        json={
            "employee_id": emp_id,
            "customer_name": "Admin Test Patron",
            "phone_number": "9988776655",
            "whatsapp_number": "9988776655",
            "visit_source": "Tele Calling",
            "status": "Sold",
            "customers_count": 2,
            "breakdown": '[{"name":"Admin Test Patron","phone":"9988776655","whatsapp_number":"9988776655","visit_source":"Tele Calling","status":"Sold","product_value":55000},{"name":"Second Patron","phone":"9988776656","status":"Walkin"}]',
        },
    )
    assert create_res.status_code == 201, create_res.text
    act_id = create_res.json()["id"]

    # Approve the activity (triggers WhatsApp dispatch + schedules 12h feedback form link)
    rev_res = client.post(
        f"/api/v1/customers/{act_id}/review",
        headers=manager_auth_headers,
        json={"action": "APPROVE"},
    )
    assert rev_res.status_code == 200, rev_res.text

    # Admin employees list & detail should properly sum customers_count, Sold closed count, points, and raw breakdown
    adm_list = client.get("/api/v1/admin/employees", headers=admin_auth_headers)
    assert adm_list.status_code == 200
    emp_row = next(e for e in adm_list.json() if e["id"] == emp_id)
    assert emp_row["customers_attended_count"] >= 2
    assert emp_row["customers_closed_count"] >= 1
    assert "total_points" in emp_row

    adm_detail = client.get(f"/api/v1/admin/employees/{emp_id}", headers=admin_auth_headers)
    assert adm_detail.status_code == 200
    detail_json = adm_detail.json()
    assert "video_reviews" in detail_json
    assert any(c["id"] == act_id and c["whatsapp_number"] == "9988776655" and c["visit_source"] == "Tele Calling" for c in detail_json["customer_activities"])

    adm_acts = client.get("/api/v1/admin/customer-activities", headers=admin_auth_headers)
    assert adm_acts.status_code == 200
    act_row = next(a for a in adm_acts.json() if a["id"] == act_id)
    assert act_row["breakdown"].startswith("[")

    # Verify 12h scheduled feedback link was created for this activity
    links_res = client.get("/api/v1/feedback-forms/links", headers=manager_auth_headers)
    assert links_res.status_code == 200
    link = next(lk for lk in links_res.json() if lk["activity_id"] == act_id and lk["customer_name"] == "Admin Test Patron")
    assert link["scheduled_send_at"] is not None
    assert link["feedback_whatsapp_status"] == "PENDING"
    link_token = link["token"]
    link_id = link["id"]

    pub_get = client.get(f"/api/v1/feedback-forms/public/{link_token}")
    assert pub_get.status_code == 200
    assert pub_get.json()["customer_name"] == "Admin Test Patron"
    assert pub_get.json()["staff_name"] == emp_full_name
    assert pub_get.json()["is_submitted"] is False

    pub_post = client.post(
        f"/api/v1/feedback-forms/public/{link_token}",
        json={
            "staff_name": emp_full_name,
            "staff_supported": "Yes",
            "product_explained": "Yes",
            "how_did_you_know": "Tele Calling",
            "overall_rating": 5,
            "will_recommend": "Yes",
            "suggestions": "Great experience!",
        },
    )
    assert pub_post.status_code == 201
    assert pub_post.json()["overall_rating"] == 5

    # Only Admin can view detailed feedback responses; Manager & HR get 403 on /responses but 200 on /links (Filled/Not Filled)
    adm_resp = client.get("/api/v1/feedback-forms/responses", headers=admin_auth_headers)
    assert adm_resp.status_code == 200
    assert any(r["form_link_id"] == link_id and r["customer_name"] == "Admin Test Patron" for r in adm_resp.json())

    for hdrs in (manager_auth_headers, hr_auth_headers):
        res_403 = client.get("/api/v1/feedback-forms/responses", headers=hdrs)
        assert res_403.status_code == 403
        res_links = client.get("/api/v1/feedback-forms/links", headers=hdrs)
        assert res_links.status_code == 200
        assert any(lk["id"] == link_id and lk["is_submitted"] is True for lk in res_links.json())


def test_admin_database_backup_endpoints(client, admin_auth_headers, tmp_path):
    import sqlite3
    from backend.app.core.config import settings

    orig_dir = settings.BACKUP_DIR
    orig_db_url = settings.DATABASE_URL
    orig_sqlite_url = settings.SQLITE_FALLBACK_URL
    try:
        sample_db = tmp_path / "sample.db"
        conn = sqlite3.connect(str(sample_db))
        conn.execute("CREATE TABLE test_t (id INTEGER PRIMARY KEY, name TEXT)")
        conn.execute("INSERT INTO test_t (name) VALUES ('ok')")
        conn.commit()
        conn.close()

        backup_dir = tmp_path / "backups"
        settings.BACKUP_DIR = str(backup_dir)
        settings.DATABASE_URL = ""
        settings.SQLITE_FALLBACK_URL = f"sqlite:///{sample_db}"

        run_res = client.post("/api/v1/admin/backups/run", headers=admin_auth_headers)
        assert run_res.status_code == 200
        assert run_res.json()["success"] is True
        assert run_res.json()["filename"].endswith(".db.gz")

        list_res = client.get("/api/v1/admin/backups", headers=admin_auth_headers)
        assert list_res.status_code == 200
        assert len(list_res.json()["backups"]) == 1
    finally:
        settings.BACKUP_DIR = orig_dir
        settings.DATABASE_URL = orig_db_url
        settings.SQLITE_FALLBACK_URL = orig_sqlite_url
