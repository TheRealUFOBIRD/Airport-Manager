// Procedural canvas textures (generated once, tileable, repeat-wrapped, mipmapped).
// Every texture records `userData.worldSize` = world units covered by one repeat; materials set
// texture.repeat = 1/worldSize so meshes can use plain world-space UVs.
import * as THREE from 'three';
import { fbmTile, hash2, valueNoise, clamp, mulberry32 } from './util.js';

let ANISO = 4;
let TEX = null;

export function setAnisotropy(a) { ANISO = a; if (TEX) for (const t of Object.values(TEX)) { t.anisotropy = a; t.needsUpdate = true; } }

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function finish(canvas, worldSize, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO;
  t.userData.worldSize = worldSize;
  t.repeat.set(1 / worldSize, 1 / worldSize);
  return t;
}

/** Fill pixels: fn(u, v, px, py, out[4]) with 0..255 channel values. */
function pixels(ctx, size, fn) {
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const out = [0, 0, 0, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    out[3] = 255;
    fn(x / size, y / size, x, y, out);
    const i = (y * size + x) * 4;
    d[i] = clamp(out[0], 0, 255); d[i + 1] = clamp(out[1], 0, 255); d[i + 2] = clamp(out[2], 0, 255); d[i + 3] = clamp(out[3], 0, 255);
  }
  ctx.putImageData(img, 0, 0);
}

const rgb = (hex) => { const c = parseInt(hex.slice(1), 16); return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; };

// ------------------------------------------------------------------ generators
function grass() {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  const dark = [64, 82, 42], light = [102, 120, 64], dry = [134, 130, 80];
  pixels(ctx, S, (u, v, px, py, o) => {
    const n1 = fbmTile(u, v, 4, 5, 11);
    const n2 = valueNoise(px * 0.5, py * 0.5, 7, S / 2);
    const blade = hash2(px, py, 3);
    let t = clamp(0.36 + n1 * 0.3 + (n2 - 0.5) * 0.4 + (blade - 0.5) * 0.35, 0, 1);
    let r = dark[0] + (light[0] - dark[0]) * t, g = dark[1] + (light[1] - dark[1]) * t, b = dark[2] + (light[2] - dark[2]) * t;
    const dd = clamp((fbmTile(u, v, 3, 4, 99) - 0.6) * 2.5, 0, 0.3);
    r += (dry[0] - r) * dd; g += (dry[1] - g) * dd; b += (dry[2] - b) * dd;
    if (blade > 0.985) { r += 22; g += 26; b += 10; }
    o[0] = r; o[1] = g; o[2] = b;
  });
  return finish(c, 8);
}

function macro() {
  const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
  pixels(ctx, S, (u, v, px, py, o) => {
    const a = fbmTile(u, v, 3, 5, 5);
    const b = fbmTile(u, v, 5, 3, 55);
    o[0] = a * 255; o[1] = b * 255; o[2] = 128;
  });
  return finish(c, 90, false);
}

/** Rectangular slabs with grout. cells = slabs per side. */
function slabs(S, cells, base, grout, groutPx, worldSize, { tone = 0.04, noise = 8, speckle = 0, seed = 1, stains = 0, edge = 0.0 } = {}) {
  const c = makeCanvas(S), ctx = c.getContext('2d');
  const cs = S / cells;
  pixels(ctx, S, (u, v, px, py, o) => {
    const cx = Math.floor(px / cs), cy = Math.floor(py / cs);
    const lx = px - cx * cs, ly = py - cy * cs;
    const g2 = groutPx / 2;
    const inGrout = lx < g2 || ly < g2 || lx >= cs - g2 || ly >= cs - g2;
    if (inGrout) {
      const n = (hash2(px, py, seed + 5) - 0.5) * 10;
      o[0] = grout[0] + n; o[1] = grout[1] + n; o[2] = grout[2] + n; return;
    }
    const k = 1 + (hash2(cx, cy, seed) - 0.5) * 2 * tone;
    const n = (hash2(px, py, seed + 1) - 0.5) * noise + (fbmTile(u, v, 8, 3, seed + 2) - 0.5) * noise * 1.5;
    let r = base[0] * k + n, g = base[1] * k + n, b = base[2] * k + n;
    if (speckle && hash2(px, py, seed + 3) > 1 - speckle) { const s = hash2(px, py, seed + 4) > 0.5 ? 18 : -18; r += s; g += s; b += s; }
    if (edge) { const e = Math.min(lx - g2, ly - g2, cs - g2 - lx, cs - g2 - ly); if (e < 3) { const f = (3 - e) * edge; r -= f; g -= f; b -= f; } }
    if (stains) { const st = fbmTile(u, v, 6, 4, seed + 9); if (st > 1 - stains) { const f = (st - (1 - stains)) / stains; r *= 1 - f * 0.35; g *= 1 - f * 0.35; b *= 1 - f * 0.33; } }
    o[0] = r; o[1] = g; o[2] = b;
  });
  return finish(c, worldSize);
}

function marble() {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  const base = [226, 223, 218], vein = [160, 158, 156];
  const cs = S / 4;
  pixels(ctx, S, (u, v, px, py, o) => {
    const w = fbmTile(u, v, 4, 5, 21);
    const s = Math.abs(Math.sin((u * 3 + v * 2 + w * 3.2) * Math.PI * 2));
    let k = Math.pow(1 - s, 28) * 0.8 + Math.pow(1 - Math.abs(Math.sin((u * 5 - v * 3 + w * 6) * Math.PI * 2)), 60) * 0.45 + (fbmTile(u, v, 16, 3, 23) - 0.5) * 0.12;
    k = clamp(k, 0, 1);
    const cx = Math.floor(px / cs), cy = Math.floor(py / cs);
    const tone = 1 + (hash2(cx, cy, 77) - 0.5) * 0.04;
    const n = (hash2(px, py, 22) - 0.5) * 4;
    let r = (base[0] + (vein[0] - base[0]) * k) * tone + n, g = (base[1] + (vein[1] - base[1]) * k) * tone + n, b = (base[2] + (vein[2] - base[2]) * k) * tone + n;
    const lx = px % cs, ly = py % cs;
    if (lx < 1 || ly < 1) { r -= 26; g -= 26; b -= 24; }
    o[0] = r; o[1] = g; o[2] = b;
  });
  return finish(c, 4);
}

function carpet() {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  const base = rgb('#4b5d7a');
  pixels(ctx, S, (u, v, px, py, o) => {
    const fib = (hash2(px, py, 31) - 0.5) * 22 + (valueNoise(px * 0.7, py * 0.7, 32, S * 0.7) - 0.5) * 10;
    // subtle diamond pattern
    const a = Math.abs(((u * 16 + v * 16) % 1) - 0.5), b = Math.abs(((u * 16 - v * 16 + 16) % 1) - 0.5);
    const pat = (a < 0.04 || b < 0.04) ? 9 : 0;
    const big = (fbmTile(u, v, 4, 3, 33) - 0.5) * 10;
    o[0] = base[0] + fib + pat + big; o[1] = base[1] + fib + pat + big; o[2] = base[2] + fib * 1.1 + pat + big;
  });
  return finish(c, 4);
}

function vinyl() {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  const base = rgb('#8d9a8f');
  pixels(ctx, S, (u, v, px, py, o) => {
    let n = (hash2(px, py, 41) - 0.5) * 6 + (fbmTile(u, v, 8, 3, 42) - 0.5) * 10;
    const fl = hash2(px >> 1, py >> 1, 43);
    if (fl > 0.97) n += 24; else if (fl < 0.03) n -= 26;
    let r = base[0] + n, g = base[1] + n, b = base[2] + n;
    if (px % 256 < 1 || py % 256 < 1) { r -= 18; g -= 18; b -= 18; }
    o[0] = r; o[1] = g; o[2] = b;
  });
  return finish(c, 4);
}

function asphalt(baseHex, seed, worldSize = 4, { grooves = false, patches = 0.1 } = {}) {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  const base = rgb(baseHex);
  pixels(ctx, S, (u, v, px, py, o) => {
    let n = (hash2(px, py, seed) - 0.5) * 22 + (fbmTile(u, v, 6, 4, seed + 1) - 0.5) * 14;
    const st = hash2(px >> 1, py >> 1, seed + 2);
    if (st > 0.975) n += 22;
    const p = fbmTile(u, v, 3, 4, seed + 3);
    if (p > 1 - patches) n -= (p - (1 - patches)) / patches * 12;
    if (grooves && (py % 8) < 1) n -= 6;
    o[0] = base[0] + n; o[1] = base[1] + n; o[2] = base[2] + n * 1.02;
  });
  return { canvas: c, ctx, worldSize };
}

function road() { const a = asphalt('#3b3d40', 51); return finish(a.canvas, a.worldSize); }
function taxiway() { const a = asphalt('#4a4c4f', 61, 4, { patches: 0.15 }); return finish(a.canvas, a.worldSize); }
function runway() { const a = asphalt('#303235', 71, 4, { grooves: true, patches: 0.2 }); return finish(a.canvas, a.worldSize); }

function parking() {
  const a = asphalt('#45484c', 81, 5);
  const ctx = a.ctx, S = 512;
  const px = S / 5; // pixels per world unit
  ctx.fillStyle = 'rgba(226,226,218,0.92)';
  const lw = Math.round(0.07 * px);
  // centre line between the two bay rows
  ctx.fillRect(0, S / 2 - lw / 2, S, lw);
  // bay separators (every 1.25 units = S/4)
  for (let i = 0; i < 4; i++) {
    const x = i * S / 4;
    for (const [y0, y1] of [[0.15 * px, S / 2], [S / 2, S - 0.15 * px]]) {
      ctx.fillRect(x - lw / 2, y0, lw, y1 - y0);
      if (i === 0) ctx.fillRect(S - lw / 2, y0, lw, y1 - y0);
    }
  }
  return finish(a.canvas, 5);
}

function brick() {
  const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
  const rows = 12, per = 4;
  const rh = S / rows, bw = S / per;
  const mortar = [196, 186, 170];
  pixels(ctx, S, (u, v, px, py, o) => {
    const row = Math.floor(py / rh);
    const off = (row & 1) ? bw / 2 : 0;
    const xx = (px + off) % S;
    const col = Math.floor(xx / bw);
    const lx = xx - col * bw, ly = py - row * rh;
    if (lx < 2 || ly < 2) { const n = (hash2(px, py, 91) - 0.5) * 12; o[0] = mortar[0] + n; o[1] = mortar[1] + n; o[2] = mortar[2] + n; return; }
    const h = hash2(col, row, 92), h2 = hash2(col, row, 93);
    const k = 0.82 + h * 0.3;
    const n = (hash2(px, py, 94) - 0.5) * 16;
    o[0] = (150 + h2 * 30) * k + n; o[1] = (82 + h2 * 14) * k + n; o[2] = (62 + h2 * 8) * k + n;
  });
  return finish(c, 1);
}

function chainlink() {
  const S = 128, c = makeCanvas(S), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(205,210,214,1)';
  ctx.lineWidth = 3;
  const P = 32;
  ctx.beginPath();
  for (let k = -S; k <= 2 * S; k += P) {
    ctx.moveTo(k, 0); ctx.lineTo(k + S, S);
    ctx.moveTo(k, S); ctx.lineTo(k + S, 0);
  }
  ctx.stroke();
  return finish(c, 0.32);
}

function grain() {
  const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
  pixels(ctx, S, (u, v, px, py, o) => {
    const n = hash2(px, py, 101) * 0.45 + fbmTile(u, v, 16, 3, 102) * 0.55;
    const val = 236 + n * 19;
    o[0] = val; o[1] = val; o[2] = val;
  });
  return finish(c, 1, false);
}

function gravel() {
  const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
  pixels(ctx, S, (u, v, px, py, o) => {
    const p = valueNoise(px * 0.45, py * 0.45, 111, S * 0.45);
    const n = (hash2(px, py, 112) - 0.5) * 16 + (p - 0.5) * 34 + (fbmTile(u, v, 4, 3, 113) - 0.5) * 12;
    o[0] = 148 + n; o[1] = 147 + n; o[2] = 143 + n;
  });
  return finish(c, 4);
}

function lightPool() {
  const S = 128, c = makeCanvas(S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = finish(c, 1, false);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(1, 1);
  return t;
}

function field() {
  const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
  pixels(ctx, S, (u, v, px, py, o) => {
    const s = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 24);
    const n = fbmTile(u, v, 8, 3, 121);
    const val = 200 + s * 35 + (n - 0.5) * 40 + (hash2(px, py, 122) - 0.5) * 14;
    o[0] = val; o[1] = val; o[2] = val;
  });
  return finish(c, 6, false);
}

function concrete() {
  const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
  pixels(ctx, S, (u, v, px, py, o) => {
    const n = (hash2(px, py, 131) - 0.5) * 10 + (fbmTile(u, v, 6, 4, 132) - 0.5) * 22;
    const val = 236 + n;
    o[0] = val; o[1] = val; o[2] = val;
  });
  return finish(c, 2, false);
}

export function getTextures() {
  if (TEX) return TEX;
  const t0 = performance.now();
  TEX = {
    grass: grass(),
    macro: macro(),
    sidewalk: slabs(512, 4, [168, 166, 158], [118, 116, 111], 4, 2, { tone: 0.05, noise: 10, speckle: 0.01, seed: 201, edge: 2 }),
    tile: slabs(512, 4, [204, 201, 194], [160, 157, 150], 4, 2, { tone: 0.025, noise: 5, speckle: 0.004, seed: 211 }),
    marble: marble(),
    carpet: carpet(),
    vinyl: vinyl(),
    road: road(),
    parking: parking(),
    apron: slabs(512, 2, [158, 157, 152], [96, 96, 93], 4, 5, { tone: 0.045, noise: 12, seed: 221, stains: 0.16 }),
    taxiway: taxiway(),
    runway: runway(),
    brick: brick(),
    chainlink: chainlink(),
    grain: grain(),
    gravel: gravel(),
    lightPool: lightPool(),
    field: field(),
    concrete: concrete(),
  };
  console.debug('[render] textures generated in', Math.round(performance.now() - t0), 'ms');
  return TEX;
}

// ------------------------------------------------------------------ text textures (runway numbers, labels)
const textCache = new Map();
export function textTexture(text, { w = 256, h = 128, font = 'bold 110px Inter, Arial, sans-serif', color = '#f2f2ec', bg = null } = {}) {
  const key = [text, w, h, font, color, bg].join('|');
  if (textCache.has(key)) return textCache.get(key);
  const c = makeCanvas(1); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
  ctx.fillStyle = color; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + h * 0.04);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = ANISO;
  textCache.set(key, t);
  return t;
}

/** Rounded label sprite texture (plot prices). */
export function labelTexture(text, { bg = 'rgba(14,17,22,0.78)', color = '#ffffff', accent = null } = {}) {
  const key = 'label|' + text + '|' + bg + '|' + color + '|' + accent;
  if (textCache.has(key)) return textCache.get(key);
  const c = makeCanvas(1);
  const ctx0 = c.getContext('2d');
  ctx0.font = '600 44px Inter, Arial, sans-serif';
  const tw = Math.ceil(ctx0.measureText(text).width);
  c.width = tw + 48; c.height = 72;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  const r = 18, W = c.width, H = c.height;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.lineTo(W - r, 0); ctx.quadraticCurveTo(W, 0, W, r); ctx.lineTo(W, H - r); ctx.quadraticCurveTo(W, H, W - r, H);
  ctx.lineTo(r, H); ctx.quadraticCurveTo(0, H, 0, H - r); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.fill();
  if (accent) { ctx.fillStyle = accent; ctx.fillRect(0, H - 6, W, 6); }
  ctx.font = '600 44px Inter, Arial, sans-serif';
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.aspect = W / H;
  textCache.set(key, t);
  return t;
}

export { mulberry32 };
