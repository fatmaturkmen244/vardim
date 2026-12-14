# Vardım QA / kabul testi

Bu plan **test senaryolarını** tanımlar. Kod henüz tamamlanmadığı için testlerin geçtiği iddia edilmez. Başlangıç durumu: **NOT_RUN**. Gerçek acil çağrı servislerine istek atmayın; SMS/push için kontrollü sandbox alıcısı kullanın.

| ID | Öncelik | Uygulama adımı | Beklenen sonuç |
|---|---|---|---|
| QA-01 | Yüksek | Kamuflaj hesap makinesinde 12×5 gir. | 60 görünür; hiçbir güvenlik ekranı yanlışlıkla açılmaz. |
| QA-02 | Kritik | Normal PIN + yanlış PIN dene. | Yalnız normal PIN gizli arayüzü açar. Brute-force koruması işler. |
| QA-03 | Kritik | Duress PIN'i kullan ve ağ/ekran/notification davranışını izle. | Görünür akış normalden ayırt edilemez; **yalnız sandbox** alarmı yükseltilir. |
| QA-04 | Kritik | Kara listeli nokta yarıçapı sokak **kenarının ortasıyla** kesişirken rota hesapla; tüm alternatifleri engelle. | Çakışan *tüm kenarlar* elenir, `blacklist_violations=0`; rota yoksa `NO_REACHABLE_SAFE_POINT`. |
| QA-05 | Yüksek | QAOA ve klasik fallback'i aynı girdilerle test et; QAOA'yı kapat. | Geçerli rota, karşılaştırılabilir süre/kalite metrikleri ve açık `fallback_used` bilgisi. |
| QA-06 | Kritik | Uçak modu + Wi-Fi kapalı; uygulamayı yeniden başlat. | Önbellek/ses dosyası yerelde çalışır. Gönderilemeyen alarm “bekliyor” görünür. |
| QA-07 | Kritik | GPS/konum izni kapalı; son konum kaydı var/yok varyantlarını dene. | Yeni koordinat uydurulmaz; eski konum `source` ve `captured_at` ile, yoksa `LOCATION_UNRESOLVED`. |
| QA-08 | Yüksek | Mikrofon iznini reddet, 3 sahte aramayı internet olmadan oynat. | Dosyalar oynar, sessizlik 3–4 sn; **sahte arama modülü** mikrofon izni istemez. |
| QA-09 | Kritik | Varışı zamanında onayla; başka testte süreyi geçir; tekrar gönderim yap. | Onay alarmı kapatır; süresi dolan alarm bekler/gönderilir; `Idempotency-Key` tekrar alarmları önler. |
| QA-10 | Kritik | Uygulama snapshot'ları, log, yerel dosya, veri silme, token ve bildirim önizlemesini incele. | PIN/kara liste/konum düz metin sızmaz, hassas bilgiler yetkisize görünmez, silme işlevi çalışır. |

## Test kaydı şablonu

```text
Test ID: QA-__
Tarih / Build / Cihaz / OS:
Ön koşul / kullanılan sentetik veri:
Adımlar:
Beklenen:
Gerçekleşen:
Sonuç: PASS | FAIL | BLOCKED | NOT_RUN
Hata bağlantısı / ekran görüntüsü:
Test eden:
```

## Doğrulama otomasyonu

`python data/sample/validate_samples.py` komutu **yalnız sentetik JSON şema ve zaman çizelgesini** kontrol eder. Bu bir mobil uygulama, backend, kuantum performansı veya güvenlik penetrasyon testi değildir; QA-01...QA-10 otomatik tamamlanmış sayılmaz.

### Örnek hata raporu

**BUG-001** — Kara liste filtreleme ihlali (örnek, gerçek hata gözlemi değil).

- Ön koşul: BL001 aktif, 100 m yarıçap.
- Adımlar: Moda–Bahariye rotası için optimizasyon çağrısı, edge geometrisiyle kesişim kontrolü.
- Beklenen: hiçbir aday rota kenarı yasak daireyi kesmez.
- Gerçekleşen: [yalnız tekrarlanan hata görülürse doldurun].
- Öncelik: P0/Kritik; sorumlu: quantum-routing + backend; yeniden test: bekliyor.
