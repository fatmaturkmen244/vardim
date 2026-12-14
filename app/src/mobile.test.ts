import { describe, expect, it } from "vitest";
import config from "../capacitor.config";
import { toMobileHtml } from "../scripts/build-route-ui.mjs";
import standalone from "../web/standalone.html?raw";

describe("mobil kabuk (Capacitor)", () => {
  it("uygulama adı, paket kimliği ve rota arayüzü klasörü", () => {
    expect(config.appId).toBe("com.vardim.app");
    expect(config.appName).toBe("Vardım");
    expect(config.webDir).toBe("dist-mobile");
  });
  it("istekler native HTTP ile gider (telefondan LAN backend'e)", () => {
    expect(config.plugins?.CapacitorHttp?.enabled).toBe(true);
  });
  it("rota arayüzü internetsiz açılır: Leaflet pakette, veri gömülü", () => {
    const html = toMobileHtml(standalone);
    expect(html).not.toContain("unpkg.com");
    expect(html).toContain('src="vendor/leaflet/leaflet.js"');
    expect(html).toContain('href="vendor/leaflet/leaflet.css"');
    expect(html).toContain("viewport-fit=cover");
    expect(html).toContain("window.VARDIM_DATA");
  });
});
