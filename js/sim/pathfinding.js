// Grid A* with typed arrays, per-frame node budget, result cache and line-of-sight smoothing.
// Masks are Uint8Array cost grids: 0 = blocked, 10 = normal cost (1.0), up to 255.
import { MAP_SIZE } from '../core/constants.js';

const N = MAP_SIZE, NN = N * N;
const SQ2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

export class Pathfinder {
  constructor() {
    this.g = new Float32Array(NN);
    this.parent = new Int32Array(NN);
    this.seen = new Uint32Array(NN);
    this.closed = new Uint32Array(NN);
    this.gen = 1;
    this.cap = 1 << 20;
    this.heapN = new Int32Array(this.cap);
    this.heapF = new Float32Array(this.cap);
    this.size = 0;
    this.cache = new Map();
    this.budget = Infinity;
    this.stats = { searches: 0, hits: 0, expansions: 0 };
  }

  clear() { this.cache.clear(); }
  resetBudget(n) { this.budget = n; }

  _push(n, f) {
    if (this.size >= this.cap) return;
    let i = this.size++;
    const H = this.heapN, F = this.heapF;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      H[i] = H[p]; F[i] = F[p]; i = p;
    }
    H[i] = n; F[i] = f;
  }
  _pop() {
    const H = this.heapN, F = this.heapF;
    const top = H[0];
    const n = H[--this.size], f = F[this.size];
    let i = 0;
    const half = this.size >> 1;
    while (i < half) {
      let c = 2 * i + 1;
      if (c + 1 < this.size && F[c + 1] < F[c]) c++;
      if (F[c] >= f) break;
      H[i] = H[c]; F[i] = F[c]; i = c;
    }
    H[i] = n; F[i] = f;
    return top;
  }

  /**
   * Find a path. Returns flat waypoint array [x,z, x,z ...] in world coords (tile centres, smoothed),
   * null if unreachable, undefined if the frame budget is exhausted (retry later).
   * opts: { key (cache namespace), alt: Uint8Array, rect:{x0,y0,x1,y1} (tiles in rect use alt mask),
   *         smooth: bool (default true), maxExp }
   */
  find(mask, sx, sy, gx, gy, opts = {}) {
    if (sx < 0 || sy < 0 || sx >= N || sy >= N || gx < 0 || gy < 0 || gx >= N || gy >= N) return null;
    const s = sy * N + sx, goal = gy * N + gx;
    const ck = opts.key ? opts.key + '|' + s + '|' + goal : null;
    if (ck) {
      const c = this.cache.get(ck);
      if (c !== undefined) { this.stats.hits++; return c; }
    }
    if (this.budget <= 0) return undefined;
    const tiles = this._astar(mask, s, goal, opts);
    let res = null;
    if (tiles) res = (opts.smooth === false) ? toWaypoints(tiles) : smoothPath(mask, tiles, opts);
    if (ck) {
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(ck, res);
    }
    return res;
  }

  _astar(mask, s, goal, opts) {
    this.stats.searches++;
    const alt = opts.alt, rect = opts.rect;
    const cost = (k, x, y) => {
      const c = mask[k];
      if (c) return c;
      if (alt && rect && x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1) return alt[k];
      return 0;
    };
    const sx = s % N, sy = (s / N) | 0;
    const gx = goal % N, gy = (goal / N) | 0;
    if (!cost(goal, gx, gy)) return null;
    const gen = ++this.gen;
    if (gen > 0xfffffff0) { this.seen.fill(0); this.closed.fill(0); this.gen = 1; }
    const G = this.g, P = this.parent, SEEN = this.seen, CL = this.closed;
    this.size = 0;
    G[s] = 0; P[s] = -1; SEEN[s] = gen;
    const h = (x, y) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return (dx + dy + (SQ2 - 2) * Math.min(dx, dy)) * 10; };
    this._push(s, h(sx, sy));
    let exp = 0;
    const maxExp = opts.maxExp || 160000;
    while (this.size > 0) {
      const cur = this._pop();
      if (CL[cur] === gen) continue;
      CL[cur] = gen;
      if (cur === goal) break;
      if (++exp > maxExp) break;
      const cx = cur % N, cy = (cur / N) | 0;
      const cc = cost(cur, cx, cy) || 10;
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d], ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nk = ny * N + nx;
        const nc = cost(nk, nx, ny);
        if (!nc) continue;
        let step;
        if (d >= 4) { // diagonal: no corner cutting
          if (!cost(cy * N + nx, nx, cy) || !cost(ny * N + cx, cx, ny)) continue;
          step = (nc + cc) * 0.5 * SQ2;
        } else step = (nc + cc) * 0.5;
        const ng = G[cur] + step;
        if (SEEN[nk] !== gen || ng < G[nk]) {
          SEEN[nk] = gen; G[nk] = ng; P[nk] = cur;
          this._push(nk, ng + h(nx, ny));
        }
      }
    }
    this.budget -= exp; this.stats.expansions += exp;
    if (CL[goal] !== gen) return null;
    const out = [];
    for (let k = goal; k !== -1; k = P[k]) out.push(k);
    out.reverse();
    return out;
  }
}

function toWaypoints(tiles) {
  const out = new Array(tiles.length * 2);
  for (let i = 0; i < tiles.length; i++) { out[2 * i] = (tiles[i] % N) + 0.5; out[2 * i + 1] = ((tiles[i] / N) | 0) + 0.5; }
  return out;
}

/** True if a straight walk between two world points stays on passable, not-much-costlier tiles. */
export function lineClear(mask, ax, az, bx, bz, maxCost = 255, clearance = 0.28, alt = null, rect = null) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return true;
  const steps = Math.ceil(len / 0.3);
  const px = -dz / len * clearance, pz = dx / len * clearance;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = ax + dx * t, z = az + dz * t;
    for (let o = -1; o <= 1; o++) {
      const tx = Math.floor(x + px * o), tz = Math.floor(z + pz * o);
      if (tx < 0 || tz < 0 || tx >= N || tz >= N) return false;
      const k = tz * N + tx;
      let c = mask[k];
      if (!c && alt && rect && tx >= rect.x0 && tx <= rect.x1 && tz >= rect.y0 && tz <= rect.y1) c = alt[k];
      if (!c || c > maxCost) return false;
    }
  }
  return true;
}

function smoothPath(mask, tiles, opts) {
  const n = tiles.length;
  if (n <= 2) return toWaypoints(tiles);
  const wx = (k) => (k % N) + 0.5, wz = (k) => ((k / N) | 0) + 0.5;
  const out = [wx(tiles[0]), wz(tiles[0])];
  const look = opts.look || 14;
  let i = 0;
  while (i < n - 1) {
    let best = i + 1;
    const ax = wx(tiles[i]), az = wz(tiles[i]);
    const base = Math.max(mask[tiles[i]] || 10, 10);
    for (let j = Math.min(n - 1, i + look); j > i + 1; j--) {
      const maxC = Math.max(base, mask[tiles[j]] || 10) * 1.25;
      if (lineClear(mask, ax, az, wx(tiles[j]), wz(tiles[j]), maxC, opts.clearance ?? 0.28, opts.alt, opts.rect)) { best = j; break; }
    }
    out.push(wx(tiles[best]), wz(tiles[best]));
    i = best;
  }
  return out;
}

/** Nearest passable tile to (x,y) within radius r (spiral). Returns [x,y] or null. */
export function nearestPassable(mask, x, y, r = 6) {
  x = Math.max(0, Math.min(N - 1, x | 0)); y = Math.max(0, Math.min(N - 1, y | 0));
  if (mask[y * N + x]) return [x, y];
  for (let d = 1; d <= r; d++) {
    let best = null, bd = 1e9;
    for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== d) continue;
      const tx = x + i, ty = y + j;
      if (tx < 0 || ty < 0 || tx >= N || ty >= N) continue;
      if (!mask[ty * N + tx]) continue;
      const dd = i * i + j * j;
      if (dd < bd) { bd = dd; best = [tx, ty]; }
    }
    if (best) return best;
  }
  return null;
}

let _bfsQ = null;
/** Multi-source BFS distance field (4-neighbour, unit steps) over passable mask tiles. */
export function bfsField(mask, sources, out = new Int32Array(NN)) {
  out.fill(-1);
  const q = _bfsQ || (_bfsQ = new Int32Array(NN));
  let qh = 0, qt = 0;
  for (const k of sources) { if (mask[k] && out[k] < 0) { out[k] = 0; q[qt++] = k; } }
  while (qh < qt) {
    const k = q[qh++];
    const x = k % N, y = (k / N) | 0, d = out[k] + 1;
    if (x > 0 && mask[k - 1] && out[k - 1] < 0) { out[k - 1] = d; q[qt++] = k - 1; }
    if (x < N - 1 && mask[k + 1] && out[k + 1] < 0) { out[k + 1] = d; q[qt++] = k + 1; }
    if (y > 0 && mask[k - N] && out[k - N] < 0) { out[k - N] = d; q[qt++] = k - N; }
    if (y < N - 1 && mask[k + N] && out[k + N] < 0) { out[k + N] = d; q[qt++] = k + N; }
  }
  return out;
}

export function pathLength(wp) {
  let L = 0;
  for (let i = 2; i < wp.length; i += 2) L += Math.hypot(wp[i] - wp[i - 2], wp[i + 1] - wp[i - 1]);
  return L;
}
