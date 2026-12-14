import { useEffect, useRef } from "react";
import type { BlacklistItem, LatLon, SafePoint, SafePointType } from "../api/types";
import type { SafePointWithScore } from "../api/mock/server";

export type MapInteractionMode = "idle" | "risk" | "move";

const DARK_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#1d2432" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1d2432" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#94a3b8" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#334155" }] },
  { featureType: "road.arterial", elementType: "geometry", stylers: [{ color: "#475569" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0f172a" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#143026" }] },
];

const TYPE_META: Record<SafePointType, { label: string; color: string }> = {
  karakol: { label: "Karakol", color: "#3b82f6" },
  petrol: { label: "7/24 Petrol", color: "#f59e0b" },
  eczane: { label: "Nöbetçi Eczane", color: "#ec4899" },
  market: { label: "Market", color: "#8b5cf6" },
};

interface GoogleSafetyMapProps {
  gmaps: any;
  isNight: boolean;
  userLocation: LatLon;
  mapMode: MapInteractionMode;
  quantumPath: LatLon[];
  classicalPath: LatLon[];
  showQuantum: boolean;
  showClassical: boolean;
  safePoints: SafePointWithScore[];
  businesses: SafePoint[];
  targetPoiId?: string;
  blacklist: Array<{ item: BlacklistItem; center: LatLon }>;
  blockedPoiIds: Set<string>;
  onPickRiskPoint: (lat: number, lon: number) => void;
  onMoveUser: (lat: number, lon: number) => void;
  onSelectTarget: (poiId: string) => void;
  onBlockBusiness: (poiId: string, name: string) => void;
  onUnblock: (id: string) => void;
}

/**
 * Google Maps JavaScript API üzerinde Kuantum/Klasik rota kıyası, güvenli noktalar ve yasak bölgeler.
 */
export function GoogleSafetyMap(props: GoogleSafetyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const overlaysRef = useRef<any[]>([]);
  const infoWinRef = useRef<any>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Haritayı bir kez oluştur
  useEffect(() => {
    const el = containerRef.current;
    const gm = props.gmaps;
    if (!el || !gm) return;

    const map = new gm.Map(el, {
      center: { lat: props.userLocation.lat, lng: props.userLocation.lon },
      zoom: 15,
      disableDefaultUI: false,
      streetViewControl: false,
      mapTypeControl: false,
      fullscreenControl: false,
      zoomControl: true,
      clickableIcons: true,
      styles: props.isNight ? DARK_MAP_STYLE : [],
    });
    mapRef.current = map;
    infoWinRef.current = new gm.InfoWindow();

    const clickListener = map.addListener("click", (e: any) => {
      if (!e?.latLng) return;
      const lat = Number(e.latLng.lat().toFixed(6));
      const lon = Number(e.latLng.lng().toFixed(6));
      const p = propsRef.current;
      if (p.mapMode === "risk") {
        p.onPickRiskPoint(lat, lon);
      } else if (p.mapMode === "move") {
        p.onMoveUser(lat, lon);
      }
    });

    return () => {
      gm.event.removeListener(clickListener);
      overlaysRef.current.forEach((o) => o.setMap?.(null));
      overlaysRef.current = [];
      infoWinRef.current?.close();
      mapRef.current = null;
    };
  }, [props.gmaps]);

  // Gece/gündüz stilini güncelle
  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setOptions({ styles: props.isNight ? DARK_MAP_STYLE : [] });
  }, [props.isNight]);

  // Katmanları (rotalar, yasak çemberler, güvenli noktalar, kullanıcı) senkronize et
  useEffect(() => {
    const map = mapRef.current;
    const gm = props.gmaps;
    if (!map || !gm) return;

    // Eski katmanları temizle
    overlaysRef.current.forEach((o) => o.setMap?.(null));
    overlaysRef.current = [];

    const add = (overlay: any) => {
      overlaysRef.current.push(overlay);
      return overlay;
    };

    // 1) Kişisel Kara Liste Yasak Çemberleri
    for (const { item, center } of props.blacklist) {
      const circle = add(
        new gm.Circle({
          map,
          center: { lat: center.lat, lng: center.lon },
          radius: item.radius_m,
          strokeColor: "#ef4444",
          strokeOpacity: 0.9,
          strokeWeight: 2,
          fillColor: "#ef4444",
          fillOpacity: 0.24,
        }),
      );
      circle.addListener("click", () => {
        const div = document.createElement("div");
        div.style.cssText = "color:#0f172a;font-size:12px;min-width:150px;";
        div.innerHTML = `<div style="font-weight:700;color:#b91c1c;margin-bottom:4px;">Yasak Bölge · ${
          item.label || (item.kind === "business" ? item.poi_id : "Alan")
        }</div><div style="margin-bottom:8px;">Yarıçap: ${item.radius_m} m</div>`;
        const btn = document.createElement("button");
        btn.textContent = "Engeli Kaldır";
        btn.style.cssText =
          "width:100%;padding:6px 10px;border:0;border-radius:8px;background:#1e293b;color:#fff;font-weight:600;cursor:pointer;";
        btn.onclick = () => {
          infoWinRef.current?.close();
          propsRef.current.onUnblock(item.id);
        };
        div.appendChild(btn);
        infoWinRef.current.setContent(div);
        infoWinRef.current.setPosition({ lat: center.lat, lng: center.lon });
        infoWinRef.current.open(map);
      });
    }

    // 2) Klasik En Kısa Yol — Kırmızı Kesikli (risk/move modunda tıklamayı yutmaz)
    if (props.showClassical && props.classicalPath.length >= 2) {
      add(
        new gm.Polyline({
          map,
          path: props.classicalPath.map((p) => ({ lat: p.lat, lng: p.lon })),
          clickable: false,
          strokeOpacity: 0,
          icons: [
            {
              icon: { path: "M 0,-1 0,1", strokeOpacity: 0.95, strokeColor: "#ef4444", scale: 3.5 },
              offset: "0",
              repeat: "14px",
            },
          ],
          zIndex: 10,
        }),
      );
    }

    // 3) Kuantum En Güvenli Rota — Yeşil Kalın
    if (props.showQuantum && props.quantumPath.length >= 2) {
      add(
        new gm.Polyline({
          map,
          path: props.quantumPath.map((p) => ({ lat: p.lat, lng: p.lon })),
          clickable: false,
          strokeColor: "#10b981",
          strokeOpacity: 0.95,
          strokeWeight: 6,
          zIndex: 20,
        }),
      );
    }

    // 4) Kullanıcı Konumu
    add(
      new gm.Marker({
        map,
        position: { lat: props.userLocation.lat, lng: props.userLocation.lon },
        title: "Mevcut Konumun",
        icon: {
          path: gm.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: "#0ea5e9",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
        zIndex: 40,
      }),
    );

    // 5) Güvenli Noktalar
    for (const sp of props.safePoints) {
      const meta = TYPE_META[sp.type];
      const isTarget = props.targetPoiId === sp.id;
      const isBlocked = props.blockedPoiIds.has(sp.id);
      const marker = add(
        new gm.Marker({
          map,
          position: { lat: sp.lat, lng: sp.lon },
          title: sp.name,
          icon: {
            path: gm.SymbolPath.CIRCLE,
            scale: isTarget ? 10 : 8,
            fillColor: !sp.open_now ? "#475569" : isBlocked ? "#dc2626" : meta.color,
            fillOpacity: 0.95,
            strokeColor: isTarget ? "#10b981" : isBlocked ? "#ef4444" : "#ffffff",
            strokeWeight: isTarget ? 3 : 2,
          },
          zIndex: isTarget ? 35 : 25,
        }),
      );
      marker.addListener("click", () => {
        const div = document.createElement("div");
        div.style.cssText = "color:#0f172a;font-size:12px;min-width:170px;";
        div.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:4px;">
          <b>${sp.name}</b>
          <span style="padding:2px 6px;border-radius:6px;background:#d1fae5;color:#065f46;font-weight:700;">${sp.area_safety_score}/100</span>
        </div>
        <div style="color:#475569;margin-bottom:8px;">${meta.label} · ${
          sp.open_now ? (sp.open_24_7 ? "7/24 Açık" : "Şu an açık") : "Kapalı"
        }</div>`;
        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:6px;";
        if (sp.open_now && !isBlocked) {
          const b1 = document.createElement("button");
          b1.textContent = "Hedef Seç";
          b1.style.cssText =
            "flex:1;padding:6px 8px;border:0;border-radius:8px;background:#059669;color:#fff;font-weight:600;cursor:pointer;";
          b1.onclick = () => {
            infoWinRef.current?.close();
            propsRef.current.onSelectTarget(sp.id);
          };
          row.appendChild(b1);
        }
        if (!isBlocked) {
          const b2 = document.createElement("button");
          b2.textContent = "Engelle";
          b2.style.cssText =
            "flex:1;padding:6px 8px;border:0;border-radius:8px;background:#dc2626;color:#fff;font-weight:600;cursor:pointer;";
          b2.onclick = () => {
            infoWinRef.current?.close();
            propsRef.current.onBlockBusiness(sp.id, sp.name);
          };
          row.appendChild(b2);
        }
        div.appendChild(row);
        infoWinRef.current.setContent(div);
        infoWinRef.current.open(map, marker);
      });
    }

    // 6) Diğer İşletmeler (ör. Kafe X)
    for (const biz of props.businesses) {
      const isBlocked = props.blockedPoiIds.has(biz.id);
      const marker = add(
        new gm.Marker({
          map,
          position: { lat: biz.lat, lng: biz.lon },
          title: biz.name,
          icon: {
            path: gm.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: isBlocked ? "#991b1b" : "#64748b",
            fillOpacity: 0.9,
            strokeColor: isBlocked ? "#ef4444" : "#ffffff",
            strokeWeight: 2,
          },
          zIndex: 22,
        }),
      );
      marker.addListener("click", () => {
        const div = document.createElement("div");
        div.style.cssText = "color:#0f172a;font-size:12px;min-width:150px;";
        div.innerHTML = `<div style="font-weight:700;margin-bottom:4px;">${biz.name}</div>
          <div style="color:#475569;margin-bottom:8px;">${isBlocked ? "Kişisel Kara Listede" : "İşletme"}</div>`;
        if (!isBlocked) {
          const b = document.createElement("button");
          b.textContent = "Engelle / Kaçın";
          b.style.cssText =
            "width:100%;padding:6px 8px;border:0;border-radius:8px;background:#dc2626;color:#fff;font-weight:600;cursor:pointer;";
          b.onclick = () => {
            infoWinRef.current?.close();
            propsRef.current.onBlockBusiness(biz.id, biz.name);
          };
          div.appendChild(b);
        }
        infoWinRef.current.setContent(div);
        infoWinRef.current.open(map, marker);
      });
    }

    // Rotaya sığdır
    const allPts = [...props.quantumPath, ...props.classicalPath];
    if (allPts.length >= 2) {
      const bounds = new gm.LatLngBounds();
      for (const pt of allPts) bounds.extend({ lat: pt.lat, lng: pt.lon });
      map.fitBounds(bounds, 42);
    }
  }, [
    props.gmaps,
    props.userLocation,
    props.quantumPath,
    props.classicalPath,
    props.showQuantum,
    props.showClassical,
    props.safePoints,
    props.businesses,
    props.targetPoiId,
    props.blacklist,
    props.blockedPoiIds,
  ]);

  return <div ref={containerRef} className="w-full h-full" />;
}
