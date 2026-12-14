"""Klasik en kısa yol (Dijkstra) ile hibrit kuantum güvenli rotayı karşılaştırır.

Kullanım:  python benchmark.py [--no-qaoa] [--seeds 5]
Çıktı:     results/benchmark.md  ve  results/benchmark.json
"""
from __future__ import annotations

import argparse
import json
import platform
import warnings
from pathlib import Path

import qiskit
import qiskit_aer
import qiskit_optimization

from qroute import BlacklistEntry, build_sample_district, optimize_route

warnings.filterwarnings("ignore")
OUT = Path(__file__).parent / "results"

KAFE_X = BlacklistEntry(node_id=10, radius_m=120, label="Kafe X (failin işletmesi)")
FAIL_EVI = BlacklistEntry(x=200, y=320, radius_m=60, label="Failin evinin sokağı")

SCENARIOS = [
    dict(id="S1", title="Gece 23:00, Ev -> en yakın açık güvenli nokta, kara liste: Kafe X",
         hour=23, origin=0, blacklist=[KAFE_X]),
    dict(id="S2", title="Gece 23:00, kara liste: Kafe X + failin evinin sokağı",
         hour=23, origin=0, blacklist=[KAFE_X, FAIL_EVI]),
    dict(id="S3", title="Gündüz 14:00, market tercihli, kara liste: Kafe X",
         hour=14, origin=0, blacklist=[KAFE_X], preferred_types={"market"}),
    dict(id="S4", title="Gece 02:00, Park girişi -> Karakol, kara liste: Kafe X",
         hour=2, origin=3, target=11, blacklist=[KAFE_X]),
]


def run(no_qaoa: bool, seeds: int) -> dict:
    rows = []
    for sc in SCENARIOS:
        g = build_sample_district(sc["hour"])
        kw = dict(origin=sc["origin"], blacklist=sc["blacklist"], target=sc.get("target"),
                  preferred_types=sc.get("preferred_types"))
        exact = optimize_route(g, solver="exact", **kw)
        res = {"exact": exact,
               "simulated_annealing": optimize_route(g, solver="simulated_annealing", **kw)}
        qaoa_runs = []
        if not no_qaoa:
            for seed in range(seeds):
                r = optimize_route(g, solver="qaoa", solver_kwargs={"seed": seed}, **kw)
                qaoa_runs.append(r)
            res["qaoa"] = qaoa_runs[0]
        rows.append({"scenario": {k: v for k, v in sc.items() if k != "blacklist" and k != "preferred_types"},
                     "blacklist": [b.label for b in sc["blacklist"]],
                     "results": res,
                     "qaoa_runs": [{"seed": i, "energy": r["solver"]["qubo_energy"],
                                    "fallback": r["solver"]["fallback_used"],
                                    "optimal": r["solver"]["fallback_used"] is None and
                                    abs(r["solver"]["qubo_energy"] - exact["solver"]["qubo_energy"]) < 1e-6,
                                    "seconds": r["solver"]["seconds"]} for i, r in enumerate(qaoa_runs)]})
    return {"env": {"python": platform.python_version(), "qiskit": qiskit.__version__,
                    "qiskit_aer": qiskit_aer.__version__,
                    "qiskit_optimization": qiskit_optimization.__version__},
            "scenarios": rows}


def fmt_route(r: dict) -> str:
    return " → ".join(r["names"])


def to_markdown(data: dict) -> str:
    L = ["# Benchmark: Klasik en kısa yol vs. hibrit kuantum güvenli rota", "",
         f"Ortam: Python {data['env']['python']}, Qiskit {data['env']['qiskit']}, "
         f"Aer {data['env']['qiskit_aer']}, qiskit-optimization {data['env']['qiskit_optimization']}. "
         "QAOA, Aer simülatöründe çalışır (gerçek donanım değil).", "",
         "Güvenlik skoru: rotadaki sokakların mesafe ağırlıklı güvenlik ortalaması (0-100). "
         "Kara liste ihlali: yasak yarıçaptan geçen sokak + yasak düğüm sayısı.", ""]
    L += ["## Özet", "",
          "| Senaryo | Hedef | Klasik: mesafe / güvenlik / ihlal | Kuantum (QAOA): mesafe / güvenlik / ihlal | Ek mesafe | Kübit | QAOA optimum oranı | QAOA süre (sn) |",
          "|---|---|---|---|---|---|---|---|"]
    for row in data["scenarios"]:
        res = row["results"]
        q = res.get("qaoa", res["exact"])
        c, qr = q["classical_shortest_route"], q["quantum_route"]
        runs = row["qaoa_runs"]
        rate = f"{sum(r['optimal'] for r in runs)}/{len(runs)}" if runs else "-"
        secs = f"{sum(r['seconds'] for r in runs)/len(runs):.1f}" if runs else "-"
        extra = 100 * (qr["distance_m"] - c["distance_m"]) / c["distance_m"]
        L.append(f"| {row['scenario']['id']} | {q['target_safe_point']['name']} | "
                 f"{c['distance_m']:.0f} m / {c['safety_score']} / **{c['blacklist_violations']}** | "
                 f"{qr['distance_m']:.0f} m / {qr['safety_score']} / **{qr['blacklist_violations']}** | "
                 f"%{extra:+.1f} | {q['solver']['num_qubits']} | {rate} | {secs} |")
    L.append("")
    for row in data["scenarios"]:
        sc = row["scenario"]
        L += [f"## {sc['id']}: {sc['title']}", "",
              f"Kara liste: {', '.join(row['blacklist'])}", "",
              "| Çözücü | Rota | Mesafe | Güvenlik | İhlal | QUBO enerjisi | Yedek kullanıldı mı | Süre (sn) |",
              "|---|---|---|---|---|---|---|---|"]
        first = next(iter(row["results"].values()))
        c = first["classical_shortest_route"]
        L.append(f"| Klasik Dijkstra (en kısa) | {fmt_route(c)} | {c['distance_m']:.0f} m | {c['safety_score']} | "
                 f"{c['blacklist_violations']} | - | - | - |")
        for name, r in row["results"].items():
            q, s = r["quantum_route"], r["solver"]
            L.append(f"| {name} | {fmt_route(q)} | {q['distance_m']:.0f} m | {q['safety_score']} | "
                     f"{q['blacklist_violations']} | {s['qubo_energy']} | {s['fallback_used'] or 'hayır'} | {s['seconds']} |")
        L.append("")
    return "\n".join(L)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-qaoa", action="store_true")
    ap.add_argument("--seeds", type=int, default=5)
    a = ap.parse_args()
    data = run(a.no_qaoa, a.seeds)
    OUT.mkdir(exist_ok=True)
    (OUT / "benchmark.json").write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str))
    md = to_markdown(data)
    (OUT / "benchmark.md").write_text(md)
    print(md)
