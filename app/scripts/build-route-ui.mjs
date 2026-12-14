// Mobil uygulamanın arayüzü: Fatma'nın rota haritası (web/standalone.html).
// Leaflet'i paketin içine kopyalar, böylece uygulama internetsiz de açılır.
// Çıktı: dist-mobile/ (capacitor.config.ts → webDir). Kullanım: npm run build:app
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-mobile");
const LEAFLET_CDN = "https://unpkg.com/leaflet@1.9.4/dist/";

export function toMobileHtml(html) {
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
    .replace(/<title>[^<]*<\/title>/, "<title>Vardım</title>");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = readFileSync(join(root, "web", "standalone.html"), "utf8");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "vendor"), { recursive: true });
  writeFileSync(join(out, "index.html"), toMobileHtml(html));
  const lf = join(root, "node_modules", "leaflet", "dist");
  mkdirSync(join(out, "vendor", "leaflet"), { recursive: true });
  for (const f of ["leaflet.js", "leaflet.css", "images"]) {
    cpSync(join(lf, f), join(out, "vendor", "leaflet", f), { recursive: true });
  }
  console.log("dist-mobile/ hazır (rota arayüzü + yerel Leaflet)");
}
