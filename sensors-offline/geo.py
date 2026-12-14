"""Offline Haversine + 7/24 güvenli nokta servisi."""
import json
import math
from pathlib import Path
from typing import Iterable, Optional

EARTH_RADIUS_M = 6_371_000.0
DEFAULT_DATA = Path(__file__).resolve().parent.parent / "data" / "sample" / "safe_points.json"
FALLBACK_DATA = Path(__file__).resolve().parent / "default_safe_points.json"


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def _adapt(p: dict) -> dict:
    """Veri ekibi şeması (lng, is_24_7) -> sözleşme şeması (lon, open_24_7). Hastane offline için korunur."""
    if "lng" in p:
        p = {**p, "lon": p["lng"], "open_24_7": p.get("is_24_7", False)}
    return p


class OfflineSafePointService:
    """data/ içindeki sabit 7/24 noktaları belleğe alır; internet gerektirmez."""

    def __init__(self, points: Optional[Iterable[dict]] = None, path: Path = DEFAULT_DATA):
        if points is None:
            src = Path(path) if Path(path).exists() else FALLBACK_DATA
            points = [_adapt(p) for p in json.loads(src.read_text(encoding="utf-8"))]
        self.points = [p for p in points if p.get("open_24_7", True)]

    def nearest(self, lat: float, lon: float, exclude_ids: Iterable[str] = (),
                limit: int = 1, types: Optional[Iterable[str]] = None) -> list[dict]:
        """En yakın noktalar; kara listedeki (exclude_ids) noktalar hariç."""
        excl = set(exclude_ids)
        allowed = set(types) if types else None
        ranked = []
        for p in self.points:
            if p["id"] in excl or (allowed and p["type"] not in allowed):
                continue
            d = haversine_m(lat, lon, p["lat"], p["lon"])
            ranked.append({**p, "distance_m": round(d, 1)})
        ranked.sort(key=lambda x: x["distance_m"])
        return ranked[:limit]

