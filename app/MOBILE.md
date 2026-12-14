# Vardım mobil (iOS ve Android)

Mevcut React + Vite uygulaması [Capacitor 9](https://capacitorjs.com/docs/getting-started/environment-setup) ile yerel iOS ve Android uygulamasına sarılır. Kod ortak: `src/` değişir, `npm run cap:sync` iki platforma da kopyalar. Ana ekranda görünen ad **Hesap Makinesi**, paket kimliği `com.vardim.app`.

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

Bu komutlarla uygulama **mock backend** ile açılır. Rota motoru telefonun içinde çalışır, internet ya da sunucu gerekmez. Önce bu modla test edin.

## Gerçek backend ile test

1. Bilgisayarda backend'i yerel ağa aç: repo kökünde `python run_demo.py --lan`. Bu komut 4173 portunda dinler.
2. `app/.env.mobile.example` dosyasını `app/.env.mobile` olarak kopyala ve IP'yi bilgisayarının adresiyle değiştir. Adresi bulmak için Windows'ta `ipconfig`, Mac'te `ipconfig getifaddr en0` kullan. Android emülatöründen bilgisayara erişim adresi `http://10.0.2.2:4173/api`.
3. Uygulamayı `npm run android:api` ya da `npm run ios:api` ile başlat.

Telefon ve bilgisayar aynı Wi-Fi'de olmalı. Telefonda `127.0.0.1` telefonun kendisidir. Düz HTTP'ye yalnızca geliştirme ayarlarında izin var: Android'de debug derlemesi, iOS'ta yerel ağ. Yayın sürümünde backend HTTPS olmalı.

## Google Maps anahtarları

Web anahtarı (`http://127.0.0.1:4173/*` kısıtlı) uygulamanın içinde çalışmaz. Mobilde kök `.env` dosyasındaki anahtarlar kullanılır:

- `GOOGLE_MAPS_ANDROID_API_KEY`: Google Cloud'da "Android uygulamaları" kısıtı ile paket adı `com.vardim.app` ve SHA-1 parmak izi. Debug parmak izi Android Studio'da `./gradlew signingReport` komutuyla alınır.
- `GOOGLE_MAPS_IOS_API_KEY`: "iOS uygulamaları" kısıtı ile bundle ID `com.vardim.app`.

## Test listesi (her iki platformda)

1. Uygulama "Hesap Makinesi" adıyla açılıyor, normal hesap yapıyor.
2. `112=` ya da `=` tuşuna 3 saniye basılı tutmak güvenlik panelini açıyor. **Gizle (123)** hemen hesap makinesine döndürüyor.
3. Haritada kuantum (yeşil) ve klasik (kırmızı) rota görünüyor. Yasak bölge ekleyince rota yeniden çiziliyor.
4. Konum izni soruluyor. Reddedilince uygulama çökmüyor.
5. Uçak modunda mock modu çalışmaya devam ediyor.
6. Sessiz alarm, varış PIN'i `1234` ve baskı PIN'i `9999` beklenen mesajı gösteriyor.
7. Arka plana alıp geri gelince hesap makinesi görünümü korunuyor.

## Klasörler

- `capacitor.config.ts`: uygulama adı, kimliği ve native HTTP ayarı.
- `android/`: Android Studio projesi. `app/src/main/assets/public` her `cap sync` ile yeniden oluşur ve git'e girmez.
- `ios/`: Xcode projesi (Swift Package Manager). `App/App/public` her `cap sync` ile yeniden oluşur.
