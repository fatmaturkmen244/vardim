"""Örnek semt sokak grafı ve kenar güvenlik skorları.

Koordinatlar yerel düzlemde metre cinsindendir (x: doğu, y: kuzey). `to_latlon`
ile API'nin kullandığı enlem/boylama çevrilir. Gerçek veriye geçerken bu modül
OSM (osmnx) + belediye aydınlatma verisi + yoğunluk verisi ile değiştirilir.
"""
from __future__ import annotations

import math

import networkx as nx

# Kadıköy civarında rastgele bir referans noktası (yalnızca demo amaçlı).
REF_LAT, REF_LON = 40.9900, 29.0250
SAFE_POINT_TYPES = {"petrol", "market", "eczane", "karakol", "hastane", "kafe", "restoran", "otel"}

# id: (ad, x, y, tür, 7/24 açık mı)
_NODES = {
    0: ("Ev (kullanıcı)", 0, 0, "konut", False),
    1: ("Kavşak A", 200, 0, "kavsak", False),
    2: ("Kavşak B", 400, 0, "kavsak", False),
    3: ("Park girişi", 0, 200, "park", False),
    4: ("Kavşak C", 200, 200, "kavsak", False),
    5: ("Kavşak D", 400, 200, "kavsak", False),
    6: ("Ara sokak", 0, 400, "kavsak", False),
    7: ("Kavşak E", 200, 420, "kavsak", False),
    8: ("7/24 Petrol", 400, 400, "petrol", True),
    9: ("Nöbetçi Eczane", 600, 200, "eczane", True),
    10: ("Kafe X", 420, 230, "isletme", False),
    11: ("Karakol", 600, 400, "karakol", True),
    12: ("Market (22:00'de kapanır)", 620, 0, "market", False),
}

# (u, v, aydınlatma 0-1, kalabalık 0-1). Mesafe koordinatlardan hesaplanır.
_EDGES = [
    (0, 1, 0.90, 0.60),
    (1, 2, 0.80, 0.50),
    (2, 12, 0.70, 0.40),
    (12, 9, 0.50, 0.30),
    (9, 11, 0.80, 0.50),
    (0, 3, 0.30, 0.10),   # karanlık park
    (3, 6, 0.20, 0.10),
    (1, 4, 0.60, 0.40),
    (3, 4, 0.50, 0.30),
    (2, 5, 0.55, 0.35),
    (4, 5, 0.85, 0.60),
    (5, 9, 0.60, 0.40),
    (5, 8, 0.60, 0.50),
    (5, 11, 0.45, 0.25),  # çapraz kestirme
    (5, 10, 0.70, 0.50),  # Kafe X'in kapısı
    (4, 7, 0.90, 0.80),
    (6, 7, 0.40, 0.30),
    (7, 8, 0.95, 0.90),
    (8, 11, 0.90, 0.60),
]


def to_latlon(x: float, y: float) -> tuple[float, float]:
    lat = REF_LAT + y / 111_320.0
    lon = REF_LON + x / (111_320.0 * math.cos(math.radians(REF_LAT)))
    return round(lat, 6), round(lon, 6)


def from_latlon(lat: float, lon: float) -> tuple[float, float]:
    y = (lat - REF_LAT) * 111_320.0
    x = (lon - REF_LON) * 111_320.0 * math.cos(math.radians(REF_LAT))
    return x, y


def is_night(hour: int) -> bool:
    return hour >= 21 or hour < 6


def edge_safety(lighting: float, crowd: float, hour: int) -> float:
    """0 (çok riskli) - 1 (çok güvenli). Gece aydınlatma ağırlığı artar, kalabalık azalır."""
    if is_night(hour):
        return 0.65 * lighting + 0.35 * (crowd * 0.6)
    return 0.40 * lighting + 0.60 * crowd


def build_sample_district(hour: int = 23) -> nx.Graph:
    """Saat bilgisine göre güvenlik skorları hesaplanmış örnek semt grafını döndürür."""
    g = nx.Graph(name="Örnek Mahalle", hour=hour)
    for nid, (name, x, y, kind, open247) in _NODES.items():
        open_now = open247 or (kind == "market" and 8 <= hour < 22)
        g.add_node(nid, name=name, x=x, y=y, kind=kind, open_24_7=open247, open_now=open_now)
    for u, v, light, crowd in _EDGES:
        dx = g.nodes[u]["x"] - g.nodes[v]["x"]
        dy = g.nodes[u]["y"] - g.nodes[v]["y"]
        dist = math.hypot(dx, dy)
        g.add_edge(
            u, v,
            distance=dist,
            lighting=light,
            crowd=crowd,
            safety=edge_safety(light, crowd, hour),
        )
    return g


def safe_points(g: nx.Graph) -> list[int]:
    return [n for n, d in g.nodes(data=True) if d["kind"] in SAFE_POINT_TYPES and d["open_now"]]
