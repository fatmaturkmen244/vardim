import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";

const FAKE_SCRIPT_LINES = [
  "Alo? Neredesin canım?",
  "Tamam, köşedeyim, iki dakikaya oradayım.",
  "Telefonu kapatma, ana caddeye doğru yürümeye devam et.",
  "Tamam seni görüyorum, geldim sayılır.",
];

function formatTimer(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

/**
 * Gerçekçi gelen arama ve aktif görüşme ekranı.
 * Kabul edince önce `/assets/audio/fake-call.mp3` çalmayı dener, yoksa Web Speech API (tr-TR)
 * ile gerçekçi konuşma replikleri okur.
 */
export function FakeCallOverlay() {
  const active = useAppStore((s) => s.fakeCallActive);
  const callerName = useAppStore((s) => s.fakeCallerName);
  const callerSubtitle = useAppStore((s) => s.fakeCallerSubtitle);
  const endFakeCall = useAppStore((s) => s.endFakeCall);
  const triggerSilentAlarm = useAppStore((s) => s.triggerSilentAlarm);
  const activeEvent = useAppStore((s) => s.activeEvent);

  const [phase, setPhase] = useState<"ringing" | "connected">("ringing");
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);

  const ringIntervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speechTimersRef = useRef<number[]>([]);

  const stopAllAudio = () => {
    if (ringIntervalRef.current) {
      window.clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    for (const id of speechTimersRef.current) window.clearTimeout(id);
    speechTimersRef.current = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  // Zil sesi (Web Audio API — dosya gerektirmez)
  useEffect(() => {
    if (!active) {
      stopAllAudio();
      setPhase("ringing");
      setElapsed(0);
      return;
    }
    if (phase !== "ringing") return;

    const playTone = () => {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const ctx = audioCtxRef.current ?? new Ctx();
        audioCtxRef.current = ctx;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.frequency.value = 440;
        osc2.frequency.value = 480;
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start();
        osc2.start();
        osc1.stop(ctx.currentTime + 0.9);
        osc2.stop(ctx.currentTime + 0.9);
      } catch {
        /* kullanıcı etkileşimi öncesi tarayıcı engelleyebilir */
      }
    };

    playTone();
    ringIntervalRef.current = window.setInterval(playTone, 2400);

    return () => {
      if (ringIntervalRef.current) {
        window.clearInterval(ringIntervalRef.current);
        ringIntervalRef.current = null;
      }
    };
  }, [active, phase]);

  // Görüşme sayacı
  useEffect(() => {
    if (!active || phase !== "connected") return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [active, phase]);

  useEffect(() => () => stopAllAudio(), []);

  if (!active) return null;

  const speakFallbackScript = () => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    FAKE_SCRIPT_LINES.forEach((line, idx) => {
      const t = window.setTimeout(() => {
        const u = new SpeechSynthesisUtterance(line);
        u.lang = "tr-TR";
        u.rate = 0.96;
        u.volume = muted ? 0 : 1;
        window.speechSynthesis.speak(u);
      }, idx * 4500 + 600);
      speechTimersRef.current.push(t);
    });
  };

  const handleAccept = async () => {
    stopAllAudio();
    setPhase("connected");
    setElapsed(0);
    // Önce assets/audio/fake-call.mp3 varsa çal, yoksa Web Speech ile gerçekçi konuşma oynat.
    try {
      const audio = new Audio("/assets/audio/fake-call.mp3");
      audioElRef.current = audio;
      await audio.play();
    } catch {
      audioElRef.current = null;
      speakFallbackScript();
    }
  };

  const handleHangup = () => {
    stopAllAudio();
    endFakeCall();
  };

  return (
    <div className="fixed inset-0 z-[1000] bg-gradient-to-b from-slate-900 via-slate-950 to-black text-white flex flex-col justify-between py-12 px-6">
      {/* Üst: Arayan bilgisi */}
      <div className="flex flex-col items-center text-center pt-6 space-y-2">
        <div className="w-24 h-24 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-4xl font-semibold text-slate-200 shadow-lg">
          {callerName.slice(0, 1).toUpperCase()}
        </div>
        <div className="text-3xl font-semibold tracking-tight pt-2">{callerName}</div>
        <div className="text-sm text-slate-400">
          {phase === "ringing" ? `${callerSubtitle} · Gelen arama...` : formatTimer(elapsed)}
        </div>
      </div>

      {/* Orta: Görüşme tuşları (kabul edilince) */}
      {phase === "connected" ? (
        <div className="max-w-[300px] w-full mx-auto grid grid-cols-3 gap-5 text-center">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <span
              className={`w-16 h-16 rounded-full flex items-center justify-center text-lg ${
                muted ? "bg-white text-black" : "bg-slate-800/90 text-white"
              }`}
            >
              {muted ? "🔇" : "🎙️"}
            </span>
            <span className="text-xs text-slate-300">Sessiz</span>
          </button>

          {/* Sessiz alarm gizli tetikleyici ("Tuşlar" görünümü) */}
          <button
            type="button"
            onClick={() => {
              if (!activeEvent) void triggerSilentAlarm("fake_call");
            }}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
            title="Sessiz alarm gönder"
          >
            <span className="w-16 h-16 rounded-full bg-slate-800/90 text-white flex items-center justify-center text-lg">
              ⌨️
            </span>
            <span className="text-xs text-slate-300">Tuşlar</span>
          </button>

          <button
            type="button"
            onClick={() => setSpeaker((s) => !s)}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <span
              className={`w-16 h-16 rounded-full flex items-center justify-center text-lg ${
                speaker ? "bg-white text-black" : "bg-slate-800/90 text-white"
              }`}
            >
              🔊
            </span>
            <span className="text-xs text-slate-300">Hoparlör</span>
          </button>
        </div>
      ) : (
        <div className="text-center text-xs text-slate-500">Kabul ettiğinde gerçekçi konuşma sesi başlar</div>
      )}

      {/* Alt: Kabul Et / Reddet / Kapat */}
      <div className="pb-4">
        {phase === "ringing" ? (
          <div className="max-w-[280px] mx-auto flex items-center justify-between">
            <button
              type="button"
              onClick={handleHangup}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span className="w-18 h-18 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-2xl shadow-lg">
                ✕
              </span>
              <span className="text-xs text-slate-300">Reddet</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAccept()}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span className="w-18 h-18 rounded-full bg-emerald-500 hover:bg-emerald-400 flex items-center justify-center text-2xl shadow-lg animate-pulse">
                📞
              </span>
              <span className="text-xs text-slate-300">Kabul Et</span>
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleHangup}
              className="w-18 h-18 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-2xl shadow-lg cursor-pointer"
              aria-label="Aramayı Sonlandır"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
