"""Güvenli rota problemini QUBO olarak kurar.

Değişkenler
-----------
x_e  : koridordaki her sokak (kenar) e için 1 = rotada.
y_v  : başlangıç/hedef dışındaki her düğüm için yardımcı (slack) bit.

Kısıtlar (QuadraticProgramToQubo ile ceza terimine çevrilir)
-------------------------------------------------------------
deg(s) = 1, deg(t) = 1, deg(v) - 2*y_v = 0  -> s'den t'ye tek bir basit yol.

Amaç
----
sum_e c_e * x_e  +  P_hard * sum_{e yasaklı} x_e
c_e = (mesafe/100) * (1 + λ * (1 - güvenlik_e))

P_hard koridordaki tüm sokak maliyetlerinin toplamından büyük seçilir; böylece kara listedeki
tek bir sokağı kullanan HİÇBİR çözüm, yasak sokak kullanmayan herhangi bir
geçerli çözümden daha iyi olamaz (hard constraint).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from itertools import islice

import networkx as nx
from qiskit_optimization import QuadraticProgram
from qiskit_optimization.converters import QuadraticProgramToQubo


def edge_cost(data: dict, safety_weight: float) -> float:
    return (data["distance"] / 100.0) * (1.0 + safety_weight * (1.0 - data["safety"]))


def _var(u: int, v: int) -> str:
    a, b = sorted((u, v))
    return f"x_{a}_{b}"


@dataclass
class RouteQubo:
    program: QuadraticProgram           # kısıtlı orijinal model
    qubo: QuadraticProgram              # kısıtsız QUBO
    converter: QuadraticProgramToQubo
    edge_vars: dict[str, tuple[int, int]] = field(default_factory=dict)
    source: int = 0
    target: int = 0
    hard_penalty: float = 0.0
    banned_vars: set[str] = field(default_factory=set)

    @property
    def num_qubits(self) -> int:
        return self.qubo.get_num_vars()


def build_corridor(
    g: nx.Graph,
    s: int,
    t: int,
    safety_weight: float,
    k: int = 2,
    banned_edges: set[frozenset] | None = None,
    banned_nodes: set[int] | None = None,
) -> nx.Graph:
    """Klasik ön işleme: aday yolların birleşimi (kübit sayısını şehir yerine koridorla sınırlar).

    - Mesafeye ve riske göre en iyi k yol, kara liste BİLEREK yok sayılarak eklenir:
      yasak sokaklardan kaçınmak QUBO'nun işidir (en kısa yollar çoğu zaman yasaklıdır).
    - Kara listeden arındırılmış graftaki en iyi yol da eklenir; böylece koridorda
      en az bir ihlalsiz çözüm bulunması garanti olur.
    """
    def add_paths(graph: nx.Graph, wkey: str, kk: int = k):
        try:
            for path in islice(nx.shortest_simple_paths(graph, s, t, weight=wkey), kk):
                nx.add_path(h, path)
        except nx.NetworkXNoPath:
            pass

    work = g.copy()
    for _, _, d in work.edges(data=True):
        d["_w_risk"] = edge_cost(d, safety_weight)
    h = nx.Graph()
    add_paths(work, "distance")
    add_paths(work, "_w_risk")
    if banned_edges or banned_nodes:
        clean = work.copy()
        clean.remove_edges_from([tuple(e) for e in (banned_edges or ())])
        clean.remove_nodes_from([n for n in (banned_nodes or ()) if n not in (s, t)])
        add_paths(clean, "_w_risk", 1)
    for u, v in h.edges:
        h.edges[u, v].update(g.edges[u, v])
    for n in h.nodes:
        h.nodes[n].update(g.nodes[n])
    return h


def contract_corridor(
    h: nx.Graph,
    s: int,
    t: int,
    banned_edges: set[frozenset],
    banned_nodes: set[int],
    safety_weight: float,
) -> nx.Graph:
    """Derecesi 2 olan ara düğümleri (seçim yapılmayan zincirleri) tek kenara indirger.

    Gerçek sokak grafında iki kavşak arasında onlarca küçük parça olabilir; ama rota
    yalnızca yolların ayrıldığı/birleştiği noktalarda "karar" verir. İndirgenmiş
    grafta her kenar bir zinciri temsil eder (`chain`), maliyeti ve kara liste durumu
    zincirin toplamıdır. Bu, çözümü değiştirmeyen kesin bir indirgemedir ve kübit
    sayısını genellikle 5-10 kat azaltır.
    """
    keep = {s, t} | {n for n in h if h.degree[n] != 2}
    chains: dict[tuple, list[int]] = {}
    for a in keep:
        for nb in h.neighbors(a):
            chain, prev, cur = [a], a, nb
            while cur not in keep:
                chain.append(cur)
                nxt = [x for x in h.neighbors(cur) if x != prev]
                prev, cur = cur, nxt[0]
            chain.append(cur)
            if chain[0] == chain[-1]:
                continue  # döngü: basit yolda kullanılamaz
            key = tuple(chain) if chain[0] < chain[-1] else tuple(reversed(chain))
            chains[key] = list(key)

    r = nx.Graph()
    for n in keep:
        r.add_node(n, **h.nodes[n])

    def add_chain(chain: list[int]):
        es = list(zip(chain, chain[1:]))
        dist = sum(h.edges[e]["distance"] for e in es)
        r.add_edge(
            chain[0], chain[-1],
            distance=dist,
            safety=(sum(h.edges[e]["distance"] * h.edges[e]["safety"] for e in es) / dist) if dist else 1.0,
            _cost=sum(h.edges[e].get("_cost_override", edge_cost(h.edges[e], safety_weight)) for e in es),
            _banned=any(frozenset(e) in banned_edges for e in es)
            or any(n in banned_nodes for n in chain[1:-1]),
            chain=chain,
        )

    # Önce kısa zincirler: paralel zincir çıkarsa uzun olan ortadan bölünür.
    for chain in sorted(chains.values(), key=len):
        a, b = chain[0], chain[-1]
        if not r.has_edge(a, b):
            add_chain(chain)
        else:
            m = len(chain) // 2
            r.add_node(chain[m], **h.nodes[chain[m]])
            add_chain(chain[: m + 1])
            add_chain(chain[m:])
    return r


def expand_path(reduced: nx.Graph, path: list[int]) -> list[int]:
    """İndirgenmiş graftaki yolu gerçek düğüm dizisine açar."""
    if not reduced.number_of_edges() or "chain" not in next(iter(reduced.edges.values())):
        return path
    out = [path[0]]
    for a, b in zip(path, path[1:]):
        ch = reduced.edges[a, b]["chain"]
        ch = ch if ch[0] == a else list(reversed(ch))
        out.extend(ch[1:])
    return out


def build_route_qubo(
    corridor: nx.Graph,
    s: int,
    t: int,
    banned_edges: set[frozenset],
    banned_nodes: set[int],
    safety_weight: float = 3.0,
    constraint_penalty: float | None = None,
) -> RouteQubo:
    qp = QuadraticProgram(name="guvenli_rota")
    edge_vars: dict[str, tuple[int, int]] = {}
    for u, v in corridor.edges:
        name = _var(u, v)
        qp.binary_var(name)
        edge_vars[name] = (u, v)

    costs = {n: corridor.edges[uv].get("_cost", edge_cost(corridor.edges[uv], safety_weight))
             for n, uv in edge_vars.items()}
    # Herhangi bir geçerli yolun maliyeti <= tüm koridor maliyetlerinin toplamı.
    # Bu yüzden toplam + 1 cezası, yasak tek bir sokağı bile asla "kârlı" yapmaz;
    # gereğinden büyük ceza ise QAOA enerji manzarasını düzleştirip başarısını düşürür.
    hard_penalty = sum(costs.values()) + 1.0
    if constraint_penalty is None:
        constraint_penalty = hard_penalty

    banned_vars = set()
    for name, (u, v) in edge_vars.items():
        if (corridor.edges[u, v].get("_banned") or frozenset((u, v)) in banned_edges
                or (u in banned_nodes and u != s) or (v in banned_nodes and v != s)):
            banned_vars.add(name)

    linear = {n: c + (hard_penalty if n in banned_vars else 0.0) for n, c in costs.items()}
    qp.minimize(linear=linear)

    for node in corridor.nodes:
        incident = {_var(node, nb): 1 for nb in corridor.neighbors(node)}
        if node in (s, t):
            qp.linear_constraint(incident, "==", 1, name=f"deg_{node}")
        else:
            qp.binary_var(f"y_{node}")
            qp.linear_constraint({**incident, f"y_{node}": -2}, "==", 0, name=f"deg_{node}")

    conv = QuadraticProgramToQubo(penalty=constraint_penalty)
    qubo = conv.convert(qp)
    return RouteQubo(qp, qubo, conv, edge_vars, s, t, hard_penalty, banned_vars)


def decode_path(rq: RouteQubo, x_program) -> list[int] | None:
    """Orijinal model değişkenlerinden s->t yolunu çıkarır; geçersizse None."""
    chosen = nx.Graph()
    names = [v.name for v in rq.program.variables]
    for name, val in zip(names, x_program):
        if name.startswith("x_") and round(val) == 1:
            chosen.add_edge(*rq.edge_vars[name])
    if rq.source not in chosen or rq.target not in chosen:
        return None
    try:
        path = nx.shortest_path(chosen, rq.source, rq.target)
    except nx.NetworkXNoPath:
        return None
    # Yol düğümlerinin derecesi tutarlı olmalı (s,t: 1, ara: 2)
    for i, n in enumerate(path):
        if chosen.degree[n] != (1 if i in (0, len(path) - 1) else 2):
            return None
    return path
