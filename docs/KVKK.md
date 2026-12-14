# Vardım — KVKK, veri gizliliği ve README ilkeleri

**Kapsam:** `README.md` içindeki **Gizlilik ve güvenlik ilkeleri**, `docs/api-contract.md` ve mevcut modüllere göre hazırlanmış prototip durum belgesi. **14 Aralık 2026 itibarıyla statik repo incelemesi**. Bu metin kişisel veri aydınlatma metninin nihai hali, hukuki görüş veya KVKK uyumluluk sertifikası değildir.

## Jüride kullanılacak kısa özet

> “Vardım; konum, kişisel kara liste, PIN ve acil bildirim verilerini yalnızca gerekli işlevler için kullanmayı hedefliyor. API sözleşmemiz konum ve PIN gibi hassas alanların sunucu loglarına yazılmamasını, kara listenin kullanıcıya özgü anahtarla şifrelenmesini, normal ve zorlayıcı PIN'in dışarıdan ayırt edilememesini öngörüyor. Bu önlemlerin tamamı henüz üretim ortamında doğrulanmış değil. KADES veya 112'ye doğrudan entegrasyonumuz yok; Vardım bir hackathon prototipidir.”

## README ile birebir gizlilik ilkeleri

| README ilkesi | İstenen teknik davranış | Repo durumu / kanıt |
|---|---|---|
| **“Kara liste, PIN ve konum geçmişi sunucu loglarına yazılmaz.”** | İstek gövdesi, hata logu, sunucu erişim logu, bildirim önizlemesi, konsol kaydı ve harici izleme sistemleri hassas alanları saklamaz. | **Politika/hedef.** Üretim logları, harita uygulaması, hata kayıtları ve üçüncü taraf sağlayıcılar için uçtan uca ispat yok. |
| **“Kara liste kullanıcı anahtarıyla şifreli saklanır.”** | Kullanıcıya göre ayrılmış şifreli kayıt; güvenli anahtar saklama ve erişim denetimi. | `main/backend/app/main.py` kara listeyi yalnızca bellekte `_BLACKLIST` sözlüğünde tutar; **şifreli kalıcı depo yok**. `feat/backend-offline` dalında Fernet/SQLite uygulaması var; iyileştirmeleri öneren [PR #9](https://github.com/fatmaturkmen244/vardim/pull/9) henüz birleşmedi. |
| **“Normal PIN ile duress PIN yanıtları istemciden ayırt edilemez.”** | PIN türü sunucuda belirlenir; istemcide aynı görünür cevap. Yan kanal ve zamanlama farkları test edilir. | `feat/stealth-ui` ve `feat/backend-offline` dallarında kod var. **Gerçek cihaz ve ağ seviyesi eşitlik doğrulanmadı.** |
| **“Repoda gerçek kişi verisi yoktur; data/sample sentetiktir.”** | Test için yapay veriler; gerçek kişilerin PIN, isim, telefon ve riskli bölge iddiaları kaynak koda girmez. | `data/sample/` sentetik veri olarak belgelenmiştir. Git geçmişi, log ve test artefaktlarının tamamı için ayrıca denetim gerekir. |
| **“Hackathon prototipi; acil durumda 112.”** | Güvenli rota kararları “garanti”, KADES ve 112 “otomatik bağlantı” olarak sunulmaz. | Ürün sınırı. `quantum-routing/` ölçütlerindeki aydınlatma/kalabalık çoğunlukla vekil veridir; gerçek güvenliğe ilişkin kesin sonuç çıkarılamaz. |

## Kişisel veri envanteri — uygulama / API alanları

| Veri türü | Nerede kullanılır? | Koruma ve açık işler |
|---|---|---|
| **GPS / ağ / son bilinen konum**, `lat`/`lon`, `accuracy_m`, `captured_at` | `POST /api/route/optimize`, `POST /api/emergency/trigger`, konum güncelleme | Güncellik kaynağı açık gösterilmeli; yalnız yetkili alıcı görmeli. Konum ve olay kayıtlarının şifreleme, silme ve gerçek log denetimi tamamlanmalı. |
| **Kişisel kara liste** (işletme, bölge, yarıçap, etiket) | `GET/POST/DELETE /api/blacklist`; rota sert kısıtı | Kullanıcıya özgü şifreleme ve kişiye ait silme. Gerçek kişi hakkında iddia içeren etiketler asgariye indirilmeli. |
| **Normal/duress PIN hash'i ve token** | `POST /api/emergency/arrived`; kimlik doğrulama | Düz PIN API'ye gönderilmemeli; hash/anahtar cihaz ve sunucuda korunmalı; kamuflaj PIN'i ve demo varsayılanları üretimde kaldırılmalı. |
| **Güvenilir kişi adı/telefonu**, alarm, pil, hedef ve canlı bağlantı | `POST /api/emergency/trigger`, bildirim sağlayıcısı | Alıcının yetkisi, harici sağlayıcıya aktarım, kısa süreli bağlantı ve gereksiz kayıt saklamama. Bildirim gönderilemediyse “gönderildi” denmemeli. |
| **Ev Wi-Fi BSSID hash'i, kayıtlı adres, eski konum** | `sensors-offline/` konum yedeği | Gerçek BSSID ağ üzerinden gönderilmemeli; eski konum zaman damgasıyla gösterilmeli; cihaz içi saklama korunmalı. |
| **Önbellek ve çevrimdışı alarm kuyruğu** | `sensors-offline/` ve `app/web/` | Yerel şifreleme/izinler; önbelleğin süre sonu; cihazda gerektiğinde silme; Google Maps/Places önbelleğinin veri politikası. |

## Modül ve mimari düzeyinde durum

- **`app/`:** Hesap makinesi kamuflajı, sahte arama, PIN arayüzü ve konum gösterimi. Sahte aramada kaydedilmiş ses oynatmak mikrofon gerektirmez; **sesli tetikleme ayrı bir mikrofon izni gerektirebilir**. Ekran önizlemeleri ve cihazda hassas veri saklanması doğrulanmalıdır.
- **`backend/`:** FastAPI rota servisi `main` üzerinde bulunuyor. Kullanıcı kimlik doğrulaması, şifreli kara liste, acil bildirim ve kullanıcı silme gibi kapsamlı geliştirmeler başka dallarda/PR #9'da. **Birleştirilmemiş kod, mevcut canlı sistemin güvencesi değildir.**
- **`quantum-routing/`:** QUBO/QAOA–Dijkstra ve kişisel kaçınma bölgesi denetimi; **kuantum optimizasyonu kuantuma dayanıklı şifreleme demek değildir**. Pilot aydınlatma/kalabalık skorları gerçek gözlemsel güvenlik ölçümü değildir.
- **`sensors-offline/`:** Son bilinen konum, Wi-Fi yedeği, şifreli offline kuyruk hedefi ve tekrar gönderim için `Idempotency-Key`. Ağ yokken uzaktaki kişiye teslim edilmiş alarm iddiası yapılmaz.
- **`data/`:** `data/sample/` sentetiktir. `data/pilot-kadikoy-moda/` harita/pilot veri kaynağı ayrı tutulur; gerçek çalışma saatleri ve güvenlik skorları ayrıca doğrulanmalıdır.

## KVKK sorumlulukları — henüz tamamlanmayanlar

1. **Veri sorumlusu ve aydınlatma:** Veri sorumlusu/iletişim, amaç, işleme şartı, alıcı grupları, toplama yöntemi, saklama süresi ve kullanıcı haklarının gerçek uygulama bilgileriyle belirlenmesi. Açık rıza gereken durumlar her işlem için ayrı değerlendirilmelidir.
2. **Veri minimizasyonu ve yaşam döngüsü:** Konum geçmişi, bildirim, kara liste, güvenilir kişi ve offline önbellek için gereklilik/süre/otomatik silme. Aktif alarm ve veri silme çatışmasında güvenli süreç.
3. **Teknik güvenlik:** Üretimde rastgele sırlar, güvenli kimlik doğrulama, TLS, şifreli kayıt, yetki ayrımı, log sanitizasyonu, yedek/anahtar rotasyonu ve cihaz depolaması.
4. **Üçüncü taraf ve yurtdışı aktarımları:** Google Maps/Places, SMS/push sağlayıcıları, barındırma ve analitik araçlarına gönderilen veri, hukuki dayanak ve aktarım sözleşmeleri.
5. **İlgili kişi başvuruları:** Veri görme/düzeltme/silme süreçleri; sadece kara listeyi silmek veya veritabanını topluca temizlemek tüm hakları karşılamaz.
6. **Denetim:** PIN/duress ve bildirim akışı, erişim logları, eski konum bilgisi ve hassas alan sızıntıları gerçek cihaz ve API seviyesinde incelenmeli.

### Kanuni referanslar ve sınır

6698 sayılı KVKK'nın genel ilkeler (m.4), işleme şartları (m.5), silme/yok etme/anonimleştirme (m.7), aydınlatma (m.10), ilgili kişi hakları (m.11), veri güvenliği (m.12) başlıkları bu proje için temel inceleme alanlarıdır. **14 Aralık 2026 tarihli güncel resmî mevzuat metni ve KADES'in son sürümü canlı kaynakla teyit edilmemiştir**; bu belge güncel hukuk değerlendirmesi değildir.

## Kaynaklar

- [Proje README](../README.md), özellikle **Gizlilik ve güvenlik ilkeleri**
- [API sözleşmesi](api-contract.md), özellikle `Location`, `SafePoint`, `POST /api/emergency/trigger`, `POST /api/emergency/arrived`, `/api/blacklist`
- [KADES karşılaştırması](KADES_COMPARISON.md) ve [doğrulama raporu](KADES_KVKK_VERIFICATION_REPORT.md)
- [README içindeki demo veri sınırları](../data/README.md)
- [Ayrı güvenlik PR'ı](https://github.com/fatmaturkmen244/vardim/pull/9)
