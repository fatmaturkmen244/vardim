# KADES – Vardım karşılaştırması (jüri için, 7 madde)

**İnceleme tarihi: 14.12.2026 — DURUM: repo incelemesi yapıldı; KADES'in güncel resmî sürümü canlı kaynaktan doğrulanamadı.**

Bu karşılaştırma **KADES'te X özelliği kesinlikle yoktur** iddiası içermez. KADES'in genel olarak bilinen amacı, acil durumda resmî kolluk yardımına erişmektir. Vardım ise **kişiselleştirilmiş önleyici rota** prototipidir; KADES'in veya 112'nin yerine geçmez. Vardım sütunu, yalnızca repoda gözlenen kanıt düzeyini gösterir.

| # | Kriter | KADES | Vardım — repo kanıtı / durum |
|---|---|---|---|
| 1 | Gizli arayüz / hesap makinesi | **Güncel özellik doğrulanmadı**; KADES sürümü incelenmeli. | `app/src/components/CalculatorStealth.tsx` ve `app/src/store/useAppStore.ts`, **`feat/stealth-ui` dalında**; ana dal entegrasyonu ayrı doğrulanacak. |
| 2 | Önleyici güvenli rota | KADES'in güncel rota işlevleri **doğrulanmadı**; doğrudan üstünlük iddiası kurulamaz. | `main`: `quantum-routing/qroute/`, `backend/app/main.py`; **QUBO/QAOA, klasik Dijkstra** ve `POST /api/route/optimize` rota kodu mevcut. Skorlar ve açık saatler vekil/varsayımdır. |
| 3 | Kişisel kara liste / sıfır ihlal | Güncel uygulama özellikleri **doğrulanmadı**. | `main`: `GET/POST/DELETE /api/blacklist` ve geometrik kaçınma; **bellek içi, şifresiz** demo. `feat/backend-offline`: kullanıcı bazlı şifreli saklama kodu. Sıfır ihlal, **hesaplanan rota/örnek graf üzerinde** bir sert kısıttır; fiziksel güvenlik garantisi değildir. |
| 4 | Sahte arama | KADES'in bu özelliği hakkında güncel resmî doğrulama yok. | `assets/audio/fake_call_scenarios.json`: 3 senaryo; MP3'ler **GitHub'a eklenmedi**. Uygulamada yerel oynatım uçtan uca doğrulanmadı. |
| 5 | Offline / konum yedeği | Güncel çevrimdışı davranış **doğrulanmadı**. | `feat/backend-offline/sensors-offline`: kuyruk, son bilinen konum ve ev Wi-Fi eşlemesi kodu; gerçek cihaz/entegrasyon kanıtı yok. **İnternetsizken alarmın uzaktaki kişiye ulaştığı söylenemez.** |
| 6 | Varış onayı / duress PIN | Güncel özellik doğrulanmadı. | `feat/stealth-ui`: PIN ekranı; `feat/backend-offline/backend/main.py`: `POST /api/emergency/arrived` ve eskalasyon akışı kodu. Demo varsayılan PIN'leri ve yan-kanal testleri nedeniyle üretime hazır değil. |
| 7 | Resmî acil yardım / güvenilir kişiler | KADES'in temel kamu hizmeti amacı resmî kolluk yardımına erişimdir; işleyiş ayrıntıları güncel kaynaktan teyit edilmeli. | Vardım **resmî KADES/112 entegrasyonu sunmuyor**. Ayrı backend dalında güvenilir kişilere SMS/push sağlayıcı seçenekleri var; varsayılan `console` gerçek mesaj göndermiyor. |

## Jüri için tek cümle

> “KADES'in resmî acil yardım rolünü tamamlayacak şekilde, Vardım kişiye özel kaçınma alanlarını ve mesafe–aydınlatma–kalabalık ölçütlerini dikkate alan bir önleyici rota prototipi geliştiriyor; resmî yardımın yerine geçtiğimizi ya da güvenliği garanti ettiğimizi iddia etmiyoruz.”

## Resmî kaynak doğrulaması — henüz açık kalan kontrol

**Canlı web erişimi olmadığından tamamlandı olarak işaretlenmedi.** Jüriden önce görevli ekip üyesi resmî KADES tanıtım/SSS belgelerini ve resmî uygulama mağazası sürüm notlarını açıp şu bilgileri kaydetmeli:

- Kurum, sayfa başlığı, gerçek URL, yayımlanma/güncellenme tarihi, **erişim tarihi**.
- Sırasıyla gizli arayüz, rota, kara liste, sahte arama, offline, varış onayı ve resmî yardım işlevleri.
- “Özellik yok” iddiası ancak sürümün kapsamlı ve resmî açıklamasından destek alıyorsa kurulmalı; bilgi bulunamıyorsa **“doğrulanamadı”** yazılmalı.
- Tarihli ekran görüntüsü veya sürüm notları; KADES tarafında açık kaynak olmadan hiçbir karşılaştırma satırına **“kanıtlandı”** işareti koyma.

| Kanıt alanı | Doldurulacak değer |
|---|---|
| KADES resmî kaynak URL'si | [Doğrulama bekliyor] |
| Resmî uygulama sürümü / tarih | [Doğrulama bekliyor] |
| Kaynak erişim tarihi / inceleyen | [Doğrulama bekliyor] |
| 7 satır için kanıt / ekran görüntüsü | [Doğrulama bekliyor] |

**Önemli:** Repo içindeki Vardım iddiaları da **prototip** kapsamındadır. KADES tarafı güncel kontrol edilmedikçe iki ürünün özellik bazlı kesin “var/yok” tablosu yayınlanmamalıdır. Acil durumda **112** aranmalıdır; sunumda gerçek acil yardım çağrısı yapılmaz.

### Kod referansları

- [Vardım README](../README.md)
- [API sözleşmesi](api-contract.md)
- [Kuantum rota](../quantum-routing/README.md)
- [KVKK ve teknik denetim](KVKK.md)
