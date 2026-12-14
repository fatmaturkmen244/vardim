/**
 * Cihaz içi (on-device) tetikleyiciler — sensors-offline/trigger.py ile birebir aynı mantık.
 * - Sesli anahtar kelime algılama (tarayıcı SpeechRecognition metni üzerinde; ses kaydı sunucuya gitmez)
 * - 5 saniyelik yanlış alarm iptal sayacı
 * - Güç tuşuna 3x hızlı basış algılama (demo: F9 tuşu veya buton)
 */
export type TriggerSource = "voice" | "power_button" | "hidden_ui" | "fake_call" | "manual";

export const DEFAULT_KEYWORDS = ["imdat", "yardım et", "beni kurtarın", "tehlikedeyim"] as const;

export type TriggerState = "IDLE" | "PENDING" | "FIRED" | "CANCELLED";

export function normalizeTr(text: string): string {
  const lowered = text.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
  const stripped = lowered.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return stripped.trim().replace(/\s+/g, " ");
}

export class KeywordDetector {
  private readonly keywords: string[];

  constructor(keywords: readonly string[] = DEFAULT_KEYWORDS) {
    this.keywords = keywords.map(normalizeTr).filter(Boolean);
  }

  detect(transcript: string): boolean {
    const t = normalizeTr(transcript);
    return this.keywords.some((k) => t.includes(k));
  }
}

export interface TriggerOptions {
  cancelWindowMs?: number;
  pressCount?: number;
  pressGapMs?: number;
  clock?: () => number;
}

export class EmergencyTrigger {
  public state: TriggerState = "IDLE";
  public reason: TriggerSource | null = null;
  private deadline = 0;
  private presses: number[] = [];

  private readonly cancelWindowMs: number;
  private readonly pressCount: number;
  private readonly pressGapMs: number;
  private readonly clock: () => number;
  private readonly onFire: (source: TriggerSource) => void;

  constructor(onFire: (source: TriggerSource) => void, opts: TriggerOptions = {}) {
    this.onFire = onFire;
    this.cancelWindowMs = opts.cancelWindowMs ?? 5000;
    this.pressCount = opts.pressCount ?? 3;
    this.pressGapMs = opts.pressGapMs ?? 1000;
    this.clock = opts.clock ?? (() => performance.now());
  }

  start(reason: TriggerSource): boolean {
    if (this.state === "PENDING") return false;
    this.state = "PENDING";
    this.reason = reason;
    this.deadline = this.clock() + this.cancelWindowMs;
    return true;
  }

  cancel(): boolean {
    if (this.state !== "PENDING" || this.clock() >= this.deadline) return false;
    this.state = "CANCELLED";
    return true;
  }

  remainingMs(): number {
    if (this.state !== "PENDING") return 0;
    return Math.max(0, this.deadline - this.clock());
  }

  tick(): TriggerState {
    if (this.state === "PENDING" && this.clock() >= this.deadline) {
      this.state = "FIRED";
      this.onFire(this.reason ?? "manual");
    }
    return this.state;
  }

  onKeyword(transcript: string, detector = new KeywordDetector()): boolean {
    return detector.detect(transcript) && this.start("voice");
  }

  onPowerPress(): boolean {
    const now = this.clock();
    const windowMs = this.pressGapMs * (this.pressCount - 1);
    this.presses = this.presses.filter((t) => now - t <= windowMs);
    this.presses.push(now);
    if (this.presses.length >= this.pressCount) {
      this.presses = [];
      return this.start("power_button");
    }
    return false;
  }

  reset(): void {
    this.state = "IDLE";
    this.reason = null;
    this.presses = [];
  }
}
