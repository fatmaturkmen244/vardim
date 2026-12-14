# Vardım — Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Taslağı

**Durum:** Ekibin doldurması gereken taslak. Üretimde yayımlanmaya uygun **nihai aydınlatma metni değildir**. 6698 sayılı KVKK kapsamındaki hukuki değerlendirme, güncel mevzuat teyidi ve gerçek veri akışının envanteri tamamlanmadan kullanılmamalıdır.

## Veri sorumlusu ve iletişim

- Veri sorumlusu: **[Gerçek tüzel/gerçek kişi unvanı yazılacak]**
- İletişim adresi: **[Adres, e-posta, veri sahibi başvuru kanalı]**
- Uygulama sürümü ve yürürlük tarihi: **[Yazılacak]**

## Veri kategorileri ve amaçlar

| Veri | Kullanım amacı | Hukuki işleme şartı / saklama |
|---|---|---|
| Anlık GPS konumu, doğruluk, `captured_at` | Yakındaki aday noktayı ve rotayı hesaplamak | **[Hukuki dayanak + saklama süresi doğrulanacak]** |
| Son bilinen konum, ev Wi-Fi BSSID hash'i ve kayıtlı adres | Konum erişilemediğinde geriye dönük konumu işaretlemek | **[Dayanak + saklama süresi]** |
| Güvenilir kişi adı ve telefonu | Kullanıcının başlattığı acil bildirimleri göndermek | **[Kişisel veri/üçüncü kişi aydınlatması, dayanak, silme]** |
| Kara liste alanı ve işletme bağlantısı | Kişiye özel rota kaçınması | **[Dayanak, içeriğin hassasiyet analizi, saklama]** |
| PIN hash'leri, kullanıcı tokenları | Oturum ve güvenli varış doğrulaması | **[Dayanak, anahtar yönetimi, silme]** |
| Acil olay, pil, hedef ve canlı konum URL'si | Yetkili alıcıya acil olay bağlantısı | **[Dayanak, TTL, saklama, teslim durumu]** |

**Not:** Duruma göre özel nitelikli kişisel veri veya başka kişilere ilişkin riskli çıkarımlar ortaya çıkabilir. Bu nedenle kara listede açıklayıcı gerçek kişi isimleri veya isnatlar tutulması tasarımla en aza indirilmeli.

## Aktarım ve alıcılar

- SMS / push sağlayıcısı: **[Gerçek sağlayıcı ve ülkesi]**
- Harita/yer servisleri: **[Gerçek sağlayıcı ve gönderilen veri]**
- Bulut barındırma ve analitik: **[Gerçek sağlayıcı, ülke ve veri kapsamı]**
- Yurt dışı aktarım analizi: **[Güncel mevzuata göre ayrıca incelenecek]**

KADES/112'ye otomatik veri aktarımı yapıldığı iddia edilmemelidir; projede doğrudan resmî entegrasyon bulunmamaktadır.

## Saklama ve silme

Prototip backend'i, tamamlanmış/iptal edilmiş acil olay kayıtları için **varsayılan 30 günlük** otomatik temizleme mantığı içerir (`VARDIM_CLOSED_EVENT_RETENTION_DAYS`). Bu süre henüz **hukuki karar** değildir ve kayıt türü/amaç bazında değerlendirilmelidir. Aktif ve yükseltilmiş alarmlar bu otomatik temizleme kapsamının dışındadır.

`DELETE /api/users/me/data` kullanıcıya ait belirli uygulama kayıtlarını temizler; canlı acil olay varken 409 döner. Bu fonksiyon yedekleri, eski logları, SMS teslim edilmiş alıcıları ve tüm harici servis kayıtlarını tek başına silemez.

## İlgili kişi hakları

Kullanıcının bilgi talebi, düzeltme, silme, itiraz ve diğer uygulanabilir hakları için iletişim/başvuru prosedürü **[Yetkili kişi ve süreç]** olarak belirlenecek. Başvuru doğrulaması, süresi ve bilgilendirme şekli ayrıca değerlendirilmelidir.

## İzinler ve güvenlik sınırları

Sahte arama için yerel kayıt oynatma mikrofon gerektirmese de sesle tetikleme ayrı mikrofona erişim isteyebilir. Çevrimdışı alarmın cihazda kuyruklanması uzaktaki kişiye **gönderildiği anlamına gelmez**. Risk skoru gerçek dünya güvenliği için bir garanti değildir.

**Yayımlama koşulu:** Tüm köşeli parantez alanları gerçek süreçlere göre doldurulmuş, kullanıcı deneyimiyle uyumlu, Türkçe anlaşılır ve hukuk sorumlusu tarafından onaylanmış olmalıdır.
