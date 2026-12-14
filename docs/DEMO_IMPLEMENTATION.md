# Kadıköy demo uygulama entegrasyonu

Bu PR'daki `data/sample/` kurgusal test noktaları gerçek işletme veya güvenlik verisi değildir.

## Testler

```bash
python data/sample/validate_samples.py
python -m pytest tests -q
```

- `adapter.py` API v0.1 için `lng` → `lon`, `is_24_7` → `open_24_7` dönüşümlerini yapar.
- `open_now` yalnız bağımsız ve güncel bir kaynaktan açıkça verilen boolean değer olduğunda doldurulur. **24/7 bilgisi teyit edilmemiştir; otomatik açık varsayılmaz.**
- `hospital` API enum'unda olmadığından sözleşme değiştirilmeden hedef olarak gönderilmez.
- `blacklist.json` işletmelerinin POI katalog kimliği olmadığı için örnekleri `blacklist.extra_points` olarak dönüştürülür.
- `geometry.py`, yolun **tüm segmentlerini** kaçınma yarıçapıyla kıyaslar; yalnız iki uç nokta kontrolü yeterli değildir.
- `shortest_path` bir **demo klasik Dijkstra** fonksiyonudur, hibrit kuantum güvenlik optimizasyonu değildir.

## Uygulama/bileşen bağlantıları

1. Mock veri için yalnız doğrulanmış açık noktaları haritada gösterin ve demo ibaresini ekleyin.
2. API çağrısında `blacklist.extra_points` içine `blacklist_extra_points()` verin.
3. QUBO adaylarını oluşturmadan önce filtreyi uygulayın, çözümden sonra da kenar ihlallerini denetleyin.
4. Tüm alternatifler yasaklıysa rota üretmeyin: `NO_REACHABLE_SAFE_POINT`.
5. Sahte arama MP3'leri yerelde oynatılmalı; mikrofon ve internet gerektirmemeli.
6. Offline kuyrukta ağ yokken bildirimi **gönderildi** diye değil **bekliyor** diye gösterin.

Bunlar üretilmiş küçük yardımcı bileşenlerdir; mobil/backend entegrasyonunun veya gerçek sokak grafının tamamlandığı anlamına gelmez. Acil durumda 112 aranmalıdır.
