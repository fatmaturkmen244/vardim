# backend

REST API (öneri: Python FastAPI; `quantum-routing` paketini doğrudan import eder).

Sorumluluklar:
- [`docs/api-contract.md`](../docs/api-contract.md) uç noktaları.
- Acil durum akışı: güvenilir kişilere SMS/push, canlı konum oturumu, varış onayı zaman aşımı.
- Kara listenin şifreli saklanması (kullanıcı başına anahtar; sunucu loglarında koordinat yok).
- Açık güvenli noktalar (7/24 petrol, market, nöbetçi eczane, karakol) veri katmanı.
