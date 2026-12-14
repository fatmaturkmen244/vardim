# 240 saniyelik jüri provası — uygulanabilir kontrol planı

Tam zaman akışı: [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## Hazırlık

- **Sunucu:** Problem, KADES karşılaştırması, özet; 240 saniyelik kronometreyi çalıştırır.
- **Mobil operatör:** Hesap makinesi kamuflajı, demo PIN ve duress PIN'in yalnız güvenli test ortamında çalışması; ekran videosu alır.
- **Rota operatörü:** `solver.name`, `fallback_used`, `blacklist_violations`, iki rotanın mesafe/skor değerlerini **gerçek solver JSON çıktısından** gösterir. Çalışmayan modül varsa “mock” etiketi kullanır.
- **QA:** İnterneti kapatır, önbelleği ve “alarm bekliyor” durumunu gösterir, konum iznini kapatınca son konumun zaman damgasını kontrol eder. Gerçek SMS, KADES veya 112 çağrısı göndermez.
- **Ses:** Önceden üretilmiş MP3'ler HeyGen'de tutulur, GitHub'a eklenmeyecektir. Gerçek cihazda oynatıcı yoksa sahne mock/blocked sayılır.

## İki tur

1. **Teknik prova:** `DEMO_SCRIPT.md` zaman çizelgesindeki her sahneyi `REAL / MOCK / BLOCKED` olarak kaydet. Bekleyen testleri `PASS` yazma.
2. **Jüri provası:** 240 sn kesintisiz ekran videosu çek. Toplam süreyi ölç, geçerse konuşmayı kısalt. Hesaplanmamış metrik veya doğrulanmamış güvenli nokta gösterme.

```text
Tarih / build / cihaz:
Sunucu / operatör:
Teknik prova süresi:
Jüri prova süresi:
REAL / MOCK / BLOCKED sahneleri:
Gerçek solver sonucu ve kara liste ihlali:
Sessiz alarm alıcısı: SANDBOX (zorunlu)
Offline bekleyen bildirim:
QA kanıt dosyası:
Gerçek pilot bölge teyidi: HAYIR (varsayılan)
Başarısız bloklar / yeniden prova adımları:
```

`scripts/qa_readiness.py` raporunun `ready=false` dönmesi bir başarısızlık değil, doğrulanmamış güvenlik iddialarının jüriye sunulmaması için gereken korumadır.
