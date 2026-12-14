/**
 * docs/api-contract.md (v0.1) ile birebir tipler.
 * Sözleşme değişirse ÖNCE burası güncellenir; mock ve UI derleyici hatasıyla uyarılır.
 */

export type ISODateTime = string; // 2026-12-14T23:10:00+03:00

export type LocationSource = "gps" | "network" | "home_wifi" | "last_known" | "manual";

export interface Location {
  lat: number;
  lon: number;
  accuracy_m?: number;
  source?: LocationSource;
  captured_at?: ISODateTime;
}

export interface LatLon {
  lat: number;
  lon: number;
}

export type SafePointType = "petrol" | "market" | "eczane" | "karakol";

export interface SafePoint {
  id: string; // poi_
  name: string;
  type: SafePointType;
  open_now: boolean;
  open_24_7: boolean;
  lat: number;
  lon: number;
}

export interface GeoJsonLineString {
  type: "LineString";
  coordinates: [number, number][]; // [lon, lat]
}

export interface Route {
  polyline?: LatLon[];
  geometry?: GeoJsonLineString; // v0.2 GeoJSON uyumu
  names?: string[];
  distance_m: number;
  eta_min: number;
  safety_score: number | null; // 0-100, ölçüm yoksa null
  min_edge_safety: number | null;
  blacklist_violations?: number;
  risk_violations?: number; // v0.2
  risk_distance_m?: number; // v0.2
}

export interface ApiErrorBody {
  error: { code: ApiErrorCode | string; message: string; details: Record<string, unknown> };
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "EVENT_ALREADY_CLOSED"
  | "NO_REACHABLE_SAFE_POINT"
  | "LOCATION_UNRESOLVED"
  | "SOLVER_UNAVAILABLE";

// ---------- 1. POST /api/route/optimize ----------

export interface BlacklistExtraPoint {
  lat: number;
  lon: number;
  radius_m?: number; // vars. 120
  label?: string;
}

export type SolverName = "auto" | "qaoa" | "simulated_annealing" | "exact";

export interface RiskZoneInput {
  lat: number;
  lon?: number;
  lng?: number;
  radius_m?: number;
  label?: string;
}

export interface RouteOptimizeRequest {
  location: Location;
  blacklist?: {
    use_saved?: boolean; // vars. true
    extra_points?: BlacklistExtraPoint[];
    extra_business_ids?: string[];
  };
  risk_zones?: RiskZoneInput[]; // v0.2: tek seferlik canlı kaçınma alanları
  time?: ISODateTime;
  preferences?: {
    mode?: "walk";
    safety_weight?: number; // vars. 3.0
    preferred_types?: SafePointType[];
    target_poi_id?: string | null;
    max_detour_ratio?: number;
    n_targets?: number; // v0.2
    solver?: SolverName;
  };
}

export interface RouteOptimizeResponse {
  request_id: string;
  target_safe_point: SafePoint;
  quantum_route: Route;
  classical_shortest_route: Route;
  comparison: { extra_distance_m: number; extra_distance_pct: number; safety_gain: number | null };
  solver: {
    name: Exclude<SolverName, "auto"> | "osrm" | "none";
    backend: string | null;
    num_qubits: number;
    qubo_energy: number | null;
    seconds: number;
    fallback_used: null | "classical_safe_dijkstra" | "offline_cache";
  };
  cache: { valid_until: ISODateTime };
}

// ---------- 2. POST /api/emergency/trigger ----------

export type TriggerSource = "voice" | "power_button" | "hidden_ui" | "fake_call" | "manual";

export interface FallbackAddress {
  type: "home_wifi" | "last_known" | "manual";
  wifi_bssid_hash?: string;
  address_text?: string;
  last_known_location?: { lat: number; lon: number; captured_at: ISODateTime };
}

export interface Battery {
  level_pct: number; // 0-100
  charging: boolean;
}

export interface EmergencyTriggerRequest {
  trigger_source: TriggerSource;
  location: Location | null;
  fallback_address?: FallbackAddress;
  battery: Battery;
  target_safe_point_id?: string;
  route_request_id?: string;
  silent?: boolean; // vars. true
  client_time: ISODateTime;
}

export interface EmergencyTriggerResponse {
  event_id: string;
  status: "active";
  live_location_url: string;
  notified_contacts: number;
  location_update_interval_s: number;
  arrival_check: { expected_by: ISODateTime; escalate_after_s: number };
  delivery_status?: string;
  client_ntfy_fallback?: { topic: string; text: string };
}

/** POST /api/emergency/{event_id}/location — v0.1'de opsiyonel. Gövde: Location + battery. */
export interface EmergencyLocationUpdate extends Location {
  battery: Battery;
}

// ---------- 3. POST /api/emergency/arrived ----------

export interface EmergencyArrivedRequest {
  event_id: string;
  status: "arrived" | "cancelled";
  /** Normal ya da duress PIN'in hash'i. İstemci ikisini AYIRT ETMEZ. */
  pin_hash: string;
  location?: Location;
  arrived_poi_id?: string;
  client_time: ISODateTime;
}

export interface EmergencyArrivedResponse {
  event_id: string;
  ui_message: string;
  closed_at: ISODateTime;
}

// ---------- 4. Kişisel Kara Liste ----------

export interface ActiveHours {
  from: string; // "18:00"
  to: string; // "08:00"
}

interface BlacklistItemBase {
  id: string; // bl_
  label?: string;
  radius_m: number;
  active_hours: ActiveHours | null;
  created_at: ISODateTime;
}

export interface BlacklistBusinessItem extends BlacklistItemBase {
  kind: "business";
  poi_id: string;
}

export interface BlacklistAreaItem extends BlacklistItemBase {
  kind: "area";
  lat: number;
  lon: number;
}

export type BlacklistItem = BlacklistBusinessItem | BlacklistAreaItem;

export interface BlacklistListResponse {
  items: BlacklistItem[];
}

export type BlacklistCreateRequest =
  | { kind: "business"; poi_id: string; radius_m?: number; label?: string; active_hours?: ActiveHours | null }
  | { kind: "area"; lat: number; lon: number; radius_m?: number; label?: string; active_hours?: ActiveHours | null };
