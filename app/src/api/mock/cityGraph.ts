/**
 * quantum-routing/qroute/city_graph.py dosyasının birebir TypeScript portu (feat/quantum-routing @303ae69).
 * Mock yanıtların gerçek backend ile AYNI düğüm adları, koordinatlar ve skorları üretmesi için
 * düğüm/kenar tabloları ve formüller değiştirilmeden alınmıştır.
 *
 * Erzincan'a taşımak için: REF_LAT/REF_LON hem burada hem city_graph.py'de değiştirilir.
 */

export const REF_LAT = 40.99;
export const REF_LON = 29.025;

export type NodeKind = "konut" | "kavsak" | "park" | "petrol" | "eczane" | "isletme" | "karakol" | "market";

export interface GraphNode {
  id: number;
  name: string;
  x: number; // metre, doğu
  y: number; // metre, kuzey
  kind: NodeKind;
  open_24_7: boolean;
  open_now: boolean;
}

export interface GraphEdge {
  u: number;
  v: number;
  distance: number;
  lighting: number;
  crowd: number;
  safety: number; // 0-1
}

export interface Graph {
  hour: number;
  nodes: Map<number, GraphNode>;
  edges: GraphEdge[];
  adj: Map<number, GraphEdge[]>;
}

/** Sahte POI kimlikleri: sözleşmedeki `poi_8`, `poi_10` örnekleriyle aynı (poi_<düğüm id>). */
export const poiId = (nodeId: number) => `poi_${nodeId}`;
export const nodeIdFromPoi = (id: string): number | null => {
  const m = /^poi_(\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
};

// id: [ad, x, y, tür, 7/24 açık mı]
const NODES: Record<number, [string, number, number, NodeKind, boolean]> = {
  0: ["Ev (kullanıcı)", 0, 0, "konut", false],
  1: ["Kavşak A", 200, 0, "kavsak", false],
  2: ["Kavşak B", 400, 0, "kavsak", false],
  3: ["Park girişi", 0, 200, "park", false],
  4: ["Kavşak C", 200, 200, "kavsak", false],
  5: ["Kavşak D", 400, 200, "kavsak", false],
  6: ["Ara sokak", 0, 400, "kavsak", false],
  7: ["Kavşak E", 200, 420, "kavsak", false],
  8: ["7/24 Petrol", 400, 400, "petrol", true],
  9: ["Nöbetçi Eczane", 600, 200, "eczane", true],
  10: ["Kafe X", 420, 230, "isletme", false],
  11: ["Karakol", 600, 400, "karakol", true],
  12: ["Market (22:00'de kapanır)", 620, 0, "market", false],
};

// [u, v, aydınlatma 0-1, kalabalık 0-1]
const EDGES: [number, number, number, number][] = [
  [0, 1, 0.9, 0.6],
  [1, 2, 0.8, 0.5],
  [2, 12, 0.7, 0.4],
  [12, 9, 0.5, 0.3],
  [9, 11, 0.8, 0.5],
  [0, 3, 0.3, 0.1], // karanlık park
  [3, 6, 0.2, 0.1],
  [1, 4, 0.6, 0.4],
  [3, 4, 0.5, 0.3],
  [2, 5, 0.55, 0.35],
  [4, 5, 0.85, 0.6],
  [5, 9, 0.6, 0.4],
  [5, 8, 0.6, 0.5],
  [5, 11, 0.45, 0.25], // çapraz kestirme
  [5, 10, 0.7, 0.5], // Kafe X'in kapısı
  [4, 7, 0.9, 0.8],
  [6, 7, 0.4, 0.3],
  [7, 8, 0.95, 0.9],
  [8, 11, 0.9, 0.6],
];

export const SAFE_POINT_KINDS = new Set<NodeKind>(["petrol", "market", "eczane", "karakol"]);

const COS_REF = Math.cos((REF_LAT * Math.PI) / 180);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function toLatLon(x: number, y: number) {
  return { lat: round6(REF_LAT + y / 111_320), lon: round6(REF_LON + x / (111_320 * COS_REF)) };
}

export function fromLatLon(lat: number, lon: number) {
  return { x: (lon - REF_LON) * 111_320 * COS_REF, y: (lat - REF_LAT) * 111_320 };
}

export const isNight = (hour: number) => hour >= 21 || hour < 6;

export function edgeSafety(lighting: number, crowd: number, hour: number) {
  if (isNight(hour)) return 0.65 * lighting + 0.35 * (crowd * 0.6);
  return 0.4 * lighting + 0.6 * crowd;
}

export function buildSampleDistrict(hour = 23): Graph {
  const nodes = new Map<number, GraphNode>();
  for (const [k, [name, x, y, kind, open247]] of Object.entries(NODES)) {
    const id = Number(k);
    const open_now = open247 || (kind === "market" && hour >= 8 && hour < 22);
    nodes.set(id, { id, name, x, y, kind, open_24_7: open247, open_now });
  }
  const edges: GraphEdge[] = [];
  const adj = new Map<number, GraphEdge[]>();
  for (const id of nodes.keys()) adj.set(id, []);
  for (const [u, v, lighting, crowd] of EDGES) {
    const a = nodes.get(u)!;
    const b = nodes.get(v)!;
    const e: GraphEdge = {
      u,
      v,
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      lighting,
      crowd,
      safety: edgeSafety(lighting, crowd, hour),
    };
    edges.push(e);
    adj.get(u)!.push(e);
    adj.get(v)!.push(e);
  }
  return { hour, nodes, edges, adj };
}

export function safePointNodes(g: Graph): number[] {
  return [...g.nodes.values()].filter((n) => SAFE_POINT_KINDS.has(n.kind) && n.open_now).map((n) => n.id);
}

export const edgeKey = (u: number, v: number) => (u < v ? `${u}-${v}` : `${v}-${u}`);
