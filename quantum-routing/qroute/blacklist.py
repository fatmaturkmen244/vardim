"""Kişisel Kara Liste: failin bağlantılı olduğu işletme/bölgeleri sokak kenarlarına eşler."""
from __future__ import annotations

import math
from dataclasses import dataclass

import networkx as nx


@dataclass(frozen=True)
class BlacklistEntry:
    """Bir işletme düğümü (node_id) ya da serbest bir nokta (x, y) ve kaçınma yarıçapı."""

    radius_m: float = 120.0
    node_id: int | None = None
    x: float | None = None
    y: float | None = None
    label: str = ""

    def center(self, g: nx.Graph) -> tuple[float, float]:
        if self.node_id is not None:
            d = g.nodes[self.node_id]
            return d["x"], d["y"]
        if self.x is None or self.y is None:
            raise ValueError("Kara liste girdisi node_id ya da (x, y) içermeli")
        return self.x, self.y


def _point_segment_distance(px, py, ax, ay, bx, by) -> float:
    abx, aby = bx - ax, by - ay
    denom = abx * abx + aby * aby
    t = 0.0 if denom == 0 else max(0.0, min(1.0, ((px - ax) * abx + (py - ay) * aby) / denom))
    return math.hypot(px - (ax + t * abx), py - (ay + t * aby))


def blacklisted_nodes(g: nx.Graph, entries: list[BlacklistEntry]) -> set[int]:
    out: set[int] = set()
    for e in entries:
        cx, cy = e.center(g)
        for n, d in g.nodes(data=True):
            if math.hypot(d["x"] - cx, d["y"] - cy) <= e.radius_m:
                out.add(n)
    return out


def blacklisted_edges(g: nx.Graph, entries: list[BlacklistEntry]) -> set[frozenset]:
    """Yarıçap içinden geçen her sokak (kenar) yasaklıdır."""
    out: set[frozenset] = set()
    for e in entries:
        cx, cy = e.center(g)
        for u, v in g.edges():
            a, b = g.nodes[u], g.nodes[v]
            if _point_segment_distance(cx, cy, a["x"], a["y"], b["x"], b["y"]) <= e.radius_m:
                out.add(frozenset((u, v)))
    return out


def count_violations(path: list[int], banned_edges: set[frozenset], banned_nodes: set[int]) -> int:
    v = sum(1 for a, b in zip(path, path[1:]) if frozenset((a, b)) in banned_edges)
    # Başlangıç düğümü kara liste yarıçapındaysa kullanıcı zaten oradadır; sayılmaz.
    v += sum(1 for n in path[1:] if n in banned_nodes)
    return v
