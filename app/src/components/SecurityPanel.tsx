import { useAppStore, type PanelTab } from "../store/useAppStore";
import { SafetyMap } from "./SafetyMap";
import { RouteComparisonCard } from "./RouteComparisonCard";
import { BlacklistManager } from "./BlacklistManager";
import { FakeCallSetup } from "./FakeCallSetup";
import { DemoInspector } from "./DemoInspector";
import { ArrivalPinModal } from "./ArrivalPinModal";
import { FakeCallOverlay } from "./FakeCallOverlay";

const TABS: { id: PanelTab; label: string }[] = [
  { id: "map", label: "Harita" },
  { id: "blacklist", label: "Kara Liste" },
  { id: "fakecall", label: "Sahte Arama" },
  { id: "demo", label: "Demo" },
];

export function SecurityPanel() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const hideToCalculator = useAppStore((s) => s.hideToCalculator);
  const activeEvent = useAppStore((s) => s.activeEvent);
  const triggerLoading = useAppStore((s) => s.triggerLoading);
  const triggerSilentAlarm = useAppStore((s) => s.triggerSilentAlarm);
  const openArrivalModal = useAppStore((s) => s.openArrivalModal);
  const lastUiBanner = useAppStore((s) => s.lastUiBanner);
  const clearBanner = useAppStore((s) => s.clearBanner);
  const setPickZoneMode = useAppStore((s) => s.setPickZoneMode);
  const pickZoneMode = useAppStore((s) => s.pickZoneMode);
  const startFakeCall = useAppStore((s) => s.startFakeCall);

  return (
    <div className="min-h-dvh w-full bg-slate-950 text-slate-100 flex flex-col">
      {/* Üst çubuk */}
      <header className="sticky top-0 z-[700] bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 py-3">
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

          {/* Tek tıkla Hesap Makinesine gizle */}
          <button
            type="button"
            onClick={hideToCalculator}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold shadow cursor-pointer transition"
          >
            Gizle (123)
          </button>
        </div>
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
      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-3 pb-24 space-y-3">
        {/* Hızlı Acil Aksiyon Şeridi */}
        <div className="grid grid-cols-2 gap-2">
          {!activeEvent ? (
            <button
              type="button"
              onClick={() => void triggerSilentAlarm("hidden_ui")}
              disabled={triggerLoading}
              className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-bold shadow cursor-pointer transition"
            >
              {triggerLoading ? "Gönderiliyor..." : "Sessiz Alarm Gönder"}
            </button>
          ) : (
            <button
              type="button"
              onClick={openArrivalModal}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer transition"
            >
              Eve Vardım / Güvendeyim
            </button>
          )}

          <button
            type="button"
            onClick={() => startFakeCall()}
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold cursor-pointer transition"
          >
            Hızlı Sahte Arama
          </button>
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
        {activeTab === "fakecall" && <FakeCallSetup />}
        {activeTab === "demo" && <DemoInspector />}
      </main>

      {/* Alt gezinme çubuğu */}
      <nav className="fixed bottom-0 inset-x-0 z-[700] bg-slate-950/95 backdrop-blur border-t border-slate-800 px-2 py-2">
        <div className="max-w-lg mx-auto grid grid-cols-4 gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeTab === t.id
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Modallar ve Tam Ekran Katmanlar */}
      <ArrivalPinModal />
      <FakeCallOverlay />
    </div>
  );
}
