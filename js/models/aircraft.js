// Models: aircraft (see ARCHITECTURE.md §8)
//   aircraft_small  regional turboprop (ATR-72-like, high wing, T-tail)
//   aircraft_medium narrow-body (A320-like)
//   aircraft_large  wide-body (777 / A350-like)
// Nose points +Z, origin = centre of the bounds at ground level (wheels touch y = 0).
// Livery parts (tail fin, cheatline, engine cowls, winglets) use `tintGlossy` with WHITE vertex colour.
// Anchors (world units, model space): door (front-left pax door sill, just outside the −X side),
// cargo (rear cargo door, +X side), nose (nose tip at ground level), noseGear (nose wheel contact),
// tail (tail cone tip at ground level), engineL / engineR (intake centres).
//
// This file also exports `WB`, a small world-unit wrapper around VoxelBuilder used by the
// aircraft, vehicle and airside models (box stacks for curved shapes, lofts, decals).
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';

const ALL_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
/** faces option that keeps only the listed faces */
export function only(...keep) { const f = {}; for (const k of ALL_FACES) if (!keep.includes(k)) f[k] = false; return f; }
const qz = (v, s) => Math.round(v / s) * s;

// Run-length merge of consecutive identical slices. sliceFn(i) -> {key,...} | null; emit(a, b, slice).
function sweep(n, sliceFn, emit) {
  let cur = null, start = 0;
  for (let i = 0; i <= n; i++) {
    const s = i < n ? sliceFn(i) : null;
    if (cur && (!s || s.key !== cur.key)) { emit(start, i, cur); cur = null; }
    if (s && !cur) { cur = s; start = i; }
  }
}

/** World-unit model builder (wraps VoxelBuilder; unit = grid voxel size in world units). */
export class WB {
  constructor({ unit = 1 / 16, seed = 7 } = {}) { this.b = new VoxelBuilder({ unit, seed }); this.k = 1 / unit; }
  rand() { return this.b.rand(); }
  /** min-corner box, world units */
  box(x, y, z, w, h, d, c, mat = 'std', o) {
    if (w <= 0 || h <= 0 || d <= 0) return this;
    const k = this.k; this.b.box(x * k, y * k, z * k, w * k, h * k, d * k, c, mat, o); return this;
  }
  /** box centred on x/z */
  cb(cx, y, cz, w, h, d, c, mat, o) { return this.box(cx - w / 2, y, cz - d / 2, w, h, d, c, mat, o); }
  /** box between two corners */
  bb(x0, y0, z0, x1, y1, z1, c, mat, o) {
    return this.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), c, mat, o);
  }
  /** flat, upward-facing decal (2 triangles) with its surface at height y */
  top(x, y, z, w, d, c, mat = 'std', noise = 0) {
    return this.box(x, y - 0.001, z, w, 0.001, d, c, mat, { faces: only('py'), shade: 0, noise });
  }
  /** grid voxel at world position (snapped to the voxel grid) */
  vox(x, y, z, c, mat) { const k = this.k; this.b.set(Math.floor(x * k), Math.floor(y * k), Math.floor(z * k), c, mat); return this; }
  anchor(n, x, y, z) { const k = this.k; this.b.anchor(n, x * k, y * k, z * k); return this; }
  build(o) { return this.b.build(o); }

  /**
   * Stepped cylinder from boxes. axis 'x' | 'y' | 'z'. (cx,cy,cz) = centre of the base disc, extends +len along axis.
   * st = step size of the stepped circle.
   */
  cyl(axis, cx, cy, cz, r, len, c, mat = 'std', o = {}, st = 1 / 16) {
    const n = Math.max(1, Math.round((2 * r) / st)); const s = (2 * r) / n;
    for (let i = 0; i < n; i++) {
      const a = -r + (i + 0.5) * s;
      const w = Math.sqrt(Math.max(0, r * r - a * a)) * (o.flat ?? 1);
      const f = { ...(o.faces || {}) };
      const opt = { shade: 0, noise: 0, ...o, faces: f };
      if (axis === 'y') {
        if (a > s * 0.5) f.nz = false; else if (a < -s * 0.5) f.pz = false;
        this.box(cx - w, cy, cz - r + i * s, 2 * w, len, s, c, mat, opt);
      } else if (axis === 'x') {
        if (a > s * 0.5) f.ny = false; else if (a < -s * 0.5) f.py = false;
        this.box(cx, cy - r + i * s, cz - w, len, s, 2 * w, c, mat, opt);
      } else {
        if (a > s * 0.5) f.ny = false; else if (a < -s * 0.5) f.py = false;
        this.box(cx - w, cy - r + i * s, cz, 2 * w, s, len, c, mat, opt);
      }
    }
    return this;
  }

  /** Stepped tube along z (ring cross-section): rows on the global grid (dy). */
  ringZ(cx, cy, z0, len, rOut, rIn, c, mat = 'std', dy = 1 / 16, o = {}) {
    const r0 = Math.floor((cy - rOut) / dy), r1 = Math.floor((cy + rOut) / dy);
    const opt = { shade: 0, noise: 0, ...o };
    for (let ri = r0; ri <= r1; ri++) {
      const ym = (ri + 0.5) * dy, a = ym - cy;
      if (Math.abs(a) >= rOut) continue;
      const wo = qz(Math.sqrt(rOut * rOut - a * a), dy);
      if (wo <= 0) continue;
      const wi = Math.abs(a) < rIn ? qz(Math.sqrt(rIn * rIn - a * a), dy) : 0;
      if (wi > 0 && wi < wo) {
        this.box(cx - wo, ri * dy, z0, wo - wi, dy, len, c, mat, opt);
        this.box(cx + wi, ri * dy, z0, wo - wi, dy, len, c, mat, opt);
      } else if (wi <= 0) this.box(cx - wo, ri * dy, z0, 2 * wo, dy, len, c, mat, opt);
    }
    return this;
  }

  /**
   * Loft along Z: cross-sections are superellipses given by prof(z) -> {cy, ry, rx, n} (or null).
   * Rows sit on a global y grid (dy); widths quantised to q; identical rows are merged along z.
   * paint(yRow, z, t, prof) -> [color, mat]   (t = relative height in the section, -1..1)
   * Returns a handle with maxW(rowIndex, z0, z1) for decals.
   */
  loftZ({ z0, z1, dz = 1 / 16, dy = 1 / 16, q = dy, cx = 0, prof, paint, noise = 0 }) {
    const n = Math.max(1, Math.round((z1 - z0) / dz)); dz = (z1 - z0) / n;
    const halfW = (p, ym) => {
      const t = (ym - p.cy) / p.ry; if (Math.abs(t) >= 1) return [0, t];
      const e = p.n || 2;
      return [qz(p.rx * Math.pow(1 - Math.pow(Math.abs(t), e), 1 / e), q), t];
    };
    const runs = new Map();
    const flush = (ri, run, zEnd) => {
      const faces = run.fs > 0 ? { ny: false } : run.fs < 0 ? { py: false } : {};
      this.box(cx - run.w, ri * dy, run.start, 2 * run.w, dy, zEnd - run.start, run.color, run.mat, { noise, shade: 0, faces });
    };
    for (let i = 0; i <= n; i++) {
      const z = z0 + i * dz;
      const cur = new Map();
      if (i < n) {
        const p = prof(z + dz / 2);
        if (p && p.ry > 0 && p.rx > 0) {
          for (let ri = Math.floor((p.cy - p.ry) / dy); ri <= Math.floor((p.cy + p.ry) / dy); ri++) {
            const ym = (ri + 0.5) * dy;
            const [w, t] = halfW(p, ym);
            if (w <= 0) continue;
            const [color, mat] = paint(ym, z + dz / 2, t, p);
            const lim = dy / p.ry;
            cur.set(ri, { w, color, mat, fs: t > lim * 1.01 ? 1 : t < -lim * 1.01 ? -1 : 0 });
          }
        }
      }
      for (const [ri, run] of runs) {
        const c = cur.get(ri);
        if (!c || c.w !== run.w || c.color !== run.color || c.mat !== run.mat || c.fs !== run.fs) { flush(ri, run, z); runs.delete(ri); }
      }
      for (const [ri, c] of cur) if (!runs.has(ri)) runs.set(ri, { ...c, start: z });
    }
    return {
      dy, cx,
      maxW(ri, za, zb) {
        let m = 0;
        const ia = Math.max(0, Math.floor((za - z0) / dz)), ib = Math.min(n - 1, Math.floor((zb - z0) / dz - 1e-6));
        for (let i = ia; i <= ib; i++) { const p = prof(z0 + (i + 0.5) * dz); if (p) m = Math.max(m, halfW(p, (ri + 0.5) * dy)[0]); }
        return m;
      },
    };
  }

  /** Paint a decal onto the side (side = ±1) of a loft: risers + the upward treads in [y0,y1] x [z0,z1]. */
  sideDecal(L, side, z0, z1, y0, y1, c, mat = 'glossy', eps = 0.004) {
    const dy = L.dy;
    const r0 = Math.floor(y0 / dy + 1e-6), r1 = Math.ceil(y1 / dy - 1e-6) - 1;
    for (let ri = r0; ri <= r1; ri++) {
      const w = L.maxW(ri, z0, z1); if (w <= 0) continue;
      const ya = Math.max(y0, ri * dy), yb = Math.min(y1, (ri + 1) * dy);
      const x = side > 0 ? L.cx + w + eps : L.cx - w - eps - 0.001;
      this.box(x, ya, z0, 0.001, yb - ya, z1 - z0, c, mat, { faces: only(side > 0 ? 'px' : 'nx'), shade: 0, noise: 0 });
      const yt = (ri + 1) * dy;
      if (yt < y1 - 1e-6) {
        const wu = L.maxW(ri + 1, z0, z1);
        if (wu < w) this.box(side > 0 ? L.cx + wu : L.cx - w, yt + eps * 0.5, z0, w - wu, 0.001, z1 - z0, c, mat, { faces: only('py'), shade: 0, noise: 0 });
      }
    }
    return this;
  }

  /**
   * Lifting surface sliced along X (wings, stabilisers). le/te/yb/th: x -> value. mirror adds the −X copy.
   * tops: [(x, zf, zb) -> [zFrom, zTo, color, mat?] | null]  flat decals on the upper surface.
   */
  surfX({ xa, xb, dx = 1 / 16, le, te, yb, th, color, mat = 'glossy', mirror = true, q = 1 / 32, noise = 0.008, tops = [], shade = 0.12 }) {
    const n = Math.max(1, Math.round((xb - xa) / dx)); dx = (xb - xa) / n;
    sweep(n, (i) => {
      const xc = xa + (i + 0.5) * dx;
      const zf = qz(le(xc), q), zb = qz(te(xc), q), y = qz(yb(xc), q), t = Math.max(q, qz(th(xc), q));
      if (zf - zb <= 0) return null;
      const dec = tops.map((f) => f(xc, zf, zb)).map((d) => (d ? [qz(d[0], q), qz(d[1], q), d[2], d[3] || mat] : null));
      return { key: `${zf},${zb},${y},${t},${JSON.stringify(dec)}`, zf, zb, y, t, dec };
    }, (a, b, s) => {
      const x0 = xa + a * dx, x1 = xa + b * dx;
      for (const [u0, u1] of mirror ? [[x0, x1], [-x1, -x0]] : [[x0, x1]]) {
        this.box(u0, s.y, s.zb, u1 - u0, s.t, s.zf - s.zb, color, mat, { noise, shade });
        for (const d of s.dec) if (d && d[1] > d[0]) this.top(u0, s.y + s.t + 0.003, d[0], u1 - u0, d[1] - d[0], d[2], d[3]);
      }
    });
    return this;
  }

  /** Vertical surface sliced along Y (fins, winglets). sides: [(y, zf, zb) -> [zFrom, zTo, color, mat?] | null] */
  surfY({ ya, yb, dy = 1 / 16, le, te, xc = () => 0, th, color, mat = 'glossy', mirror = false, q = 1 / 32, noise = 0, sides = [] }) {
    const n = Math.max(1, Math.round((yb - ya) / dy)); dy = (yb - ya) / n;
    sweep(n, (i) => {
      const yc = ya + (i + 0.5) * dy;
      const zf = qz(le(yc), q), zb = qz(te(yc), q), x = qz(xc(yc), q / 2), t = Math.max(q, qz(th(yc), q / 2));
      if (zf - zb <= 0) return null;
      const dec = sides.map((f) => f(yc, zf, zb)).map((d) => (d ? [qz(d[0], q), qz(d[1], q), d[2], d[3] || mat] : null));
      return { key: `${zf},${zb},${x},${t},${JSON.stringify(dec)}`, zf, zb, x, t, dec };
    }, (a, b, s) => {
      const y0 = ya + a * dy, y1 = ya + b * dy;
      for (const sg of mirror ? [1, -1] : [1]) {
        const x = s.x * sg;
        this.box(x - s.t / 2, y0, s.zb, s.t, y1 - y0, s.zf - s.zb, color, mat, { noise, shade: 0 });
        for (const d of s.dec) {
          if (!d || d[1] <= d[0]) continue;
          const o = { shade: 0, noise: 0 };
          this.box(x + s.t / 2 + 0.003, y0, d[0], 0.001, y1 - y0, d[1] - d[0], d[2], d[3], { ...o, faces: only('px') });
          this.box(x - s.t / 2 - 0.004, y0, d[0], 0.001, y1 - y0, d[1] - d[0], d[2], d[3], { ...o, faces: only('nx') });
        }
      }
    });
    return this;
  }

  /** Wheel with its axis along X, centred at (cx, cy, cz). */
  wheel(cx, cy, cz, r, w, tire = '#1d1e21', hub = '#b4b9bf') {
    const st = r / 4.5;
    this.cyl('x', cx - w / 2, cy, cz, r, w, tire, 'std', { noise: 0 }, st);
    this.cyl('x', cx - w / 2 - 0.006, cy, cz, r * 0.56, w + 0.012, hub, 'metal', {}, st);
    this.cyl('x', cx - w / 2 - 0.01, cy, cz, r * 0.18, w + 0.02, '#5a5f66', 'metal', {}, st);
    return this;
  }
}

// =====================================================================================
// Aircraft
// =====================================================================================
const WHITE = '#f2f3f5';
const BELLY = '#c5cad1';
const WIN = '#18202a';
const LIV = '#ffffff';       // tint carrier (multiplied by the airline colour)
const LINE = '#9aa1a9';      // panel / door outlines
const WING = '#cdd1d6';
const FLAP = '#b5bac1';
const METAL = '#b9bec5';
const DMETAL = '#5c6168';
const TIRE = '#1d1e21';

function fuselageProfile(P) {
  const { zN, zT, Ln, Lt, bot, top, rx } = P;
  return (z) => {
    let yT = top, yB = bot, w = rx;
    if (z > zN - Ln) {
      const s = Math.max(0, (zN - z) / Ln);
      const e = (k) => Math.pow(Math.max(0, 1 - Math.pow(1 - s, k)), 1 / k);
      yT = P.noseTip + (top - P.noseTip) * e(P.noseKt);
      yB = P.noseTip - (P.noseTip - bot) * e(P.noseKb);
      w = rx * e(P.noseKw);
    } else if (z < zT + Lt) {
      const u = Math.max(0, (z - zT) / Lt);
      yT = P.tailTop + (top - P.tailTop) * (1 - Math.pow(1 - u, 3));
      yB = P.tailBot + (bot - P.tailBot) * (1 - Math.pow(1 - u, P.tailKb || 1.6));
      w = P.tailW + (rx - P.tailW) * (1 - Math.pow(1 - u, 2));
    }
    return { cy: (yT + yB) / 2, ry: (yT - yB) / 2, rx: w, n: 2 };
  };
}

function fuselage(W, P) {
  const R = P.res;
  const inCockpit = (z) => z < P.zN - P.cockpit[0] && z > P.zN - P.cockpit[1];
  const cy0 = (P.bot + P.top) / 2, ry0 = (P.top - P.bot) / 2;
  const L = W.loftZ({
    z0: P.zT, z1: P.zN, dz: R, dy: R, prof: fuselageProfile(P),
    paint: (y, z) => {
      const t = (y - cy0) / ry0; // absolute band height -> stripes stay level into nose / tail
      if (inCockpit(z) && y > P.cockpitY[0] - (P.zN - z) * P.cockpitY[2] && y < P.cockpitY[1]) return [WIN, 'glossy'];
      if (z < P.zT + 0.12) return [DMETAL, 'metal'];
      if (t >= P.stripe[0] && t <= P.stripe[1] && z < P.zN - P.stripeFrom && z > P.zT + P.stripeTo) return [LIV, 'tintGlossy'];
      if (P.stripe2 && t >= P.stripe2[0] && t <= P.stripe2[1] && z < P.zN - P.stripeFrom - 0.3 && z > P.zT + P.stripeTo + 0.6) return [LIV, 'tintGlossy'];
      if (t < P.bellyT) return [BELLY, 'glossy'];
      return [WHITE, 'glossy'];
    },
  });
  // cockpit window frames (vertical pillars) on the sides
  for (const s of [-1, 1]) {
    for (const f of P.pillars || []) W.sideDecal(L, s, P.zN - f - 0.025, P.zN - f + 0.025, P.pillarY[0], P.pillarY[1], '#e6e8eb', 'glossy');
  }
  // passenger windows
  const { z0, z1, pitch, w, y0, y1 } = P.win;
  const skip = (z) => [...P.doors, ...(P.skipWin || [])].some((d) => Math.abs(z - d.z) < (d.w || 0.3) / 2 + w * 0.9);
  for (let z = z0; z > z1; z -= pitch) {
    if (skip(z)) continue;
    for (const s of [-1, 1]) W.sideDecal(L, s, z - w / 2, z + w / 2, y0, y1, WIN, 'glossy');
  }
  // doors (outline + small window), both sides
  const lw = P.res * 0.5;
  const outline = (s, zc, dw, ys, dh, col = LINE) => {
    W.sideDecal(L, s, zc - dw / 2 - lw, zc - dw / 2, ys, ys + dh, col);
    W.sideDecal(L, s, zc + dw / 2, zc + dw / 2 + lw, ys, ys + dh, col);
    W.sideDecal(L, s, zc - dw / 2 - lw, zc + dw / 2 + lw, ys + dh, ys + dh + lw, col);
    W.sideDecal(L, s, zc - dw / 2 - lw, zc + dw / 2 + lw, ys - lw, ys, col);
  };
  for (const d of P.doors) for (const s of [-1, 1]) {
    outline(s, d.z, d.w, d.sill, d.h);
    W.sideDecal(L, s, d.z - w / 2, d.z + w / 2, y0, y1, WIN, 'glossy');
  }
  for (const e of P.exits || []) for (const s of [-1, 1]) outline(s, e, w * 2.2, y0 - 0.12, (y1 - y0) + 0.26);
  for (const c of P.cargoDoors) outline(1, c.z, c.w, c.y, c.h, '#8d949c');
  return L;
}

function turbofan(W, E, wingY, R) {
  const { x, y, r, zF, len } = E;
  const zc = zF - len * 0.62;
  W.ringZ(x, y, zF - 0.25 * r, 0.25 * r, r, r * 0.8, '#d7dadf', 'metal', R);
  W.cyl('z', x, y, zF - 0.36 * r, r * 0.82, 0.12 * r, '#23272d', 'std', {}, R);
  // fan blades hint: a few lighter radial bars on the fan face
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4;
    for (let i = 2; i < 6; i++) {
      const rr = (i / 6) * r * 0.78;
      W.cb(x + Math.cos(a) * rr, y + Math.sin(a) * rr - 0.02, zF - 0.24 * r + 0.002, 0.04, 0.04, 0.004, '#3c4249', 'metal', { faces: only('pz'), shade: 0 });
      W.cb(x - Math.cos(a) * rr, y - Math.sin(a) * rr - 0.02, zF - 0.24 * r + 0.002, 0.04, 0.04, 0.004, '#3c4249', 'metal', { faces: only('pz'), shade: 0 });
    }
  }
  // spinner cone
  W.loftZ({ z0: zF - 0.25 * r, z1: zF - 0.02 * r, dz: R, dy: R / 2, cx: x,
    prof: (z) => { const s = (z - (zF - 0.25 * r)) / (0.23 * r); return { cy: y, ry: 0.27 * r * Math.sqrt(Math.max(0, 1 - s * s)), rx: 0.27 * r * Math.sqrt(Math.max(0, 1 - s * s)), n: 2 }; },
    paint: () => ['#3a3f46', 'metal'] });
  // cowl (livery)
  W.loftZ({ z0: zc, z1: zF - 0.25 * r, dz: R, dy: R, cx: x,
    prof: (z) => { const s = (zF - z) / (len * 0.62); const rr = r * (1 - 0.14 * s * s); return { cy: y, ry: rr, rx: rr, n: 2 }; },
    paint: () => [LIV, 'tintGlossy'] });
  // core cowl + exhaust nozzle + plug
  W.loftZ({ z0: zF - len * 0.86, z1: zc, dz: R, dy: R, cx: x,
    prof: (z) => { const s = (zc - z) / (len * 0.24); const rr = r * (0.7 - 0.18 * s); return { cy: y, ry: rr, rx: rr, n: 2 }; },
    paint: (yy, z) => (z > zc - 0.06 ? ['#3a3e44', 'metal'] : ['#a2a8b0', 'metal']) });
  W.loftZ({ z0: zF - len, z1: zF - len * 0.86, dz: R, dy: R / 2, cx: x,
    prof: (z) => { const s = (z - (zF - len)) / (len * 0.14); const rr = r * (0.1 + 0.32 * s); return { cy: y, ry: rr, rx: rr, n: 2 }; },
    paint: () => [DMETAL, 'metal'] });
  // pylon
  const pw = Math.max(0.1, r * 0.16);
  W.bb(x - pw / 2, y + r * 0.6, zF - len * 0.95, x + pw / 2, wingY + 0.06, zF - len * 0.3, WHITE, 'glossy', { shade: 0.1 });
  W.bb(x - pw / 2 + 0.01, y + r * 0.82, zF - len * 0.3, x + pw / 2 - 0.01, y + r * 0.98, zF - len * 0.12, WHITE, 'glossy', { shade: 0.1 });
}

function gear(W, { x, z, topY, r, ww, wx, az, strut = 0.07, doors = true }) {
  const xs = x === 0 ? [0] : [x, -x];
  for (const gx of xs) {
    W.cb(gx, r * 0.9, z, strut, topY - r * 0.9, strut, METAL, 'metal', { shade: 0.1 });
    W.cb(gx, r * 1.4, z - strut * 0.9, strut * 0.6, (topY - r * 1.4) * 0.6, strut * 0.6, '#8c9299', 'metal');
    if (az.length > 1) W.cb(gx, r * 0.85, z + (az[0] + az[az.length - 1]) / 2, strut * 0.9, strut * 0.9, Math.abs(az[az.length - 1] - az[0]) + strut, '#7d838a', 'metal');
    for (const a of az) {
      const spanX = wx.length > 1 ? Math.abs(wx[1] - wx[0]) : 0.05;
      W.cb(gx, r - 0.025, z + a, spanX + ww * 0.5, 0.05, 0.05, '#6f757c', 'metal');
      for (const ox of wx) W.wheel(gx + ox, r, z + a, r, ww, TIRE);
    }
    if (doors && gx !== 0) W.cb(gx + Math.sign(gx) * (strut / 2 + 0.03), r * 1.8, z, 0.02, topY - r * 1.8, r * 1.6, WHITE, 'glossy');
  }
}

function navLights(W, tipL, tipR, tail, beacons) {
  W.cb(tipL[0], tipL[1], tipL[2], 0.09, 0.07, 0.12, '#ff2a1f', 'emissive');
  W.cb(tipR[0], tipR[1], tipR[2], 0.09, 0.07, 0.12, '#1fff6a', 'emissive');
  W.cb(tipL[0], tipL[1], tipL[3], 0.06, 0.06, 0.06, '#ffffff', 'emissive');
  W.cb(tipR[0], tipR[1], tipR[3], 0.06, 0.06, 0.06, '#ffffff', 'emissive');
  W.cb(0, tail[1], tail[2] - 0.02, 0.06, 0.06, 0.06, '#ffffff', 'emissive');
  for (const [y, z] of beacons) W.cb(0, y, z, 0.1, 0.05, 0.12, '#ff3020', 'emissive');
}

// ------------------------------------------------------------------ jets (medium / large)
function jetliner(P) {
  const W = new WB({ seed: P.seed });
  const R = P.res;
  const L = fuselage(W, P);
  const { zN, zT } = P;

  // belly fairing
  const bf = P.belly;
  W.loftZ({ z0: bf.z0, z1: bf.z1, dz: R, dy: R,
    prof: (z) => { const s = (z - (bf.z0 + bf.z1) / 2) / ((bf.z1 - bf.z0) / 2); const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.4)), 0.45); return { cy: bf.cy, ry: bf.ry * k, rx: bf.rx * (0.6 + 0.4 * k), n: 2.6 }; },
    paint: () => [BELLY, 'glossy'] });

  // wings
  const wg = P.wing;
  const flapEnd = wg.flapX[1], ailEnd = wg.ailX[1];
  W.surfX({ xa: wg.root, xb: wg.tip, dx: R, le: wg.le, te: wg.te, yb: wg.yb, th: wg.th, color: WING, mat: 'glossy',
    tops: [
      (x, zf, zb) => (x > wg.flapX[0] && x < flapEnd ? [zb, zb + (zf - zb) * 0.27, FLAP] : x >= flapEnd && x < ailEnd ? [zb, zb + (zf - zb) * 0.24, '#bcc1c7'] : null),
      (x, zf, zb) => (x > wg.flapX[0] && x < flapEnd ? [zb + (zf - zb) * 0.3, zb + (zf - zb) * 0.42, '#c2c7cd'] : null),
      (x, zf, zb) => (x > wg.flapX[0] + 0.3 && x < wg.tip - 0.2 ? [zf - (zf - zb) * 0.14, zf - (zf - zb) * 0.12, '#aeb3ba'] : null),
    ] });
  // flap track fairings under the wing
  for (const fx of wg.tracks) for (const s of [-1, 1]) {
    const zb = wg.te(fx), y = wg.yb(fx);
    W.cb(s * fx, y - 0.1, zb + 0.15, 0.08, 0.12, 0.55, WHITE, 'glossy');
  }
  if (P.winglet) {
    const wl = P.winglet, x0 = wg.tip, y0 = wg.yb(wg.tip) + wg.th(wg.tip) * 0.5, z0 = wg.le(wg.tip);
    W.surfY({ ya: y0, yb: y0 + wl.h, dy: R, mirror: true, xc: (y) => x0 - 0.04 + (y - y0) * 0.1,
      le: (y) => z0 - 0.08 - (y - y0) * wl.sweep, te: (y) => z0 - 0.08 - (y - y0) * wl.sweep - (wl.c0 + (wl.c1 - wl.c0) * ((y - y0) / wl.h)),
      th: () => 0.07, color: LIV, mat: 'tintGlossy' });
  }

  // engines
  for (const s of [-1, 1]) {
    const E = { ...P.eng, x: s * P.eng.x };
    turbofan(W, E, wg.yb(P.eng.x), R);
  }

  // horizontal stabiliser
  const hs = P.hstab;
  W.surfX({ xa: 0.05, xb: hs.tip, dx: R, le: hs.le, te: hs.te, yb: hs.yb, th: hs.th, color: WING,
    tops: [(x, zf, zb) => (x > 0.6 && x < hs.tip - 0.15 ? [zb, zb + (zf - zb) * 0.3, FLAP] : null)] });
  // vertical fin (livery)
  const fn = P.fin;
  W.surfY({ ya: fn.y0, yb: fn.y1, dy: R, le: fn.le, te: fn.te, th: fn.th, color: LIV, mat: 'tintGlossy',
    sides: [(y, zf, zb) => (y > fn.y0 + 0.35 ? [zb + (zf - zb) * 0.3, zb + (zf - zb) * 0.3 + 0.03, '#d9d9d9', 'tintGlossy'] : null)] });

  // landing gear
  gear(W, { x: 0, z: P.noseGear.z, topY: P.noseGear.top, r: P.noseGear.r, ww: P.noseGear.r * 0.6, wx: [-P.noseGear.r * 0.42, P.noseGear.r * 0.42], az: [0], strut: 0.07, doors: false });
  gear(W, { x: P.mainGear.x, z: P.mainGear.z, topY: P.mainGear.top, r: P.mainGear.r, ww: P.mainGear.r * 0.6, wx: P.mainGear.wx, az: P.mainGear.az, strut: P.mainGear.strut });

  // lights
  const tipZ = wg.le(wg.tip - 0.05);
  const tipY = wg.yb(wg.tip) + wg.th(wg.tip) * 0.5;
  navLights(W, [-wg.tip - 0.03, tipY, tipZ - 0.06, wg.te(wg.tip - 0.05) + 0.03], [wg.tip + 0.03, tipY, tipZ - 0.06, wg.te(wg.tip - 0.05) + 0.03],
    [0, P.tailTop - (P.tailTop - P.tailBot) / 2 - 0.03, zT], [[P.top + 0.0, 0.2], [P.bot - 0.05, 1.0]]);
  // logo / landing light on nose gear leg
  W.cb(0, P.noseGear.top - 0.12, P.noseGear.z + 0.06, 0.06, 0.05, 0.03, '#fff8e0', 'emissive');

  // anchors
  const d0 = P.doors[0];
  W.anchor('door', -(L.maxW(Math.floor((d0.sill + 0.05) / R), d0.z - 0.1, d0.z + 0.1) + 0.06), d0.sill, d0.z);
  const cg = P.cargoDoors[P.cargoDoors.length - 1];
  W.anchor('cargo', L.maxW(Math.floor((cg.y + 0.05) / R), cg.z - 0.1, cg.z + 0.1) + 0.06, cg.y, cg.z);
  W.anchor('nose', 0, 0, zN);
  W.anchor('noseGear', 0, 0, P.noseGear.z);
  W.anchor('tail', 0, 0, zT);
  W.anchor('engineL', -P.eng.x, P.eng.y, P.eng.zF);
  W.anchor('engineR', P.eng.x, P.eng.y, P.eng.zF);
  return W.build();
}

// A320-like, 17 x 17
const MEDIUM = {
  seed: 31, res: 1 / 16, zN: 8.5, zT: -8.5,
  bot: 0.85, top: 2.85, rx: 0.98,
  Ln: 2.6, noseTip: 1.5, noseKt: 1.55, noseKb: 2.8, noseKw: 2.0,
  Lt: 5.4, tailTop: 2.62, tailBot: 2.28, tailW: 0.12, tailKb: 1.5,
  cockpit: [0.55, 1.22], cockpitY: [2.06, 2.36, 0.08], pillars: [0.8, 1.0], pillarY: [1.9, 2.4],
  stripe: [-0.34, -0.2], stripe2: [-0.15, -0.1], stripeFrom: 1.2, stripeTo: 0.9, bellyT: -0.64,
  win: { z0: 5.2, z1: -3.7, pitch: 0.25, w: 0.11, y0: 1.95, y1: 2.14 },
  doors: [{ z: 5.62, w: 0.42, sill: 1.55, h: 0.95 }, { z: -3.98, w: 0.42, sill: 1.55, h: 0.95 }],
  exits: [0.82, 0.32],
  skipWin: [{ z: 0.82, w: 0.3 }, { z: 0.32, w: 0.3 }],
  cargoDoors: [{ z: 3.6, w: 0.8, y: 1.0, h: 0.62 }, { z: -2.5, w: 0.8, y: 1.0, h: 0.62 }],
  belly: { z0: -2.4, z1: 2.6, cy: 1.08, ry: 0.36, rx: 0.9 },
  wing: {
    root: 0.3, tip: 8.42,
    le: (x) => 1.6 - 0.51 * (x - 0.5),
    te: (x) => (x < 3.2 ? -1.6 - 0.12 * (x - 0.5) : -1.924 - 0.2615 * (x - 3.2)),
    yb: (x) => 1.08 + 0.095 * Math.max(0, x - 0.5),
    th: (x) => 0.3 - 0.027 * Math.max(0, x - 0.5),
    flapX: [0.9, 6.3], ailX: [6.3, 7.8], tracks: [2.1, 3.7, 5.0, 6.1],
  },
  winglet: { h: 0.95, sweep: 0.75, c0: 0.72, c1: 0.28 },
  eng: { x: 2.95, y: 0.82, r: 0.52, zF: 2.35, len: 2.4 },
  hstab: {
    tip: 3.15,
    le: (x) => -6.0 - 0.58 * x, te: (x) => -7.75 - 0.18 * x,
    yb: (x) => 2.28 + 0.1 * x, th: (x) => 0.15 - 0.03 * x,
  },
  fin: {
    y0: 2.6, y1: 5.65,
    le: (y) => { const r = y - 2.6; return -4.95 - 0.72 * r + Math.max(0, 0.45 - r) * 2.2; },
    te: (y) => -7.85 - 0.08 * (y - 2.6),
    th: (y) => 0.2 - 0.03 * (y - 2.6),
  },
  noseGear: { z: 7.0, top: 1.25, r: 0.17 },
  mainGear: { x: 1.9, z: -0.95, top: 1.25, r: 0.29, wx: [-0.17, 0.17], az: [0], strut: 0.09 },
};

// 777/A350-like, 25 x 25
const LARGE = {
  seed: 57, res: 1 / 12, zN: 12.5, zT: -12.5,
  bot: 0.95, top: 3.95, rx: 1.45,
  Ln: 3.7, noseTip: 2.05, noseKt: 1.6, noseKb: 2.7, noseKw: 2.1,
  Lt: 7.6, tailTop: 3.62, tailBot: 3.12, tailW: 0.16, tailKb: 1.45,
  cockpit: [0.8, 1.7], cockpitY: [2.78, 3.18, 0.1], pillars: [1.12, 1.4], pillarY: [2.6, 3.2],
  stripe: [-0.36, -0.22], stripe2: null, stripeFrom: 1.6, stripeTo: 1.2, bellyT: -0.62,
  win: { z0: 8.4, z1: -5.4, pitch: 0.3, w: 0.14, y0: 2.5, y1: 2.75 },
  doors: [{ z: 8.95, w: 0.52, sill: 1.98, h: 1.05 }, { z: 3.3, w: 0.52, sill: 1.98, h: 1.05 }, { z: -2.9, w: 0.52, sill: 1.98, h: 1.05 }, { z: -6.0, w: 0.52, sill: 1.98, h: 1.05 }],
  exits: [],
  cargoDoors: [{ z: 6.2, w: 1.2, y: 1.15, h: 0.85 }, { z: -4.2, w: 1.2, y: 1.15, h: 0.85 }],
  belly: { z0: -3.6, z1: 4.0, cy: 1.25, ry: 0.5, rx: 1.35 },
  wing: {
    root: 0.4, tip: 12.45,
    le: (x) => (x <= 10.6 ? 2.6 - 0.615 * (x - 0.7) : -3.49 - 1.25 * (x - 10.6)),
    te: (x) => (x < 4.2 ? -2.4 - 0.1 * (x - 0.7) : x <= 10.6 ? -2.75 - 0.334 * (x - 4.2) : -4.89 - 0.82 * (x - 10.6)),
    yb: (x) => 1.28 + 0.1 * Math.max(0, x - 0.7),
    th: (x) => 0.44 - 0.03 * Math.max(0, x - 0.7),
    flapX: [1.3, 9.0], ailX: [9.0, 10.8], tracks: [2.6, 4.6, 6.4, 8.0, 9.6],
  },
  winglet: null,
  eng: { x: 4.6, y: 1.2, r: 0.9, zF: 3.25, len: 3.5 },
  hstab: {
    tip: 4.5,
    le: (x) => -8.9 - 0.66 * x, te: (x) => -11.5 - 0.22 * x,
    yb: (x) => 3.2 + 0.1 * x, th: (x) => 0.22 - 0.035 * x,
  },
  fin: {
    y0: 3.7, y1: 8.15,
    le: (y) => { const r = y - 3.7; return -7.2 - 0.78 * r + Math.max(0, 0.6 - r) * 2.2; },
    te: (y) => -11.3 - 0.12 * (y - 3.7),
    th: (y) => 0.28 - 0.035 * (y - 3.7),
  },
  noseGear: { z: 10.3, top: 1.4, r: 0.22 },
  mainGear: { x: 2.2, z: -1.75, top: 1.42, r: 0.33, wx: [-0.2, 0.2], az: [-0.72, 0, 0.72], strut: 0.13 },
};

// ------------------------------------------------------------------ regional turboprop
function turboprop() {
  const P = {
    seed: 13, res: 1 / 16, zN: 5.5, zT: -5.5,
    bot: 0.42, top: 1.74, rx: 0.64,
    Ln: 1.75, noseTip: 0.92, noseKt: 1.5, noseKb: 2.4, noseKw: 1.9,
    Lt: 3.7, tailTop: 1.62, tailBot: 1.32, tailW: 0.09, tailKb: 1.35,
    cockpit: [0.4, 0.88], cockpitY: [1.22, 1.46, 0.1], pillars: [0.55, 0.71], pillarY: [1.1, 1.5],
    stripe: [-0.3, -0.16], stripe2: null, stripeFrom: 0.95, stripeTo: 0.8, bellyT: -0.66,
    win: { z0: 3.2, z1: -2.3, pitch: 0.21, w: 0.1, y0: 1.18, y1: 1.34 },
    doors: [{ z: 3.6, w: 0.38, sill: 0.76, h: 0.8 }, { z: -2.65, w: 0.38, sill: 0.76, h: 0.8 }],
    exits: [],
    cargoDoors: [{ z: -2.0, w: 0.6, y: 0.62, h: 0.5 }],
  };
  const W = new WB({ seed: P.seed });
  const R = P.res;
  const L = fuselage(W, P);
  const { zN, zT } = P;

  // wing-root fairing on top of the fuselage
  W.loftZ({ z0: -0.75, z1: 1.45, dz: R, dy: R,
    prof: (z) => { const s = (z - 0.35) / 1.1; const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.2)), 0.5); return { cy: 1.68, ry: 0.2 * k, rx: 0.5 * (0.5 + 0.5 * k), n: 2.4 }; },
    paint: () => [WHITE, 'glossy'] });
  // main gear sponsons
  for (const s of [-1, 1]) {
    W.loftZ({ z0: -1.25, z1: 0.6, dz: R, dy: R, cx: s * 0.6,
      prof: (z) => { const u = (z + 0.32) / 0.93; const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.5)), 0.5); return { cy: 0.56, ry: 0.22 * k, rx: 0.2 * (0.4 + 0.6 * k), n: 2.5 }; },
      paint: (y) => [y < 0.45 ? BELLY : WHITE, 'glossy'] });
  }

  // high wing
  const le = (x) => 0.98 - 0.02 * x;
  const te = (x) => le(x) - (x < 2.7 ? 1.18 : 1.18 - (x - 2.7) * 0.16);
  const yb = (x) => 1.7 + 0.012 * x;
  const th = (x) => 0.2 - 0.016 * x;
  W.surfX({ xa: 0, xb: 6.0, dx: R, le, te, yb, th, color: WING,
    tops: [
      (x, zf, zb) => (x > 0.7 && x < 4.4 ? [zb, zb + (zf - zb) * 0.28, FLAP] : x >= 4.4 && x < 5.6 ? [zb, zb + (zf - zb) * 0.25, '#bcc1c7'] : null),
      (x, zf, zb) => (x > 0.6 ? [zf - 0.06, zf - 0.035, '#aab0b7'] : null),
    ] });

  // engines: nacelles under the wing with 6-blade propellers
  const ex = 2.05, ey = 1.5;
  for (const s of [-1, 1]) {
    const cx = s * ex;
    const zf = le(ex) + 1.02, zr = te(ex) - 0.85;
    W.loftZ({ z0: zr, z1: zf, dz: R, dy: R, cx,
      prof: (z) => {
        const f = (zf - z) / 0.5, b = (z - zr) / 1.2;
        let k = 1;
        if (f < 1) k = Math.sqrt(Math.max(0, 1 - (1 - f) * (1 - f))) * 0.75 + 0.25;
        if (b < 1) k = Math.min(k, 0.25 + 0.75 * Math.sqrt(Math.max(0, b)));
        const cyy = z < zr + 1.2 ? ey + 0.12 * (1 - b) : ey;
        return { cy: cyy, ry: 0.36 * k, rx: 0.27 * k, n: 2.4 };
      },
      paint: (y, z) => (z > zf - 0.12 && y < ey - 0.05 ? ['#2a2e33', 'std'] : [LIV, 'tintGlossy']) });
    // intake lip / exhaust
    W.cb(cx, ey - 0.33, zf - 0.17, 0.26, 0.1, 0.14, '#2a2e33', 'std');
    W.cb(cx + s * 0.25, ey + 0.05, zf - 0.75, 0.06, 0.14, 0.22, '#3d4248', 'metal');
    // spinner
    W.loftZ({ z0: zf - 0.02, z1: zf + 0.38, dz: R / 2, dy: R / 2, cx,
      prof: (z) => { const u = (z - (zf - 0.02)) / 0.4; const rr = 0.17 * Math.sqrt(Math.max(0, 1 - u * u)); return { cy: ey, ry: rr, rx: rr, n: 2 }; },
      paint: () => [WHITE, 'glossy'] });
    // 6 blades in the plane z = zf + 0.08 (stepped along their direction)
    const bz = zf + 0.06;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 12 + (s > 0 ? 0 : Math.PI / 6);
      for (let i = 0; i < 12; i++) {
        const rr = 0.16 + i * 0.068;
        const bw = 0.085 - i * 0.0035;
        const col = i >= 11 ? '#d8d8d8' : '#24272b';
        W.cb(cx + Math.cos(a) * rr, ey + Math.sin(a) * rr - bw / 2, bz, bw, bw, 0.035, col, 'std', { shade: 0, noise: 0 });
      }
    }
    // faint propeller disc
    W.cyl('z', cx, ey, bz - 0.06, 0.94, 0.01, '#8a939c', 'glass', {}, 1 / 12);
  }

  // T-tail
  const fy0 = 1.6, fy1 = 3.22;
  W.surfY({ ya: fy0, yb: fy1, dy: R, color: LIV, mat: 'tintGlossy',
    le: (y) => { const r = y - fy0; return -2.85 - 0.62 * r + Math.max(0, 0.5 - r) * 2.4; },
    te: (y) => -4.62 - 0.22 * (y - fy0),
    th: (y) => 0.17 - 0.03 * (y - fy0),
    sides: [(y, zf, zb) => (y > fy0 + 0.3 ? [zb + (zf - zb) * 0.32, zb + (zf - zb) * 0.32 + 0.03, '#d9d9d9', 'tintGlossy'] : null)] });
  W.surfX({ xa: 0.0, xb: 2.05, dx: R, color: WING,
    le: (x) => -3.86 - 0.12 * x, te: (x) => -4.92 - 0.05 * x + 0.12 * Math.min(1, x / 2) * 0,
    yb: () => 3.18, th: (x) => 0.1 - 0.02 * x,
    tops: [(x, zf, zb) => (x > 0.15 && x < 1.9 ? [zb, zb + (zf - zb) * 0.32, FLAP] : null)] });
  // fin-tip bullet fairing
  W.loftZ({ z0: -5.1, z1: -3.7, dz: R, dy: R / 2,
    prof: (z) => { const u = (z + 4.4) / 0.7; const k = Math.sqrt(Math.max(0, 1 - u * u)); return { cy: 3.25, ry: 0.09 * k, rx: 0.08 * k, n: 2 }; },
    paint: () => [LIV, 'tintGlossy'] });

  // gear
  gear(W, { x: 0, z: zN - 0.95, topY: 0.6, r: 0.12, ww: 0.08, wx: [-0.06, 0.06], az: [0], strut: 0.05, doors: false });
  for (const s of [-1, 1]) {
    for (const az of [-0.15, -0.55]) {
      W.wheel(s * 0.62, 0.19, az, 0.19, 0.11, TIRE);
      W.cb(s * 0.62, 0.17, az, 0.12, 0.05, 0.05, '#6f757c', 'metal');
    }
    W.cb(s * 0.62, 0.2, -0.35, 0.05, 0.25, 0.08, METAL, 'metal');
  }

  // lights
  const tipZ = le(5.95);
  navLights(W, [-6.03, 1.8, tipZ - 0.06, te(5.95) + 0.03], [6.03, 1.8, tipZ - 0.06, te(5.95) + 0.03], [0, 1.45, zT], [[P.top + 0.18, -0.9], [P.bot - 0.05, 0.4]]);

  const d0 = P.doors[0];
  W.anchor('door', -(L.maxW(Math.floor((d0.sill + 0.05) / R), d0.z - 0.1, d0.z + 0.1) + 0.06), d0.sill, d0.z);
  const cg = P.cargoDoors[0];
  W.anchor('cargo', L.maxW(Math.floor((cg.y + 0.05) / R), cg.z - 0.1, cg.z + 0.1) + 0.06, cg.y, cg.z);
  W.anchor('nose', 0, 0, zN);
  W.anchor('noseGear', 0, 0, zN - 0.95);
  W.anchor('tail', 0, 0, zT);
  W.anchor('engineL', -ex, ey, le(ex) + 1.4);
  W.anchor('engineR', ex, ey, le(ex) + 1.4);
  return W.build();
}

defineModel('aircraft_small', turboprop);
defineModel('aircraft_medium', () => jetliner(MEDIUM));
defineModel('aircraft_large', () => jetliner(LARGE));
