"""Pilot bölgenin gerçek OSM yaya ağını ve güvenli noktalarını osmnx ile indirip önbelleğe yazar.

Kullanım (internet gerekir, bir kez çalıştırmak yeter):
    pip install osmnx
    python scripts/fetch_osm.py                       # Kadıköy / Moda, 800 m
    python scripts/fetch_osm.py --lat 41.04 --lon 29.00 --radius 800

Çıktı: data/pilot-kadikoy-moda/*.geojson + meta.json (kaynak: "osm").
Sonrasında backend ve testler internetsiz çalışır.
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import osmnx as ox  # noqa: E402

from qroute.pilot import PILOT, PILOT_DIR, osmnx_to_records, write_cache  # noqa: E402

FEATURE_TAGS = {
    "amenity": ["police", "hospital", "fuel", "pharmacy", "restaurant", "bar", "pub", "cafe",
                "fast_food", "nightclub", "taxi", "ferry_terminal"],
    "shop": True,
    "highway": ["bus_stop"],
    "public_transport": ["platform", "stop_position"],
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lat", type=float, default=PILOT["lat"])
    ap.add_argument("--lon", type=float, default=PILOT["lon"])
    ap.add_argument("--radius", type=int, default=PILOT["radius_m"])
    ap.add_argument("--out", type=Path, default=PILOT_DIR)
    a = ap.parse_args()
    ox.settings.useful_tags_way = list(set(ox.settings.useful_tags_way) | {"lit", "highway", "name"})
    center = (a.lat, a.lon)
    G = ox.graph_from_point(center, dist=a.radius, network_type="walk", simplify=True)
    feats = ox.features_from_point(center, tags=FEATURE_TAGS, dist=a.radius)
    edges, safe, activity = osmnx_to_records(G, feats)
    meta = {"source": "osm", "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "center": {"lat": a.lat, "lon": a.lon}, "radius_m": a.radius,
            "license": "ODbL 1.0, © OpenStreetMap katkıcıları", "tool": f"osmnx {ox.__version__}"}
    write_cache(edges, safe, activity, meta, a.out)
    print(f"{len(edges)} kenar, {len(safe)} güvenli nokta, {len(activity)} aktivite noktası -> {a.out}")


if __name__ == "__main__":
    main()
