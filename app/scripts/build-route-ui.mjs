// Mobil uygulamanın arayüzü: Fatma'nın rota haritası (web/standalone.html).
// Leaflet'i paketin içine kopyalar, böylece uygulama internetsiz de açılır.
// Çıktı: dist-mobile/ (capacitor.config.ts → webDir). Kullanım: npm run build:app
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-mobile");
const LEAFLET_CDN = "https://unpkg.com/leaflet@1.9.4/dist/";

// Google Maps anahtarı repoya girmez: derleme sırasında ortam değişkeninden (CI'da GitHub
// secret) ya da kök .env dosyasından okunur ve yalnızca dist-mobile/index.html'e yazılır.
export function mobileKey(env = process.env, envFile = join(root, "..", ".env")) {
  let key = env.GOOGLE_MAPS_MOBILE_KEY || "";
  if (!key && existsSync(envFile)) {
    const m = readFileSync(envFile, "utf8").match(/^GOOGLE_MAPS_MOBILE_KEY=(.*)$/m);
    key = m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  }
  if (key && !/^[A-Za-z0-9_-]{20,80}$/.test(key)) throw new Error("GOOGLE_MAPS_MOBILE_KEY biçimi geçersiz");
  return key;
}

export function toMobileHtml(html, key = "") {
  if (!html.includes(LEAFLET_CDN + "leaflet.js") || !html.includes(LEAFLET_CDN + "leaflet.css")) {
    throw new Error("standalone.html içinde Leaflet bağlantısı bulunamadı");
  }
  return html
    .replace(/<script src="https:\/\/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.js"[^>]*><\/script>/, '<script src="vendor/leaflet/leaflet.js"></script>')
    .replace(/<link rel="stylesheet" href="https:\/\/unpkg\.com\/leaflet@1\.9\.4\/dist\/leaflet\.css"[^>]*>/, '<link rel="stylesheet" href="vendor/leaflet/leaflet.css">')
    .replace('<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
      // Telefonda durum çubuğu ve alt çentik içeriğin üstüne binmesin
      "<style>body{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}</style>")
    .replace(/<title>[^<]*<\/title>/, "<title>Vardım</title>" +
      (key ? `\n<script>window.VARDIM_GMAPS_KEY=${JSON.stringify(key)}</script>` : ""));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = readFileSync(join(root, "web", "standalone.html"), "utf8");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "vendor"), { recursive: true });
  const key = mobileKey();
  writeFileSync(join(out, "index.html"), toMobileHtml(html, key));
  const lf = join(root, "node_modules", "leaflet", "dist");
  mkdirSync(join(out, "vendor", "leaflet"), { recursive: true });
  for (const f of ["leaflet.js", "leaflet.css", "images"]) {
    cpSync(join(lf, f), join(out, "vendor", "leaflet", f), { recursive: true });
  }
  console.log(`dist-mobile/ hazır (rota arayüzü + yerel Leaflet, Google Maps anahtarı: ${key ? "var" : "yok, çevrimdışı harita"})`);
}
