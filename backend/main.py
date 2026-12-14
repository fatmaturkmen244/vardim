"""Vardım backend — docs/api-contract.md v0.1 (SQLite kalıcı depolama)."""
import asyncio
import logging
import os
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field


def _load_dotenv() -> None:
    """backend/.env varsa ortam değişkenlerini yükler (mevcut değerleri ezmez)."""
    env_file = Path(__file__).resolve().parent / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

import db  # noqa: E402
import notifier  # noqa: E402
import routing_bridge as rb  # noqa: E402
import security  # noqa: E402
from live_page import LIVE_PAGE  # noqa: E402

TZ = timezone(timedelta(hours=3))
BASE_URL = (os.getenv("VARDIM_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL") or "http://localhost:8000").rstrip("/")
LIVE_TTL_S = 2 * 3600
UPDATE_INTERVAL_S = 15
ARRIVAL_EXPECTED_MIN = 12
ESCALATE_AFTER_S = 300
BATTERY_CRITICAL = 15
MAX_BAD_PIN = 3
ARRIVAL_RETRY_DELAYS = (30, 120, 300)
logger = logging.getLogger(__name__)

# Demo: app/ ekibinin varsayılan token'ı ("demo-jwt"). Üretimde VARDIM_DEV_AUTH=0 yapın.
DEV_AUTH = os.getenv("VARDIM_DEV_AUTH", "1") == "1"
DEMO_PHONE = os.getenv("VARDIM_DEMO_CONTACT_PHONE")   # örn. +905551112233

store = db.Store()


def now_dt() -> datetime:
    return datetime.now(TZ)


def iso(d: datetime) -> str:
    return d.isoformat(timespec="seconds")


# ---- hata gövdesi (sözleşme) ----
class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details: Optional[dict] = None):
        self.status, self.code, self.message, self.details = status, code, message, details or {}


def err_body(code, message, details=None):
    return {"error": {"code": code, "message": message, "details": details or {}}}


def get_user(authorization: Optional[str] = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise ApiError(401, "UNAUTHORIZED", "Kimlik doğrulama gerekli")
    raw = authorization[7:]
    uid = security.verify_jwt(raw) or ("usr_demo" if DEV_AUTH and raw == "demo-jwt" else None)
    if not uid:
        raise ApiError(401, "UNAUTHORIZED", "Geçersiz veya süresi dolmuş token")
    store.ensure_user(uid, default_phone=DEMO_PHONE if uid == "usr_demo" else None)
    return uid


# ---- modeller ----
class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy_m: Optional[float] = None
    source: str = "gps"
    captured_at: Optional[str] = None

    def normalized(self) -> dict:
        v = self.lon if self.lon is not None else self.lng
        if v is None:
            raise ApiError(400, "VALIDATION_ERROR", "lon (veya lng) gerekli")
        d = self.model_dump(exclude={"lng"})
        d["lon"] = v
        return d


class ExtraPoint(BaseModel):
    lat: float
    lon: Optional[float] = None
    lng: Optional[float] = None
    radius_m: int = 120
    label: Optional[str] = None

    def normalized(self) -> dict:
        v = self.lon if self.lon is not None else self.lng
        if v is None:
            raise ApiError(400, "VALIDATION_ERROR", "lon (veya lng) gerekli")
        return {"lat": self.lat, "lon": v, "radius_m": self.radius_m, "label": self.label}


class BlacklistOpts(BaseModel):
    use_saved: bool = True
    extra_points: list[ExtraPoint] = []
    extra_business_ids: list[str] = []


class Prefs(BaseModel):
    mode: str = "walk"
    safety_weight: float = 3.0
    preferred_types: list[str] = []
    target_poi_id: Optional[str] = None
    max_detour_ratio: float = 1.5
    solver: str = "auto"
    n_targets: int = Field(default=3, ge=1, le=5)


class OptimizeReq(BaseModel):
    location: Location
    risk_zones: list[ExtraPoint] = []
    blacklist: BlacklistOpts = BlacklistOpts()
    time: Optional[str] = None
    preferences: Prefs = Prefs()


class Fallback(BaseModel):
    type: str
    wifi_bssid_hash: Optional[str] = None
    address_text: Optional[str] = None
    last_known_location: Optional[dict] = None


class Battery(BaseModel):
    level_pct: int = Field(ge=0, le=100)
    charging: bool = False


class TriggerReq(BaseModel):
    trigger_source: str
    location: Optional[Location] = None
    fallback_address: Optional[Fallback] = None
    battery: Battery
    target_safe_point_id: Optional[str] = None
    route_request_id: Optional[str] = None
    silent: bool = True
    client_time: Optional[str] = None


class LocUpdate(Location):
    battery: Optional[Battery] = None


class ArrivedReq(BaseModel):
    event_id: str
    status: str                       # arrived | cancelled
    pin_hash: Optional[str] = None
    location: Optional[Location] = None
    arrived_poi_id: Optional[str] = None
    client_time: Optional[str] = None


class BlacklistReq(BaseModel):
    kind: str = "area"
    poi_id: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    lng: Optional[float] = None
    radius_m: int = Field(default=120, ge=30, le=1000)
    label: Optional[str] = None
    active_hours: Optional[dict] = None


class ContactReq(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str                      # E.164, ör. +905551112233


class PinsReq(BaseModel):
    pin_hash: str
    duress_pin_hash: str


# ---- uygulama ----
async def _loop():
    while True:
        await asyncio.sleep(1)
        for entry in await asyncio.gather(check_escalations(), deliver_arrival_notification(), return_exceptions=True):
            if isinstance(entry, Exception):
                logger.error("Bildirim görevi tamamlanamadı (%s)", type(entry).__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    t = asyncio.create_task(_loop())
    try:
        yield
    finally:
        t.cancel()
        await asyncio.gather(t, return_exceptions=True)


app = FastAPI(title="Vardım API", version="0.1", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("VARDIM_CORS", "http://localhost:5173,http://localhost:4173").split(","),
                   allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(ApiError)
async def _api_err(_, e: ApiError):
    return JSONResponse(err_body(e.code, e.message, e.details), status_code=e.status)


@app.exception_handler(RequestValidationError)
async def _val_err(_, e: RequestValidationError):
    fields = [".".join(map(str, x["loc"][1:])) for x in e.errors()]
    return JSONResponse(err_body("VALIDATION_ERROR", "İstek geçersiz", {"fields": fields}), status_code=400)


@app.get("/")
def root():
    return {"service": "Vardım API", "status": "ok", "health": "/api/health", "docs": "/docs"}


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/status")
def status():
    """Herkese açık sağlayıcı yapılandırma özeti."""
    return {
        "sms_provider": os.getenv("SMS_PROVIDER", "console").lower(),
        "ntfy_topic_set": bool(os.getenv("NTFY_TOPIC")),
    }


@app.get("/api/pilot")
def pilot_info(hour: Optional[int] = None):
    h = now_dt().hour if hour is None else hour
    return rb.pilot_summary(h)


@app.post("/api/auth/dev-token")
def dev_token(user: str = "usr_demo"):
    """Yalnızca demo: gerçek auth gelene kadar JWT üretir."""
    return {"token": security.make_jwt(user)}


# --- kişiler / PIN (sözleşme dışı destek uçları) ---
@app.get("/api/contacts")
def list_contacts(uid: str = Depends(get_user)):
    topic = store.get_topic(uid) if os.getenv("SMS_PROVIDER", "console").lower() == "ntfy" else None
    return {"items": store.get_user(uid)["contacts"],
            "subscription_url": f"{notifier.ntfy_base_url()}/{topic}" if topic else None}


@app.post("/api/auth/device", status_code=201)
def register_device():
    uid = "device_" + secrets.token_hex(24)
    store.ensure_user(uid)
    return {"token": security.make_jwt(uid, ttl_s=365 * 24 * 3600)}


@app.post("/api/contacts", status_code=201)
def add_contact(c: ContactReq, uid: str = Depends(get_user)):
    name = c.name.strip()
    if not name:
        raise ApiError(400, "VALIDATION_ERROR", "Kişinin adı gerekli")
    if not notifier.valid_phone(c.phone):
        raise ApiError(400, "VALIDATION_ERROR", "phone E.164 biçiminde olmalı (+905551112233)")
    added = store.add_contact(uid, name, c.phone)
    if os.getenv("SMS_PROVIDER", "console").lower() == "ntfy" and uid != "usr_demo":
        store.ensure_topic(uid)
    if not added:
        raise ApiError(409, "CONTACT_EXISTS", "Bu telefon numarası zaten kayıtlı")
    return {"name": name, "phone": c.phone}


def notification_topic(uid: str) -> str | None:
    return store.get_topic(uid) or ("" if uid.startswith("device_") else None)


@app.put("/api/users/me/pins", status_code=204)
def set_pins(p: PinsReq, initialize_only: bool = False, uid: str = Depends(get_user)):
    if p.pin_hash == p.duress_pin_hash:
        raise ApiError(400, "VALIDATION_ERROR", "normal ve duress PIN farklı olmalı")
    store.set_pins(uid, security.hash_pin(p.pin_hash), security.hash_pin(p.duress_pin_hash), initialize_only)


# --- 1. route/optimize ---
@app.post("/api/route/optimize")
def route_optimize(req: OptimizeReq, uid: str = Depends(get_user)):
    try:
        when = datetime.fromisoformat(req.time) if req.time else now_dt()
    except ValueError as exc:
        raise ApiError(400, "VALIDATION_ERROR", "time ISO 8601 biçiminde olmalı") from exc
    saved = [security.decrypt_for(uid, b) for _, b in store.bl_list(uid)] if req.blacklist.use_saved else []
    extras = [p.normalized() for p in req.risk_zones] + [p.normalized() for p in req.blacklist.extra_points]
    try:
        res = rb.optimize(req.location.normalized(), saved, extras,
                          req.blacklist.extra_business_ids, req.preferences.model_dump(), when)
    except rb.SolverUnavailable as exc:
        raise ApiError(503, "SOLVER_UNAVAILABLE", "Sokak grafından yaya rotası hesaplanamadı") from exc
    if res is None:
        raise ApiError(422, "NO_REACHABLE_SAFE_POINT", "Ulaşılabilir açık güvenli nokta bulunamadı")
    res["request_id"] = "req_" + secrets.token_hex(8)
    res.setdefault("hour", when.hour)
    store.save_route_target(res["request_id"], res["target_safe_point"]["name"])
    res["cache"] = {"valid_until": iso(when + timedelta(minutes=30))}
    return res


# --- 2. emergency/trigger ---
def _resolve_location(req: TriggerReq) -> tuple[Optional[dict], Optional[str]]:
    if req.location:
        return req.location.normalized(), None
    fb = req.fallback_address
    if fb:
        return (fb.last_known_location, fb.address_text)
    raise ApiError(422, "LOCATION_UNRESOLVED", "Konum veya yedek adres gerekli")


async def _notify(ev: dict, subject: str, extra: str = "") -> tuple[list[dict], str]:
    u = store.get_user(ev["user"])
    sp = {"name": ev["target_name"]} if ev.get("target_name") else None
    subj = f"{subject} {extra}".strip()
    text = notifier.build_sms(subj, ev["live_url"], ev["battery"],
                              sp["name"] if sp else None, ev.get("address_text"))
    results = await notifier.notify_contacts([c["phone"] for c in u["contacts"]], text,
                                             link=ev["live_url"], topic=notification_topic(ev["user"]))
    for r in results:
        store.add_sent_log(ev["id"], subject, r["status"])
    return results, text


@app.post("/api/emergency/trigger", status_code=202)
async def trigger(req: TriggerReq, idempotency_key: Optional[str] = Header(default=None),
                  uid: str = Depends(get_user)):
    if idempotency_key:
        cached = store.get_idem(uid, idempotency_key)
        if cached is not None:
            return cached
    loc, addr = _resolve_location(req)
    eid = "evt_" + secrets.token_hex(8)
    token = secrets.token_urlsafe(16)
    now = now_dt()
    target_name = store.get_route_target(req.route_request_id) if req.route_request_id else None
    ev = {"id": eid, "user": uid, "status": "active", "token": token,
          "token_exp": time.time() + LIVE_TTL_S, "loc": loc, "address_text": addr,
          "battery": req.battery.level_pct, "target_id": req.target_safe_point_id, "target_name": target_name,
          "expected_by": now + timedelta(minutes=ARRIVAL_EXPECTED_MIN), "escalated": False,
          "live_url": f"{BASE_URL}/l/{eid}?t={token}", "bad_pins": 0}
    store.save_event(ev)
    note = "PIL KRITIK" if req.battery.level_pct < BATTERY_CRITICAL else ""
    results, alert_text = await _notify(ev, f"Sessiz alarm ({req.trigger_source})", note)
    delivery = results[0]["status"] if results else "no_contacts"
    u = store.get_user(uid)
    resp: dict = {"event_id": eid, "status": "active", "live_location_url": ev["live_url"],
                  "notified_contacts": len(u["contacts"]),
                  "location_update_interval_s": UPDATE_INTERVAL_S,
                  "arrival_check": {"expected_by": iso(ev["expected_by"]), "escalate_after_s": ESCALATE_AFTER_S},
                  "delivery_status": delivery}
    # Bulut IP'si ntfy.sh tarafından engellenirse telefon kendi IP'sinden anında yedek gönderim yapabilir.
    fallback_topic = notification_topic(uid)
    if fallback_topic is None:
        fallback_topic = os.getenv("NTFY_TOPIC")
    if (os.getenv("SMS_PROVIDER", "console").lower() == "ntfy" and delivery != "sent"
            and notifier.ntfy_base_url() == "https://ntfy.sh"
            and not os.getenv("NTFY_ACCESS_TOKEN") and fallback_topic):
        resp["client_ntfy_fallback"] = {"topic": fallback_topic, "text": alert_text}
    if idempotency_key:
        store.save_idem(uid, idempotency_key, resp)
    return resp


def _own_event(uid: str, eid: str) -> dict:
    ev = store.get_event(eid)
    if not ev or ev["user"] != uid:
        raise ApiError(404, "NOT_FOUND", "Olay bulunamadı")
    return ev


@app.post("/api/emergency/{event_id}/location", status_code=204)
def update_location(event_id: str, upd: LocUpdate, uid: str = Depends(get_user)):
    _own_event(uid, event_id)
    battery = upd.battery.level_pct if upd.battery else None
    if not store.update_event_location(event_id, upd.normalized(), battery, time.time()):
        raise ApiError(409, "EVENT_ALREADY_CLOSED", "Olay kapalı")


@app.get("/l/{event_id}")
def live_view(event_id: str, t: str, request: Request):
    ev = store.get_event(event_id)
    if not ev or not secrets.compare_digest(ev["token"], t) or ev["token_exp"] < time.time():
        raise ApiError(404, "NOT_FOUND", "Bağlantı geçersiz veya süresi doldu")
    headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
    if "text/html" in request.headers.get("accept", ""):   # tarayıcı -> harita sayfası
        return HTMLResponse(LIVE_PAGE, headers=headers)
    sharing = ev["status"] not in ("closed_safe", "cancelled")
    return JSONResponse({"status": ev["status"], "location": ev["loc"] if sharing else None,
                         "battery_pct": ev["battery"] if sharing else None,
                         "address_text": ev["address_text"] if sharing else None}, headers=headers)


# --- 3. emergency/arrived ---
@app.post("/api/emergency/arrived")
async def arrived(req: ArrivedReq, uid: str = Depends(get_user)):
    ev = _own_event(uid, req.event_id)
    if ev["status"] != "active":
        raise ApiError(409, "EVENT_ALREADY_CLOSED", "Olay zaten kapatıldı")
    u = store.get_user(uid)
    # İki kontrol de her zaman yapılır: yanıt süresi PIN türünden bağımsız kalsın.
    is_duress = security.pin_matches(req.pin_hash, u["duress_pin"])
    is_normal = security.pin_matches(req.pin_hash, u["pin"])
    valid = is_normal or is_duress
    bad_pins = ev["bad_pins"] + int(not valid)
    if is_duress:
        state = "escalated_duress"
    elif is_normal:
        state = "cancelled" if req.status == "cancelled" else "closed_safe"
    else:
        state = "escalated_bad_pin" if bad_pins >= MAX_BAD_PIN else "active"
    if not store.record_arrival(ev["id"], state, bad_pins, ev["bad_pins"]):
        raise ApiError(409, "EVENT_ALREADY_CLOSED", "Olay değişti. Tekrar deneyin.")
    if not valid:
        raise ApiError(401, "UNAUTHORIZED", "PIN doğrulanamadı")
    message = "Alarm iptal edildi." if req.status == "cancelled" else "Güvendesiniz. Alarm kapatıldı."
    return {"event_id": ev["id"], "ui_message": message, "closed_at": iso(now_dt())}


async def deliver_arrival_notification() -> None:
    job = store.claim_arrival_notification(time.time())
    if job is None:
        return
    ev = store.get_event(job["event_id"])
    kind = job["kind"]
    subject, message = {
        "closed_safe": ("Güvende", "Vardım: Eve vardım, güvendeyim."),
        "cancelled": ("Yanlış alarm", "Vardım: Yanlış alarm, alarm iptal edildi."),
        "escalated_duress": ("ACİL: baskı altında onay", None),
        "escalated_bad_pin": ("ACİL: hatalı PIN", None),
    }[kind]
    if message is None:
        results, _ = await _notify(ev, subject)
    else:
        phones = [c["phone"] for c in store.get_user(ev["user"])["contacts"]]
        results = await notifier.notify_contacts(phones, message, urgent=False, topic=notification_topic(ev["user"]))
        for result in results:
            store.add_sent_log(ev["id"], subject, result["status"])
    delay = next((r["retry_after_s"] for r in results if "retry_after_s" in r), None)
    retry_at = None
    if delay is not None and job["attempts"] < len(ARRIVAL_RETRY_DELAYS):
        retry_at = time.time() + max(delay, ARRIVAL_RETRY_DELAYS[job["attempts"]])
    store.finish_arrival_notification(job, retry_at)


async def check_escalations(at: Optional[datetime] = None) -> list[str]:
    at = at or now_dt()
    out = []
    for ev in store.active_unescalated_events():
        if at >= ev["expected_by"] + timedelta(seconds=ESCALATE_AFTER_S) and store.mark_escalated(ev["id"]):
            await _notify(ev, "Varış onayı gelmedi - ikinci uyarı")
            out.append(ev["id"])
    return out


# --- 4. kara liste ---
def _bl_public(bid: str, d: dict) -> dict:
    return {"id": bid, **d}


@app.get("/api/blacklist")
def bl_list(uid: str = Depends(get_user)):
    return {"items": [_bl_public(b, security.decrypt_for(uid, blob)) for b, blob in store.bl_list(uid)]}


@app.post("/api/blacklist", status_code=201)
def bl_add(b: BlacklistReq, uid: str = Depends(get_user)):
    lon = b.lon if b.lon is not None else b.lng
    if b.kind == "business" and not b.poi_id:
        raise ApiError(400, "VALIDATION_ERROR", "business için poi_id gerekli")
    if b.kind == "area" and (b.lat is None or lon is None):
        raise ApiError(400, "VALIDATION_ERROR", "area için lat/lon gerekli")
    if b.kind not in ("business", "area"):
        raise ApiError(400, "VALIDATION_ERROR", "kind business|area olmalı")
    bid = "bl_" + secrets.token_hex(6)
    d = {**b.model_dump(exclude_none=True, exclude={"lng"}), "created_at": iso(now_dt())}
    if lon is not None:
        d["lon"] = lon
    store.bl_add(uid, bid, security.encrypt_for(uid, d))
    return _bl_public(bid, d)


@app.delete("/api/blacklist/{bid}", status_code=204)
def bl_delete(bid: str, uid: str = Depends(get_user)):
    if not store.bl_delete(uid, bid):
        raise ApiError(404, "NOT_FOUND", "Kayıt bulunamadı")
