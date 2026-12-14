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

## web/ (2. faz prototipi)

- `web/index.html`: tek ekran harita arayüzü. Anahtar varsa Google Maps + Places (çevrimiçi), yoksa Leaflet + yerel Overture/OSM altlığı (çevrimdışı). Backend'e (`/api/route/optimize`) bağlanır; backend yoksa `engine.js` ile tarayıcıda çözer. Ayrıntı: kök README, "Çevrimiçi ve çevrimdışı harita".
- `web/engine.js`: aynı rota modelinin tarayıcı sürümü (QUBO kesin çözüm / tavlama). Backend yoksa devreye girer.
- `web/standalone.html`: veri ve motor gömülü, tek dosya. `python quantum-routing/scripts/export_web_data.py` ile üretilir.

Başlatma: repo kökünde `python run_demo.py`.

## Mobil (iOS ve Android)

Capacitor ile yerel uygulama: [MOBILE.md](MOBILE.md). Uygulama rota haritası arayüzüyle açılır (`web/standalone.html`); bu React arayüzü tarayıcıda `npm run dev` ile açılır. Kısaca `npm run android` ya da (Mac) `npm run ios`.
