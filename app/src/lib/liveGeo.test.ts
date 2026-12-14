import { afterEach, expect, it, vi } from "vitest";
import type { BlacklistItem } from "../api/types";
import { computeLiveRoute, fetchNearbySafePoints } from "./liveGeo";

afterEach(() => vi.unstubAllGlobals());

it("does not invent safe points when both Overpass endpoints fail", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 503 })));
  await expect(fetchNearbySafePoints({ lat: 40, lon: 39 })).rejects.toThrow("Yakındaki noktalar alınamadı");
});

it("rejects segments crossing a blocked zone even if no route vertex lies in it", async () => {
  const origin = { lat: 40, lon: 39 };
  const point = {
    id: "poi_test", name: "Test", type: "petrol" as const, open_now: true,
    open_24_7: true, lat: 40, lon: 39.008, area_safety_score: 0,
  };
  const zone: BlacklistItem = {
    id: "bl_test", kind: "area", label: "Test bölgesi", lat: 40, lon: 39.004,
    radius_m: 100, active_hours: null, created_at: "2026-12-14T12:00:00+03:00",
  };
  const route = {
    distance: 700,
    geometry: { coordinates: [[origin.lon, origin.lat], [point.lon, point.lat]] },
  };
  let requests = 0;
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => {
    requests++;
    return Promise.resolve(Response.json({ routes: [route] }));
  }));
  await expect(computeLiveRoute(origin, [point], [zone], {})).rejects.toThrow("Kara listedeki alanlardan kaçınan");
  expect(requests).toBe(3);
});
