"""Çevrimdışı altlık harita için Overture base katmanları: deniz, park/yeşil alan, meydan.

    python scripts/fetch_overture_base.py --release 2026-11-18.0
Çıktı: data/istanbul-kadikoy-moda/basemap.geojson (pilot çevresine kırpılmış, sadeleştirilmiş)
Lisans: Overture base = ODbL 1.0 (© OpenStreetMap katkıcıları)
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from overturemaps.core import record_batch_reader
from shapely import wkb
from shapely.geometry import box, mapping
from shapely.ops import unary_union

BBOX = (29.0160, 40.9770, 29.0400, 40.9960)
OUT = Path(__file__).resolve().parents[2] / "data" / "istanbul-kadikoy-moda" / "basemap.geojson"
GREEN = {("park", "park"), ("managed", "grass"), ("horticulture", "garden"), ("recreation", "playground"),
         ("recreation", "pitch"), ("cemetery", "cemetery"),
         ("agriculture", "meadow"), ("recreation", "track"), ("recreation", "stadium")}
PLAZA = {("pedestrian", "pedestrian"), ("pedestrian", "plaza")}


def rows(kind, release):
    r = record_batch_reader(kind, bbox=BBOX, release=release, stac=False)
    return r.read_all().to_pylist() if r is not None else []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", default="2026-11-18.0")
    a = ap.parse_args()
    clip = box(*BBOX)
    feats = []

    def add(kind, geom, name=None):
        g = geom.intersection(clip).simplify(0.00002, preserve_topology=True)
        if g.is_empty or g.area == 0:
            return
        feats.append({"type": "Feature", "geometry": mapping(g),
                      "properties": {"kind": kind, "name": name}})

    sea = []
    for w in rows("water", a.release):
        if w["subtype"] in ("ocean", "physical") or w["class"] in ("sea", "strait", "ocean"):
            sea.append(wkb.loads(w["geometry"]))
    if sea:
        add("sea", unary_union(sea))
    for lu in rows("land_use", a.release):
        key = (lu["subtype"], lu["class"])
        kind = "park" if key in GREEN else "plaza" if key in PLAZA else None
        if kind:
            add(kind, wkb.loads(lu["geometry"]), (lu.get("names") or {}).get("primary"))
    for ld in rows("land", a.release):
        if ld["subtype"] == "forest":
            add("park", wkb.loads(ld["geometry"]), (ld.get("names") or {}).get("primary"))
    for f in feats:
        def rnd(c):
            return [rnd(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 6), round(c[1], 6)]
        f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
    OUT.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False))
    print({k: sum(1 for f in feats if f["properties"]["kind"] == k) for k in ("sea", "park", "plaza")}, OUT)


if __name__ == "__main__":
    main()
