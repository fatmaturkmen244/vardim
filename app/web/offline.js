/* Vardım çevrimdışı yardımcıları: mod seçimi, önbellek, en yakın açık güvenli nokta.
   Tarayıcıda window.VardimOffline, Node'da module.exports. Saf fonksiyonlar; testleri backend/tests/test_offline.py. */
(function (root) {
  const R = 6371008.8, rad = d => d * Math.PI / 180;
  const YON = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  const ALWAYS_OPEN = new Set(['karakol', 'hastane']);
  const CACHE_KEY = 'vardim.places.v1', LOC_KEY = 'vardim.lastLocation.v1';

  function distance(a, b) {
    const dla = rad(b.lat - a.lat), dlo = rad(b.lon - a.lon);
    const h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dlo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  const compass = deg => YON[Math.round(deg / 45) % 8];

  /* Hangi harita: Google yalnızca ağ + anahtar varsa ve "Çevrimdışı Test" kapalıysa. */
  function chooseMode({ online, key, forceOffline, googleFailed }) {
    return !forceOffline && online && !!key && !googleFailed ? 'google' : 'offline';
  }
  function insidePilot(p, pilot) { return distance(p, pilot) <= pilot.radius_m; }

  /* Google Places (New) regularOpeningHours.periods ile verilen gün/saatte açık mı? Bilinmiyorsa null. */
  function openAt(periods, day, hour, minute = 0) {
    if (!Array.isArray(periods) || !periods.length) return null;
    const t = day * 1440 + hour * 60 + minute, W = 7 * 1440;
    for (const p of periods) {
      if (!p.open) continue;
      if (!p.close) return true; // 7/24
      const o = p.open.day * 1440 + p.open.hour * 60 + (p.open.minute || 0);
      let c = p.close.day * 1440 + p.close.hour * 60 + (p.close.minute || 0);
      if (c <= o) c += W;
      if ((t >= o && t < c) || (t + W >= o && t + W < c)) return true;
    }
    return false;
  }
  const isOpen = p => p.open == null ? ALWAYS_OPEN.has(p.cat) : !!p.open;

  /* Konuma en yakın açık güvenli noktalar: mesafe (m) ve yön (pusula) ile. */
  function nearestOpenSafe(from, points, safeCats, n = 3) {
    return points.filter(p => safeCats.has(p.cat) && isOpen(p))
      .map(p => ({ ...p, dist_m: Math.round(distance(from, p)), yon: compass(bearing(from, p)) }))
      .sort((a, b) => a.dist_m - b.dist_m)
      .filter((p, i, a) => a.findIndex(q => q.name === p.name) === i).slice(0, n);
  }

  /* Başlangıç işareti riskli alanın içinde kalacaksa alan eklenmez. */
  function zoneCoversOrigin(click, origin, radius_m) { return distance(click, origin) < radius_m; }

  function savePlaces(storage, places, now = Date.now()) {
    let old = [];
    try { old = JSON.parse(storage.getItem(CACHE_KEY) || '{}').places || []; } catch (e) { old = []; }
    const seen = new Map();
    for (const p of [...places, ...old]) {
      const k = p.name + '|' + p.lat.toFixed(4) + '|' + p.lon.toFixed(4);
      if (!seen.has(k)) seen.set(k, { lat: p.lat, lon: p.lon, name: p.name, cat: p.cat, open: p.open ?? null });
    }
    const list = [...seen.values()].slice(0, 3000);
    try { storage.setItem(CACHE_KEY, JSON.stringify({ t: now, places: list })); } catch (e) { /* kota dolu */ }
    return list.length;
  }
  function loadPlaces(storage, now = Date.now(), maxAgeDays = 30) {
    try {
      const c = JSON.parse(storage.getItem(CACHE_KEY) || 'null');
      return c && now - c.t < maxAgeDays * 864e5 ? c.places : [];
    } catch (e) { return []; }
  }
  function saveLocation(storage, p, now = Date.now()) { try { storage.setItem(LOC_KEY, JSON.stringify({ lat: p.lat, lon: p.lon, t: now })); } catch (e) { } }
  function loadLocation(storage) { try { return JSON.parse(storage.getItem(LOC_KEY) || 'null'); } catch (e) { return null; } }

  const api = { distance, bearing, compass, chooseMode, insidePilot, openAt, isOpen, nearestOpenSafe, zoneCoversOrigin, savePlaces, loadPlaces, saveLocation, loadLocation, CACHE_KEY };
  root.VardimOffline = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
