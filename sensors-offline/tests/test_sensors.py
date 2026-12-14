import sys, pathlib, json
from datetime import datetime, timedelta, timezone
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

import pytest
from geo import haversine_m, OfflineSafePointService
from location_fallback import LocationFallback, HomePlace, bssid_hash
from trigger import Trigger, KeywordDetector
from offline_queue import AlarmQueue, RouteCache
from payload import build_trigger_payload

TZ = timezone(timedelta(hours=3))


class Clock:
    def __init__(self): self.t = 0.0
    def __call__(self): return self.t


def test_haversine():
    assert 335_000 < haversine_m(41.0082, 28.9784, 39.9334, 32.8597) < 360_000
    assert haversine_m(1, 1, 1, 1) == 0


def test_nearest_excludes_blacklist_and_filters_type():
    s = OfflineSafePointService()
    assert s.nearest(40.99015, 29.02748)[0]["id"] == "poi_003"
    assert s.nearest(40.99015, 29.02748, exclude_ids=["poi_003"])[0]["id"] != "poi_003"
    assert s.nearest(40.99, 29.03, types=["petrol"])[0]["type"] == "petrol"
    assert all(p["open_24_7"] for p in s.points) and "poi_002" not in {p["id"] for p in s.points}
    assert s.nearest(40.99372, 29.03165, types=["hospital"])[0]["id"] == "poi_005"  # hastane offline önbellekte


def test_fallback_gps_on():
    fb = LocationFallback(salt="s")
    fb.update_gps(41, 29, ts=100)
    r = fb.resolve(True)
    assert r["location"]["source"] == "gps" and r["fallback_address"] is None


def test_fallback_home_wifi_hashes_bssid():
    fb = LocationFallback(salt="s", places=[HomePlace("AA:BB:CC:DD:EE:FF", "Moda Cd. 5")])
    fb.update_gps(41, 29, ts=100)
    r = fb.resolve(False, "aa:bb:cc:dd:ee:ff")
    fa = r["fallback_address"]
    assert r["location"] is None and fa["type"] == "home_wifi" and fa["address_text"] == "Moda Cd. 5"
    assert fa["wifi_bssid_hash"] == bssid_hash("AA:BB:CC:DD:EE:FF", "s")
    assert "AA:BB" not in json.dumps(r)


def test_fallback_last_known_and_unknown():
    fb = LocationFallback(salt="s")
    assert fb.resolve(False) == {"location": None, "fallback_address": None}
    fb.update_gps(41, 29, ts=100)
    r = fb.resolve(False, "bilinmeyen")
    assert r["location"]["source"] == "last_known" and r["fallback_address"]["type"] == "last_known"


def test_keyword_turkish():
    d = KeywordDetector()
    assert d.detect("Lütfen YARDIM ET") and d.detect("İMDAT") and not d.detect("günaydın")


def test_cancel_and_fire():
    c, fired = Clock(), []
    t = Trigger(fired.append, clock=c)
    t.on_keyword("imdat"); c.t = 3
    assert t.cancel() and t.tick() == "CANCELLED" and not fired
    t.reset(); t.start("keyword"); c.t = 8
    assert t.tick() == "FIRED" and fired == ["keyword"] and not t.cancel()


def test_triple_press_and_slow_press():
    c = Clock(); t = Trigger(lambda r: None, clock=c)
    assert not t.on_power_press(); c.t = .5
    assert not t.on_power_press(); c.t = 1
    assert t.on_power_press() and t.state == "PENDING"
    t.reset()
    for i in range(3):
        c.t = 10 + i * 3
        assert not t.on_power_press()


def test_payload_matches_contract():
    fb = LocationFallback(salt="s"); fb.update_gps(41, 29, ts=100)
    p = build_trigger_payload("keyword", fb.resolve(True), 23)
    assert p["trigger_source"] == "voice" and p["silent"] is True and p["battery"]["level_pct"] == 23
    with pytest.raises(ValueError):
        build_trigger_payload("power_button", {"location": None, "fallback_address": None}, 50)


def test_queue_persists_and_retries(tmp_path):
    q = AlarmQueue(tmp_path / "q.json")
    key = q.enqueue({"a": 1})
    q2 = AlarmQueue(tmp_path / "q.json")          # yeniden başlatma
    assert len(q2) == 1
    assert q2.flush(lambda p, k: False) == 0 and len(q2) == 1   # sunucuya ulaşılamadı
    seen = []
    assert q2.flush(lambda p, k: seen.append(k) or True) == 1 and seen == [key] and len(q2) == 0


def test_route_cache_validity_and_marker():
    now = datetime.now(TZ)
    route = {"quantum_route": {"polyline": [{"lat": 40.99, "lon": 29.025}]},
             "solver": {"fallback_used": None}, "cache": {"valid_until": (now + timedelta(minutes=10)).isoformat()}}
    c = RouteCache(); c.put(route)
    assert c.best_for(40.9901, 29.0251, now)["solver"]["fallback_used"] == "offline_cache"
    assert c.best_for(41.5, 29.0, now) is None
    assert c.best_for(40.99, 29.025, now + timedelta(hours=1)) is None


