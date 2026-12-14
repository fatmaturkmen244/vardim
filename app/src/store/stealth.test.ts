import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
  setItem: (k: string, v: string) => {
    storage.set(k, String(v));
  },
  removeItem: (k: string) => {
    storage.delete(k);
  },
  clear: () => {
    storage.clear();
  },
};

describe("isteğe bağlı hesap makinesi kamuflajı", () => {
  beforeEach(() => {
    storage.clear();
    vi.resetModules();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("varsayılan olarak kapalıdır ve uygulama doğrudan Vardım paneliyle açılır", async () => {
    const { useAppStore } = await import("./useAppStore");
    const st = useAppStore.getState();
    expect(st.stealthEnabled).toBe(false);
    expect(st.screen).toBe("panel");

    // Kamuflaj kapalıyken hideToCalculator ekranı değiştirmez
    st.hideToCalculator();
    expect(useAppStore.getState().screen).toBe("panel");
  });

  it("ayarlardan açıldığında kaydedilir, gizlenebilir ve sonraki açılışta hesap makinesiyle başlar", async () => {
    const { useAppStore, STEALTH_KEY } = await import("./useAppStore");
    useAppStore.getState().setStealthEnabled(true);
    expect(useAppStore.getState().stealthEnabled).toBe(true);
    expect(storage.get(STEALTH_KEY)).toBe("1");

    useAppStore.getState().hideToCalculator();
    expect(useAppStore.getState().screen).toBe("calculator");

    useAppStore.getState().unlockPanel();
    expect(useAppStore.getState().screen).toBe("panel");

    // Yeniden yükleme simülasyonu: kayıtlı ayar "1" olduğu için hesap makinesiyle başlar
    vi.resetModules();
    const { useAppStore: reloaded } = await import("./useAppStore");
    expect(reloaded.getState().stealthEnabled).toBe(true);
    expect(reloaded.getState().screen).toBe("calculator");

    // Kapatıldığında doğrudan panele döner
    reloaded.getState().setStealthEnabled(false);
    expect(reloaded.getState().stealthEnabled).toBe(false);
    expect(reloaded.getState().screen).toBe("panel");
    expect(storage.get(STEALTH_KEY)).toBe("0");
  });
});
