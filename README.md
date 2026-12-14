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
| Gizli Arayüz | Hesap makinesi kamuflajı Ayarlar'dan açılıp kapanır; varsayılan olarak kapalıdır. Gizli giriş demo akışıdır. | `app/` |
| Tetikleyiciler | İsteğe bağlı sesli anahtar kelimeler, üç hızlı F9/Power tuş olayı ve 5 sn yanlış alarm iptali. Fiziksel güç tuşu tüm cihazlarda desteklenmez. | `sensors-offline/` |
| Sahte arama | Üç sahte arama senaryosu ve ses metadatası hazırlanmıştır; MP3'ler repoya yüklenmemiştir, cihaz oynatma doğrulaması bekler. | `app/` |
| Sessiz alarm | Mock ve bağlı backend üzerinden alarm akışı; mock/console sağlayıcı gerçek SMS göndermez. Gerçek bildirim için sunucu yapılandırması gerekir. | `backend/`, `app/` |
| Konum yedeği | Konum kapalıysa Ev Wi-Fi eşlemesi ya da son bilinen konum. | `sensors-offline/` |
| Offline önbellek | Yerel rota/harita önbelleği ve referans alarm kuyruğu; bağlantı yokken mesaj teslim edilmiş sayılmaz. | `sensors-offline/` |
| Varış onayı + duress PIN | Güvenli alana varış onayı. Baskı altındaki PIN normal görünür ama alarmı sessizce yükseltir. | `app/`, `backend/` |

| Çalışma anında backend seçimi | Ayarlar'dan Mock veya Canlı Backend, sunucu URL'si, sağlık kontrolü ve güvenilir kişi ekleme. | `app/src/components/SettingsPanel.tsx` |
| Android / iOS | React/Vite uygulamasının Capacitor 9 ile mobil kabuğu ve platform geliştirme projeleri. | `app/MOBILE.md` |

## Mimari

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│ app/ (React/Capacitor)   │  REST  │ backend/ (FastAPI)           │
│ İsteğe bağlı kamuflaj    │◄──────►│ /api/route/optimize          │
│ Harita, PIN, Ayarlar     │        │ /api/emergency/*             │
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
├── app/               # React/Vite + Capacitor Android/iOS
├── backend/           # REST API, bildirim, SQLite (entegrasyon durumu dala bağlı)
├── sensors-offline/   # Tetikleyiciler, konum yedeği, offline önbellek
├── data/              # Sentetik demo + açık pilot yol ve harita verisi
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

## Canlı rota prototipini başlat (http://127.0.0.1:4173)

1. Repoyu çek ve kök klasöre geç: `git pull && cd vardim`
2. Anahtar dosyasını hazırla: `cp .env.example .env` (Windows: `copy .env.example .env`). `.env` içine Web anahtarını yaz: `GOOGLE_MAPS_API_KEY=AIza...`. `PORT=4173` olarak kalsın. Android/iOS satırları şimdilik boş kalabilir.
3. Başlat: `python run_demo.py`. İlk seferde `.venv` kurulur. Sonra tarayıcı **http://127.0.0.1:4173** adresini açar. `localhost` yazma: Web anahtarı yalnızca `127.0.0.1:4173` için kısıtlı.
4. Sol üstteki etikete bak. Anahtar ve internet varsa **Çevrimiçi · Google Maps** yazar, yoksa **Çevrimdışı · Yerel Veri**.

Google Cloud'da Web anahtarı için **Maps JavaScript API** ve **Places API (New)** açık olmalı. Uygulama kısıtı "Web siteleri" türünde `http://127.0.0.1:4173/*` olmalı. Anahtar `.env` dosyasından okunur ve `/api/config` ile yalnızca sayfaya verilir; `.env` git'e girmez. Üstteki **API Anahtarı** düğmesiyle anahtarı yalnızca bu tarayıcıya (localStorage) da girebilirsin.

### Haritada

- **Riskli alan ekle:** haritaya, yerel bir mekana ya da Google Maps'teki bir işletme simgesine dokun. Mekana dokunursan adı çıkar ve tek tıkla **Riskli olarak işaretle** ("X Market · 100 m") seçilir. QUBO rotası hemen yeniden çizilir. Başlangıç noktasını kapsayacak bir alan eklenmez. Daireye dokununca alan silinir.
- **Konumu taşı:** dokunulan yer en yakın sokak kavşağına hizalanır. **Konumum** gerçek konumu kullanır, izin yoksa son bilinen konumu alır. Konum pilot bölgenin dışındaysa en yakın açık güvenli noktalar mesafe ve yönle listelenir (ör. "4,9 km · GD").
- **Renkler:** yeşil çizgi ve yeşil hedef QUBO güvenli rota; kırmızı kesikli çizgi ve kırmızı hedef klasik en kısa rota. Sol altta mini lejant, sağ altta yakınlaştırma düğmeleri ve metrik ölçek çubuğu var.
- **Çevrimiçi (Google Maps):** z14 ile z21 arası Google'ın kendi binaları, sokak adları, parkları ve işletmeleri görünür. Places API (New) yakındaki park, dükkân, ofis ve güvenli noktaları (karakol, hastane, eczane, akaryakıt, market; açık/kapalı bilgisiyle) çeker. New API çalışmazsa eski `PlacesService` devreye girer. Sonuçlar çevrimdışı kullanım için `localStorage` önbelleğine yazılır.
- **Çevrimdışı:** internet kesilince, anahtar yoksa ya da Google yüklenemezse kendiliğinden açılır. Demo için üstteki **Çevrimdışı Test** düğmesi de var. Yerel harita Google Maps'e benzer renklerle çizilir: gündüz açık, gece yumuşak koyu. Yakınlaştıkça katmanlar sırayla açılır:
  - z14: ana caddeler, park ve deniz
  - z15: ara sokaklar ve güvenli noktalar
  - z16: sokak adları ve 4.823 bina ayak izi
  - z17 ve üstü: dükkânlar, ofisler ve kafeler

  Rota, önbellekteki sokak ağıyla tarayıcıda hesaplanır.

Pilot veriyi OpenStreetMap'ten yenilemek için: `python run_demo.py --osm`. Çevrimdışı altlık için `python quantum-routing/scripts/fetch_overture_base.py`, binalar için `python quantum-routing/scripts/fetch_overture_buildings.py` çalıştır.

Backend olmadan çalışan sürüm: `app/web/standalone.html` dosyasını tarayıcıda aç. Rota motoru tarayıcıda çalışır, QAOA yoktur.

## Mobil istemci ve cihaz bağlantısı

`app/` React, TypeScript, Vite ve Capacitor ile geliştirilmiştir. Önce mock modunda çalıştırın:

```bash
cd app
npm install
npm run dev       # http://localhost:5173
npm test
npm run build
npm run android   # Android Studio / SDK gerekir
npm run ios       # macOS / Xcode gerekir
```

Gerçek telefon kurulumu ve API seçenekleri: [app/MOBILE.md](app/MOBILE.md) ve [app/README.md](app/README.md). **Mobil proje dosyalarının varlığı yayımlanmış veya test edilmiş APK anlamına gelmez.**

### Ayarlar ve tetikleyiciler

- **Kamuflaj:** `Ayarlar` içinden isteğe bağlı etkinleşir; **varsayılan kapalı**. Etkinken demo `112=` veya `=` uzun basma ile güvenlik paneline geçilebilir. Bu diziler **resmî 112 çağrısı değildir**.
- **Demo PIN'leri:** normal `1234`, zorlayıcı (duress) `9999`; bunlar yalnızca test içindir, gerçek kullanıcıya uygun varsayılanlar değildir.
- **Acil tetikleme:** Sesli anahtar kelime algılama kullanıcı tarafından açılıp kapatılır. Üç hızlı `F9` veya `Power` tuş olayı ile deneme ve **5 saniyelik yanlış alarm iptali** bulunur; gerçek donanım güç tuşuna erişim tüm cihazlarda garanti edilmez.
- **Sunucu bağlantısı:** `Ayarlar → Sunucu Bağlantısı` içinde `Mock` veya `Canlı Backend (HTTP)` seçilir; `http://192.168.x.x:8000/api` örneği yerel geliştirme içindir. `/api/health` ile bağlantı denenir ve E.164 biçiminde güvenilir SMS kişisi eklenebilir. **Üretimde HTTPS ve gerçek kimlik doğrulama gerekir.**
- **Bildirim sınırı:** Mock mod ve varsayılan `SMS_PROVIDER=console` gerçek kişiye SMS göndermez. Testlerde gerçek 112/KADES araması ya da üçüncü kişi bildirimi yapılmamalıdır.

`python run_demo.py` rota/harita demosudur; ayrıca geliştirilen backend servisinin kurulumu için [backend/README.md](backend/README.md) izlenir.

## Hızlı başlangıç (quantum-routing)

```bash
cd quantum-routing
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -q                 # kara liste ihlali = 0 testleri (QAOA testi dahil)
python benchmark.py       # results/benchmark.md üretir
```

## Geliştirme durumu (14 Aralık 2026)

- **Ana dal:** Harita ve Google Maps/Places entegrasyonu, yerel veri yedeği, React/Capacitor kabuğu, isteğe bağlı hesap makinesi, sesli/F9 tetikleme ve 5 sn iptal, çalışma anında backend URL ayarı ve güvenilir kişi ekleme ekranı.
- **Ayrı dal:** `feat/backend-offline` üzerinde SQLite/acil bildirim geliştirmeleri ve [PR #9](https://github.com/fatmaturkmen244/vardim/pull/9) güvenlik düzenlemeleri. PR #9 backend geliştirme dalına birleştirilmiş olsa da bunun `main` ile aynı şey olmadığı unutulmamalıdır.
- **Açık PR'lar:** Android APK işi [#14](https://github.com/fatmaturkmen244/vardim/pull/14), README/KVKK belgelemesi [#15](https://github.com/fatmaturkmen244/vardim/pull/15). Açık PR tamamlanmış entegrasyon sayılmaz.
- **Pilot:** Kadıköy/Moda sokak/veri örnekleri, aydınlatma ve kalabalık vekil skorları kullanılır. Gerçek çalışma saati ve güvenlik garantisi verilmez.

## Git akışı

- `main` her zaman çalışır durumda; doğrudan push yerine PR.
- Dal adları: `feat/<alan>-<konu>`, `fix/<alan>-<konu>` (ör. `feat/quantum-routing`, `feat/app-calculator-ui`).
- API sözleşmesindeki her değişiklik `docs/api-contract.md` sürüm tablosuna yazılır.

## Gizlilik ve güvenlik ilkeleri

Bu maddeler Vardım'ın **tasarım ve güvenlik hedefleridir**; tüm modüllerde üretim ortamında doğrulanmış uygulama iddiası değildir. [KVKK ve veri gizliliği durum tablosu](docs/KVKK.md) hangi kontrollerin kodda mevcut olduğunu, hangilerinin geliştirme dalında kaldığını ve açık riskleri açıklar.

- **Veri minimizasyonu ve loglar:** Kara liste, açık PIN ve hassas konum geçmişi sunucu loglarına yazılmamalıdır. Erişim/hata logları ile dış sağlayıcı kayıtları için denetim gereklidir.
- **Şifreli kara liste:** Kullanıcıya özgü anahtarla şifreli saklama hedeflenir. `main` rota demosundaki geçici bellek kaydı, şifreli kalıcı saklama değildir; backend geliştirme dalına birleştirilen [PR #9](https://github.com/fatmaturkmen244/vardim/pull/9) teknik düzeltmeleri `main` entegrasyonundan ayrı değerlendirilmelidir.
- **Normal ve duress PIN:** Ekran/yanıt davranışı ayrıştırılmamalıdır. Zamanlama, ağ, bildirim ve gerçek cihaz davranışı ayrıca doğrulanmalıdır.
- **Gerçek kişi verisi yok:** `data/sample/` sentetiktir; gerçek PIN, kişi, konum veya kara liste iddiaları GitHub'a eklenmemelidir.
- **Acil yardım sınırı:** Bu bir hackathon prototipidir; KADES ve 112 ile doğrudan entegrasyon bulunduğu iddia edilmez. Gerçek tehlikede **112**'yi arayın.
