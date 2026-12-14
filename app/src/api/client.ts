/**
 * UI'ın konuştuğu TEK API yüzeyi. Uç nokta imzaları docs/api-contract.md v0.1 ile birebirdir.
 *
 *   VITE_API_MODE=http (varsayılan)  → VITE_API_BASE_URL (vars. https://vardim-api.onrender.com/api)
 *   VITE_API_MODE=mock               → tarayıcı içi çevrimdışı mock backend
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

export const API_MODE_KEY = "vardim_api_mode";
export const API_BASE_KEY = "vardim_api_base_url";

export type ApiMode = "mock" | "http";

const ENV_MODE = (import.meta.env?.VITE_API_MODE ?? "http") as ApiMode;
const ENV_BASE = import.meta.env?.VITE_API_BASE_URL ?? "https://vardim-api.onrender.com/api";

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return ENV_BASE;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return /\/api$/i.test(withProto) ? withProto : `${withProto}/api`;
}

function readInitialConfig(): { mode: ApiMode; baseUrl: string } {
  try {
    if (typeof localStorage !== "undefined") {
      const savedMode = localStorage.getItem(API_MODE_KEY);
      const savedBase = localStorage.getItem(API_BASE_KEY);
      const mode: ApiMode = savedMode === "http" || savedMode === "mock" ? savedMode : ENV_MODE;
      const baseUrl = savedBase ? normalizeBaseUrl(savedBase) : ENV_BASE;
      return { mode, baseUrl };
    }
  } catch {
    /* depolama erişilemezse env varsayılanı */
  }
  return { mode: ENV_MODE, baseUrl: ENV_BASE };
}

let currentConfig = readInitialConfig();
export let transport: Transport =
  currentConfig.mode === "http" ? createHttpTransport(currentConfig.baseUrl) : mockTransport;
export let apiMode: ApiMode = transport.name;

export function getApiConfig(): { mode: ApiMode; baseUrl: string } {
  return { ...currentConfig };
}

export function setApiConfig(mode: ApiMode, baseUrl?: string): { mode: ApiMode; baseUrl: string } {
  const nextBase = baseUrl !== undefined ? normalizeBaseUrl(baseUrl) : currentConfig.baseUrl;
  currentConfig = { mode, baseUrl: nextBase };
  transport = mode === "http" ? createHttpTransport(nextBase) : mockTransport;
  apiMode = transport.name;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(API_MODE_KEY, mode);
      localStorage.setItem(API_BASE_KEY, nextBase);
    }
  } catch {
    /* yalnızca bellekte tut */
  }
  return { ...currentConfig };
}

export async function checkBackendHealth(baseUrl?: string): Promise<{ ok: boolean; detail: string }> {
  const url = normalizeBaseUrl(baseUrl ?? currentConfig.baseUrl);
  const probe = createHttpTransport(url);
  try {
    const res = await probe.request({ method: "GET", path: "/health", headers: {} });
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, detail: `Bağlandı (${url})` };
    }
    return { ok: false, detail: `Sunucu HTTP ${res.status} döndü` };
  } catch {
    return { ok: false, detail: `Erişilemedi (${url}) — aynı Wi-Fi ve 8000 portunu kontrol edin` };
  }
}

const registrations = new Map<string, Promise<string>>();
async function token(config: typeof currentConfig, selectedTransport: Transport): Promise<string> {
  if (config.mode === "mock") return "demo-jwt";
  if (import.meta.env?.VITE_DEMO_JWT) return import.meta.env.VITE_DEMO_JWT;
  const key = `vardim_device_token:${config.baseUrl}`;
  const saved = localStorage.getItem(key);
  if (saved) return saved;
  const pending = registrations.get(key);
  if (pending) return pending;
  const registration = (async () => {
    const res = await selectedTransport.request({ method: "POST", path: "/auth/device", headers: {} });
    if (res.status !== 201) throw ApiError.fromBody(res.status, res.body);
    const value = (res.body as { token?: unknown } | null)?.token;
    if (typeof value !== "string" || !value) throw new Error("Cihaz oturumu oluşturulamadı.");
    localStorage.setItem(key, value);
    return value;
  })();
  registrations.set(key, registration);
  try {
    return await registration;
  } finally {
    registrations.delete(key);
  }
}

async function call<T>(method: HttpMethod, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const selectedTransport = transport;
  const config = currentConfig;
  const accessToken = await token(config, selectedTransport);
  const res = await selectedTransport.request({
    method,
    path,
    body,
    headers: { Authorization: `Bearer ${accessToken}`, ...extra },
  });
  if (res.status >= 200 && res.status < 300) return res.body as T;
  throw ApiError.fromBody(res.status, res.body);
}

// ------------------------------------------------------------------ 1. rota

let lastRoute: { key: string; route: RouteOptimizeResponse } | null = null;
let routeCacheRevision = 0;

function invalidateRouteCache() {
  routeCacheRevision++;
  lastRoute = null;
}

export async function optimizeRoute(req: RouteOptimizeRequest): Promise<RouteOptimizeResponse> {
  const { lat, lon } = req.location;
  const revision = routeCacheRevision;
  const key = JSON.stringify([currentConfig, lat, lon, req.blacklist, req.risk_zones, req.time, req.preferences]);
  try {
    const res = await call<RouteOptimizeResponse>("POST", "/route/optimize", req);
    if (revision === routeCacheRevision) lastRoute = { key, route: res };
    return res;
  } catch (e) {
    // Sözleşme: 503 SOLVER_UNAVAILABLE → istemci offline önbellekteki rotaya düşer. Ağ yoksa da aynı.
    const solverDown = e instanceof ApiError && e.code === "SOLVER_UNAVAILABLE";
    if (solverDown || e instanceof NetworkError) {
      const cached = lastRoute?.key === key ? lastRoute.route : null;
      if (cached && Date.parse(cached.cache.valid_until) > Date.now()) {
        return { ...cached, solver: { ...cached.solver, fallback_used: "offline_cache" } };
      }
    }
    throw e;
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
      const res = await call<EmergencyTriggerResponse>("POST", "/emergency/trigger", req, {
        "Idempotency-Key": idempotencyKey,
      });
      // Sunucu bulut IP'si ntfy.sh tarafından engellendiyse telefon kendi IP'sinden anında teslim eder.
      if (res.client_ntfy_fallback?.topic) {
        void fetch(`https://ntfy.sh/${encodeURIComponent(res.client_ntfy_fallback.topic)}`, {
          method: "POST",
          headers: {
            Title: "VARDIM ACIL DURUM",
            Priority: "urgent",
            Tags: "rotating_light",
            Click: res.live_location_url,
          },
          body: res.client_ntfy_fallback.text,
        }).catch(() => {});
      }
      return res;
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

export async function addBlacklist(req: BlacklistCreateRequest): Promise<BlacklistItem> {
  const item = await call<BlacklistItem>("POST", "/blacklist", req);
  invalidateRouteCache();
  return item;
}

export async function deleteBlacklist(id: string): Promise<null> {
  const result = await call<null>("DELETE", `/blacklist/${id}`);
  invalidateRouteCache();
  return result;
}

/** Gerçek backend (feat/backend-offline) ile normal/duress PIN hash senkronizasyonu. */
export function syncPins(pinHash: string, duressPinHash: string): Promise<null> {
  return call<null>("PUT", "/users/me/pins?initialize_only=true", { pin_hash: pinHash, duress_pin_hash: duressPinHash });
}

export interface TrustedContact {
  name: string;
  phone: string;
}

export interface TrustedContacts {
  items: TrustedContact[];
  subscription_url: string | null;
}

export function listContacts(): Promise<TrustedContacts> {
  return call<TrustedContacts>("GET", "/contacts");
}

export function addContact(name: string, phone: string): Promise<TrustedContact> {
  return call<TrustedContact>("POST", "/contacts", { name, phone });
}

export { ApiError, NetworkError };
