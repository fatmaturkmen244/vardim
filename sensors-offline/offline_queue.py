"""Offline kuyruk + önbellek.
- AlarmQueue: bağlantı yokken tetiklenen alarmlar diske yazılır; bağlantı gelince
  aynı Idempotency-Key ile POST /api/emergency/trigger'a gönderilir (çift bildirim olmaz).
- RouteCache: /api/route/optimize yanıtlarını cache.valid_until'e kadar saklar."""
import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Callable, Optional


class AlarmQueue:
    """Encrypted on-disk queue when configured; fail closed in production.

    Supply VARDIM_OFFLINE_QUEUE_KEY as a Fernet key stored in an OS secret store.
    The development-only plaintext fallback is retained for existing demos.
    """

    def __init__(self, path: Path):
        self.path = Path(path)
        self._key = os.getenv("VARDIM_OFFLINE_QUEUE_KEY")
        production = os.getenv("VARDIM_ENV", "development").lower() == "production"
        if production and not self._key:
            raise RuntimeError("VARDIM_OFFLINE_QUEUE_KEY required in production")
        self._fernet = None
        if self._key:
            from cryptography.fernet import Fernet
            self._fernet = Fernet(self._key.encode("ascii"))
        self.items = self._load()

    def _load(self) -> list[dict]:
        if not self.path.exists():
            return []
        content = self.path.read_bytes()
        if content.startswith(b"enc:v1:"):
            if self._fernet is None:
                raise ValueError("Encrypted offline queue requires its original key")
            content = self._fernet.decrypt(content[7:])
        elif os.getenv("VARDIM_ENV", "development").lower() == "production":
            raise ValueError("Legacy plaintext queue cannot be loaded in production")
        value = json.loads(content.decode("utf-8"))
        if not isinstance(value, list):
            raise ValueError("Malformed queue contents")
        return value

    def _save(self) -> None:
        content = json.dumps(self.items, ensure_ascii=False).encode("utf-8")
        if self._fernet is not None:
            content = b"enc:v1:" + self._fernet.encrypt(content)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        import tempfile
        import stat
        # Atomic replace prevents partially written alerts following a crash.
        fd, name = tempfile.mkstemp(prefix=".vardim_queue_", dir=str(self.path.parent))
        try:
            if hasattr(os, "fchmod"):
                os.fchmod(fd, stat.S_IRUSR | stat.S_IWUSR)
            with os.fdopen(fd, "wb") as handle:
                handle.write(content)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(name, self.path)
        finally:
            if os.path.exists(name):
                os.unlink(name)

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
