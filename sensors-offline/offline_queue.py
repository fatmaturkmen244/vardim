"""Offline kuyruk + önbellek.
- AlarmQueue: bağlantı yokken tetiklenen alarmlar diske yazılır; bağlantı gelince
  aynı Idempotency-Key ile POST /api/emergency/trigger'a gönderilir (çift bildirim olmaz).
- RouteCache: /api/route/optimize yanıtlarını cache.valid_until'e kadar saklar."""
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Callable, Optional


class AlarmQueue:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.items: list[dict] = json.loads(self.path.read_text("utf-8")) if self.path.exists() else []

    def _save(self) -> None:
        self.path.write_text(json.dumps(self.items), "utf-8")

    def enqueue(self, payload: dict) -> str:
        key = str(uuid.uuid4())
        self.items.append({"idempotency_key": key, "payload": payload})
        self._save()
        return key

    def flush(self, send: Callable[[dict, str], bool]) -> int:
        """send(payload, idempotency_key) -> başarılı mı. Başarısız olanlar kuyrukta kalır."""
        remaining, sent = [], 0
        for it in self.items:
            ok = False
            try:
                ok = send(it["payload"], it["idempotency_key"])
            except Exception:
                ok = False
            if ok:
                sent += 1
            else:
                remaining.append(it)
        self.items = remaining
        self._save()
        return sent

    def __len__(self) -> int:
        return len(self.items)


class RouteCache:
    def __init__(self):
        self._routes: list[dict] = []

    def put(self, response: dict) -> None:
        self._routes.append(response)

    def best_for(self, lat: float, lon: float, now: datetime, max_start_m: float = 300) -> Optional[dict]:
        from geo import haversine_m
        ok = []
        for r in self._routes:
            if datetime.fromisoformat(r["cache"]["valid_until"]) < now:
                continue
            start = r["quantum_route"]["polyline"][0]
            d = haversine_m(lat, lon, start["lat"], start["lon"])
            if d <= max_start_m:
                ok.append((d, r))
        if not ok:
            return None
        r = min(ok, key=lambda x: x[0])[1]
        return {**r, "solver": {**r["solver"], "fallback_used": "offline_cache"}}
