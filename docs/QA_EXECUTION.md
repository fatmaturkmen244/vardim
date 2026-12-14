# Vardım — gerçek cihaz QA uygulama defteri

Detaylı 10 senaryo: [QA_TEST_PLAN.md](QA_TEST_PLAN.md).

```bash
python scripts/qa_readiness.py --init --file /tmp/vardim-qa.json
python scripts/qa_readiness.py --check --file /tmp/vardim-qa.json
```

İlk `--check` **başarısız (exit 1)** olmalıdır: tüm senaryolar `NOT_RUN`, beş manuel koşul kapalıdır. İnsan testinden sonra her `PASS` sonucunda `build_id`, `tester`, `device_os`, `observed`, `evidence_reference` alanları dolu olmalıdır. Kritik QA-02, QA-03, QA-04, QA-06, QA-07, QA-09 ve QA-10 tamamlanmadan `ready` olamaz.

### Mevcut entegrasyon ve gerçek test ihtiyaçları

| Modül | Repodaki durum | Gerçek cihazda test |
|---|---|---|
| Gizli arayüz | `feat/stealth-ui` dalında React/Vite kodu var | Normal PIN, duress PIN, kamuflaj ekranı; build ID şart |
| Rota | `main/quantum-routing/qroute` kodu mevcut | QAOA/fallback, kara liste edge kesişimi, gerçek API cevabı |
| Sahte arama | MP3 HeyGen projesinde tutuluyor; **ses ekleme bu turun dışında** | Cihazda internet ve mikrofon izni olmadan oynatma |
| Backend | `backend/README.md` düzeyinde | Gerçek kişiye gitmeyen sandbox alarm ve idempotensi |
| Offline | `sensors-offline/README.md` düzeyinde | Uçak modu, son bilinen konum, bekleyen alarm |

`manual_gates` için insan gözlemi gerekir: yalnız sandbox bildirimi, sentetik veri etiketi, internetsiz ses oynatma testi, gerçek pilot verilerin doğrulanması, ölçülmüş 240 sn prova. **Mevcut koşullarda demo hazır değildir.**

Gerçek acil servis çağrısı/112, gerçek PIN ve üçüncü kişi konum verisiyle test yapmayın. Yerel kanıtları anonimize edin.
