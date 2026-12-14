"""Gerçek Kadıköy/Moda verisi (Overture Maps) üzerinde rota testleri. QAOA'sız, hızlı."""
import networkx as nx
import pytest

from qroute import BlacklistEntry, optimize_route
from qroute.blacklist import blacklisted_edges, blacklisted_nodes
from qroute.qubo import build_corridor, contract_corridor, edge_cost
from qroute.real_data import build_real_graph, nearest_node, path_geometry

ORIGIN = (40.9830, 29.0300)  # Moda Caddesi güneyi


@pytest.fixture(scope="module")
def g():
    return build_real_graph(hour=23)


def test_real_graph_is_connected_and_has_open_safe_points(g):
    assert g.number_of_nodes() > 1000 and nx.is_connected(g)
    open_kinds = {g.nodes[n]["kind"] for n in g.graph["safe_nodes"] if g.nodes[n]["open_now"]}
    assert open_kinds & {"karakol", "hastane"}
    # Gece eczane/market kapalı varsayılır
    assert not any(g.nodes[n]["open_now"] for n in g.graph["safe_nodes"]
                   if g.nodes[n]["kind"] in {"eczane", "market"})


def test_contraction_preserves_optimum(g):
    o = nearest_node(g, *ORIGIN)
    r0 = optimize_route(g, o, [], solver="exact")
    t = r0["target_safe_point"]["node_id"]
    corridor = build_corridor(g, o, t, 3.0)
    red = contract_corridor(corridor, o, t, set(), set(), 3.0)
    assert red.number_of_edges() < corridor.number_of_edges() / 2
    best = nx.dijkstra_path_length(corridor, o, t, weight=lambda u, v, d: edge_cost(d, 3.0))
    got = sum(edge_cost(g.edges[e], 3.0) for e in zip(r0["quantum_route"]["node_ids"],
                                                     r0["quantum_route"]["node_ids"][1:]))
    assert got == pytest.approx(best, rel=1e-9)
    assert r0["solver"]["num_qubits"] <= 22


@pytest.mark.parametrize("solver", ["exact", "simulated_annealing"])
def test_real_blacklist_on_shortest_path_is_avoided(g, solver):
    o = nearest_node(g, *ORIGIN)
    base = optimize_route(g, o, [], solver="exact")
    t = base["target_safe_point"]["node_id"]
    path = base["classical_shortest_route"]["node_ids"]
    mid = g.nodes[path[len(path) // 2]]
    bl = [BlacklistEntry(x=mid["x"], y=mid["y"], radius_m=70)]
    r = optimize_route(g, o, bl, target=t, solver=solver)
    assert r["classical_shortest_route"]["blacklist_distance_m"] > 0
    assert r["quantum_route"]["blacklist_violations"] == 0
    assert r["quantum_route"]["blacklist_distance_m"] == 0
    assert r["solver"]["fallback_used"] is None
    assert r["quantum_route"]["safety_score"] > r["classical_shortest_route"]["safety_score"]


def test_path_geometry_follows_streets(g):
    o = nearest_node(g, *ORIGIN)
    r = optimize_route(g, o, [], solver="exact")
    geom = path_geometry(g, r["quantum_route"]["node_ids"])
    assert len(geom) >= len(r["quantum_route"]["node_ids"])
    first = g.nodes[r["quantum_route"]["node_ids"][0]]
    assert abs(geom[0][0] - first["lat"]) < 1e-4 and abs(geom[0][1] - first["lon"]) < 1e-4
