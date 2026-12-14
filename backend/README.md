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
