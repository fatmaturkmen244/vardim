# Sahte arama ses varlıkları

`fake_call_scenarios.json` üç Türkçe konuşmanın kesin zaman çizelgesidir. Her `speech` segmentinde yalnız **karşı tarafın** sesi kaydedilir; `silence` segmentleri gerçek 3–4 saniyelik sessiz audio olarak bırakılır. `user_cue` kayıt dosyasına girmez; sunumda oyuncunun yanıtıdır.

| ID | İstenen dosya | Süre |
|---|---|---|
| fake_call_01 | fake_call_01.mp3 | 40 saniye |
| fake_call_02 | fake_call_02.mp3 | 42 saniye |
| fake_call_03 | fake_call_03.mp3 | 38 saniye |

Önerilen kayıt ayarı: mono, 44.1 kHz, MP3 128 kbps; temiz seviye, hafif telefon bant sınırlaması; gerçek kişilerin rızasıyla kayıt alın. Zaman çizelgelerindeki konuşmaları sığdırmak için prova yapın; sessizlikler kısaltılmamalı. **Bu PR ses kayıtlarını değil kayıt metinlerini içeriyor.** Kullanıcı kendi ses dosyalarını bu dizine sonra ekleyebilir.

Sahte arama yalnızca yerel ses oynatımıysa mikrofon izni gerekmez; cihaz üzerinde sürekli anahtar kelime algılama gibi **ayrı** sensör özellikleri ayrıca gizlilik değerlendirmesine tabidir. Sahte görüşme gerçek bir kişinin geldiğini garanti etmez.
