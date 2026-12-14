import { useState } from "react";
import { useAppStore } from "../store/useAppStore";

/**
 * Güvenli Noktaya Varış ("Eve Vardım / Güvendeyim") & Duress PIN Modalı.
 *
 * Sözleşme kuralı:
 * - İstemci normal PIN ile duress PIN'i ASLA ayırt etmez.
 * - Her iki PIN de argon2id hash'i olarak `/api/emergency/arrived` uç noktasına gider.
 * - Sunucu yanıtı (`ui_message`) ve zamanlaması iki PIN için birebir aynıdır:
 *   ekranda "Güvendesiniz. Alarm kapatıldı." görünür; ancak duress PIN girildiyse
 *   arka planda `escalated_duress` tetiklenir ve canlı konum paylaşımı devam eder.
 */
export function ArrivalPinModal() {
  const open = useAppStore((s) => s.arrivalModalOpen);
  const close = useAppStore((s) => s.closeArrivalModal);
  const submitArrivalPin = useAppStore((s) => s.submitArrivalPin);
  const route = useAppStore((s) => s.route);

  const [pin, setPin] = useState("");
  const [status, setStatus] = useState<"arrived" | "cancelled">("arrived");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const append = (d: string) => {
    if (submitting || pin.length >= 4) return;
    setError(null);
    setPin((p) => p + d);
  };

  const backspace = () => {
    if (submitting) return;
    setError(null);
    setPin((p) => p.slice(0, -1));
  };

  const handleSubmit = async () => {
    if (pin.length < 4 || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await submitArrivalPin(pin, status);
    setSubmitting(false);
    setPin("");
    if (!res.ok) {
      setError(res.message);
    }
  };

  return (
    <div className="fixed inset-0 z-[900] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-[360px] rounded-3xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Eve Vardım / Güvendeyim</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {route?.target_safe_point
                ? `${route.target_safe_point.name} noktasına ulaştığını onaylamak için 4 haneli PIN'ini gir.`
                : "Alarmı kapatmak için 4 haneli güvenlik PIN'ini gir."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin("");
              setError(null);
              close();
            }}
            className="text-slate-400 hover:text-white text-lg px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Durum seçimi */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setStatus("arrived")}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              status === "arrived"
                ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Güvenli Noktaya Vardım
          </button>
          <button
            type="button"
            onClick={() => setStatus("cancelled")}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              status === "cancelled"
                ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Yanlış Alarm
          </button>
        </div>

        {/* PIN noktaları */}
        <div className="flex items-center justify-center gap-4 py-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border-2 transition ${
                i < pin.length ? "bg-emerald-400 border-emerald-400 scale-110" : "border-slate-600"
              }`}
            />
          ))}
        </div>

        {error && <div className="text-center text-xs text-red-400 font-medium">{error}</div>}

        {/* Sayısal tuş takımı */}
        <div className="grid grid-cols-3 gap-2.5">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => append(d)}
              className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-lg font-semibold cursor-pointer active:scale-95 transition"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={backspace}
            className="h-12 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-sm font-medium cursor-pointer"
          >
            Sil
          </button>
          <button
            type="button"
            onClick={() => append("0")}
            className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-lg font-semibold cursor-pointer active:scale-95 transition"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={pin.length < 4 || submitting}
            className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold cursor-pointer"
          >
            {submitting ? "..." : "Onayla"}
          </button>
        </div>
      </div>
    </div>
  );
}
