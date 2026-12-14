/**
 * Tarayıcı içi mock backend. docs/api-contract.md v0.1'deki 4 uç noktayı (+ opsiyonel konum güncellemesi)
 * HTTP semantiğiyle taklit eder: durum kodları, hata gövdesi, Authorization, Idempotency-Key.
 *
 * Sözleşmede OLMAYAN, yalnızca demo/geliştirme için gereken yardımcılar `mockAdmin` altında toplanmıştır
 * (PIN kaydı, güvenli nokta kataloğu, sunucu logu, hata enjeksiyonu). Gerçek backend'e geçince kullanılmaz.
 */
import type {
  BlacklistCreateRequest,
  BlacklistItem,
  EmergencyArrivedRequest,
  EmergencyArrivedResponse,
  EmergencyTriggerRequest,
  EmergencyTriggerResponse,
  RouteOptimizeRequest,
  RouteOptimizeResponse,
  SafePoint,
  SafePointType,
  TriggerSource,
} from "../types";
import { NetworkError, type Transport, type TransportRequest, type TransportResponse } from "../transport";
import { addMinutes, hourOf, inActiveHours, isoLocal, minutesOf, ulidLike } from "../../lib/time";
import { buildSampleDistrict, fromLatLon, nodeIdFromPoi, poiId, SAFE_POINT_KINDS, toLatLon } from "./cityGraph";
import {
  type BlacklistEntry,
  MAX_QAOA_QUBITS,
  NoReachableSafePointError,
  nearestNode,
  nodeSafetyScore,
  optimizeRoute,
  pyRound,
} from "./router";

// ---------------------------------------------------------------- durum

type EventStatus = "active" | "closed_safe" | "cancelled" | "escalated_duress" | "escalated_bad_pin";

interface ServerEvent {
  id: string;
  status: EventStatus;
  trigger_source: TriggerSource;
  bad_pin_attempts: number;
  created_at: string;
  last_location: { lat: number; lon: number } | null;
  battery_pct: number;
  target_safe_point_id?: string;
}

export interface ServerLogEntry {
  at: string;
  level: "info" | "notify" | "alert";
  text: string;
}

interface ServerState {
  blacklist: BlacklistItem[];
  events: Record<string, ServerEvent>;
  idempotency: Record<string, EmergencyTriggerResponse>;
  pins: { normal: string | null; duress: string | null };
  routeEta: Record<string, number>; // request_id -> eta_min
  log: ServerLogEntry[];
  flags: { solverDown: boolean; offline: boolean };
}

// Depolama anahtarı bilerek sıradan: cihaz incelense de uygulamanın amacı anlaşılmasın.
const KEY = "calc_srv_v1";
const mem = new Map<string, string>();
const store = {
  get: (k: string) => (typeof localStorage !== "undefined" ? localStorage.getItem(k) : (mem.get(k) ?? null)),
  set: (k: string, v: string) => (typeof localStorage !== "undefined" ? localStorage.setItem(k, v) : mem.set(k, v)),
  del: (k: string) => (typeof localStorage !== "undefined" ? localStorage.removeItem(k) : mem.delete(k)),
};

function seedState(): ServerState {
  const now = isoLocal();
  return {
    // Sözleşmedeki örnek kara liste öğesi (Kafe X = poi_10). Demo açılır açılmaz kıyas anlamlı olsun.
    blacklist: [
      {
        id: ulidLike("bl"),
        kind: "business",
        poi_id: "poi_10",
        label: "Kafe X",
        radius_m: 120,
        active_hours: null,
        created_at: now,
      },
    ],
    events: {},
    idempotency: {},
    pins: { normal: null, duress: null },
    routeEta: {},
    log: [],
    flags: { solverDown: false, offline: false },
  };
}

let state: ServerState = load();
const listeners = new Set<() => void>();

function load(): ServerState {
  try {
    const raw = store.get(KEY);
    if (raw) return { ...seedState(), ...JSON.parse(raw) };
  } catch {
    /* bozuk veri → sıfırla */
  }
  return seedState();
}

function save() {
  store.set(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}

function log(level: ServerLogEntry["level"], text: string) {
  state.log = [{ at: isoLocal(), level, text }, ...state.log].slice(0, 200);
}

// ---------------------------------------------------------------- yardımcılar

const json = (status: number, body: unknown): TransportResponse => ({
  status,
  body: body === null ? null : JSON.parse(JSON.stringify(body)),
});

const err = (status: number, code: string, message: string, details: Record<string, unknown> = {}) =>
  json(status, { error: { code, message, details } });

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isLatLon = (v: any) => v && isNum(v.lat) && isNum(v.lon) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (base: number, spread: number) => base + Math.random() * spread;

/** Konum grafiğe bu mesafeden uzaksa çözümlenemez (gerçekte: semt dışı). */
const MAX_SNAP_M = 2000;

function activeEntries(time: string, req: RouteOptimizeRequest): BlacklistEntry[] {
  const minute = minutesOf(time);
  const out: BlacklistEntry[] = [];
  if (req.blacklist?.use_saved !== false) {
    for (const it of state.blacklist) {
      if (!inActiveHours(it.active_hours, minute)) continue;
      if (it.kind === "business") {
        const nid = nodeIdFromPoi(it.poi_id);
        if (nid !== null) out.push({ node_id: nid, radius_m: it.radius_m, label: it.label });
      } else {
        const { x, y } = fromLatLon(it.lat, it.lon);
        out.push({ x, y, radius_m: it.radius_m, label: it.label });
      }
    }
  }
  for (const p of req.blacklist?.extra_points ?? []) {
    const { x, y } = fromLatLon(p.lat, p.lon);
    out.push({ x, y, radius_m: p.radius_m ?? 120, label: p.label });
  }
  for (const id of req.blacklist?.extra_business_ids ?? []) {
    const nid = nodeIdFromPoi(id);
    if (nid !== null) out.push({ node_id: nid, radius_m: 120 });
  }
  return out;
}

function toSafePoint(g: ReturnType<typeof buildSampleDistrict>, nodeId: number): SafePoint {
  const n = g.nodes.get(nodeId)!;
  return {
    id: poiId(nodeId),
    name: n.name,
    type: n.kind as SafePointType,
    open_now: n.open_now,
    open_24_7: n.open_24_7,
    ...toLatLon(n.x, n.y),
  };
}

// ---------------------------------------------------------------- uç noktalar

async function routeOptimize(req: RouteOptimizeRequest): Promise<TransportResponse> {
  if (!req || !isLatLon(req.location)) {
    return err(400, "VALIDATION_ERROR", "location.lat/lon zorunlu", { field: "location" });
  }
  const sw = req.preferences?.safety_weight ?? 3.0;
  if (!isNum(sw) || sw < 0) return err(400, "VALIDATION_ERROR", "safety_weight >= 0 olmalı", { field: "preferences.safety_weight" });
  for (const p of req.blacklist?.extra_points ?? []) {
    if (!isLatLon(p)) return err(400, "VALIDATION_ERROR", "extra_points öğesi lat/lon içermeli", { field: "blacklist.extra_points" });
  }

  const started = performance.now();
  // QAOA simülasyonu gerçekte birkaç saniye sürer; demo için kısa bir bekleme.
  await sleep(jitter(700, 600));

  if (state.flags.solverDown) {
    return err(503, "SOLVER_UNAVAILABLE", "Rota çözücüsü şu an kullanılamıyor");
  }

  const time = req.time ?? isoLocal();
  const g = buildSampleDistrict(hourOf(time));
  const { x, y } = fromLatLon(req.location.lat, req.location.lon);
  const origin = nearestNode(g, x, y);
  if (origin.distance > MAX_SNAP_M) {
    return err(422, "LOCATION_UNRESOLVED", "Konum hizmet bölgesi dışında", {
      distance_to_district_m: Math.round(origin.distance),
    });
  }

  let target: number | null = null;
  if (req.preferences?.target_poi_id) {
    target = nodeIdFromPoi(req.preferences.target_poi_id);
    const n = target === null ? undefined : g.nodes.get(target);
    if (!n || !SAFE_POINT_KINDS.has(n.kind)) return err(404, "NOT_FOUND", "Güvenli nokta bulunamadı");
  }

  let r;
  try {
    r = optimizeRoute(g, origin.id, activeEntries(time, req), {
      target,
      safetyWeight: sw,
      preferredTypes: req.preferences?.preferred_types,
    });
  } catch (e) {
    if (e instanceof NoReachableSafePointError) {
      return err(422, "NO_REACHABLE_SAFE_POINT", "Ulaşılabilir açık güvenli nokta bulunamadı");
    }
    throw e;
  }

  const requested = req.preferences?.solver ?? "auto";
  const name = requested === "auto" ? (r.numQubits <= MAX_QAOA_QUBITS ? "qaoa" : "simulated_annealing") : requested;
  const request_id = ulidLike("req");
  state.routeEta[request_id] = r.quantum.eta_min;
  save();

  const res: RouteOptimizeResponse = {
    request_id,
    target_safe_point: toSafePoint(g, r.target),
    quantum_route: r.quantum,
    classical_shortest_route: r.classical,
    comparison: {
      extra_distance_m: pyRound(r.quantum.distance_m - r.classical.distance_m, 1),
      extra_distance_pct: r.classical.distance_m
        ? pyRound((100 * (r.quantum.distance_m - r.classical.distance_m)) / r.classical.distance_m, 1)
        : 0,
      safety_gain: pyRound(r.quantum.safety_score - r.classical.safety_score, 1),
    },
    solver: {
      name,
      backend: "mock_exact", // mock: QUBO maliyetinin kesin optimumu; gerçek backend "aer_simulator" döner
      num_qubits: r.numQubits,
      qubo_energy: pyRound(r.energy, 3),
      seconds: Math.round((performance.now() - started) / 100) / 10,
      fallback_used: null,
    },
    cache: { valid_until: addMinutes(time, 30) },
  };
  return json(200, res);
}

const TRIGGERS: TriggerSource[] = ["voice", "power_button", "hidden_ui", "fake_call", "manual"];

async function emergencyTrigger(req: EmergencyTriggerRequest, idemKey?: string): Promise<TransportResponse> {
  await sleep(jitter(200, 200));
  if (idemKey && state.idempotency[idemKey]) return json(202, state.idempotency[idemKey]);

  if (!req || !TRIGGERS.includes(req.trigger_source)) {
    return err(400, "VALIDATION_ERROR", "trigger_source geçersiz", { field: "trigger_source", allowed: TRIGGERS });
  }
  if (!req.location && !req.fallback_address) {
    return err(400, "VALIDATION_ERROR", "location veya fallback_address zorunlu", { field: "location" });
  }
  if (req.location && !isLatLon(req.location)) {
    return err(400, "VALIDATION_ERROR", "location.lat/lon geçersiz", { field: "location" });
  }
  const lvl = req.battery?.level_pct;
  if (!isNum(lvl) || lvl < 0 || lvl > 100) {
    return err(400, "VALIDATION_ERROR", "battery.level_pct 0-100 olmalı", { field: "battery.level_pct" });
  }

  const id = ulidLike("evt");
  const now = isoLocal();
  const eta = (req.route_request_id && state.routeEta[req.route_request_id]) || 12;
  const loc = req.location ?? req.fallback_address?.last_known_location ?? null;
  state.events[id] = {
    id,
    status: "active",
    trigger_source: req.trigger_source,
    bad_pin_attempts: 0,
    created_at: now,
    last_location: loc ? { lat: loc.lat, lon: loc.lon } : null,
    battery_pct: lvl,
    target_safe_point_id: req.target_safe_point_id,
  };
  const res: EmergencyTriggerResponse = {
    event_id: id,
    status: "active",
    live_location_url: `${globalThis.location?.origin ?? "http://localhost:8000"}/l/${id}?t=${ulidLike("tok").slice(4, 20)}`,
    notified_contacts: 3,
    location_update_interval_s: 15,
    arrival_check: { expected_by: addMinutes(now, Math.ceil(eta) + 2), escalate_after_s: 300 },
  };
  if (idemKey) state.idempotency[idemKey] = res;

  log("alert", `Sessiz alarm (${req.trigger_source}) → 3 güvenilir kişiye canlı konum linki gönderildi.`);
  log(
    "notify",
    `Konum: ${loc ? `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}` : req.fallback_address?.address_text ?? "bilinmiyor"}` +
      ` · Pil: %${lvl}${lvl < 15 ? " (PİL KRİTİK)" : ""}` +
      (req.target_safe_point_id ? ` · Hedef: ${req.target_safe_point_id}` : ""),
  );
  save();
  return json(202, res);
}

async function emergencyLocation(eventId: string, body: any): Promise<TransportResponse> {
  await sleep(80);
  const ev = state.events[eventId];
  if (!ev) return err(404, "NOT_FOUND", "Olay bulunamadı");
  if (ev.status === "closed_safe" || ev.status === "cancelled") return err(409, "EVENT_ALREADY_CLOSED", "Olay kapalı");
  if (!isLatLon(body)) return err(400, "VALIDATION_ERROR", "lat/lon zorunlu", { field: "location" });
  ev.last_location = { lat: body.lat, lon: body.lon };
  if (isNum(body.battery?.level_pct)) ev.battery_pct = body.battery.level_pct;
  save();
  return json(204, null);
}

/** Sabit gecikme: normal ve duress PIN yanıtları zamanlama dahil ayırt edilemez olmalı. */
const ARRIVED_LATENCY_MS = 650;

async function emergencyArrived(req: EmergencyArrivedRequest): Promise<TransportResponse> {
  const t0 = performance.now();
  const finish = async (r: TransportResponse) => {
    await sleep(Math.max(0, ARRIVED_LATENCY_MS - (performance.now() - t0)));
    return r;
  };

  if (!req?.event_id || !["arrived", "cancelled"].includes(req.status) || typeof req.pin_hash !== "string") {
    return finish(err(400, "VALIDATION_ERROR", "event_id, status ve pin_hash zorunlu"));
  }
  const ev = state.events[req.event_id];
  if (!ev) return finish(err(404, "NOT_FOUND", "Olay bulunamadı"));
  if (ev.status !== "active") return finish(err(409, "EVENT_ALREADY_CLOSED", "Olay zaten kapatılmış"));

  const isNormal = state.pins.normal !== null && req.pin_hash === state.pins.normal;
  const isDuress = state.pins.duress !== null && req.pin_hash === state.pins.duress;

  if (!isNormal && !isDuress) {
    ev.bad_pin_attempts += 1;
    if (ev.bad_pin_attempts >= 3) {
      ev.status = "escalated_bad_pin";
      log("alert", `ACİL: ${ev.id} için 3 kez hatalı PIN → güvenilir kişilere acil bildirim gönderildi.`);
    } else {
      log("info", `${ev.id}: hatalı PIN denemesi (${ev.bad_pin_attempts}/3).`);
    }
    save();
    return finish(err(401, "UNAUTHORIZED", "PIN doğrulanamadı", {}));
  }

  if (isDuress) {
    ev.status = "escalated_duress";
    log("alert", `ACİL: baskı altında onay (duress PIN) — ${ev.id}. Canlı konum paylaşımı DEVAM ediyor.`);
  } else {
    ev.status = req.status === "cancelled" ? "cancelled" : "closed_safe";
    const message = req.status === "cancelled" ? "yanlış alarm bildirimi" : "güvende bildirimi";
    log("notify", `${ev.id}: ${message} (simülasyon).`);
  }
  save();

  // Yanıt yalnızca istenen `status`'a bağlıdır; PIN türü yanıtı ETKİLEMEZ.
  const res: EmergencyArrivedResponse = {
    event_id: ev.id,
    ui_message: req.status === "cancelled" ? "Alarm iptal edildi." : "Güvendesiniz. Alarm kapatıldı.",
    closed_at: isoLocal(),
  };
  return finish(json(200, res));
}

async function blacklistList(): Promise<TransportResponse> {
  await sleep(120);
  return json(200, { items: state.blacklist });
}

async function blacklistCreate(req: BlacklistCreateRequest): Promise<TransportResponse> {
  await sleep(180);
  if (!req || (req.kind !== "business" && req.kind !== "area")) {
    return err(400, "VALIDATION_ERROR", "kind business|area olmalı", { field: "kind" });
  }
  const radius = req.radius_m ?? 120;
  if (!isNum(radius) || radius < 30 || radius > 1000) {
    return err(400, "VALIDATION_ERROR", "radius_m 30-1000 arasında olmalı", { field: "radius_m" });
  }
  const ah = req.active_hours ?? null;
  if (ah && !(/^\d{2}:\d{2}$/.test(ah.from) && /^\d{2}:\d{2}$/.test(ah.to))) {
    return err(400, "VALIDATION_ERROR", "active_hours HH:MM biçiminde olmalı", { field: "active_hours" });
  }
  const base = { id: ulidLike("bl"), label: req.label, radius_m: radius, active_hours: ah, created_at: isoLocal() };
  let item: BlacklistItem;
  if (req.kind === "business") {
    const nid = nodeIdFromPoi(req.poi_id ?? "");
    if (nid === null || !buildSampleDistrict().nodes.has(nid)) return err(404, "NOT_FOUND", "İşletme bulunamadı");
    item = { ...base, kind: "business", poi_id: req.poi_id };
  } else {
    if (!isLatLon(req)) return err(400, "VALIDATION_ERROR", "lat/lon zorunlu", { field: "lat" });
    item = { ...base, kind: "area", lat: req.lat, lon: req.lon };
  }
  state.blacklist.push(item);
  // Gizlilik: etiket/konum loglanmaz (sözleşme "Gizlilik" kuralı).
  log("info", `Kara listeye 1 öğe eklendi (${item.kind}).`);
  save();
  return json(201, item);
}

async function blacklistDelete(id: string): Promise<TransportResponse> {
  await sleep(120);
  const before = state.blacklist.length;
  state.blacklist = state.blacklist.filter((b) => b.id !== id);
  if (state.blacklist.length === before) return err(404, "NOT_FOUND", "Öğe bulunamadı");
  log("info", "Kara listeden 1 öğe silindi.");
  save();
  return json(204, null);
}

// ---------------------------------------------------------------- yönlendirici

async function handle(req: TransportRequest): Promise<TransportResponse> {
  if (state.flags.offline) {
    await sleep(300);
    throw new TypeError("Failed to fetch"); // fetch'in offline davranışı
  }
  if (!/^Bearer\s+\S+/.test(req.headers.Authorization ?? "")) {
    return err(401, "UNAUTHORIZED", "Geçersiz ya da eksik token");
  }
  const { method, path, body } = req;
  const b = body as any;

  if (method === "POST" && path === "/route/optimize") return routeOptimize(b);
  if (method === "POST" && path === "/emergency/trigger") return emergencyTrigger(b, req.headers["Idempotency-Key"]);
  if (method === "POST" && path === "/emergency/arrived") return emergencyArrived(b);
  let m = /^\/emergency\/(evt_[\w]+)\/location$/.exec(path);
  if (method === "POST" && m) return emergencyLocation(m[1], b);
  if (method === "GET" && path === "/blacklist") return blacklistList();
  if (method === "POST" && path === "/blacklist") return blacklistCreate(b);
  m = /^\/blacklist\/(bl_[\w]+)$/.exec(path);
  if (method === "DELETE" && m) return blacklistDelete(m[1]);

  return err(404, "NOT_FOUND", `${method} ${path} tanımlı değil`);
}

export const mockTransport: Transport = {
  name: "mock",
  async request(req) {
    try {
      return await handle(req);
    } catch (e) {
      if (e instanceof TypeError && state.flags.offline) throw new NetworkError();
      console.error("[mock] beklenmeyen hata", e);
      return err(500, "INTERNAL", "Mock sunucu hatası");
    }
  },
};

// ---------------------------------------------------------------- sözleşme dışı yardımcılar (yalnızca mock)

export interface SafePointWithScore extends SafePoint {
  /** Çevre sokakların ortalama güvenliği (0-100). Sözleşmede yok — v0.2 için `GET /api/safe-points` önerisi. */
  area_safety_score: number;
}

export const mockAdmin = {
  /** Haritada gösterilecek nokta kataloğu (sensors-offline'ın offline önbelleğinin karşılığı). */
  safePointCatalog(time: string = isoLocal()): { safePoints: SafePointWithScore[]; businesses: SafePoint[] } {
    const g = buildSampleDistrict(hourOf(time));
    const safePoints: SafePointWithScore[] = [];
    const businesses: SafePoint[] = [];
    for (const n of g.nodes.values()) {
      if (SAFE_POINT_KINDS.has(n.kind)) safePoints.push({ ...toSafePoint(g, n.id), area_safety_score: nodeSafetyScore(g, n.id) });
      else if (n.kind === "isletme") businesses.push({ ...toSafePoint(g, n.id), type: "market" });
    }
    return { safePoints, businesses };
  },
  /** Graf sokakları (haritada silik zemin çizgisi olarak). */
  streets(time: string = isoLocal()) {
    const g = buildSampleDistrict(hourOf(time));
    return g.edges.map((e) => {
      const a = g.nodes.get(e.u)!;
      const b = g.nodes.get(e.v)!;
      return { from: toLatLon(a.x, a.y), to: toLatLon(b.x, b.y), safety: Math.round(e.safety * 100) };
    });
  },
  homeLocation() {
    return toLatLon(0, 0);
  },
  /** Gerçek sistemde PIN'ler kayıt sırasında backend'e bir kez gönderilir (sözleşmede henüz uç nokta yok). */
  registerPins(normalHash: string, duressHash: string) {
    state.pins = { normal: normalHash, duress: duressHash };
    log("info", "Varış PIN'leri kaydedildi (hash).");
    save();
  },
  hasPins: () => state.pins.normal !== null && state.pins.duress !== null,
  getLog: () => state.log,
  getEvents: () => Object.values(state.events).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  getFlags: () => ({ ...state.flags }),
  setFlags(f: Partial<ServerState["flags"]>) {
    state.flags = { ...state.flags, ...f };
    save();
  },
  reset() {
    const pins = state.pins;
    state = seedState();
    state.pins = pins;
    save();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
