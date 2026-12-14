# backend

REST API (öneri: Python FastAPI; `quantum-routing` paketini doğrudan import eder).

Sorumluluklar:
- [`docs/api-contract.md`](../docs/api-contract.md) uç noktaları.
- Acil durum akışı: güvenilir kişilere SMS/push, canlı konum oturumu, varış onayı zaman aşımı.
- Kara listenin şifreli saklanması (kullanıcı başına anahtar; sunucu loglarında koordinat yok).
- Açık güvenli noktalar (7/24 petrol, market, nöbetçi eczane, karakol) veri katmanı.
## Çalıştırma

```bash
cd backend
pip install -r requirements.txt
pytest -q
uvicorn main:app --reload        # http://localhost:8000/docs
# demo token: POST /api/auth/dev-token
```

Ortam değişkenleri: `SMS_PROVIDER` (`console` varsayılan = gerçek SMS yok, mesaj kaydedilir; `twilio` = gerçek SMS, ayrıca `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`), `VARDIM_JWT_SECRET`, `VARDIM_MASTER_KEY`.

## Durum (feat/backend-offline)
- Sözleşme uç noktaları: `route/optimize`, `emergency/trigger|{id}/location|arrived`, `blacklist` (GET/POST/DELETE), `/l/{event_id}?t=`.

### ntfy varış bildirimi

`SMS_PROVIDER=ntfy`, `NTFY_TOPIC` ve varsa özel HTTPS sunucunuzun `NTFY_BASE_URL` değerini sunucuda ayarlayın. Erişim kontrollü konularda `NTFY_ACCESS_TOKEN` değerini Render ortam değişkeni olarak tanımlayın. Güvenilir kişilerin ntfy uygulamasında aynı sunucu ve konuya okuma erişimiyle abone olması gerekir. Bir konuya bir kez yayın yapılır.

Yeni Android kurulumları kendi cihaz oturumunu oluşturur. Ayarlar → Güvenilir Kişiler bölümünde ilk kişi eklenince cihaz için benzersiz bir ntfy konusu oluşturulur. Ekrandaki bağlantıyı yalnızca seçtiğiniz kişilerle paylaşın. Telefon numarası ntfy aboneliğini kendiliğinden başlatmaz. Ortak demo hesabındaki eski kişiler, yeni cihaz oturumuna taşınmaz. Yeni cihaz konusu ayarlanmışsa uyarılar ortak demo konusuna gönderilmez.

Normal PIN ile varış onayı verildiğinde “Eve vardım, güvendeyim” mesajı sunucudaki SQLite kuyruğuna kaydedilir. ntfy geçici ağ hatası, HTTP 429 veya 5xx döndürürse işçi üç kez daha dener ve varsa `Retry-After` değerine uyar. SQLite kuyruğunun yeniden dağıtımlarda korunması için `VARDIM_DB_PATH` kalıcı bir diskte olmalıdır. Ücretsiz Render örneğinde yerel dosya sistemi yeniden dağıtımda silinebilir. Daha önce telefon numarasından türetilen demo konusunu kullanıyorsanız yeni bir konuya geçin.
- Sözleşme dışı yardımcılar: `POST /api/auth/dev-token` (demo), `POST /api/contacts`, `PUT /api/users/me/pins`.
- `route/optimize`: `qroute.optimize_route` varsa onu çağırır; yoksa kara listeden arındırılmış en yakın nokta yedeği (`fallback_used: classical_safe_dijkstra`).
- Kara liste kullanıcı anahtarıyla şifreli (Fernet); duress/normal/hatalı PIN yanıtı aynı.
- Bildirim: yalnızca SMS (güvenilir kişi telefonları E.164). PIN'ler sunucuda scrypt ile saklanır; `/l/{id}` tarayıcıda Leaflet haritası gösterir.


## quantum-routing entegrasyonu
- `route/optimize` qroute'u **ayrı süreçte** çalıştırır (`qroute_worker.py`). Qiskit Aer bazı ortamlarda (ör. Python 3.14/Windows) erişim ihlaliyle çöküyor; ayrı süreç sayesinde API düşmez. Sıra: istenen çözücü → simüle tavlama (`fallback_used: classical_safe_dijkstra`) → düz yedek. Zaman aşımı: `VARDIM_SOLVER_TIMEOUT_S` (vars. 60).
- Qiskit için Python 3.11-3.12 önerilir. Konum semt grafına >1 km uzaksa düz yedek kullanılır.
- `VARDIM_DEV_AUTH=1` (vars.) iken `Bearer demo-jwt` kabul edilir (app/ varsayılanı). `VARDIM_DEMO_CONTACT_PHONE` demo kullanıcıya SMS alıcısı ekler. CORS: `VARDIM_CORS`.
- Veri adaptörü: `data/sample/safe_points.json` (`lng`/`is_24_7`) -> sözleşme (`lon`/`open_24_7`); `hospital` rota hedefi olmaz, offline önbellekte kalır.


## SQLite & .env
- Kalıcı depolama: `db.py` (`sqlite3`, varsayılan `backend/vardim.db`, `VARDIM_DB_PATH` ile değiştirilebilir; `*.db` `.gitignore`'da).
- `backend/.env` varsa başlangıçta otomatik okunur (örnek: `backend/.env.example`).
