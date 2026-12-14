"""Validate synthetic Kadıköy data and fake-call timelines (Python stdlib only).

Usage: python data/sample/validate_samples.py
This does NOT validate actual street safety, business hours or route geometry.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
def load(rel):
    with (ROOT / rel).open(encoding="utf-8") as f:
        return json.load(f)

def main():
    points = load("data/sample/safe_points.json")
    blocked = load("data/sample/blacklist.json")
    calls = load("assets/audio/fake_call_scenarios.json")
    assert len(points) == 10, "Expected 10 synthetic safe points"
    assert len(blocked) == 2, "Expected 2 synthetic blacklist entries"
    ids = set()
    allowed = {"petrol", "market", "eczane", "karakol", "hospital"}
    for point in points:
        assert set(("id", "name", "type", "lat", "lng", "is_24_7",
                    "lighting_score", "crowd_score")) <= point.keys()
        assert point["id"] not in ids and point["id"].startswith("poi_")
        ids.add(point["id"])
        assert point["type"] in allowed
        assert 40.90 < point["lat"] < 41.10 and 28.90 < point["lng"] < 29.20
        assert type(point["is_24_7"]) is bool
        for key in ("lighting_score", "crowd_score"):
            assert type(point[key]) is int and 1 <= point[key] <= 10
    assert {p["type"] for p in points} == allowed
    black_ids = set()
    for item in blocked:
        assert item["id"].startswith("bl_") and item["id"] not in black_ids
        black_ids.add(item["id"])
        assert 30 <= item["radius_m"] <= 1000
        assert type(item["is_active"]) is bool
        assert item["user_defined"] is True
        assert 40.90 < item["lat"] < 41.10 and 28.90 < item["lng"] < 29.20
        assert item["reason_code"] == "personal_safety"
    assert len(calls) == 3
    for call in calls:
        assert 30 <= call["duration_s"] <= 45
        assert call["audio_filename"] == call["id"] + ".mp3"
        assert call["segments"][0]["start_s"] == 0
        assert call["segments"][-1]["end_s"] == call["duration_s"]
        silences = 0
        for before, after in zip(call["segments"], call["segments"][1:]):
            assert before["end_s"] == after["start_s"], call["id"]
        for segment in call["segments"]:
            assert segment["end_s"] > segment["start_s"]
            assert segment["kind"] in ("speech", "silence")
            if segment["kind"] == "silence":
                silences += 1
                assert 3 <= segment["end_s"] - segment["start_s"] <= 4
                assert segment["user_cue"]
            else:
                assert segment["text"]
        assert silences >= 3
    print("OK: 10 safe points, 2 blacklisted examples, 3 fake-call timelines")

if __name__ == "__main__":
    main()
