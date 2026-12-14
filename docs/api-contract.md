# Vardım API Sözleşmesi (v0.1)

Bu belge `app/`, `backend/`, `sensors-offline/` ve `quantum-routing/` ekiplerinin birbirini beklemeden paralel çalışabilmesi için tek doğruluk kaynağıdır. Değişiklikler PR ile yapılır ve dört üyeden en az biri onaylar.

## Genel kurallar

| Konu | Kural |
|---|---|
| Taban URL | `https://<host>/api` (yerelde `http://127.0.0.1:4173/api`) |
| Biçim | `Content-Type: application/json; charset=utf-8` |
| Kimlik doğrulama | `Authorization: Bearer <jwt>`. Token cihazda güvenli depoda (Keychain / Keystore) tutulur. |
| Koordinatlar | WGS84, `{"lat": 40.9936, "lon": 29.0298}` (ondalık derece) |
| Zaman | ISO 8601, saat dilimi ile: `2026-12-14T23:10:00+03:00` |
| Mesafe / süre | metre (`_m`), saniye (`_s`) ya da dakika (`_min`) son ekleri |
| Skorlar | `safety_score` 0-100 (100 = en güvenli) |
| Kimlikler | `usr_`, `bl_`, `poi_`, `evt_` önekli string |
| İdempotensi | Acil durum uç noktaları `Idempotency-Key` başlığı kabul eder; offline kuyruktan yeniden gönderimde aynı anahtar kullanılır. |
| Gizlilik | Sunucu logları koordinat, kara liste ve PIN içermez. Kara liste kullanıcı anahtarıyla şifreli saklanır. |

### Hata gövdesi (tüm uç noktalar)

```json
{
  "error": {
    "code": "NO_REACHABLE_SAFE_POINT",
    "message": "Ulaşılabilir açık güvenli nokta bulunamadı",
    "details": {}
  }
}
```

| HTTP | `code` örnekleri |
|---|---|
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |
| 404 | `NOT_FOUND` |
| 409 | `EVENT_ALREADY_CLOSED` |
| 422 | `NO_REACHABLE_SAFE_POINT`, `LOCATION_UNRESOLVED` |
| 503 | `SOLVER_UNAVAILABLE` (istemci offline önbellekteki rotaya düşer) |

### Ortak nesneler

```jsonc
// Location
{
  "lat": 40.9900,
  "lon": 29.0250,
  "accuracy_m": 15,
  "source": "gps",                // gps | network | home_wifi | last_known | manual
  "captured_at": "2026-12-14T23:09:55+03:00"
}

// SafePoint
{
  "id": "poi_8",
  "name": "7/24 Petrol",
  "type": "petrol",               // petrol | market | eczane | karakol
  "open_now": true,
  "open_24_7": true,
  "lat": 40.993593,
  "lon": 29.02976
}

// Route
{
  "polyline": [{"lat": 40.99, "lon": 29.025}, {"lat": 40.99, "lon": 29.02737}],
  "names": ["Ev", "Kavşak A", "Kavşak C", "Kavşak E", "7/24 Petrol"],
  "distance_m": 821.0,
  "eta_min": 10.1,
  "safety_score": 68.8,           // mesafe ağırlıklı ortalama sokak güvenliği
  "min_edge_safety": 61.5,        // rotadaki en riskli sokağın skoru
  "blacklist_violations": 0
}
```

---

## 1. `POST /api/route/optimize`

Kullanıcının konumundan en uygun açık güvenli noktayı seçer ve hibrit kuantum (QUBO/QAOA) güvenli rotayı, klasik en kısa rotayla birlikte döndürür.

**Sahibi:** quantum-routing (algoritma) + backend (servis).
**Tüketen:** app, sensors-offline (offline önbelleği doldurmak için).

### İstek

```json
{
  "location": {
    "lat": 40.9900, "lon": 29.0250, "accuracy_m": 15,
    "source": "gps", "captured_at": "2026-12-14T23:09:55+03:00"
  },
  "blacklist": {
    "use_saved": true,
    "extra_points": [
      {"lat": 40.99288, "lon": 29.02737, "radius_m": 60, "label": "Failin evinin sokağı"}
    ],
    "extra_business_ids": ["poi_10"]
  },
  "time": "2026-12-14T23:10:00+03:00",
  "preferences": {
    "mode": "walk",
    "safety_weight": 3.0,
    "preferred_types": ["karakol", "petrol"],
    "target_poi_id": null,
    "max_detour_ratio": 1.5,
    "solver": "auto"
  }
}
```

| Alan | Zorunlu | Açıklama |
|---|---|---|
| `location` | evet | `Location`. Konum kapalıysa `source: home_wifi` veya `last_known` ile gönderilir. |
| `blacklist.use_saved` | hayır (vars. `true`) | Kayıtlı kişisel kara listeyi dahil et. |
| `blacklist.extra_points` | hayır | Bu istek için geçici kaçınma noktaları (`radius_m` vars. 120). |
| `blacklist.extra_business_ids` | hayır | Geçici olarak dışlanacak işletme `poi_` kimlikleri. |
| `time` | hayır (vars. sunucu saati) | Aydınlatma/kalabalık ağırlıkları ve açık noktalar buna göre hesaplanır. |
| `preferences.mode` | hayır | `walk` (v0.1'de tek mod). |
| `preferences.safety_weight` | hayır (vars. 3.0) | λ. 0 = yalnız mesafe; yükseldikçe güvenlik ağırlığı artar. Kara liste λ'dan bağımsız olarak **her zaman** sert kısıttır. |
| `preferences.preferred_types` | hayır | Hedef seçiminde öncelikli güvenli nokta türleri. |
| `preferences.target_poi_id` | hayır | Hedef sabitse otomatik seçimi atlar. |
| `preferences.solver` | hayır (vars. `auto`) | `auto` \| `qaoa` \| `simulated_annealing` \| `exact`. `auto`: kübit sayısı ≤ 20 ise QAOA, değilse simüle tavlama. |

### Yanıt `200 OK`

```json
{
  "request_id": "req_01J...",
  "target_safe_point": {
    "id": "poi_8", "name": "7/24 Petrol", "type": "petrol",
    "open_now": true, "open_24_7": true, "lat": 40.993593, "lon": 29.02976
  },
  "quantum_route": {
    "polyline": [{"lat": 40.99, "lon": 29.025}, "..."],
    "names": ["Ev", "Kavşak A", "Kavşak C", "Kavşak E", "7/24 Petrol"],
    "distance_m": 821.0, "eta_min": 10.1,
    "safety_score": 68.8, "min_edge_safety": 61.5,
    "blacklist_violations": 0
  },
  "classical_shortest_route": {
    "polyline": ["..."],
    "names": ["Ev", "Kavşak A", "Kavşak B", "Kavşak D", "7/24 Petrol"],
    "distance_m": 800.0, "eta_min": 9.9,
    "safety_score": 56.5, "min_edge_safety": 45.0,
    "blacklist_violations": 3
  },
  "comparison": {
    "extra_distance_m": 21.0,
    "extra_distance_pct": 2.6,
    "safety_gain": 12.3
  },
  "solver": {
    "name": "qaoa",
    "backend": "aer_simulator",
    "num_qubits": 16,
    "qubo_energy": 15.897,
    "seconds": 5.1,
    "fallback_used": null
  },
  "cache": {
    "valid_until": "2026-12-14T23:40:00+03:00"
  }
}
```

| Alan | Açıklama |
|---|---|
| `quantum_route` | Gösterilecek rota. `blacklist_violations` **daima 0**'dır: çözücü ihlalli ya da geçersiz sonuç verirse sunucu kara listeden arındırılmış klasik güvenli Dijkstra'ya düşer ve `solver.fallback_used = "classical_safe_dijkstra"` döner. |
| `classical_shortest_route` | Yalnızca karşılaştırma içindir, kullanıcıya rota olarak **önerilmez**. Kara listeden habersizdir. |
| `solver.fallback_used` | `null` \| `classical_safe_dijkstra` \| `offline_cache` |
| `cache.valid_until` | sensors-offline bu süreye kadar rotayı önbellekte geçerli sayar. |

---

### v0.2 eklemeleri (canlı risk işaretleme)

İstek gövdesine `risk_zones` eklendi: olay anında haritada işaretlenen ve **yalnızca bu istek için** geçerli kaçınma alanları (`[{lat, lng, radius_m, label}]`, `lon` da kabul edilir). `preferences.n_targets` (1-5, vars. 3) aday güvenli nokta sayısıdır; hedefi QUBO seçer.

Yanıttaki her rota artık GeoJSON taşır ve riskli alan alanları şöyledir:

```json
"quantum_route": {
  "geometry": {"type": "LineString", "coordinates": [[29.0262, 40.9842], "..."]},
  "distance_m": 1096.0, "eta_min": 13.5, "safety_score": 63.2, "min_edge_safety": 40.1,
  "risk_violations": 0, "risk_distance_m": 0.0,
  "target": {"name": "Avrasya Hastanesi", "type": "hastane", "lat": 40.99105, "lon": 29.03214}
},
"candidate_targets": ["..."],
"excluded_safe_points": ["riskli alan içinde kaldığı için hedef olamayan noktalar"]
```

`GET /api/pilot?hour=23`: pilot bölge, veri kaynağı ve güvenli noktalar (açık/kapalı) döner. Uygulama: `backend/app/main.py`.

---

## 2. `POST /api/emergency/trigger`

Sessiz alarm. Gizli arayüz, sesli komut, güç tuşu veya sahte arama ekranından tetiklenir. İstek yanıt beklemeden offline kuyruğa da yazılır.

**Sahibi:** backend. **Tüketen:** app, sensors-offline.

### İstek

```http
POST /api/emergency/trigger
Idempotency-Key: 7f6c1d2e-...
```

```json
{
  "trigger_source": "power_button",
  "location": {
    "lat": 40.9900, "lon": 29.0250, "accuracy_m": 25,
    "source": "gps", "captured_at": "2026-12-14T23:10:02+03:00"
  },
  "fallback_address": {
    "type": "home_wifi",
    "wifi_bssid_hash": "sha256:9b1c...",
    "address_text": "Örnek Mah. 12. Sok. No:5 D:3",
    "last_known_location": {"lat": 40.9899, "lon": 29.0249, "captured_at": "2026-12-14T22:51:00+03:00"}
  },
  "battery": {"level_pct": 23, "charging": false},
  "target_safe_point_id": "poi_8",
  "route_request_id": "req_01J...",
  "silent": true,
  "client_time": "2026-12-14T23:10:02+03:00"
}
```

| Alan | Zorunlu | Açıklama |
|---|---|---|
| `trigger_source` | evet | `voice` \| `power_button` \| `hidden_ui` \| `fake_call` \| `manual` |
| `location` | `location` veya `fallback_address` | Konum kapalıysa `null` gönderilir. |
| `fallback_address.type` | koşullu | `home_wifi` \| `last_known` \| `manual`. Wi-Fi BSSID asla açık metin gönderilmez, tuzlu hash kullanılır. |
| `battery.level_pct` | evet | 0-100. %15 altı ise backend güvenilir kişilere "pil kritik" notu ekler. |
| `target_safe_point_id` | hayır | Kullanıcının yöneldiği güvenli nokta (route yanıtından). |
| `silent` | hayır (vars. `true`) | `true`: cihazda ses/titreşim/bildirim yok. |

### Yanıt `202 Accepted`

```json
{
  "event_id": "evt_01J...",
  "status": "active",
  "live_location_url": "https://<host>/l/evt_01J...?t=<kısa_ömürlü_token>",
  "notified_contacts": 3,
  "location_update_interval_s": 15,
  "arrival_check": {
    "expected_by": "2026-12-14T23:22:00+03:00",
    "escalate_after_s": 300
  }
}
```

- İstemci bundan sonra her `location_update_interval_s` saniyede bir `POST /api/emergency/{event_id}/location` gönderir (v0.1'de opsiyonel; gövde: `Location` + `battery`).
- `expected_by` + `escalate_after_s` içinde varış onayı gelmezse backend güvenilir kişilere ikinci uyarıyı ve son konumu gönderir.

---

## 3. `POST /api/emergency/arrived`

Güvenli alana varış onayı. Kullanıcı tehdit altında onay vermeye zorlanırsa **duress PIN** girer: istemci normal "Güvendesiniz" ekranını gösterir, ama alarm sessizce yükseltilir.

### İstek

```json
{
  "event_id": "evt_01J...",
  "status": "arrived",
  "pin_hash": "argon2id$...",
  "location": {"lat": 40.993593, "lon": 29.02976, "accuracy_m": 10, "source": "gps", "captured_at": "2026-12-14T23:20:40+03:00"},
  "arrived_poi_id": "poi_8",
  "client_time": "2026-12-14T23:20:41+03:00"
}
```

| Alan | Açıklama |
|---|---|
| `status` | `arrived` \| `cancelled` (yanlış alarm). |
| `pin_hash` | Normal PIN ya da duress PIN; hangisi olduğuna **yalnızca sunucu** karar verir. İstemci ikisini ayırt etmez, böylece cihaz incelense bile iz kalmaz. |

### Yanıt `200 OK`

Yanıt gövdesi normal PIN ile duress PIN için **birebir aynıdır** (zamanlama dahil), böylece saldırgan ekrandan ya da ağ trafiğinden farkı anlayamaz.

```json
{
  "event_id": "evt_01J...",
  "ui_message": "Güvendesiniz. Alarm kapatıldı.",
  "closed_at": "2026-12-14T23:20:41+03:00"
}
```

Sunucu tarafı davranış:

| PIN | Sunucu durumu | Güvenilir kişiler |
|---|---|---|
| Normal | `closed_safe` | "Güvende" bildirimi |
| Duress | `escalated_duress` (canlı konum devam eder) | "ACİL: baskı altında onay" bildirimi |
| Hatalı (3 kez) | `escalated_bad_pin` | Acil bildirim |

---

## 4. Kişisel Kara Liste

### `GET /api/blacklist`

```json
{
  "items": [
    {
      "id": "bl_01J...",
      "kind": "business",
      "poi_id": "poi_10",
      "label": "Kafe X",
      "radius_m": 120,
      "active_hours": null,
      "created_at": "2026-12-10T19:00:00+03:00"
    },
    {
      "id": "bl_01K...",
      "kind": "area",
      "lat": 40.99288, "lon": 29.02737,
      "radius_m": 60,
      "label": "Failin evinin sokağı",
      "active_hours": {"from": "18:00", "to": "08:00"},
      "created_at": "2026-12-10T19:02:00+03:00"
    }
  ]
}
```

### `POST /api/blacklist`

```json
{
  "kind": "area",
  "lat": 40.99288,
  "lon": 29.02737,
  "radius_m": 60,
  "label": "Failin evinin sokağı",
  "active_hours": {"from": "18:00", "to": "08:00"}
}
```

| Alan | Zorunlu | Açıklama |
|---|---|---|
| `kind` | evet | `business` (bir `poi_id` ile) \| `area` (`lat`/`lon` ile) |
| `radius_m` | hayır (vars. 120, min 30, max 1000) | Bu yarıçaptan geçen **tüm sokaklar** ve içindeki düğümler rotada yasaklanır. |
| `label` | hayır | Yalnızca kullanıcıya gösterilir; şifreli saklanır. |
| `active_hours` | hayır | `null` = her zaman. |

Yanıt `201 Created`: oluşturulan öğe (`GET` öğe biçiminde).

`DELETE /api/blacklist/{id}` → `204 No Content` (v0.1'de opsiyonel).

---

## Ekip bazında bağımlılık özeti

| Ekip | Üretir | Tüketir | Mock ile başlama |
|---|---|---|---|
| quantum-routing | `optimize_route()` → Route yanıtının çekirdeği | Kara liste öğeleri, semt grafı | `quantum-routing/benchmark.py` örnek senaryoları |
| backend | 4 uç nokta, bildirimler | `optimize_route()` | Python paketini doğrudan import eder |
| app | UI, Gizli Arayüz, duress PIN ekranı | 4 uç nokta | Bu dosyadaki JSON örnekleri |
| sensors-offline | Tetikleyiciler, fallback konum, offline kuyruk ve önbellek | `trigger`, `optimize` | Bu dosyadaki JSON örnekleri |

## Sürüm geçmişi

| Sürüm | Tarih | Değişiklik |
|---|---|---|
| v0.1 | 2026-12-14 | İlk taslak |
| v0.2 | 2026-12-14 | `risk_zones`, GeoJSON rota geometrisi, `GET /api/pilot` |
