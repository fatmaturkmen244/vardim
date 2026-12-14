"""Gerçek İstanbul verisiyle (Kadıköy / Moda) kuantum güvenli rota demosu.

Kullanım:  python real_demo.py [--seeds 3] [--no-qaoa]
Çıktı:     results/real_demo.md, results/real_demo.json, results/real_map.html
"""
from __future__ import annotations

import argparse
import json
import math
import warnings
from pathlib import Path

from shapely import STRtree
from shapely.geometry import LineString, Point

from qroute import BlacklistEntry, optimize_route
from qroute.real_data import ASSUMPTIONS, build_real_graph, load_places, nearest_node, path_geometry

warnings.filterwarnings("ignore")
HERE = Path(__file__).parent
OUT = HERE / "results"
HOUR = 23

# Başlangıç noktaları gerçek sokaklarda; hedef, o an açık en uygun güvenli noktadır.
SCENARIOS = [
    dict(id="R1", title="Moda iç sokaklar → en yakın açık güvenli nokta", lat=40.9842, lon=29.0262, blacklist=0),
    dict(id="R2", title="Aynı başlangıç, güvenli rotadaki bir işletme kara listede", lat=40.9842, lon=29.0262, blacklist=1, on="quantum"),
    dict(id="R3", title="Moda Caddesi güneyi → en yakın açık güvenli nokta, kara liste", lat=40.9830, lon=29.0300, blacklist=1),
    dict(id="R4", title="Yeldeğirmeni → en yakın açık güvenli nokta, iki işletme kara listede", lat=40.9905, lon=29.0230, blacklist=2),
]
BLACKLIST_CATS = {"bar", "cafe", "coffee_shop", "restaurant", "casual_eatery", "fast_food_restaurant", "dance_club"}
BLACKLIST_RADIUS_M = 70.0
CAT_TR = {"bar": "bar", "cafe": "kafe", "coffee_shop": "kahveci", "restaurant": "restoran",
          "casual_eatery": "lokanta", "fast_food_restaurant": "fast food", "dance_club": "gece kulübü"}
# Gerçek graf daha büyük kübit sayısı verdiği için daha derin devre + daha çok örnek.
QAOA_KW = {"reps": 3, "shots": 8192}


def pick_blacklist(g, path, places, k, avoid_nodes):
    """Demo için: klasik en kısa rotanın üstündeki GERÇEK bir işletme konumunu kara listeye al.

    İşletmenin adı çıktılarda gösterilmez; yalnızca konumu ve kategorisi kullanılır.
    """
    proj = g.graph["projector"]
    line = LineString([(g.nodes[n]["x"], g.nodes[n]["y"]) for n in path])
    pts, meta = [], []
    for p in places:
        if p["basic_category"] in BLACKLIST_CATS and (p["confidence"] or 0) >= 0.6:
            x, y = proj.xy(p["lon"], p["lat"])
            pts.append(Point(x, y)); meta.append(p)
    tree = STRtree(pts)
    cands = [i for i in tree.query(line, predicate="dwithin", distance=15)]
    chosen = []
    for frac in ([0.5] if k == 1 else [0.35, 0.7])[:k]:
        target_pt = line.interpolate(frac, normalized=True)
        ok = [i for i in cands
              if all(pts[i].distance(Point(g.nodes[n]["x"], g.nodes[n]["y"])) > BLACKLIST_RADIUS_M + 40 for n in avoid_nodes)
              and all(pts[i].distance(pts[j]) > 2 * BLACKLIST_RADIUS_M for j in chosen)]
        if ok:
            chosen.append(min(ok, key=lambda i: pts[i].distance(target_pt)))
    return [BlacklistEntry(x=pts[i].x, y=pts[i].y, radius_m=BLACKLIST_RADIUS_M,
                           label=f"Kara listedeki işletme ({CAT_TR.get(meta[i]['basic_category'], 'işletme')})")
            for i in chosen], [meta[i] for i in chosen]


def street_names(g, path):
    out = []
    for u, v in zip(path, path[1:]):
        nm = g.edges[u, v].get("street")
        if nm and (not out or out[-1] != nm):
            out.append(nm)
    return out


def run(seeds: int, no_qaoa: bool) -> dict:
    g = build_real_graph(HOUR)
    places = load_places()
    proj = g.graph["projector"]
    rows = []
    for sc in SCENARIOS:
        origin = nearest_node(g, sc["lat"], sc["lon"])
        base = optimize_route(g, origin, [], solver="exact")
        target = base["target_safe_point"]["node_id"]
        bl, bl_meta = ([], [])
        if sc["blacklist"]:
            on = "quantum_route" if sc.get("on") == "quantum" else "classical_shortest_route"
            bl, bl_meta = pick_blacklist(g, base[on]["node_ids"], places,
                                         sc["blacklist"], [origin, target])
        kw = dict(origin=origin, blacklist=bl, target=target)
        res = {"exact": optimize_route(g, solver="exact", **kw),
               "simulated_annealing": optimize_route(g, solver="simulated_annealing", **kw)}
        qaoa_runs = []
        if not no_qaoa:
            qaoa_runs = [optimize_route(g, solver="qaoa", solver_kwargs={"seed": s, **QAOA_KW}, **kw) for s in range(seeds)]
            res["qaoa"] = qaoa_runs[0]
        ex_e = res["exact"]["solver"]["qubo_energy"]
        main = res.get("qaoa", res["exact"])
        q, c = main["quantum_route"], main["classical_shortest_route"]
        rows.append({
            "id": sc["id"], "title": sc["title"],
            "origin": {"node": origin, "lat": g.nodes[origin]["lat"], "lon": g.nodes[origin]["lon"]},
            "target": main["target_safe_point"],
            "blacklist": [{"label": b.label, "radius_m": b.radius_m,
                           "lat": m["lat"], "lon": m["lon"]} for b, m in zip(bl, bl_meta)],
            "results": {k: {"route": v["quantum_route"], "solver": v["solver"]} for k, v in res.items()},
            "classical": c,
            "quantum": q,
            "quantum_streets": street_names(g, q["node_ids"]),
            "classical_streets": street_names(g, c["node_ids"]),
            "quantum_geom": path_geometry(g, q["node_ids"]),
            "classical_geom": path_geometry(g, c["node_ids"]),
            "qaoa_runs": [{"seed": i, "energy": r["solver"]["qubo_energy"],
                           "optimal": r["solver"]["fallback_used"] is None and abs(r["solver"]["qubo_energy"] - ex_e) < 1e-6,
                           "fallback": r["solver"]["fallback_used"], "seconds": r["solver"]["seconds"]}
                          for i, r in enumerate(qaoa_runs)],
            "solver": main["solver"],
        })
    # Harita için tüm sokaklar
    streets = [{"c": d["road_class"], "g": [[round(a, 6), round(b, 6)] for a, b in d["geom"]]}
               for _, _, d in g.edges(data=True)]
    safe = [{"name": g.nodes[n]["name"], "kind": g.nodes[n]["kind"], "open": g.nodes[n]["open_now"],
             "lat": g.nodes[n]["lat"], "lon": g.nodes[n]["lon"]} for n in g.graph["safe_nodes"]]
    lon0, lat0 = proj.lon0, proj.lat0
    return {"hour": HOUR, "release": g.graph["release"],
            "graph": {"nodes": g.number_of_nodes(), "edges": g.number_of_edges(), "places": len(places)},
            "assumptions": [a.format(release=g.graph["release"]) for a in ASSUMPTIONS],
            "scenarios": rows, "streets": streets, "safe_points": safe,
            "center": {"lat": lat0, "lon": lon0}}


def to_markdown(d: dict) -> str:
    L = ["# Gerçek veri demosu: Kadıköy / Moda, saat 23:00", "",
         f"Graf: {d['graph']['nodes']} kavşak, {d['graph']['edges']} sokak parçası, {d['graph']['places']} işletme. "
         "QAOA, Qiskit Aer simülatöründe çalışır.", "", "## Varsayımlar", ""]
    L += [f"- {a}" for a in d["assumptions"]]
    L += ["- Kara listedeki işletmeler, etkiyi göstermek için rota üstündeki (R2 dışında klasik en kısa rota, R2'de güvenli rota) gerçek bir işletmenin konumundan seçildi. Adları gösterilmez.", "",
          "## Özet", "",
          "| Senaryo | Hedef | Klasik: mesafe / güvenlik / kara listede yürünen | Kuantum: mesafe / güvenlik / kara listede yürünen | Kübit (koridor → indirgenmiş) | QAOA optimum |",
          "|---|---|---|---|---|---|"]
    for r in d["scenarios"]:
        c, q, s = r["classical"], r["quantum"], r["solver"]
        runs = r["qaoa_runs"]
        rate = f"{sum(x['optimal'] for x in runs)}/{len(runs)}" if runs else "-"
        L.append(f"| {r['id']} | {r['target']['name']} | {c['distance_m']:.0f} m / {c['safety_score']} / **{c['blacklist_distance_m']:.0f} m** | "
                 f"{q['distance_m']:.0f} m / {q['safety_score']} / **{q['blacklist_distance_m']:.0f} m** | "
                 f"{s['num_qubits']} ({s['corridor_edges']} → {s['reduced_edges']} kenar) | {rate} |")
    L.append("")
    for r in d["scenarios"]:
        L += [f"## {r['id']}: {r['title']}", "",
              f"- Klasik en kısa: {' → '.join(r['classical_streets']) or '-'}",
              f"- Kuantum güvenli: {' → '.join(r['quantum_streets']) or '-'}",
              f"- Kara liste: {', '.join(b['label'] for b in r['blacklist']) or 'yok'}", "",
              "| Çözücü | Mesafe | Güvenlik | En riskli sokak | Kara listede yürünen | QUBO enerjisi | Yedek | Süre (sn) |",
              "|---|---|---|---|---|---|---|---|"]
        c = r["classical"]
        L.append(f"| Klasik Dijkstra | {c['distance_m']:.0f} m | {c['safety_score']} | {c['min_edge_safety']} | {c['blacklist_distance_m']:.0f} m | - | - | - |")
        for name, v in r["results"].items():
            q, s = v["route"], v["solver"]
            L.append(f"| {name} | {q['distance_m']:.0f} m | {q['safety_score']} | {q['min_edge_safety']} | {q['blacklist_distance_m']:.0f} m | "
                     f"{s['qubo_energy']} | {s['fallback_used'] or 'hayır'} | {s['seconds']} |")
        L.append("")
    return "\n".join(L)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--no-qaoa", action="store_true")
    a = ap.parse_args()
    data = run(a.seeds, a.no_qaoa)
    OUT.mkdir(exist_ok=True)
    slim = {k: v for k, v in data.items() if k not in ("streets", "safe_points")}
    (OUT / "real_demo.json").write_text(json.dumps(slim, ensure_ascii=False, indent=1, default=str))
    (OUT / "real_demo.md").write_text(to_markdown(data))
    tpl = (HERE / "scripts" / "map_template.html").read_text()
    payload = json.dumps(data, ensure_ascii=False, default=str, separators=(",", ":")).replace("</", "<\\/")
    (OUT / "real_map.html").write_text(tpl.replace("/*__DATA__*/null", payload))
    print(to_markdown(data))
