import { create } from "zustand";
import type {
  BlacklistItem,
  EmergencyTriggerResponse,
  LatLon,
  RouteOptimizeResponse,
  SafePointType,
  TriggerSource,
} from "../api/types";
import * as api from "../api/client";
import { mockAdmin, type SafePointWithScore } from "../api/mock/server";
import { hashPin } from "../lib/hash";
import { isoLocal } from "../lib/time";
import {
  computeLiveRoute,
  detectCurrentLocation,
  fetchNearbySafePoints,
  isInPilotDistrict,
  watchCurrentLocation,
} from "../lib/liveGeo";

let stopGpsWatch: (() => void) | null = null;

export type ScreenMode = "calculator" | "panel";
export type PanelTab = "map" | "blacklist" | "settings" | "demo";

const USER_SALT = "usr_demo_01";
const UNLOCK_KEY = "calc_u_pin";
export const STEALTH_KEY = "vardim_stealth_enabled";

function readInitialStealth(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(STEALTH_KEY) === "1";
  } catch {
    return false;
  }
}

export const DEFAULT_UNLOCK_PIN = "112";
export const DEFAULT_NORMAL_PIN = "1234";
export const DEFAULT_DURESS_PIN = "9999";

interface AppState {
  screen: ScreenMode;
  activeTab: PanelTab;
  stealthEnabled: boolean;
  unlockPin: string;

  // Konum ve zaman (açılışta otomatik GPS algılanır; izin yoksa varsayılan yedek)
  userLocation: LatLon;
  gpsStatus: "idle" | "locating" | "gps" | "denied" | "manual";
  nearbySafePoints: SafePointWithScore[];
  demoHour: number;
  safetyWeight: number;
  preferredTypes: SafePointType[];
  selectedTargetPoiId: string | null;

  // Rota ve kara liste
  route: RouteOptimizeResponse | null;
  routeLoading: boolean;
  routeError: string | null;
  showClassical: boolean;
  showQuantum: boolean;
  blacklist: BlacklistItem[];
  blacklistLoading: boolean;

  // Haritadan yasak bölge ekleme modu
  pickZoneMode: boolean;

  // Aktif acil durum
  activeEvent: EmergencyTriggerResponse | null;
  triggerLoading: boolean;
  arrivalModalOpen: boolean;
  lastUiBanner: string | null;

  // Eylemler
  initApp: () => Promise<void>;
  unlockPanel: () => void;
  hideToCalculator: () => void;
  setStealthEnabled: (enabled: boolean) => void;
  setActiveTab: (tab: PanelTab) => void;
  setUnlockPin: (pin: string) => void;
  setDemoHour: (hour: number) => void;
  setUserLocation: (loc: LatLon) => void;
  detectLocation: () => Promise<void>;
  setSelectedTargetPoiId: (poiId: string | null) => void;
  toggleShowClassical: () => void;
  toggleShowQuantum: () => void;
  setPickZoneMode: (on: boolean) => void;

  fetchBlacklist: () => Promise<void>;
  refreshRoute: () => Promise<void>;
  blockBusiness: (poiId: string, label: string, radius_m?: number) => Promise<void>;
  blockArea: (lat: number, lon: number, label: string, radius_m?: number) => Promise<void>;
  unblockItem: (id: string) => Promise<void>;

  triggerSilentAlarm: (source: TriggerSource) => Promise<void>;
  pushLiveLocation: () => Promise<void>;
  openArrivalModal: () => void;
  closeArrivalModal: () => void;
  submitArrivalPin: (pin: string, status: "arrived" | "cancelled") => Promise<{ ok: boolean; message: string }>;
  clearBanner: () => void;
}

function demoIsoTime(hour: number): string {
  const d = new Date();
  d.setHours(hour, 10, 0, 0);
  return isoLocal(d);
}

async function readBattery(): Promise<{ level_pct: number; charging: boolean }> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> };
    if (nav.getBattery) {
      const b = await nav.getBattery();
      return { level_pct: Math.round(b.level * 100), charging: Boolean(b.charging) };
    }
  } catch {
    /* tarayıcı desteklemiyorsa varsayılan */
  }
  return { level_pct: 23, charging: false };
}

export const useAppStore = create<AppState>((set, get) => {
  const initialStealth = readInitialStealth();
  return {
  screen: initialStealth ? "calculator" : "panel",
  activeTab: "map",
  stealthEnabled: initialStealth,
  unlockPin: (() => {
    try {
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem(UNLOCK_KEY) : null;
      return !saved || saved === "911" ? DEFAULT_UNLOCK_PIN : saved;
    } catch {
      return DEFAULT_UNLOCK_PIN;
    }
  })(),

  userLocation: mockAdmin.homeLocation(),
  gpsStatus: "idle",
  nearbySafePoints: mockAdmin.safePointCatalog().safePoints,
  demoHour: 23,
  safetyWeight: 3.0,
  preferredTypes: [],
  selectedTargetPoiId: null,

  route: null,
  routeLoading: false,
  routeError: null,
  showClassical: true,
  showQuantum: true,
  blacklist: [],
  blacklistLoading: false,

  pickZoneMode: false,

  activeEvent: null,
  triggerLoading: false,
  arrivalModalOpen: false,
  lastUiBanner: null,

  async initApp() {
    if (!mockAdmin.hasPins() || api.apiMode === "http") {
      const [normalHash, duressHash] = await Promise.all([
        hashPin(DEFAULT_NORMAL_PIN, USER_SALT),
        hashPin(DEFAULT_DURESS_PIN, USER_SALT),
      ]);
      if (!mockAdmin.hasPins()) {
        mockAdmin.registerPins(normalHash, duressHash);
      }
      if (api.apiMode === "http") {
        void api.syncPins(normalHash, duressHash).catch(() => {});
      }
    }
    await get().fetchBlacklist();
    // Uygulama açıldığında kullanıcı butona basmadan otomatik olarak gerçek GPS konumunu algıla
    await get().detectLocation();
  },

  async detectLocation() {
    set({ gpsStatus: "locating" });
    try {
      const pos = await detectCurrentLocation();
      set({
        userLocation: { lat: pos.lat, lon: pos.lon },
        gpsStatus: "gps",
        selectedTargetPoiId: null,
      });
      // Yürürken sürekli canlı GPS takibini başlat (her ~25 m hareketle rota otomatik yenilenir)
      stopGpsWatch?.();
      stopGpsWatch = watchCurrentLocation((next) => {
        if (get().gpsStatus === "manual") return;
        set({ userLocation: { lat: next.lat, lon: next.lon }, gpsStatus: "gps" });
        void get().refreshRoute();
      }, 25);
    } catch {
      set((s) => ({ gpsStatus: s.gpsStatus === "manual" ? "manual" : "denied" }));
    }
    await get().refreshRoute();
  },

  unlockPanel() {
    set({ screen: "panel" });
    if (!get().route && !get().routeLoading) {
      void get().refreshRoute();
    }
  },

  hideToCalculator() {
    if (!get().stealthEnabled) return;
    set({ screen: "calculator", pickZoneMode: false, arrivalModalOpen: false });
  },

  setStealthEnabled(enabled) {
    try {
      localStorage.setItem(STEALTH_KEY, enabled ? "1" : "0");
    } catch {
      /* depolama erişilemezse sadece bellekte tut */
    }
    set((s) => ({
      stealthEnabled: enabled,
      screen: enabled ? s.screen : "panel",
    }));
  },

  setActiveTab(tab) {
    set({ activeTab: tab, pickZoneMode: false });
  },

  setUnlockPin(pin) {
    const clean = pin.replace(/\D/g, "").slice(0, 8) || DEFAULT_UNLOCK_PIN;
    localStorage.setItem(UNLOCK_KEY, clean);
    set({ unlockPin: clean });
  },

  setDemoHour(hour) {
    set({ demoHour: hour });
    void get().refreshRoute();
  },

  setUserLocation(loc) {
    stopGpsWatch?.();
    stopGpsWatch = null;
    set({ userLocation: loc, gpsStatus: "manual", selectedTargetPoiId: null });
    void get().refreshRoute();
  },

  setSelectedTargetPoiId(poiId) {
    set({ selectedTargetPoiId: poiId });
    void get().refreshRoute();
  },

  toggleShowClassical() {
    set((s) => ({ showClassical: !s.showClassical }));
  },

  toggleShowQuantum() {
    set((s) => ({ showQuantum: !s.showQuantum }));
  },

  setPickZoneMode(on) {
    set({ pickZoneMode: on });
  },

  async fetchBlacklist() {
    set({ blacklistLoading: true });
    try {
      const items = await api.listBlacklist();
      set({ blacklist: items, blacklistLoading: false });
    } catch {
      set({ blacklistLoading: false });
    }
  },

  async refreshRoute() {
    const { userLocation, demoHour, safetyWeight, preferredTypes, selectedTargetPoiId, blacklist } = get();
    set({ routeLoading: true, routeError: null });
    const inPilot = isInPilotDistrict(userLocation);
    const timeIso = demoIsoTime(demoHour);

    // 1) Pilot bölgedeyse mevcut QUBO/QAOA backend veya mock motorunu kullan
    if (inPilot) {
      const pilotCatalog = mockAdmin.safePointCatalog(timeIso);
      set({ nearbySafePoints: pilotCatalog.safePoints });
      try {
        const res = await api.optimizeRoute({
          location: { ...userLocation, accuracy_m: 15, source: "gps", captured_at: isoLocal() },
          blacklist: { use_saved: true },
          time: timeIso,
          preferences: {
            mode: "walk",
            safety_weight: safetyWeight,
            preferred_types: preferredTypes.length ? preferredTypes : undefined,
            target_poi_id: selectedTargetPoiId,
            solver: "auto",
          },
        });
        set({ route: res, routeLoading: false });
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Rota hesaplanamadı";
        set({ routeError: msg, routeLoading: false });
        return;
      }
    }

    // 2) Pilot bölge dışındaysa (Erzincan veya herhangi bir şehir) gerçek konum etrafında canlı güvenli noktalar + OSRM rota
    try {
      const points = await fetchNearbySafePoints(userLocation, demoHour);
      set({ nearbySafePoints: points });
      const res = await computeLiveRoute(userLocation, points, blacklist, {
        targetPoiId: selectedTargetPoiId,
        hour: demoHour,
      });
      set({ route: res, routeLoading: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Rota hesaplanamadı";
      set({ routeError: msg, routeLoading: false });
    }
  },

  async blockBusiness(poiId, label, radius_m = 100) {
    try {
      const sp = get().nearbySafePoints.find((p) => p.id === poiId);
      // Pilot dışı OSM/canlı noktalar mock sunucuda node_id ile bulunmadığı için koordinat bazlı area olarak kaydet
      if (!isInPilotDistrict(get().userLocation) && sp) {
        await api.addBlacklist({ kind: "area", lat: sp.lat, lon: sp.lon, label, radius_m, active_hours: null });
      } else {
        await api.addBlacklist({ kind: "business", poi_id: poiId, label, radius_m, active_hours: null });
      }
      await get().fetchBlacklist();
      await get().refreshRoute();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "İşletme engellenemedi";
      set({ lastUiBanner: `Hata: ${msg}` });
    }
  },

  async blockArea(lat, lon, label, radius_m = 100) {
    try {
      await api.addBlacklist({ kind: "area", lat, lon, label, radius_m, active_hours: null });
      await get().fetchBlacklist();
      await get().refreshRoute();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Yasak bölge eklenemedi";
      set({ lastUiBanner: `Hata: ${msg}` });
    }
  },

  async unblockItem(id) {
    try {
      await api.deleteBlacklist(id);
      await get().fetchBlacklist();
      await get().refreshRoute();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Engel kaldırılamadı";
      set({ lastUiBanner: `Hata: ${msg}` });
    }
  },

  async triggerSilentAlarm(source) {
    if (get().triggerLoading) return;
    set({ triggerLoading: true });
    try {
      const { userLocation, route } = get();
      const battery = await readBattery();
      const res = await api.triggerEmergency({
        trigger_source: source,
        location: { ...userLocation, accuracy_m: 15, source: "gps", captured_at: isoLocal() },
        battery,
        target_safe_point_id: route?.target_safe_point.id,
        route_request_id: route?.request_id,
        silent: true,
        client_time: isoLocal(),
      });
      set({
        activeEvent: res,
        triggerLoading: false,
        lastUiBanner: `Sessiz alarm aktif · ${res.notified_contacts} güvenilir kişiye konum iletildi`,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Alarm gönderilemedi";
      set({ triggerLoading: false, lastUiBanner: `Hata: ${msg}` });
    }
  },

  async pushLiveLocation() {
    const { activeEvent, userLocation } = get();
    if (!activeEvent) return;
    try {
      const battery = await readBattery();
      await api.sendLocationUpdate(activeEvent.event_id, {
        ...userLocation,
        accuracy_m: 15,
        source: "gps",
        captured_at: isoLocal(),
        battery,
      });
    } catch {
      /* sessizce yeniden denenecek */
    }
  },

  openArrivalModal() {
    set({ arrivalModalOpen: true });
  },

  closeArrivalModal() {
    set({ arrivalModalOpen: false });
  },

  async submitArrivalPin(pin, status) {
    const { activeEvent, userLocation, route } = get();
    if (!activeEvent) {
      set({ arrivalModalOpen: false });
      return { ok: true, message: "Güvendesiniz." };
    }
    try {
      // İstemci normal/duress ayrımı YAPMAZ; sadece hash gönderir.
      const pin_hash = await hashPin(pin, USER_SALT);
      const res = await api.confirmArrival({
        event_id: activeEvent.event_id,
        status,
        pin_hash,
        location: { ...userLocation, accuracy_m: 10, source: "gps", captured_at: isoLocal() },
        arrived_poi_id: route?.target_safe_point.id,
        client_time: isoLocal(),
      });
      set({
        activeEvent: null,
        arrivalModalOpen: false,
        lastUiBanner: res.ui_message,
      });
      return { ok: true, message: res.ui_message };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "PIN doğrulanamadı";
      return { ok: false, message: msg };
    }
  },

  clearBanner() {
    set({ lastUiBanner: null });
  },
  };
});
