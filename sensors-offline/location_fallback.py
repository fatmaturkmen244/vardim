"""Konum yedeği (sözleşme: Location.source + fallback_address).
GPS açıksa gps; kapalıysa Ev Wi-Fi BSSID (tuzlu hash) eşleşmesi -> kayıtlı adres; yoksa son bilinen konum."""
import hashlib
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

TZ = timezone(timedelta(hours=3))


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, TZ).isoformat(timespec="seconds")


def bssid_hash(bssid: str, salt: str) -> str:
    """BSSID asla açık metin gönderilmez."""
    return "sha256:" + hashlib.sha256((salt + bssid.lower()).encode()).hexdigest()


@dataclass
class HomePlace:
    bssid: str
    address_text: str
    label: str = "Ev"


@dataclass
class LocationFallback:
    salt: str
    places: list[HomePlace] = field(default_factory=list)
    last_known: Optional[dict] = None   # {"lat","lon","captured_at"(epoch)}

    def update_gps(self, lat: float, lon: float, ts: Optional[float] = None, accuracy_m: float = 15) -> None:
        self.last_known = {"lat": lat, "lon": lon, "accuracy_m": accuracy_m, "ts": ts or time.time()}

    def _loc(self, source: str) -> dict:
        k = self.last_known
        return {"lat": k["lat"], "lon": k["lon"], "accuracy_m": k.get("accuracy_m"),
                "source": source, "captured_at": iso(k["ts"])}

    def resolve(self, gps_enabled: bool, current_bssid: Optional[str] = None) -> dict:
        """-> {"location": Location|None, "fallback_address": {...}|None}"""
        if gps_enabled and self.last_known:
            return {"location": self._loc("gps"), "fallback_address": None}
        lk = ({"lat": self.last_known["lat"], "lon": self.last_known["lon"],
               "captured_at": iso(self.last_known["ts"])} if self.last_known else None)
        if current_bssid:
            for p in self.places:
                if p.bssid.lower() == current_bssid.lower():
                    return {"location": None, "fallback_address": {
                        "type": "home_wifi", "wifi_bssid_hash": bssid_hash(p.bssid, self.salt),
                        "address_text": p.address_text, "last_known_location": lk}}
        if lk:
            return {"location": self._loc("last_known"),
                    "fallback_address": {"type": "last_known", "last_known_location": lk, "address_text": None,
                                         "wifi_bssid_hash": None}}
        return {"location": None, "fallback_address": None}
