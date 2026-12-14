import { create } from "zustand";
import type { TriggerSource } from "../api/types";
import { DEFAULT_KEYWORDS, EmergencyTrigger, KeywordDetector } from "../lib/triggers";
import { useAppStore } from "./useAppStore";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const detector = new KeywordDetector(DEFAULT_KEYWORDS);
let recognition: SpeechRecognitionLike | null = null;
let tickInterval: number | null = null;

const trigger = new EmergencyTrigger((source) => {
  if (tickInterval !== null) {
    window.clearInterval(tickInterval);
    tickInterval = null;
  }
  useTriggerStore.setState({ pending: null });
  void useAppStore.getState().triggerSilentAlarm(source);
});

function startCountdownLoop() {
  if (tickInterval !== null) window.clearInterval(tickInterval);
  const update = () => {
    const st = trigger.tick();
    if (st === "PENDING" && trigger.reason) {
      useTriggerStore.setState({ pending: { source: trigger.reason, remainingMs: trigger.remainingMs() } });
    } else if (tickInterval !== null) {
      window.clearInterval(tickInterval);
      tickInterval = null;
      useTriggerStore.setState({ pending: null });
    }
  };
  update();
  tickInterval = window.setInterval(update, 100);
}

interface TriggerStoreState {
  voiceSupported: boolean;
  voiceListening: boolean;
  voiceError: string | null;
  lastTranscript: string;
  pending: { source: TriggerSource; remainingMs: number } | null;

  toggleVoice: () => void;
  stopVoice: () => void;
  feedTranscript: (text: string) => void;
  pressPowerButton: () => void;
  cancelPending: () => void;
}

export const useTriggerStore = create<TriggerStoreState>((set, get) => ({
  voiceSupported: typeof window !== "undefined" && getSpeechCtor() !== null,
  voiceListening: false,
  voiceError: null,
  lastTranscript: "",
  pending: null,

  toggleVoice() {
    if (get().voiceListening) {
      get().stopVoice();
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      set({ voiceError: "Tarayıcı Web Speech API desteklemiyor (Chrome/Edge kullanın veya metinle test edin)." });
      return;
    }
    const rec = new Ctor();
    rec.lang = "tr-TR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1];
      const text = last?.[0]?.transcript ?? "";
      if (text) get().feedTranscript(text);
    };
    rec.onerror = (ev) => {
      if (ev.error !== "no-speech") {
        set({ voiceError: `Mikrofon hatası: ${ev.error}`, voiceListening: false });
      }
    };
    rec.onend = () => {
      if (get().voiceListening && recognition === rec) {
        try {
          rec.start();
        } catch {
          set({ voiceListening: false });
        }
      }
    };
    try {
      rec.start();
      recognition = rec;
      set({ voiceListening: true, voiceError: null });
    } catch {
      set({ voiceError: "Mikrofon başlatılamadı.", voiceListening: false });
    }
  },

  stopVoice() {
    const rec = recognition;
    recognition = null;
    set({ voiceListening: false });
    try {
      rec?.stop();
    } catch {
      /* zaten durmuş */
    }
  },

  feedTranscript(text: string) {
    set({ lastTranscript: text });
    if (trigger.onKeyword(text, detector)) {
      startCountdownLoop();
    }
  },

  pressPowerButton() {
    if (trigger.onPowerPress()) {
      startCountdownLoop();
    }
  },

  cancelPending() {
    if (trigger.cancel()) {
      if (tickInterval !== null) {
        window.clearInterval(tickInterval);
        tickInterval = null;
      }
      trigger.reset();
      set({ pending: null });
    }
  },
}));
