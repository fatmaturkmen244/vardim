import { useMemo, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { mockAdmin } from "../api/mock/server";

export function BlacklistManager() {
  const blacklist = useAppStore((s) => s.blacklist);
  const nearbySafePoints = useAppStore((s) => s.nearbySafePoints);
  const demoHour = useAppStore((s) => s.demoHour);
  const blockBusiness = useAppStore((s) => s.blockBusiness);
  const unblockItem = useAppStore((s) => s.unblockItem);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setPickZoneMode = useAppStore((s) => s.setPickZoneMode);

  const [radius, setRadius] = useState(120);

  const isoForHour = useMemo(() => {
    const d = new Date();
    d.setHours(demoHour, 10, 0, 0);
    return d.toISOString();
  }, [demoHour]);

  const allPlaces = useMemo(() => {
    if (nearbySafePoints.length) return nearbySafePoints;
    const { safePoints, businesses } = mockAdmin.safePointCatalog(isoForHour);
    return [...businesses, ...safePoints];
  }, [nearbySafePoints, isoForHour]);

  const blockedPoiIds = useMemo(
    () => new Set(blacklist.filter((b) => b.kind === "business").map((b) => (b.kind === "business" ? b.poi_id : ""))),
    [blacklist],
  );

  const handlePickFromMap = () => {
    setActiveTab("map");
    setPickZoneMode(true);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Kişisel Kara Liste & Kaçınma Bölgeleri</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Fail veya tanıdık bağlantılı işletmeleri ve sokakları işaretle. Kuantum rota bunlardan{" "}
              <strong className="text-emerald-400">asla</strong> geçmez (ihlaller = 0).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePickFromMap}
          className="w-full py-2.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer transition"
        >
          + Haritadan Yasak Bölge İşaretle
        </button>
      </div>

      {/* Aktif kara liste */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Engellenenler ({blacklist.length})
          </h3>
        </div>

        {blacklist.length === 0 ? (
          <div className="text-xs text-slate-500 py-3 text-center">Henüz engellenen işletme veya bölge yok.</div>
        ) : (
          <div className="space-y-2">
            {blacklist.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-950 border border-red-900/50 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {item.label || (item.kind === "business" ? item.poi_id : "Yasak Bölge")}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {item.kind === "business" ? `İşletme (${item.poi_id})` : "Bölge"} · {item.radius_m} m yarıçap
                    {item.active_hours ? ` · ${item.active_hours.from}-${item.active_hours.to}` : " · Her zaman"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void unblockItem(item.id)}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                >
                  Kaldır
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Çevredeki işletmelerden hızlı engelleme */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Çevredeki İşletmeler
          </h3>
          <span className="text-[11px] text-slate-400">Yarıçap: {radius} m</span>
        </div>

        <input
          type="range"
          min={60}
          max={250}
          step={10}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          className="w-full accent-red-500"
        />

        <div className="space-y-2">
          {allPlaces.map((p) => {
            const isBlocked = blockedPoiIds.has(p.id);
            return (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2"
              >
                <div>
                  <div className="text-sm font-medium text-slate-100">{p.name}</div>
                  <div className="text-[11px] text-slate-500">{p.id}</div>
                </div>
                {isBlocked ? (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300">
                    Engelli
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void blockBusiness(p.id, p.name, radius)}
                    className="px-3 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-500 text-white text-xs font-medium cursor-pointer"
                  >
                    Engelle / Kaçın
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
