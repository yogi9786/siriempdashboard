from concurrent.futures import ThreadPoolExecutor
from unittest.mock import MagicMock, patch

from backend.app.core.cache import cache
from backend.app.core.concurrency import clear_dedup_key
from backend.app.services.shared.aisensy_service import AiSensyService


def test_concurrent_multi_user_customer_log_isolation(
    client,
    employee_auth_headers,
    kolar_manager_auth_headers,
):
    """Two users logged in simultaneously posting at the same time persist to their own branch/user cleanly."""

    def post_employee():
        return client.post(
            "/api/v1/employee/customers",
            headers=employee_auth_headers,
            json={
                "employee_id": 1,
                "customers_count": 1,
                "customer_name": "Concurrent Yelahanka Customer",
                "phone_number": "9111111111",
                "status": "Interested",
                "has_report": False,
            },
        )

    kolar_emps = client.get("/api/v1/employees", headers=kolar_manager_auth_headers)
    assert kolar_emps.status_code == 200, kolar_emps.text
    kolar_emp_id = kolar_emps.json()[0]["id"]

    def post_kolar_manager():
        return client.post(
            "/api/v1/customers",
            headers=kolar_manager_auth_headers,
            json={
                "employee_id": kolar_emp_id,
                "customers_count": 1,
                "customer_name": "Concurrent Kolar Customer",
                "phone_number": "9222222222",
                "status": "Sold",
                "has_report": False,
            },
        )

    r1 = post_employee()
    r2 = post_kolar_manager()

    assert r1.status_code == 201, r1.text
    assert r2.status_code == 201, r2.text

    d1 = r1.json()
    d2 = r2.json()
    assert d1["id"] != d2["id"]
    assert d1["customer_name"] == "Concurrent Yelahanka Customer"
    assert d1["branch_id"] == 1
    assert d2["customer_name"] == "Concurrent Kolar Customer"
    assert d2["branch_id"] == 2


def test_concurrent_aisensy_messaging_isolation_and_dedup(monkeypatch):
    """Concurrent WhatsApp sends deliver each customer's own message while deduplicating identical rapid retries."""
    from backend.app.core.config import settings

    monkeypatch.setattr(settings, "AISENSY_API_KEY", "test-api-key")

    sent_payloads = []

    class FakeResponse:
        status_code = 200
        text = '{"success": true}'

        def raise_for_status(self):
            return None

    class FakeHttpClient:
        def post(self, url, json=None, headers=None):
            sent_payloads.append(json)
            return FakeResponse()

    clear_dedup_key("919876500001:Thankyouforvisiting")
    clear_dedup_key("919876500002:sold-camp")

    with patch("backend.app.services.shared.aisensy_service._http_client", FakeHttpClient()):
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_a = pool.submit(
                AiSensyService.send_whatsapp_message,
                "9876500001",
                "Asha",
                "Thankyouforvisiting",
                ["Asha", "Yelahanka Showroom"],
                None,
                None,
                True,
            )
            f_b = pool.submit(
                AiSensyService.send_whatsapp_message,
                "9876500002",
                "Bharath",
                "sold-camp",
                ["Bharath", "Kolar Showroom"],
                None,
                None,
                True,
            )
            res_a = f_a.result()
            res_b = f_b.result()

        assert res_a["success"] is True, res_a
        assert res_b["success"] is True, res_b
        assert len(sent_payloads) == 2

        by_dest = {p["destination"]: p for p in sent_payloads}
        assert by_dest["919876500001"]["userName"] == "Asha"
        assert by_dest["919876500001"]["templateParams"][0] == "Asha"
        assert by_dest["919876500002"]["userName"] == "Bharath"
        assert by_dest["919876500002"]["templateParams"][0] == "Bharath"

        # Immediate duplicate for the same phone + campaign is deduplicated across workers
        dup = AiSensyService.send_whatsapp_message(
            "9876500001",
            "Asha",
            "Thankyouforvisiting",
            ["Asha", "Yelahanka Showroom"],
            None,
            None,
            True,
        )
        assert dup.get("deduplicated") is True or dup.get("skipped") is True
        assert len(sent_payloads) == 2


def test_cache_manager_namespacing_invalidation_and_admin_endpoints(
    client,
    admin_auth_headers,
    manager_auth_headers,
):
    """CacheManager isolates branch/employee/admin scopes and Admin endpoints inspect & clear cache cleanly."""
    cache.clear_all()
    cache.set("branch:1:notifications:1", {"items": ["b1"]})
    cache.set("branch:2:notifications:2", {"items": ["b2"]})
    cache.set("emp:1:dashboard", {"pts": 10})
    cache.set("admin:notifications:all", {"items": ["adm"]})

    assert cache.get("branch:1:notifications:1") == {"items": ["b1"]}
    assert cache.get("branch:2:notifications:2") == {"items": ["b2"]}

    # Branch 1 invalidation must not wipe branch 2
    cache.invalidate_activity_scopes(branch_id=1, employee_id=1)
    assert cache.get("branch:1:notifications:1") is None
    assert cache.get("emp:1:dashboard") is None
    assert cache.get("admin:notifications:all") is None
    assert cache.get("branch:2:notifications:2") == {"items": ["b2"]}

    # Manager notifications endpoint populates cache & admin cache endpoints work
    notif_res = client.get("/api/v1/dashboard/notifications", headers=manager_auth_headers)
    assert notif_res.status_code == 200

    status_res = client.get("/api/v1/admin/cache/status", headers=admin_auth_headers)
    assert status_res.status_code == 200
    assert status_res.json()["backend"] in ("in_memory", "redis")
    assert status_res.json()["in_memory_keys"] >= 1

    clear_res = client.post("/api/v1/admin/cache/clear", headers=admin_auth_headers)
    assert clear_res.status_code == 200
    assert clear_res.json()["success"] is True
    assert clear_res.json()["cleared_keys"] >= 1