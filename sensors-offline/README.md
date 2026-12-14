# sensors-offline

Cihaz tarafı tetikleyiciler ve çevrimdışı dayanıklılık.

Sorumluluklar:
- Sesli komut (anahtar kelime algılama, cihaz üzerinde) ve güç tuşu tetikleyici (ör. 3 kez hızlı basma).
- Konum kapalıysa yedek: Ev Wi-Fi BSSID eşlemesi → kayıtlı ev adresi, yoksa son bilinen konum.
- Pil seviyesi ve sinyal durumu okuma.
- Offline önbellek: semt grafı, açık güvenli noktalar, son hesaplanan güvenli rotalar, kara liste (şifreli).
- Bağlantı gelince bekleyen alarmları `POST /api/emergency/trigger` ile gönderme kuyruğu.
