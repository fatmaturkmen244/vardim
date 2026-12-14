/**
 * Pilot bölge kısıtını kaldıran küresel konum + güvenli nokta + gerçek sokak rotalama yardımcıları.
 * - Gerçek GPS (navigator.geolocation)
 * - Ücretsiz OpenStreetMap Overpass API ile kullanıcının etrafındaki gerçek Karakol/Petrol/Eczane/Marketler
 * - Ücretsiz OSRM yaya rotalama ile gerçek sokaklardan Klasik En Kısa Yol + Riskli Alandan Kaçınan Güvenli Rota
 * - Veri ya da yaya rotası alınamazsa hata döndürür
 */
import type { BlacklistItem, LatLon, Route, RouteOptimizeResponse, SafePointType } from "../api/types";
import type { SafePointWithScore } from "../api/mock/server";
import { REF_LAT, REF_LON } from "../api/mock/cityGraph";
import { addMinutes, isoLocal, ulidLike } from "./time";

const EARTH_R = 6_371_000;

export function haversineMeters(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}

/** Konum Kadıköy pilot grafının (2 km) içinde mi? */
export function isInPilotDistrict(loc: LatLon): boolean {
  return haversineMeters(loc, { lat: REF_LAT, lon: REF_LON }) <= 2000;
}

/** Tarayıcı / WebView gerçek GPS konumunu alır. */
export function detectCurrentLocation(timeoutMs = 8000): Promise<{ lat: number; lon: number; accuracy_m: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Konum servisi desteklenmiyor"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accuracy_m: Math.round(pos.coords.accuracy || 25),
        });
      },
      (err) => {
        reject(new Error(err.message || "Konum izni alınamadı"));
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

/**
 * Yürürken GPS konumunu sürekli takip eder; gereksiz rota yeniden hesaplamasını önlemek için
 * yalnızca en az `minMoveMeters` (vars. 25 m) hareket edildiğinde bildirir.
 */
export function watchCurrentLocation(
  onMove: (loc: { lat: number; lon: number; accuracy_m: number }) => void,
  minMoveMeters = 25,
): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return () => {};
  }
  let lastReported: LatLon | null = null;
  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const next: LatLon = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lon: Number(pos.coords.longitude.toFixed(6)),
      };
      if (!lastReported || haversineMeters(lastReported, next) >= minMoveMeters) {
        lastReported = next;
        onMove({ ...next, accuracy_m: Math.round(pos.coords.accuracy || 25) });
      }
    },
    () => {
      /* geçici GPS kesintisi sessizce yoksayılır */
    },
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
  );
  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

function offsetLatLon(origin: LatLon, eastM: number, northM: number): LatLon {
  const cosLat = Math.cos((origin.lat * Math.PI) / 180) || 1;
  return {
    lat: Number((origin.lat + northM / 111_320).toFixed(6)),
    lon: Number((origin.lon + eastM / (111_320 * cosLat)).toFixed(6)),
  };
}

function mapOsmElement(el: any): SafePointWithScore | null {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  const tags = el.tags ?? {};
  let type: SafePointType | null = null;
  if (tags.amenity === "police") type = "karakol";
  else if (tags.amenity === "fuel") type = "petrol";
  else if (tags.amenity === "pharmacy") type = "eczane";
  else if (tags.shop === "supermarket" || tags.shop === "convenience") type = "market";
  if (!type) return null;

  const open_24_7 = String(tags.opening_hours ?? "").trim() === "24/7";
  const defaultNames: Record<SafePointType, string> = {
    karakol: "Polis Merkezi",
    petrol: "Akaryakıt İstasyonu",
    eczane: "Eczane",
    market: "Market",
  };
  return {
    id: `poi_osm_${el.type}_${el.id}`,
    name: tags.name || defaultNames[type],
    type,
    open_now: open_24_7,
    open_24_7,
    area_safety_score: 0,
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
  };
}

let nearbyCache: { origin: LatLon; points: SafePointWithScore[]; expiresAt: number } | null = null;

/** Kullanıcının gerçek konumunun 1.8 km çevresindeki gerçek OpenStreetMap güvenli noktalarını getirir. */
export async function fetchNearbySafePoints(origin: LatLon): Promise<SafePointWithScore[]> {
  if (nearbyCache && nearbyCache.expiresAt > Date.now() && haversineMeters(origin, nearbyCache.origin) < 75) {
    return nearbyCache.points;
  }

  const query = `[out:json][timeout:8];
(
  node["amenity"~"police|fuel|pharmacy"](around:1800,${origin.lat},${origin.lon});
  way["amenity"~"police|fuel|pharmacy"](around:1800,${origin.lat},${origin.lon});
  nwr["shop"~"supermarket|convenience"](around:1200,${origin.lat},${origin.lon});
);
out center 24;`;

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(8500),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const mapped = (data.elements ?? [])
        .map((el: any) => mapOsmElement(el))
        .filter((x: SafePointWithScore | null): x is SafePointWithScore => x !== null)
        .sort((a: SafePointWithScore, b: SafePointWithScore) => haversineMeters(origin, a) - haversineMeters(origin, b))
        .slice(0, 16);

      nearbyCache = { origin, points: mapped, expiresAt: Date.now() + 120_000 };
      return mapped;
    } catch {
      /* Diğer Overpass sunucusunu dene. */
    }
  }

  throw new Error("Yakındaki noktalar alınamadı. Bağlantıyı kontrol edip tekrar deneyin.");
}

interface RiskZone {
  lat: number;
  lon: number;
  radius_m: number;
}

function pointViolatesZones(pt: LatLon, zones: RiskZone[]): RiskZone | null {
  for (const z of zones) {
    if (haversineMeters(pt, z) <= z.radius_m) return z;
  }
  return null;
}

function countPathViolations(polyline: LatLon[], zones: RiskZone[]): { count: number; firstHit: RiskZone | null } {
  const hits = new Set<RiskZone>();
  for (let i = 1; i < polyline.length; i++) {
    const from = polyline[i - 1];
    const to = polyline[i];
    for (const zone of zones) {
      const lonScale = 111_320 * Math.cos(zone.lat * Math.PI / 180);
      const ax = (from.lon - zone.lon) * lonScale;
      const ay = (from.lat - zone.lat) * 111_320;
      const dx = (to.lon - from.lon) * lonScale;
      const dy = (to.lat - from.lat) * 111_320;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared)) : 0;
      if (Math.hypot(ax + t * dx, ay + t * dy) <= zone.radius_m) hits.add(zone);
    }
  }
  return { count: hits.size, firstHit: hits.values().next().value ?? null };
}

async function fetchOsrmFootRoute(
  waypoints: LatLon[],
): Promise<{ polyline: LatLon[]; distance_m: number; streetNames: string[] } | null> {
  const coords = waypoints.map((p) => `${p.lon},${p.lat}`).join(";");
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    const data = await res.json();
    const r = data?.routes?.[0];
    if (!(r?.geometry?.coordinates?.length >= 2) || !Number.isFinite(r.distance)) return null;
    const rawPoly: LatLon[] = r.geometry.coordinates.map(([lon, lat]: [number, number]) => ({
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
    }));
    // Çizginin tam kullanıcı konumundan başlayıp tam hedef noktasında bitmesini garantile
    const start = waypoints[0];
    const end = waypoints[waypoints.length - 1];
    const polyline: LatLon[] = [start, ...rawPoly, end];

    // Gerçek cadde/sokak adlarını tekrarsız çıkar
    const streetNames: string[] = [];
    for (const leg of r.legs ?? []) {
      for (const step of leg.steps ?? []) {
        const name = String(step.name ?? "").trim();
        if (name && streetNames[streetNames.length - 1] !== name) {
          streetNames.push(name);
        }
      }
    }
    return { polyline, distance_m: Math.round(r.distance), streetNames };
  } catch {
    return null;
  }
}

/** Yasak çemberin solundan ve sağından dolaşan iki ara nokta üretir. */
function detourWaypoints(origin: LatLon, target: LatLon, zone: RiskZone): [LatLon, LatLon] {
  const cosLat = Math.cos((zone.lat * Math.PI) / 180) || 1;
  const dx = (target.lon - origin.lon) * 111_320 * cosLat;
  const dy = (target.lat - origin.lat) * 111_320;
  const len = Math.hypot(dx, dy) || 1;
  const perpX = -dy / len;
  const perpY = dx / len;
  const margin = zone.radius_m + 65;
  return [
    offsetLatLon(zone, perpX * margin, perpY * margin),
    offsetLatLon(zone, -perpX * margin, -perpY * margin),
  ];
}

export interface SafeAlternative {
  point: SafePointWithScore;
  distance_m: number;
  eta_min: number;
  combined_score: number;
}

/**
 * Ulaşılması en kolay ve en güvenli açık noktaları (sadece karakola ağırlık vermeden)
 * mesafe + güvenlik skoru dengesiyle sıralar ve en iyi alternatifleri döndürür.
 */
export function rankSafeAlternatives(
  origin: LatLon,
  safePoints: SafePointWithScore[],
  blacklist: BlacklistItem[],
  limit = 3,
): SafeAlternative[] {
  const zones: RiskZone[] = [];
  const blockedPoiIds = new Set<string>();
  for (const b of blacklist) {
    if (b.kind === "area") {
      zones.push({ lat: b.lat, lon: b.lon, radius_m: b.radius_m });
    } else {
      blockedPoiIds.add(b.poi_id);
      const sp = safePoints.find((p) => p.id === b.poi_id);
      if (sp) zones.push({ lat: sp.lat, lon: sp.lon, radius_m: b.radius_m });
    }
  }

  return safePoints
    .filter((sp) => sp.open_now && !blockedPoiIds.has(sp.id) && !pointViolatesZones(sp, zones))
    .map((point) => {
      const straight = haversineMeters(origin, point);
      const distance_m = Math.round(straight * 1.18);
      const eta_min = Number((distance_m / 1.35 / 60).toFixed(1));
      // Yakınlık + güvenlik dengesi: yakındaki açık petrol/market/eczane uzak karakoldan önde gelir
      const combined_score = distance_m / 80 - point.area_safety_score * 0.05;
      return { point, distance_m, eta_min, combined_score };
    })
    .sort((a, b) => a.combined_score - b.combined_score)
    .slice(0, limit);
}

/**
 * Gerçek GPS konumu için:
 * 1) Otomatik en kolay & en güvenli açık hedefi seçer (yasak alan içindekileri eler)
 * 2) OSRM ile gerçek sokaklardan Klasik En Kısa Yol + Yasak Alandan Kaçınan Güvenli Rota üretir
 */
export async function computeLiveRoute(
  origin: LatLon,
  safePoints: SafePointWithScore[],
  blacklist: BlacklistItem[],
  opts: { targetPoiId?: string | null },
): Promise<RouteOptimizeResponse> {
  const started = performance.now();
  const zones: RiskZone[] = [];
  for (const b of blacklist) {
    if (b.kind === "area") {
      zones.push({ lat: b.lat, lon: b.lon, radius_m: b.radius_m });
    } else {
      const sp = safePoints.find((p) => p.id === b.poi_id);
      if (sp) zones.push({ lat: sp.lat, lon: sp.lon, radius_m: b.radius_m });
    }
  }

  const ranked = rankSafeAlternatives(origin, safePoints, blacklist, 12);
  if (!ranked.length) {
    throw new Error("Çevrede yasak bölge dışında ulaşılabilir açık güvenli nokta bulunamadı.");
  }

  // Hedef otomatik seçilir (ulaşılması en kolay + en güvenli ilk öneri)
  const target = opts.targetPoiId ? ranked.find((r) => r.point.id === opts.targetPoiId)?.point : ranked[0].point;
  if (!target) throw new Error("Seçilen noktanın açık olduğu doğrulanamadı veya nokta kara listede.");

  // 1) Klasik En Kısa Yol (OSRM)
  const osrmClassic = await fetchOsrmFootRoute([origin, target]);
  if (!osrmClassic) throw new Error("Yaya rotalama servisine ulaşılamadı.");
  const classicCheck = countPathViolations(osrmClassic.polyline, zones);
  let safe = osrmClassic;

  if (classicCheck.firstHit) {
    const waypoints = detourWaypoints(origin, target, classicCheck.firstHit);
    const options = await Promise.all(waypoints.map((waypoint) => fetchOsrmFootRoute([origin, waypoint, target])));
    const available = options
      .filter((option): option is NonNullable<typeof option> =>
        option !== null && !countPathViolations(option.polyline, zones).count)
      .sort((a, b) => a.distance_m - b.distance_m);
    if (!available.length) throw new Error("Kara listedeki alanlardan kaçınan bir yaya rotası bulunamadı.");
    safe = available[0];
  }

  const r1 = (n: number) => Number(n.toFixed(1));
  const routeFor = (path: typeof osrmClassic, violations: number): Route => ({
    polyline: path.polyline,
    names: ["Konumun", ...path.streetNames.slice(0, 6), target.name],
    distance_m: path.distance_m,
    eta_min: r1(path.distance_m / 81),
    safety_score: null,
    min_edge_safety: null,
    blacklist_violations: violations,
  });
  const qRoute = routeFor(safe, 0);
  const cRoute = routeFor(osrmClassic, classicCheck.count);

  const now = isoLocal();
  const extraM = r1(qRoute.distance_m - cRoute.distance_m);
  return {
    request_id: ulidLike("req"),
    target_safe_point: {
      id: target.id,
      name: target.name,
      type: target.type,
      open_now: target.open_now,
      open_24_7: target.open_24_7,
      lat: target.lat,
      lon: target.lon,
    },
    quantum_route: qRoute,
    classical_shortest_route: cRoute,
    comparison: {
      extra_distance_m: extraM,
      extra_distance_pct: cRoute.distance_m ? r1((100 * extraM) / cRoute.distance_m) : 0,
      safety_gain: null,
    },
    solver: {
      name: "osrm",
      backend: "fossgis_pedestrian",
      num_qubits: 0,
      qubo_energy: null,
      seconds: r1((performance.now() - started) / 1000),
      fallback_used: null,
    },
    cache: { valid_until: addMinutes(now, 30) },
  };
}
