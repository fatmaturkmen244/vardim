# Gerçek veri demosu: Kadıköy / Moda, saat 23:00

Graf: 1424 kavşak, 1987 sokak parçası, 6288 işletme. QAOA, Qiskit Aer simülatöründe çalışır.

## Varsayımlar

- Sokak ağı ve işletme konumları gerçek: Overture Maps (OpenStreetMap tabanlı), sürüm 2026-11-18.0.
- Aydınlatma, yol sınıfından türetilen bir vekil değer (ana cadde 0.90, ara sokak 0.55, merdiven 0.30 ...).
- Kalabalık, sokağın 25 m çevresindeki gerçek işletme sayısından türetildi; gece yalnızca geç saate kadar açık olabilecek türler (bar, restoran, kafe, market, eczane ...) sayıldı.
- Açılış saatleri Overture'da yok: karakol ve adında "hastane" geçen yerler 7/24 (poliklinikler hariç), eczane ve market 08:00-22:00 varsayıldı (nöbetçi eczane verisi bağlı değil).
- Kara listedeki işletmeler, etkiyi göstermek için rota üstündeki (R2 dışında klasik en kısa rota, R2'de güvenli rota) gerçek bir işletmenin konumundan seçildi. Adları gösterilmez.

## Özet

| Senaryo | Hedef | Klasik: mesafe / güvenlik / kara listede yürünen | Kuantum: mesafe / güvenlik / kara listede yürünen | Kübit (koridor → indirgenmiş) | QAOA optimum |
|---|---|---|---|---|---|
| R1 | Kadıköy İlçe Emniyet Müdürlüğü Çocuk Büro Amirliği | 1046 m / 49.3 / **0 m** | 1162 m / 65.9 / **0 m** | 16 (61 → 10 kenar) | 3/3 |
| R2 | Kadıköy İlçe Emniyet Müdürlüğü Çocuk Büro Amirliği | 1046 m / 49.3 / **0 m** | 1100 m / 58.7 / **0 m** | 22 (98 → 14 kenar) | 1/3 |
| R3 | Kadıköy İlçe Emniyet Müdürlüğü Çocuk Büro Amirliği | 787 m / 48.8 / **194 m** | 791 m / 63.5 / **0 m** | 18 (36 → 11 kenar) | 3/3 |
| R4 | Avrasya Hastanesi | 895 m / 73.9 / **471 m** | 1088 m / 67.2 / **0 m** | 18 (61 → 11 kenar) | 3/3 |

## R1: Moda iç sokaklar → en yakın açık güvenli nokta

- Klasik en kısa: Ruşen Ağa Sokağı → Dr. Esat Işık Caddesi → Hacı Şükrü Sokağı → Soner Sokağı → Kuzu Kestane Sokağı → Hacı Ahmet Bey Sokağı → Halil Ethem Sokağı → Cevahir Sokağı → Profesör Vehbi Sarıdal Sokağı → Hasırcı Sokağı → İhlas Sokağı → Yoğurtçu Parkı Caddesi
- Kuantum güvenli: Ağabey Sokağı → Şair Nefi Sokağı → Bademaltı Sokağı → General Asım Gündüz Caddesi → Dr. Esat Işık Caddesi → Yoğurtçu Parkı Caddesi
- Kara liste: yok

| Çözücü | Mesafe | Güvenlik | En riskli sokak | Kara listede yürünen | QUBO enerjisi | Yedek | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra | 1046 m | 49.3 | 36.6 | 0 m | - | - | - |
| exact | 1162 m | 65.9 | 56.8 | 0 m | 23.493 | hayır | 0.03 |
| simulated_annealing | 1162 m | 65.9 | 56.8 | 0 m | 23.493 | hayır | 0.282 |
| qaoa | 1162 m | 65.9 | 56.8 | 0 m | 23.493 | hayır | 10.84 |

## R2: Aynı başlangıç, güvenli rotadaki bir işletme kara listede

- Klasik en kısa: Ruşen Ağa Sokağı → Dr. Esat Işık Caddesi → Hacı Şükrü Sokağı → Soner Sokağı → Kuzu Kestane Sokağı → Hacı Ahmet Bey Sokağı → Halil Ethem Sokağı → Cevahir Sokağı → Profesör Vehbi Sarıdal Sokağı → Hasırcı Sokağı → İhlas Sokağı → Yoğurtçu Parkı Caddesi
- Kuantum güvenli: Ağabey Sokağı → Şair Nefi Sokağı → Bademaltı Sokağı → General Asım Gündüz Caddesi → Kalfaoğlu Sokağı → Canan Sokağı → Süleymanpaşa Sokağı
- Kara liste: Kara listedeki işletme (kahveci)

| Çözücü | Mesafe | Güvenlik | En riskli sokak | Kara listede yürünen | QUBO enerjisi | Yedek | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra | 1046 m | 49.3 | 36.6 | 0 m | - | - | - |
| exact | 1100 m | 58.7 | 41.0 | 0 m | 24.653 | hayır | 3.564 |
| simulated_annealing | 1100 m | 58.7 | 41.0 | 0 m | 24.653 | hayır | 0.31 |
| qaoa | 1100 m | 58.7 | 41.0 | 0 m | 24.653 | hayır | 74.318 |

## R3: Moda Caddesi güneyi → en yakın açık güvenli nokta, kara liste

- Klasik en kısa: Dr. Esat Işık Caddesi → Safa Sokağı → Şair Latifi Sokağı → Profesör Vehbi Sarıdal Sokağı → Bediha Muvahhit Sokağı → Bedia Muvahhit Sokağı → Bediha Muvahhit Sokağı → Rahmeti Arat Sokağı → Yoğurtçu Parkı Caddesi
- Kuantum güvenli: Dr. Esat Işık Caddesi → Yoğurtçu Parkı Caddesi
- Kara liste: Kara listedeki işletme (kahveci)

| Çözücü | Mesafe | Güvenlik | En riskli sokak | Kara listede yürünen | QUBO enerjisi | Yedek | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra | 787 m | 48.8 | 22.7 | 194 m | - | - | - |
| exact | 791 m | 63.5 | 35.4 | 0 m | 16.569 | hayır | 0.142 |
| simulated_annealing | 791 m | 63.5 | 35.4 | 0 m | 16.569 | hayır | 0.287 |
| qaoa | 791 m | 63.5 | 35.4 | 0 m | 16.569 | hayır | 13.061 |

## R4: Yeldeğirmeni → en yakın açık güvenli nokta, iki işletme kara listede

- Klasik en kısa: Rıhtım Caddesi → Söğütlüçeşme Caddesi → Kuşdili Caddesi → Çilek Sokağı → Tulumbacı Asım Sokağı
- Kuantum güvenli: Rıhtım Caddesi → Yasa Caddesi → Üzellik Sokağı → Serasker Caddesi → Süleymanpaşa Sokağı → General Asım Gündüz Caddesi → Ali Suavi Sokağı → Nihal Sokağı → Kuşdili Caddesi → Karadut Sokağı → Çilek Sokağı → Tulumbacı Asım Sokağı
- Kara liste: Kara listedeki işletme (restoran), Kara listedeki işletme (restoran)

| Çözücü | Mesafe | Güvenlik | En riskli sokak | Kara listede yürünen | QUBO enerjisi | Yedek | Süre (sn) |
|---|---|---|---|---|---|---|---|
| Klasik Dijkstra | 895 m | 73.9 | 40.8 | 471 m | - | - | - |
| exact | 1088 m | 67.2 | 22.7 | 0 m | 21.58 | hayır | 0.148 |
| simulated_annealing | 1088 m | 67.2 | 22.7 | 0 m | 21.58 | hayır | 0.298 |
| qaoa | 1088 m | 67.2 | 22.7 | 0 m | 21.58 | hayır | 13.013 |
