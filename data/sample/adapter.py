"""Convert synthetic fixtures into Vardım API v0.1 objects.

Never infer real opening hours or real-world safety from mock data.
"""
import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent
ALLOWED_API_TYPES = frozenset({"petrol", "market", "eczane", "karakol"})

def _read_json(name):
    with (DATA_DIR / name).open(encoding="utf-8") as handle:
        value = json.load(handle)
    if not isinstance(value, list):
        raise ValueError(f"{name}: expected list")
    return value

def api_safe_points(*, open_now_by_id):
    """Include points only when the caller supplied an explicit open_now flag."""
    result = []
    for point in _read_json("safe_points.json"):
        if point["type"] not in ALLOWED_API_TYPES or point["id"] not in open_now_by_id:
            continue
        open_now = open_now_by_id[point["id"]]
        if type(open_now) is not bool:
            raise TypeError(f"open_now for {point['id']} must be bool")
        result.append({
            "id": point["id"], "name": point["name"], "type": point["type"],
            "open_now": open_now, "open_24_7": point["is_24_7"],
            "lat": point["lat"], "lon": point["lng"],
        })
    return result

def blacklist_extra_points():
    """Map demo-only avoidance circles to blacklist.extra_points."""
    result = []
    for item in _read_json("blacklist.json"):
        if not item["is_active"]:
            continue
        result.append({
            "lat": item["lat"], "lon": item["lng"],
            "radius_m": item["radius_m"], "label": item["name"],
        })
    return result
