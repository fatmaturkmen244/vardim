import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";

const PRESETS = [
  { name: "Abim", subtitle: "Cep Telefonu" },
  { name: "Annem", subtitle: "Cep Telefonu" },
  { name: "Babam", subtitle: "Mobil" },
  { name: "Ev Arkadaşım", subtitle: "WhatsApp Sesli" },
];

export function FakeCallSetup() {
  const callerName = useAppStore((s) => s.fakeCallerName);
  const callerSubtitle = useAppStore((s) => s.fakeCallerSubtitle);
  const setFakeCaller = useAppStore((s) => s.setFakeCaller);
  const startFakeCall = useAppStore((s) => s.startFakeCall);

  const [countdown, setCountdown] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const scheduleCall = (delaySec: number) => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (delaySec === 0) {
      setCountdown(null);
      startFakeCall();
      return;
    }
    setCountdown(delaySec);
    timerRef.current = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          timerRef.current = null;
          startFakeCall();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-white">Sahte Arama (Fake Call)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tehlikeli bir ortamdan çıkmak için gerçekçi gelen arama başlatır. Kabul edildiğinde zaman sayacı ve
            konuşma sesi devreye girer. Görüşme içindeki <strong>Tuşlar</strong> ikonu sessiz alarmı tetikler.
          </p>
        </div>

        {/* Hızlı şablonlar */}
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => setFakeCaller(p.name, p.subtitle)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                callerName === p.name
                  ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300"
                  : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {/* Özel arayan adı */}
        <div className="space-y-2 pt-1">
          <label className="block text-[11px] font-semibold text-slate-400">Arayan Adı</label>
          <input
            type="text"
            value={callerName}
            onChange={(e) => setFakeCaller(e.target.value, callerSubtitle)}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            placeholder="Örn. Abim"
          />
          <label className="block text-[11px] font-semibold text-slate-400">Alt Bilgi</label>
          <input
            type="text"
            value={callerSubtitle}
            onChange={(e) => setFakeCaller(callerName, e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            placeholder="Örn. Cep Telefonu"
          />
        </div>

        {/* Başlat butonları */}
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => scheduleCall(0)}
            className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
          >
            Şimdi Çaldır
          </button>
          <button
            type="button"
            onClick={() => scheduleCall(5)}
            className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold cursor-pointer"
          >
            {countdown !== null ? `${countdown} sn sonra...` : "5 sn Gecikmeli"}
          </button>
        </div>
      </div>
    </div>
  );
}
