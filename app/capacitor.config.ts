import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Vardım mobil kabuğu (Capacitor). Uygulama rota haritası arayüzüyle açılır:
 * `npm run build:app` web/standalone.html'i (gömülü veri + yerel Leaflet) dist-mobile/
 * klasörüne yazar, `npx cap sync` bunu android/ ve ios/ projelerine kopyalar.
 */
const config: CapacitorConfig = {
  appId: "com.vardim.app",
  appName: "Vardım",
  webDir: "dist-mobile",
  server: { androidScheme: "https" },
  plugins: {
    // fetch istekleri yerel (native) HTTP ile gider: telefondan bilgisayardaki
    // backend'e (http://192.168.x.x:4173) CORS ve karışık içerik engeli olmadan bağlanır.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
