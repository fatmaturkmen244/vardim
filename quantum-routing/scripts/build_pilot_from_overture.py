"""Yedek üretici: repodaki Overture (OSM tabanlı) verisinden pilot önbelleğini yazar.

OSM uç noktalarına erişilemeyen ortamlarda kullanılır. Şema fetch_osm.py ile aynıdır;
tek fark `lit` etiketinin bulunmamasıdır (aydınlatma yol sınıfından tahmin edilir).

    python scripts/build_pilot_from_overture.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from shapely.geometry import LineString  # noqa: E402
from shapely.ops import substring  # noqa: E402

from qroute.pilot import PILOT, PILOT_DIR, write_cache  # noqa: E402
from qroute.real_data import DATA_DIR, Projector  # noqa: E402

SAFE = {"police_station": ("karakol", True), "hospital": ("hastane", True), "gas_station": ("petrol", True),
        "pharmacy": ("eczane", False), "convenience_store": ("market", False),
        "grocery_store": ("market", False), "supermarket": ("market", False)}


def main():
    streets = json.loads((DATA_DIR / "streets.json").read_text())
    places = json.loads((DATA_DIR / "places.json").read_text())["places"]
    proj = Projector(PILOT["lat"], PILOT["lon"])
    R = PILOT["radius_m"]

    def inside(lon, lat, margin=0.0):
        x, y = proj.xy(lon, lat)
        return math.hypot(x, y) <= R + margin

    edges = []
    for s in streets["streets"]:
        line = LineString(s["coords"])
        conns = sorted(s["connectors"], key=lambda c: c[1])
        for (c1, a1), (c2, a2) in zip(conns, conns[1:]):
            if c1 == c2 or a2 <= a1:
                continue
            part = substring(line, a1, a2, normalized=True)
            coords = [[round(x, 7), round(y, 7)] for x, y in part.coords]
            if len(coords) < 2 or not (inside(*coords[0]) or inside(*coords[-1])):
                continue
            length = sum(math.dist(proj.xy(*p), proj.xy(*q)) for p, q in zip(coords, coords[1:]))
            edges.append({"u": c1, "v": c2, "coords": coords, "highway": s["class"], "lit": None,
                          "name": s.get("name"), "length_m": round(length, 2)})

    safe, activity = [], []
    for p in places:
        if not inside(p["lon"], p["lat"], 60):
            continue
        if p["basic_category"]:
            activity.append({"cat": p["basic_category"], "lat": p["lat"], "lon": p["lon"]})
        hit = SAFE.get(p["category"]) or SAFE.get(p["basic_category"])
        if not hit or (p["confidence"] or 0) < 0.5:
            continue
        nm = (p["name"] or "").lower().replace("İ", "i")
        if hit[0] == "hastane" and "hastane" not in nm and "hospital" not in nm:
            continue
        safe.append({"id": f"overture:{p['id']}", "kind": hit[0], "open_24_7": hit[1], "name": p["name"],
                     "opening_hours": None, "lat": p["lat"], "lon": p["lon"],
                     "source_tag": p["category"]})
    meta = {"source": "overture", "release": streets["meta"]["release"],
            "center": {"lat": PILOT["lat"], "lon": PILOT["lon"]}, "radius_m": R,
            "license": "ODbL 1.0 (© OpenStreetMap katkıcıları) + CDLA-Permissive-2.0 (Overture places)",
            "note": "OSM lit etiketi bu kaynakta yok; scripts/fetch_osm.py ile OSM'den yenileyin."}
    write_cache(edges, safe, activity, meta)
    print(f"{len(edges)} kenar, {len(safe)} güvenli nokta, {len(activity)} aktivite -> {PILOT_DIR}")


if __name__ == "__main__":
    main()
