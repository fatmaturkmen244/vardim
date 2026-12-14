# Vardım — gizlilik / KVKK tasarım ve sunum notu

**Bu metin hukuki uygunluk sertifikası değildir.** Ürün henüz prototiptir; gerçek teknik uygulama ve hukuki değerlendirme yapılmadan “KVKK'ya tamamen uyumluyuz” denmemelidir.

## Jürinin üç sorusuna kısa cevap

1. **Mikrofon sürekli dinliyor mu?** Sahte arama, kaydedilmiş yerel ses oynatımı olarak tasarlandığı için mikrofon gerektirmez. Ancak repodaki `sensors-offline/` bölümünde planlanan *sesli komut algılama* **ayrı** bir özelliktir; etkinse mikrofon izni, cihaz üzerinde işleme, kapalı/ açık durumunun net gösterilmesi ve kontrol gerektirir. Bu özellik tamamlanmadan “uygulama asla mikrofon kullanmaz” denmemelidir.
2. **Konum güvenli mi?** Tasarım hedefi; konum ve kara listeyi asgari kapsamda kullanmak, aktarımda TLS, cihazda güvenli depolama/şifreleme, sınırlı saklama süresi ve yetkili alıcıya süreli erişimdir. Söz konusu önlemler kod ve ağ trafiği testleriyle kanıtlanmadan “tamamen şifreli” iddiasında bulunulmaz. Son bilinen konumun zamanı ve doğruluğu görünür olmalıdır.
3. **Kullanıcı kontrol edebilir mi?** Konum paylaşımı, güvenilir kişiler, bildirim izinleri, kara listeyi düzenleme/silme ve veri saklama tercihleri için açık arayüz planlanır. Amaç bazlı aydınlatma yapılmalı, geçerli hukuki işleme şartı belirlenmeli; açık rıza gerekiyorsa ayrıca alınmalı. Gereksiz fail/üçüncü kişi bilgisi tutulmamalı.

## Tasarım kontrol listesi

- Veri envanteri: hassas koordinat, güvenilir kişi, kara liste, cihaz bilgisi, erişim logları; amaç ve hukuki dayanak.
- Güvenlik: erişim kontrolü, hız sınırlandırma, JWT güvenli depolama, TLS, yedekleme politikası, silme/retention, olay müdahalesi.
- Veriler: kişi adı/telefonu/iddia içeren **gerçek kara liste verisi repoya ve test loglarına girmez**.
- Konum kapalıysa yeniden ölçüm yapılamaz; son bilinen konum `captured_at` ve `source` ile açıkça etiketlenir.
- Offline kuyruk: henüz teslim edilmemiş alarm açıkça “bekliyor” olmalı; bağlantı gelince yeniden değerlendirme ve idempotent teslim.
- Duress PIN: yanlışlıkla bildirim verme, cihaz önizlemeleri, farklı network response/zamanlama ve ekran durumunun yan kanal riskleri test edilmeli.
- Tehdit modeli: telefonun zorla açılması, kayıp cihaz, bildirim önizlemesi, güvenilmeyen ağ ve güvensiz ev Wi-Fi verisi.
- Kamerasız/mikrofonsuz sahte arama ile sesli komut algılamayı izin ve aydınlatma açısından ayır.

## Mevzuat referansı

6698 sayılı KVKK m. 4 (ilkeler), m. 5 (işleme şartları), m. 7 (silme/yok etme/anonimleştirme), m. 10 (aydınlatma), m. 11 (ilgili kişi hakları), m. 12 (veri güvenliği). Nihai metin için uzman incelemesi gereklidir.

Kuantum rota optimizasyonu **kuantum güvenli şifreleme** anlamına gelmez.
