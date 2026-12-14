import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Vardım mobil kabuğu (Capacitor). Tam React uygulamasını (Harita, Kara Liste, Ayarlar,
 * isteğe bağlı Hesap Makinesi Kamuflajı, Tetikleyiciler, Sessiz Alarm, Canlı Backend)
 * `npm run build` ile dist/ klasörüne derler ve `npx cap sync` ile android/ios'a kopyalar.
 */
const config: CapacitorConfig = {
  appId: "com.vardim.app",
  appName: "Vardım",
  webDir: "dist",
  server: { androidScheme: "https" },
  plugins: {
    // fetch istekleri yerel (native) HTTP ile gider: telefondan bilgisayardaki
    // backend'e (http://192.168.x.x:4173) CORS ve karışık içerik engeli olmadan bağlanır.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
