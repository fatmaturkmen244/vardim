"""Vardım backend (FastAPI): gerçek sokak ağı üzerinde canlı güvenli rota.

Başlat:  uvicorn app.main:app --reload   (backend/ klasöründen)
Harita:  http://127.0.0.1:4173/
"""
from __future__ import annotations

import datetime as dt
import sys
import uuid
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "quantum-routing"))

from qroute.live import optimize_live  # noqa: E402
from qroute.pilot import PILOT, build_pilot_graph, load_meta  # noqa: E402
from qroute.real_data import nearest_node  # noqa: E402

TZ = ZoneInfo("Europe/Istanbul")


def _load_dotenv() -> None:
    """Repo kökündeki ya da backend/ içindeki .env dosyasını (varsa) ortam değişkenlerine yükler."""
    import os
    for env in (ROOT / ".env", ROOT / "backend" / ".env"):
        if env.exists():
            for line in env.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()
WEB = ROOT / "app" / "web"

app = FastAPI(title="Vardım API", version="0.2.0")


# ------------------------------------------------------------------ modeller

class Location(BaseModel):
    lat: float
    lon: float | None = None
    lng: float | None = None
    accuracy_m: float | None = None
    source: str = "gps"

    def lonv(self) -> float:
        v = self.lon if self.lon is not None else self.lng
        if v is None:
            raise HTTPException(400, detail={"code": "VALIDATION_ERROR", "message": "lon (veya lng) gerekli"})
        return v


class RiskZone(BaseModel):
    lat: float
    lon: float | None = None
    lng: float | None = None
    radius_m: float = Field(100, ge=10, le=1000)
    label: str = ""

    def as_dict(self) -> dict:
        return {"lat": self.lat, "lon": self.lon if self.lon is not None else self.lng,
                "radius_m": self.radius_m, "label": self.label}


class BlacklistReq(BaseModel):
    use_saved: bool = True
    extra_points: list[RiskZone] = []


class Prefs(BaseModel):
    safety_weight: float = Field(3.0, ge=0, le=20)
    solver: str = Field("auto", pattern="^(auto|qaoa|simulated_annealing|exact)$")
    n_targets: int = Field(3, ge=1, le=5)


class OptimizeReq(BaseModel):
    location: Location
    risk_zones: list[RiskZone] = []
    blacklist: BlacklistReq = BlacklistReq()
    time: dt.datetime | None = None
    preferences: Prefs = Prefs()


class BlacklistItemIn(BaseModel):
    kind: str = Field("area", pattern="^(area|business)$")
    lat: float
    lon: float | None = None
    lng: float | None = None
    radius_m: float = Field(120, ge=30, le=1000)
    label: str = ""


# ------------------------------------------------------------------ durum

_BLACKLIST: dict[str, dict] = {}  # demo: bellek içi; gerçek sistemde kullanıcı başına şifreli


@lru_cache(maxsize=24)
def graph_for_hour(hour: int):
    return build_pilot_graph(hour)


def _hour(t: dt.datetime | None) -> int:
    if t is None:
        return dt.datetime.now(TZ).hour
    return (t.astimezone(TZ) if t.tzinfo else t.replace(tzinfo=TZ)).hour


# ------------------------------------------------------------------ uç noktalar

@app.get("/api/config")
def config():
    """Tarayıcıya verilecek istemci ayarları. Google Maps anahtarı tarayıcıda kullanılır;
    Google Cloud'da HTTP yönlendiren (referrer) kısıtı ile korunmalıdır."""
    import os
    key = os.environ.get("GOOGLE_MAPS_API_KEY") or os.environ.get("VITE_GOOGLE_MAPS_API_KEY") or ""
    return {"google_maps_api_key": key, "map_id": os.environ.get("GOOGLE_MAPS_MAP_ID", "")}


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/pilot")
def pilot(hour: int | None = None):
    h = dt.datetime.now(TZ).hour if hour is None else hour
    g = graph_for_hour(h)
    meta = load_meta()
    pts = [{"node_id": n, "name": g.nodes[n]["name"], "type": g.nodes[n]["kind"],
            "open_now": g.nodes[n]["open_now"], "open_24_7": g.nodes[n]["open_24_7"],
            "lat": g.nodes[n].get("poi_lat", g.nodes[n]["lat"]), "lon": g.nodes[n].get("poi_lon", g.nodes[n]["lon"])}
           for n in g.graph["safe_nodes"]]
    return {"pilot": PILOT, "hour": h, "data_source": meta["source"], "license": meta.get("license"),
            "nodes": g.number_of_nodes(), "edges": g.number_of_edges(), "safe_points": pts}


@app.post("/api/route/optimize")
def route_optimize(req: OptimizeReq):
    hour = _hour(req.time)
    g = graph_for_hour(hour)
    lon = req.location.lonv()
    origin = nearest_node(g, req.location.lat, lon)
    zones = [z.as_dict() for z in req.risk_zones] + [z.as_dict() for z in req.blacklist.extra_points]
    if req.blacklist.use_saved:
        zones += [{"lat": b["lat"], "lon": b["lon"], "radius_m": b["radius_m"], "label": b["label"]}
                  for b in _BLACKLIST.values()]
    try:
        res = optimize_live(g, origin, zones, n_targets=req.preferences.n_targets,
                            safety_weight=req.preferences.safety_weight, solver=req.preferences.solver)
    except ValueError as e:
        raise HTTPException(422, detail={"code": "NO_REACHABLE_SAFE_POINT", "message": str(e)})
    q = res["quantum_route"]
    res["request_id"] = "req_" + uuid.uuid4().hex[:12]
    res["hour"] = hour
    res["target_safe_point"] = q["target"]
    res["cache"] = {"valid_until": (dt.datetime.now(TZ) + dt.timedelta(minutes=30)).isoformat(timespec="seconds")}
    return res


@app.get("/api/blacklist")
def blacklist_list():
    return {"items": list(_BLACKLIST.values())}


@app.post("/api/blacklist", status_code=201)
def blacklist_add(item: BlacklistItemIn):
    lon = item.lon if item.lon is not None else item.lng
    if lon is None:
        raise HTTPException(400, detail={"code": "VALIDATION_ERROR", "message": "lon (veya lng) gerekli"})
    bid = "bl_" + uuid.uuid4().hex[:10]
    rec = {"id": bid, "kind": item.kind, "lat": item.lat, "lon": lon, "radius_m": item.radius_m,
           "label": item.label, "created_at": dt.datetime.now(TZ).isoformat(timespec="seconds")}
    _BLACKLIST[bid] = rec
    return rec


@app.delete("/api/blacklist/{bid}", status_code=204)
def blacklist_delete(bid: str):
    if _BLACKLIST.pop(bid, None) is None:
        raise HTTPException(404, detail={"code": "NOT_FOUND", "message": bid})


# ------------------------------------------------------------------ harita arayüzü

@app.get("/")
def index():
    return FileResponse(WEB / "index.html")


app.mount("/web", StaticFiles(directory=WEB), name="web")
