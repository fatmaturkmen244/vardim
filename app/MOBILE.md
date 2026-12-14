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

## Google Maps anahtarları

Anahtar yoksa uygulama çevrimdışı haritayla açılır. Google katmanını denemek için uygulamadaki **API Anahtarı** düğmesine anahtar girilir; yalnızca o telefonda saklanır. Web anahtarı (`http://127.0.0.1:4173/*` kısıtlı) uygulamanın içinde çalışmaz. Mobil için ayrı anahtarlar:

- `GOOGLE_MAPS_ANDROID_API_KEY`: Google Cloud'da "Android uygulamaları" kısıtı ile paket adı `com.vardim.app` ve SHA-1 parmak izi. Debug parmak izi Android Studio'da `./gradlew signingReport` komutuyla alınır.
- `GOOGLE_MAPS_IOS_API_KEY`: "iOS uygulamaları" kısıtı ile bundle ID `com.vardim.app`.

## Test listesi (her iki platformda)

1. Uygulama "Vardım" adıyla açılıyor, harita ve rota görünüyor.
2. Haritada kuantum (yeşil) ve klasik (kırmızı) rota görünüyor. Riskli alan ekleyince rota yeniden çiziliyor; başlangıcın üstüne alan eklenemiyor.
3. **Konumum** düğmesi konum izni istiyor. Reddedilince uygulama çökmüyor, son bilinen konumu kullanıyor.
4. Pilot alanın dışındaysan en yakın açık güvenli noktalar mesafe ve yönle listeleniyor.
5. Uçak modunda harita ve rota çalışmaya devam ediyor.
6. Gece/Gündüz ve 50/100/150 m düğmeleri rotayı güncelliyor.

## Klasörler

- `capacitor.config.ts`: uygulama adı, kimliği, `dist-mobile` klasörü ve native HTTP ayarı.
- `scripts/build-route-ui.mjs`: rota arayüzünü `dist-mobile/` klasörüne hazırlar.
- `android/`: Android Studio projesi. `app/src/main/assets/public` her `cap sync` ile yeniden oluşur ve git'e girmez.
- `ios/`: Xcode projesi (Swift Package Manager). `App/App/public` her `cap sync` ile yeniden oluşur.
