# Kadıköy sentetik pilot verileri

**UYARI:** Buradaki 10 güvenli nokta ve iki kara liste işletmesi tamamen kurgusaldır; koordinatlar Kadıköy çevresine yerleştirilmiş test örnekleridir. Gerçek işletme, nöbetçi eczane, karakol, hastane ve çalışma saati doğrulaması yapılmamıştır. **Canlı güvenlik yönlendirmesinde kullanmayın.** Aydınlatma/kalabalık skorları temsili olup gerçek risk ölçümü değildir.

## Dosyalar

- `safe_points.json`: 10 nokta; `id, name, type, lat, lng, is_24_7, lighting_score, crowd_score`. Skorlar 1–10.
- `blacklist.json`: iki kurgusal kullanıcı kaçınma bölgesi; `radius_m` metre cinsindendir. Kişi/şirket hakkında gerçek bir iddia içermez.
- `validate_samples.py`: standart Python ile doğrulama; `python data/sample/validate_samples.py`.

## API entegrasyonu

Mevcut `docs/api-contract.md` **v0.1** `SafePoint` nesnesi `lon`, `open_24_7`, `open_now` alanlarını ve `petrol|market|eczane|karakol` türlerini kullanır. Demo verisinde kullanıcı gereksinimine göre `lng` ve `is_24_7` vardır. Backend/mock adaptöründe `lon=lng`, `open_24_7=is_24_7` dönüştürün; `open_now` alanını demo saatindeki doğrulanmış çalışma çizelgesinden hesaplayın, `is_24_7` ile eşitlemeyin. `hospital` mevcut API enum'unda **yoktur**, ek sözleşme onayı olmadan rota hedefi olarak tüketilmemeli.

Kara liste için `kind="business"` + `poi_id` mevcut API modeliyle ancak işletme POI kataloğunda tanımlıysa eşleştirilebilir. Örnekte katalog kaydı olmadığı için `lat/lng/radius_m` üçlüsünden `blacklist.extra_points` üretilmelidir; `radius_m` değerlerini değiştirmeyin. `reason_code` yalnızca sentetik koddur; kişisel risk gerekçelerini düz metin olarak loglamayın.

**Önemli:** Sadece koordinatlarla kara liste ihlalsiz rota kanıtlanamaz. Gerçek sokak grafının *tüm kenar geometrileri* ile yarıçap kesişimi test edilmeli. Sadece düğüm veya hedef uzaklığı yeterli değildir.

Nöbetçi eczaneler tarih/saat bazında değişir, `is_24_7=false` olmaları demo zamanında açık oldukları anlamına gelmez. `crowd_score` günün saatine göre değişebilir. Veriler yalnızca sunum/mock test amaçlıdır.
