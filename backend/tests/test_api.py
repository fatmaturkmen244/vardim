"""FastAPI uç noktaları: gerçek pilot verisiyle uçtan uca."""
from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app)
BODY = {
    "location": {"lat": 40.988656, "lng": 29.036334},
    "risk_zones": [{"lat": 40.988692, "lng": 29.034301, "radius_m": 100, "label": "test"}],
    "time": "2026-12-14T23:00:00+03:00",
    "preferences": {"solver": "exact"},
}


def test_health_and_pilot():
    assert c.get("/api/health").json() == {"status": "ok"}
    p = c.get("/api/pilot", params={"hour": 23}).json()
    assert p["nodes"] > 1000 and any(s["open_now"] for s in p["safe_points"])


def test_optimize_returns_geojson_and_zero_violations():
    r = c.post("/api/route/optimize", json=BODY)
    assert r.status_code == 200
    d = r.json()
    q, cl = d["quantum_route"], d["classical_shortest_route"]
    assert q["geometry"]["type"] == "LineString" and len(q["geometry"]["coordinates"]) > 10
    assert q["risk_violations"] == 0 and cl["risk_distance_m"] > 0
    assert d["target_safe_point"]["name"] == q["target"]["name"]
    assert d["hour"] == 23


def test_saved_blacklist_is_applied_and_deletable():
    body = {**BODY, "risk_zones": []}
    before = c.post("/api/route/optimize", json=body).json()
    created = c.post("/api/blacklist", json={"kind": "area", "lat": 40.988692, "lng": 29.034301,
                                              "radius_m": 100, "label": "kayıtlı"})
    assert created.status_code == 201
    after = c.post("/api/route/optimize", json=body).json()
    assert len(after["risk_zones"]) == 1
    assert after["quantum_route"]["node_ids"] != before["quantum_route"]["node_ids"]
    assert c.delete(f"/api/blacklist/{created.json()['id']}").status_code == 204
    assert c.get("/api/blacklist").json()["items"] == []


def test_index_page_served():
    r = c.get("/")
    assert r.status_code == 200 and "Riskli alan ekle" in r.text and "Çevrimdışı · Yerel Veri" in r.text
    assert c.get("/web/pilot-data.json").json()["places"]


def test_config_exposes_only_maps_key(monkeypatch):
    monkeypatch.setenv("GOOGLE_MAPS_API_KEY", "test-key")
    assert c.get("/api/config").json()["google_maps_api_key"] == "test-key"
    monkeypatch.delenv("GOOGLE_MAPS_API_KEY")
    monkeypatch.delenv("VITE_GOOGLE_MAPS_API_KEY", raising=False)
    assert c.get("/api/config").json()["google_maps_api_key"] == ""


def test_validation_error():
    assert c.post("/api/route/optimize", json={"location": {"lat": 1}}).status_code in (400, 422)
