"""Güvenli nokta veri katmanı + route/optimize köprüsü.

- Veri: data/sample/safe_points.json (veri ekibi: `lng`, `is_24_7`) -> sözleşme SafePoint (`lon`, `open_24_7`, `open_now`).
- Rota: quantum-routing paketi (qroute.optimize_route) kullanılır. Konum semt grafının dışındaysa ya da
  qiskit/qroute yüklü değilse kara listeden arındırılmış klasik yedek (en yakın nokta + düz hat) döner.
"""
import json
import math
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "sample" / "safe_points.json"
sys.path.insert(0, str(ROOT / "quantum-routing"))

R = 6_371_000.0
WALK_M_PER_MIN = 81.0
CONTRACT_TYPES = {"petrol", "market", "eczane", "karakol"}   # 'hospital' sözleşmede yok -> rota hedefi olmaz
MAX_GRAPH_DISTANCE_M = 1000   # konum semt grafına bundan uzaksa qroute kullanılmaz


def haversine_m(a_lat, a_lon, b_lat, b_lon) -> float:
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b_lon - a_lon) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def load_points() -> list[dict]:
    """Veri adaptörü. data/sample/safe_points.json varsa onu okur; yoksa qroute örnek grafını kullanır."""
    if DATA.exists():
        out = []
        for p in json.loads(DATA.read_text(encoding="utf-8")):
            if p["type"] not in CONTRACT_TYPES:
                continue
            out.append({"id": p["id"], "name": p["name"], "type": p["type"], "open_24_7": p["is_24_7"],
                        "open_now": p["is_24_7"], "lat": p["lat"], "lon": p["lng"]})
        return out
    try:
        from qroute.city_graph import build_sample_district, to_latlon
        g = build_sample_district(hour=23)
        out = []
        for n, d in g.nodes(data=True):
            if d["kind"] in CONTRACT_TYPES:
                lat, lon = to_latlon(d["x"], d["y"])
                out.append({"id": f"poi_{n}", "name": d["name"], "type": d["kind"],
                            "open_24_7": d["open_24_7"], "open_now": d["open_now"], "lat": lat, "lon": lon})
        return out
    except ImportError:
        return []


def pilot_summary(hour: int) -> dict:
    """GET /api/pilot (v0.2 uyumu). qroute.pilot varsa gerçek pilotu, yoksa örnek semt grafını döner."""
    try:
        from qroute.pilot import PILOT, build_pilot_graph, load_meta  # type: ignore
        g = build_pilot_graph(hour)
        meta = load_meta()
        pts = [{"node_id": n, "name": g.nodes[n]["name"], "type": g.nodes[n]["kind"],
                "open_now": g.nodes[n]["open_now"], "open_24_7": g.nodes[n]["open_24_7"],
                "lat": g.nodes[n].get("poi_lat", g.nodes[n]["lat"]),
                "lon": g.nodes[n].get("poi_lon", g.nodes[n]["lon"])}
               for n in g.graph["safe_nodes"]]
        return {"pilot": PILOT, "hour": hour, "data_source": meta["source"], "license": meta.get("license"),
                "nodes": g.number_of_nodes(), "edges": g.number_of_edges(), "safe_points": pts}
    except ImportError:
        from qroute.city_graph import build_sample_district, to_latlon
        g = build_sample_district(hour=hour)
        pts = []
        for n, d in g.nodes(data=True):
            if d["kind"] in CONTRACT_TYPES:
                lat, lon = to_latlon(d["x"], d["y"])
                pts.append({"node_id": n, "name": d["name"], "type": d["kind"],
                            "open_now": d["open_now"], "open_24_7": d["open_24_7"], "lat": lat, "lon": lon})
        return {"pilot": "sample-district", "hour": hour, "data_source": "synthetic",
                "nodes": g.number_of_nodes(), "edges": g.number_of_edges(), "safe_points": pts}


def in_active_hours(rule: Optional[dict], when: datetime) -> bool:
    if not rule:
        return True
    hhmm = when.strftime("%H:%M")
    f, t = rule["from"], rule["to"]
    return f <= hhmm < t if f <= t else (hhmm >= f or hhmm < t)


def _rules_to_points(blacklist: list[dict], when: datetime, node_pois: dict) -> list[dict]:
    """Kara liste kuralları -> [{lat, lon, radius_m} | {poi_id, radius_m}] (aktif saatlerdeki)."""
    out = []
    for b in blacklist:
        if not in_active_hours(b.get("active_hours"), when):
            continue
        r = b.get("radius_m", 120)
        if b["kind"] == "business":
            out.append({"poi_id": b.get("poi_id"), "radius_m": r})
        else:
            out.append({"lat": b["lat"], "lon": b["lon"], "radius_m": r})
    return out


def _poi_coords(pid: str, pois: list[dict]):
    p = next((x for x in pois if x["id"] == pid), None)
    return (p["lat"], p["lon"]) if p else None


# ---------------------------------------------------------------- qroute
def _qroute_optimize(loc, rules, extra_ids, prefs, when) -> Optional[dict]:
    """None: qroute kullanılamıyor (yüklü değil / konum kapsam dışı). ValueError: ulaşılabilir nokta yok."""
    try:
        from qroute import BlacklistEntry, build_sample_district, optimize_route
        from qroute.city_graph import from_latlon
    except ImportError:
        return None
    g = build_sample_district(hour=when.hour)
    x, y = from_latlon(loc["lat"], loc["lon"])
    origin, dist = min(((n, math.hypot(d["x"] - x, d["y"] - y)) for n, d in g.nodes(data=True)), key=lambda t: t[1])
    if dist > MAX_GRAPH_DISTANCE_M:
        return None

    def node_of(poi_id):  # "poi_10" -> graf düğümü 10
        try:
            n = int(str(poi_id).split("_")[1])
            return n if n in g else None
        except (IndexError, ValueError):
            return None

    entries = []
    for r in rules:
        if "poi_id" in r:
            n = node_of(r["poi_id"])
            if n is not None:
                entries.append(BlacklistEntry(radius_m=r["radius_m"], node_id=n))
        else:
            bx, by = from_latlon(r["lat"], r["lon"])
            entries.append(BlacklistEntry(radius_m=r["radius_m"], x=bx, y=by))
    for pid in extra_ids:
        n = node_of(pid)
        if n is not None:
            entries.append(BlacklistEntry(radius_m=120, node_id=n))

    target = node_of(prefs["target_poi_id"]) if prefs.get("target_poi_id") else None
    if prefs.get("target_poi_id") and target is None:
        raise ValueError("bilinmeyen target_poi_id")
    res = optimize_route(g, origin=origin, blacklist=entries, target=target,
                         safety_weight=prefs.get("safety_weight", 3.0), solver=prefs.get("solver", "auto"),
                         preferred_types=set(prefs.get("preferred_types") or []) or None)
    t = res["target_safe_point"]
    nd = g.nodes[t["node_id"]]
    res["target_safe_point"] = {"id": f"poi_{t['node_id']}", "name": t["name"], "type": t["type"],
                                "open_now": nd["open_now"], "open_24_7": t["open_24_7"],
                                "lat": t["lat"], "lon": t["lon"]}
    for k in ("quantum_route", "classical_shortest_route"):
        res[k].pop("node_ids", None)
    res.pop("blacklist", None)   # banned_* ayrıntıları istemciye gerekmez (gizlilik)
    return res


# ---------------------------------------------------------------- yedek
def _fallback(loc, rules, extra_ids, prefs, when) -> Optional[dict]:
    pois = load_points()
    banned = []
    for r in rules:
        c = _poi_coords(r["poi_id"], pois) if "poi_id" in r else (r["lat"], r["lon"])
        if c:
            banned.append((c[0], c[1], r["radius_m"]))
    cands = []
    for p in pois:
        if p["id"] in extra_ids or not p["open_now"]:
            continue
        if prefs.get("target_poi_id") and p["id"] != prefs["target_poi_id"]:
            continue
        if any(haversine_m(p["lat"], p["lon"], a, b) <= r for a, b, r in banned):
            continue
        pref = prefs.get("preferred_types") or []
        rank = pref.index(p["type"]) if p["type"] in pref else len(pref)
        cands.append((rank, haversine_m(loc["lat"], loc["lon"], p["lat"], p["lon"]), p))
    if not cands:
        return None
    _, dist, best = min(cands, key=lambda x: (x[0], x[1]))
    route = {"polyline": [{"lat": loc["lat"], "lon": loc["lon"]}, {"lat": best["lat"], "lon": best["lon"]}],
             "names": ["Konumunuz", best["name"]], "distance_m": round(dist, 1),
             "eta_min": round(dist / WALK_M_PER_MIN, 1), "safety_score": None,
             "min_edge_safety": None, "blacklist_violations": 0}
    return {"target_safe_point": best, "quantum_route": route, "classical_shortest_route": route,
            "comparison": {"extra_distance_m": 0.0, "extra_distance_pct": 0.0, "safety_gain": 0.0},
            "solver": {"name": "none", "backend": None, "num_qubits": 0, "qubo_energy": None,
                       "seconds": 0.0, "fallback_used": "classical_safe_dijkstra"}}


def _plain(o):
    """numpy sayıları/dizileri -> düz Python (JSON uyumlu)."""
    return json.loads(json.dumps(o, default=lambda x: x.tolist() if hasattr(x, "tolist") else str(x)))


SOLVER_TIMEOUT_S = float(os.getenv("VARDIM_SOLVER_TIMEOUT_S", "60"))


def _run_isolated(req: dict) -> Optional[dict]:
    """qroute_worker'ı alt süreçte çalıştırır. Çökme/zaman aşımı/bozuk çıktı -> None."""
    try:
        cp = subprocess.run([sys.executable, str(Path(__file__).with_name("qroute_worker.py"))],
                            input=json.dumps(req), capture_output=True, text=True,
                            timeout=SOLVER_TIMEOUT_S, encoding="utf-8")
        if cp.returncode != 0 or "@@RESULT@@" not in cp.stdout:
            return None
        return json.loads(cp.stdout.split("@@RESULT@@", 1)[1])
    except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError):
        return None


def optimize(loc, blacklist_rules, extra_points, extra_ids, prefs, when) -> Optional[dict]:
    rules = _rules_to_points(blacklist_rules, when, {}) + [
        {"lat": e["lat"], "lon": e["lon"], "radius_m": e.get("radius_m", 120)} for e in extra_points]
    # 1) istenen çözücü (QAOA dahil), 2) çökme/zaman aşımında simüle tavlama, 3) düz yedek
    attempts = [prefs]
    if prefs.get("solver", "auto") != "simulated_annealing":
        attempts.append({**prefs, "solver": "simulated_annealing"})
    for p in attempts:
        out = _run_isolated({"loc": loc, "rules": rules, "extra_ids": extra_ids, "prefs": p,
                             "when": when.isoformat()})
        if out is None:
            continue
        if out["status"] == "no_target":
            return None   # ulaşılabilir açık güvenli nokta yok -> 422
        if out["status"] == "ok":
            res = out["result"]
            if p is not prefs and res["solver"].get("fallback_used") is None:
                res["solver"]["fallback_used"] = "classical_safe_dijkstra"   # istemci QAOA'yı alamadı
            return res
        break   # "unavailable": qroute/qiskit yok ya da konum kapsam dışı
    return _fallback(loc, rules, extra_ids, prefs, when)

