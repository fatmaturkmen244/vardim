# quantum-routing (`qroute`)

Vardım'ın hibrit kuantum-klasik güvenli rota motoru. Sahibi: Fatma.

## Ne yapar?

1. **Hedef seçimi (klasik):** Şu an açık olan ve kara listede olmayan güvenli noktalardan (7/24 petrol, market, nöbetçi eczane, karakol) risk maliyeti en düşük olanı seçer.
2. **Koridor (klasik ön işleme):** Mesafeye ve riske göre en iyi 2'şer yol + kara listeden arındırılmış en iyi yol birleştirilir. Kübit sayısı tüm şehir yerine bu koridorla sınırlı kalır (örnekte 11-16 kübit).
3. **QUBO:** Her koridor sokağı bir `x_e` biti, her ara düğüm bir `y_v` yardımcı biti.
   - Amaç: `Σ c_e·x_e + P_hard·Σ_{e∈kara liste} x_e`
   - `c_e = (mesafe/100)·(1 + λ·(1 − güvenlik_e))`, güvenlik = saate göre aydınlatma + kalabalık
   - Yol kısıtları: `deg(s)=1`, `deg(t)=1`, `deg(v) − 2·y_v = 0` (ceza terimine çevrilir)
   - `P_hard = Σ c_e + 1`: yasak tek bir sokak bile hiçbir zaman kârlı olamaz (sert kısıt). Ceza bilerek "yeterince büyük ama gereksiz büyük değil" seçildi; aşırı ceza QAOA enerji manzarasını bozuyordu (ilk denemede 3/3 başarısız).
4. **Çözücü:** `qaoa` (Qiskit Aer SamplerV2 + COBYLA, reps=2, normalize edilmiş QUBO, lineer rampa başlangıcı), `exact` (2^n brute force, doğrulama), `simulated_annealing` (büyük graflar). `auto`: ≤20 kübitte QAOA.
5. **Güvenlik kilidi:** Çözücü geçersiz ya da kara liste ihlalli rota döndürürse kullanıcıya asla gösterilmez; kara listeden arındırılmış klasik güvenli Dijkstra'ya düşülür (`fallback_used`).

## Kullanım

```bash
pip install -r requirements.txt
pytest -q                    # 13 test, QAOA testi dahil (~10 sn)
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

- Örnek graf sentetik (13 düğüm). Gerçek veri için `osmnx` + belediye aydınlatma + yoğunluk verisi.
- QAOA simülatörde çalışıyor; gerçek donanımda gürültü nedeniyle `exact`/SA ile çapraz doğrulama ve güvenlik kilidi korunmalı.
- Büyük şehir graflarında koridor yaklaşımı şart; 20+ kübitte `auto` simüle tavlamaya geçer.
