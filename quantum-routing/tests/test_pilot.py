"""2. faz: pilot önbelleği, olay anı riskli alanları ve çok hedefli QUBO rotası."""
import json
import shutil
import subprocess
from pathlib import Path

import networkx as nx
import pytest
from shapely.geometry import LineString, Point

from qroute.live import optimize_live
from qroute.pilot import PILOT_DIR, build_pilot_graph, osmnx_to_records, write_cache
from qroute.real_data import nearest_node

ORIGIN = (40.988656, 29.036334)
ZONE = {"lat": 40.988692, "lng": 29.034301, "radius_m": 100, "label": "Olay anı işareti"}


@pytest.fixture(scope="module")
def g():
    return build_pilot_graph(hour=23)


def test_cache_files_exist_and_are_geojson():
    for name in ("walk_edges.geojson", "safe_points.geojson", "activity.geojson"):
        doc = json.loads((PILOT_DIR / name).read_text(encoding="utf-8"))
        assert doc["type"] == "FeatureCollection" and doc["features"]
    meta = json.loads((PILOT_DIR / "meta.json").read_text())
    assert meta["source"] in {"osm", "overture"} and meta["radius_m"] == 800


def test_osmnx_output_is_converted_with_lit_tags(tmp_path):
    """osmnx çıktısının şekli: MultiDiGraph + features GeoDataFrame (ağsız sahte örnek)."""
    gpd = pytest.importorskip("geopandas")
    G = nx.MultiDiGraph()
    G.add_node(1, x=29.0250, y=40.9850)
    G.add_node(2, x=29.0260, y=40.9850)
    G.add_node(3, x=29.0260, y=40.9860)
    G.add_edge(1, 2, 0, highway="primary", lit="yes", name="Moda Caddesi", length=84.0)
    G.add_edge(2, 1, 0, highway="primary", lit="yes", name="Moda Caddesi", length=84.0)
    G.add_edge(2, 3, 0, highway=["residential", "footway"], lit="no", length=111.0,
               geometry=LineString([(29.0260, 40.9850), (29.0261, 40.9855), (29.0260, 40.9860)]))
    feats = gpd.GeoDataFrame(
        {"amenity": ["police", "cafe", None], "shop": [None, None, "convenience"],
         "name": ["Moda Karakolu", "Kafe", "Bakkal"], "opening_hours": [None, None, "24/7"]},
        geometry=[Point(29.0261, 40.9860), Point(29.0255, 40.9851), Point(29.0251, 40.9850)],
        index=[("node", 10), ("node", 11), ("node", 12)])
    edges, safe, act = osmnx_to_records(G, feats)
    assert len(edges) == 2  # yönlü çift tek kenar olur
    e23 = next(e for e in edges if {e["u"], e["v"]} == {"2", "3"})
    assert e23["highway"] == "residential" and e23["lit"] == "no" and len(e23["coords"]) == 3
    kinds = {s["kind"] for s in safe}
    assert kinds == {"karakol", "market"}
    write_cache(edges, safe, act, {"source": "osm", "center": {"lat": 40.9855, "lon": 29.0256},
                                   "radius_m": 100}, tmp_path)
    g2 = build_pilot_graph(23, tmp_path)
    lit = {d["lit"]: d["lighting"] for _, _, d in g2.edges(data=True)}
    assert lit["yes"] > 0.9 and lit["no"] < 0.2
    # 24/7 bakkal gece açık, karakol her zaman açık
    assert sum(g2.nodes[n]["open_now"] for n in g2.graph["safe_nodes"]) == 2


def test_risk_zone_excludes_streets_and_safe_points(g):
    o = nearest_node(g, *ORIGIN)
    base = optimize_live(g, o, [], solver="exact")
    tgt = base["quantum_route"]["target"]
    zone_on_target = {"lat": tgt["lat"], "lng": tgt["lon"], "radius_m": 60}
    r = optimize_live(g, o, [zone_on_target], solver="exact")
    assert tgt["name"] in {s["name"] for s in r["excluded_safe_points"]}
    assert r["quantum_route"]["target"]["name"] != tgt["name"]
    assert r["quantum_route"]["risk_violations"] == 0


@pytest.mark.parametrize("solver", ["exact", "simulated_annealing"])
def test_live_route_avoids_marked_zone_on_real_streets(g, solver):
    o = nearest_node(g, *ORIGIN)
    r = optimize_live(g, o, [ZONE], solver=solver)
    q, c = r["quantum_route"], r["classical_shortest_route"]
    assert c["risk_distance_m"] > 0, "örnek alan klasik en kısa yolun üstünde olmalı"
    assert q["risk_violations"] == 0 and q["risk_distance_m"] == 0
    assert r["solver"]["fallback_used"] is None
    assert q["safety_score"] > c["safety_score"]
    geom = q["geometry"]
    assert geom["type"] == "LineString" and len(geom["coordinates"]) > len(q["node_ids"])
    lon, lat = geom["coordinates"][0]
    assert abs(lat - ORIGIN[0]) < 0.001 and abs(lon - ORIGIN[1]) < 0.001
    assert len(r["candidate_targets"]) >= 2
    assert r["solver"]["num_qubits"] <= 22


def test_multi_target_qubo_matches_clean_dijkstra(g):
    """QUBO optimumu = riskli alanlar çıkarılmış grafta (hedef tercih cezasıyla) en ucuz yol."""
    from qroute.live import TARGET_BIAS
    from qroute.qubo import edge_cost
    o = nearest_node(g, *ORIGIN)
    r = optimize_live(g, o, [ZONE], solver="exact")
    path = r["quantum_route"]["node_ids"]
    cost = sum(edge_cost(g.edges[e], 3.0) for e in zip(path, path[1:])) + TARGET_BIAS[r["quantum_route"]["target"]["type"]]
    assert r["solver"]["qubo_energy"] == pytest.approx(cost, abs=1e-3)
    # Bağımsız kontrol: riskli alanlar çıkarılmış grafta her aday için Dijkstra + tercih cezası
    from qroute.blacklist import blacklisted_edges, blacklisted_nodes
    from qroute.live import zones_to_entries
    ents = zones_to_entries(g, [ZONE])
    h = g.copy()
    h.remove_edges_from([tuple(e) for e in blacklisted_edges(g, ents)])
    h.remove_nodes_from([n for n in blacklisted_nodes(g, ents) if n != o])
    dist = nx.single_source_dijkstra_path_length(h, o, weight=lambda u, v, d: edge_cost(d, 3.0))
    best = min(dist[t["node_id"]] + TARGET_BIAS[t["type"]] for t in r["candidate_targets"])
    assert cost == pytest.approx(best, abs=1e-6)


@pytest.mark.skipif(shutil.which("node") is None, reason="node yok")
def test_browser_engine_matches_python(g):
    root = Path(__file__).resolve().parents[2]
    data = root / "app" / "web" / "pilot-data.json"
    script = f"""
const E=require({json.dumps(str(root / 'app' / 'web' / 'engine.js'))});
const e=new E(require({json.dumps(str(data))}));
const o=e.nearest({ORIGIN[0]},{ORIGIN[1]});
const r=e.optimize(o,[{json.dumps(ZONE)}],{{hour:23}});
console.log(JSON.stringify([r.quantum_route.distance_m,r.quantum_route.risk_violations,r.solver.qubo_energy]));
"""
    out = json.loads(subprocess.check_output(["node", "-e", script], text=True))
    o = nearest_node(g, *ORIGIN)
    py = optimize_live(g, o, [ZONE], solver="exact")
    assert out[1] == 0
    assert out[0] == pytest.approx(py["quantum_route"]["distance_m"], abs=0.5)
    assert out[2] == pytest.approx(py["solver"]["qubo_energy"], abs=0.01)


@pytest.mark.slow
def test_live_qaoa_route(g):
    o = nearest_node(g, 40.9830, 29.0300)
    r = optimize_live(g, o, [{"lat": 40.98321, "lng": 29.03299, "radius_m": 100}], solver="qaoa",
                      solver_kwargs={"seed": 0})
    assert r["solver"]["name"] == "qaoa"
    assert r["quantum_route"]["risk_violations"] == 0
