import { useEffect } from "react";
import { useAppStore, type PanelTab } from "../store/useAppStore";
import { SafetyMap } from "./SafetyMap";
import { RouteComparisonCard } from "./RouteComparisonCard";
import { BlacklistManager } from "./BlacklistManager";
import { SettingsPanel } from "./SettingsPanel";
import { DemoInspector } from "./DemoInspector";
import { ArrivalPinModal } from "./ArrivalPinModal";

const TABS: { id: PanelTab; label: string }[] = [
  { id: "map", label: "Harita" },
  { id: "blacklist", label: "Kara Liste" },
  { id: "settings", label: "Ayarlar" },
  { id: "demo", label: "Demo" },
];

export function SecurityPanel() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const stealthEnabled = useAppStore((s) => s.stealthEnabled);
  const hideToCalculator = useAppStore((s) => s.hideToCalculator);
  const activeEvent = useAppStore((s) => s.activeEvent);
  const triggerLoading = useAppStore((s) => s.triggerLoading);
  const triggerSilentAlarm = useAppStore((s) => s.triggerSilentAlarm);
  const pushLiveLocation = useAppStore((s) => s.pushLiveLocation);
  const openArrivalModal = useAppStore((s) => s.openArrivalModal);

  // Aktif alarmda sözleşmedeki location_update_interval_s aralığıyla canlı konum gönder
  useEffect(() => {
    if (!activeEvent) return;
    const ms = Math.max(5, activeEvent.location_update_interval_s || 15) * 1000;
    const id = window.setInterval(() => {
      void pushLiveLocation();
    }, ms);
    return () => window.clearInterval(id);
  }, [activeEvent, pushLiveLocation]);
  const lastUiBanner = useAppStore((s) => s.lastUiBanner);
  const clearBanner = useAppStore((s) => s.clearBanner);
  const setPickZoneMode = useAppStore((s) => s.setPickZoneMode);
  const pickZoneMode = useAppStore((s) => s.pickZoneMode);

  return (
    <div className="min-h-dvh w-full bg-slate-950 text-slate-100 flex flex-col">
      {/* Üst çubuk + Sekmeler (Android alt sistem tuşlarıyla çakışmaması için üstte) */}
      <header
        className="sticky top-0 z-[700] bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 pb-2.5 space-y-2.5"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_#10b981]" />
            <span className="font-bold text-base tracking-tight text-white">Vardım</span>
            {activeEvent && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 animate-pulse">
                ALARM AKTİF
              </span>
            )}
          </div>

          {/* Hesap Makinesi kamuflajı ayarlardan etkinse tek tıkla gizle */}
          {stealthEnabled && (
            <button
              type="button"
              onClick={hideToCalculator}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold shadow cursor-pointer transition"
            >
              Gizle (123)
            </button>
          )}
        </div>

        {/* Üst Sekme Menüsü */}
        <nav className="max-w-lg mx-auto grid grid-cols-4 gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeTab === t.id
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                  : "bg-slate-900/70 text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Bildirim bandı */}
      {lastUiBanner && (
        <div className="bg-emerald-950/90 border-b border-emerald-800/70 px-4 py-2">
          <div className="max-w-lg mx-auto flex items-center justify-between gap-2 text-xs text-emerald-200">
            <span>{lastUiBanner}</span>
            <button type="button" onClick={clearBanner} className="text-emerald-400 font-bold px-1 cursor-pointer">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Ana içerik */}
      <main
        className="flex-1 w-full max-w-lg mx-auto px-4 py-3 space-y-3"
        style={{ paddingBottom: "max(2rem, env(safe-area-inset-bottom))" }}
      >
        {/* Hızlı Acil Aksiyon Şeridi */}
        <div className="space-y-2">
          {!activeEvent ? (
            <button
              type="button"
              onClick={() => void triggerSilentAlarm("hidden_ui")}
              disabled={triggerLoading}
              className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-bold shadow cursor-pointer transition"
            >
              {triggerLoading ? "Gönderiliyor..." : "Sessiz Alarm Gönder"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={openArrivalModal}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow cursor-pointer transition"
              >
                Eve Vardım / Güvendeyim
              </button>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-[11px] text-slate-300">
                <span className="truncate">Canlı takip aktif ({activeEvent.notified_contacts} kişi)</span>
                <a
                  href={activeEvent.live_location_url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-sky-400 hover:text-sky-300 font-semibold underline"
                >
                  Canlı Harita ↗
                </a>
              </div>
            </>
          )}
        </div>

        {/* Sekme içerikleri */}
        {activeTab === "map" && (
          <div className="space-y-3">
            <SafetyMap />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPickZoneMode(!pickZoneMode)}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                  pickZoneMode
                    ? "bg-red-600 border-red-500 text-white"
                    : "bg-slate-900 border-slate-800 text-red-300 hover:border-red-500/50"
                }`}
              >
                {pickZoneMode ? "Haritadan Nokta Seçiliyor..." : "+ Haritadan Yasak Bölge Ekle"}
              </button>
              {activeEvent && (
                <button
                  type="button"
                  onClick={openArrivalModal}
                  className="px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/50 text-emerald-300 text-xs font-semibold cursor-pointer"
                >
                  Varış Onayı
                </button>
              )}
            </div>
            <RouteComparisonCard />
          </div>
        )}

        {activeTab === "blacklist" && <BlacklistManager />}
        {activeTab === "settings" && <SettingsPanel />}
        {activeTab === "demo" && <DemoInspector />}
      </main>

      {/* Varış & Duress PIN Modalı */}
      <ArrivalPinModal />
    </div>
  );
}
