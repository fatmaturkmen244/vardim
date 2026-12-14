import { useEffect, useState } from "react";
import { mockAdmin } from "../api/mock/server";
import { apiMode } from "../api/client";
import { DEFAULT_DURESS_PIN, DEFAULT_NORMAL_PIN, useAppStore } from "../store/useAppStore";

/**
 * Hackathon demo ve test paneli:
 * - Mock sunucunun arka plan olay günlüğünü (duress PIN yükseltmesi dahil) canlı gösterir.
 * - Gece/gündüz saatini, çözücü kesintisini (503 -> offline_cache) ve gizli açılış PIN'ini yönetir.
 */
export function DemoInspector() {
  const demoHour = useAppStore((s) => s.demoHour);
  const setDemoHour = useAppStore((s) => s.setDemoHour);
  const unlockPin = useAppStore((s) => s.unlockPin);
  const setUnlockPin = useAppStore((s) => s.setUnlockPin);
  const refreshRoute = useAppStore((s) => s.refreshRoute);
  const fetchBlacklist = useAppStore((s) => s.fetchBlacklist);

  const [pinInput, setPinInput] = useState(unlockPin);
  const [, setTick] = useState(0);

  useEffect(() => {
    const unsub = mockAdmin.subscribe(() => setTick((t) => t + 1));
    return () => {
      unsub();
    };
  }, []);

  const logs = mockAdmin.getLog();
  const events = mockAdmin.getEvents();
  const flags = mockAdmin.getFlags();

  return (
    <div className="space-y-4">
      {/* PIN Referans Kartı */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Demo & Jüri Kontrol Paneli</h2>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
            API: {apiMode}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
            <div className="text-[10px] text-slate-400">Kamuflaj PIN</div>
            <div className="text-sm font-mono font-bold text-amber-300 mt-0.5">{unlockPin}=</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
            <div className="text-[10px] text-slate-400">Normal Varış</div>
            <div className="text-sm font-mono font-bold text-emerald-300 mt-0.5">{DEFAULT_NORMAL_PIN}</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-red-900/60 p-2.5">
            <div className="text-[10px] text-red-300">Duress (Baskı)</div>
            <div className="text-sm font-mono font-bold text-red-400 mt-0.5">{DEFAULT_DURESS_PIN}</div>
          </div>
        </div>

        {/* Kamuflaj PIN güncelle */}
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder="Yeni kamuflaj PIN"
            className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
          />
          <button
            type="button"
            onClick={() => setUnlockPin(pinInput)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
          >
            PIN Kaydet
          </button>
        </div>
      </div>

      {/* Senaryo Simülasyonu */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Senaryo Kontrolleri</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setDemoHour(23)}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              demoHour === 23
                ? "bg-indigo-500/20 border-indigo-400 text-indigo-200"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Gece 23:10 (Market kapalı)
          </button>
          <button
            type="button"
            onClick={() => setDemoHour(14)}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              demoHour === 14
                ? "bg-amber-500/20 border-amber-400 text-amber-200"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Gündüz 14:10 (Market açık)
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              mockAdmin.setFlags({ solverDown: !flags.solverDown });
              void refreshRoute();
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
              flags.solverDown
                ? "bg-red-500/20 border-red-500 text-red-200"
                : "bg-slate-950 border-slate-800 text-slate-300"
            }`}
          >
            {flags.solverDown ? "503 Çözücü Hatası: AÇIK" : "503 Çözücü Hatası Test Et"}
          </button>
          <button
            type="button"
            onClick={() => {
              mockAdmin.reset();
              void fetchBlacklist();
              void refreshRoute();
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            Mock Veriyi Sıfırla
          </button>
        </div>
      </div>

      {/* Sunucu Olay Durumları (Duress kanıtı) */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Arka Plan Sunucu Olayları ({events.length})
        </h3>
        {events.length === 0 ? (
          <div className="text-xs text-slate-500">Henüz acil durum olayı tetiklenmedi.</div>
        ) : (
          <div className="space-y-1.5">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-mono text-slate-300">{ev.id.slice(0, 14)}...</div>
                  <div className="text-[11px] text-slate-500">
                    Kaynak: {ev.trigger_source} · Pil: %{ev.battery_pct}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    ev.status === "escalated_duress" || ev.status === "escalated_bad_pin"
                      ? "bg-red-500/25 text-red-300 border border-red-500/40"
                      : ev.status === "active"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                  }`}
                >
                  {ev.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Canlı Bildirim / Sunucu Günlüğü */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Güvenilir Kişi & Sunucu Günlüğü
        </h3>
        {logs.length === 0 ? (
          <div className="text-xs text-slate-500">Henüz kayıt yok.</div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {logs.map((entry, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3 py-2 text-xs border ${
                  entry.level === "alert"
                    ? "bg-red-950/60 border-red-800 text-red-200"
                    : entry.level === "notify"
                      ? "bg-emerald-950/40 border-emerald-900 text-emerald-200"
                      : "bg-slate-950 border-slate-800 text-slate-300"
                }`}
              >
                <div className="text-[10px] opacity-60 font-mono">{entry.at.slice(11, 19)}</div>
                <div>{entry.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
