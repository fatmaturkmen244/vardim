import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Vardım mobil kabuğu (Capacitor). Web uygulaması `npm run build` ile dist/ klasörüne
 * derlenir, `npx cap sync` ile android/ ve ios/ projelerine kopyalanır.
 *
 * Ana ekranda görünen ad bilerek "Hesap Makinesi": uygulama gizli arayüzle açılır.
 */
const config: CapacitorConfig = {
  appId: "com.vardim.app",
  appName: "Hesap Makinesi",
  webDir: "dist",
  server: { androidScheme: "https" },
  plugins: {
    // fetch istekleri yerel (native) HTTP ile gider: telefondan bilgisayardaki
    // backend'e (http://192.168.x.x:4173) CORS ve karışık içerik engeli olmadan bağlanır.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
