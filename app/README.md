# app

Mobil istemci (öneri: React Native + Expo ya da Flutter).

Sorumluluklar:
- **Gizli Arayüz:** Açılışta çalışan bir Hesap Makinesi. Belirli bir dizi (ör. `1987=`) gerçek arayüzü açar.
- Güvenli rota haritası: `quantum_route` ile `classical_shortest_route` yan yana, güvenlik skoru rozetleri.
- Kişisel Kara Liste ekranı (`GET/POST /api/blacklist`).
- Sahte arama ekranı, sessiz alarm onayı, güvenli alana varış onayı ve duress PIN girişi.

Bağımlılık: yalnızca [`docs/api-contract.md`](../docs/api-contract.md). Backend hazır olana kadar oradaki örnek JSON'larla mock sunucu kullanılabilir.
