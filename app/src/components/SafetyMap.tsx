import { useEffect, useMemo, useState } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { LatLngExpression } from "leaflet";
import { useAppStore } from "../store/useAppStore";
import { mockAdmin } from "../api/mock/server";
import { buildSampleDistrict, nodeIdFromPoi, toLatLon } from "../api/mock/cityGraph";
import { getGoogleMapsKey, loadGoogleMaps } from "../lib/googleMaps";
import { isInPilotDistrict } from "../lib/liveGeo";
import { GoogleSafetyMap, type MapInteractionMode } from "./GoogleSafetyMap";
import type { BlacklistItem, LatLon, Route, SafePointType } from "../api/types";

/** Hem v0.1 (`polyline`) hem v0.2 GeoJSON (`geometry.coordinates`) rota formatlarını destekler. */
function routeToLatLons(r?: Route | null): LatLon[] {
  if (!r) return [];
  if (r.polyline?.length) return r.polyline;
  if (r.geometry?.type === "LineString" && r.geometry.coordinates?.length) {
    return r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  }
  return [];
}

const TYPE_META: Record<SafePointType, { label: string; color: string; icon: string }> = {
  karakol: { label: "Karakol", color: "#3b82f6", icon: "🛡️" },
  petrol: { label: "7/24 Petrol", color: "#f59e0b", icon: "⛽" },
  eczane: { label: "Nöbetçi Eczane", color: "#ec4899", icon: "💊" },
  market: { label: "Market", color: "#8b5cf6", icon: "🛒" },
};

function shortName(name: string): string {
  return name.length > 20 ? `${name.slice(0, 19)}…` : name;
}

const QUICK_RADII = [50, 100, 150] as const;

function resolveBlacklistCenter(item: BlacklistItem): LatLon | null {
  if (item.kind === "area") return { lat: item.lat, lon: item.lon };
  const nid = nodeIdFromPoi(item.poi_id);
  if (nid === null) return null;
  const node = buildSampleDistrict().nodes.get(nid);
  return node ? toLatLon(node.x, node.y) : null;
}

function LeafletClickHandler({
  mode,
  onPickRisk,
  onMoveUser,
}: {
  mode: MapInteractionMode;
  onPickRisk: (lat: number, lon: number) => void;
  onMoveUser: (lat: number, lon: number) => void;
}) {
  useMapEvents({
    click(e) {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lon = Number(e.latlng.lng.toFixed(6));
      if (mode === "risk") onPickRisk(lat, lon);
      else if (mode === "move") onMoveUser(lat, lon);
    },
  });
  return null;
}

function FitToRoute({ points, center }: { points: LatLngExpression[]; center: LatLon }) {
  const map = useMap();
  const first = points[0];
  const last = points[points.length - 1];
  const sig = `${center.lat.toFixed(5)},${center.lon.toFixed(5)}|${points.length}|${
    Array.isArray(first) ? first.join(",") : ""
  }|${Array.isArray(last) ? last.join(",") : ""}`;
  useEffect(() => {
    if (points.length >= 2) {
      map.fitBounds(points as [number, number][], { padding: [44, 44], maxZoom: 16 });
    } else {
      map.setView([center.lat, center.lon], 15);
    }
  }, [sig, map]);
  return null;
}

export function SafetyMap() {
  const userLocation = useAppStore((s) => s.userLocation);
  const gpsStatus = useAppStore((s) => s.gpsStatus);
  const nearbySafePoints = useAppStore((s) => s.nearbySafePoints);
  const setUserLocation = useAppStore((s) => s.setUserLocation);
  const demoHour = useAppStore((s) => s.demoHour);
  const setDemoHour = useAppStore((s) => s.setDemoHour);
  const route = useAppStore((s) => s.route);
  const showClassical = useAppStore((s) => s.showClassical);
  const showQuantum = useAppStore((s) => s.showQuantum);
  const blacklist = useAppStore((s) => s.blacklist);
  const pickZoneMode = useAppStore((s) => s.pickZoneMode);
  const setPickZoneMode = useAppStore((s) => s.setPickZoneMode);
  const setSelectedTargetPoiId = useAppStore((s) => s.setSelectedTargetPoiId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const blockBusiness = useAppStore((s) => s.blockBusiness);
  const blockArea = useAppStore((s) => s.blockArea);
  const unblockItem = useAppStore((s) => s.unblockItem);

  const [moveMode, setMoveMode] = useState(false);
  const [quickRadius, setQuickRadius] = useState<number>(100);
  const [forceLocalMap, setForceLocalMap] = useState(false);

  // Google Maps API yükleme durumu (anahtar + internet varsa Google Maps, yoksa otomatik OpenStreetMap/Leaflet)
  const [gmaps, setGmaps] = useState<any>(null);
  const [gmapsError, setGmapsError] = useState<string | null>(null);
  const apiKey = getGoogleMapsKey();

  useEffect(() => {
    if (forceLocalMap || !apiKey) {
      setGmaps(null);
      setGmapsError(null);
      return;
    }
    let cancelled = false;
    loadGoogleMaps(apiKey)
      .then((gm) => {
        if (!cancelled) {
          setGmaps(gm);
          setGmapsError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setGmaps(null);
          setGmapsError(err instanceof Error ? err.message : "Google Maps yüklenemedi");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiKey, forceLocalMap]);

  const mapMode: MapInteractionMode = pickZoneMode ? "risk" : moveMode ? "move" : "idle";
  const isNight = demoHour >= 21 || demoHour < 6;
  const inPilot = isInPilotDistrict(userLocation);

  const isoForHour = useMemo(() => {
    const d = new Date();
    d.setHours(demoHour, 10, 0, 0);
    return d.toISOString();
  }, [demoHour]);

  const pilotBusinesses = useMemo(
    () => (inPilot ? mockAdmin.safePointCatalog(isoForHour).businesses : []),
    [inPilot, isoForHour],
  );
  const pilotStreets = useMemo(() => (inPilot ? mockAdmin.streets(isoForHour) : []), [inPilot, isoForHour]);

  const blockedPoiIds = useMemo(
    () => new Set(blacklist.filter((b) => b.kind === "business").map((b) => (b.kind === "business" ? b.poi_id : ""))),
    [blacklist],
  );

  const resolvedBlacklist = useMemo(
    () =>
      blacklist
        .map((item) => {
          const center = resolveBlacklistCenter(item);
          return center ? { item, center } : null;
        })
        .filter((x): x is { item: BlacklistItem; center: LatLon } => x !== null),
    [blacklist],
  );

  const quantumPts = useMemo(() => routeToLatLons(route?.quantum_route), [route]);
  const classicalPts = useMemo(() => routeToLatLons(route?.classical_shortest_route), [route]);

  const quantumLine: LatLngExpression[] = useMemo(() => quantumPts.map((p) => [p.lat, p.lon]), [quantumPts]);
  const classicalLine: LatLngExpression[] = useMemo(() => classicalPts.map((p) => [p.lat, p.lon]), [classicalPts]);

  const fitPoints = useMemo(() => {
    const all = [...quantumLine, ...classicalLine];
    return all.length >= 2 ? all : [[userLocation.lat, userLocation.lon] as LatLngExpression];
  }, [quantumLine, classicalLine, userLocation]);

  const handleToggleRiskMode = () => {
    const next = !pickZoneMode;
    setPickZoneMode(next);
    if (next) setMoveMode(false);
  };

  const handleToggleMoveMode = () => {
    const next = !moveMode;
    setMoveMode(next);
    if (next) setPickZoneMode(false);
  };

  /** Tek dokunuşla Riskli Alan ekle — ekstra onay formu olmadan anında kırmızı çember + rota yenileme. */
  const handleInstantRiskZone = (lat: number, lon: number) => {
    const idx = blacklist.filter((b) => b.kind === "area").length + 1;
    void blockArea(lat, lon, `Riskli Alan #${idx}`, quickRadius);
  };

  const handleMoveUser = (lat: number, lon: number) => {
    setUserLocation({ lat, lon });
    setMoveMode(false);
  };

  const usingGoogle = Boolean(gmaps && !forceLocalMap);

  return (
    <div className="space-y-2">
      {/* Birleşik Harita Araç Çubuğu */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleRiskMode}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
              mapMode === "risk"
                ? "bg-red-600 border-red-500 text-white"
                : "bg-slate-900 border-slate-800 text-slate-300 hover:border-red-500/50"
            }`}
          >
            Riskli Alan
          </button>
          <button
            type="button"
            onClick={handleToggleMoveMode}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
              mapMode === "move"
                ? "bg-sky-600 border-sky-500 text-white"
                : "bg-slate-900 border-slate-800 text-slate-300 hover:border-sky-500/50"
            }`}
          >
            Konumu Taşı
          </button>
        </div>

        <div className="flex items-center gap-1">
          {QUICK_RADII.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setQuickRadius(r)}
              className={`px-2 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                quickRadius === r
                  ? "bg-red-500/20 border-red-500/60 text-red-200 font-bold"
                  : "bg-slate-900 border-slate-800 text-slate-400"
              }`}
            >
              {r}m
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDemoHour(isNight ? 14 : 23)}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            {isNight ? "Gece 23:00" : "Gündüz 14:00"}
          </button>
          <button
            type="button"
            onClick={() => (apiKey ? setForceLocalMap((v) => !v) : setActiveTab("settings"))}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer flex items-center gap-1.5 ${
              usingGoogle
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${usingGoogle ? "bg-emerald-400" : "bg-sky-400"}`} />
            {usingGoogle ? "Google Maps" : "OSM Harita"}
          </button>
        </div>
      </div>

      {/* Otomatik GPS durum bilgisi */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
        <span>
          {gpsStatus === "locating"
            ? "Gerçek konumun algılanıyor..."
            : gpsStatus === "gps"
              ? `GPS aktif (${userLocation.lat.toFixed(4)}, ${userLocation.lon.toFixed(4)}) · En güvenli nokta otomatik seçildi`
              : gpsStatus === "manual"
                ? `Seçili konum (${userLocation.lat.toFixed(4)}, ${userLocation.lon.toFixed(4)})`
                : "Konum izni bekleniyor · Yedek konum gösteriliyor"}
        </span>
      </div>

      {gmapsError && !forceLocalMap && (
        <div className="rounded-xl bg-amber-950/50 border border-amber-800/60 px-3 py-1.5 text-[11px] text-amber-200 flex items-center justify-between gap-2">
          <span>Google Maps yüklenemedi ({gmapsError}) · OSM harita aktif.</span>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className="underline font-semibold shrink-0 cursor-pointer"
          >
            Anahtarı kontrol et
          </button>
        </div>
      )}

      <div className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
        {/* Harita üstü aktif mod bilgisi */}
        {mapMode !== "idle" && (
          <div
            className={`absolute top-3 left-3 right-3 z-[500] rounded-xl px-3 py-2 text-xs flex items-center justify-between shadow-lg border ${
              mapMode === "risk"
                ? "bg-red-950/95 border-red-500/60 text-red-100"
                : "bg-sky-950/95 border-sky-500/60 text-sky-100"
            }`}
          >
            <span>
              {mapMode === "risk"
                ? `Haritada herhangi bir yere dokun → anında ${quickRadius} m riskli alan eklenir`
                : "Yeni konumunu seçmek için haritaya dokun"}
            </span>
            <button
              type="button"
              onClick={() => {
                setPickZoneMode(false);
                setMoveMode(false);
              }}
              className="ml-2 px-2 py-1 rounded-lg bg-slate-900/80 text-white font-medium cursor-pointer"
            >
              Bitti
            </button>
          </div>
        )}

        {/* Lejant */}
        <div className="absolute bottom-3 left-3 z-[400] bg-slate-950/90 backdrop-blur border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-200 flex flex-wrap gap-x-3 gap-y-1 pointer-events-none">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 h-1 rounded bg-emerald-500" />
            Güvenli Rota
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 h-0 border-t-2 border-dashed border-red-500" />
            En Kısa Yol
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500/40 border border-red-500" />
            Riskli Alan
          </span>
        </div>

        {/* ÇİFT KATMAN: Google Maps (anahtar + internet varsa) veya ücretsiz OpenStreetMap (Leaflet) */}
        {usingGoogle ? (
          <GoogleSafetyMap
            gmaps={gmaps}
            isNight={isNight}
            userLocation={userLocation}
            mapMode={mapMode}
            quantumPath={quantumPts}
            classicalPath={classicalPts}
            showQuantum={showQuantum}
            showClassical={showClassical}
            safePoints={nearbySafePoints}
            businesses={pilotBusinesses}
            targetPoiId={route?.target_safe_point.id}
            blacklist={resolvedBlacklist}
            blockedPoiIds={blockedPoiIds}
            onPickRiskPoint={handleInstantRiskZone}
            onMoveUser={handleMoveUser}
            onSelectTarget={(id) => setSelectedTargetPoiId(id)}
            onBlockBusiness={(id, name) => void blockBusiness(id, name, quickRadius)}
            onUnblock={(id) => void unblockItem(id)}
          />
        ) : (
          <MapContainer
            center={[userLocation.lat, userLocation.lon]}
            zoom={15}
            className="w-full h-full"
            zoomControl={true}
          >
            <TileLayer
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution="&copy; OpenStreetMap katkıcıları"
              className={isNight ? "osm-dark-tiles" : ""}
            />

            <FitToRoute points={fitPoints} center={userLocation} />
            <LeafletClickHandler
              mode={mapMode}
              onPickRisk={handleInstantRiskZone}
              onMoveUser={handleMoveUser}
            />

            {/* Pilot sokak ağı (yalnızca pilot bölgedeyken) */}
            {pilotStreets.map((s, idx) => (
              <Polyline
                key={idx}
                interactive={false}
                positions={[
                  [s.from.lat, s.from.lon],
                  [s.to.lat, s.to.lon],
                ]}
                pathOptions={{
                  color: s.safety >= 60 ? "#38bdf8" : s.safety >= 40 ? "#94a3b8" : "#f97316",
                  weight: 2,
                  opacity: 0.25,
                }}
              />
            ))}

            {/* Kişisel Kara Liste / Riskli Alan Çemberleri */}
            {resolvedBlacklist.map(({ item, center }) => (
              <Circle
                key={item.id}
                center={[center.lat, center.lon]}
                radius={item.radius_m}
                pathOptions={{
                  color: "#ef4444",
                  fillColor: "#ef4444",
                  fillOpacity: 0.24,
                  weight: 2,
                  dashArray: "4 4",
                }}
              >
                <Popup>
                  <div className="text-xs space-y-1.5 min-w-[160px]">
                    <div className="font-semibold text-red-400">
                      Riskli Alan · {item.label || (item.kind === "business" ? item.poi_id : "Alan")}
                    </div>
                    <div className="text-slate-300">Kaçınma yarıçapı: {item.radius_m} m</div>
                    <button
                      type="button"
                      onClick={() => void unblockItem(item.id)}
                      className="w-full mt-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                    >
                      Riskli Alanı Kaldır
                    </button>
                  </div>
                </Popup>
              </Circle>
            ))}

            {/* Klasik En Kısa Yol — Kırmızı Kesikli (interactive=false: risk modunda tıklamayı yutmaz) */}
            {showClassical && classicalLine.length >= 2 && (
              <Polyline
                interactive={false}
                positions={classicalLine}
                pathOptions={{ color: "#ef4444", weight: 4, dashArray: "8 8", opacity: 0.9 }}
              />
            )}

            {/* Güvenli Rota — Yeşil Kalın */}
            {showQuantum && quantumLine.length >= 2 && (
              <Polyline
                interactive={false}
                positions={quantumLine}
                pathOptions={{ color: "#10b981", weight: 6, opacity: 0.95 }}
              />
            )}

            {/* Kullanıcı Konumu */}
            <CircleMarker
              center={[userLocation.lat, userLocation.lon]}
              radius={9}
              pathOptions={{ color: "#ffffff", fillColor: "#0ea5e9", fillOpacity: 1, weight: 3 }}
            >
              <Tooltip permanent direction="bottom" offset={[0, 8]} className="map-poi-label">
                📍 Konumun
              </Tooltip>
              <Popup>
                <div className="text-xs">
                  <div className="font-semibold text-sky-400">Mevcut Konumun</div>
                  <div className="text-slate-300">
                    {userLocation.lat.toFixed(5)}, {userLocation.lon.toFixed(5)}
                  </div>
                </div>
              </Popup>
            </CircleMarker>

            {/* Çevrendeki Gerçek Güvenli Noktalar (Gerçek harita gibi ikon + kalıcı isim etiketi) */}
            {nearbySafePoints.map((sp) => {
              const meta = TYPE_META[sp.type];
              const isTarget = route?.target_safe_point.id === sp.id;
              const isBlocked = blockedPoiIds.has(sp.id);
              return (
                <CircleMarker
                  key={sp.id}
                  center={[sp.lat, sp.lon]}
                  radius={isTarget ? 11 : 8}
                  pathOptions={{
                    color: isTarget ? "#10b981" : isBlocked ? "#ef4444" : "#ffffff",
                    fillColor: !sp.open_now ? "#475569" : isBlocked ? "#dc2626" : meta.color,
                    fillOpacity: 0.95,
                    weight: isTarget ? 3 : 2,
                  }}
                >
                  <Tooltip
                    permanent
                    direction="top"
                    offset={[0, -8]}
                    className={`map-poi-label${isTarget ? " is-target" : ""}`}
                  >
                    {meta.icon} {shortName(sp.name)}
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-2 min-w-[180px]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-white">{sp.name}</div>
                          <div className="text-slate-400">
                            {meta.label} · {sp.open_now ? (sp.open_24_7 ? "7/24 Açık" : "Şu an açık") : "Kapalı"}
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold shrink-0">
                          {sp.area_safety_score}/100
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        {sp.open_now && !isBlocked && !isTarget && (
                          <button
                            type="button"
                            onClick={() => setSelectedTargetPoiId(sp.id)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                          >
                            Buraya Yönlen
                          </button>
                        )}
                        {!isBlocked && (
                          <button
                            type="button"
                            onClick={() => void blockBusiness(sp.id, sp.name, quickRadius)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-medium cursor-pointer"
                          >
                            Engelle / Kaçın
                          </button>
                        )}
                      </div>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

            {/* Pilot işletmeler (yalnızca pilot bölgedeyken) */}
            {pilotBusinesses.map((biz) => {
              const isBlocked = blockedPoiIds.has(biz.id);
              return (
                <CircleMarker
                  key={biz.id}
                  center={[biz.lat, biz.lon]}
                  radius={7}
                  pathOptions={{
                    color: isBlocked ? "#ef4444" : "#f8fafc",
                    fillColor: isBlocked ? "#991b1b" : "#64748b",
                    fillOpacity: 0.9,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-2 min-w-[170px]">
                      <div className="font-semibold text-white">{biz.name}</div>
                      <div className="text-slate-400">{isBlocked ? "Kişisel Kara Listede" : "İşletme"}</div>
                      {!isBlocked && (
                        <button
                          type="button"
                          onClick={() => void blockBusiness(biz.id, biz.name, quickRadius)}
                          className="w-full py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                        >
                          Engelle / Kaçın ({quickRadius} m)
                        </button>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}
          </MapContainer>
        )}
      </div>
    </div>
  );
}
