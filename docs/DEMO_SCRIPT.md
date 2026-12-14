# Dört dakikalık jüri sunumu — kontrollü Kadıköy gece demosu

**Senaryo:** Kurgusal kullanıcı Zeynep, Kadıköy, simüle edilen saat 22:30. Tüm veriler `data/sample/` içindedir; mekânlar ve risk skorları **doğrulanmış güvenlik verisi değildir**. Cihaz **demo/sandbox** modunda olmalı, gerçek 112/gerçek yakına bildirim yapılmamalıdır.

## 00:00–04:00 yürütme çizelgesi (240 saniye)

| Zaman | Sahne / operatör | Sunucu konuşması — özet |
|---|---|---|
| 00:00–00:10 | Vardım logosu, problem slaytı | En kısa yol her zaman en düşük riskli yol değildir. |
| 00:10–00:25 | Kadın güvenliği / ihtiyaç | Ev içinde gizlilik ve dışarıda kişisel güvenli rota ihtiyacını birlikte ele alıyoruz. |
| 00:25–00:35 | Hesap makinesi kamuflajı | Zeynep telefonunun kontrol edileceğinden çekiniyor. |
| 00:35–00:45 | Sıradan hesap: 12 × 5 = 60 | İlk bakışta normal hesap makinesi. |
| 00:45–00:55 | **Demo PIN** ile gizli arayüz | Koruma arayüzü tanımlı diziyle açılır. |
| 00:55–01:02 | Hesap makinesine geri dön | Kamuflaj korunur. |
| 01:02–01:10 | **Demo duress PIN**, test alıcısı | Zorlama PIN'i görünürde normal; test alarmı arka planda tetiklenir. |
| 01:10–01:20 | Gece haritası, Moda–Bahariye hedefi | Gece yürüyüşü senaryosuna geçiyoruz. |
| 01:20–01:30 | Klasik en kısa rota **mock** | Kısa yol kişisel kaçınma alanıyla çakışabilir. |
| 01:30–01:40 | BL001, BL002 işaretleri | İki işletme **kurgusal** ve yalnız kişisel kaçınma örneğidir. |
| 01:40–01:50 | Kara liste filtresini aç | Kaçınma yarıçapları sert kısıt olarak uygulanır. |
| 01:50–02:05 | Hibrit rota sonucunu göster | QUBO/QAOA veya klasik fallback — **hangi çözücü gerçekten çalıştıysa göster**. |
| 02:05–02:20 | İki rota kıyasını göster | Gerçek hesaplanmış metrikler yoksa açıkça “temsili” de. |
| 02:20–02:25 | Takip edilme endişesi | Sahte arama desteği. |
| 02:25–02:30 | Yerel sahte aramayı başlat | Önceden kaydedilmiş ses. |
| 02:30–02:50 | İlk ses dosyası 20 saniye | Kullanıcı 3–4 sn boşlukta “Evet, köşedeyim” yanıtını verir. |
| 02:50–03:00 | Aramayı bitir | Mikrofon veya internet gerektirmeyen ses oynatımı. |
| 03:00–03:05 | Uçak modu, Wi-Fi kapalı | Bağlantı kesilmesi. |
| 03:05–03:15 | Yerel önbellek ekranı | Sadece önceden kaydedilmiş noktalar/rotalar çevrimdışı erişilebilir. |
| 03:15–03:20 | Konum iznini kapat | Son bilinen konumu zaman etiketiyle göster; yeni GPS varmış gibi davranma. |
| 03:20–03:35 | Hızlandırılmış 15 sn varış sayacı | Onay gelmezse bildirim kuyruğu oluşur. |
| 03:35–03:40 | “Teslim edilmedi / bekliyor” durumu | İnternet yokken uzaktaki kişiye bildirim gitmiş gibi iddia edilmez. |
| 03:40–04:00 | Kapanış slaytı | KADES'e alternatif değil; önleyici ve kişiselleştirilmiş tamamlayıcı prototip. |

## Demo operatörü / güvenli yedek plan

- Normal ve duress PIN'ler gerçek sistemden **bağımsız test PIN'leri** olmalı. Bu dosyada kalıcı PIN saklanmaz.
- Gerçek arama, acil servis bildirimi veya üçüncü kişinin canlı konumu **kullanılmamalı**.
- Mobil/backend/kuantum bileşenleri henüz README düzeyindeyse “çalışan özellik” diye sunulmaz. Mock ekran ayrı etiketlenir.
- Yedek: önceden çekilmiş, **demo olduğu işaretli** ekran kaydı; ayrıca ekran görüntüsü ve JSON çıktısı.
- Ses senaryoları `assets/audio/fake_call_scenarios.json` içinde, gerçek MP3 kayıtları henüz mevcut değil.
- Karşılaştırma grafiğinde en kısa rota ile filtreli rotanın gerçek yol kenarı/geometri hesapları ölçülene kadar 1,2 km / 1,5 km gibi rakamlar **örnek** kabul edilir.

## Kısa konuşma metni

“Bir kadın için en kısa yol her zaman en düşük riskli yol değildir. Vardım ile ev içinde gizli arayüz, dışarıda ise kişisel kara listeyi dikkate alan rota önerisi tasarlıyoruz. Kullanıcı için kaçınılması gereken iki bölge, rotadaki tüm sokak geometrileri üzerinden elenir; kalan adaylar mesafe, ışık ve kalabalık ölçütleriyle karşılaştırılır. Hibrit kuantum çözücüyü klasik yöntemle ölçüyoruz ve başarısızsa güvenli klasik fallback kullanıyoruz. Sahte arama ve çevrimdışı önbellek internet bağımlılığını bazı işlevlerde azaltır, ama anlık bildirim garantisi vermez. KADES'in alternatifi değil, önleyici bir tamamlayıcısı olmak istiyoruz.”
