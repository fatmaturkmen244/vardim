import { useState } from "react";
import { DEFAULT_DURESS_PIN, DEFAULT_NORMAL_PIN, useAppStore } from "../store/useAppStore";
import { TriggerControls } from "./TriggerControls";

/**
 * Kullanıcı Ayarları:
 * - Hesap Makinesi Kamuflajı (isteğe bağlı, varsayılan olarak KAPALI).
 * - Kamuflaj etkinleştirildiğinde açılış PIN'i düzenlenebilir ve tek tıkla gizlenebilir.
 */
export function SettingsPanel() {
  const stealthEnabled = useAppStore((s) => s.stealthEnabled);
  const setStealthEnabled = useAppStore((s) => s.setStealthEnabled);
  const unlockPin = useAppStore((s) => s.unlockPin);
  const setUnlockPin = useAppStore((s) => s.setUnlockPin);
  const hideToCalculator = useAppStore((s) => s.hideToCalculator);

  const [pinInput, setPinInput] = useState(unlockPin);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSavePin = () => {
    setUnlockPin(pinInput);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Hesap Makinesi Kamuflajı Kartı */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-white">Hesap Makinesi Kamuflajı</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Varsayılan olarak uygulama doğrudan <span className="text-slate-200 font-medium">Vardım</span> olarak
              açılır. İsterseniz bu özelliği açarak uygulamanın girişini çalışan bir Hesap Makinesi gibi
              gizleyebilirsiniz.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={stealthEnabled}
            aria-label="Hesap Makinesi Kamuflajını Aç veya Kapat"
            onClick={() => setStealthEnabled(!stealthEnabled)}
            className={`relative shrink-0 w-12 h-7 rounded-full transition cursor-pointer ${
              stealthEnabled ? "bg-amber-500" : "bg-slate-700"
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow transform transition ${
                stealthEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div
          className={`rounded-xl px-3 py-2 text-xs border ${
            stealthEnabled
              ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
              : "bg-slate-950 border-slate-800 text-slate-400"
          }`}
        >
          Durum:{" "}
          <span className="font-semibold text-white">
            {stealthEnabled ? "Açık (Uygulama Hesap Makinesi olarak açılır)" : "Kapalı (Uygulama doğrudan Vardım açılır)"}
          </span>
        </div>

        {stealthEnabled && (
          <div className="space-y-3 pt-1 border-t border-slate-800">
            <div className="space-y-1.5">
              <label htmlFor="stealth-pin-input" className="block text-xs font-semibold text-slate-300">
                Gizli Açılış PIN&apos;i (Hesap Makinesinde <span className="font-mono text-amber-300">{unlockPin}=</span>)
              </label>
              <div className="flex gap-2">
                <input
                  id="stealth-pin-input"
                  type="text"
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  placeholder="Örn. 112"
                  className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={handleSavePin}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  {savedNotice ? "Kaydedildi" : "PIN Kaydet"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Alternatif giriş: Hesap Makinesinde <span className="font-mono text-slate-300">=</span> tuşuna 3 saniye
                basılı tutun.
              </p>
            </div>

            <button
              type="button"
              onClick={hideToCalculator}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold shadow cursor-pointer transition"
            >
              Şimdi Hesap Makinesine Gizle
            </button>
          </div>
        )}
      </div>

      {/* Sesli Anahtar Kelime & Güç Tuşu Tetikleyicileri */}
      <TriggerControls />

      {/* Varış & Baskı PIN Bilgisi */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Güvenlik PIN Bilgisi</h3>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
            <div className="text-[10px] text-slate-400">Normal Varış PIN</div>
            <div className="text-sm font-mono font-bold text-emerald-300 mt-0.5">{DEFAULT_NORMAL_PIN}</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-red-900/60 p-2.5">
            <div className="text-[10px] text-red-300">Baskı (Duress) PIN</div>
            <div className="text-sm font-mono font-bold text-red-400 mt-0.5">{DEFAULT_DURESS_PIN}</div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Baskı altında onay vermeniz gerekirse Duress PIN&apos;i girin; ekranda normal &quot;Güvendesiniz&quot; mesajı
          görünürken alarm arka planda sessizce yükseltilir.
        </p>
      </div>
    </div>
  );
}
