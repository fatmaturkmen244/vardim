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
                      "c": d["road_class"], "g": [[round(la, 6), round(lo, 6)] for la, lo in d["geom"]]})
    safe = [{"n": idx[n], "name": gn.nodes[n]["name"], "kind": gn.nodes[n]["kind"],
             "on": gn.nodes[n]["open_now"], "od": gd.nodes[n]["open_now"],
             "lat": round(gn.nodes[n].get("poi_lat", gn.nodes[n]["lat"]), 6),
             "lon": round(gn.nodes[n].get("poi_lon", gn.nodes[n]["lon"]), 6)} for n in gn.graph["safe_nodes"]]
    meta = load_meta()
    return {"center": meta["center"], "pilot": PILOT, "source": meta["source"],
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
    (WEB / "standalone.html").write_text(html)
    print(f"{len(data['nodes'])} düğüm, {len(data['edges'])} kenar, {len(data['safe'])} güvenli nokta")


if __name__ == "__main__":
    main()
