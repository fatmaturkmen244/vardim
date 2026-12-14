# Vardım — KVKK ve veri gizliliği özeti + kod denetimi

**İnceleme: 14.12.2026. Kod referansları: `main`, `feat/backend-offline`, `feat/stealth-ui`.** Bu belge, statik kod incelemesi ve jüri için teknik durum özetidir. **Hukuki uygunluk görüşü, penetrasyon testi veya canlı ortam güvenlik onayı değildir.** İncelenen geliştirme dallarındaki özellikler, `main` dalında birleşmiş sayılmaz.

## Jürinin üç sorusuna kısa cevap

1. **“Mikrofon sürekli açık mı?”** Sahte arama için yerel kayıt oynatımı tasarlanmıştır ve bunun kendisi mikrofon gerektirmez. Ancak `sensors-offline/trigger.py` sesli komut metninden tetikleme, `sensors-offline/web/triggers.ts` ise tarayıcı ses tanıma akışı içerir (ayrı dal); cihaz izinleri ve sürekli dinleme davranışı **gerçek cihazda test edilmedi**. “Mikrofon hiçbir zaman kullanılmaz” demiyoruz.
2. **“Konum ve kara liste nasıl korunuyor?”** `main/backend/app/main.py` kara listeyi `_BLACKLIST` sözlüğünde **bellek içi, şifrelenmemiş** tutar. `feat/backend-offline` dalındaki `backend/security.py` ve `backend/db.py` kullanıcı kimliğine bağlı **Fernet şifreli kara liste** uygulaması içerir. Aynı SQLite şeması `events.loc_json`, `address_text` ve güvenilir kişi telefonlarını düz metin saklar; dolayısıyla **tüm veriler şifreli** denemez. Tarayıcıda/cihazda TLS veya üretim anahtar yönetimi doğrulanmış değil.
3. **“Veri kullanıcı kontrolünde mi?”** `main` kara listeyi ekleme/listeleme/silme endpoint'leri sunar; ayrı backend dalında kullanıcı ayrımıyla kara liste silme de var. Ancak tüm olay ve konum geçmişi için bireysel silme, veri dışa aktarımı, saklama süresi ve veri öznesi talep akışı kodda kanıtlanmadı. `Store.clear_all()` geliştirici odaklı toplu temizleme aracıdır; **kullanıcıya ait KVKK silme arayüzü değildir**.

## Kontrol tablosu: kodda gözlenen durum

| Alan | Repo kanıtı | Değerlendirme / takip |
|---|---|---|
| Kimlik doğrulama | `feat/backend-offline/backend/security.py`: HS256 JWT doğrulama ve TTL kodu | **Kısmen uygulandı (ayrı dal)**. `VARDIM_DEV_AUTH` varsayılan `1`, demo token açık; üretimde kapatılmalı. |
| Gizli anahtar yönetimi | Aynı modülde `JWT_SECRET` ve `MASTER_KEY` için `dev-only-...` varsayılanı | **Kritik açık görev:** güçlü rastgele anahtarları ortamda yönet, başlangıçta zayıf/eksik anahtarı reddet, rotasyon ve yetki denetimi ekle. |
| Kara liste şifreleme | `feat/backend-offline/backend/db.py`: şifreli `blob`; `backend/security.py`: kullanıcıya özel Fernet anahtarı türetimi | **Kısmen uygulandı (ayrı dal)**. `main` bellekte şifresiz. Anahtar türetme ve rotasyon güvenlik incelemesi gerekiyor. |
| PIN ve duress | `feat/stealth-ui/app/src/lib/hash.ts`: Argon2id; `feat/backend-offline/backend/security.py`: ek scrypt/hash karşılaştırma | **Kısmen uygulandı (ayrı dallar)**. Demo PIN'leri `112`, `1234`, `9999` sabitleri kodda; üretimde kullanılamaz. Eşit yanıt süresi/ağ davranışı cihazda doğrulanmadı. |
| Kilit kodu ve yerel saklama | `feat/stealth-ui/app/src/store/useAppStore.ts`: kamuflaj PIN'i `localStorage` içinde | **Açık görev:** gerçek cihaz güvenli deposu, ekran önizlemesi ve yanlış deneme sınırı. |
| Acil olay/konum | `feat/backend-offline/backend/db.py`: `events.loc_json`, `address_text`, `contacts.phone` düz metin SQLite | **Kritik açık görev:** veri minimizasyonu, disk şifreleme, saklama/silme takvimi, yedekleri kapsayan erişim kontrolü. |
| Canlı konum bağlantısı | `feat/backend-offline/backend/main.py`: rastgele token, `LIVE_TTL_S=7200`, süre kontrolü; `/l/{id}?t=...` | **Kısmen uygulandı**. Token URL'de taşınıyor; referer, tarayıcı geçmişi, ekran görüntüsü, log sızıntısı ve iptal/rotasyon incelemesi gerekiyor. |
| Bildirim sağlayıcıları | `feat/backend-offline/backend/notifier.py`: varsayılan `console`, opsiyonel `ntfy`, `textbee`, `twilio` | **Kısmen uygulandı**. Gerçek alıcı açılırsa üçüncü taraf sağlayıcıya telefon, bağlantı ve bazı durum bilgileri gönderilebilir; aktarım/hukuki dayanak, yurt dışı aktarım analizi gerekli. |
| Çevrimdışı kuyruk | `feat/backend-offline/sensors-offline/offline_queue.py`: JSON dosyasında `payload` düz metin kaydedilir | **Kritik açık görev:** cihazda şifreleme, dosya izinleri ve silme. İnternet yokken mesaj **teslim edilmiş sayılmaz**. |
| Konum yedeği / Wi-Fi | `feat/backend-offline/sensors-offline/location_fallback.py`: tuzlu BSSID hash'i ve son bilinen konum zaman damgası | **Kısmen uygulandı**. `HomePlace.bssid` yerel bellekte açık tutulabiliyor; gerçek cihaz gizlilik testi gerekiyor. |
| Sunucu logları | README/API sözleşmesi PIN, konum, kara listeyi loglamamayı **hedefliyor** | **Doğrulanmadı**. Uvicorn erişim logları, istisnalar, reverse proxy, telemetri, SMS console kaydı test edilmeli. |
| Açık veri / güvenlik skoru | `data/README.md`: aydınlatma ve kalabalık çoğunlukla vekil veri; `data/sample/` kurgu | Kişisel konum çıkarımı ve yanlış güven hissi riski. Demo/öngörü etiketi şart. |
| Kullanıcı hakları | Kara liste silme var; bireysel tüm verileri indirme/silme akışı bulunamadı | **Açık görev:** aydınlatma, başvuru yöntemi, düzeltme, silme, saklama politikası ve iletişim kanalı. |

## Öncelikli aksiyonlar (üretim öncesi)

**P0 — güvenlik ve gizlilik**
- Demo auth/tanımsız varsayılan JWT & ana anahtarları üretimde **yasakla**; gerçek kullanıcı kimlik doğrulaması ve kapsam testleri yap.
- Olay-konum, rehber ve çevrimdışı alarm verileri için asgari saklama, şifreleme, erişim sınırları ve silme planı oluştur.
- Duress PIN ağ ve ekran davranışını, alarm bildirimlerinin yalnız sandbox alıcısına gittiğini ve canlı konum tokenının sızıntı yüzeylerini test et.
- Gerçek kişilere ait kara liste girdilerini, konum ve PIN değerlerini depoya, ekran görüntülerine ya da günlüklerine koyma.

**P1 — veri koruma işleyişi**
- İşlenen veriler, amaçlar, hukuki şartlar, veri sorumlusu, aktarımlar ve saklama süresini kayıt altına al; aydınlatma metni hazırla. Açık rıza gereken işlemleri ayrı değerlendir.
- Kullanıcının veri görme, düzeltme, silme ve işlemeyi sınırlama başvurularını işleme alacak süreç/endpoint tasarla.
- Gerçek cihazda mikrofon izinleri, son konumun eski oluşu, offline “bekliyor” bildirimi ve log temizliği QA testi yap.
- Üçüncü taraf bildirim, harita ve barındırma sağlayıcıları için yurt içi/yurt dışı veri aktarımını ve sözleşmeleri değerlendir.

## Jüriye söylenecek kısa ve doğru cevap

> “Vardım'ın prototipinde kişisel kara liste, konum ve acil durum verilerini asgari düzeyde işlemek için tasarım kuralları belirledik. Ayrı backend geliştirme dalında kullanıcı bazlı kara liste şifrelemesi ve hash'lenmiş PIN uygulaması bulunuyor; ancak konum ve acil olay kayıtlarının tümü şifreli değil. Üretim öncesi şifreleme, veri saklama ve silme politikaları, izinler ve erişim kontrollerini tamamlayıp test etmemiz gerekiyor. Bu yüzden henüz ‘KVKK'ya tam uyumluyuz’ demiyoruz.”

## KVKK referans başlıkları

6698 sayılı Kanun m.4 (genel ilkeler), m.5 (işleme şartları), m.7 (silme/yok etme/anonimleştirme), m.10 (aydınlatma), m.11 (ilgili kişi hakları), m.12 (veri güvenliği). Özel nitelikli veri, konum/iletişim verilerinin bağlamı ve aktarım kuralları için güncel resmî mevzuat ile hukuki uzman incelemesi gerekir. **Mevzuatın Aralık 2026 güncel konsolide metni çevrimiçi doğrulanamadı.**

**Not:** QUBO/QAOA ile kuantum rota optimizasyonu, kuantuma dayanıklı şifreleme değildir.

### İncelenen dosyalar

- [API sözleşmesi](api-contract.md) ve [mimari](../README.md)
- `main/backend/app/main.py` (rota/karaliste demo backend)
- `feat/backend-offline/backend/main.py`, `backend/security.py`, `backend/db.py`, `backend/notifier.py`
- `feat/backend-offline/sensors-offline/offline_queue.py`, `location_fallback.py`, `trigger.py`
- `feat/stealth-ui/app/src/store/useAppStore.ts`, `app/src/lib/hash.ts`, `app/src/components/ArrivalPinModal.tsx`

**Kapsam sınırı:** Statik kod okuma yapıldı; sistem çalıştırılmadı, şifreleme/izolasyon/iletişim akışları için dinamik test yapılmadı. Belirtilen durumlar proje geliştirildikçe yeniden kontrol edilmeli.
