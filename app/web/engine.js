/* Vardım tarayıcı rota motoru: quantum-routing/qroute/live.py'nin JavaScript eşi.
 * Backend yokken (yayınlanan sayfa, internetsiz demo) aynı modeli tarayıcıda çalıştırır:
 * Dijkstra, aday koridor, zincir indirgeme, QUBO kurulumu ve QUBO'nun kesin/tavlama çözümü.
 * QAOA yalnızca Python backend'inde (Qiskit Aer) çalışır.
 */
(function (root) {
  // Hedef türü tercih edilmez: en güvenli ve en yakın açık nokta (live.py ile aynı)
  const TARGET_BIAS = { karakol: 0, hastane: 0, petrol: 0, eczane: 0, market: 0, kafe: 0, restoran: 0, otel: 0 };
  const WALK = 1.35;

  function Engine(data) {
    this.d = data;
    const lat0 = data.center.lat, lon0 = data.center.lon;
    this.kx = 111320 * Math.cos(lat0 * Math.PI / 180); this.ky = 110540;
    this.lat0 = lat0; this.lon0 = lon0;
    this.N = data.nodes.length;
    this.xy = data.nodes.map(([la, lo]) => this.p(la, lo));
    this.adj = Array.from({ length: this.N }, () => []);
    data.edges.forEach((e, i) => { this.adj[e.u].push([e.v, i]); this.adj[e.v].push([e.u, i]); });
    this.egxy = data.edges.map(e => e.g.map(([la, lo]) => this.p(la, lo)));
  }
  Engine.prototype.p = function (la, lo) { return [(lo - this.lon0) * this.kx, (la - this.lat0) * this.ky]; };
  Engine.prototype.nearest = function (la, lo) {
    const [x, y] = this.p(la, lo); let b = 0, bd = Infinity;
    this.xy.forEach(([a, c], i) => { const d = (a - x) ** 2 + (c - y) ** 2; if (d < bd) { bd = d; b = i; } });
    return b;
  };
  Engine.prototype.safety = function (i, hour) { return this.d.edges[i][hour >= 21 || hour < 6 ? 'sn' : 'sd']; };
  Engine.prototype.cost = function (i, hour, w) { const e = this.d.edges[i]; return (e.d / 100) * (1 + w * (1 - this.safety(i, hour))); };

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  Engine.prototype.bans = function (zones) {
    const be = new Set(), bn = new Set();
    for (const z of zones) {
      const [cx, cy] = this.p(z.lat, z.lon ?? z.lng), r = z.radius_m;
      this.egxy.forEach((g, i) => {
        for (let k = 0; k + 1 < g.length; k++) if (segDist(cx, cy, g[k][0], g[k][1], g[k + 1][0], g[k + 1][1]) <= r) { be.add(i); break; }
      });
      this.xy.forEach(([x, y], n) => { if (Math.hypot(x - cx, y - cy) <= r) bn.add(n); });
    }
    return { be, bn };
  };

  // İkili yığınla Dijkstra. w(edgeIndex) -> ağırlık ya da null (kullanılamaz)
  Engine.prototype.dijkstra = function (src, w, skipNode) {
    const dist = new Float64Array(this.N).fill(Infinity), prev = new Int32Array(this.N).fill(-1), pe = new Int32Array(this.N).fill(-1);
    const h = [[0, src]]; dist[src] = 0;
    const push = it => { h.push(it); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
    const pop = () => { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
    while (h.length) {
      const [d, u] = pop(); if (d > dist[u]) continue;
      for (const [v, ei] of this.adj[u]) {
        if (skipNode && skipNode(v)) continue;
        const c = w(ei); if (c == null) continue;
        const nd = d + c; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; pe[v] = ei; push([nd, v]); }
      }
    }
    return { dist, prev, pe };
  };
  function walk(r, t) { const p = []; for (let n = t; n !== -1; n = r.prev[n]) p.push(n); return p.reverse(); }

  Engine.prototype.optimize = function (origin, zones, opt) {
    const t0 = performance.now(), hour = opt.hour, W = opt.safety_weight ?? 3, nT = opt.n_targets ?? 3;
    const { be, bn } = this.bans(zones); bn.delete(origin);
    const open = this.d.safe.filter(s => s.n !== origin && (hour >= 21 || hour < 6 ? s.on : s.od));
    const allowed = open.filter(s => !bn.has(s.n));
    const excluded = open.filter(s => bn.has(s.n));
    const dDist = this.dijkstra(origin, i => this.d.edges[i].d);
    const reach = open.filter(s => isFinite(dDist.dist[s.n]));
    if (!reach.length) throw new Error('Ulaşılabilir açık güvenli nokta yok');
    const cT = reach.reduce((a, b) => dDist.dist[a.n] <= dDist.dist[b.n] ? a : b);
    const classical = walk(dDist, cT.n);
    const cleanW = i => be.has(i) ? null : this.cost(i, hour, W);
    const skip = n => bn.has(n) && n !== origin;
    const dClean = this.dijkstra(origin, cleanW, skip);
    const cands = allowed.filter(s => isFinite(dClean.dist[s.n])).sort((a, b) => dClean.dist[a.n] - dClean.dist[b.n]).slice(0, nT);
    if (!cands.length) throw new Error('Riskli alanların dışında ulaşılabilir açık güvenli nokta kalmadı');

    // Koridor: her aday için mesafe, risk, temiz risk ve bir alternatif temiz yol
    const corr = new Set();
    const addPath = (r, t) => { for (let n = t; r.pe[n] !== -1; n = r.prev[n]) corr.add(r.pe[n]); };
    const dRisk = this.dijkstra(origin, i => this.cost(i, hour, W));
    for (const c of cands) {
      addPath(dDist, c.n); addPath(dRisk, c.n); addPath(dClean, c.n);
    }
    // Koridor grafı (SINK = -1)
    const SINK = -1, cadj = new Map(), ek = (a, b) => a < b ? a + ',' + b : b + ',' + a, cedge = new Map();
    const link = (a, b, info) => { if (!cadj.has(a)) cadj.set(a, new Set()); if (!cadj.has(b)) cadj.set(b, new Set()); cadj.get(a).add(b); cadj.get(b).add(a); cedge.set(ek(a, b), info); };
    for (const i of corr) { const e = this.d.edges[i]; link(e.u, e.v, { i, d: e.d, c: this.cost(i, hour, W), s: this.safety(i, hour), ban: be.has(i) }); }
    for (const c of cands) link(c.n, SINK, { i: -1, d: 0, c: TARGET_BIAS[c.kind] ?? 0, s: 1, ban: false });
    const corridorEdges = cedge.size - cands.length;
    // Zincir indirgeme
    const keep = new Set([origin, SINK]); for (const [n, s] of cadj) if (s.size !== 2) keep.add(n);
    const chains = new Map();
    for (const a of keep) for (const nb of cadj.get(a) || []) {
      const ch = [a]; let prev = a, cur = nb;
      while (!keep.has(cur)) { ch.push(cur); const nx = [...cadj.get(cur)].find(x => x !== prev); prev = cur; cur = nx; }
      ch.push(cur); if (ch[0] === ch[ch.length - 1]) continue;
      const k = ch[0] < ch[ch.length - 1] ? ch : ch.slice().reverse(); chains.set(k.join('>'), k);
    }
    const red = []; const redKey = new Set();
    const addChain = ch => {
      let d = 0, c = 0, sd = 0, ban = false;
      for (let k = 0; k + 1 < ch.length; k++) { const e = cedge.get(ek(ch[k], ch[k + 1])); d += e.d; c += e.c; sd += e.d * e.s; ban = ban || e.ban; }
      for (let k = 1; k + 1 < ch.length; k++) if (bn.has(ch[k])) ban = true;
      const a = ch[0], b = ch[ch.length - 1];
      if ((bn.has(a) && a !== origin) || (bn.has(b) && b !== origin)) ban = true;
      red.push({ a, b, ch, d, c, ban }); redKey.add(ek(a, b));
    };
    for (const ch of [...chains.values()].sort((x, y) => x.length - y.length)) {
      const a = ch[0], b = ch[ch.length - 1];
      if (!redKey.has(ek(a, b))) addChain(ch);
      else { const m = ch.length >> 1; keep.add(ch[m]); addChain(ch.slice(0, m + 1)); addChain(ch.slice(m)); }
    }
    // QUBO
    const nodes = [...new Set(red.flatMap(e => [e.a, e.b]))];
    const slack = nodes.filter(n => n !== origin && n !== SINK);
    const nv = red.length + slack.length, Q = Array.from({ length: nv }, () => new Float64Array(nv)), L = new Float64Array(nv);
    const hard = red.reduce((s, e) => s + e.c, 0) + 1, P = hard;
    red.forEach((e, i) => { L[i] += e.c + (e.ban ? hard : 0); });
    let C = 0;
    for (const n of nodes) {
      const terms = red.map((e, i) => (e.a === n || e.b === n) ? [i, 1] : null).filter(Boolean);
      let b = 1;
      if (n !== origin && n !== SINK) { terms.push([red.length + slack.indexOf(n), -2]); b = 0; }
      for (let p = 0; p < terms.length; p++) {
        const [i, ai] = terms[p]; L[i] += P * (ai * ai - 2 * b * ai);
        for (let q = p + 1; q < terms.length; q++) { const [j, aj] = terms[q]; Q[Math.min(i, j)][Math.max(i, j)] += 2 * P * ai * aj; }
      }
      C += P * b * b;
    }
    const E = x => { let e = C; for (let i = 0; i < nv; i++) if (x[i]) { e += L[i]; for (let j = i + 1; j < nv; j++) if (x[j]) e += Q[i][j]; } return e; };
    const S = Array.from({ length: nv }, (_, i) => Float64Array.from({ length: nv }, (_, j) => i < j ? Q[i][j] : Q[j][i]));
    const flipDelta = (x, i) => { let f = L[i]; for (let j = 0; j < nv; j++) if (j !== i && x[j]) f += S[i][j]; return x[i] ? -f : f; };
    let best, bestE = Infinity, solver;
    if (nv <= 20) {
      solver = 'exact'; const x = new Uint8Array(nv); let e = E(x); best = x.slice(); bestE = e;
      for (let k = 1; k < (1 << nv); k++) { const i = 31 - Math.clz32(k & -k); e += flipDelta(x, i); x[i] ^= 1; if (e < bestE - 1e-12) { bestE = e; best = x.slice(); } }
    } else {
      solver = 'simulated_annealing'; let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
      const scale = Math.max(1, ...L.map(Math.abs));
      for (let r = 0; r < 32; r++) {
        const x = Uint8Array.from({ length: nv }, () => rnd() < 0.5 ? 1 : 0); let e = E(x);
        const sweeps = Math.max(6000, nv * 600);
        for (let s = 0; s < sweeps; s++) { const T = scale * Math.pow(1e-3 / scale, s / sweeps), i = Math.floor(rnd() * nv), d = flipDelta(x, i); if (d <= 0 || rnd() < Math.exp(-d / T)) { x[i] ^= 1; e += d; } }
        if (e < bestE) { bestE = e; best = x.slice(); }
      }
    }
    // Çözümü yola çevir
    let path = null, fallback = null;
    const chosen = red.filter((e, i) => best[i]);
    const deg = new Map(); chosen.forEach(e => { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); });
    if (deg.get(origin) === 1 && deg.get(SINK) === 1) {
      path = [origin]; let cur = origin, prevE = null, guard = 0;
      while (cur !== SINK && guard++ < 500) {
        const e = chosen.find(x => x !== prevE && (x.a === cur || x.b === cur)); if (!e) { path = null; break; }
        const ch = e.a === cur ? e.ch : e.ch.slice().reverse(); path.push(...ch.slice(1)); cur = ch[ch.length - 1]; prevE = e;
      }
      if (path) path = path.filter(n => n !== SINK);
    }
    const viol = p => { let v = 0; for (let k = 0; k + 1 < p.length; k++) { const ei = this.edgeIdx(p[k], p[k + 1]); if (be.has(ei)) v++; } for (const n of p.slice(1)) if (bn.has(n)) v++; return v; };
    if (origin === cands[0].n && (!path || path.length < 2)) path = [origin];
    if (!path || (path.length < 2 && path[0] !== origin) || viol(path) > 0) { fallback = 'classical_safe_dijkstra'; path = walk(dClean, cands[0].n); }
    const q = this.summary(path, be, bn, hour, viol), c = this.summary(classical, be, bn, hour, viol);
    return {
      quantum_route: q, classical_shortest_route: c, candidate_targets: cands, excluded_safe_points: excluded,
      comparison: { extra_distance_m: +(q.distance_m - c.distance_m).toFixed(1), safety_gain: +(q.safety_score - c.safety_score).toFixed(1) },
      solver: { name: solver, backend: 'browser', num_qubits: nv, corridor_edges: corridorEdges, reduced_edges: red.length, qubo_energy: +bestE.toFixed(3), total_seconds: +((performance.now() - t0) / 1000).toFixed(3), fallback_used: fallback }
    };
  };
  Engine.prototype.edgeIdx = function (u, v) { for (const [w, i] of this.adj[u]) if (w === v) return i; return -1; };
  Engine.prototype.summary = function (path, be, bn, hour, viol) {
    let d = 0, sd = 0, mn = 1, rd = 0; const coords = [];
    for (let k = 0; k + 1 < path.length; k++) {
      const i = this.edgeIdx(path[k], path[k + 1]), e = this.d.edges[i], s = this.safety(i, hour);
      d += e.d; sd += e.d * s; mn = Math.min(mn, s); if (be.has(i)) rd += e.d;
      const g = e.u === path[k] ? e.g : e.g.slice().reverse();
      (coords.length ? g.slice(1) : g).forEach(([la, lo]) => coords.push([lo, la]));
    }
    const t = this.d.safe.find(s => s.n === path[path.length - 1]);
    return { geometry: { type: 'LineString', coordinates: coords }, distance_m: +d.toFixed(1), eta_min: +(d / WALK / 60).toFixed(1),
      safety_score: +(100 * (d ? sd / d : 1)).toFixed(1), min_edge_safety: +(100 * mn).toFixed(1), risk_violations: viol(path), risk_distance_m: +rd.toFixed(1),
      target: t ? { name: t.name, type: t.kind, lat: t.lat, lon: t.lon } : null, node_ids: path };
  };
  root.VardimEngine = Engine;
  if (typeof module !== 'undefined') module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
