# app

Mobil istemci (öneri: React Native + Expo ya da Flutter).

Sorumluluklar:
- **Gizli Arayüz:** Açılışta çalışan bir Hesap Makinesi. Belirli bir dizi (ör. `1987=`) gerçek arayüzü açar.
- Güvenli rota haritası: `quantum_route` ile `classical_shortest_route` yan yana, güvenlik skoru rozetleri.
- Kişisel Kara Liste ekranı (`GET/POST /api/blacklist`).
- Sahte arama ekranı, sessiz alarm onayı, güvenli alana varış onayı ve duress PIN girişi.

Bağımlılık: yalnızca [`docs/api-contract.md`](../docs/api-contract.md). Backend hazır olana kadar oradaki örnek JSON'larla mock sunucu kullanılabilir.

## web/ (2. faz prototipi)

- `web/index.html`: Leaflet harita. Backend'e (`/api/route/optimize`) bağlanır; OSM altlığı kullanır.
- `web/engine.js`: aynı rota modelinin tarayıcı sürümü (QUBO kesin çözüm / tavlama). Backend yoksa devreye girer.
- `web/standalone.html`: veri ve motor gömülü, tek dosya. `python quantum-routing/scripts/export_web_data.py` ile üretilir.

Başlatma: repo kökünde `python run_demo.py`.
