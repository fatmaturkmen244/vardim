# data

| Klasör | İçerik | Kaynak / lisans |
|---|---|---|
| `pilot-kadikoy-moda/` | 2. faz pilot önbelleği: yaya ağı (`walk_edges.geojson`), güvenli noktalar (`safe_points.geojson`), kalabalık vekili noktalar (`activity.geojson`), `meta.json` | `meta.json` içindeki `source`: `osm` (osmnx ile OpenStreetMap, ODbL) ya da `overture` (Overture Maps, OSM tabanlı; ODbL + CDLA-Permissive-2.0) |
| `istanbul-kadikoy-moda/` | Overture Maps ham kesiti (sokak parçaları ve işletmeler) | Overture Maps 2026-11-18.0, bkz. `ATTRIBUTION.md` |
| `sample/` | Sentetik demo verisi | - |
| `raw/`, `private/` | `.gitignore` ile dışarıda | - |

## Pilot bölge

Kadıköy / Moda: merkez 40.9865, 29.0280, yarıçap 800 m.

## Pilot önbelleğini üretme

```bash
cd quantum-routing
python scripts/fetch_osm.py                    # önerilen: OSM, internet gerekir
python scripts/build_pilot_from_overture.py    # yedek: repodaki Overture verisinden, internetsiz
python scripts/export_web_data.py              # harita arayüzü için app/web/pilot-data.json
```

Repodaki önbellek şu an **Overture** yedeğinden üretildi, çünkü bu repoyu hazırlayan ortam OpenStreetMap uç noktalarına (Overpass, osmnx) erişemedi. Overture sokakları OSM'den gelir ama `lit` etiketini taşımaz. `fetch_osm.py` bir kez çalıştırılınca aynı dosyalar OSM etiketleriyle yenilenir; kod değişmeden aydınlatma `lit=yes/no` etiketinden okunur.

## Kenar güvenlik maliyeti

`c_e = (uzunluk / 100) · (1 + λ · (1 − güvenlik_e))`, λ = 3 (varsayılan).

- **Aydınlatma:** `lit` etiketi varsa ondan (`yes` 0.95, `no` 0.10, `limited` 0.60). Yoksa `highway` sınıfından tahmin (ana cadde 0.90, ara sokak 0.55, patika 0.25 ...).
- **Kalabalık:** `highway` sınıfı tabanı + 25 m içindeki dükkân, restoran, durak vb. sayısı. Gece yalnızca geç saate kadar açık olabilecek türler sayılır.
- **Güvenlik:** gece 0.65 · aydınlatma + 0.35 · (0.6 · kalabalık), gündüz 0.40 · aydınlatma + 0.60 · kalabalık.
- **Açılış saatleri:** OSM `opening_hours=24/7` ise 7/24. Karakol, hastane ve petrol 7/24, eczane ve market 08:00-22:00 varsayılır (nöbetçi eczane verisi bağlı değil).

## Türkiye / İstanbul açık veri kontrolü

| Kaynak | Uygun veri | Durum |
|---|---|---|
| [İBB Açık Veri](https://data.ibb.gov.tr) | Toplu taşıma durakları ([durak etiketi](https://data.ibb.gov.tr/en/dataset?tags=durak)), [UKOME ana arterler](https://data.ibb.gov.tr/tr/dataset/ana-arter-veri-seti) | Kullanılabilir. Duraklar kalabalık vekiline, ana arterler yol sınıfına eklenebilir. Henüz entegre değil. |
| [Kadıköy Belediyesi Açık Veri](https://acikveri.kadikoy.bel.tr) | [Sokak ve cadde bilgisi](https://acikveri.kadikoy.bel.tr/en/dataset/kadikoy-sokak-ve-cadde-bilgisi), [iskele yolcu sayıları](https://acikveri.kadikoy.bel.tr/en/dataset/kadikoy-deniz-iskeleleri-yolcu-sayilari), park ve yeşil alan | Kullanılabilir. Yolcu sayıları iskele çevresi kalabalığı için, park verisi gece riskli alan önerisi için. Henüz entegre değil. |
| Sokak aydınlatması (direk / lamba envanteri) | Bulunamadı | İBB ve Kadıköy portallarında yayımlanmış bir aydınlatma envanteri bulunamadı. Şimdilik OSM `lit` etiketi + yol sınıfı vekili kullanılıyor. |
| NASA Black Marble (VIIRS gece ışığı) | ~500 m çözünürlük | Sokak ölçeği için fazla kaba; semt düzeyinde kalibrasyon için kullanılabilir. |
