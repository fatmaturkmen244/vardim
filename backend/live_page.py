LIVE_PAGE = """<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vardım - Canlı Konum</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#map{height:100%;margin:0}#bar{position:absolute;z-index:1000;top:8px;left:8px;right:8px;
background:#fff;padding:8px 12px;border-radius:8px;font:14px system-ui;box-shadow:0 2px 8px #0004}</style></head>
<body><div id="bar">Yükleniyor…</div><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const map = L.map('map').setView([41.0, 29.0], 15);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {attribution: '© OpenStreetMap'}).addTo(map);
let marker = null;
async function tick() {
  try {
    const r = await fetch(location.href, {headers: {Accept: 'application/json'}});
    if (!r.ok) {
      marker?.remove(); marker = null;
      bar.textContent = 'Bağlantı geçersiz veya süresi doldu.';
      return;
    }
    const d = await r.json();
    if (d.status === 'closed_safe' || d.status === 'cancelled') {
      marker?.remove(); marker = null;
      map.setView([41.0, 29.0], 12);
      bar.textContent = d.status === 'closed_safe' ? 'Varış onaylandı.' : 'Alarm iptal edildi.';
      return;
    }
    const loc = d.location;
    if (loc) {
      const ll = [loc.lat, loc.lon];
      marker ? marker.setLatLng(ll) : (marker = L.marker(ll).addTo(map), map.setView(ll, 16));
      if (marker) map.panTo(ll);
    }
    bar.textContent = 'Durum: ' + d.status + ' | Pil: %' + d.battery_pct +
      (d.address_text ? ' | Adres: ' + d.address_text : '') + (loc ? '' : ' | Konum yok (yedek adres)');
  } catch (e) { bar.textContent = 'Bağlantı hatası, yeniden deneniyor…'; }
}
const bar = document.getElementById('bar');
tick(); setInterval(tick, 10000);
</script></body></html>
"""
