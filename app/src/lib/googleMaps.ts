/**
 * Google Maps JavaScript API anahtar yönetimi ve dinamik yükleyici.
 * Öncelik: Ayarlar'dan kaydedilen anahtar (localStorage) → .env / .env.mobile içindeki VITE_GOOGLE_MAPS_API_KEY.
 * Anahtar yoksa, cihaz çevrimdışıysa veya kimlik doğrulama hatası (gm_authFailure) oluşursa
 * SafetyMap otomatik olarak yerel Leaflet haritasına düşer.
 */

export const GMAPS_KEY_STORAGE = "vardim_gmaps_key";

export function getGoogleMapsKey(): string {
  try {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(GMAPS_KEY_STORAGE) : null;
    if (saved && saved.trim()) return saved.trim();
  } catch {
    /* depolama kapalıysa env'e düş */
  }
  const envKey = import.meta.env?.VITE_GOOGLE_MAPS_API_KEY;
  return typeof envKey === "string" ? envKey.trim() : "";
}

export function setGoogleMapsKey(key: string): string {
  const clean = key.trim();
  try {
    if (typeof localStorage !== "undefined") {
      if (clean) localStorage.setItem(GMAPS_KEY_STORAGE, clean);
      else localStorage.removeItem(GMAPS_KEY_STORAGE);
    }
  } catch {
    /* ignore */
  }
  return clean;
}

let loadedKey: string | null = null;
let loadingPromise: Promise<any> | null = null;

export function loadGoogleMaps(apiKey: string): Promise<any> {
  const w = window as any;
  if (!apiKey) return Promise.reject(new Error("Google Maps API anahtarı yok"));
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return Promise.reject(new Error("Çevrimdışı"));
  }
  if (w.google?.maps && loadedKey === apiKey) {
    return Promise.resolve(w.google.maps);
  }
  if (loadingPromise && loadedKey === apiKey) {
    return loadingPromise;
  }

  loadedKey = apiKey;
  loadingPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById("vardim-gmaps-script");
    if (existing) existing.remove();

    const prevAuthFail = w.gm_authFailure;
    w.gm_authFailure = () => {
      if (typeof prevAuthFail === "function") prevAuthFail();
      loadingPromise = null;
      reject(new Error("Google Maps API anahtarı doğrulanamadı"));
    };

    const script = document.createElement("script");
    script.id = "vardim-gmaps-script";
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&language=tr&region=TR`;
    script.onload = () => {
      if (w.google?.maps) {
        resolve(w.google.maps);
      } else {
        loadingPromise = null;
        reject(new Error("Google Maps yüklenemedi"));
      }
    };
    script.onerror = () => {
      loadingPromise = null;
      reject(new Error("Google Maps betiği indirilemedi"));
    };
    document.head.appendChild(script);
  });

  return loadingPromise;
}
