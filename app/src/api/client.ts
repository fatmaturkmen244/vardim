/**
 * UI'ın konuştuğu TEK API yüzeyi. Uç nokta imzaları docs/api-contract.md v0.1 ile birebirdir.
 *
 *   VITE_API_MODE=mock (varsayılan)  → tarayıcı içi mock backend
 *   VITE_API_MODE=http               → VITE_API_BASE_URL (vars. http://localhost:8000/api)
 */
import type {
  BlacklistCreateRequest,
  BlacklistItem,
  BlacklistListResponse,
  EmergencyArrivedRequest,
  EmergencyArrivedResponse,
  EmergencyLocationUpdate,
  EmergencyTriggerRequest,
  EmergencyTriggerResponse,
  RouteOptimizeRequest,
  RouteOptimizeResponse,
} from "./types";
import { ApiError, createHttpTransport, NetworkError, type HttpMethod, type Transport } from "./transport";
import { mockTransport } from "./mock/server";
import { uuid } from "../lib/time";

const MODE = (import.meta.env?.VITE_API_MODE ?? "mock") as "mock" | "http";
const BASE = import.meta.env?.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export const transport: Transport = MODE === "http" ? createHttpTransport(BASE) : mockTransport;
export const apiMode = transport.name;

const TOKEN_KEY = "calc_tk";
function token(): string {
  // Gerçek uygulamada JWT, giriş akışından gelir ve Keychain/Keystore'da tutulur.
  let t = localStorage.getItem(TOKEN_KEY);
  if (!t) {
    t = import.meta.env?.VITE_DEMO_JWT ?? "demo-jwt";
    localStorage.setItem(TOKEN_KEY, t!);
  }
  return t!;
}

async function call<T>(method: HttpMethod, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const res = await transport.request({
    method,
    path,
    body,
    headers: { Authorization: `Bearer ${token()}`, ...extra },
  });
  if (res.status >= 200 && res.status < 300) return res.body as T;
  throw ApiError.fromBody(res.status, res.body);
}

// ------------------------------------------------------------------ 1. rota

const ROUTE_CACHE_KEY = "calc_rc";

export async function optimizeRoute(req: RouteOptimizeRequest): Promise<RouteOptimizeResponse> {
  try {
    const res = await call<RouteOptimizeResponse>("POST", "/route/optimize", req);
    localStorage.setItem(ROUTE_CACHE_KEY, JSON.stringify(res));
    return res;
  } catch (e) {
    // Sözleşme: 503 SOLVER_UNAVAILABLE → istemci offline önbellekteki rotaya düşer. Ağ yoksa da aynı.
    const solverDown = e instanceof ApiError && e.code === "SOLVER_UNAVAILABLE";
    if (solverDown || e instanceof NetworkError) {
      const cached = readCachedRoute();
      if (cached) return { ...cached, solver: { ...cached.solver, fallback_used: "offline_cache" } };
    }
    throw e;
  }
}

export function readCachedRoute(): RouteOptimizeResponse | null {
  try {
    const raw = localStorage.getItem(ROUTE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as RouteOptimizeResponse) : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ 2-3. acil durum

/**
 * Sessiz alarm. Ağ hatasında AYNI Idempotency-Key ile üstel geri çekilmeyle yeniden dener.
 * (Kalıcı offline kuyruk sensors-offline ekibinin modülüdür; bu yalnızca uygulama içi yeniden denemedir.)
 */
export async function triggerEmergency(
  req: EmergencyTriggerRequest,
  idempotencyKey: string = uuid(),
  retries = 3,
): Promise<EmergencyTriggerResponse> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call<EmergencyTriggerResponse>("POST", "/emergency/trigger", req, { "Idempotency-Key": idempotencyKey });
    } catch (e) {
      if (!(e instanceof NetworkError) || attempt >= retries) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

export function sendLocationUpdate(eventId: string, body: EmergencyLocationUpdate): Promise<null> {
  return call<null>("POST", `/emergency/${eventId}/location`, body);
}

export function confirmArrival(req: EmergencyArrivedRequest): Promise<EmergencyArrivedResponse> {
  return call<EmergencyArrivedResponse>("POST", "/emergency/arrived", req);
}

// ------------------------------------------------------------------ 4. kara liste

export async function listBlacklist(): Promise<BlacklistItem[]> {
  return (await call<BlacklistListResponse>("GET", "/blacklist")).items;
}

export function addBlacklist(req: BlacklistCreateRequest): Promise<BlacklistItem> {
  return call<BlacklistItem>("POST", "/blacklist", req);
}

export function deleteBlacklist(id: string): Promise<null> {
  return call<null>("DELETE", `/blacklist/${id}`);
}

/** Gerçek backend (feat/backend-offline) ile normal/duress PIN hash senkronizasyonu. */
export function syncPins(pinHash: string, duressPinHash: string): Promise<null> {
  return call<null>("PUT", "/users/me/pins", { pin_hash: pinHash, duress_pin_hash: duressPinHash });
}

export { ApiError, NetworkError };
