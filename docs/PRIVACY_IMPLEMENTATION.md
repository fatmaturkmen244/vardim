# Veri gizliliği uygulaması — üretime geçiş notları

Bu düzeltmeler `fix/privacy-data-protection` dalındadır ve `feat/backend-offline` dalını hedefler. **Entegrasyon, gerçek cihaz testi ve hukuki değerlendirme yapılmadan üretim dağıtımına onay verilmemelidir.**

## Değişiklikler

- `backend/security.py`: `VARDIM_ENV=production` ile zayıf/sabit geliştirme anahtarı veya `VARDIM_DEV_AUTH` reddedilir.
- `backend/main.py`: üretimde `/api/auth/dev-token` kapalıdır; `DELETE /api/users/me/data` oturumun sahibine ait veri kayıtlarını temizler. Aktif acil durum varsa silme talebi 409 ile durdurulur; gerçek olayın takibini yanlışlıkla kesmez. Alarmı `cancelled` yapan istek de **normal PIN** gerektirir; duress PIN alarmı sessizce kapatamaz.
- `backend/db.py`: `contacts.name`, `contacts.phone`, `events.loc_json`, `events.address_text`, `events.token`, `events.live_url`, `idempotency.resp_json` veritabanına `enc:v1:` + kullanıcı bazlı Fernet biçiminde yazılır. Uygulama bunları yetkili işlemde çözer. Diğer alanlar otomatik şifreli sayılmaz.
- `sensors-offline/offline_queue.py`: `VARDIM_OFFLINE_QUEUE_KEY` girilirse kuyruk Fernet ile şifreli diske yazılır, atomik dosya yenilemesi ve 0600 dosya izni kullanılır. **Üretimde anahtar zorunludur.** Geliştirme ortamı mevcut demosuyla uyum için varsayılan olarak düz metin kullanır.
- `/l/{event_id}?t=...` yanıtlarında `Cache-Control: no-store`, `Referrer-Policy: no-referrer` ayarları eklendi.

## Saklama süresi ve temizleme

`VARDIM_CLOSED_EVENT_RETENTION_DAYS` (varsayılan 30, izin verilen 1–365) ile yalnızca `closed_safe` ve `cancelled` olay kayıtları düzenli silinir. Eşleşen bildirim meta verileri ve ilgili idempotensi yanıtları da temizlenir. Aktif veya yükseltilmiş acil olaylar otomatik silinmez. Bu politika dış mesaj sağlayıcıları, kullanıcıların ekran görüntüleri, yedekler ve tüm alt sistemlere uzanmaz; güncel hukuki saklama analizi ayrıca yapılmalıdır.

Kullanıcılara gösterilecek metin için [aydınlatma taslağı](PRIVACY_NOTICE_DRAFT.md) oluşturuldu; boş alanlar ve hukuki dayanaklar gerçek olarak doldurulmadan yayımlanamaz.

## Üretim yapılandırması

Aşağıdakiler **örnek değişken isimleridir**, gerçek sırlar asla GitHub'a kaydedilmez:

```sh
VARDIM_ENV=production
VARDIM_DEV_AUTH=0
VARDIM_JWT_SECRET=<secret-manager-generated-random-strong-string>
VARDIM_MASTER_KEY=<separate-secret-manager-generated-random-strong-string>
VARDIM_OFFLINE_QUEUE_KEY=<Fernet.generate_key() output>
VARDIM_CLOSED_EVENT_RETENTION_DAYS=30
SMS_PROVIDER=<configured-and-approved-provider>
VARDIM_BASE_URL=https://<approved-domain>
```

Her ortamın farklı sırları olmalı; güvenli sır yöneticisinden enjekte edilmeli. JWT ve şifreleme anahtarını döndürmek oturumları ve mevcut şifreli depoyu etkileyebilir. Anahtar rotasyonu için ayrıntılı geçiş/yeniden şifreleme planı yapılmadan anahtarı değiştirmeyin.

## Mevcut veri için geçiş sınırı

**Dikkat:** Daha eski demo SQLite kayıtlarında kişi telefonu, konum, adres, token ve alarm yanıtları düz metin olabilir. Geliştirme ortamındaki okuyucu geçmiş kayıtları destekler; **üretim ortamında düz metin kayda erişmeye çalışmak hata verir**.

Üretime geçmeden önce mevcut test/demo veritabanını yedeklerden güvenli şekilde envanterleyip silin veya **çevrimdışı, kontrollü bir şifreleme migrasyonu** uygulayın. Bu PR otomatik plaintext migrasyonu yapmaz; gizli veri içeren geçmiş yedekleri, hata loglarını veya üçüncü taraf mesajlarını silmiş sayılmaz.

Eski düz metin offline kuyruk yeni üretim anahtarıyla otomatik açılmaz; test payload'u ise kullanıcı onayıyla temizleyin. Gerçek bir alarm varsa kuyruğu **silmeyin**; yetkili kişiyle güvenli taşıma planlayın.

## Kullanıcıya ait verinin silinmesi

`DELETE /api/users/me/data` (JWT gerekir) yalnız şu yerel tablolarda kullanıcıya ait kayıtları siler: `users`, `contacts`, `blacklists`, `events`, `idempotency`; silinen olaya bağlı `sent_log` kayıtlarını da temizler. Aktif veya yükseltilmiş alarm devam ediyorsa `409 ACTIVE_EMERGENCY` döner.

Bu API **tam KVKK silme sürecinin yerine geçmez**: disk yedekleri, reverse proxy logları, alıcı SMS cihazları, harici harita/bildirim sağlayıcıları ve `route_targets` kayıtları ayrıca değerlendirilmelidir. Kullanıcının kimliği ve silmenin sonuçlarına ilişkin arayüz ve aydınlatma eksiktir.

## Henüz açık kalan işler (test hariç)

- **Veri sorumlusu ve işleme envanteri:** hangi konum, yakını, blacklist ve alarm verisi hangi amaç/işleme şartıyla saklanıyor?
- **Saklama politikasının hukuki onayı ve yedekler:** kapalı/iptal olaylar için varsayılan 30 gün otomatik temizleme eklendi; bu süre ürün/hukuk sorumlusu tarafından onaylanmalı. Yedekler ve diğer veri kategorileri için ayrı süre gerekiyor.
- **Dış sağlayıcı / yurt dışı aktarım analizi:** SMS/ntfy, harita, barındırma, erişim bağlantıları.
- **KADES resmî güncel sürüm ve kaynak doğrulaması:** dış kaynak arama kapalı olduğundan doğrulanamadı; resmî kanıtsız karşılaştırma “yok” iddiası içermez.
- **Kullanıcıya yönelik aydınlatma ve hakların uygulanması:** rıza gereksinimlerinin işleme bazında değerlendirilmesi, başvuru yolu, erişim/düzeltme/silme.
- **Çok kullanıcılı rota hedefi kalıntıları (`route_targets`)** ve eski veritabanı migrasyonu için ayrı teknik inceleme.

Doğrudan acil KADES/112 entegrasyonu **yoktur**. Gerçek tehlikede 112 aranmalıdır.
