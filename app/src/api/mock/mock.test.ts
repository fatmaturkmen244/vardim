/**
 * Mock rota motorunun quantum-routing/results/benchmark.md ile AYNI sonuçları ürettiğini
 * ve uç noktaların sözleşmedeki durum kodlarını döndürdüğünü doğrular.
 */
import { describe, expect, it } from "vitest";
import { buildSampleDistrict, fromLatLon } from "./cityGraph";
import { optimizeRoute } from "./router";
import { mockAdmin, mockTransport } from "./server";

const KAFE_X = { node_id: 10, radius_m: 120 };
const fail = fromLatLon(40.99288, 29.02737);
const FAIL_EVI = { x: fail.x, y: fail.y, radius_m: 60 };

describe("benchmark.md ile birebir", () => {
  it("S1: 23:00, Ev → en yakın açık nokta, kara liste Kafe X", () => {
    const r = optimizeRoute(buildSampleDistrict(23), 0, [KAFE_X]);
    expect(r.classical.names).toEqual(["Ev (kullanıcı)", "Kavşak A", "Kavşak B", "Kavşak D", "7/24 Petrol"]);
    expect([r.classical.distance_m, r.classical.safety_score, r.classical.blacklist_violations]).toEqual([800, 56.5, 3]);
    expect(r.quantum.names).toEqual(["Ev (kullanıcı)", "Kavşak A", "Kavşak C", "Kavşak E", "7/24 Petrol"]);
    expect([r.quantum.distance_m, r.quantum.safety_score, r.quantum.blacklist_violations]).toEqual([821, 68.8, 0]);
    expect(r.quantum.min_edge_safety).toBe(47.4);
    expect(r.quantum.eta_min).toBe(10.1);
  });

  it("S2: 23:00, Kafe X + failin evinin sokağı → Nöbetçi Eczane", () => {
    const r = optimizeRoute(buildSampleDistrict(23), 0, [KAFE_X, FAIL_EVI], { target: 9 });
    expect([r.classical.distance_m, r.classical.safety_score, r.classical.blacklist_violations]).toEqual([800, 56, 3]);
    expect(r.quantum.names).toEqual(["Ev (kullanıcı)", "Kavşak A", "Kavşak B", "Market (22:00'de kapanır)", "Nöbetçi Eczane"]);
    expect([r.quantum.distance_m, r.quantum.safety_score, r.quantum.blacklist_violations]).toEqual([821, 56.5, 0]);
  });

  it("S3: 14:00 market tercihli", () => {
    const r = optimizeRoute(buildSampleDistrict(14), 0, [KAFE_X], { preferredTypes: ["market"] });
    expect(r.quantum.names.at(-1)).toBe("Market (22:00'de kapanır)");
    expect([r.quantum.distance_m, r.quantum.safety_score]).toEqual([620, 61.7]);
  });

  it("S4: 02:00 Park girişi → Karakol", () => {
    const r = optimizeRoute(buildSampleDistrict(2), 3, [KAFE_X], { target: 11 });
    expect([r.classical.distance_m, r.classical.safety_score, r.classical.blacklist_violations]).toEqual([682.8, 45.5, 3]);
    expect(r.quantum.names).toEqual(["Park girişi", "Kavşak C", "Kavşak E", "7/24 Petrol", "Karakol"]);
    expect(r.quantum.safety_score).toBe(66.7);
    expect(r.quantum.blacklist_violations).toBe(0);
  });
});

const H = { Authorization: "Bearer test" };
const home = mockAdmin.homeLocation();

describe("mock uç noktalar", () => {
  it("401 token yoksa", async () => {
    const r = await mockTransport.request({ method: "GET", path: "/blacklist", headers: {} });
    expect(r.status).toBe(401);
    expect((r.body as any).error.code).toBe("UNAUTHORIZED");
  });

  it("route/optimize 200 + sözleşme alanları", async () => {
    const r = await mockTransport.request({
      method: "POST", path: "/route/optimize", headers: H,
      body: { location: { ...home, source: "manual" }, time: "2026-12-14T23:10:00+03:00" },
    });
    expect(r.status).toBe(200);
    const b = r.body as any;
    expect(b.request_id).toMatch(/^req_/);
    expect(b.target_safe_point).toMatchObject({ id: "poi_8", type: "petrol", open_now: true });
    expect(b.quantum_route.blacklist_violations).toBe(0);
    expect(b.comparison).toEqual({ extra_distance_m: 21, extra_distance_pct: 2.6, safety_gain: 12.3 });
    expect(b.cache.valid_until).toBe("2026-12-14T23:40:00+03:00");
  });

  it("400 / 422 hataları", async () => {
    const bad = await mockTransport.request({ method: "POST", path: "/route/optimize", headers: H, body: {} });
    expect(bad.status).toBe(400);
    const far = await mockTransport.request({
      method: "POST", path: "/route/optimize", headers: H, body: { location: { lat: 39.75, lon: 39.49 } },
    });
    expect((far.body as any).error.code).toBe("LOCATION_UNRESOLVED");
  });

  it("trigger idempotent, arrived normal/duress yanıtları özdeş, 409 tekrar", async () => {
    mockAdmin.registerPins("argon2id$normal", "argon2id$duress");
    const body = { trigger_source: "hidden_ui", location: home, battery: { level_pct: 40, charging: false }, client_time: "2026-12-14T23:10:02+03:00" };
    const a = await mockTransport.request({ method: "POST", path: "/emergency/trigger", headers: { ...H, "Idempotency-Key": "k1" }, body });
    const b = await mockTransport.request({ method: "POST", path: "/emergency/trigger", headers: { ...H, "Idempotency-Key": "k1" }, body });
    expect(a.status).toBe(202);
    expect((a.body as any).event_id).toBe((b.body as any).event_id);

    const c = await mockTransport.request({ method: "POST", path: "/emergency/trigger", headers: { ...H, "Idempotency-Key": "k2" }, body });
    const arrive = (event_id: string, pin_hash: string) =>
      mockTransport.request({ method: "POST", path: "/emergency/arrived", headers: H, body: { event_id, status: "arrived", pin_hash, client_time: "x" } });

    const normal = await arrive((a.body as any).event_id, "argon2id$normal");
    const duress = await arrive((c.body as any).event_id, "argon2id$duress");
    expect(normal.status).toBe(200);
    expect(duress.status).toBe(200);
    const strip = (x: any) => ({ ...x, event_id: "", closed_at: "" });
    expect(strip(normal.body)).toEqual(strip(duress.body));
    expect(mockAdmin.getEvents().find((e) => e.id === (c.body as any).event_id)?.status).toBe("escalated_duress");

    const again = await arrive((a.body as any).event_id, "argon2id$normal");
    expect(again.status).toBe(409);
  });
});
