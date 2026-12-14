# Vardım mobil (iOS ve Android)

Uygulama, Fatma'nın rota haritası arayüzüyle (`web/standalone.html`) açılır ve [Capacitor 9](https://capacitorjs.com/docs/getting-started/environment-setup) ile yerel iOS ve Android uygulamasına sarılır. `npm run build:app` bu sayfayı gömülü Kadıköy/Moda verisi ve yerel Leaflet ile `dist-mobile/` klasörüne yazar, `npm run cap:sync` iki platforma da kopyalar. Ana ekranda görünen ad **Vardım**, paket kimliği `com.vardim.app`.

Zehra'nın React arayüzü (`src/`, hesap makinesi kamuflajı ve güvenlik paneli) repoda duruyor ve `npm run dev` ile tarayıcıda açılır, ama uygulamaya girmiyor.

## Gerekenler

| | Android | iOS |
|---|---|---|
| Bilgisayar | Windows, macOS ya da Linux | Yalnızca macOS |
| Araç | Android Studio 2026.1.4 veya üstü (JDK içinde gelir), SDK API 26+ | Xcode 27 veya üstü ve `xcode-select --install` |
| Ortak | Node.js 24 veya üstü | Node.js 24 veya üstü |
| Telefonda test | Geliştirici seçenekleri, USB hata ayıklama | Ücretsiz Apple ID yeterli (7 günde bir yeniden yükleme). TestFlight için ücretli Apple Developer hesabı gerekir. |

## İlk çalıştırma

```bash
cd app
npm install
npm run android   # derler, android/ projesine kopyalar, Android Studio'yu açar → Run ▶
npm run ios       # (Mac) derler, ios/ projesine kopyalar, Xcode'u açar → Signing'de takımını seç → Run ▶
```

Rota motoru (QUBO, `web/engine.js`) ve harita verisi uygulamanın içindedir; internet ya da sunucu gerekmez. İnternet yoksa uygulama kendiliğinden çevrimdışı haritaya geçer.

## Google Maps

Uygulama, anahtar varsa gerçek Google Maps ile açılır; internet ya da anahtar yoksa kendiliğinden çevrimdışı haritaya geçer. Anahtar repoya girmez, yalnızca derlenen sayfaya yazılır.

1. Google Cloud'da yeni bir API anahtarı oluştur. API kısıtı: **Maps JavaScript API** ve **Places API (New)**. Uygulama kısıtı: **Web siteleri**, `https://localhost/*` (Android) ve `capacitor://localhost/*` (iOS).
2. APK için: GitHub'da repo → Settings → Secrets and variables → Actions → New repository secret, ad `GOOGLE_MAPS_MOBILE_KEY`. Bir sonraki derleme anahtarlı olur.
3. Yerel derleme için: kök `.env` dosyasına `GOOGLE_MAPS_MOBILE_KEY=...` yaz, sonra `npm run android`.

Anahtar APK'nın içinden okunabilir, bu yüzden yukarıdaki iki kısıt şart. Test sırasında uygulamadaki **API Anahtarı** düğmesiyle de anahtar girilebilir; o zaman yalnızca o telefonda saklanır.

## Konum

Uygulama açılınca konum izni ister ve konumu sürekli izleyip telefona kaydeder. Pilot bölgedeysen başlangıç noktası konumun olur. GPS, izin ya da internet yoksa **son bilinen konumundan** (saatiyle birlikte) başlar. Başlangıcı elle taşırsan takip durur; **Konumum** düğmesi takibi yeniden açar.

## Güvenli hedefler

Hedef yalnızca karakol ya da hastane değil: o saatte açık olan, içinde insan bulunan ve yardım istenebilecek her yer hedef olabilir. Bunlar karakol, hastane, eczane, market, kafe, restoran ve 7/24 resepsiyonlu oteller (toplam 406 nokta). Rota motoru tür tercihi yapmaz; riskli alanlara girmeden en güvenli ve en yakın açık noktayı seçer. Açılış saati verisi yoksa varsayım: kafe 08-24, restoran 10-24, eczane/market 08-22, karakol/hastane/otel 7/24.

## Test listesi (her iki platformda)

1. Uygulama "Vardım" adıyla açılıyor, harita ve rota görünüyor.
2. Örnek senaryoda (Kadıköy rıhtım) kuantum (yeşil) ve klasik (kırmızı) rota görünüyor. Riskli alan ekleyince rota yeniden çiziliyor; başlangıcın üstüne alan eklenemiyor.
3. Açılışta konum izni isteniyor. Pilot bölgedeysen rota konumundan çiziliyor. Konumu kapatıp uygulamayı yeniden açınca son bilinen konum (saatiyle) kullanılıyor.
4. Pilot alanın dışındaysan en yakın açık güvenli noktalar mesafe ve yönle listeleniyor.
5. Uçak modunda harita ve rota çalışmaya devam ediyor.
6. Gece/Gündüz ve 50/100/150 m düğmeleri rotayı güncelliyor.

## Klasörler

- `capacitor.config.ts`: uygulama adı, kimliği, `dist-mobile` klasörü ve native HTTP ayarı.
- `scripts/build-route-ui.mjs`: rota arayüzünü `dist-mobile/` klasörüne hazırlar.
- `android/`: Android Studio projesi. `app/src/main/assets/public` her `cap sync` ile yeniden oluşur ve git'e girmez.
- `ios/`: Xcode projesi (Swift Package Manager). `App/App/public` her `cap sync` ile yeniden oluşur.
