# Kadıköy pilot verilerinin doğrulama durumu

**10/10 kayıt UNVERIFIED.** `data/sample/safe_points.json` içindeki adlar, noktalar, saatler, ışık ve kalabalık skorları kurgusal demo girdileridir. Bu araç gerçek işletme araması yapmaz. **Canlı güvenlik yönlendirmesinde kullanılmamalıdır.**

`data/sample/pilot_verification.csv` her aday için ayrı kanıt kayıt dosyasıdır. Yerinde veya resmî kaynak incelemesinde gerçek ad, adres, hizmet türü, güncel çalışma saati/nöbet çizelgesi, HTTPS kaynak bağlantısı, kontrol zamanı ve incelemeyi yapan kişiyi ekleyin. Eczane nöbet bilgisi gün bazında değişir; `is_24_7` demo alanını gerçek çalışma saatine dönüştürmeyin. Erişilebilir yaya girişini ayrıca denetleyin.

```bash
python scripts/pilot_audit.py
python scripts/pilot_audit.py --init --ledger /tmp/yeni-pilot.csv
```

`VERIFIED` satırının kanıt alanları boşsa denetim hata verir. **Kanıtların dolması bile tek başına gerçek güvenlik garantisi değildir:** rapordaki `approved_for_real_safety_navigation` bilerek daima `false` kalır. Gerçek işletmelerle kurgusal kara liste işletmelerini ilişkilendirmeyin.

KADES'in güncel özelliklerini ve KVKK mevzuatı uygulamasını da jüri öncesi resmî kaynaktan doğrulayın; mevcut dokümanlar taslak değerlendirmedir.
