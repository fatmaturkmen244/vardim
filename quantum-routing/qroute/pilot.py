"""Pilot bölge veri katmanı: gerçek yaya ağı + güvenli noktalar, GeoJSON önbelleği.

Pilot: Kadıköy / Moda, merkez 40.9865, 29.0280, yarıçap 800 m.

Önbellek (data/pilot-kadikoy-moda/):
    walk_edges.geojson   LineString'ler: u, v, highway, lit, name, length_m
    safe_points.geojson  Point'ler: kind (karakol/hastane/petrol/eczane/market), name, opening_hours
    activity.geojson     Point'ler: gece/gündüz kalabalık vekili (dükkân, restoran, durak ...)
    meta.json            kaynak ("osm" ya da "overture"), tarih, merkez, yarıçap

İki üretici aynı şemayı yazar:
    scripts/fetch_osm.py                 osmnx ile OpenStreetMap (lit, highway etiketleriyle) - önerilen
    scripts/build_pilot_from_overture.py OSM tabanlı Overture verisinden (lit etiketi yok) - yedek
Demo sırasında internet gerekmez: yükleyici yalnızca bu dosyaları okur.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import networkx as nx
from shapely import STRtree
from shapely.geometry import LineString, Point

from .city_graph import edge_safety
from .real_data import Projector

PILOT = {"name": "Kadıköy / Moda", "lat": 40.9865, "lon": 29.0280, "radius_m": 800}
PILOT_DIR = Path(__file__).resolve().parents[2] / "data" / "pilot-kadikoy-moda"

# OSM highway -> (aydınlatma vekili, kalabalık tabanı). `lit` etiketi varsa aydınlatmayı ezer.
HIGHWAY_PROFILE = {
    "trunk": (0.90, 0.50), "primary": (0.90, 0.55), "secondary": (0.85, 0.50),
    "tertiary": (0.80, 0.40), "pedestrian": (0.75, 0.45), "living_street": (0.60, 0.20),
    "residential": (0.55, 0.15), "unclassified": (0.50, 0.15), "service": (0.40, 0.10),
    "footway": (0.45, 0.15), "cycleway": (0.45, 0.10), "steps": (0.30, 0.05),
    "path": (0.25, 0.05), "track": (0.20, 0.05), "corridor": (0.50, 0.10),
}
LIT_VALUE = {"yes": 0.95, "24/7": 0.95, "automatic": 0.90, "limited": 0.60, "interval": 0.60,
             "sunset-sunrise": 0.95, "no": 0.10, "disused": 0.10}
# OSM etiketinden güvenli nokta türü ve 7/24 varsayımı
SAFE_TAGS = {
    ("amenity", "police"): ("karakol", True),
    ("amenity", "hospital"): ("hastane", True),
    ("amenity", "fuel"): ("petrol", True),
    ("amenity", "pharmacy"): ("eczane", False),
    ("shop", "supermarket"): ("market", False),
    ("shop", "convenience"): ("market", False),
}
# Tehlike anında yardım istenebilecek, içinde insan olan açık işletmeler de hedef olabilir.
# Overture (places.json, adlı) kategorisi -> (tür, 7/24). Hastane/karakol zorunlu değil.
EXTRA_SAFE = {
    "cafe": ("kafe", False), "coffee_shop": ("kafe", False), "bakery": ("kafe", False),
    "tea_room": ("kafe", False),
    "restaurant": ("restoran", False), "turkish_restaurant": ("restoran", False),
    "casual_eatery": ("restoran", False), "fast_food_restaurant": ("restoran", False),
    "hotel": ("otel", True), "lodging": ("otel", True),
}
# Açılış saati verisi yoksa varsayılan saatler [açılış, kapanış)
OPEN_HOURS = {"kafe": (8, 24), "restoran": (10, 24)}
NIGHT_ACTIVITY = {"restaurant", "bar", "pub", "cafe", "fast_food", "nightclub", "bus_stop",
                  "convenience", "pharmacy", "hospital", "police", "fuel", "hotel", "ferry_terminal",
                  "taxi", "casual_eatery", "coffee_shop", "dance_club", "music_venue"}
ACTIVITY_RADIUS_M = 25.0


def first(v):
    """osmnx bazen birleşik kenarlarda liste döndürür: ilk değeri al."""
    if isinstance(v, (list, tuple)):
        return v[0] if v else None
    if isinstance(v, float) and math.isnan(v):
        return None
    return v


def is_open(kind: str, open247: bool, hour: int, opening_hours: str | None = None) -> bool:
    if open247 or (opening_hours or "").strip() == "24/7":
        return True
    a, b = OPEN_HOURS.get(kind, (8, 22))
    return a <= hour < b


def extra_safe_points(proj: "Projector", radius_m: float) -> list[dict]:
    """places.json'daki adlı kafe/restoran/otelleri güvenli nokta özelliğine çevirir."""
    from .real_data import DATA_DIR, load_places
    if not (DATA_DIR / "places.json").exists():
        return []
    out = []
    for p in load_places(DATA_DIR):
        info = EXTRA_SAFE.get(p.get("category")) or EXTRA_SAFE.get(p.get("basic_category"))
        if not info or not p.get("name") or (p.get("confidence") or 0) < 0.5:
            continue
        if info[0] == "otel" and "apart" in p["name"].lower():
            continue  # kiralık daire: resepsiyon yok
        x, y = proj.xy(p["lon"], p["lat"])
        if (x * x + y * y) ** 0.5 > radius_m:
            continue
        out.append({"geometry": {"coordinates": [p["lon"], p["lat"]]},
                    "properties": {"id": p.get("id"), "kind": info[0], "name": p["name"],
                                   "open_24_7": info[1], "opening_hours": None, "extra": True}})
    # 7/24 açık oteller düğümü önce alsın (gece de hedef olabilsinler)
    return sorted(out, key=lambda f: not f["properties"]["open_24_7"])


# ----------------------------------------------------------------- önbellek yazma

def write_cache(edges: list[dict], safe: list[dict], activity: list[dict], meta: dict,
                out: Path = PILOT_DIR) -> None:
    out.mkdir(parents=True, exist_ok=True)

    def fc(feats):
        return {"type": "FeatureCollection", "features": feats}

    (out / "walk_edges.geojson").write_text(json.dumps(fc([
        {"type": "Feature", "geometry": {"type": "LineString", "coordinates": e["coords"]},
         "properties": {k: e.get(k) for k in ("u", "v", "highway", "lit", "name", "length_m")}}
        for e in edges]), ensure_ascii=False))
    (out / "safe_points.geojson").write_text(json.dumps(fc([
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
         "properties": {k: p.get(k) for k in ("id", "kind", "name", "open_24_7", "opening_hours", "source_tag")}}
        for p in safe]), ensure_ascii=False, indent=0))
    (out / "activity.geojson").write_text(json.dumps(fc([
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [a["lon"], a["lat"]]},
         "properties": {"cat": a["cat"]}} for a in activity]), ensure_ascii=False))
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))


def osmnx_to_records(G, features) -> tuple[list[dict], list[dict], list[dict]]:
    """osmnx grafı (MultiDiGraph) + features GeoDataFrame -> önbellek kayıtları.

    Ağ bağımlılığı yok; testte sahte bir osmnx çıktısıyla doğrulanır.
    """
    edges, seen = [], set()
    for u, v, k, d in G.edges(keys=True, data=True):
        key = (min(u, v), max(u, v), k)
        if key in seen:
            continue
        seen.add(key)
        geom = d.get("geometry")
        if geom is not None:
            coords = [[round(x, 7), round(y, 7)] for x, y in geom.coords]
        else:
            coords = [[round(G.nodes[u]["x"], 7), round(G.nodes[u]["y"], 7)],
                      [round(G.nodes[v]["x"], 7), round(G.nodes[v]["y"], 7)]]
        edges.append({"u": str(u), "v": str(v), "coords": coords,
                      "highway": first(d.get("highway")), "lit": first(d.get("lit")),
                      "name": first(d.get("name")), "length_m": round(float(first(d.get("length")) or 0), 2)})
    safe, activity = [], []
    if features is not None and len(features):
        for idx, row in features.iterrows():
            geom = row.geometry
            pt = geom if geom.geom_type == "Point" else geom.representative_point()
            tags = {k: first(row.get(k)) for k in ("amenity", "shop", "highway", "public_transport")
                    if k in row.index}
            hit = next((SAFE_TAGS[(k, v)] for k, v in tags.items() if (k, v) in SAFE_TAGS), None)
            if hit:
                safe.append({"id": f"osm:{idx[0]}/{idx[1]}" if isinstance(idx, tuple) else str(idx),
                             "kind": hit[0], "open_24_7": hit[1],
                             "name": first(row.get("name")) if "name" in row.index else None,
                             "opening_hours": first(row.get("opening_hours")) if "opening_hours" in row.index else None,
                             "lat": round(pt.y, 7), "lon": round(pt.x, 7),
                             "source_tag": next(f"{k}={v}" for k, v in tags.items() if (k, v) in SAFE_TAGS)})
            cat = tags.get("amenity") or tags.get("shop") or tags.get("highway") or tags.get("public_transport")
            if cat:
                activity.append({"cat": cat, "lat": round(pt.y, 7), "lon": round(pt.x, 7)})
    return edges, safe, activity


# ----------------------------------------------------------------- önbellekten graf

def load_meta(data_dir: Path = PILOT_DIR) -> dict:
    return json.loads((data_dir / "meta.json").read_text(encoding="utf-8"))


def build_pilot_graph(hour: int = 23, data_dir: Path = PILOT_DIR, extra_safe: bool | None = None) -> nx.Graph:
    meta = load_meta(data_dir)
    feats = json.loads((data_dir / "walk_edges.geojson").read_text(encoding="utf-8"))["features"]
    safe = json.loads((data_dir / "safe_points.geojson").read_text(encoding="utf-8"))["features"]
    act = json.loads((data_dir / "activity.geojson").read_text(encoding="utf-8"))["features"]
    proj = Projector(meta["center"]["lat"], meta["center"]["lon"])
    night = hour >= 21 or hour < 6
    if extra_safe if extra_safe is not None else data_dir == PILOT_DIR:
        # Önce OSM güvenli noktaları (karakol, hastane, eczane, market) düğümlere bağlanır,
        # boş kalan düğümlere kafe/restoran/otel eklenir.
        safe = safe + extra_safe_points(proj, PILOT["radius_m"] + 150)

    act_pts = [Point(proj.xy(*f["geometry"]["coordinates"])) for f in act
               if not night or f["properties"]["cat"] in NIGHT_ACTIVITY]
    tree = STRtree(act_pts) if act_pts else None

    g = nx.Graph(name=f"{PILOT['name']} ({meta['source']})", hour=hour, projector=proj,
                 source=meta["source"], release=meta.get("release") or meta.get("fetched_at"))
    ids: dict[str, int] = {}

    def node(key: str, lon: float, lat: float) -> int:
        if key not in ids:
            ids[key] = len(ids)
            x, y = proj.xy(lon, lat)
            g.add_node(ids[key], osm_id=key, x=x, y=y, lat=lat, lon=lon,
                       name="", kind="kavsak", open_24_7=False, open_now=False)
        return ids[key]

    lit_known = 0
    for f in feats:
        p, coords = f["properties"], f["geometry"]["coordinates"]
        if len(coords) < 2:
            continue
        u = node(p["u"], *coords[0])
        v = node(p["v"], *coords[-1])
        if u == v:
            continue
        xy = [proj.xy(lon, lat) for lon, lat in coords]
        line = LineString(xy)
        hw = p.get("highway") or "unclassified"
        light, base_crowd = HIGHWAY_PROFILE.get(hw, (0.45, 0.10))
        lit = (p.get("lit") or "").lower() or None
        if lit in LIT_VALUE:
            light = LIT_VALUE[lit]
            lit_known += 1
        n_act = len(tree.query(line, predicate="dwithin", distance=ACTIVITY_RADIUS_M)) if tree else 0
        crowd = min(1.0, base_crowd + n_act / 10.0)
        if g.has_edge(u, v) and g.edges[u, v]["distance"] <= line.length:
            continue
        g.add_edge(u, v, distance=line.length, road_class=hw, street=p.get("name"), lit=lit,
                   lighting=light, crowd=crowd, pois_nearby=n_act,
                   safety=edge_safety(light, crowd, hour),
                   geom=[[lat, lon] for lon, lat in coords], geom_from=u)

    comp = max(nx.connected_components(g), key=len)
    g.remove_nodes_from([n for n in list(g) if n not in comp])

    node_list = list(g.nodes)
    ntree = STRtree([Point(g.nodes[n]["x"], g.nodes[n]["y"]) for n in node_list])
    safe_nodes = []
    for f in safe:
        p = f["properties"]
        lon, lat = f["geometry"]["coordinates"]
        pt = Point(proj.xy(lon, lat))
        j = ntree.nearest(pt)
        if pt.distance(ntree.geometries[j]) > 60:
            continue
        n = node_list[j]
        nd = g.nodes[n]
        if nd["kind"] != "kavsak" and (p.get("extra") or nd["open_24_7"] or not p["open_24_7"]):
            continue
        if nd["kind"] == "kavsak":
            safe_nodes.append(n)
        nd.update(kind=p["kind"], name=p.get("name") or p["kind"], open_24_7=bool(p["open_24_7"]),
                  open_now=is_open(p["kind"], bool(p["open_24_7"]), hour, p.get("opening_hours")),
                  place_id=p.get("id"), poi_lat=lat, poi_lon=lon)
    g.graph["safe_nodes"] = safe_nodes
    g.graph["lit_tag_share"] = round(lit_known / max(1, len(feats)), 3)
    return g
