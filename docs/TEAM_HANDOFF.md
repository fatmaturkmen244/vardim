# Ekip entegrasyon ihtiyaçları

Repo incelemesinde `main` üzerinde kuantum rota kodu, `feat/stealth-ui` dalında mobil arayüz bulundu. `backend/` ve `sensors-offline/` README düzeyinde. Bu PR ekip branch'lerini değiştirmez.

- **Mobil:** QA-01/02/03/08 gerçek cihaz testleri ve yerel ses oynatımı. MP3'lerin GitHub'a eklenmesi istenmedi ve bu çalışmada yapılmadı.
- **Kuantum:** `data/sample/adapter.py` çıktısındaki `blacklist.extra_points` koordinatları `qroute.city_graph.from_latlon()` ile metreye çevrilmeli; gerçek rota kenarları kaçınma yarıçapıyla sınanmalı. Prototip geometri fonksiyonları gerçek GIS yerine geçmez.
- **Backend:** Açık-şimdi bilgisini ayrı gerçek kaynaktan doğrulamalı; `is_24_7` alanını `open_now` olarak varsaymamalı. `hospital` API v0.1 tür listesinde yok.
- **Offline:** QA-06/07/09 için bekleyen alarm, konum yedeği ve tekrar gönderim testleri.
- **QA / jüri:** `scripts/pilot_audit.py`, `scripts/qa_readiness.py`, `docs/JURY_REHEARSAL.md` ile kanıt toplama ve sunum.
