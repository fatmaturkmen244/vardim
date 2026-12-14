"""Overture Maps'ten (OSM tabanlı sokaklar + işletmeler) bir semtin verisini indirip sıkıştırır.

Kullanım:
    pip install overturemaps pyarrow shapely
    python scripts/fetch_overture.py --release 2026-11-18.0 \
        --bbox 29.0200,40.9800,29.0360,40.9930 --out ../data/istanbul-kadikoy-moda

Çıktı (repoya girer, ~birkaç yüz KB):
    streets.json  yürünebilir yol parçaları: id, sınıf, geometri, bağlantı noktaları
    places.json   işletmeler: id, ad, kategori, konum

Lisans: Overture transportation = ODbL (OpenStreetMap katkıcıları),
        Overture places = CDLA-Permissive-2.0. Bkz. data/.../ATTRIBUTION.md
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from overturemaps.core import record_batch_reader
from shapely import wkb

WALKABLE = {
    "primary", "secondary", "tertiary", "residential", "living_street", "unclassified",
    "service", "pedestrian", "footway", "steps", "path", "cycleway", "unknown", "trunk",
}


def fetch(kind: str, bbox, release: str):
    # stac=False: STAC kataloğu yerine doğrudan S3 (overturemaps-us-west-2) taranır.
    return record_batch_reader(kind, bbox=bbox, release=release, stac=False).read_all().to_pylist()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", required=True)
    ap.add_argument("--bbox", required=True, help="minlon,minlat,maxlon,maxlat")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(","))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    streets = []
    for s in fetch("segment", bbox, a.release):
        if s["subtype"] != "road" or (s["class"] or "unknown") not in WALKABLE:
            continue
        geom = wkb.loads(s["geometry"])
        streets.append({
            "id": s["id"],
            "class": s["class"] or "unknown",
            "name": ((s.get("names") or {}).get("primary")),
            "coords": [[round(x, 6), round(y, 6)] for x, y in geom.coords],
            "connectors": [[c["connector_id"], round(c["at"], 6)] for c in (s["connectors"] or [])],
        })

    places = []
    for p in fetch("place", bbox, a.release):
        pt = wkb.loads(p["geometry"])
        places.append({
            "id": p["id"],
            "name": (p.get("names") or {}).get("primary"),
            "basic_category": p.get("basic_category"),
            "category": ((p.get("taxonomy") or {}).get("primary")),
            "confidence": round(p.get("confidence") or 0, 3),
            "lon": round(pt.x, 6),
            "lat": round(pt.y, 6),
        })

    meta = {"release": a.release, "bbox": bbox, "source": "Overture Maps Foundation"}
    (out / "streets.json").write_text(json.dumps({"meta": meta, "streets": streets}, ensure_ascii=False))
    (out / "places.json").write_text(json.dumps({"meta": meta, "places": places}, ensure_ascii=False))
    print(f"{len(streets)} yol parçası, {len(places)} işletme -> {out}")


if __name__ == "__main__":
    main()
