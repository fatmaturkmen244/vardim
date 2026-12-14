/**
 * qroute/blacklist.py + qroute/router.py mantığının TypeScript portu.
 * Kuantum çözücü (QAOA) yerine aynı maliyet fonksiyonuyla kesin (exact) Dijkstra kullanılır;
 * benchmark.md'de QAOA = exact olduğu için mock rotalar gerçek backend ile aynı çıkar.
 */
import {
  type Graph,
  type GraphEdge,
  edgeKey,
  safePointNodes,
  toLatLon,
} from "./cityGraph";

export const WALK_SPEED_MPS = 1.35;
export const MAX_QAOA_QUBITS = 20;

/** Python `round(x, d)` ile aynı sonucu verir (double'ın tam ondalık değerine göre yuvarlar). */
export const pyRound = (n: number, d: number) => Number(n.toFixed(d));
export const pyRound1 = (n: number) => pyRound(n, 1);

/** Python 3.12+ yerleşik `sum()` float'lar için Neumaier kompanse toplama kullanır; birebir sonuç için aynısı. */
export function pySum(xs: number[]): number {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const t = s + x;
    c += Math.abs(s) >= Math.abs(x) ? s - t + x : x - t + s;
    s = t;
  }
  return s + c;
}

export interface BlacklistEntry {
  radius_m: number;
  node_id?: number;
  x?: number;
  y?: number;
  label?: string;
}

function center(g: Graph, e: BlacklistEntry): [number, number] {
  if (e.node_id !== undefined) {
    const n = g.nodes.get(e.node_id);
    if (!n) throw new Error(`Bilinmeyen düğüm ${e.node_id}`);
    return [n.x, n.y];
  }
  if (e.x === undefined || e.y === undefined) throw new Error("Kara liste girdisi node_id ya da (x, y) içermeli");
  return [e.x, e.y];
}

function pointSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const abx = bx - ax;
  const aby = by - ay;
  const denom = abx * abx + aby * aby;
  const t = denom === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / denom));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

export function blacklistedNodes(g: Graph, entries: BlacklistEntry[]): Set<number> {
  const out = new Set<number>();
  for (const e of entries) {
    const [cx, cy] = center(g, e);
    for (const n of g.nodes.values()) if (Math.hypot(n.x - cx, n.y - cy) <= e.radius_m) out.add(n.id);
  }
  return out;
}

export function blacklistedEdges(g: Graph, entries: BlacklistEntry[]): Set<string> {
  const out = new Set<string>();
  for (const e of entries) {
    const [cx, cy] = center(g, e);
    for (const ed of g.edges) {
      const a = g.nodes.get(ed.u)!;
      const b = g.nodes.get(ed.v)!;
      if (pointSegmentDistance(cx, cy, a.x, a.y, b.x, b.y) <= e.radius_m) out.add(edgeKey(ed.u, ed.v));
    }
  }
  return out;
}

export function countViolations(path: number[], bannedE: Set<string>, bannedN: Set<number>): number {
  let v = 0;
  for (let i = 0; i + 1 < path.length; i++) if (bannedE.has(edgeKey(path[i], path[i + 1]))) v++;
  // Başlangıç düğümü kara liste yarıçapındaysa kullanıcı zaten oradadır; sayılmaz.
  for (const n of path.slice(1)) if (bannedN.has(n)) v++;
  return v;
}

export const edgeCost = (e: GraphEdge, safetyWeight: number) =>
  (e.distance / 100) * (1 + safetyWeight * (1 - e.safety));

type Weight = (e: GraphEdge) => number;

/** Klasik Dijkstra. `allowEdge`/`allowNode` ile yasaklı kenar/düğümler grafiğden çıkarılmış sayılır. */
export function dijkstra(
  g: Graph,
  source: number,
  weight: Weight,
  allowEdge: (e: GraphEdge) => boolean = () => true,
  allowNode: (n: number) => boolean = () => true,
): { dist: Map<number, number>; prev: Map<number, number> } {
  const dist = new Map<number, number>([[source, 0]]);
  const prev = new Map<number, number>();
  const done = new Set<number>();
  while (true) {
    let u = -1;
    let best = Infinity;
    for (const [n, d] of dist) if (!done.has(n) && d < best) [u, best] = [n, d];
    if (u === -1) break;
    done.add(u);
    for (const e of g.adj.get(u) ?? []) {
      const v = e.u === u ? e.v : e.u;
      if (!allowEdge(e) || !allowNode(v) || done.has(v)) continue;
      const nd = best + weight(e);
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
      }
    }
  }
  return { dist, prev };
}

function pathTo(prev: Map<number, number>, source: number, target: number): number[] | null {
  if (source === target) return [source];
  if (!prev.has(target)) return null;
  const path = [target];
  while (path[0] !== source) path.unshift(prev.get(path[0])!);
  return path;
}

export function routeMetrics(g: Graph, path: number[], bannedE: Set<string>, bannedN: Set<number>) {
  const edges = path.slice(1).map((v, i) => g.adj.get(path[i])!.find((e) => e.u === v || e.v === v)!);
  const dist = pySum(edges.map((e) => e.distance));
  const safety = dist ? pySum(edges.map((e) => e.distance * e.safety)) / dist : 1;
  const r1 = pyRound1;
  return {
    polyline: path.map((n) => toLatLon(g.nodes.get(n)!.x, g.nodes.get(n)!.y)),
    names: path.map((n) => g.nodes.get(n)!.name),
    distance_m: r1(dist),
    eta_min: r1(dist / WALK_SPEED_MPS / 60),
    safety_score: r1(100 * safety),
    min_edge_safety: edges.length ? r1(100 * Math.min(...edges.map((e) => e.safety))) : 100,
    blacklist_violations: countViolations(path, bannedE, bannedN),
  };
}

export class NoReachableSafePointError extends Error {}

export interface OptimizeResult {
  target: number;
  quantumPath: number[];
  classicalPath: number[];
  numQubits: number;
  energy: number;
  quantum: ReturnType<typeof routeMetrics>;
  classical: ReturnType<typeof routeMetrics>;
}

export function optimizeRoute(
  g: Graph,
  origin: number,
  blacklist: BlacklistEntry[],
  opts: { target?: number | null; safetyWeight?: number; preferredTypes?: string[] } = {},
): OptimizeResult {
  const safetyWeight = opts.safetyWeight ?? 3.0;
  const bannedE = blacklistedEdges(g, blacklist);
  const bannedN = blacklistedNodes(g, blacklist);
  const allowEdge = (e: GraphEdge) => !bannedE.has(edgeKey(e.u, e.v));
  const allowNode = (n: number) => n === origin || !bannedN.has(n);
  const cost = (e: GraphEdge) => edgeCost(e, safetyWeight);

  const safe = dijkstra(g, origin, cost, allowEdge, allowNode);

  let target = opts.target ?? null;
  if (target === null) {
    let cands = safePointNodes(g).filter((n) => !bannedN.has(n));
    if (opts.preferredTypes?.length) {
      const pref = cands.filter((n) => opts.preferredTypes!.includes(g.nodes.get(n)!.kind));
      cands = pref.length ? pref : cands;
    }
    const reachable = cands.filter((n) => safe.dist.has(n));
    if (!reachable.length) throw new NoReachableSafePointError("Ulaşılabilir açık güvenli nokta yok");
    target = reachable.reduce((a, b) => (safe.dist.get(a)! <= safe.dist.get(b)! ? a : b));
  }

  // 1) Klasik referans: yalnız mesafe, kara listeden habersiz
  const cl = dijkstra(g, origin, (e) => e.distance);
  const classicalPath = pathTo(cl.prev, origin, target);
  // 2) "Kuantum" rota: aynı QUBO maliyetinin kesin optimumu (kara liste sert kısıt)
  const quantumPath = pathTo(safe.prev, origin, target);
  if (!classicalPath || !quantumPath) throw new NoReachableSafePointError("Hedefe güvenli yol yok");

  const numQubits = g.edges.filter(allowEdge).length;
  const energy = quantumPath
    .slice(1)
    .reduce((s, v, i) => s + cost(g.adj.get(quantumPath[i])!.find((e) => e.u === v || e.v === v)!), 0);

  return {
    target,
    quantumPath,
    classicalPath,
    numQubits,
    energy,
    quantum: routeMetrics(g, quantumPath, bannedE, bannedN),
    classical: routeMetrics(g, classicalPath, bannedE, bannedN),
  };
}

/** Konumu en yakın grafik düğümüne eşler (gerçek backend'de OSM map-matching yapılır). */
export function nearestNode(g: Graph, x: number, y: number): { id: number; distance: number } {
  let best = { id: 0, distance: Infinity };
  for (const n of g.nodes.values()) {
    const d = Math.hypot(n.x - x, n.y - y);
    if (d < best.distance) best = { id: n.id, distance: d };
  }
  return best;
}

/** Bir güvenli noktanın çevresindeki sokakların ortalama güvenliği (UI rozeti için, 0-100). */
export function nodeSafetyScore(g: Graph, nodeId: number): number {
  const es = g.adj.get(nodeId) ?? [];
  if (!es.length) return 0;
  return Math.round((100 * es.reduce((s, e) => s + e.safety, 0)) / es.length);
}
