import { useEffect } from "react";
import { useAppStore } from "./store/useAppStore";
import { CalculatorStealth } from "./components/CalculatorStealth";
import { SecurityPanel } from "./components/SecurityPanel";
import { TriggerRuntime } from "./components/TriggerControls";

export function App() {
  const screen = useAppStore((s) => s.screen);
  const stealthEnabled = useAppStore((s) => s.stealthEnabled);
  const initApp = useAppStore((s) => s.initApp);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    document.title = stealthEnabled ? "Hesap Makinesi" : "Vardım";
  }, [stealthEnabled]);

  return (
    <>
      {stealthEnabled && screen === "calculator" ? <CalculatorStealth /> : <SecurityPanel />}
      <TriggerRuntime />
    </>
  );
}

export default App;
