import { describe, expect, it } from "vitest";
import config from "../capacitor.config";

describe("mobil kabuk (Capacitor)", () => {
  it("gizli arayüzle uyumlu ad ve paket kimliği", () => {
    expect(config.appId).toBe("com.vardim.app");
    expect(config.appName).toBe("Hesap Makinesi");
    expect(config.webDir).toBe("dist");
  });
  it("istekler native HTTP ile gider (telefondan LAN backend'e)", () => {
    expect(config.plugins?.CapacitorHttp?.enabled).toBe(true);
  });
});
