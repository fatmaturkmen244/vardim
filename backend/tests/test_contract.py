import asyncio
import os
import sys
import pathlib
from datetime import timedelta

os.environ["VARDIM_DB_PATH"] = ":memory:"
os.environ["SMS_PROVIDER"] = "console"
os.environ["VARDIM_DEMO_CONTACT_PHONE"] = ""
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import pytest
import httpx
from fastapi.testclient import TestClient
import main, security

client = TestClient(main.app)
H = {"Authorization": "Bearer " + security.make_jwt("usr_t")}
LOC = {"lat": 40.99, "lon": 29.025, "accuracy_m": 15, "source": "gps"}
TRIG = {"trigger_source": "power_button", "location": LOC, "battery": {"level_pct": 12, "charging": False},
        "target_safe_point_id": "poi_8"}


@pytest.fixture(autouse=True)
def clean():
    main.store.reopen(":memory:")
    main.notifier.sent_messages.clear()
    client.post("/api/contacts", json={"name": "Anne", "phone": "+905551112233"}, headers=H)
    client.put("/api/users/me/pins", json={"pin_hash": "n1", "duress_pin_hash": "d1"}, headers=H)


def test_auth_required_with_contract_error_body():
    r = client.post("/api/route/optimize", json={"location": LOC})
    assert r.status_code == 401 and r.json()["error"]["code"] == "UNAUTHORIZED"


def test_validation_error_code():
    r = client.post("/api/emergency/trigger", json={"trigger_source": "x"}, headers=H)
    assert r.status_code == 400 and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_route_optimize_shape_and_blacklist_respected():
    pref = {"preferred_types": ["karakol"], "solver": "simulated_annealing"}
    body = client.post("/api/route/optimize", json={"location": LOC, "preferences": pref}, headers=H).json()
    t = body["target_safe_point"]
    assert t["type"] == "karakol" and body["quantum_route"]["blacklist_violations"] == 0
    assert {"request_id", "cache", "comparison", "solver", "classical_shortest_route"} <= set(body)
    # hedefin bulunduğu alanı kara listeye al -> hedef değişmeli, ihlal 0 kalmalı
    client.post("/api/blacklist", json={"kind": "area", "lat": t["lat"], "lon": t["lon"], "radius_m": 100}, headers=H)
    body2 = client.post("/api/route/optimize", json={"location": LOC, "preferences": pref}, headers=H).json()
    assert body2["target_safe_point"]["id"] != t["id"] and body2["quantum_route"]["blacklist_violations"] == 0


def test_route_uses_qroute_when_available():
    pytest.importorskip("qiskit")
    pytest.importorskip("networkx")
    body = client.post("/api/route/optimize", json={"location": LOC, "preferences": {"solver": "simulated_annealing"}}, headers=H).json()
    assert body["solver"]["name"] in ("simulated_annealing", "qaoa", "exact")
    assert body["quantum_route"]["safety_score"] is not None


def test_route_far_from_graph_does_not_return_a_straight_line():
    far = {**LOC, "lat": 41.2, "lon": 29.2}
    response = client.post("/api/route/optimize", json={"location": far}, headers=H)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SOLVER_UNAVAILABLE"


def test_dev_demo_jwt_and_cors():
    r = client.get("/api/blacklist", headers={"Authorization": "Bearer demo-jwt"})
    assert r.status_code == 200
    r = client.options("/api/blacklist", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET",
                                                  "Access-Control-Request-Headers": "authorization"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_wrong_pin_is_401():
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    assert arrive(eid, "yanlis").status_code == 401


@pytest.mark.parametrize(
    ("pin", "status", "expected_state", "title", "message"),
    [
        ("n1", "arrived", "closed_safe", "Vardim - Varis onayi", "Vardım: Eve vardım, güvendeyim."),
        ("n1", "cancelled", "cancelled", "Vardim - Varis onayi", "Vardım: Yanlış alarm, alarm iptal edildi."),
        ("d1", "cancelled", "escalated_duress", "VARDIM ACIL DURUM", None),
    ],
)
def test_arrival_ntfy_publish(monkeypatch, pin, status, expected_state, title, message):
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    client.post("/api/contacts", json={"name": "Test", "phone": "+905551112234"}, headers=H)
    assert arrive(eid, "wrong", status).status_code == 401
    assert main.store.get_event(eid)["status"] == "active"
    monkeypatch.setenv("SMS_PROVIDER", "ntfy")
    monkeypatch.setenv("NTFY_TOPIC", "vardim-test")
    monkeypatch.setenv("NTFY_ACCESS_TOKEN", "test-token")
    requests = []

    def publish(request):
        requests.append(request)
        return httpx.Response(200)

    async_client = httpx.AsyncClient
    monkeypatch.setattr(
        main.notifier.httpx, "AsyncClient",
        lambda **kw: async_client(transport=httpx.MockTransport(publish), **kw),
    )
    assert arrive(eid, pin, status).status_code == 200
    assert main.store.get_event(eid)["status"] == expected_state
    assert arrive(eid, pin, status).status_code == 409
    assert requests == []
    asyncio.run(main.deliver_arrival_notification())
    asyncio.run(main.deliver_arrival_notification())
    assert len(requests) == 1
    req = requests[0]
    assert req.url.path == "/vardim-test"
    assert req.headers["Authorization"] == "Bearer test-token"
    assert req.headers["Title"] == title
    if message is not None:
        assert req.headers["Priority"] == "default"
        assert "Click" not in req.headers
        assert req.content.decode() == message
    else:
        assert req.headers["Priority"] == "urgent"
        assert "Click" in req.headers
        assert "guvendeyim" not in req.content.decode().lower()
        assert client.post(f"/api/emergency/{eid}/location", json=LOC, headers=H).status_code == 204


def test_arrival_retry_survives_reopen(monkeypatch, tmp_path):
    database = str(tmp_path / "arrival.sqlite")
    main.store.reopen(database)
    client.put("/api/users/me/pins", json={"pin_hash": "n1", "duress_pin_hash": "d1"}, headers=H)
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    assert arrive(eid, "n1").status_code == 200
    monkeypatch.setenv("SMS_PROVIDER", "ntfy")
    monkeypatch.setenv("NTFY_TOPIC", "vardim-test")
    replies = [httpx.Response(429, headers={"Retry-After": "90"}), httpx.Response(200)]
    async_client = httpx.AsyncClient
    monkeypatch.setattr(
        main.notifier.httpx, "AsyncClient",
        lambda **kw: async_client(transport=httpx.MockTransport(lambda _: replies.pop(0)), **kw),
    )
    asyncio.run(main.deliver_arrival_notification())
    assert main.store.list_sent_log()[-1]["status"] == "failed:429"
    main.store.reopen(database)
    now = main.time.time()
    monkeypatch.setattr(main.time, "time", lambda: now + 35)
    asyncio.run(main.deliver_arrival_notification())
    assert len(replies) == 1
    monkeypatch.setattr(main.time, "time", lambda: now + 95)
    asyncio.run(main.deliver_arrival_notification())
    assert replies == []
    assert main.store.list_sent_log()[-1]["status"] == "sent"
    assert "last_deliveries" not in client.get("/api/status").json()


def test_app_startup_does_not_overwrite_existing_pins():
    response = client.put("/api/users/me/pins?initialize_only=true",
                          json={"pin_hash": "default", "duress_pin_hash": "default-duress"}, headers=H)
    assert response.status_code == 204
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    assert arrive(eid, "default").status_code == 401
    assert arrive(eid, "n1").status_code == 200

def test_route_no_reachable_point():
    r = client.post("/api/route/optimize", json={"location": LOC, "preferences": {"target_poi_id": "yok"}}, headers=H)
    assert r.status_code == 422 and r.json()["error"]["code"] == "NO_REACHABLE_SAFE_POINT"


def test_blacklist_encrypted_at_rest_and_crud():
    r = client.post("/api/blacklist", json={"kind": "area", "lat": 40.9, "lon": 29.0, "label": "GIZLI-ETIKET"}, headers=H)
    assert r.status_code == 201
    bid = r.json()["id"]
    blobs = [b for _, b in main.store.bl_list("usr_t")]
    assert all(b"GIZLI-ETIKET" not in b for b in blobs)
    assert client.get("/api/blacklist", headers=H).json()["items"][0]["label"] == "GIZLI-ETIKET"
    assert client.delete(f"/api/blacklist/{bid}", headers=H).status_code == 204
    assert client.post("/api/blacklist", json={"kind": "area"}, headers=H).status_code == 400


def test_trigger_contract_and_idempotency_and_battery_note():
    h = {**H, "Idempotency-Key": "k1"}
    r1 = client.post("/api/emergency/trigger", json=TRIG, headers=h)
    r2 = client.post("/api/emergency/trigger", json=TRIG, headers=h)
    assert r1.status_code == 202 and r1.json() == r2.json()
    logs = main.store.list_sent_log()
    assert r1.json()["notified_contacts"] == 1 and len(logs) == 1
    assert logs[0]["status"] == "console"


def test_trigger_with_fallback_only_and_unresolved():
    body = {**TRIG, "location": None, "fallback_address": {"type": "home_wifi", "address_text": "Moda Cd. 5"}}
    assert client.post("/api/emergency/trigger", json=body, headers=H).status_code == 202
    body = {**TRIG, "location": None}
    r = client.post("/api/emergency/trigger", json=body, headers=H)
    assert r.status_code == 422 and r.json()["error"]["code"] == "LOCATION_UNRESOLVED"


def test_live_link_token_and_location_update():
    t = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()
    path = t["live_location_url"].replace(main.BASE_URL, "")
    assert client.get(path).status_code == 200
    assert client.get(path.split("?")[0] + "?t=bad").status_code == 404
    eid = t["event_id"]
    assert client.post(f"/api/emergency/{eid}/location", json={**LOC, "lat": 41.0}, headers=H).status_code == 204
    assert client.get(path).json()["location"]["lat"] == 41.0


def arrive(eid, pin, status="arrived"):
    return client.post("/api/emergency/arrived", json={"event_id": eid, "status": status, "pin_hash": pin}, headers=H)


def test_duress_pin_response_identical_but_escalates():
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    r = arrive(eid, "d1")
    assert r.status_code == 200 and r.json()["ui_message"] == "Güvendesiniz. Alarm kapatıldı."
    assert main.store.get_event(eid)["status"] == "escalated_duress"
    eid2 = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    r2 = arrive(eid2, "n1")
    assert set(r.json()) == set(r2.json()) and r.json()["ui_message"] == r2.json()["ui_message"]
    assert main.store.get_event(eid2)["status"] == "closed_safe"
    assert arrive(eid2, "n1").status_code == 409


def test_three_bad_pins_escalate():
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    for _ in range(3):
        arrive(eid, "yanlis")
    assert main.store.get_event(eid)["status"] == "escalated_bad_pin"


def test_escalation_when_no_arrival():
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]
    n = len(main.store.list_sent_log())
    late = main.now_dt() + timedelta(minutes=30)
    assert asyncio.run(main.check_escalations(late)) == [eid]
    assert len(main.store.list_sent_log()) == n + 1
    assert asyncio.run(main.check_escalations(late)) == []


def test_arrival_prevents_escalation():
    event = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()
    eid = event["event_id"]
    assert arrive(eid, "n1").status_code == 200
    path = event["live_location_url"].replace(main.BASE_URL, "")
    live = client.get(path)
    assert live.headers["Cache-Control"] == "no-store"
    assert live.json() == {"status": "closed_safe", "location": None, "battery_pct": None, "address_text": None}
    assert client.post(f"/api/emergency/{eid}/location", json=LOC, headers=H).status_code == 409
    assert asyncio.run(main.check_escalations(main.now_dt() + timedelta(hours=1))) == []



def test_contact_phone_must_be_e164():
    r = client.post("/api/contacts", json={"name": "X", "phone": "0555"}, headers=H)
    assert r.status_code == 400


def test_device_contacts_and_ntfy_topics_are_isolated(monkeypatch):
    monkeypatch.setenv("SMS_PROVIDER", "ntfy")
    monkeypatch.setenv("NTFY_TOPIC", "global-test-topic")
    monkeypatch.delenv("NTFY_ACCESS_TOKEN", raising=False)
    a, b = [{"Authorization": "Bearer " + client.post("/api/auth/device").json()["token"]} for _ in range(2)]
    contact = {"name": "Test Kişisi", "phone": "+12025550123"}
    assert client.get("/api/contacts", headers=a).json() == {"items": [], "subscription_url": None}
    assert client.post("/api/contacts", json=contact, headers=a).status_code == 201
    assert client.post("/api/contacts", json=contact, headers=a).status_code == 409
    result = client.get("/api/contacts", headers=a).json()
    assert result["items"] == [contact]
    assert result["subscription_url"].startswith("https://ntfy.sh/vardim-")
    assert client.get("/api/contacts", headers=b).json() == {"items": [], "subscription_url": None}
    assert client.post("/api/contacts", json=contact, headers=b).status_code == 201
    assert client.get("/api/contacts", headers=b).json()["subscription_url"] != result["subscription_url"]

    requests = []
    def publish(request):
        requests.append(request)
        return httpx.Response(200)

    async_client = httpx.AsyncClient
    monkeypatch.setattr(main.notifier.httpx, "AsyncClient",
                        lambda **kw: async_client(transport=httpx.MockTransport(publish), **kw))
    assert client.put("/api/users/me/pins", json={"pin_hash": "one", "duress_pin_hash": "two"}, headers=a).status_code == 204
    event = client.post("/api/emergency/trigger", json=TRIG, headers=a).json()
    assert client.post("/api/emergency/arrived", json={"event_id": event["event_id"], "status": "arrived", "pin_hash": "one"},
                       headers=a).status_code == 200
    asyncio.run(main.deliver_arrival_notification())
    assert [str(req.url) for req in requests] == [result["subscription_url"]] * 2
    assert "Eve vardım, güvendeyim." in requests[-1].content.decode()


def test_sms_content_ascii_and_fields():
    client.post("/api/emergency/trigger", json={**TRIG, "fallback_address": {"type": "home_wifi", "address_text": "Moda Çarşı Sk. 5"}}, headers=H)
    m = main.notifier.sent_messages[0]
    assert m["phone"] == "+905551112233"
    t = m["text"]
    assert "/l/evt_" in t and "Pil %12" in t and "KRITIK" in t
    assert t.isascii() and len(t) <= 480


def test_critical_battery_flag_in_sms():
    client.post("/api/emergency/trigger", json=TRIG, headers=H)
    assert "pil kritik" in main.notifier.sent_messages[0]["text"].lower()


def test_pins_must_differ_and_are_not_stored_plain():
    r = client.put("/api/users/me/pins", json={"pin_hash": "a", "duress_pin_hash": "a"}, headers=H)
    assert r.status_code == 400
    client.put("/api/users/me/pins", json={"pin_hash": "n1", "duress_pin_hash": "d1"}, headers=H)
    pin_val = main.store.get_user("usr_t")["pin"]
    assert "n1" != pin_val and "$" in pin_val


def test_live_link_html_for_browser():
    t = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()
    path = t["live_location_url"].replace(main.BASE_URL, "")
    r = client.get(path, headers={"Accept": "text/html"})
    assert r.status_code == 200 and "leaflet" in r.text.lower()


def test_sqlite_persistence_across_restart(tmp_path):
    db_file = str(tmp_path / "persist.db")
    main.store.reopen(db_file)
    client.post("/api/contacts", json={"name": "Anne", "phone": "+905551112233"}, headers=H)
    client.put("/api/users/me/pins", json={"pin_hash": "n1", "duress_pin_hash": "d1"}, headers=H)
    client.post("/api/blacklist", json={"kind": "area", "lat": 40.99, "lon": 29.02, "label": "Kalici"}, headers=H)
    eid = client.post("/api/emergency/trigger", json=TRIG, headers=H).json()["event_id"]

    # Sunucu yeniden başlarmış gibi bağlantıyı kapatıp tekrar aç
    main.store.reopen(db_file)
    assert client.get("/api/contacts", headers=H).json()["items"][0]["phone"] == "+905551112233"
    assert client.get("/api/blacklist", headers=H).json()["items"][0]["label"] == "Kalici"
    assert main.store.get_event(eid)["status"] == "active"
    assert arrive(eid, "n1").status_code == 200
    assert main.store.get_event(eid)["status"] == "closed_safe"






def test_v02_lng_risk_zones_and_pilot_endpoint():
    p = client.get("/api/pilot", params={"hour": 23})
    assert p.status_code == 200 and p.json()["nodes"] > 0 and len(p.json()["safe_points"]) > 0
    r = client.post("/api/route/optimize", json={
        "location": {"lat": 40.99, "lng": 29.025},
        "risk_zones": [{"lat": 40.992, "lng": 29.027, "radius_m": 80, "label": "risk"}],
        "preferences": {"solver": "simulated_annealing", "n_targets": 3},
    }, headers=H)
    assert r.status_code == 200 and r.json()["quantum_route"]["blacklist_violations"] == 0
    bl = client.post("/api/blacklist", json={"kind": "area", "lat": 40.991, "lng": 29.026, "radius_m": 100}, headers=H)
    assert bl.status_code == 201 and bl.json()["lon"] == 29.026
