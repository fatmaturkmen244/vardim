# Benchmark: Klasik en kısa yol vs. hibrit kuantum güvenli rota

Ortam: Python 3.13.18, Qiskit 2.6.3, Aer 0.18.4, qiskit-optimization 0.7.0. QAOA, Aer simülatöründe çalışır (gerçek donanım değil).

Güvenlik skoru: rotadaki sokakların mesafe ağırlıklı güvenlik ortalaması (0-100). Kara liste ihlali: yasak yarıçaptan geçen sokak + yasak düğüm sayısı.

## Özet

| Senaryo | Hedef | Klasik: mesafe / güvenlik / ihlal | Kuantum (QAOA): mesafe / güvenlik / ihlal | Ek mesafe | Kübit | QAOA optimum oranı | QAOA süre (sn) |
|---|---|---|---|---|---|---|---|
| S1 | 7/24 Petrol | 800 m / 56.5 / **3** | 821 m / 68.8 / **0** | %+2.6 | 16 | 5/5 | 5.5 |
| S2 | Nöbetçi Eczane | 800 m / 56.0 / **3** | 821 m / 56.5 / **0** | %+2.6 | 16 | 5/5 | 5.0 |
| S3 | Market (22:00'de kapanır) | 620 m / 61.7 / **0** | 620 m / 61.7 / **0** | %+0.0 | 16 | 5/5 | 4.6 |
| S4 | Karakol | 683 m / 45.5 / **3** | 821 m / 66.7 / **0** | %+20.2 | 11 | 5/5 | 2.0 |

## S1: Gece 23:00, Ev -> en yakın açık güvenli nokta, kara liste: Kafe X

Kara liste: Kafe X (failin işletmesi)

| Çözücü | Rota | Mesafe | Güvenlik | İhlal | QUBO enerjisi | Yedek kullanıldı mı | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra (en kısa) | Ev (kullanıcı) → Kavşak A → Kavşak B → Kavşak D → 7/24 Petrol | 800 m | 56.5 | 3 | - | - | - |
| exact | Ev (kullanıcı) → Kavşak A → Kavşak C → Kavşak E → 7/24 Petrol | 821 m | 68.8 | 0 | 15.897 | hayır | 0.031 |
| simulated_annealing | Ev (kullanıcı) → Kavşak A → Kavşak C → Kavşak E → 7/24 Petrol | 821 m | 68.8 | 0 | 15.897 | hayır | 0.33 |
| qaoa | Ev (kullanıcı) → Kavşak A → Kavşak C → Kavşak E → 7/24 Petrol | 821 m | 68.8 | 0 | 15.897 | hayır | 5.796 |

## S2: Gece 23:00, kara liste: Kafe X + failin evinin sokağı

Kara liste: Kafe X (failin işletmesi), Failin evinin sokağı

| Çözücü | Rota | Mesafe | Güvenlik | İhlal | QUBO enerjisi | Yedek kullanıldı mı | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra (en kısa) | Ev (kullanıcı) → Kavşak A → Kavşak B → Kavşak D → Nöbetçi Eczane | 800 m | 56.0 | 3 | - | - | - |
| exact | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) → Nöbetçi Eczane | 821 m | 56.5 | 0 | 18.927 | hayır | 0.034 |
| simulated_annealing | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) → Nöbetçi Eczane | 821 m | 56.5 | 0 | 18.927 | hayır | 0.369 |
| qaoa | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) → Nöbetçi Eczane | 821 m | 56.5 | 0 | 18.927 | hayır | 5.142 |

## S3: Gündüz 14:00, market tercihli, kara liste: Kafe X

Kara liste: Kafe X (failin işletmesi)

| Çözücü | Rota | Mesafe | Güvenlik | İhlal | QUBO enerjisi | Yedek kullanıldı mı | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra (en kısa) | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) | 620 m | 61.7 | 0 | - | - | - |
| exact | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) | 620 m | 61.7 | 0 | 13.328 | hayır | 0.035 |
| simulated_annealing | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) | 620 m | 61.7 | 0 | 13.328 | hayır | 0.297 |
| qaoa | Ev (kullanıcı) → Kavşak A → Kavşak B → Market (22:00'de kapanır) | 620 m | 61.7 | 0 | 13.328 | hayır | 4.367 |

## S4: Gece 02:00, Park girişi -> Karakol, kara liste: Kafe X

Kara liste: Kafe X (failin işletmesi)

| Çözücü | Rota | Mesafe | Güvenlik | İhlal | QUBO enerjisi | Yedek kullanıldı mı | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra (en kısa) | Park girişi → Kavşak C → Kavşak D → Karakol | 683 m | 45.5 | 3 | - | - | - |
| exact | Park girişi → Kavşak C → Kavşak E → 7/24 Petrol → Karakol | 821 m | 66.7 | 0 | 16.413 | hayır | 0.001 |
| simulated_annealing | Park girişi → Kavşak C → Kavşak E → 7/24 Petrol → Karakol | 821 m | 66.7 | 0 | 16.413 | hayır | 0.254 |
| qaoa | Park girişi → Kavşak C → Kavşak E → 7/24 Petrol → Karakol | 821 m | 66.7 | 0 | 16.413 | hayır | 2.202 |
