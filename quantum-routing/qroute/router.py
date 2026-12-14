"""`POST /api/route/optimize` sözleşmesine uygun yanıt üreten üst seviye fonksiyon."""
from __future__ import annotations

import networkx as nx

from .blacklist import BlacklistEntry, blacklisted_edges, blacklisted_nodes, count_violations
from .city_graph import safe_points, to_latlon
from .qubo import build_corridor, build_route_qubo, contract_corridor, decode_path, edge_cost, expand_path
from .solvers import SOLVERS

WALK_SPEED_MPS = 1.35
MAX_QAOA_QUBITS = 20  # Aer statevector simülasyonu için pratik sınır


def _latlon(g: nx.Graph, n: int) -> dict:
    d = g.nodes[n]
    if "lat" in d:
        return {"lat": round(d["lat"], 6), "lon": round(d["lon"], 6)}
    return dict(zip(("lat", "lon"), to_latlon(d["x"], d["y"])))


def route_metrics(g: nx.Graph, path: list[int], banned_e, banned_n) -> dict:
    edges = list(zip(path, path[1:]))
    dist = sum(g.edges[e]["distance"] for e in edges)
    safety = sum(g.edges[e]["distance"] * g.edges[e]["safety"] for e in edges) / dist if dist else 1.0
    return {
        "node_ids": path,
        "names": [g.nodes[n]["name"] for n in path],
        "polyline": [_latlon(g, n) for n in path],
        "distance_m": round(dist, 1),
        "eta_min": round(dist / WALK_SPEED_MPS / 60, 1),
        "safety_score": round(100 * safety, 1),          # 0-100
        "min_edge_safety": round(100 * min(g.edges[e]["safety"] for e in edges), 1) if edges else 100.0,
        "blacklist_violations": count_violations(path, banned_e, banned_n),
        "blacklist_distance_m": round(sum(g.edges[e]["distance"] for e in edges
                                          if frozenset(e) in banned_e), 1),
    }


def _safe_graph(g, banned_e, banned_n, origin, safety_weight):
    h = g.copy()
    h.remove_edges_from([tuple(e) for e in banned_e])
    h.remove_nodes_from([n for n in banned_n if n != origin])
    for u, v, d in h.edges(data=True):
        d["_cost"] = edge_cost(d, safety_weight)
    return h


def choose_target(g, origin, banned_e, banned_n, safety_weight, preferred_types=None) -> int:
    """Açık ve kara listede olmayan güvenli noktalardan en düşük riskli olanı seç (klasik)."""
    h = _safe_graph(g, banned_e, banned_n, origin, safety_weight)
    cands = [n for n in safe_points(g) if n in h and n not in banned_n]
    if preferred_types:
        pref = [n for n in cands if g.nodes[n]["kind"] in preferred_types]
        cands = pref or cands
    dist = nx.single_source_dijkstra_path_length(h, origin, weight="_cost")
    reachable = [n for n in cands if n in dist]
    if not reachable:
        raise ValueError("Ulaşılabilir açık güvenli nokta yok")
    return min(reachable, key=dist.__getitem__)


def optimize_route(
    g: nx.Graph,
    origin: int,
    blacklist: list[BlacklistEntry] | None = None,
    target: int | None = None,
    safety_weight: float = 3.0,
    solver: str = "auto",
    preferred_types: set[str] | None = None,
    solver_kwargs: dict | None = None,
) -> dict:
    blacklist = blacklist or []
    banned_e = blacklisted_edges(g, blacklist)
    banned_n = blacklisted_nodes(g, blacklist)
    if target is None:
        target = choose_target(g, origin, banned_e, banned_n, safety_weight, preferred_types)

    # 1) Klasik referans: yalnızca mesafeye bakan Dijkstra (kara listeden habersiz)
    classical = nx.dijkstra_path(g, origin, target, weight="distance")

    # 2) Hibrit kuantum: koridor -> QUBO -> çözücü
    corridor = build_corridor(g, origin, target, safety_weight, banned_edges=banned_e, banned_nodes=banned_n)
    reduced = contract_corridor(corridor, origin, target, banned_e, banned_n, safety_weight)
    rq = build_route_qubo(reduced, origin, target, banned_e, banned_n, safety_weight)
    if solver == "auto":
        solver = "qaoa" if rq.num_qubits <= MAX_QAOA_QUBITS else "simulated_annealing"
    sol = SOLVERS[solver](rq.qubo, **(solver_kwargs or {}))
    x_prog = rq.converter.interpret(sol.x)
    path = decode_path(rq, x_prog)
    if path is not None:
        path = expand_path(reduced, path)

    fallback = None
    if path is None or count_violations(path, banned_e, banned_n) > 0:
        # Güvenlik kilidi: çözücü geçersiz/ihlalli sonuç verirse asla onu gösterme.
        fallback = "classical_safe_dijkstra"
        h = _safe_graph(g, banned_e, banned_n, origin, safety_weight)
        path = nx.dijkstra_path(h, origin, target, weight="_cost")

    tnode = g.nodes[target]
    q_m = route_metrics(g, path, banned_e, banned_n)
    c_m = route_metrics(g, classical, banned_e, banned_n)
    return {
        "target_safe_point": {
            "node_id": target,
            "name": tnode["name"],
            "type": tnode["kind"],
            "open_24_7": tnode["open_24_7"],
            **_latlon(g, target),
        },
        "quantum_route": q_m,
        "classical_shortest_route": c_m,
        "comparison": {
            "extra_distance_m": round(q_m["distance_m"] - c_m["distance_m"], 1),
            "extra_distance_pct": round(100 * (q_m["distance_m"] - c_m["distance_m"]) / c_m["distance_m"], 1)
            if c_m["distance_m"] else 0.0,
            "safety_gain": round(q_m["safety_score"] - c_m["safety_score"], 1),
        },
        "solver": {
            "name": sol.solver,
            "backend": "aer_simulator" if sol.solver == "qaoa" else "cpu",
            "num_qubits": rq.num_qubits,
            "corridor_edges": corridor.number_of_edges(),
            "reduced_edges": reduced.number_of_edges(),
            "qubo_energy": round(sol.energy, 3),
            "seconds": round(sol.seconds, 3),
            "fallback_used": fallback,
            **sol.extra,
        },
        "blacklist": {
            "banned_edges": sorted(sorted(e) for e in banned_e),
            "banned_nodes": sorted(banned_n),
        },
    }
