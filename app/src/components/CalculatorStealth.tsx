import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";

type Op = "+" | "−" | "×" | "÷" | null;

const HOLD_MS = 3000;

function compute(a: number, b: number, op: Op): number {
  switch (op) {
    case "+":
      return a + b;
    case "−":
      return a - b;
    case "×":
      return a * b;
    case "÷":
      return b === 0 ? NaN : a / b;
    default:
      return b;
  }
}

function formatDisplay(raw: string): string {
  if (raw === "Hata") return raw;
  const [intPart, decPart] = raw.split(".");
  const num = Number(intPart);
  if (!Number.isFinite(num)) return "Hata";
  const formattedInt = intPart === "-0" ? "-0" : num.toLocaleString("tr-TR");
  return decPart !== undefined ? `${formattedInt},${decPart}` : formattedInt;
}

/**
 * Kamuflaj Arayüzü:
 * - Tamamen çalışan sade bir iOS/Android tarzı Hesap Makinesi.
 * - Gizli PIN girilip `=` tuşuna basıldığında (vars. `911=`) anında Güvenlik Paneline geçer.
 * - Alternatif tetikleyici: `=` tuşuna 3 saniye basılı tutulduğunda da Güvenlik Paneli açılır.
 */
export function CalculatorStealth() {
  const unlockPin = useAppStore((s) => s.unlockPin);
  const unlockPanel = useAppStore((s) => s.unlockPanel);

  const [display, setDisplay] = useState("0");
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<Op>(null);
  const [resetNext, setResetNext] = useState(false);

  // 3 sn basılı tutma zamanlayıcısı (görünür hiçbir ipucu vermez)
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const startHold = () => {
    cancelHold();
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      unlockPanel();
    }, HOLD_MS);
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const inputDigit = (d: string) => {
    if (display === "Hata" || resetNext) {
      setDisplay(d);
      setResetNext(false);
      return;
    }
    if (display === "0") {
      setDisplay(d);
    } else if (display.replace("-", "").length < 12) {
      setDisplay(display + d);
    }
  };

  const inputDecimal = () => {
    if (resetNext || display === "Hata") {
      setDisplay("0.");
      setResetNext(false);
      return;
    }
    if (!display.includes(".")) setDisplay(display + ".");
  };

  const clearAll = () => {
    setDisplay("0");
    setStored(null);
    setOp(null);
    setResetNext(false);
  };

  const toggleSign = () => {
    if (display === "0" || display === "Hata") return;
    setDisplay(display.startsWith("-") ? display.slice(1) : "-" + display);
  };

  const percent = () => {
    const val = Number(display);
    if (!Number.isFinite(val)) return;
    setDisplay(String(Number((val / 100).toPrecision(10))));
  };

  const chooseOp = (nextOp: Op) => {
    const current = Number(display);
    if (!Number.isFinite(current)) {
      clearAll();
      return;
    }
    if (stored !== null && op && !resetNext) {
      const res = compute(stored, current, op);
      const out = Number.isFinite(res) ? String(Number(res.toPrecision(10))) : "Hata";
      setDisplay(out);
      setStored(Number.isFinite(res) ? res : null);
    } else {
      setStored(current);
    }
    setOp(nextOp);
    setResetNext(true);
  };

  const pressEquals = () => {
    // Gizli PIN kontrolü (ör. 911=)
    if (op === null && display === unlockPin) {
      clearAll();
      unlockPanel();
      return;
    }
    if (stored === null || op === null) return;
    const current = Number(display);
    const res = compute(stored, current, op);
    const out = Number.isFinite(res) ? String(Number(res.toPrecision(10))) : "Hata";
    setDisplay(out);
    setStored(null);
    setOp(null);
    setResetNext(true);
  };

  // Klavye desteği (masaüstü demo kolaylığı)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") inputDigit(e.key);
      else if (e.key === "." || e.key === ",") inputDecimal();
      else if (e.key === "+") chooseOp("+");
      else if (e.key === "-") chooseOp("−");
      else if (e.key === "*") chooseOp("×");
      else if (e.key === "/") chooseOp("÷");
      else if (e.key === "Enter" || e.key === "=") pressEquals();
      else if (e.key === "Escape") clearAll();
      else if (e.key === "Backspace") {
        setDisplay((d) => (d.length <= 1 ? "0" : d.slice(0, -1)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const formatted = formatDisplay(display);
  const fontSize = formatted.length > 9 ? "text-4xl" : formatted.length > 6 ? "text-5xl" : "text-6xl";

  const btnBase =
    "h-[74px] rounded-full text-2xl font-medium flex items-center justify-center active:brightness-125 transition-all select-none cursor-pointer";
  const fnBtn = `${btnBase} bg-[#a5a5a5] text-black`;
  const numBtn = `${btnBase} bg-[#333333] text-white`;
  const opBtn = (active: boolean) =>
    `${btnBase} ${active ? "bg-white text-[#ff9f0a]" : "bg-[#ff9f0a] text-white"}`;

  return (
    <div className="min-h-dvh w-full bg-black text-white flex flex-col items-center justify-end pb-8 px-4">
      <div className="w-full max-w-[380px] flex flex-col gap-3">
        {/* Ekran */}
        <div className="min-h-[120px] flex flex-col items-end justify-end px-3 pb-2">
          {op && stored !== null && (
            <div className="text-neutral-500 text-lg mb-1">
              {formatDisplay(String(stored))} {op}
            </div>
          )}
          <div className={`${fontSize} font-light tracking-tight tabular-nums break-all text-right`} data-testid="calc-display">
            {formatted}
          </div>
        </div>

        {/* Tuş takımı */}
        <div className="grid grid-cols-4 gap-3">
          <button type="button" className={fnBtn} onClick={clearAll}>
            {display === "0" && stored === null ? "AC" : "C"}
          </button>
          <button type="button" className={fnBtn} onClick={toggleSign}>
            +/−
          </button>
          <button type="button" className={fnBtn} onClick={percent}>
            %
          </button>
          <button type="button" className={opBtn(op === "÷" && resetNext)} onClick={() => chooseOp("÷")}>
            ÷
          </button>

          {["7", "8", "9"].map((d) => (
            <button key={d} type="button" className={numBtn} onClick={() => inputDigit(d)}>
              {d}
            </button>
          ))}
          <button type="button" className={opBtn(op === "×" && resetNext)} onClick={() => chooseOp("×")}>
            ×
          </button>

          {["4", "5", "6"].map((d) => (
            <button key={d} type="button" className={numBtn} onClick={() => inputDigit(d)}>
              {d}
            </button>
          ))}
          <button type="button" className={opBtn(op === "−" && resetNext)} onClick={() => chooseOp("−")}>
            −
          </button>

          {["1", "2", "3"].map((d) => (
            <button key={d} type="button" className={numBtn} onClick={() => inputDigit(d)}>
              {d}
            </button>
          ))}
          <button type="button" className={opBtn(op === "+" && resetNext)} onClick={() => chooseOp("+")}>
            +
          </button>

          <button
            type="button"
            className={`${numBtn} col-span-2 justify-start pl-7`}
            onClick={() => inputDigit("0")}
          >
            0
          </button>
          <button type="button" className={numBtn} onClick={inputDecimal}>
            ,
          </button>
          <button
            type="button"
            className={opBtn(false)}
            onClick={pressEquals}
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            aria-label="Eşittir"
          >
            =
          </button>
        </div>
      </div>
    </div>
  );
}
