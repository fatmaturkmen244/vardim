# KADES ve KVKK doğrulama durum raporu — 2026-12-14

> Bu rapor incelenen GitHub koduna dayalı **statik teknik doğrulama** ile **resmî dış kaynak doğrulamasını** birbirinden ayırır. Canlı web araması mevcut olmadığından KADES'in en güncel resmî uygulama sürümü / özellik listesi **doğrulanmamıştır**. Hukuki uygunluk sertifikası değildir.

## Sonuç kartı

| Teslim / doğrulama | Durum | Dayanak |
|---|---|---|
| KADES karşılaştırma taslağı (7 başlık) | **YAZILDI** | `docs/KADES_COMPARISON.md` |
| KADES resmî güncel özellik ve sürüm kontrolü | **DOĞRULANMADI** | Resmî sürüm sayfasına canlı erişim yok. “KADES'te yok” iddiası kullanılmamalı. |
| KVKK veri akışı ve risk özeti | **KOD ÜZERİNDEN İNCELENDİ** | `docs/KVKK.md` ve aşağıdaki kanıtlar. |
| KVKK'ya tam hukuki uygunluk | **DOĞRULANMADI** | Hukuki değerlendirme, gerçek dağıtım ve veri işleme kontrolü yapılmadı. |
| Backend testlerinin kod düzeyinde kapsamı | **İNCELENDİ, ÇALIŞTIRILDIĞI DOĞRULANMADI** | `feat/backend-offline/backend/tests/test_contract.py` |
| Sensör/offline test kapsamı | **İNCELENDİ, ÇALIŞTIRILDIĞI DOĞRULANMADI** | `feat/backend-offline/sensors-offline/tests/test_sensors.py` |
| Bu PR'ın veri/QA GitHub Actions işi | **BAŞARILI** | GitHub Actions `Demo data checks`, commit `45d03dc` (KADES/KVKK ve veri testleri; backend güvenlik testleri değil). |

## KVKK / kod bulguları ve kanıt

**V-01 / Kodda mevcut:** `feat/backend-offline/backend/security.py` `encrypt_for()` / `decrypt_for()` kullanıcı kimliğine göre Fernet şifreleme; `backend/db.py` `blacklists.blob` şifreli BLOB. `test_contract.py::test_blacklist_encrypted_at_rest_and_crud` bunun regresyon testini içeriyor. **Sınır:** backend geliştirme dalında; `main/backend/app/main.py` kayıtları bellekte `_BLACKLIST` olarak tutuyor. Test varlığı, güvenli kurulum kanıtı değildir.

**V-02 / Kodda mevcut:** PIN'e Argon2id uygulayan `feat/stealth-ui/app/src/lib/hash.ts`; sunucu tarafı ek scrypt ve karşılaştırma `feat/backend-offline/backend/security.py`; `test_duress_pin_response_identical_but_escalates`, `test_pins_must_differ_and_are_not_stored_plain` test tanımları. **Sınır:** mobil `useAppStore.ts` içinde varsayılan `112`/ `1234` / `9999` PIN'leri yer alıyor; `localStorage` kamuflaj kilidinde kullanılıyor; cihaz/ağ eşit zaman ve yan kanal testi yapılmadı.

**V-03 / Kodda mevcut:** `feat/backend-offline/backend/main.py`: canlı konum URL'si rastgele token ve `LIVE_TTL_S = 7200` ile kontrol ediliyor. `test_live_link_token_and_location_update` token geçerlilik test tanımı içeriyor. **Sınır:** token URL sorgu dizisinde; URL sızıntı yüzeyleri (referrer, geçmiş, proxy log) incelenmeli.

**V-04 / Açık güvenlik eksiği:** `feat/backend-offline/backend/db.py` içindeki `events.loc_json`, `address_text` ve `contacts.phone` alanları düz metin SQLite sütunları. `sensors-offline/offline_queue.py` alarm payload'unu JSON dosyasında düz metin yazıyor. Disk şifreleme, dosya izinleri, retention ve erişim kontrolü doğrulanmadı.

**V-05 / Açık güvenlik eksiği:** `feat/backend-offline/backend/security.py` JWT ve ana anahtar için `dev-only-secret-change-me` / `dev-only-master-key` varsayılanları kullanıyor. `backend/main.py` `VARDIM_DEV_AUTH=1` varsayılanında demo token kabul ediyor. Üretim dağıtımında bunlar güvenli varsayılan değil.

**V-06 / Açık yasal/ürün görevi:** Veri envanteri ve hukuki işleme şartı, aydınlatma, saklama-silme süresi, veri sahibi başvuruları, üçüncü taraf SMS/harita sağlayıcı aktarımları ve kişisel veri ihlal süreci için tamamlanmış uygulanabilirlik kanıtı yok. `db.Store.clear_all()` veritabanını genel olarak temizler, kullanıcıya özel silme hakkı arayüzü değildir.

**V-07 / Sınır:** Sahte arama ses oynatımı teorik olarak mikrofonsuz yapılabilir, ancak ses komutu modülü ayrıca mikrofon izni ve ses tanıma kullanabilir; “hiç mikrofon kullanılmıyor” iddiası yanlıştır. İnternetsiz bekleyen alarm uzaktaki kişiye anlık bildirim olarak sunulmamalı.

## Test kanıtının kapsamı

`feat/backend-offline/backend/tests/test_contract.py` kaynakta şu testler bulunuyor: `test_auth_required_with_contract_error_body`, `test_blacklist_encrypted_at_rest_and_crud`, `test_trigger_contract_and_idempotency_and_battery_note`, `test_live_link_token_and_location_update`, `test_duress_pin_response_identical_but_escalates`, `test_sqlite_persistence_across_restart`. `sensors-offline/tests/test_sensors.py` kaydetme/yeniden gönderme ve hashli BSSID için testler tanımlıyor. **Bu raporda bu testlerin çalıştırıldığını veya geçtiğini iddia etmiyoruz.**

GitHub Actions `Demo data checks` başka bir çalışma kapsamıdır: sentetik veri adaptörü, örnek geometri ve QA kayıt şemasını test eder; genel KVKK uygunluğunu ölçmez.

## KADES resmî teyit yapılması için kanıt alanları (7 başlık)

| Başlık | Resmî teyit durumu |
|---|---|
| Gizli arayüz / hesap makinesi | DOĞRULANMADI |
| Önleyici güvenli rota | DOĞRULANMADI |
| Kişisel kara liste | DOĞRULANMADI |
| Sahte arama | DOĞRULANMADI |
| Çevrimdışı davranış | DOĞRULANMADI |
| Varış onayı / duress PIN | DOĞRULANMADI |
| Resmî acil yardım / güvenilir kişiye bildirim ayrımı | Temel kamusal amaç biliniyor; **güncel işleyiş ayrıntıları doğrulanmadı** |

Resmî kaynak URL'si, yayın/güncelleme tarihi, sürüm numarası, erişim tarihi ve ekran görüntüsü henüz alınmadı. Bunlar sağlanmadan “güncel KADES özellik karşılaştırması onaylandı” denemez.

## Jüriye güvenli ifade

> “Vardım, KADES'in resmî acil yardım işlevinin yerine geçmek için değil, kişisel kaçınma alanları ve aday güvenli rota optimizasyonuyla onu tamamlamak için geliştirilen bir prototiptir. Şifreli kara liste gibi güvenlik önlemlerimiz geliştirme dalında bulunuyor; tüm konum ve olay verilerinin şifreli saklandığını ya da KVKK'ya tam uyumu henüz iddia etmiyoruz.”

## Sonraki onay için gerekenler

1. Güncel KADES resmî kaynak/sürüm teyidi ve tarihli kanıtın 7 karşılaştırma başlığına eklenmesi.
2. `feat/backend-offline` ve `feat/stealth-ui` ile entegrasyon; testlerin CI ve gerçek cihazda çalıştırılıp raporlanması.
3. Üretim anahtarı/demo token/PIN güvenlik sertleştirmeleri; konum ve offline payload koruması; saklama-silme politikası.
4. Veri envanteri ve işleme şartları için hukuki inceleme.

**Kapsam:** Bu rapor, Vardım reposunda incelenen kaynak dosyalarının gözlenen davranışını sınıflandırır. Güncel dış mevzuat ve KADES sürümünün onaylandığı anlamına gelmez.
