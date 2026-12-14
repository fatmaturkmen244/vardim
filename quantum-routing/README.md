# quantum-routing (`qroute`)

Vardım'ın hibrit kuantum-klasik güvenli rota motoru. Sahibi: Fatma.

## Ne yapar?

1. **Hedef seçimi (klasik):** Şu an açık olan ve kara listede olmayan güvenli noktalardan (7/24 petrol, market, nöbetçi eczane, karakol) risk maliyeti en düşük olanı seçer.
2. **Koridor (klasik ön işleme):** Mesafeye ve riske göre en iyi 2'şer yol + kara listeden arındırılmış en iyi yol birleştirilir, ardından derece-2 zincirler tek kenara indirgenir. Kübit sayısı tüm şehir yerine bu koridorla sınırlı kalır.
3. **QUBO:** Her koridor sokağı bir `x_e` biti, her ara düğüm bir `y_v` yardımcı biti.
   - Amaç: `Σ c_e·x_e + P_hard·Σ_{e∈kara liste} x_e`
   - `c_e = (mesafe/100)·(1 + λ·(1 − güvenlik_e))`, güvenlik = saate göre aydınlatma + kalabalık
   - Yol kısıtları: `deg(s)=1`, `deg(t)=1`, `deg(v) − 2·y_v = 0` (ceza terimine çevrilir)
   - `P_hard = Σ c_e + 1`: yasak tek bir sokak bile hiçbir zaman kârlı olamaz (sert kısıt). Ceza bilerek "yeterince büyük ama gereksiz büyük değil" seçildi; aşırı ceza QAOA enerji manzarasını bozuyordu (ilk denemede 3/3 başarısız).
4. **Çözücü:** `qaoa` (Qiskit Aer SamplerV2 + COBYLA, reps=2, normalize edilmiş QUBO, lineer rampa başlangıcı), `exact` (2^n brute force, doğrulama), `simulated_annealing` (büyük graflar). `auto`: ≤20 kübitte QAOA.
5. **Güvenlik kilidi:** Çözücü geçersiz ya da kara liste ihlalli rota döndürürse kullanıcıya asla gösterilmez; kara listeden arındırılmış klasik güvenli Dijkstra'ya düşülür (`fallback_used`).

## Gerçek veriyle demo: Kadıköy / Moda

`real_demo.py`, Overture Maps'ten (OpenStreetMap tabanlı) alınan **gerçek sokak ağı ve işletmelerle** 1.424 kavşaklı bir yürüme grafı kurar ve gece 23:00 için 4 senaryoyu çalıştırır.

```bash
python real_demo.py --seeds 3     # ~6 dk; results/real_map.html, real_demo.md, real_demo.json
```

`results/real_map.html` dosyasını tarayıcıda aç: iki rota, kara liste bölgeleri ve açık güvenli noktalar haritada.

| Senaryo | Klasik en kısa: mesafe / güvenlik / kara listede yürünen | Kuantum güvenli | Kübit | QAOA optimum |
|---|---|---|---|---|
| R1 Moda → karakol | 1046 m / 49.3 / 0 m | 1162 m / 65.9 / **0 m** | 16 | 3/3 |
| R2 güvenli rotadaki işletme kara listede | 1046 m / 49.3 / 0 m | 1100 m / 58.7 / **0 m** | 22 | 1/3 (diğerleri optimumdan %0.02 uzak) |
| R3 Moda Cad. güneyi → karakol | 787 m / 48.8 / 195 m | 791 m / 63.5 / **0 m** | 18 | 3/3 |
| R4 Yeldeğirmeni → hastane, 2 işletme | 895 m / 73.9 / 471 m | 1088 m / 67.2 / **0 m** | 18 | 3/3 |

R4'te güvenlik skoru düşüyor: en güvenli cadde kara listedeki iki işletmenin önünden geçtiği için rota daha sakin sokaklara kayıyor. Kara liste her zaman önce gelir.

**Ne gerçek, ne vekil?** Sokak geometrisi, bağlantılar, yol sınıfı ve işletme konumları gerçek. Aydınlatma yol sınıfından, kalabalık 25 m çevredeki gerçek işletme sayısından türetilen vekil değerler. Açılış saatleri Overture'da olmadığı için karakol ve hastaneler 7/24, eczane ve marketler 08-22 varsayıldı. Ayrıntı: [`results/real_demo.md`](results/real_demo.md).

**Kübit sayısı nasıl küçük kalıyor?** 1) Koridor: aday yolların birleşimi (36-98 sokak parçası). 2) Zincir indirgeme (`contract_corridor`): rotanın seçim yapmadığı derece-2 düğümler tek kenara katlanır. Bu kesin bir indirgemedir ve kübit sayısını 16-22'ye düşürür.

## Kullanım

```bash
pip install -r requirements.txt
pytest -q                    # 18 test, QAOA ve gerçek veri testleri dahil (~30 sn)
pytest -q -m "not slow"      # QAOA'sız hızlı testler
python benchmark.py          # results/benchmark.md + benchmark.json (~1.5 dk)
```

```python
from qroute import BlacklistEntry, build_sample_district, optimize_route

g = build_sample_district(hour=23)
r = optimize_route(g, origin=0, blacklist=[BlacklistEntry(node_id=10, radius_m=120)], solver="qaoa")
r["quantum_route"]["blacklist_violations"]   # 0
```

Çıktı `docs/api-contract.md` içindeki `POST /api/route/optimize` yanıtının çekirdeğidir.

## Benchmark özeti (gece, Aer simülatörü)

| Senaryo | Klasik en kısa: mesafe / güvenlik / ihlal | Kuantum güvenli: mesafe / güvenlik / ihlal | QAOA optimum |
|---|---|---|---|
| S1 Ev → 7/24 Petrol | 800 m / 56.5 / 3 | 821 m / 68.8 / **0** | 5/5 |
| S2 + failin evinin sokağı | 800 m / 56.0 / 3 | 821 m / 56.5 / **0** | 5/5 |
| S3 Gündüz, market | 620 m / 61.7 / 0 | 620 m / 61.7 / **0** | 5/5 |
| S4 Park → Karakol (02:00) | 683 m / 45.5 / 3 | 821 m / 66.7 / **0** | 5/5 |

Ayrıntı: [`results/benchmark.md`](results/benchmark.md).

## Sınırlar ve sonraki adımlar

- Aydınlatma ve kalabalık hâlâ vekil değer. Sıradaki adım: İBB aydınlatma / mobilite verisi ve nöbetçi eczane listesi.
- QAOA simülatörde çalışıyor; gerçek donanımda gürültü nedeniyle `exact`/SA ile çapraz doğrulama ve güvenlik kilidi korunmalı.
- Büyük şehir graflarında koridor yaklaşımı şart; 20+ kübitte `auto` simüle tavlamaya geçer.
