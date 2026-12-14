import { useEffect } from "react";
import { useAppStore } from "./store/useAppStore";
import { CalculatorStealth } from "./components/CalculatorStealth";
import { SecurityPanel } from "./components/SecurityPanel";

export function App() {
  const screen = useAppStore((s) => s.screen);
  const initApp = useAppStore((s) => s.initApp);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  return screen === "calculator" ? <CalculatorStealth /> : <SecurityPanel />;
}

export default App;
