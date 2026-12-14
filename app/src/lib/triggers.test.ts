import { describe, expect, it } from "vitest";
import { EmergencyTrigger, KeywordDetector } from "./triggers";
import type { TriggerSource } from "../api/types";

function makeClock() {
  let t = 0;
  return {
    now: () => t,
    set: (v: number) => {
      t = v;
    },
  };
}

describe("triggers (on-device)", () => {
  it("detects Turkish keywords case-insensitively", () => {
    const d = new KeywordDetector();
    expect(d.detect("Lütfen YARDIM ET bana")).toBe(true);
    expect(d.detect("İMDAT")).toBe(true);
    expect(d.detect("günaydın nasılsın")).toBe(false);
  });

  it("cancels within 5s window and does not fire", () => {
    const c = makeClock();
    const fired: TriggerSource[] = [];
    const tr = new EmergencyTrigger((s) => fired.push(s), { clock: c.now });
    expect(tr.onKeyword("imdat")).toBe(true);
    c.set(3000);
    expect(tr.cancel()).toBe(true);
    expect(tr.tick()).toBe("CANCELLED");
    c.set(10000);
    expect(fired).toEqual([]);
  });

  it("fires after 5s and refuses late cancel", () => {
    const c = makeClock();
    const fired: TriggerSource[] = [];
    const tr = new EmergencyTrigger((s) => fired.push(s), { clock: c.now });
    tr.start("voice");
    c.set(4900);
    expect(tr.tick()).toBe("PENDING");
    c.set(5000);
    expect(tr.tick()).toBe("FIRED");
    expect(fired).toEqual(["voice"]);
    expect(tr.cancel()).toBe(false);
  });

  it("triggers on 3 rapid power presses and ignores slow presses", () => {
    const c = makeClock();
    const tr = new EmergencyTrigger(() => {}, { clock: c.now });
    expect(tr.onPowerPress()).toBe(false);
    c.set(500);
    expect(tr.onPowerPress()).toBe(false);
    c.set(1000);
    expect(tr.onPowerPress()).toBe(true);
    expect(tr.state).toBe("PENDING");

    tr.reset();
    for (let i = 0; i < 3; i++) {
      c.set(10000 + i * 3000);
      expect(tr.onPowerPress()).toBe(false);
    }
  });
});
