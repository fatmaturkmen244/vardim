"""Olay anı (canlı) rota: kullanıcının işaretlediği riskli alanlarla, birden çok aday
güvenli nokta arasından hedefi de QUBO'nun seçtiği hibrit kuantum rota.

Hedef seçimi QUBO'ya şöyle girer: aday güvenli noktaların hepsi sanal bir "SINK"
düğümüne bağlanır; QUBO s -> SINK yolunu arar, SINK'ten önceki düğüm seçilen hedeftir.
"""
from __future__ import annotations

import time

import networkx as nx

from .blacklist import BlacklistEntry, blacklisted_edges, blacklisted_nodes, count_violations
from .city_graph import safe_points
from .qubo import build_corridor, build_route_qubo, contract_corridor, decode_path, edge_cost, expand_path
from .router import WALK_SPEED_MPS, _safe_graph
from .solvers import SOLVERS

SINK = -1
# Hedef türü tercihi (100 m yürüme maliyeti cinsinden ek ceza): karakol en tercih edilen.
# Hedef türü tercih edilmez: en güvenli ve en yakın açık nokta seçilir (karakol/hastane
# zorunlu değil, kafe/market/otel de yardım istenebilecek yerdir). Sözlük testler ve
# ileride tür tercihi için tutuluyor.
TARGET_BIAS = {k: 0.0 for k in ("karakol", "hastane", "petrol", "eczane", "market", "kafe", "restoran", "otel")}
LIVE_MAX_QAOA_QUBITS = 18


def zones_to_entries(g: nx.Graph, zones: list[dict]) -> list[BlacklistEntry]:
    proj = g.graph["projector"]
    out = []
    for z in zones or []:
        lon = z.get("lon", z.get("lng"))
        x, y = proj.xy(lon, z["lat"])
        out.append(BlacklistEntry(x=x, y=y, radius_m=float(z.get("radius_m", 100)), label=z.get("label", "")))
    return out


def _geojson(g: nx.Graph, path: list[int]) -> dict:
    coords: list[list[float]] = []
    for u, v in zip(path, path[1:]):
        d = g.edges[u, v]
        seg = d["geom"] if d.get("geom_from") == u else list(reversed(d["geom"]))
        seg = [[round(lon, 7), round(lat, 7)] for lat, lon in seg]
        coords.extend(seg if not coords else seg[1:])
    return {"type": "LineString", "coordinates": coords}


def route_summary(g, path, banned_e, banned_n) -> dict:
    edges = list(zip(path, path[1:]))
    dist = sum(g.edges[e]["distance"] for e in edges)
    safety = sum(g.edges[e]["distance"] * g.edges[e]["safety"] for e in edges) / dist if dist else 1.0
    t = path[-1]
    return {
        "geometry": _geojson(g, path),
        "distance_m": round(dist, 1),
        "eta_min": round(dist / WALK_SPEED_MPS / 60, 1),
        "safety_score": round(100 * safety, 1),
        "min_edge_safety": round(100 * min((g.edges[e]["safety"] for e in edges), default=1.0), 1),
        "risk_violations": count_violations(path, banned_e, banned_n),
        "risk_distance_m": round(sum(g.edges[e]["distance"] for e in edges if frozenset(e) in banned_e), 1),
        "target": safe_point_info(g, t),
        "node_ids": path,
    }


def safe_point_info(g, n) -> dict:
    d = g.nodes[n]
    return {"node_id": n, "name": d["name"], "type": d["kind"], "open_now": d["open_now"],
            "open_24_7": d["open_24_7"], "lat": round(d.get("poi_lat", d["lat"]), 7),
            "lon": round(d.get("poi_lon", d["lon"]), 7)}


def optimize_live(
    g: nx.Graph,
    origin: int,
    zones: list[dict] | None = None,
    n_targets: int = 3,
    safety_weight: float = 3.0,
    solver: str = "auto",
    solver_kwargs: dict | None = None,
    max_qaoa_qubits: int = LIVE_MAX_QAOA_QUBITS,
) -> dict:
    t0 = time.perf_counter()
    entries = zones_to_entries(g, zones or [])
    banned_e = blacklisted_edges(g, entries)
    banned_n = blacklisted_nodes(g, entries) - {origin}

    # Başlangıç düğümü hedef sayılmaz: kullanıcıyı en az bir sokak öteye, yardım alabileceği yere götürür
    open_pts = [n for n in safe_points(g) if n != origin]
    excluded = [n for n in open_pts if n in banned_n]
    allowed = [n for n in open_pts if n not in banned_n]

    # Klasik referans: riskli alanlardan habersiz, en yakın açık güvenli noktaya en kısa yol
    dist_len, dist_path = nx.single_source_dijkstra(g, origin, weight="distance")
    reach_all = [n for n in open_pts if n in dist_len]
    if not reach_all:
        raise ValueError("Ulaşılabilir açık güvenli nokta yok")
    c_target = min(reach_all, key=dist_len.__getitem__)
    classical = dist_path[c_target]

    # Aday hedefler: riskli alan dışındaki en düşük maliyetli n_targets nokta
    clean = _safe_graph(g, banned_e, banned_n, origin, safety_weight)
    safe_len = nx.single_source_dijkstra_path_length(clean, origin, weight="_cost")
    cands = sorted([n for n in allowed if n in safe_len], key=safe_len.__getitem__)[:n_targets]
    if not cands:
        raise ValueError("Riskli alanların dışında ulaşılabilir açık güvenli nokta kalmadı")

    # Koridor: her aday için mesafe/risk/temiz en iyi yolların birleşimi + SINK
    h = nx.Graph()
    for c in cands:
        part = build_corridor(g, origin, c, safety_weight, k=2 if len(cands) == 1 else 1,
                              banned_edges=banned_e, banned_nodes=banned_n)
        h.add_nodes_from(part.nodes(data=True))
        h.add_edges_from(part.edges(data=True))
    h.add_node(SINK, x=g.nodes[origin]["x"], y=g.nodes[origin]["y"], name="SINK", kind="sink")
    for c in cands:
        h.add_edge(c, SINK, distance=0.0, safety=1.0, lighting=1.0, crowd=1.0,
                   _cost_override=TARGET_BIAS.get(g.nodes[c]["kind"], 0.0))
    corridor_edges = h.number_of_edges() - len(cands)
    reduced = contract_corridor(h, origin, SINK, banned_e, banned_n, safety_weight)
    rq = build_route_qubo(reduced, origin, SINK, banned_e, banned_n, safety_weight)
    if solver == "auto":
        solver = "qaoa" if rq.num_qubits <= max_qaoa_qubits else "simulated_annealing"
    sol = SOLVERS[solver](rq.qubo, **(solver_kwargs or {}))
    path = decode_path(rq, rq.converter.interpret(sol.x))
    if path is not None:
        path = [n for n in expand_path(reduced, path) if n != SINK]

    fallback = None
    if path is None or len(path) < 1 or count_violations(path, banned_e, banned_n) > 0:
        fallback = "classical_safe_dijkstra"
        best = cands[0]
        path = nx.dijkstra_path(clean, origin, best, weight="_cost")

    q = route_summary(g, path, banned_e, banned_n)
    c = route_summary(g, classical, banned_e, banned_n)
    return {
        "pilot": g.graph.get("name"),
        "data_source": g.graph.get("source"),
        "origin": {"node_id": origin, "lat": round(g.nodes[origin]["lat"], 7), "lon": round(g.nodes[origin]["lon"], 7)},
        "quantum_route": q,
        "classical_shortest_route": c,
        "comparison": {
            "extra_distance_m": round(q["distance_m"] - c["distance_m"], 1),
            "safety_gain": round(q["safety_score"] - c["safety_score"], 1),
        },
        "candidate_targets": [safe_point_info(g, n) for n in cands],
        "excluded_safe_points": [safe_point_info(g, n) for n in excluded],
        "risk_zones": zones or [],
        "solver": {
            "name": sol.solver,
            "backend": "aer_simulator" if sol.solver == "qaoa" else "cpu",
            "num_qubits": rq.num_qubits,
            "corridor_edges": corridor_edges,
            "reduced_edges": reduced.number_of_edges(),
            "qubo_energy": round(sol.energy, 3),
            "solver_seconds": round(sol.seconds, 3),
            "total_seconds": round(time.perf_counter() - t0, 3),
            "fallback_used": fallback,
            **{k: v for k, v in sol.extra.items() if k != "optimizer_evals"},
        },
    }
