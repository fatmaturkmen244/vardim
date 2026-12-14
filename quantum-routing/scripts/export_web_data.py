"""Pilot grafını tarayıcı motoru (app/web/engine.js) için sıkıştırılmış JSON'a yazar
ve backend'siz çalışan tek dosyalık haritayı üretir.

    python scripts/export_web_data.py
Çıktı: app/web/pilot-data.json, app/web/standalone.html
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from qroute.pilot import PILOT, build_pilot_graph, load_meta  # noqa: E402
from qroute.real_data import DATA_DIR, Projector  # noqa: E402

# Mekan kategorileri (harita katmanı). Sıra JS tarafındaki CATS dizisiyle aynıdır.
CATS = ["karakol", "hastane", "eczane", "akaryakit", "market", "kafe", "yeme", "dukkan", "ofis", "park", "saglik", "diger"]
NIGHT_OPEN = {"karakol", "hastane", "akaryakit", "yeme"}  # varsayım: gece açık olma olasılığı yüksek


def categorize(p: dict) -> str:
    b, c, nm = p.get("basic_category") or "", p.get("category") or "", (p.get("name") or "").lower()
    if "police" in b or "police" in c:
        return "karakol"
    if b == "hospital" or c == "hospital":
        return "hastane" if ("hastane" in nm or "hospital" in nm) else "saglik"
    if "pharmacy" in b or c == "pharmacy":
        return "eczane"
    if "gas_station" in (b, c) or "fuel" in c:
        return "akaryakit"
    if b in ("food_and_beverage_store", "convenience_store") or c in ("grocery_store", "supermarket", "convenience_store"):
        return "market"
    if b in ("cafe", "coffee_shop") or c in ("cafe", "coffee_shop", "bakery", "tea_room"):
        return "kafe"
    if b in ("restaurant", "bar", "casual_eatery", "fast_food_restaurant", "dance_club", "music_venue") or "restaurant" in c or c in ("pub", "gastropub", "bar"):
        return "yeme"
    if b == "park" or c in ("park", "playground", "garden"):
        return "park"
    if "clinic" in b or "health" in b or "dental" in b or "diagnostics" in b:
        return "saglik"
    if b.endswith("_store") or b in ("shopping", "specialty_store") or c.endswith("_store") or c.endswith("_shop"):
        return "dukkan"
    if "office" in b or "service" in b or "attorney" in b or "law" in b:
        return "ofis"
    return "diger"

WEB = Path(__file__).resolve().parents[2] / "app" / "web"


def export() -> dict:
    gn, gd = build_pilot_graph(23), build_pilot_graph(14)
    assert list(gn.nodes) == list(gd.nodes), "gece/gündüz grafları aynı düğümleri içermeli"
    idx = {n: i for i, n in enumerate(gn.nodes)}
    nodes = [[round(gn.nodes[n]["lat"], 6), round(gn.nodes[n]["lon"], 6)] for n in gn.nodes]
    edges = []
    for u, v, d in gn.edges(data=True):
        a, b = (u, v) if d["geom_from"] == u else (v, u)
        edges.append({"u": idx[a], "v": idx[b], "d": round(d["distance"], 2),
                      "sn": round(d["safety"], 4), "sd": round(gd.edges[u, v]["safety"], 4),
                      "c": d["road_class"], "n": d.get("street"), "g": [[round(la, 6), round(lo, 6)] for la, lo in d["geom"]]})
    safe = [{"n": idx[n], "name": gn.nodes[n]["name"], "kind": gn.nodes[n]["kind"],
             "on": gn.nodes[n]["open_now"], "od": gd.nodes[n]["open_now"],
             "lat": round(gn.nodes[n].get("poi_lat", gn.nodes[n]["lat"]), 6),
             "lon": round(gn.nodes[n].get("poi_lon", gn.nodes[n]["lon"]), 6)} for n in gn.graph["safe_nodes"]]
    meta = load_meta()
    proj = Projector(PILOT["lat"], PILOT["lon"])
    places = []
    for p in json.loads((DATA_DIR / "places.json").read_text())["places"]:
        if not p.get("name") or (p.get("confidence") or 0) < 0.5:
            continue
        x, y = proj.xy(p["lon"], p["lat"])
        if (x * x + y * y) ** 0.5 > PILOT["radius_m"] + 150:
            continue
        cat = categorize(p)
        places.append([round(p["lat"], 6), round(p["lon"], 6), CATS.index(cat), p["name"], int(cat in NIGHT_OPEN)])
    basemap = json.loads((DATA_DIR / "basemap.geojson").read_text())
    bfile = DATA_DIR / "buildings.json"
    buildings = json.loads(bfile.read_text()) if bfile.exists() else []
    return {"places": places, "cats": CATS, "basemap": basemap, "buildings": buildings,"center": meta["center"], "pilot": PILOT, "source": meta["source"],
            "license": meta.get("license"), "nodes": nodes, "edges": edges, "safe": safe}


def main():
    data = export()
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (WEB / "pilot-data.json").write_text(payload)
    html = (WEB / "index.html").read_text()
    engine = (WEB / "engine.js").read_text()
    embed = ("<script>" + engine + "</script>\n<script>window.VARDIM_DATA=" +
             payload.replace("</", "<\\/") + ";</script>")
    html = html.replace('<script src="/web/engine.js"></script>', embed)
    offline = (WEB / "offline.js").read_text()
    html = html.replace('<script src="/web/offline.js"></script>', "<script>" + offline + "</script>")
    (WEB / "standalone.html").write_text(html)
    print(f"{len(data['nodes'])} düğüm, {len(data['edges'])} kenar, {len(data['safe'])} güvenli nokta")


if __name__ == "__main__":
    main()
