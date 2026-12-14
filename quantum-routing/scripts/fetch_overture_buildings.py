"""Çevrimdışı harita için bina/ev ayak izleri (Overture buildings, OSM tabanlı).

    python scripts/fetch_overture_buildings.py --release 2026-11-18.0
Çıktı: data/istanbul-kadikoy-moda/buildings.json  ([[ [lat,lon], ... ], ...] halkalar, 5 ondalık)
Lisans: Overture buildings = ODbL 1.0 (© OpenStreetMap katkıcıları) ve diğer açık kaynaklar
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from overturemaps.core import record_batch_reader
from shapely import wkb

from fetch_overture_base import BBOX

OUT = Path(__file__).resolve().parents[2] / "data" / "istanbul-kadikoy-moda" / "buildings.json"
CENTER, RADIUS_M = (40.9865, 29.0280), 1000  # pilot yarıçapı + 200 m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", default="2026-11-18.0")
    a = ap.parse_args()
    kx = 111320 * math.cos(math.radians(CENTER[0]))
    rings = []
    for batch in record_batch_reader("building", bbox=BBOX, release=a.release, stac=False):
        for row in batch.to_pylist():
            g = wkb.loads(row["geometry"])
            c = g.centroid
            if math.hypot((c.y - CENTER[0]) * 110540, (c.x - CENTER[1]) * kx) > RADIUS_M:
                continue
            for poly in getattr(g, "geoms", [g]):
                ext = poly.simplify(0.000006, preserve_topology=True).exterior
                pts = [[round(y, 5), round(x, 5)] for x, y in ext.coords[:-1]]
                if len(pts) >= 3:
                    rings.append(pts)
    OUT.write_text(json.dumps(rings, separators=(",", ":")))
    print(len(rings), "bina,", OUT.stat().st_size // 1024, "KB ->", OUT)


if __name__ == "__main__":
    main()
