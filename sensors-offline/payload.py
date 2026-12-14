"""Tetikleyici olay -> POST /api/emergency/trigger gövdesi (sözleşme)."""
from datetime import datetime, timedelta, timezone

TZ = timezone(timedelta(hours=3))
VALID_SOURCES = {"voice", "power_button", "hidden_ui", "fake_call", "manual"}
SOURCE_MAP = {"keyword": "voice", "power_button": "power_button"}


def build_trigger_payload(reason: str, resolved: dict, battery_pct: int, charging: bool = False,
                          target_safe_point_id=None, route_request_id=None) -> dict:
    src = SOURCE_MAP.get(reason, reason)
    if src not in VALID_SOURCES:
        raise ValueError(f"geçersiz trigger_source: {src}")
    if not (resolved.get("location") or resolved.get("fallback_address")):
        raise ValueError("konum ya da yedek adres yok")
    return {"trigger_source": src, "location": resolved.get("location"),
            "fallback_address": resolved.get("fallback_address"),
            "battery": {"level_pct": battery_pct, "charging": charging},
            "target_safe_point_id": target_safe_point_id, "route_request_id": route_request_id,
            "silent": True, "client_time": datetime.now(TZ).isoformat(timespec="seconds")}
