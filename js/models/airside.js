// Models: airside objects (stands, tower, fire station, fuel depot, vehicle depot, hangar, runway light,
// windsock, radar) + the gate jet bridge. Authored in world units (WB, see aircraft.js) on the object's
// footprint: x in [0,w], z in [0,h], front faces +Z. build({footprint}) centres the origin.
import { defineModel } from './library.js';
import { WB, only } from './aircraft.js';

const CONC = '#cfcac0';
const STEEL = '#b9bec4';
const DSTEEL = '#4a4f56';
const GLASSC = '#9ec3d6';
const WIN = '#24303b';
const YEL = '#e6b422';
const WH = '#eeede8';
const RED = '#c8342c';
const BLK = '#1e1f21';

// tiny 5-row bitmap font for stand letters (row 0 = top)
const FONT = {
  S: ['111', '100', '111', '001', '111'],
  M: ['10001', '11011', '10101', '10001', '10001'],
  L: ['100', '100', '100', '100', '111'],
};
/** Paint a letter flat on the ground, readable for a pilot taxiing toward +Z (pilot's right = −X). */
function letter(W, ch, cx, cz, px, c, y) {
  const g = FONT[ch]; const cols = g[0].length;
  g.forEach((row, r) => [...row].forEach((b, k) => {
    if (b !== '1') return;
    const x = cx + (cols / 2 - k - 1) * px, z = cz + (2 - r) * px;
    W.top(x, y, z - px / 2, px, px, c);
  }));
}

/** Hollow stepped cylinder (vertical axis) made of thin walls, for glass cabs. */
function tubeY(W, cx, y, cz, r, h, t, c, mat, st = 1 / 8) {
  const n = Math.max(2, Math.round((2 * r) / st)); const s = (2 * r) / n;
  const ws = []; for (let i = 0; i < n; i++) { const a = -r + (i + 0.5) * s; ws.push(Math.sqrt(Math.max(0, r * r - a * a))); }
  const o = { shade: 0, noise: 0 };
  for (let i = 0; i <= n; i++) {
    const z = cz - r + i * s;
    const w = i < n ? ws[i] : 0, wp = i > 0 ? ws[i - 1] : 0;
    if (i < n) { W.box(cx - w, y, z, t, h, s, c, mat, o); W.box(cx + w - t, y, z, t, h, s, c, mat, o); }
    const lo = Math.min(w, wp), hi = Math.max(w, wp);
    if (hi - lo > 1e-4) {
      const zz = i === 0 ? z : i === n ? z - t : z - t / 2;
      if (lo < 1e-4) W.box(cx - hi, y, zz, 2 * hi, h, t, c, mat, o);
      else { W.box(cx - hi, y, zz, hi - lo + t, h, t, c, mat, o); W.box(cx + lo - t, y, zz, hi - lo + t, h, t, c, mat, o); }
    }
  }
}

// ======================================================================== stands
// Flat markings only (≤ 1.2 cm). Stop bars assume the aircraft origin sits at the stand centre:
// nose-gear offsets from the aircraft origin per class.
const NOSE_GEAR = { S: 4.55, M: 7.0, L: 10.3 };
const DOOR = { S: [-0.75, 3.6], M: [-1.0, 5.62], L: [-1.5, 8.95] };
function stand(w, h, cls) {
  const W = new WB({ seed: 90 + w });
  const Y0 = 0.008;
  const T = (x, z, dx, dz, c, lift = 0) => W.top(x, Y0 + lift, z, dx, dz, c, 'std');
  const cx = w / 2, lw = 0.1;
  // white stand boundaries (sides) + dashed back edge (taxilane side)
  T(0.04, 0, lw, h, WH); T(w - 0.04 - lw, 0, lw, h, WH);
  for (let x = 0.4; x < w - 0.4; x += 1.0) T(x, 0.04, 0.5, lw, WH);
  // head-of-stand red/white safety band
  for (let i = 0, x = 0.2; x < w - 0.2 - 1e-6; x += 0.5, i++) T(x, h - 0.32, Math.min(0.5, w - 0.2 - x), 0.18, i % 2 ? WH : RED);
  // red equipment restraint line
  const e = cls === 'S' ? 0.55 : 0.85;
  T(e, 1.2, lw, h - 1.9, RED); T(w - e - lw, 1.2, lw, h - 1.9, RED);
  T(e, h - 0.7 - lw, w - 2 * e, lw, RED);
  for (let x = e; x < w - e; x += 0.8) T(x, 1.2, 0.4, lw, RED); // dashed rear ERA (aircraft taxi over it)
  // GSE parking boxes outside the ERA at the front corners (white outlines)
  for (const sx of [0, 1]) {
    const x0 = sx ? w - e + 0.12 : 0.18, x1 = sx ? w - 0.18 : e - 0.12;
    if (x1 - x0 < 0.2) continue;
    for (let z = h - 3.6; z < h - 1.0; z += 1.2) { T(x0, z, x1 - x0, 0.06, WH); }
  }
  // lead-in line + stand identification box
  const fit = cls === 'S' ? ['S'] : cls === 'M' ? ['S', 'M'] : ['S', 'M', 'L'];
  const zs = fit.map((c) => h / 2 + NOSE_GEAR[c]);
  const zEnd = Math.max(...zs) + 0.35;
  T(cx - 0.08, 0, 0.16, 0.7, YEL);
  T(cx - 0.08, 2.2, 0.16, zEnd - 2.2, YEL);
  T(cx - 0.8, 0.7, 1.6, 1.5, YEL);
  T(cx - 0.7, 0.8, 1.4, 1.3, BLK, 0.001);
  letter(W, cls, cx, 1.45, 0.18, YEL, Y0 + 0.002);
  // lead-in arrows (chevrons) along the line
  for (let z = 3.2; z < zs[0] - 1.5; z += 2.5) {
    for (let k = 0; k < 4; k++) { T(cx - 0.12 - (k + 1) * 0.09, z - k * 0.09, 0.09, 0.09, YEL, 0.001); T(cx + 0.12 + k * 0.09, z - k * 0.09, 0.09, 0.09, YEL, 0.001); }
  }
  // stop bars per aircraft class (nose-wheel stop), with class letter
  fit.forEach((c, i) => {
    const z = zs[i], bw = { S: 1.0, M: 1.4, L: 1.8 }[c];
    T(cx - bw / 2, z - 0.07, bw, 0.14, YEL, 0.001);
    T(cx - bw / 2, z - 0.25, 0.1, 0.36, YEL, 0.001); T(cx + bw / 2 - 0.1, z - 0.25, 0.1, 0.36, YEL, 0.001);
    letter(W, c, cx - bw / 2 - 0.45, z, 0.12, WH, Y0 + 0.001);
  });
  // passenger walkway to the front-left door (zebra), door side = −X
  const [dx, dz] = DOOR[cls];
  const wx0 = cx + dx - 1.35, wx1 = cx + dx - 0.55, wz0 = h / 2 + dz - 0.5, wz1 = h - 0.7 - lw;
  if (wz1 > wz0) {
    for (let z = wz0; z < wz1 - 0.2; z += 0.4) T(wx0, z, wx1 - wx0, 0.2, WH);
    T(wx0 - 0.08, wz0, 0.06, wz1 - wz0, WH); T(wx1 + 0.02, wz0, 0.06, wz1 - wz0, WH);
  }
  // wingtip clearance ticks (red/white) along the side boundaries
  for (let z = 2; z < h - 1; z += 2) for (const x of [0.16, w - 0.36]) { T(x, z, 0.2, 0.08, RED); T(x, z + 0.08, 0.2, 0.08, WH); }
  return W.build({ footprint: [w, h] });
}

// ======================================================================== control tower (4x4)
function controlTower() {
  const W = new WB({ seed: 101 });
  const cx = 2, cz = 2;
  // base building
  W.bb(0.25, 0, 0.25, 3.75, 1.3, 3.75, CONC, 'std');
  W.bb(0.2, 1.3, 0.2, 3.8, 1.42, 3.8, '#b9b4aa', 'std');
  for (const [x0, z0, x1, z1] of [[0.3, 3.75, 3.7, 3.76], [0.3, 0.24, 3.7, 0.25], [3.75, 0.3, 3.76, 3.7], [0.24, 0.3, 0.25, 3.7]]) {
    W.bb(x0, 0.58, z0, x1, 1.05, z1, WIN, 'glossy', { shade: 0 });
  }
  for (let x = 0.55; x < 3.6; x += 0.5) W.bb(x, 0.58, 3.755, x + 0.05, 1.05, 3.77, CONC, 'std', { shade: 0 });
  W.bb(1.6, 0, 3.75, 2.4, 0.9, 3.78, '#6f8fa3', 'glass');
  W.bb(1.5, 0.9, 3.7, 2.5, 1.0, 4.0, '#9a958b', 'std'); // entrance canopy
  for (const [x, z] of [[0.7, 0.7], [3.1, 0.8]]) W.cb(x, 1.42, z, 0.5, 0.25, 0.4, '#a6abb0', 'metal');
  // shaft
  W.cyl('y', cx, 1.42, cz, 0.62, 7.7, '#dcd8d0', 'std', {}, 1 / 10);
  for (let y = 2.8; y < 9; y += 1.5) W.cyl('y', cx, y, cz, 0.65, 0.08, '#c4bfb5', 'std', {}, 1 / 10);
  W.bb(cx - 0.1, 1.6, cz + 0.6, cx + 0.1, 8.8, cz + 0.64, WIN, 'glossy', { shade: 0 }); // stair window slit
  // equipment floor + balcony slab
  W.cyl('y', cx, 9.1, cz, 0.95, 0.45, '#d4d0c8', 'std', {}, 1 / 10);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; W.cb(cx + Math.cos(a) * 0.95, 9.25, cz + Math.sin(a) * 0.95, 0.1, 0.12, 0.1, WIN, 'glossy'); }
  W.cyl('y', cx, 9.55, cz, 1.3, 0.12, '#8f949a', 'metal', {}, 1 / 10);
  // cab interior
  W.cyl('y', cx, 9.67, cz, 1.12, 0.02, '#3b3f45', 'std', {}, 1 / 10);
  W.cyl('y', cx, 9.67, cz, 0.3, 1.05, '#cfcbc3', 'std', {}, 1 / 10);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const x = cx + Math.cos(a) * 0.82, z = cz + Math.sin(a) * 0.82;
    W.cb(x, 9.69, z, 0.32, 0.3, 0.32, '#2c3036', 'std');
    W.cb(x, 9.99, z, 0.22, 0.02, 0.22, k % 2 ? '#7fe0ff' : '#9dffb0', 'emissive');
  }
  // glass cab + mullions
  tubeY(W, cx, 9.67, cz, 1.16, 1.06, 0.03, GLASSC, 'glass', 1 / 8);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; W.cb(cx + Math.cos(a) * 1.13, 9.67, cz + Math.sin(a) * 1.13, 0.06, 1.06, 0.06, '#5d636a', 'metal'); }
  // roof
  W.cyl('y', cx, 10.73, cz, 1.38, 0.16, '#e4e1da', 'std', {}, 1 / 10);
  W.cyl('y', cx, 10.89, cz, 0.9, 0.18, '#cfcbc3', 'std', {}, 1 / 10);
  W.cyl('y', cx, 11.07, cz, 0.35, 0.22, '#e8e8e8', 'std', {}, 1 / 16); // radome
  W.cb(cx + 0.55, 11.07, cz - 0.3, 0.05, 1.15, 0.05, '#c9cdd2', 'metal'); // antenna mast
  W.cb(cx + 0.55, 12.22, cz - 0.3, 0.09, 0.08, 0.09, '#ff2a1f', 'emissive');
  W.cb(cx - 0.6, 11.07, cz + 0.2, 0.04, 0.6, 0.04, '#c9cdd2', 'metal');
  W.cb(cx - 0.6, 11.55, cz + 0.2, 0.3, 0.04, 0.04, '#c9cdd2', 'metal');
  return W.build({ footprint: [4, 4] });
}

// ======================================================================== fire station (6x5)
function fireStation() {
  const W = new WB({ seed: 111 });
  const WALL = '#d9d3c7', DOOR = '#c42a22', TRIM = '#b8342a';
  W.bb(0.1, 0, 3.4, 5.9, 0.02, 5.0, '#a9a69f', 'std');                      // apron slab
  for (const x of [0.15, 1.95, 3.75]) { W.top(x + 0.05, 0.03, 3.5, 0.06, 1.45, YEL); W.top(x + 1.55, 0.03, 3.5, 0.06, 1.45, YEL); }
  // garage hall
  W.bb(0.15, 0, 0.35, 5.85, 1.95, 3.4, WALL, 'std');
  W.bb(0.1, 1.95, 0.3, 5.9, 2.08, 3.45, '#bcb6aa', 'std');                    // parapet cap
  W.bb(0.15, 1.6, 3.4, 5.85, 1.95, 3.44, TRIM, 'std');                       // red sign band
  W.bb(2.2, 1.66, 3.44, 3.8, 1.89, 3.46, WH, 'std');
  for (let i = 0; i < 6; i++) W.bb(2.3 + i * 0.25, 1.7, 3.46, 2.42 + i * 0.25, 1.85, 3.47, TRIM, 'std', { shade: 0 });
  // three bay doors (the right one open, showing an engine)
  const bays = [0.35, 2.15, 3.95];
  bays.forEach((x0, i) => {
    const x1 = x0 + 1.5;
    if (i === 2) {
      W.bb(x0, 0, 3.0, x1, 1.45, 3.41, '#26292d', 'std');                      // dark interior
      W.bb(x0, 1.3, 3.38, x1, 1.45, 3.42, DOOR, 'glossy');                     // rolled-up door
      // fire engine front
      W.bb(x0 + 0.2, 0.12, 2.3, x1 - 0.2, 1.05, 3.3, '#d0261e', 'glossy');
      W.bb(x0 + 0.27, 0.62, 3.3, x1 - 0.27, 0.95, 3.31, WIN, 'glossy', { shade: 0 });
      W.bb(x0 + 0.2, 0.12, 3.3, x1 - 0.2, 0.25, 3.36, '#c9ced3', 'metal');
      W.bb(x0 + 0.35, 1.05, 2.9, x1 - 0.35, 1.1, 3.2, '#3b5bff', 'emissive');
      for (const sx of [x0 + 0.3, x1 - 0.42]) W.bb(sx, 0.33, 3.3, sx + 0.12, 0.42, 3.32, '#fff4d6', 'emissive');
    } else {
      W.bb(x0, 0, 3.4, x1, 1.45, 3.45, DOOR, 'glossy');
      for (let y = 0.15; y < 1.4; y += 0.16) W.bb(x0 + 0.02, y, 3.45, x1 - 0.02, y + 0.015, 3.455, '#9d2019', 'std', { shade: 0 });
      W.bb(x0 + 0.15, 0.95, 3.455, x1 - 0.15, 1.1, 3.46, WIN, 'glossy', { shade: 0 });
    }
    W.bb(x0 - 0.05, 0, 3.4, x0, 1.5, 3.47, '#8d8a84', 'std');
    W.bb(x1, 0, 3.4, x1 + 0.05, 1.5, 3.47, '#8d8a84', 'std');
    for (const bx of [x0 - 0.12, x1 + 0.06]) W.cb(bx + 0.03, 0, 3.62, 0.08, 0.32, 0.08, YEL, 'std');
  });
  // side windows + side door
  for (let z = 0.7; z < 3.0; z += 0.7) { W.bb(5.85, 0.95, z, 5.86, 1.35, z + 0.4, WIN, 'glossy', { shade: 0 }); W.bb(0.14, 0.95, z, 0.15, 1.35, z + 0.4, WIN, 'glossy', { shade: 0 }); }
  W.bb(5.85, 0, 2.6, 5.87, 0.95, 3.0, '#6b7178', 'metal');
  // hose / training tower at back-left
  W.bb(0.3, 0, 0.1, 1.3, 3.5, 1.1, '#b5503d', 'std');
  W.bb(0.25, 3.5, 0.05, 1.35, 3.62, 1.15, '#9a9488', 'std');
  for (let y = 0.6; y < 3.3; y += 0.7) for (const x of [0.45, 0.85]) W.bb(x, y, 1.1, x + 0.28, y + 0.35, 1.11, WIN, 'glossy', { shade: 0 });
  W.cb(0.8, 3.62, 0.6, 0.12, 0.12, 0.12, '#ff2a1f', 'emissive');
  // roof kit: AC units, siren, light bar
  W.bb(3.0, 2.08, 0.8, 3.8, 2.4, 1.5, '#a5aab0', 'metal');
  W.bb(4.3, 2.08, 1.0, 5.2, 2.35, 1.6, '#a5aab0', 'metal');
  W.cb(3.4, 2.4, 1.15, 0.4, 0.02, 0.4, '#5d636a', 'metal');
  W.cb(5.3, 2.08, 3.0, 0.06, 0.5, 0.06, '#8d939a', 'metal');
  W.cb(5.3, 2.58, 3.0, 0.2, 0.14, 0.2, '#d8dadd', 'metal');
  return W.build({ footprint: [6, 5] });
}

// ======================================================================== fuel depot (5x4)
function fuelDepot() {
  const W = new WB({ seed: 121 });
  const BUND = '#bdb8ae', TANK = '#eceff1', PIPE = '#aab0b7';
  W.bb(0.1, 0, 0.1, 4.9, 0.03, 3.9, '#a7a49c', 'std');
  // bund wall (gap at the front for access steps)
  W.bb(0.1, 0, 0.1, 4.9, 0.38, 0.25, BUND, 'std');
  W.bb(0.1, 0, 0.1, 0.25, 0.38, 3.9, BUND, 'std');
  W.bb(4.75, 0, 0.1, 4.9, 0.38, 3.9, BUND, 'std');
  W.bb(0.1, 0, 3.75, 3.0, 0.38, 3.9, BUND, 'std');
  W.bb(3.6, 0, 3.75, 4.9, 0.38, 3.9, BUND, 'std');
  for (let i = 0; i < 3; i++) W.bb(3.0, 0, 3.75 + i * 0.1 - 0.2, 3.6, 0.38 - i * 0.12, 3.75 + i * 0.1 - 0.1, '#c9c4ba', 'std');
  // two large tanks + one small
  const tanks = [[1.2, 1.55, 0.85, 1.75], [3.05, 1.55, 0.85, 1.75], [4.15, 3.05, 0.42, 1.0]];
  for (const [x, z, r, h] of tanks) {
    W.cyl('y', x, 0.03, z, r + 0.08, 0.12, '#9b978f', 'std', {}, 1 / 12);          // ring footing
    W.cyl('y', x, 0.15, z, r, h, TANK, 'glossy', {}, 1 / 12);
    W.cyl('y', x, 0.15 + h * 0.62, z, r + 0.008, 0.16, RED, 'glossy', {}, 1 / 12);  // product band
    W.cyl('y', x, 0.15 + h, z, r * 0.8, 0.08, '#dfe2e5', 'glossy', {}, 1 / 12);     // stepped roof
    W.cyl('y', x, 0.23 + h, z, r * 0.45, 0.06, '#d3d7db', 'glossy', {}, 1 / 12);
    if (r > 0.5) {
      // ladder + top railing
      for (let y = 0.3; y < h; y += 0.12) W.bb(x + r - 0.02, y, z + 0.2, x + r + 0.05, y + 0.02, z + 0.36, '#c9ced3', 'metal');
      W.bb(x + r, 0.15, z + 0.2, x + r + 0.05, h + 0.55, z + 0.22, '#c9ced3', 'metal');
      W.bb(x + r, 0.15, z + 0.34, x + r + 0.05, h + 0.55, z + 0.36, '#c9ced3', 'metal');
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; W.cb(x + Math.cos(a) * r * 0.85, h + 0.15, z + Math.sin(a) * r * 0.85, 0.025, 0.28, 0.025, '#d9b62a', 'metal'); }
      W.cyl('y', x, h + 0.42, z, r * 0.86, 0.025, '#d9b62a', 'metal', { faces: {} }, 1 / 12);
      W.cyl('y', x, h + 0.42, z, r * 0.8, 0.026, '#b3b0a8', 'std', {}, 1 / 12);
    }
  }
  // pipe rack to the pump house
  W.cyl('x', 1.2, 0.3, 2.55, 0.05, 2.9, PIPE, 'metal', {}, 1 / 32);
  W.cyl('x', 1.2, 0.3, 2.72, 0.05, 2.9, '#c7b98e', 'metal', {}, 1 / 32);
  for (const x of [1.2, 3.05]) W.cyl('z', x, 0.3, 2.3, 0.05, 0.45, PIPE, 'metal', {}, 1 / 32);
  for (let x = 1.5; x < 4.0; x += 0.7) W.bb(x, 0.03, 2.5, x + 0.06, 0.26, 2.78, '#7d838a', 'metal');
  // pump house + loading arm at the front right
  W.bb(3.75, 0.03, 0.4, 4.65, 0.95, 1.4, '#d7d3ca', 'std');
  W.bb(3.7, 0.95, 0.35, 4.7, 1.02, 1.45, '#8f949a', 'metal');
  W.bb(4.0, 0.03, 1.4, 4.4, 0.75, 1.41, '#5d636a', 'metal');
  W.cb(4.2, 0.75, 0.7, 0.3, 0.12, 0.3, '#a5aab0', 'metal');
  W.cb(2.2, 0.03, 3.45, 0.18, 0.5, 0.18, '#6d737a', 'metal');
  W.cyl('z', 2.2, 0.62, 3.45, 0.05, 0.5, '#d9b62a', 'metal', {}, 1 / 32);
  // hazard signs on the bund
  for (const x of [1.0, 4.2]) { W.bb(x, 0.12, 3.9, x + 0.25, 0.32, 3.905, '#f08a1c', 'std', { shade: 0 }); }
  W.bb(0.6, 0.1, 3.9, 0.9, 0.3, 3.905, WH, 'std', { shade: 0 });
  return W.build({ footprint: [5, 4] });
}

// ======================================================================== vehicle depot (6x4, apron, non-solid)
function vehicleDepot() {
  const W = new WB({ seed: 131 });
  const T = (x, z, dx, dz, c) => W.top(x, 0.008, z, dx, dz, c);
  // yellow boundary + white bays opening to the front
  T(0.05, 0.05, 5.9, 0.08, YEL); T(0.05, 0.05, 0.08, 3.9, YEL); T(5.87, 0.05, 0.08, 3.9, YEL);
  for (let x = 0.05; x < 3.95; x += 0.5) T(x + 0.1, 3.86, 0.3, 0.08, YEL);
  for (let i = 0; i <= 5; i++) { const x = 0.45 + i * 1.02; T(x, 1.8, 0.06, 1.8, WH); }
  for (let i = 0; i < 5; i++) { const x = 0.58 + i * 1.02; T(x, 3.0, 0.76, 0.06, WH); }
  // canopy shelter at the back
  const posts = [0.35, 1.8, 3.25, 4.7, 5.65];
  for (const x of posts) for (const z of [0.3, 1.5]) W.cb(x, 0, z, 0.1, 1.35, 0.1, '#6d737a', 'metal');
  W.bb(0.2, 1.35, 0.15, 5.8, 1.42, 1.75, '#9fa6ad', 'metal');
  for (let x = 0.3; x < 5.8; x += 0.25) W.bb(x, 1.42, 0.15, x + 0.12, 1.44, 1.75, '#b6bcc2', 'metal', { shade: 0 });
  W.bb(0.2, 1.3, 1.7, 5.8, 1.42, 1.78, YEL, 'std');
  for (const x of [1.1, 2.5, 4.0, 5.2]) W.bb(x, 1.32, 0.9, x + 0.4, 1.35, 0.98, '#fff4d6', 'emissive');
  // back wall with tool cabinets, tyre stack, charging posts
  W.bb(0.2, 0, 0.12, 5.8, 1.0, 0.2, '#c7c2b8', 'std');
  W.bb(0.4, 0, 0.2, 1.4, 0.8, 0.5, '#c8452c', 'metal');
  for (let y = 0.15; y < 0.8; y += 0.2) W.bb(0.42, y, 0.5, 1.38, y + 0.01, 0.505, '#8a2c1c', 'std', { shade: 0 });
  W.cyl('y', 2.0, 0, 0.45, 0.2, 0.12, '#1c1d20', 'std', {}, 1 / 24); W.cyl('y', 2.0, 0.12, 0.45, 0.2, 0.12, '#1c1d20', 'std', {}, 1 / 24);
  W.cyl('y', 2.0, 0.24, 0.45, 0.2, 0.12, '#1c1d20', 'std', {}, 1 / 24);
  for (const x of [3.3, 4.4]) { W.bb(x, 0, 0.2, x + 0.25, 0.65, 0.4, '#e9ebed', 'std'); W.bb(x + 0.05, 0.4, 0.4, x + 0.2, 0.5, 0.41, '#5fd38a', 'emissive'); }
  W.bb(5.0, 0, 0.2, 5.6, 0.5, 0.6, '#2f6fbf', 'metal');
  return W.build({ footprint: [6, 4] });
}

// ======================================================================== maintenance hangar (12x10)
function hangar() {
  const W = new WB({ seed: 141 });
  const SKIN = '#b4bcc4', RIB = '#99a2ab', LINER = '#2f3338', FLOOR = '#6c6b67';
  const x0 = 0.2, x1 = 11.8, z0 = 0.25, z1 = 9.75, cx = 6;
  const wallH = 2.8, top = 5.1;
  const yc = (wallH * wallH + 5.8 * 5.8 - top * top) / (2 * (wallH - top)); // arch circle centre (x = cx)
  const R = top - yc;
  const hwAt = (y) => (y <= wallH ? 5.8 : y >= top ? 0 : Math.sqrt(Math.max(0, R * R - (y - yc) * (y - yc))));
  const dy = 1 / 6, t = 0.14;
  W.bb(x0, 0, z0, x1, 0.02, z1, FLOOR, 'std');
  W.bb(x0, 0, z1, x1, 0.02, 10, '#a9a69f', 'std');
  // shell rows (outer skin, inner liner, ribs every 1.6)
  for (let y = 0; y < top; y += dy) {
    const ym = y + dy / 2, wo = hwAt(ym); if (wo <= 0) continue;
    const wi = hwAt(ym + t) - 0.02;
    const segs = wi > 0.05 ? [[cx - wo, cx - wi], [cx + wi, cx + wo]] : [[cx - wo, cx + wo]];
    for (const [a, b] of segs) {
      W.box(a, y, z0, b - a, dy, z1 - z0, SKIN, 'std', { shade: 0, noise: 0.01 });
      for (let z = z0 + 0.3; z < z1; z += 1.6) W.box(a - 0.03, y, z, b - a + 0.06, dy, 0.1, RIB, 'metal', { shade: 0, noise: 0 });
    }
    if (wi > 0.05) for (const [a, b] of [[cx - wi - 0.01, cx - wi], [cx + wi, cx + wi + 0.01]]) W.box(a, y, z0 + 0.15, b - a, dy, z1 - z0 - 0.3, LINER, 'std', { shade: 0, noise: 0 });
    else W.box(cx - wo + 0.1, y - 0.01, z0 + 0.15, 2 * wo - 0.2, 0.01, z1 - z0 - 0.3, LINER, 'std', { shade: 0, noise: 0 });
    // back wall + front gable above the door opening
    W.box(cx - wo, y, z0, 2 * wo, dy, 0.15, SKIN, 'std', { shade: 0, noise: 0 });
    W.box(cx - wo + 0.15, y, z0 + 0.15, 2 * wo - 0.3, dy, 0.01, LINER, 'std', { shade: 0, noise: 0 });
    if (y >= 3.7) W.box(cx - wo, y, z1 - 0.15, 2 * wo, dy, 0.15, '#c3c9cf', 'std', { shade: 0, noise: 0 });
  }
  // skylight strip along the crown
  W.box(cx - 0.9, top - 0.02, z0 + 0.4, 1.8, 0.04, z1 - z0 - 0.8, '#d7e6ef', 'glossy', { shade: 0 });
  // front frame: door posts + header beam
  W.bb(x0, 0, z1 - 0.2, 1.4, 3.7, z1, '#c3c9cf', 'std');
  W.bb(10.6, 0, z1 - 0.2, x1, 3.7, z1, '#c3c9cf', 'std');
  W.bb(x0, 3.5, z1 - 0.25, x1, 3.75, z1 + 0.02, '#6d747c', 'metal');
  W.bb(4.2, 3.78, z1 + 0.0, 7.8, 4.25, z1 + 0.02, '#2f5f9a', 'std', { shade: 0 });
  W.bb(4.4, 3.88, z1 + 0.02, 7.6, 4.15, z1 + 0.03, WH, 'std', { shade: 0 });
  // sliding door panels, stacked to both sides (centre 4.8 open)
  const panel = (px, pz) => {
    W.bb(px, 0.02, pz, px + 1.55, 3.48, pz + 0.07, '#8f98a1', 'metal');
    for (let y = 0.4; y < 3.4; y += 0.45) W.bb(px + 0.02, y, pz + 0.07, px + 1.53, y + 0.03, pz + 0.075, '#7a838c', 'metal', { shade: 0 });
    W.bb(px + 0.15, 2.6, pz + 0.075, px + 1.4, 2.95, pz + 0.08, '#2a3440', 'glossy', { shade: 0 });
  };
  panel(1.4, z1 + 0.02); panel(2.0, z1 + 0.1); panel(2.6, z1 + 0.18);
  panel(9.05, z1 + 0.02); panel(8.45, z1 + 0.1); panel(7.85, z1 + 0.18);
  W.bb(x0, 3.48, z1, x1, 3.52, z1 + 0.25, '#555b62', 'metal'); // door track
  // interior: hanging lights, work platform, parked business jet nose
  for (let z = 2; z < 9; z += 2.2) for (const x of [4.2, 7.8]) W.bb(x - 0.3, 4.2, z, x + 0.3, 4.26, z + 0.3, '#fff3d8', 'emissive');
  W.bb(2.2, 0, 6.0, 3.2, 1.2, 7.4, '#e0b42a', 'metal');
  W.bb(2.25, 0.05, 6.05, 3.15, 1.15, 7.35, '#3a3e44', 'metal');
  W.loftZ({ z0: 2.0, z1: 8.6, dz: 1 / 8, dy: 1 / 8, cx: 6.2,
    prof: (z) => { const s = Math.min(1, (8.6 - z) / 1.4); const k = Math.sqrt(Math.max(0, 1 - (1 - s) * (1 - s))); return { cy: 1.05, ry: 0.55 * k, rx: 0.5 * k, n: 2 }; },
    paint: (y, z) => (z > 7.6 && z < 8.0 && y > 1.15 && y < 1.4 ? [WIN, 'glossy'] : y < 0.75 ? ['#cfd4da', 'glossy'] : ['#f1f2f4', 'glossy']) });
  W.cb(6.2, 0, 7.8, 0.06, 0.55, 0.06, STEEL, 'metal'); W.wheel(6.2, 0.1, 7.8, 0.1, 0.07);
  // side door + windows on the right wall
  W.bb(x1, 0, 2.0, x1 + 0.02, 1.15, 2.6, '#6b7178', 'metal');
  for (let z = 3.2; z < 9; z += 1.2) W.bb(x1, 1.6, z, x1 + 0.02, 2.0, z + 0.6, WIN, 'glossy', { shade: 0 });
  // apron lights
  W.cb(x0 + 0.6, 3.8, z1 + 0.1, 0.25, 0.1, 0.15, '#fff3d8', 'emissive'); W.cb(x1 - 0.6, 3.8, z1 + 0.1, 0.25, 0.1, 0.15, '#fff3d8', 'emissive');
  return W.build({ footprint: [12, 10] });
}

// ======================================================================== small props
function runwayLight() {
  const W = new WB({ seed: 151 });
  W.cyl('y', 0.5, 0, 0.5, 0.11, 0.02, '#8d8b85', 'std', {}, 1 / 32);
  W.cyl('y', 0.5, 0.02, 0.5, 0.045, 0.1, '#e0b020', 'std', {}, 1 / 48);
  W.cyl('y', 0.5, 0.12, 0.5, 0.025, 0.04, '#3a3e44', 'metal', {}, 1 / 48);
  W.cyl('y', 0.5, 0.16, 0.5, 0.055, 0.045, '#fff2c0', 'emissive', {}, 1 / 48);
  W.cyl('y', 0.5, 0.205, 0.5, 0.035, 0.015, '#fffbe6', 'emissive', {}, 1 / 48);
  return W.build({ footprint: [1, 1] });
}

function windsock() {
  const W = new WB({ seed: 161 });
  W.cb(0.5, 0, 0.5, 0.36, 0.08, 0.36, '#bcb7ad', 'std');
  W.cb(0.5, 0.08, 0.5, 0.06, 2.3, 0.06, '#e6e8ea', 'metal');
  for (let y = 0.4; y < 2.3; y += 0.5) W.cb(0.5, y, 0.5, 0.065, 0.25, 0.065, RED, 'std');
  W.cb(0.5, 2.38, 0.5, 0.1, 0.06, 0.1, '#5d636a', 'metal');
  W.cb(0.5, 2.44, 0.5, 0.07, 0.07, 0.07, '#ff2a1f', 'emissive');
  // swivel frame + sock pointing +X, drooping slightly
  W.bb(0.53, 2.2, 0.48, 0.66, 2.24, 0.52, '#5d636a', 'metal');
  W.cyl('x', 0.64, 2.22, 0.5, 0.16, 0.03, '#3a3e44', 'metal', {}, 1 / 32);
  const bands = 5, L = 1.05;
  for (let i = 0; i < bands; i++) {
    const r = 0.15 - i * 0.017, y = 2.22 - i * 0.025;
    W.cyl('x', 0.67 + (i * L) / bands, y, 0.5, r, L / bands + 0.002, i % 2 ? WH : '#f06a1a', 'std', {}, 1 / 32);
  }
  return W.build({ footprint: [1, 1] });
}

function radar() {
  const W = new WB({ seed: 171 });
  const LEG = '#c9ccd0';
  W.bb(0.1, 0, 0.1, 1.9, 0.1, 1.9, '#bdb8ae', 'std');
  W.bb(1.3, 0.1, 0.2, 1.8, 0.6, 0.6, '#d7d3ca', 'std'); // equipment shelter
  W.bb(1.28, 0.6, 0.18, 1.82, 0.64, 0.62, '#8f949a', 'metal');
  W.bb(1.5, 0.1, 0.6, 1.7, 0.5, 0.61, '#6b7178', 'metal');
  // lattice tower: 4 legs leaning in, braces
  const yT = 1.75, n = 14;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let i = 0; i < n; i++) {
      const t = i / n, h = 0.62 - 0.32 * t;
      W.cb(1 + sx * h, 0.1 + t * (yT - 0.1), 1 + sz * h, 0.06, (yT - 0.1) / n + 0.01, 0.06, LEG, 'metal', { shade: 0 });
    }
  }
  for (let k = 0; k < 3; k++) {
    const y = 0.45 + k * 0.45, h = 0.62 - 0.32 * ((y - 0.1) / (yT - 0.1));
    for (const s of [-1, 1]) {
      W.bb(1 - h, y, 1 + s * h - 0.02, 1 + h, y + 0.04, 1 + s * h + 0.02, LEG, 'metal');
      W.bb(1 + s * h - 0.02, y, 1 - h, 1 + s * h + 0.02, y + 0.04, 1 + h, LEG, 'metal');
    }
  }
  W.cb(1, yT, 1, 0.8, 0.08, 0.8, '#8f949a', 'metal');
  for (const s of [-1, 1]) { W.cb(1 + s * 0.4, yT + 0.08, 1, 0.03, 0.22, 0.8, '#d9b62a', 'metal'); W.cb(1, yT + 0.08, 1 + s * 0.4, 0.8, 0.22, 0.03, '#d9b62a', 'metal'); }
  // turntable + antenna
  W.cyl('y', 1, yT + 0.08, 1, 0.22, 0.18, '#5d636a', 'metal', {}, 1 / 24);
  W.cb(1, yT + 0.26, 1, 0.12, 0.3, 0.12, '#7d838a', 'metal');
  const ry = yT + 0.45, rh = 0.62;
  for (let i = 0; i < 24; i++) {
    const x = -0.95 + i * (1.9 / 24), xc = x + 1.9 / 48;
    const zo = 1.05 + 0.28 * (xc / 0.95) * (xc / 0.95);
    W.box(1 + x, ry, zo - 0.05, 1.9 / 24 + 0.002, rh, 0.05, '#dfe2e5', 'metal', { shade: 0.08 });
    if (i % 3 === 0) W.box(1 + x, ry, zo - 0.08, 0.03, rh, 0.03, '#9aa0a7', 'metal');
  }
  W.bb(0.97, yT + 0.4, 1.0, 1.03, yT + 0.46, 1.5, '#7d838a', 'metal');           // back strut
  W.bb(0.1, ry + rh, 0.98, 1.9, ry + rh + 0.12, 1.06, '#3a3e44', 'metal');        // IFF bar
  W.bb(0.97, ry + 0.25, 1.05, 1.03, ry + 0.31, 1.75, '#7d838a', 'metal');        // feed arm
  W.cb(1, ry + 0.2, 1.78, 0.14, 0.16, 0.1, '#4a4f56', 'metal');
  W.cb(1, ry + rh + 0.12, 1.02, 0.06, 0.06, 0.06, '#ff2a1f', 'emissive');
  return W.build({ footprint: [2, 2] });
}

// ======================================================================== jet bridge (2x7)
// Rotunda at the back (z≈0.8, against the terminal), glass/steel tunnel toward the front, drive leg with
// wheels, cab at z≈6.1..7. Tunnel floor at y 1.45 (anchor `door` = cab door sill, front centre).
function jetBridge() {
  const W = new WB({ seed: 181 });
  const PAN = '#c4c9ce', ROOF = '#9aa1a8', FL = 1.45;
  const cx = 1;
  // rotunda on its column + fixed link to the terminal wall
  W.cyl('y', cx, 0, 0.8, 0.26, 1.25, CONC, 'std', {}, 1 / 16);
  W.cyl('y', cx, 0, 0.8, 0.4, 0.08, '#a9a69f', 'std', {}, 1 / 16);
  W.cyl('y', cx, 1.22, 0.8, 0.72, 1.18, PAN, 'metal', {}, 1 / 12);
  W.cyl('y', cx, 1.6, 0.8, 0.725, 0.4, '#2b3540', 'glossy', {}, 1 / 12);
  W.cyl('y', cx, 2.4, 0.8, 0.76, 0.08, ROOF, 'metal', {}, 1 / 12);
  W.bb(cx - 0.5, 1.25, 0, cx + 0.5, 2.38, 0.3, PAN, 'metal');
  W.bb(cx - 0.55, 2.38, 0, cx + 0.55, 2.44, 0.32, ROOF, 'metal');
  // tunnel: inner (rear) and outer (front) telescoping sections
  const tunnel = (za, zb, hw, h, frame) => {
    W.bb(cx - hw, FL - 0.12, za, cx + hw, FL, zb, '#7d838a', 'metal');                 // floor beam
    W.bb(cx - hw + 0.04, FL, za, cx + hw - 0.04, FL + 0.01, zb, '#3e4650', 'std');      // carpet
    W.bb(cx - hw, FL, za, cx - hw + 0.03, FL + 0.28, zb, PAN, 'metal');                 // low side panels
    W.bb(cx + hw - 0.03, FL, za, cx + hw, FL + 0.28, zb, PAN, 'metal');
    W.bb(cx - hw, FL + 0.28, za, cx - hw + 0.02, FL + h - 0.12, zb, GLASSC, 'glass');   // glass sides
    W.bb(cx + hw - 0.02, FL + 0.28, za, cx + hw, FL + h - 0.12, zb, GLASSC, 'glass');
    W.bb(cx - hw, FL + h - 0.12, za, cx + hw, FL + h, zb, ROOF, 'metal');               // roof
    W.bb(cx - hw * 0.6, FL + h - 0.13, za + 0.1, cx + hw * 0.6, FL + h - 0.12, zb - 0.1, '#fff3d8', 'emissive');
    for (let z = za; z <= zb - 0.04; z += frame) {
      W.bb(cx - hw - 0.01, FL, z, cx - hw + 0.035, FL + h, z + 0.05, '#8d949b', 'metal');
      W.bb(cx + hw - 0.035, FL, z, cx + hw + 0.01, FL + h, z + 0.05, '#8d949b', 'metal');
    }
  };
  tunnel(1.45, 4.0, 0.42, 1.0, 0.42);
  tunnel(3.9, 5.75, 0.48, 1.08, 0.46);
  W.bb(cx - 0.5, FL - 0.14, 3.88, cx + 0.5, FL + 1.1, 3.96, '#6d747c', 'metal'); // telescoping collar
  // drive column + bogie
  const lz = 5.0;
  W.bb(cx - 0.56, FL - 0.24, lz - 0.12, cx + 0.56, FL - 0.12, lz + 0.12, DSTEEL, 'metal');
  for (const s of [-1, 1]) {
    W.cb(cx + s * 0.42, 0.28, lz, 0.12, FL - 0.52, 0.12, '#d9b62a', 'metal');
    W.cb(cx + s * 0.42, 0.55, lz, 0.07, FL - 0.75, 0.07, '#d8dce0', 'metal');
  }
  W.cb(cx, 0.2, lz, 1.05, 0.14, 0.32, DSTEEL, 'metal');
  for (const s of [-1, 1]) W.wheel(cx + s * 0.32, 0.2, lz, 0.2, 0.14, '#1c1d20', '#9aa0a6');
  W.cb(cx, 0.34, lz, 0.4, 0.22, 0.3, '#3a3e44', 'metal');
  W.cb(cx - 0.6, 0.06, lz, 0.05, 0.02, 0.5, YEL, 'std');
  // cab (wider, rotating) + canopy bellows
  W.bb(cx - 0.6, FL - 0.16, 5.75, cx + 0.6, FL, 6.75, '#6d747c', 'metal');
  W.bb(cx - 0.6, FL, 5.75, cx + 0.6, FL + 0.3, 6.75, PAN, 'metal');
  W.bb(cx - 0.6, FL + 0.3, 5.75, cx - 0.58, FL + 0.95, 6.75, GLASSC, 'glass');
  W.bb(cx + 0.58, FL + 0.3, 5.75, cx + 0.6, FL + 0.95, 6.75, GLASSC, 'glass');
  W.bb(cx - 0.6, FL + 0.95, 5.75, cx + 0.6, FL + 1.12, 6.75, ROOF, 'metal');
  W.bb(cx - 0.6, FL + 0.3, 6.7, cx - 0.35, FL + 0.95, 6.75, PAN, 'metal');
  W.bb(cx + 0.35, FL + 0.3, 6.7, cx + 0.6, FL + 0.95, 6.75, PAN, 'metal');
  W.bb(cx + 0.38, FL + 0.32, 6.2, cx + 0.56, FL + 0.6, 6.6, '#2c3036', 'std');        // control desk
  W.bb(cx + 0.4, FL + 0.6, 6.3, cx + 0.54, FL + 0.61, 6.5, '#7fe0ff', 'emissive');
  for (let i = 0; i < 4; i++) {
    const z = 6.75 + i * 0.06;
    W.bb(cx - 0.62 + i * 0.01, FL - 0.02, z, cx + 0.62 - i * 0.01, FL + 1.14 - i * 0.01, z + 0.04, i % 2 ? '#2e3136' : '#1c1e21', 'std');
  }
  W.bb(cx - 0.55, FL - 0.18, 6.75, cx + 0.55, FL - 0.02, 7.0, '#26282b', 'std');        // bumper / floor lip
  for (let i = 0; i < 6; i++) W.bb(cx - 0.55 + i * 0.185, FL - 0.18, 7.0, cx - 0.46 + i * 0.185, FL - 0.02, 7.002, YEL, 'std', { faces: only('pz'), shade: 0 });
  W.cb(cx, FL + 1.12, 6.2, 0.1, 0.06, 0.1, AMBER_L, 'emissive');
  // service stair down from the cab (+X side)
  const n = 10;
  for (let i = 0; i < n; i++) {
    const t = i / n, y = FL - (FL / n) * (i + 1), z = 5.7 - i * 0.14;
    W.bb(cx + 0.62, y, z - 0.14, cx + 0.92, y + 0.04, z, '#9aa0a6', 'metal');
    W.bb(cx + 0.9, y, z - 0.14, cx + 0.93, y + 0.5, z - 0.11, '#d9b62a', 'metal');
  }
  W.bb(cx + 0.6, FL - 0.06, 5.7, cx + 0.95, FL, 5.95, '#9aa0a6', 'metal');
  W.anchor('door', cx, FL, 7.0);
  return W.build({ footprint: [2, 7] });
}
const AMBER_L = '#ffae1a';

defineModel('stand_small', () => stand(14, 14, 'S'));
defineModel('stand_medium', () => stand(20, 20, 'M'));
defineModel('stand_large', () => stand(28, 28, 'L'));
defineModel('control_tower', controlTower);
defineModel('fire_station', fireStation);
defineModel('fuel_depot', fuelDepot);
defineModel('vehicle_depot', vehicleDepot);
defineModel('hangar', hangar);
defineModel('runway_light', runwayLight);
defineModel('windsock', windsock);
defineModel('radar', radar);
defineModel('jet_bridge', jetBridge);
