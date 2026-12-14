"""Kara liste ihlali = 0 ve güvenlik/mesafe karşılaştırma testleri."""
import numpy as np
import pytest

from qroute import BlacklistEntry, build_sample_district, optimize_route
from qroute import solvers as solvers_mod
from qroute.blacklist import blacklisted_edges, blacklisted_nodes
from qroute.qubo import build_corridor, build_route_qubo, decode_path

KAFE_X = BlacklistEntry(node_id=10, radius_m=120, label="Kafe X (failin işletmesi)")


@pytest.fixture
def night_graph():
    return build_sample_district(hour=23)


def test_blacklist_covers_business_and_surrounding_streets(night_graph):
    edges = blacklisted_edges(night_graph, [KAFE_X])
    nodes = blacklisted_nodes(night_graph, [KAFE_X])
    assert nodes == {5, 10}
    # Kavşak D'ye bağlanan tüm sokaklar yasak
    assert {frozenset((5, n)) for n in night_graph.neighbors(5)} <= edges


def test_classical_shortest_route_walks_past_blacklisted_business(night_graph):
    r = optimize_route(night_graph, origin=0, blacklist=[KAFE_X], solver="exact")
    assert r["classical_shortest_route"]["blacklist_violations"] > 0


@pytest.mark.parametrize("solver", ["exact", "simulated_annealing"])
def test_quantum_route_has_zero_violations_and_is_safer(night_graph, solver):
    r = optimize_route(night_graph, origin=0, blacklist=[KAFE_X], solver=solver)
    q, c = r["quantum_route"], r["classical_shortest_route"]
    assert r["solver"]["fallback_used"] is None, "QUBO çözümü doğrudan geçerli olmalı"
    assert q["blacklist_violations"] == 0
    assert q["safety_score"] > c["safety_score"]
    assert q["distance_m"] >= c["distance_m"]            # güvenliğin bedeli: biraz daha uzun
    assert q["distance_m"] <= 1.25 * c["distance_m"]     # ama makul ölçüde
    assert q["node_ids"][0] == 0 and q["node_ids"][-1] == r["target_safe_point"]["node_id"]


@pytest.mark.parametrize("safety_weight", [0.0, 0.5, 3.0, 10.0])
def test_blacklist_is_hard_even_if_only_distance_matters(night_graph, safety_weight):
    r = optimize_route(night_graph, 0, [KAFE_X], target=8, safety_weight=safety_weight, solver="exact")
    assert r["solver"]["fallback_used"] is None
    assert r["quantum_route"]["blacklist_violations"] == 0


def test_qubo_optimum_decodes_to_valid_path(night_graph):
    be, bn = blacklisted_edges(night_graph, [KAFE_X]), blacklisted_nodes(night_graph, [KAFE_X])
    corridor = build_corridor(night_graph, 0, 8, 3.0, banned_edges=be, banned_nodes=bn)
    rq = build_route_qubo(corridor, 0, 8, be, bn, 3.0)
    sol = solvers_mod.solve_exact(rq.qubo)
    path = decode_path(rq, rq.converter.interpret(sol.x))
    assert path is not None and path[0] == 0 and path[-1] == 8
    assert rq.num_qubits <= 20


def test_safety_lock_falls_back_when_solver_returns_garbage(night_graph, monkeypatch):
    def broken(qubo, **_):
        n = qubo.get_num_vars()
        return solvers_mod.QuboSolution(np.ones(n), 1e9, "broken", 0.0, {})

    monkeypatch.setitem(solvers_mod.SOLVERS, "broken", broken)
    monkeypatch.setattr("qroute.router.SOLVERS", solvers_mod.SOLVERS)
    r = optimize_route(night_graph, 0, [KAFE_X], solver="broken")
    assert r["solver"]["fallback_used"] == "classical_safe_dijkstra"
    assert r["quantum_route"]["blacklist_violations"] == 0


def test_closed_market_is_not_chosen_at_night():
    r_night = optimize_route(build_sample_district(23), 0, [KAFE_X], solver="exact",
                             preferred_types={"market"})
    assert r_night["target_safe_point"]["type"] != "market"
    r_day = optimize_route(build_sample_district(14), 0, [KAFE_X], solver="exact",
                           preferred_types={"market"})
    assert r_day["target_safe_point"]["type"] == "market"


@pytest.mark.slow
def test_qaoa_finds_blacklist_free_optimal_route(night_graph):
    exact = optimize_route(night_graph, 0, [KAFE_X], solver="exact")
    r = optimize_route(night_graph, 0, [KAFE_X], solver="qaoa",
                       solver_kwargs={"reps": 2, "seed": 42})
    assert r["solver"]["fallback_used"] is None, "QAOA kendi başına geçerli rota bulmalı"
    assert r["quantum_route"]["blacklist_violations"] == 0
    assert r["quantum_route"]["node_ids"] == exact["quantum_route"]["node_ids"]
    assert r["quantum_route"]["safety_score"] > r["classical_shortest_route"]["safety_score"]


def test_auto_solver_and_comparison_fields(night_graph):
    r = optimize_route(night_graph, 0, [KAFE_X], solver="simulated_annealing")
    cmp_ = r["comparison"]
    assert cmp_["safety_gain"] > 0
    assert cmp_["extra_distance_m"] == pytest.approx(
        r["quantum_route"]["distance_m"] - r["classical_shortest_route"]["distance_m"], abs=0.2)
