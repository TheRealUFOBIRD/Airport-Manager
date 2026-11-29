// Floor chunks (merged per material, world-space UVs, slight height per class) and
// paint markings: runway edge/centre lines, piano keys, numbers, aiming points;
// taxiway yellow centrelines + edge lines; road lane dashes + edge lines.
import * as THREE from 'three';
import { FLOORS } from '../core/catalog.js';
import { MAP_SIZE } from '../core/constants.js';
import { getTextures, textTexture } from './textures.js';
import { GeoBuilder, BuilderSet } from './util.js';

export const FLOOR_H = { interior: 0.03, exterior: 0.02, road: 0.008, parking: 0.008, apron: 0.01, taxiway: 0.01, runway: 0.01, grass: 0 };
const N = MAP_SIZE;

const TEX_KEY = { sidewalk: 'sidewalk', tile: 'tile', marble: 'marble', carpet: 'carpet', vinyl: 'vinyl', road: 'road', parking: 'parking', apron: 'apron', taxiway: 'taxiway', runway: 'runway' };
const ROUGH = { sidewalk: 0.92, tile: 0.38, marble: 0.16, carpet: 1.0, vinyl: 0.6, road: 0.9, parking: 0.9, apron: 0.88, taxiway: 0.88, runway: 0.86 };

/** Floor materials indexed by floor id. Interior floors get a warm emissive "indoor lighting" at night. */
export function createFloorMaterials() {
  const tex = getTextures();
  const mats = [];
  for (const f of FLOORS) {
    if (!f) { mats.push(null); continue; }
    const map = tex[TEX_KEY[f.key]] || tex.sidewalk;
    const m = new THREE.MeshStandardMaterial({
      map, roughness: ROUGH[f.key] ?? 0.85, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      envMapIntensity: f.key === 'marble' || f.key === 'tile' ? 1.0 : 0.6,
    });
    if (f.cls === 'interior') {
      m.emissive = new THREE.Color('#ffd9a8');
      m.emissiveMap = map;
      m.emissiveIntensity = 0;
      m.userData.interior = true;
    }
    m.name = 'floor_' + f.key;
    mats.push(m);
  }
  return mats;
}

export function floorHeightAt(world, x, y) {
  if (!world || x < 0 || y < 0 || x >= N || y >= N) return 0;
  const f = FLOORS[world.floor[y * N + x]];
  return f ? FLOOR_H[f.cls] ?? 0 : 0;
}

const WHITE = new THREE.Color(1, 1, 1);

/** Build floor meshes for chunk [x0,x0+S)x[y0,y0+S). Returns array of meshes. */
export function buildFloorChunk(world, x0, y0, S, mats) {
  const set = new BuilderSet();
  const fl = world.floor;
  const H = (x, y) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return 0;
    const f = FLOORS[fl[y * N + x]];
    return f ? FLOOR_H[f.cls] : 0;
  };
  for (let y = y0; y < y0 + S; y++) for (let x = x0; x < x0 + S; x++) {
    let id = fl[y * N + x];
    if (!id) {
      // wall standing on bare ground: borrow a neighbouring floor (prefer interior) so no grass shows beside the wall
      if (!world.wall[y * N + x]) continue;
      let best = 0, bestScore = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nid = fl[ny * N + nx];
        if (!nid) continue;
        const sc = FLOORS[nid].cls === 'interior' ? 3 : FLOORS[nid].cls === 'exterior' ? 2 : 1;
        if (sc > bestScore) { bestScore = sc; best = nid; }
      }
      if (!best) continue;
      id = best;
    }
    const f = FLOORS[id];
    const h = FLOOR_H[f.cls];
    const b = set.get(id);
    b.quad([x, h, y + 1], [x + 1, h, y + 1], [x + 1, h, y], [x, h, y], WHITE, null, [0, 1, 0]);
    // skirts toward lower neighbours
    let hn = H(x, y - 1); if (hn < h) b.quad([x + 1, hn, y], [x, hn, y], [x, h, y], [x + 1, h, y], WHITE, null, [0, 0, -1]);
    hn = H(x, y + 1); if (hn < h) b.quad([x, hn, y + 1], [x + 1, hn, y + 1], [x + 1, h, y + 1], [x, h, y + 1], WHITE, null, [0, 0, 1]);
    hn = H(x - 1, y); if (hn < h) b.quad([x, hn, y], [x, hn, y + 1], [x, h, y + 1], [x, h, y], WHITE, null, [-1, 0, 0]);
    hn = H(x + 1, y); if (hn < h) b.quad([x + 1, hn, y + 1], [x + 1, hn, y], [x + 1, h, y], [x + 1, h, y + 1], WHITE, null, [1, 0, 0]);
  }
  const out = [];
  for (const [id, b] of set.map) {
    const m = new THREE.Mesh(b.toGeometry(), mats[id]);
    m.receiveShadow = true;
    m.name = 'floor_' + FLOORS[id].key;
    out.push(m);
  }
  const lm = buildLineMarkings(world, x0, y0, S);
  if (lm) out.push(lm);
  return out;
}

// ------------------------------------------------------------------ markings
const CLS_CODE = { grass: 0, exterior: 1, interior: 2, road: 3, parking: 4, apron: 5, taxiway: 6, runway: 7 };

let markMat = null, numMats = new Map();
function getMarkMat() {
  if (!markMat) markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
  return markMat;
}
function numberMat(text) {
  if (numMats.has(text)) return numMats.get(text);
  const t = textTexture(text, { w: 256, h: 256, font: 'bold 190px "Arial Narrow", Arial, sans-serif', color: '#ecece6' });
  const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
  numMats.set(text, m);
  return m;
}

const MW = new THREE.Color('#e6e6df'), MY = new THREE.Color('#e3b02e');

const CLS_BY_ID = FLOORS.map((f) => (f ? CLS_CODE[f.cls] : 0));
const RUN_CAP = 48;

/** Road (white) and taxiway (yellow) centre/edge lines for tiles of one chunk. Run lengths are scanned
 *  locally (capped), so no full-map passes are needed. Returns a Mesh or null. */
export function buildLineMarkings(world, x0, y0, S) {
  const fl = world.floor;
  const C = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : CLS_BY_ID[fl[y * N + x]];
  const b = new GeoBuilder();
  const Y = { 6: FLOOR_H.taxiway + 0.001, 3: FLOOR_H.road + 0.001 };
  const rect = (ax, az, bx, bz, col, y) => b.quad([ax, y, bz], [bx, y, bz], [bx, y, az], [ax, y, az], col, null, [0, 1, 0]);
  for (let y = y0; y < y0 + S; y++) for (let x = x0; x < x0 + S; x++) {
    const c = CLS_BY_ID[fl[y * N + x]];
    if (c !== 6 && c !== 3) continue;
    let l = 0; while (l < RUN_CAP && C(x - l - 1, y) === c) l++;
    let r = 0; while (r < RUN_CAP && C(x + r + 1, y) === c) r++;
    let u = 0; while (u < RUN_CAP && C(x, y - u - 1) === c) u++;
    let d = 0; while (d < RUN_CAP && C(x, y + d + 1) === c) d++;
    const hLen = l + r + 1, vLen = u + d + 1;
    const yy = Y[c];
    const col = c === 6 ? MY : MW;
    const lw = c === 6 ? 0.075 : 0.05;
    const alongX = hLen >= vLen;
    const width = alongX ? vLen : hLen;
    const start = alongX ? y - u : x - l;
    const centre = start + width / 2;
    const p = alongX ? y : x;
    if (centre >= p && centre < p + 1 && (c === 6 || width >= 2) && width < RUN_CAP) {
      if (c === 6) {
        if (alongX) rect(x, centre - lw, x + 1, centre + lw, col, yy); else rect(centre - lw, y, centre + lw, y + 1, col, yy);
      } else if (((alongX ? x : y) & 1) === 0) {
        if (alongX) rect(x + 0.2, centre - lw, x + 0.8, centre + lw, col, yy); else rect(centre - lw, y + 0.2, centre + lw, y + 0.8, col, yy);
      }
    }
    const isEdge = c === 6 ? (n) => n !== 6 && n !== 7 && n !== 5 : (n) => n !== 3 && n !== 4;
    const ins = c === 6 ? 0.12 : 0.1, ew = c === 6 ? 0.04 : 0.035;
    if (isEdge(C(x, y - 1))) rect(x, y + ins - ew, x + 1, y + ins + ew, col, yy);
    if (isEdge(C(x, y + 1))) rect(x, y + 1 - ins - ew, x + 1, y + 1 - ins + ew, col, yy);
    if (isEdge(C(x - 1, y))) rect(x + ins - ew, y, x + ins + ew, y + 1, col, yy);
    if (isEdge(C(x + 1, y))) rect(x + 1 - ins - ew, y, x + 1 - ins + ew, y + 1, col, yy);
  }
  if (b.empty) return null;
  const m = new THREE.Mesh(b.toGeometry(), getMarkMat());
  m.receiveShadow = true; m.name = "line_markings";
  return m;
}

/** Runway markings (global; only runway tiles are visited). */
export function buildMarkings(world) {
  const meshes = [];
  const fl = world.floor;
  const C = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : CLS_BY_ID[fl[y * N + x]];
  const b = new GeoBuilder();
  const Y = { 7: FLOOR_H.runway + 0.001 };
  const rect = (ax, az, bx, bz, col, y) => b.quad([ax, y, bz], [bx, y, bz], [bx, y, az], [ax, y, az], col, null, [0, 1, 0]);
  const rwIds = new Set(); FLOORS.forEach((f) => { if (f && f.cls === "runway") rwIds.add(f.id); });
  const seen = new Uint8Array(N * N);
  const isRw = (x, y) => C(x, y) === 7;
  for (let i = 0; i < N * N; i++) {
    if (!rwIds.has(fl[i]) || seen[i]) continue;
    let x0 = N, y0 = N, x1 = -1, y1 = -1;
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(); const x = k % N, y = (k / N) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nk = ny * N + nx;
        if (!seen[nk] && rwIds.has(fl[nk])) { seen[nk] = 1; stack.push(nk); }
      }
    }
    addRunway(x0, y0, x1, y1);
  }

  function addRunway(x0, y0, x1, y1) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const alongX = w >= h;
    const L = alongX ? w : h, W = alongX ? h : w;
    if (W < 2 || L < 8) return;
    const yy = Y[7];
    // local frame: a = along (from a0 to a0+L), c = across (from c0 to c0+W)
    const a0 = alongX ? x0 : y0, c0 = alongX ? y0 : x0;
    const tileOk = (a, c) => (alongX ? isRw(Math.floor(a), Math.floor(c)) : isRw(Math.floor(c), Math.floor(a)));
    const mark = (aa0, cc0, aa1, cc1, col = MW) => {
      // only draw if the corners lie on runway tiles (handles irregular shapes)
      const e = 0.001;
      if (!tileOk(aa0 + e, cc0 + e) || !tileOk(aa1 - e, cc1 - e) || !tileOk(aa0 + e, cc1 - e) || !tileOk(aa1 - e, cc0 + e)) return;
      if (alongX) rect(aa0, cc0, aa1, cc1, col, yy); else rect(cc0, aa0, cc1, aa1, col, yy);
    };
    const cm = c0 + W / 2;
    const s = Math.min(1, W / 6); // scale with width
    // edge lines
    for (let a = a0 + 0.3; a < a0 + L - 0.3; a += 1) {
      const e = Math.min(a + 1, a0 + L - 0.3);
      mark(a, c0 + 0.18, e, c0 + 0.3); mark(a, c0 + W - 0.3, e, c0 + W - 0.18);
    }
    // thresholds (piano keys) at both ends
    const keyLen = 2.4 * Math.max(0.6, s);
    const usable = W - 0.9;
    const half = usable / 2 - 0.35 * s;
    const sw = 0.17 * Math.max(0.7, s), gap = sw;
    const perSide = Math.max(1, Math.floor(half / (sw + gap)));
    const keys = (aStart) => {
      for (let i = 0; i < perSide; i++) {
        const o = 0.45 + i * (sw + gap);
        mark(aStart, c0 + o, aStart + keyLen, c0 + o + sw);
        mark(aStart, c0 + W - o - sw, aStart + keyLen, c0 + W - o);
      }
      // threshold bar
    };
    keys(a0 + 0.6);
    keys(a0 + L - 0.6 - keyLen);
    // threshold bars across the full width
    mark(a0 + 0.25, c0 + 0.3, a0 + 0.45, c0 + W - 0.3);
    mark(a0 + L - 0.45, c0 + 0.3, a0 + L - 0.25, c0 + W - 0.3);
    // numbers
    const numLen = 2.8 * Math.max(0.6, s), numW = Math.min(W * 0.55, 2.4);
    const nA = a0 + 0.6 + keyLen + 0.7, nB = a0 + L - 0.6 - keyLen - 0.7 - numLen;
    const numbers = alongX ? ['09', '27'] : ['18', '36'];
    const gap2 = nB - (nA + numLen);
    if (gap2 > 2) {
      addNumber(numbers[0], alongX, nA, cm, numLen, numW, +1);
      addNumber(numbers[1], alongX, nB, cm, numLen, numW, -1);
    }
    // centreline dashes
    const cl0 = nA + numLen + 1.2, cl1 = nB - 1.2;
    const cw = 0.09 * Math.max(0.8, s);
    for (let a = cl0; a + 2.4 <= cl1; a += 4) mark(a, cm - cw, a + 2.4, cm + cw);
    // aiming points (long runways)
    if (L >= 40 && W >= 4) {
      const off = Math.max(cl0 + 2, a0 + L * 0.17);
      const ap = (a) => { mark(a, cm - W * 0.3, a + 3.2, cm - W * 0.3 + 0.42 * s); mark(a, cm + W * 0.3 - 0.42 * s, a + 3.2, cm + W * 0.3); };
      ap(off); ap(a0 + L - (off - a0) - 3.2);
    }
  }

  function addNumber(text, alongX, aStart, cm, len, wid, dir) {
    // text "up" points along the landing direction (dir = +1 -> +a)
    const fa = dir, y = Y[7] + 0.0005;
    const ac = aStart + len / 2;
    const center = alongX ? [ac, cm] : [cm, ac];
    const f = alongX ? [fa, 0] : [0, fa];
    const r = [-f[1], f[0]]; // right = f x up  -> (-fz, fx)
    const hl = len / 2, hw = wid / 2;
    const P = (sa, sr) => [center[0] + f[0] * hl * sa + r[0] * hw * sr, y, center[1] + f[1] * hl * sa + r[1] * hw * sr];
    const BL = P(-1, -1), BR = P(-1, 1), TR = P(1, 1), TL = P(1, -1);
    const g = new THREE.BufferGeometry();
    // orientation: ensure the face points up
    const ux = BR[0] - BL[0], uz = BR[2] - BL[2], vx = TR[0] - BL[0], vz = TR[2] - BL[2];
    const ny = uz * vx - ux * vz;
    const pos = [...BL, ...BR, ...TR, ...TL];
    const uv = [0, 0, 1, 0, 1, 1, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ny > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    const m = new THREE.Mesh(g, numberMat(text));
    m.receiveShadow = true; m.name = 'runway_number_' + text;
    meshes.push(m);
  }

  if (!b.empty) {
    const m = new THREE.Mesh(b.toGeometry(), getMarkMat());
    m.receiveShadow = true; m.name = 'markings';
    meshes.push(m);
  }
  return meshes;
}
