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

describe("çalışma anı backend URL ve canlı mod ayarı", () => {
  beforeEach(() => {
    storage.clear();
    vi.resetModules();
    vi.stubGlobal("localStorage", mockLocalStorage);
  });

  it("URL'yi normalize eder (http:// ve /api ekler)", async () => {
    const { normalizeBaseUrl } = await import("./client");
    expect(normalizeBaseUrl("192.168.137.198:8000")).toBe("http://192.168.137.198:8000/api");
    expect(normalizeBaseUrl("http://192.168.137.198:8000/")).toBe("http://192.168.137.198:8000/api");
    expect(normalizeBaseUrl("https://api.vardim.example/api/")).toBe("https://api.vardim.example/api");
  });

  it("mock ve http modu arasında geçiş yapar ve localStorage'da saklar", async () => {
    const client = await import("./client");
    expect(client.getApiConfig().mode).toBe("mock");

    client.setApiConfig("http", "192.168.137.198:8000");
    expect(client.getApiConfig()).toEqual({
      mode: "http",
      baseUrl: "http://192.168.137.198:8000/api",
    });
    expect(client.apiMode).toBe("http");

    // Yeniden yükleme simülasyonu: kayıtlı ayar korunur
    vi.resetModules();
    const reloaded = await import("./client");
    expect(reloaded.getApiConfig()).toEqual({
      mode: "http",
      baseUrl: "http://192.168.137.198:8000/api",
    });
    expect(reloaded.apiMode).toBe("http");
  });
});
