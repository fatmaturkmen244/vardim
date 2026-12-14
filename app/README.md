# app — Vardım Mobil Öncelikli PWA

Vite + React + TypeScript + Tailwind CSS + Leaflet ile geliştirilmiş **Gizli Arayüz (Stealth UI)** ve güvenli rota istemcisi. Tüm API çağrıları [`docs/api-contract.md`](../docs/api-contract.md) (v0.1) sözleşmesine birebir uyumludur.

## Kurulum ve Çalıştırma

```bash
cd app
npm install
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini açın.

### Gerçek Backend'e Geçiş

Varsayılan olarak tarayıcı içi mock backend (`VITE_API_MODE=mock`) çalışır ve `quantum-routing` semt grafını birebir kullanır. Backend hazır olduğunda:

```bash
VITE_API_MODE=http VITE_API_BASE_URL=http://localhost:8000/api npm run dev
```

## Demo & Varsayılan PIN'ler

| İşlev | Varsayılan Değer | Açıklama |
|---|---|---|
| Kamuflaj Açılışı | `112=` (veya `=` tuşuna 3 sn basılı tutma) | Hesap Makinesinden Güvenlik Paneline geçiş |
| Tek Tıkla Gizleme | Üstteki **Gizle (123)** butonu | Anında Hesap Makinesine döner |
| Normal Varış PIN | `1234` | Alarmı `closed_safe` olarak kapatır |
| Duress (Baskı) PIN | `9999` | Ekranda aynı *"Güvendesiniz. Alarm kapatıldı."* mesajını gösterir; arka planda sunucu `escalated_duress` yükseltmesi yapar |

> **Jüri / Demo Sekmesi:** Güvenlik Panelindeki **Demo** sekmesinden arka plan sunucu olay durumlarını (`escalated_duress` dahil), güvenilir kişi bildirim günlüğünü, gece/gündüz saatini ve `503 SOLVER_UNAVAILABLE` offline önbellek yedeğini canlı gösterebilirsiniz.

## Test ve Derleme

```bash
npm test       # Mock rota motoru (benchmark.md doğrulaması) + API sözleşme testleri
npm run build  # TypeScript tip kontrolü + üretim derlemesi
```
