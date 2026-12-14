# sensors-offline

Cihaz tarafı tetikleyiciler ve çevrimdışı dayanıklılık.

Sorumluluklar:
- Sesli komut (anahtar kelime algılama, cihaz üzerinde) ve güç tuşu tetikleyici (ör. 3 kez hızlı basma).
- Konum kapalıysa yedek: Ev Wi-Fi BSSID eşlemesi → kayıtlı ev adresi, yoksa son bilinen konum.
- Pil seviyesi ve sinyal durumu okuma.
- Offline önbellek: semt grafı, açık güvenli noktalar, son hesaplanan güvenli rotalar, kara liste (şifreli).
- Bağlantı gelince bekleyen alarmları `POST /api/emergency/trigger` ile gönderme kuyruğu.

## Durum (feat/backend-offline)
`pytest -q` (bu klasörde). Modüller: `geo.py` (Haversine, offline en yakın 7/24 nokta), `location_fallback.py` (GPS → Ev Wi-Fi BSSID hash → son konum), `trigger.py` (anahtar kelime, 5 sn iptal, 3x güç tuşu), `payload.py` (trigger gövdesi), `offline_queue.py` (Idempotency-Key'li alarm kuyruğu + rota önbelleği).
Not: Python referans uygulaması; mobil istemciye (JS/Kotlin/Dart) port edilecek, mantık küçük ve test edilmiş.
