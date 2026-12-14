"""Regression tests for demo fixtures, API shapes and hard blacklist geometry."""
import importlib.util
import json
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]

def mod(path, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    instance = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(instance)
    return instance

adapter = mod("data/sample/adapter.py", "adapter")
geometry = mod("data/sample/geometry.py", "geometry")

def test_sample_fixtures():
    safe = json.loads((ROOT / "data/sample/safe_points.json").read_text(encoding="utf-8"))
    blocked = json.loads((ROOT / "data/sample/blacklist.json").read_text(encoding="utf-8"))
    assert len(safe) == 10 and len(blocked) == 2

def test_unknown_open_hours_are_not_assumed_open():
    assert adapter.api_safe_points(open_now_by_id={}) == []

def test_api_mapping_and_enum():
    points = adapter.api_safe_points(open_now_by_id={"poi_001": True, "poi_005": True, "poi_002": False})
    assert len(points) == 2
    assert points[0]["lon"] == 29.02985
    assert "lng" not in points[0]
    assert points[1]["open_now"] is False
    assert all(p["type"] != "hospital" for p in points)

def test_open_state_rejects_non_boolean():
    with pytest.raises(TypeError):
        adapter.api_safe_points(open_now_by_id={"poi_001": "true"})

def test_blacklist_fixture_adapter():
    points = adapter.blacklist_extra_points()
    assert len(points) == 2
    assert [p["radius_m"] for p in points] == [100, 150]
    assert all("lon" in p and "lng" not in p for p in points)

def test_segment_crossing_midpoint_is_forbidden_even_if_endpoints_outside():
    c = {"lat": 41, "lon": 29, "radius_m": 100}
    a, b = {"lat": 41, "lon": 28.997}, {"lat": 41, "lon": 29.003}
    assert geometry.segment_intersects_circle(a, b, c)
    assert not geometry.edge_is_allowed([a, b], [c])

def test_distant_edge_allowed_and_single_point_checked():
    c = {"lat": 41, "lon": 29, "radius_m": 100}
    a, b = {"lat": 41.005, "lon": 29.005}, {"lat": 41.006, "lon": 29.006}
    assert geometry.edge_is_allowed([a, b], [c])
    assert not geometry.edge_is_allowed([{"lat": 41, "lon": 29}], [c])
    assert not geometry.edge_is_allowed([], [c])

def test_path_rejects_blocked_street_even_when_endpoints_safe():
    nodes = {
        "A": {"lat": 41, "lon": 28.997},
        "B": {"lat": 41, "lon": 29.003},
        "C": {"lat": 41.003, "lon": 29},
    }
    edges = [
        {"from": "A", "to": "B", "distance_m": 500, "polyline": [nodes["A"], nodes["B"]]},
        {"from": "A", "to": "C", "distance_m": 400, "polyline": [nodes["A"], nodes["C"]]},
        {"from": "C", "to": "B", "distance_m": 400, "polyline": [nodes["C"], nodes["B"]]},
    ]
    forbidden = [{"lat": 41, "lon": 29, "radius_m": 100}]
    assert geometry.shortest_path(nodes, edges, "A", "B", forbidden) == (["A", "C", "B"], 800)
    assert geometry.shortest_path(nodes, edges, "A", "B", []) == (["A", "B"], 500)

def test_no_reachable_route_returns_none():
    nodes = {"A": {"lat": 41, "lon": 28.997}, "B": {"lat": 41, "lon": 29.003}}
    edge = {"from": "A", "to": "B", "distance_m": 500, "polyline": [nodes["A"], nodes["B"]]}
    assert geometry.shortest_path(nodes, [edge], "A", "B", [{"lat": 41, "lon": 29, "radius_m": 100}]) is None
