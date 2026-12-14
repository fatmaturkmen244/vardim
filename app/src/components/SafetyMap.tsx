import { useEffect, useMemo, useState } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LatLngExpression } from "leaflet";
import { useAppStore } from "../store/useAppStore";
import { mockAdmin } from "../api/mock/server";
import { buildSampleDistrict, nodeIdFromPoi, toLatLon } from "../api/mock/cityGraph";
import type { BlacklistItem, Route, SafePointType } from "../api/types";

/** Hem v0.1 (`polyline`) hem v0.2 GeoJSON (`geometry.coordinates`) rota formatlarını destekler. */
function routeToLatLngs(r?: Route | null): LatLngExpression[] {
  if (!r) return [];
  if (r.polyline?.length) return r.polyline.map((p) => [p.lat, p.lon]);
  if (r.geometry?.type === "LineString" && r.geometry.coordinates?.length) {
    return r.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  }
  return [];
}

const TYPE_META: Record<SafePointType, { label: string; color: string; short: string }> = {
  karakol: { label: "Karakol", color: "#3b82f6", short: "Polis" },
  petrol: { label: "7/24 Petrol", color: "#f59e0b", short: "Petrol" },
  eczane: { label: "Nöbetçi Eczane", color: "#ec4899", short: "Eczane" },
  market: { label: "Market", color: "#8b5cf6", short: "Market" },
};

function resolveBlacklistCenter(item: BlacklistItem): { lat: number; lon: number } | null {
  if (item.kind === "area") return { lat: item.lat, lon: item.lon };
  const nid = nodeIdFromPoi(item.poi_id);
  if (nid === null) return null;
  const node = buildSampleDistrict().nodes.get(nid);
  return node ? toLatLon(node.x, node.y) : null;
}

function MapClickPicker({
  active,
  onPick,
}: {
  active: boolean;
  onPick: (lat: number, lon: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (active) {
        onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    },
  });
  return null;
}

function FitToRoute({ points }: { points: LatLngExpression[] }) {
  const map = useMap();
  const key = points.map((p) => (Array.isArray(p) ? p.join(",") : "")).join("|");
  useEffect(() => {
    if (points.length >= 2) {
      map.fitBounds(points as [number, number][], { padding: [36, 36], maxZoom: 16 });
    }
  }, [key, map]);
  return null;
}

export function SafetyMap() {
  const userLocation = useAppStore((s) => s.userLocation);
  const demoHour = useAppStore((s) => s.demoHour);
  const route = useAppStore((s) => s.route);
  const showClassical = useAppStore((s) => s.showClassical);
  const showQuantum = useAppStore((s) => s.showQuantum);
  const blacklist = useAppStore((s) => s.blacklist);
  const pickZoneMode = useAppStore((s) => s.pickZoneMode);
  const setPickZoneMode = useAppStore((s) => s.setPickZoneMode);
  const setSelectedTargetPoiId = useAppStore((s) => s.setSelectedTargetPoiId);
  const blockBusiness = useAppStore((s) => s.blockBusiness);
  const blockArea = useAppStore((s) => s.blockArea);
  const unblockItem = useAppStore((s) => s.unblockItem);

  const [pendingPoint, setPendingPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [zoneLabel, setZoneLabel] = useState("Kaçınma bölgesi");
  const [zoneRadius, setZoneRadius] = useState(80);

  const isoForHour = useMemo(() => {
    const d = new Date();
    d.setHours(demoHour, 10, 0, 0);
    return d.toISOString();
  }, [demoHour]);

  const catalog = useMemo(() => mockAdmin.safePointCatalog(isoForHour), [isoForHour]);
  const streets = useMemo(() => mockAdmin.streets(isoForHour), [isoForHour]);

  const blockedPoiIds = useMemo(
    () => new Set(blacklist.filter((b) => b.kind === "business").map((b) => (b.kind === "business" ? b.poi_id : ""))),
    [blacklist],
  );

  const quantumLine: LatLngExpression[] = useMemo(() => routeToLatLngs(route?.quantum_route), [route]);
  const classicalLine: LatLngExpression[] = useMemo(() => routeToLatLngs(route?.classical_shortest_route), [route]);

  const fitPoints = useMemo(() => {
    const all = [...quantumLine, ...classicalLine];
    return all.length >= 2 ? all : [[userLocation.lat, userLocation.lon] as LatLngExpression];
  }, [quantumLine, classicalLine, userLocation]);

  const handleConfirmZone = async () => {
    if (!pendingPoint) return;
    await blockArea(pendingPoint.lat, pendingPoint.lon, zoneLabel.trim() || "Yasak bölge", zoneRadius);
    setPendingPoint(null);
    setZoneLabel("Kaçınma bölgesi");
    setZoneRadius(80);
  };

  return (
    <div className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
      {/* Harita üstü mod bilgisi */}
      {pickZoneMode && (
        <div className="absolute top-3 left-3 right-3 z-[500] bg-red-950/95 border border-red-500/60 text-red-100 rounded-xl px-3 py-2 text-xs flex items-center justify-between shadow-lg">
          <span>Haritada kaçınmak istediğin noktaya dokun</span>
          <button
            type="button"
            onClick={() => {
              setPickZoneMode(false);
              setPendingPoint(null);
            }}
            className="ml-2 px-2 py-1 rounded-lg bg-red-800 text-white font-medium cursor-pointer"
          >
            İptal
          </button>
        </div>
      )}

      {/* Lejant */}
      <div className="absolute bottom-3 left-3 z-[400] bg-slate-950/90 backdrop-blur border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-200 flex flex-wrap gap-x-3 gap-y-1 pointer-events-none">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-1 rounded bg-emerald-500" />
          Kuantum Güvenli
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-0 border-t-2 border-dashed border-red-500" />
          Klasik En Kısa
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500/40 border border-red-500" />
          Kara Liste
        </span>
      </div>

      <MapContainer
        center={[userLocation.lat, userLocation.lon]}
        zoom={15}
        className="w-full h-full"
        zoomControl={false}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          attribution="&copy; OpenStreetMap &copy; CARTO"
        />

        <FitToRoute points={fitPoints} />
        <MapClickPicker
          active={pickZoneMode}
          onPick={(lat, lon) => setPendingPoint({ lat, lon })}
        />

        {/* Semt sokak ağı (arka plan referansı) */}
        {streets.map((s, idx) => (
          <Polyline
            key={idx}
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

        {/* Kişisel Kara Liste Yasak Bölgeleri (Kırmızı Çember) */}
        {blacklist.map((item) => {
          const center = resolveBlacklistCenter(item);
          if (!center) return null;
          return (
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
                    Yasak Bölge · {item.label || (item.kind === "business" ? item.poi_id : "Alan")}
                  </div>
                  <div className="text-slate-300">Kaçınma yarıçapı: {item.radius_m} m</div>
                  <button
                    type="button"
                    onClick={() => void unblockItem(item.id)}
                    className="w-full mt-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                  >
                    Engeli Kaldır
                  </button>
                </div>
              </Popup>
            </Circle>
          );
        })}

        {/* Klasik En Kısa Yol — Kırmızı Kesikli */}
        {showClassical && classicalLine.length >= 2 && (
          <Polyline
            positions={classicalLine}
            pathOptions={{ color: "#ef4444", weight: 4, dashArray: "8 8", opacity: 0.9 }}
          />
        )}

        {/* Kuantum En Güvenli Rota — Yeşil Kalın */}
        {showQuantum && quantumLine.length >= 2 && (
          <Polyline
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
          <Popup>
            <div className="text-xs">
              <div className="font-semibold text-sky-400">Mevcut Konumun</div>
              <div className="text-slate-300">
                {userLocation.lat.toFixed(5)}, {userLocation.lon.toFixed(5)}
              </div>
            </div>
          </Popup>
        </CircleMarker>

        {/* Güvenli Noktalar (Petrol, Market, Eczane, Karakol) */}
        {catalog.safePoints.map((sp) => {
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
                    {sp.open_now && !isBlocked && (
                      <button
                        type="button"
                        onClick={() => setSelectedTargetPoiId(sp.id)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                      >
                        Hedef Seç
                      </button>
                    )}
                    {!isBlocked && (
                      <button
                        type="button"
                        onClick={() => void blockBusiness(sp.id, sp.name, 120)}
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

        {/* Diğer İşletmeler (örn. Kafe X — fail bağlantılı olabilecek mekanlar) */}
        {catalog.businesses.map((biz) => {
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
                      onClick={() => void blockBusiness(biz.id, biz.name, 120)}
                      className="w-full py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                    >
                      Engelle / Kaçın (120 m)
                    </button>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {/* Haritadan yeni yasak bölge onay kartı */}
      {pendingPoint && (
        <div className="absolute inset-x-3 bottom-3 z-[600] bg-slate-900/95 border border-red-500/50 rounded-2xl p-3.5 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-red-300">Yeni Kaçınma Bölgesi Ekle</span>
            <span className="text-[10px] text-slate-400">
              {pendingPoint.lat.toFixed(4)}, {pendingPoint.lon.toFixed(4)}
            </span>
          </div>
          <input
            type="text"
            value={zoneLabel}
            onChange={(e) => setZoneLabel(e.target.value)}
            placeholder="Örn. Failin evinin sokağı"
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-400"
          />
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Yarıçap: {zoneRadius} m</span>
            <input
              type="range"
              min={30}
              max={250}
              step={10}
              value={zoneRadius}
              onChange={(e) => setZoneRadius(Number(e.target.value))}
              className="w-40 accent-red-500"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingPoint(null)}
              className="flex-1 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmZone()}
              className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
            >
              Bölgeyi Engelle
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
