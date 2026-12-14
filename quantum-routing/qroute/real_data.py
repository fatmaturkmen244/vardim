"""Gerçek semt verisinden (Overture Maps: OSM tabanlı sokaklar + işletmeler) yürüme grafı.

Gerçek olan:   sokak geometrisi ve bağlantıları, yol sınıfı, işletmelerin konumu ve kategorisi.
Vekil olan:    aydınlatma (yol sınıfından), kalabalık (çevredeki işletme yoğunluğundan),
               açılış saatleri (kategoriye göre varsayım; Overture saat verisi içermiyor).
Bu varsayımlar `ASSUMPTIONS` içinde ve çıktılarda açıkça yazılır.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import networkx as nx
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring

from .city_graph import edge_safety

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "istanbul-kadikoy-moda"

# Yol sınıfına göre aydınlatma vekili (0-1). Ana caddeler belediye aydınlatmalı,
# servis yolları / merdivenler / patikalar genelde loş varsayıldı.
LIGHTING_BY_CLASS = {
    "trunk": 0.90, "primary": 0.90, "secondary": 0.85, "tertiary": 0.80,
    "pedestrian": 0.75, "living_street": 0.60, "residential": 0.55, "unclassified": 0.50,
    "footway": 0.45, "cycleway": 0.45, "service": 0.40, "unknown": 0.40,
    "steps": 0.30, "path": 0.25,
}
BASE_CROWD_BY_CLASS = {
    "trunk": 0.50, "primary": 0.55, "secondary": 0.50, "tertiary": 0.40, "pedestrian": 0.45,
}
# Gece açık olma olasılığı yüksek işletmeler: gece kalabalık vekili için sayılır.
NIGHT_ACTIVE = {
    "restaurant", "bar", "cafe", "coffee_shop", "casual_eatery", "fast_food_restaurant",
    "dance_club", "music_venue", "hotel", "non_alcoholic_beverage_venue", "theatre_venue",
    "convenience_store", "pharmacy_and_drug_store", "hospital", "police_station",
}
# Güvenli nokta kategorileri -> (uygulamadaki tür, 7/24 açık varsayımı)
SAFE_CATEGORY = {
    "police_station": ("karakol", True),
    "hospital": ("hastane", True),
    "gas_station": ("petrol", True),
    "pharmacy": ("eczane", False),
    "convenience_store": ("market", False),
    "grocery_store": ("market", False),
    "supermarket": ("market", False),
}
POI_RADIUS_M = 25.0
SNAP_RADIUS_M = 60.0

ASSUMPTIONS = [
    "Sokak ağı ve işletme konumları gerçek: Overture Maps (OpenStreetMap tabanlı), sürüm {release}.",
    "Aydınlatma, yol sınıfından türetilen bir vekil değer (ana cadde 0.90, ara sokak 0.55, merdiven 0.30 ...).",
    "Kalabalık, sokağın 25 m çevresindeki gerçek işletme sayısından türetildi; gece yalnızca geç saate kadar açık olabilecek türler (bar, restoran, kafe, market, eczane ...) sayıldı.",
    "Açılış saatleri Overture'da yok: karakol ve adında \"hastane\" geçen yerler 7/24 (poliklinikler hariç), eczane ve market 08:00-22:00 varsayıldı (nöbetçi eczane verisi bağlı değil).",
]


class Projector:
    """Semt ölçeğinde yeterli eşdikdörtgen projeksiyon (metre)."""

    def __init__(self, lat0: float, lon0: float):
        self.lat0, self.lon0 = lat0, lon0
        self.kx = 111_320.0 * math.cos(math.radians(lat0))
        self.ky = 110_540.0

    def xy(self, lon: float, lat: float) -> tuple[float, float]:
        return (lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky

    def lonlat(self, x: float, y: float) -> tuple[float, float]:
        return self.lon0 + x / self.kx, self.lat0 + y / self.ky


def _is_open(open247: bool, hour: int) -> bool:
    return open247 or 8 <= hour < 22


def load_places(data_dir: Path = DATA_DIR) -> list[dict]:
    return json.loads((data_dir / "places.json").read_text(encoding="utf-8"))["places"]


def build_real_graph(hour: int = 23, data_dir: Path = DATA_DIR) -> nx.Graph:
    streets_doc = json.loads((data_dir / "streets.json").read_text(encoding="utf-8"))
    places = load_places(data_dir)
    minlon, minlat, maxlon, maxlat = streets_doc["meta"]["bbox"]
    proj = Projector((minlat + maxlat) / 2, (minlon + maxlon) / 2)

    # --- 1) Yol parçalarını bağlantı noktalarından bölerek kenar listesi çıkar
    node_pos: dict[str, tuple[float, float]] = {}
    raw_edges = []
    for s in streets_doc["streets"]:
        pts = [proj.xy(lon, lat) for lon, lat in s["coords"]]
        if len(pts) < 2:
            continue
        line = LineString(pts)
        conns = sorted(s["connectors"], key=lambda c: c[1])
        for cid, at in conns:
            if cid not in node_pos:
                p = line.interpolate(at, normalized=True)
                node_pos[cid] = (p.x, p.y)
        for (c1, a1), (c2, a2) in zip(conns, conns[1:]):
            if c1 == c2 or a2 <= a1:
                continue
            part = substring(line, a1, a2, normalized=True)
            if part.length < 0.5:
                continue
            raw_edges.append((c1, c2, part, s["class"], s.get("name")))

    # --- 2) Kalabalık vekili için işletme yoğunluğu
    place_pts = [Point(proj.xy(p["lon"], p["lat"])) for p in places]
    night_mask = [(p["basic_category"] in NIGHT_ACTIVE or p["category"] in NIGHT_ACTIVE) for p in places]
    tree = STRtree(place_pts)
    night = hour >= 21 or hour < 6

    g = nx.Graph(name="Kadıköy / Moda (gerçek veri)", hour=hour, projector=proj,
                 release=streets_doc["meta"]["release"])
    ids = {cid: i for i, cid in enumerate(node_pos)}
    for cid, (x, y) in node_pos.items():
        lon, lat = proj.lonlat(x, y)
        g.add_node(ids[cid], gers_id=cid, x=x, y=y, lat=lat, lon=lon,
                   name="", kind="kavsak", open_24_7=False, open_now=False)
    for c1, c2, part, cls, name in raw_edges:
        u, v = ids[c1], ids[c2]
        idx = tree.query(part, predicate="dwithin", distance=POI_RADIUS_M)
        n_pois = int(sum(1 for i in idx if (night_mask[i] or not night)))
        light = LIGHTING_BY_CLASS.get(cls, 0.4)
        crowd = min(1.0, BASE_CROWD_BY_CLASS.get(cls, 0.15) + n_pois / 10.0)
        geom = [list(reversed(proj.lonlat(x, y))) for x, y in part.coords]  # [lat, lon]
        if g.has_edge(u, v) and g.edges[u, v]["distance"] <= part.length:
            continue
        g.add_edge(u, v, distance=part.length, road_class=cls, street=name,
                   lighting=light, crowd=crowd, pois_nearby=n_pois,
                   safety=edge_safety(light, crowd, hour),
                   geom=geom, geom_from=u)

    # Yalnızca en büyük bağlı bileşen
    comp = max(nx.connected_components(g), key=len)
    g.remove_nodes_from([n for n in list(g) if n not in comp])

    # --- 3) Güvenli noktaları en yakın düğüme bağla
    node_list = list(g.nodes)
    node_tree = STRtree([Point(g.nodes[n]["x"], g.nodes[n]["y"]) for n in node_list])
    safe = []
    for p in places:
        info = SAFE_CATEGORY.get(p["category"]) or SAFE_CATEGORY.get(p["basic_category"])
        if not info or (p["confidence"] or 0) < 0.5:
            continue
        kind, open247 = info
        if kind == "hastane":
            # Overture "hospital" kategorisinde poliklinik / medikal mağaza da var:
            # yalnızca adında "hastane" geçenler 7/24 acil kabul eden yer sayılır.
            nm = (p["name"] or "").lower().replace("İ", "i")
            if "hastane" not in nm and "hospital" not in nm:
                continue
        pt = Point(proj.xy(p["lon"], p["lat"]))
        j = node_tree.nearest(pt)
        n = node_list[j]
        if pt.distance(node_tree.geometries[j]) > SNAP_RADIUS_M:
            continue
        nd = g.nodes[n]
        # Bir düğüme birden fazla nokta düşerse 7/24 olan / önce gelen kalır
        if nd["kind"] != "kavsak" and (nd["open_24_7"] or not open247):
            continue
        nd.update(name=p["name"] or kind, kind=kind, open_24_7=open247,
                  open_now=_is_open(open247, hour), place_id=p["id"],
                  poi_lat=p["lat"], poi_lon=p["lon"])
        safe.append(n)
    g.graph["safe_nodes"] = safe
    return g


def nearest_node(g: nx.Graph, lat: float, lon: float) -> int:
    x, y = g.graph["projector"].xy(lon, lat)
    return min(g.nodes, key=lambda n: (g.nodes[n]["x"] - x) ** 2 + (g.nodes[n]["y"] - y) ** 2)


def edge_geometry(g: nx.Graph, u: int, v: int) -> list[list[float]]:
    """u'dan v'ye yönlü [lat, lon] dizisi."""
    d = g.edges[u, v]
    return d["geom"] if d["geom_from"] == u else list(reversed(d["geom"]))


def path_geometry(g: nx.Graph, path: list[int]) -> list[list[float]]:
    out: list[list[float]] = []
    for u, v in zip(path, path[1:]):
        seg = edge_geometry(g, u, v)
        out.extend(seg if not out else seg[1:])
    return out
