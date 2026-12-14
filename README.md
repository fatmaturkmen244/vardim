# Vardım

> Sokakta ya da ev içinde tehlike anında kadınlara **en yakın açık güvenli noktayı** (7/24 petrol, market, nöbetçi eczane, karakol) ve oraya giden **en güvenli rotayı** sunan, hibrit kuantum-klasik bir akıllı şehir uygulaması.

Akıllı Şehirler Hackathonu projesi. 4 kişilik ekip.

## Neden?

Klasik navigasyon en kısa yolu önerir. Tehlike anında ise en kısa yol çoğu zaman karanlık bir sokaktan, boş bir parktan ya da daha kötüsü, failin çalıştığı işletmenin önünden geçer. Vardım rotayı **mesafe + aydınlatma + kalabalık** üzerinden optimize eder ve kullanıcının **Kişisel Kara Listesini** (faille ya da tanıdıkla bağlantılı işletme ve bölgeler) asla ihlal edilmeyen bir sert kısıt olarak uygular.

## Özellikler

| Özellik | Açıklama | Klasör |
|---|---|---|
| Kuantum güvenli rota | Qiskit ile QUBO modeli + QAOA (Aer simülatörü). Klasik Dijkstra en kısa yolla karşılaştırmalı çıktı. | `quantum-routing/` |
| Kişisel Kara Liste | İşletme ya da bölge + yarıçap. İçinden geçen tüm sokaklar QUBO'da yüksek cezayla yasaklanır, ihlal = 0. | `quantum-routing/`, `backend/` |
| Gizli Arayüz | Uygulama Hesap Makinesi olarak görünür; gizli bir dizi gerçek arayüzü açar. | `app/` |
| Tetikleyiciler | Sesli komut ve güç tuşu (ör. 3 kez hızlı basma). | `sensors-offline/` |
| Sahte arama | Tehlikeli bir anda gerçekçi gelen arama ekranı. | `app/` |
| Sessiz alarm | Canlı konum + pil seviyesi + hedef güvenli nokta güvenilir kişilere gider. | `backend/`, `app/` |
| Konum yedeği | Konum kapalıysa Ev Wi-Fi eşlemesi ya da son bilinen konum. | `sensors-offline/` |
| Offline önbellek | Semt grafı, açık noktalar ve son güvenli rotalar cihazda. Bağlantı gelince bekleyen alarmlar gönderilir. | `sensors-offline/` |
| Varış onayı + duress PIN | Güvenli alana varış onayı. Baskı altındaki PIN normal görünür ama alarmı sessizce yükseltir. | `app/`, `backend/` |

## Mimari

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│ app/ (mobil istemci)     │  REST  │ backend/ (FastAPI)           │
│ Hesap Makinesi kamuflajı │◄──────►│ /api/route/optimize          │
│ Harita, kara liste, PIN  │        │ /api/emergency/*             │
└──────────┬───────────────┘        │ /api/blacklist               │
           │                        └──────────────┬───────────────┘
┌──────────▼───────────────┐                       │ import
│ sensors-offline/         │        ┌──────────────▼───────────────┐
│ ses, güç tuşu, Wi-Fi     │        │ quantum-routing/ (qroute)    │
│ yedeği, offline kuyruk   │        │ koridor → QUBO → QAOA/SA     │
└──────────────────────────┘        │ + güvenlik kilidi (Dijkstra) │
                                    └──────────────────────────────┘
```

Tüm ekipler arasındaki tek sözleşme: **[`docs/api-contract.md`](docs/api-contract.md)**. Herkes oradaki örnek JSON'larla mock üzerinden paralel çalışabilir.

## Repo yapısı

```
.
├── quantum-routing/   # Qiskit QUBO/QAOA rota motoru, testler, benchmark
├── app/               # Mobil istemci
├── backend/           # REST API, bildirimler, şifreli kara liste
├── sensors-offline/   # Tetikleyiciler, konum yedeği, offline önbellek
├── data/              # Sentetik örnek veri (ham/kişisel veri .gitignore'da)
├── assets/            # Logo, ikonlar, sunum görselleri
└── docs/              # API sözleşmesi ve tasarım notları
```

## Ekip ve sahiplik

| Üye | Rol | Klasör |
|---|---|---|
| Fatma | Teknik lider, Kuantum Yol Optimizasyonu | `quantum-routing/` |
| Üye 2 | Mobil uygulama ve Gizli Arayüz | `app/` |
| Üye 3 | Backend ve acil durum akışı | `backend/` |
| Üye 4 | Sensörler, tetikleyiciler, offline | `sensors-offline/` |

## Canlı rota prototipini başlat (tek komut)

```bash
python run_demo.py
```

İlk çalıştırmada `.venv` oluşturur, bağımlılıkları kurar ve tarayıcıda `http://localhost:8000` adresini açar. Haritada:

- **Riskli alan ekle** modunda haritaya ya da bir mekana dokun: 50 / 100 / 150 m yarıçaplı kırmızı daire eklenir (mekana dokunduysan adıyla, ör. "X Market · 100 m") ve rota anında yeniden hesaplanır. Daireye dokununca silinir.
- **Konumu taşı** modunda dokunduğun yer (ya da sürüklediğin siyah işaret) en yakın sokak kavşağına oturtulur ve başlangıç olur.
- Yeşil çizgi ve yeşil hedef QUBO/QAOA güvenli rota; kırmızı kesikli çizgi ve kırmızı hedef klasik en kısa rota. Önce hızlı QUBO çözümü çizilir, ardından QAOA (Qiskit Aer) doğrular.
- Yakınlaştırdıkça ayrıntı açılır: 14 ve altında yalnızca ana yollar, park/deniz, başlangıç, hedef ve riskli alanlar; 15'te güvenli noktalar (karakol, hastane, eczane, akaryakıt, açık market) ve parklar; 16 ve üstünde sokak adları ve tüm dükkân, ofis, kafe gibi mekanlar, çakışmayan etiketlerle.

### Çevrimiçi (Google Maps) ve çevrimdışı (yerel veri) harita

Sol üstteki etiket hangi katmanın açık olduğunu gösterir. Üst şeritteki **Uydu / Harita** düğmesi gerçek uydu fotoğrafı ile çizim haritası arasında geçiş yapar; varsayılan uydu.

- **Uydu, anahtarsız:** internet varsa Esri World Imagery uydu fotoğrafları (kaynakları arasında Maxar var) açılır. Anahtar gerekmez; demo ve eğitim kullanımı içindir, ticari kullanımda ArcGIS hesabı gerekir. Fotoğraflar yüklenemezse harita sessizce yerel veriye döner.

- **Çevrimiçi · Google Maps:** repo kökünde `.env.example` dosyasını `.env` olarak kopyala ve `GOOGLE_MAPS_API_KEY=` satırına anahtarını yaz (`VITE_GOOGLE_MAPS_API_KEY` adı da okunur). Google Cloud'da **Maps JavaScript API** ve **Places API (New)** açık olmalı; anahtarı HTTP referrer ile `http://localhost:8000/*` adresine kısıtla. Backend anahtarı `/api/config` ile sayfaya verir; altlık gece/gündüz saatine göre koyu/açık stile geçer, mekanlar Google Places'ten harita kaydırıldıkça yenilenir. QUBO rotası, klasik rota ve riskli alanlar aynı kalır.
- **Çevrimdışı · Yerel Veri:** anahtar yoksa, ağ yoksa, anahtar reddedilirse ya da sayfa Google'ı yükleyemezse (ör. Claude Artifact önizlemesi) harita kendiliğinden yerel veriye geçer. Bu modda Overture/OSM'den gelen deniz, park/yeşil alan, ana-ara sokak kalınlıkları, sokak adları ve 4.895 kategorili mekan (ad, kategori, konum, gece açık mı) kullanılır; internet gerekmez.

`.env` git'e girmez. Anahtarı repoya ya da `standalone.html` dosyasına koyma.

Pilot veriyi OpenStreetMap'ten (`lit`, `highway` etiketleriyle) yenilemek için: `python run_demo.py --osm`. Veri `data/pilot-kadikoy-moda/` altında önbellekte durur. Çevrimdışı altlık katmanları `python quantum-routing/scripts/fetch_overture_base.py` ile yenilenir.

Backend olmadan çalışan sürüm: `app/web/standalone.html` dosyasını tarayıcıda aç (rota motoru tarayıcıda çalışır, QAOA yok).

## Hızlı başlangıç (quantum-routing)

```bash
cd quantum-routing
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -q                 # kara liste ihlali = 0 testleri (QAOA testi dahil)
python benchmark.py       # results/benchmark.md üretir
```

## Git akışı

- `main` her zaman çalışır durumda; doğrudan push yerine PR.
- Dal adları: `feat/<alan>-<konu>`, `fix/<alan>-<konu>` (ör. `feat/quantum-routing`, `feat/app-calculator-ui`).
- API sözleşmesindeki her değişiklik `docs/api-contract.md` sürüm tablosuna yazılır.

## Gizlilik ve güvenlik ilkeleri

- Kara liste, PIN ve konum geçmişi sunucu loglarına yazılmaz; kara liste kullanıcı anahtarıyla şifreli saklanır.
- Normal PIN ile duress PIN yanıtları istemciden ayırt edilemez.
- Repoda gerçek kişi verisi yoktur; `data/sample/` sentetiktir.
- Bu bir hackathon prototipidir; acil durumda her zaman **112**'yi arayın.
