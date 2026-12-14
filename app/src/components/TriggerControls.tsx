import { useEffect, useState } from "react";
import { DEFAULT_KEYWORDS } from "../lib/triggers";
import { useTriggerStore } from "../store/useTriggerStore";

/**
 * Uygulama genelinde aktif olan tetikleyici dinleyici + 5 saniyelik yanlış alarm iptal katmanı.
 * Hesap Makinesi ekranında bile F9 tuşuna 3x hızlı basışla çalışır.
 */
export function TriggerRuntime() {
  const pending = useTriggerStore((s) => s.pending);
  const pressPowerButton = useTriggerStore((s) => s.pressPowerButton);
  const cancelPending = useTriggerStore((s) => s.cancelPending);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F9" || e.key === "Power") {
        e.preventDefault();
        pressPowerButton();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pressPowerButton]);

  if (!pending) return null;

  const secs = Math.max(1, Math.ceil(pending.remainingMs / 1000));
  const label = pending.source === "voice" ? "Sesli Anahtar Kelime" : "Güç Tuşu (3x)";

  return (
    <div className="fixed inset-x-0 bottom-20 z-[1200] px-4 pointer-events-none">
      <div className="max-w-md mx-auto pointer-events-auto rounded-2xl bg-red-950/95 border border-red-500/70 shadow-2xl p-4 space-y-3 text-white">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-red-300">{label} Algılandı</div>
            <div className="text-sm font-semibold mt-0.5">
              Sessiz alarm <span className="font-mono text-amber-300">{secs} sn</span> içinde gönderilecek
            </div>
          </div>
          <div className="w-10 h-10 rounded-full bg-red-600/40 border border-red-400 flex items-center justify-center font-mono font-bold text-lg">
            {secs}
          </div>
        </div>
        <button
          type="button"
          onClick={cancelPending}
          className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs font-bold cursor-pointer transition"
        >
          Yanlış Alarm — İptal Et
        </button>
      </div>
    </div>
  );
}

/**
 * Ayarlar ekranı içinde sesli anahtar kelime + güç tuşu 3x kontrol kartı.
 */
export function TriggerControls() {
  const voiceSupported = useTriggerStore((s) => s.voiceSupported);
  const voiceListening = useTriggerStore((s) => s.voiceListening);
  const voiceError = useTriggerStore((s) => s.voiceError);
  const lastTranscript = useTriggerStore((s) => s.lastTranscript);
  const toggleVoice = useTriggerStore((s) => s.toggleVoice);
  const feedTranscript = useTriggerStore((s) => s.feedTranscript);
  const pressPowerButton = useTriggerStore((s) => s.pressPowerButton);

  const [simText, setSimText] = useState("");

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Acil Tetikleyiciler (Cihaz İçi · 5 sn İptal)
        </h3>
        <span className="text-[10px] font-mono text-slate-500">Ses sunucuya gitmez</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          className={`py-2.5 px-3 rounded-xl text-xs font-semibold border cursor-pointer transition ${
            voiceListening
              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 animate-pulse"
              : "bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600"
          }`}
        >
          {voiceListening ? "Dinleniyor (Durdur)" : voiceSupported ? "Sesli Dinlemeyi Aç" : "Mikrofon Desteklenmiyor"}
        </button>

        <button
          type="button"
          onClick={pressPowerButton}
          className="py-2.5 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold cursor-pointer transition"
        >
          Güç Tuşu Bas (3x / F9)
        </button>
      </div>

      <div className="text-[11px] text-slate-400">
        Anahtar kelimeler: <span className="text-slate-200 font-mono">{DEFAULT_KEYWORDS.join(", ")}</span>
      </div>

      {lastTranscript && (
        <div className="text-[11px] text-slate-300 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
          Son algılanan: <span className="font-mono text-emerald-300">{lastTranscript}</span>
        </div>
      )}

      {voiceError && <div className="text-[11px] text-amber-300">{voiceError}</div>}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (simText.trim()) {
            feedTranscript(simText);
            setSimText("");
          }
        }}
      >
        <input
          type="text"
          value={simText}
          onChange={(e) => setSimText(e.target.value)}
          placeholder='Ses simülasyonu (ör. "imdat")'
          className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
        >
          Test Et
        </button>
      </form>
    </div>
  );
}
