import { useEffect } from "react";
import { useAppStore } from "./store/useAppStore";
import { CalculatorStealth } from "./components/CalculatorStealth";
import { SecurityPanel } from "./components/SecurityPanel";
import { TriggerRuntime } from "./components/TriggerControls";

export function App() {
  const screen = useAppStore((s) => s.screen);
  const stealthEnabled = useAppStore((s) => s.stealthEnabled);
  const initApp = useAppStore((s) => s.initApp);
  const trackedEvents = useAppStore((s) => s.trackedEvents);
  const pushLiveLocation = useAppStore((s) => s.pushLiveLocation);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    const timers = trackedEvents.map((event) => window.setInterval(
      () => void pushLiveLocation(event.event_id),
      Math.max(5, event.location_update_interval_s || 15) * 1000,
    ));
    return () => timers.forEach((timer) => window.clearInterval(timer));
  }, [trackedEvents, pushLiveLocation]);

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
