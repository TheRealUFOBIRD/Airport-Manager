// Models: terminal (see ARCHITECTURE.md §8)
// Also exports small authoring helpers shared by the other "Models B" files
// (voxel font, round/stadium shapes from row boxes, chairs, screens).
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';

// ------------------------------------------------------------------ shared helpers
export const FLAT = { noise: 0, shade: 0 };
export const STEEL = '#b9bfc6';
export const STEEL_DARK = '#5f666f';
export const BLACK = '#1c1e22';

// 7-row voxel font ('#' = pixel). Variable glyph width.
const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#..##', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  i: ['.#.', '...', '##.', '.#.', '.#.', '.#.', '###'],
  '^': ['...#...', '..###..', '..###..', '#######', '...#...', '..###..', '..#.#..'], // aeroplane
  '%': ['.#####.', '#.#.#.#', '#######', '#######', '#######', '.#...#.', '.......'], // bus
};
const glyph = (ch) => FONT[ch] || FONT[' '];

export function textWidth(str, px, gap = 1) {
  let w = 0;
  for (const ch of str) w += glyph(ch)[0].length + gap;
  return Math.max(0, w - gap) * px;
}

/** Voxel text on the XY plane facing +Z (mirror:true reads correctly from -Z). (x,y) = bottom-left. */
export function drawText(b, str, x, y, z, px, depth, color, mat = 'emissive', { mirror = false, gap = 1 } = {}) {
  const W = textWidth(str, px, gap);
  let cx = 0;
  for (const ch of str) {
    const g = glyph(ch), H = g.length, gw = g[0].length;
    for (let r = 0; r < H; r++) {
      const row = g[r];
      let c = 0;
      while (c < gw) {
        if (row[c] !== '#') { c++; continue; }
        let e = c;
        while (e < gw && row[e] === '#') e++;
        const lx = (cx + c) * px, len = (e - c) * px;
        const bx = mirror ? x + W - lx - len : x + lx;
        b.box(bx, y + (H - 1 - r) * px, z, len, px, depth, color, mat, FLAT);
        c = e;
      }
    }
    cx += gw + gap;
  }
  return W;
}

/**
 * Round (or stadium, opts.L = straight half-length along x) disc / ring made of one box per z-row.
 * Very cheap compared to grid voxels. ro outer radius, ri inner radius (0 = solid).
 */
export function discRows(b, cx, cz, ro, ri, y, h, color, mat = 'std', opts = {}) {
  const { L = 0, rowFilter = null, boxOpts = { noise: 0.012 }, snap = 0.5 } = opts;
  for (let z = Math.floor(cz - ro); z < Math.ceil(cz + ro); z++) {
    const dz = z + 0.5 - cz;
    if (Math.abs(dz) >= ro) continue;
    if (rowFilter && !rowFilter(dz)) continue;
    const xo = Math.sqrt(ro * ro - dz * dz);
    const segs = [];
    if (ri > 0 && Math.abs(dz) < ri) {
      const xi = Math.sqrt(ri * ri - dz * dz);
      segs.push([cx - L - xo, cx - L - xi], [cx + L + xi, cx + L + xo]);
    } else segs.push([cx - L - xo, cx + L + xo]);
    for (let [a, e] of segs) {
      if (snap) { a = Math.round(a / snap) * snap; e = Math.round(e / snap) * snap; }
      if (e - a > 0.01) b.box(a, y, z, e - a, h, 1, color, mat, boxOpts);
    }
  }
  return b;
}

/** Simple chair. Person sits at (cx, cz) facing dir (+1 = +Z, -1 = -Z). Seat top at seatY. */
export function chair(b, cx, cz, dir = 1, o = {}) {
  const seatY = o.seatY ?? 3.6, w = o.w ?? 5.4, frame = o.frame ?? '#3a3f46', fm = o.frameMat ?? 'metal';
  const seat = o.seat ?? '#5b6b7d', back = o.back ?? seat, backH = o.backH ?? 5.2;
  const z0 = dir > 0 ? cz - 2.4 : cz - 3.2;     // seat pan [z0, z0 + 5.6]
  const zb = dir > 0 ? cz - 3.0 : cz + 2.4;     // backrest [zb, zb + 0.6]
  b.box(cx - w / 2, seatY - 0.7, z0, w, 0.7, 5.6, seat);
  for (const lx of [cx - w / 2 + 0.3, cx + w / 2 - 0.7]) for (const lz of [z0 + 0.3, z0 + 4.9]) {
    b.box(lx, 0, lz, 0.4, seatY - 0.7, 0.4, frame, fm);
  }
  b.box(cx - w / 2 + 0.2, seatY - 0.1, zb, w - 0.4, backH, 0.6, back);
  if (o.backFrame !== false) b.box(cx - w / 2 + 0.4, seatY - 0.6, zb + (dir > 0 ? 0.1 : 0.1), w - 0.8, 0.5, 0.4, frame, fm);
  return b;
}

/** Monitor on a small stand. Screen faces dir (+1 = +Z, -1 = -Z). (x, y, z) = min corner of the housing. */
export function monitor(b, x, y, z, w = 4.4, h = 3, dir = -1, screen = '#5f9ee0') {
  b.box(x + w / 2 - 0.6, y, z - 0.3, 1.2, 0.25, 1.4, BLACK);
  b.box(x + w / 2 - 0.25, y + 0.25, z + 0.2, 0.5, 1, 0.4, BLACK);
  b.box(x, y + 1, z, w, h, 0.6, BLACK);
  const sz = dir > 0 ? z + 0.6 : z - 0.08;
  b.box(x + 0.25, y + 1.25, sz, w - 0.5, h - 0.5, 0.08, screen, 'emissive', FLAT);
  const dz = dir > 0 ? sz + 0.08 : sz - 0.05;
  b.box(x + 0.45, y + h + 0.25 - 0.9, dz, (w - 0.9) * 0.6, 0.35, 0.05, '#e6f2ff', 'emissive', FLAT);
  b.box(x + 0.45, y + 1.5, dz, (w - 0.9) * 0.8, 0.25, 0.05, '#bcd8f5', 'emissive', FLAT);
  return b;
}

/** Plastic security tray (open box). */
export function tray(b, x, y, z, w = 8, d = 6, c = '#59616b') {
  b.box(x, y, z, w, 0.3, d, c);
  b.box(x, y + 0.3, z, w, 0.9, 0.4, c); b.box(x, y + 0.3, z + d - 0.4, w, 0.9, 0.4, c);
  b.box(x, y + 0.3, z + 0.4, 0.4, 0.9, d - 0.8, c); b.box(x + w - 0.4, y + 0.3, z + 0.4, 0.4, 0.9, d - 0.8, c);
  return b;
}

// ------------------------------------------------------------------ check-in desk  [1,2]
// staff stands on tile ly=0 (z 0..16, kept free); passengers at ly=2 (in front).
defineModel('checkin_desk', () => {
  const b = new VoxelBuilder({ seed: 101 });
  const lam = '#e6e2da', wood = '#8c6a48', stone = '#cfc8bb';
  // counter body + kick
  b.box(1.3, 0, 18.8, 9, 0.7, 10.4, '#2a2d31');
  b.box(1, 0.7, 18.5, 9.6, 6.3, 11, lam);
  b.box(0.8, 7, 18.2, 10, 0.5, 11.5, '#d8d4cc');                    // work top (staff side) y 7.5
  b.box(1, 1, 29.5, 9.6, 6.6, 0.6, wood);                            // wood front panel
  b.box(1, 3.2, 30.1, 9.6, 0.5, 0.1, '#2a5fa8', 'std', FLAT);        // accent stripe
  b.box(0.8, 7.5, 26, 10, 1.1, 1.2, lam);                            // ledge upstand
  b.box(0.6, 8.6, 25.6, 10.3, 0.4, 5.2, stone);                      // transaction ledge y 9.0
  // staff side: monitor, keyboard, printer, card reader
  monitor(b, 2.3, 7.5, 22.6, 4.6, 3.2, -1);
  b.box(2.6, 7.5, 19.3, 4, 0.3, 1.5, '#2b2e33');
  b.box(7.6, 7.5, 19.2, 2.3, 1.4, 2.2, '#3a3e45');
  b.box(7.9, 8.9, 19.4, 1.7, 0.15, 1.4, '#f4f4f0');                  // boarding pass on printer
  // bag drop: scale + belt (x 10.8..15.2) leading to the back shroud (connect conveyors behind)
  b.box(10.8, 0, 18, 4.4, 2.7, 13.4, '#8d939b', 'metal');
  b.box(11.2, 2.7, 18.1, 3.6, 0.35, 13.1, '#232528');
  for (let z = 19; z < 31; z += 1.6) b.box(11.2, 3.05, z, 3.6, 0.08, 0.5, '#18191b', 'std', FLAT);
  b.box(10.7, 2.7, 18, 0.45, 1.1, 13.4, STEEL, 'metal');
  b.box(14.85, 2.7, 18, 0.45, 1.1, 13.4, STEEL, 'metal');
  b.box(10.6, 0, 16.4, 4.8, 7.2, 1.6, '#6b727b', 'metal');            // shroud
  b.box(11.3, 3.0, 18, 3.4, 3.2, 0.08, '#121417', 'std', FLAT);       // opening
  for (let i = 0; i < 4; i++) b.box(11.35 + i * 0.85, 3.2, 18.08, 0.78, 2.9, 0.08, i % 2 ? '#2a2c30' : '#34373c', 'std', FLAT);
  // scale display facing the passenger
  b.box(8.6, 9.0, 28.6, 2, 1.3, 1, BLACK);
  b.box(8.8, 9.25, 29.6, 1.6, 0.8, 0.08, '#57e08a', 'emissive', FLAT);
  // desk sign on a mast at the back
  b.box(1.4, 7.5, 16.8, 0.8, 11.5, 0.8, '#3a3f46', 'metal');
  b.box(0.8, 17.5, 16.6, 10, 4.4, 1.2, '#1d2025');
  b.box(1.1, 17.8, 17.8, 9.4, 3.8, 0.08, '#174a8c', 'emissive', FLAT);
  drawText(b, '^', 1.8, 18.3, 17.88, 0.4, 0.06, '#ffffff');
  drawText(b, '12', 5.4, 18.3, 17.88, 0.42, 0.06, '#ffffff');
  return b.build({ footprint: [1, 2] });
});

// ------------------------------------------------------------------ self check-in kiosk  [1,1]
defineModel('self_checkin', () => {
  const b = new VoxelBuilder({ seed: 102 });
  const white = '#ebebe7';
  b.box(3.6, 0, 3.6, 8.8, 0.5, 8, '#3a3e44', 'metal');
  b.box(5, 0.5, 4.8, 6, 7.2, 5, white);
  b.box(4.6, 0.5, 9.6, 6.8, 0.5, 0.5, '#2a6fd6', 'std', FLAT);           // kick light strip
  b.box(6, 5.6, 9.8, 4, 0.35, 0.2, '#111');                               // receipt slot
  b.box(4, 7.7, 4, 8, 5.6, 7.6, white);                                   // head
  b.box(3.9, 7.7, 4.4, 0.12, 5.6, 6.6, '#2a6fd6', 'std', FLAT);           // side accents
  b.box(11.98, 7.7, 4.4, 0.12, 5.6, 6.6, '#2a6fd6', 'std', FLAT);
  b.box(4.5, 8.2, 11.6, 7, 4.6, 0.3, BLACK);                              // bezel
  b.box(4.9, 8.6, 11.9, 6.2, 3.8, 0.08, '#2f7fe0', 'emissive', FLAT);     // screen
  b.box(5.1, 11.6, 11.98, 5.8, 0.6, 0.05, '#e8f4ff', 'emissive', FLAT);
  b.box(5.3, 9.6, 11.98, 2.4, 1.4, 0.05, '#9fd0ff', 'emissive', FLAT);
  b.box(8.3, 9.6, 11.98, 2.4, 1.4, 0.05, '#9fd0ff', 'emissive', FLAT);
  b.box(5.3, 8.9, 11.98, 5.4, 0.4, 0.05, '#5fe08a', 'emissive', FLAT);
  b.box(4.2, 7.2, 11.6, 7.6, 0.5, 2.2, '#cfd3d8', 'metal');               // passport ledge
  b.box(9.6, 7.7, 12.2, 1.6, 0.2, 1.2, '#22252a');                        // scanner glass
  b.box(4, 13.3, 4, 8, 1.6, 7.6, '#1f5cb8');                              // header
  b.box(4.3, 13.6, 11.6, 7.4, 1, 0.08, '#a8d4ff', 'emissive', FLAT);
  drawText(b, '^', 7.0, 13.65, 11.68, 0.13, 0.05, '#1f5cb8');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ security parts
function xrayMachine(b) {
  const body = '#d8dbd5', dark = '#4a5058';
  for (const [z0, z1] of [[33, 47], [1, 15]]) {          // entry (front) and exit (back) roller tables
    const len = z1 - z0;
    b.box(2, 6, z0, 1, 1.4, len, STEEL, 'metal');
    b.box(13, 6, z0, 1, 1.4, len, STEEL, 'metal');
    for (let z = z0 + 0.4; z < z1 - 0.6; z += 1.5) b.box(3, 6.4, z, 10, 0.8, 0.9, '#cdd2d8', 'metal', { noise: 0.01 });
    for (const lz of [z0 + 0.6, z1 - 1.6]) for (const lx of [2.1, 12.9]) b.box(lx, 0, lz, 1, 6, 1, STEEL_DARK, 'metal');
    b.box(2.6, 1.4, z0 + 1, 10.8, 0.4, len - 2, STEEL_DARK, 'metal');
  }
  // tunnel housing z 15..33
  b.box(1.4, 0, 15.4, 13.2, 0.8, 17.2, '#2b2e33');
  b.box(1, 0.8, 15, 14, 5.6, 18, body);
  b.box(1, 6.4, 15, 1.6, 7.4, 18, body);
  b.box(13.4, 6.4, 15, 1.6, 7.4, 18, body);
  b.box(1, 13.8, 15, 14, 3.4, 18, body);
  b.box(2.6, 6.4, 15, 10.8, 0.5, 18, '#24272b');
  b.box(0.9, 10.6, 15.4, 0.1, 0.8, 17.2, '#2a6fd6', 'std', FLAT);
  b.box(15, 10.6, 15.4, 0.1, 0.8, 17.2, '#2a6fd6', 'std', FLAT);
  b.box(0.9, 0.8, 15.4, 0.1, 1.2, 17.2, dark, 'std', FLAT);
  b.box(15, 0.8, 15.4, 0.1, 1.2, 17.2, dark, 'std', FLAT);
  for (const z of [33, 14.88]) for (let i = 0; i < 6; i++) {
    b.box(2.65 + i * 1.8, 7.0, z, 1.72, 6.7, 0.12, i % 2 ? '#2a2d31' : '#383c42', 'std', FLAT);
  }
  b.box(1, 17.2, 28.5, 4.5, 0.7, 3.5, '#2b2e33');                      // top control box
  b.box(1.8, 17.9, 29.4, 1.2, 0.5, 1.2, '#d02b2b');                     // e-stop
  b.box(3.4, 17.9, 29.6, 1.4, 0.2, 1, '#5fe08a', 'emissive', FLAT);
  b.box(4, 17.2, 17, 8, 0.4, 6, '#c9ccc6');                             // top vent
  for (let i = 0; i < 4; i++) b.box(4.4, 17.6, 17.6 + i * 1.3, 7.2, 0.12, 0.5, '#7a7f86', 'std', FLAT);
  // trays + luggage
  tray(b, 4, 7.2, 37.5);
  b.box(5, 7.5, 38.5, 4.4, 1.8, 3, '#2d3a4f');                          // bag in tray
  b.box(6.4, 9.3, 39.3, 1.6, 0.4, 0.5, '#151515');
  tray(b, 4, 7.2, 4, 8, 6, '#59616b');
  b.box(5, 7.5, 5, 2.2, 0.6, 1.6, '#262626'); b.box(7.8, 7.5, 6.4, 1.6, 0.4, 2.4, '#8a6a3a');
}

function metalDetector(b) {
  const c = '#e6e6e1';
  b.box(16.6, 1, 22, 2.8, 19, 4, c);
  b.box(28.6, 1, 22, 2.8, 19, 4, c);
  b.box(16.4, 0, 21.8, 3.2, 1, 4.4, '#4a5058');
  b.box(28.4, 0, 21.8, 3.2, 1, 4.4, '#4a5058');
  b.box(16.6, 20, 21.8, 14.8, 2.8, 4.4, c);
  b.box(19.5, 20.9, 26.2, 9, 0.9, 0.08, '#2b2e33', 'std', FLAT);
  b.box(20, 21.1, 26.28, 6.4, 0.5, 0.06, '#43ff86', 'emissive', FLAT);
  b.box(26.9, 21.1, 26.28, 1.2, 0.5, 0.06, '#ff4a3a', 'emissive', FLAT);
  b.box(19.5, 20.9, 21.72, 9, 0.9, 0.08, '#2b2e33', 'std', FLAT);
  b.box(19.4, 2, 23, 0.08, 16, 2, '#86d4ff', 'emissive', FLAT);           // inner LED bars
  b.box(28.52, 2, 23, 0.08, 16, 2, '#86d4ff', 'emissive', FLAT);
  b.box(31.4, 9, 23, 0.8, 3, 2, '#2b2e33');
  b.box(32.2, 10, 23.5, 0.06, 1, 1, '#5fe08a', 'emissive', FLAT);
}

function laneRunner(b) {
  b.box(16.6, 0, 0.3, 14.8, 0.25, 47.4, '#3a3f46', 'std', { noise: 0, shade: 0 });
  b.box(16.6, 0.25, 0.3, 0.5, 0.05, 47.4, '#d9b02c', 'std', FLAT);
  b.box(30.9, 0.25, 0.3, 0.5, 0.05, 47.4, '#d9b02c', 'std', FLAT);
  for (const z of [34, 42]) {                                            // footprint marks
    b.box(21.4, 0.25, z, 1.2, 0.05, 2.2, '#e8e8e2', 'std', FLAT);
    b.box(25.4, 0.25, z + 0.6, 1.2, 0.05, 2.2, '#e8e8e2', 'std', FLAT);
  }
}

function securityStaffArea(b) {
  // operator desk on tile (2,0), monitors face the staff spot (2,1)
  b.box(34, 0, 3, 12, 6.6, 6, '#d8dbd5');
  b.box(33.8, 6.6, 2.8, 12.4, 0.5, 6.6, '#3a3f46');
  for (const mx of [34.6, 40.2]) {
    b.box(mx, 7.1, 4.2, 4.8, 3.6, 0.7, BLACK);
    b.box(mx + 0.3, 7.4, 4.9, 4.2, 3.0, 0.08, '#16263a', 'emissive', FLAT);
    b.box(mx + 0.7, 8.0, 4.98, 1.8, 1.3, 0.05, '#e08a2a', 'emissive', FLAT);
    b.box(mx + 2.6, 8.5, 4.98, 1.3, 1.5, 0.05, '#3fb0e0', 'emissive', FLAT);
    b.box(mx + 1.0, 9.5, 4.98, 2.4, 0.5, 0.05, '#6fe07a', 'emissive', FLAT);
  }
  b.box(36.5, 7.1, 6.4, 5, 0.3, 1.6, '#2b2e33');
  b.box(43.2, 7.1, 6.6, 1.2, 2.6, 0.5, '#26292d');                      // hand wand
  // tray return table on tile (2,2)
  b.box(35, 5, 35, 10, 0.6, 8, STEEL, 'metal');
  for (const [lx, lz] of [[35.4, 35.4], [43.8, 35.4], [35.4, 41.8], [43.8, 41.8]]) b.box(lx, 0, lz, 0.8, 5, 0.8, STEEL_DARK, 'metal');
  for (let i = 0; i < 4; i++) tray(b, 36, 5.6 + i * 1.25, 36, 8, 6, i % 2 ? '#59616b' : '#535b65');
  // lane sign post at the entry
  b.box(33.2, 0, 45.5, 0.8, 15, 0.8, STEEL_DARK, 'metal');
  b.box(32.6, 15, 45.3, 6, 3.4, 1.2, BLACK);
  b.box(32.9, 15.3, 46.5, 5.4, 2.8, 0.08, '#1f5cb8', 'emissive', FLAT);
  drawText(b, '1', 34.8, 15.6, 46.58, 0.32, 0.05, '#ffffff');
}

// ------------------------------------------------------------------ security checkpoint  [3,3]
// lane lx=1 walkable (x 16..32), staff spot (2,1), x-ray belt on lx=0.
defineModel('security_checkpoint', () => {
  const b = new VoxelBuilder({ seed: 103 });
  laneRunner(b);
  xrayMachine(b);
  metalDetector(b);
  securityStaffArea(b);
  return b.build({ footprint: [3, 3] });
});

// ------------------------------------------------------------------ body scanner lane  [3,3]
defineModel('body_scanner', () => {
  const b = new VoxelBuilder({ seed: 104 });
  laneRunner(b);
  xrayMachine(b);
  securityStaffArea(b);
  const cx = 24, cz = 24, white = '#ecedea';
  discRows(b, cx, cz, 8, 0, 0, 0.6, '#8f969e', 'metal');
  discRows(b, cx, cz, 8, 6.3, 0.6, 19.6, white, 'std', { rowFilter: (dz) => Math.abs(dz) < 4.6 });
  discRows(b, cx, cz, 8, 6.9, 0.6, 19.6, '#cfe6f2', 'glass', { rowFilter: (dz) => Math.abs(dz) >= 4.6 && Math.abs(dz) < 5.8 });
  discRows(b, cx, cz, 8.4, 0, 20.2, 1.8, white);
  discRows(b, cx, cz, 8.5, 0, 22, 0.4, '#2a6fd6');
  discRows(b, cx, cz, 7.6, 6.6, 20.0, 0.2, '#8fd8ff', 'emissive', { boxOpts: FLAT });
  b.box(17.5, 3, 23, 0.08, 15, 2, '#7fd0ff', 'emissive', FLAT);           // scanning strips
  b.box(30.42, 3, 23, 0.08, 15, 2, '#7fd0ff', 'emissive', FLAT);
  b.box(21.6, 0.6, 23, 1.2, 0.1, 2, '#f2c230', 'std', FLAT);              // stand-here feet
  b.box(25.2, 0.6, 23, 1.2, 0.1, 2, '#f2c230', 'std', FLAT);
  b.box(31.2, 8, 22.6, 1, 4, 2.8, '#2b2e33');                             // status box
  b.box(32.2, 9, 23.2, 0.06, 2, 1.6, '#5fe08a', 'emissive', FLAT);
  return b.build({ footprint: [3, 3] });
});

// ------------------------------------------------------------------ information desk  [2,2]
defineModel('info_desk', () => {
  const b = new VoxelBuilder({ seed: 105 });
  const lam = '#ecebe6', wood = '#94704c', top = '#d4cdc1';
  // front counter (ly=1) + return on the right (lx=1); staff spot (0,0) stays free
  b.box(2.2, 0, 19.6, 27.6, 0.7, 9, '#2a2d31');
  b.box(2, 0.7, 19, 28, 6.6, 10, lam);
  b.box(2, 0.9, 29, 28, 6.2, 0.6, wood);
  b.box(2, 0.25, 29.6, 28, 0.3, 0.1, '#58b4ff', 'emissive', FLAT);       // kick light
  b.box(22, 0, 6, 8, 7.3, 13, lam);
  b.box(30, 0.9, 6, 0.6, 6.2, 23.6, wood);
  b.box(1.6, 7.3, 18.6, 29.2, 0.5, 11.2, top);
  b.box(21.6, 7.3, 5.6, 9.2, 0.5, 13, top);
  b.box(2, 7.8, 26.2, 28, 1.2, 1, lam);
  b.box(1.6, 9.0, 25.8, 29.2, 0.4, 4.4, top);                             // raised ledge
  monitor(b, 4, 7.8, 22.8, 4.4, 3, -1);
  monitor(b, 12, 7.8, 22.8, 4.4, 3, -1);
  b.box(4.4, 7.8, 19.6, 3.6, 0.3, 1.4, '#2b2e33');
  b.box(12.4, 7.8, 19.6, 3.6, 0.3, 1.4, '#2b2e33');
  b.box(18.5, 7.8, 19.6, 1.8, 1.0, 1.4, '#30343a');                        // phone
  // brochure stand on the ledge
  b.box(22, 9.4, 27, 6, 2.4, 1.4, '#c9ccd1', 'metal');
  for (let i = 0; i < 4; i++) b.box(22.3 + i * 1.45, 10.2, 28.4, 1.2, 1.7, 0.15, ['#d9534f', '#3a7bd5', '#5fd38a', '#f0b43c'][i], 'std', FLAT);
  // "i" pylon
  b.box(25, 7.8, 6.5, 4.4, 14, 3, '#2d3138');
  b.box(23, 19, 6.2, 8.4, 8.4, 3.6, '#2d3138');
  b.box(23.4, 19.4, 9.8, 7.6, 7.6, 0.1, '#1f6fe0', 'emissive', FLAT);
  drawText(b, 'i', 25.9, 20.3, 9.9, 0.85, 0.06, '#ffffff');
  b.box(23.4, 19.4, 6.1, 7.6, 7.6, 0.1, '#1f6fe0', 'emissive', FLAT);
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ queue barrier  [1,1]
defineModel('queue_barrier', () => {
  const b = new VoxelBuilder({ seed: 106 });
  for (const x of [2, 14]) {
    discRows(b, x, 8, 1.7, 0, 0, 0.4, '#2b2e33', 'metal', { snap: 0.25 });
    b.box(x - 0.4, 0.4, 7.6, 0.8, 7.4, 0.8, '#c7ccd2', 'metal');
    b.box(x - 0.6, 7.8, 7.4, 1.2, 0.7, 1.2, '#c7ccd2', 'metal');
    b.box(x - 0.55, 6.4, 7.45, 1.1, 1.3, 1.1, '#9aa0a8', 'metal');      // belt cassette
  }
  b.box(2.5, 6.6, 7.85, 11, 0.9, 0.3, '#24407a', 'std', { noise: 0 });
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ bench  [2,1] seats at tile centres
defineModel('bench', () => {
  const b = new VoxelBuilder({ seed: 107 });
  const cush = '#34404f', frame = '#8d949c';
  for (const x of [2, 16, 30]) {
    b.box(x - 0.5, 0, 4.8, 1, 0.5, 8.6, frame, 'metal');
    b.box(x - 0.4, 0.5, 8.2, 0.8, 2.2, 0.8, frame, 'metal');
  }
  b.box(1, 2.2, 7.7, 30, 0.7, 1.4, '#5f666f', 'metal');
  for (let i = 0; i < 2; i++) {
    const x0 = 2.2 + i * 16;
    b.box(x0, 2.7, 6, 11.6, 0.8, 7.4, cush);                                  // seat top y 3.5
    b.box(x0 + 0.2, 3.5, 6.1, 11.2, 0.06, 7.2, '#3c4a5c', 'std', FLAT);
    b.box(x0, 3.5, 4.9, 11.6, 5.4, 1.1, cush);                                // backrest
    b.box(x0, 2.9, 4.4, 11.6, 6.6, 0.5, '#7d848d', 'metal');
  }
  for (const x of [1.4, 15.4, 29.8]) {                                        // armrests
    b.box(x, 3.5, 7.8, 0.8, 1.9, 0.8, frame, 'metal');
    b.box(x - 0.1, 5.4, 5.4, 1.0, 0.4, 6.2, '#2a2d31');
  }
  return b.build({ footprint: [2, 1] });
});

// ------------------------------------------------------------------ departure board  [1,1]
function boardRows(b, x0, y0, w, z) {
  const cols = ['#ffffff', '#dfe7f0', '#f2c230'];
  for (let r = 0; r < 6; r++) {
    const y = y0 + r * 1.25;
    let x = x0;
    const segs = [[2.0, cols[0]], [4.0 + b.rand() * 1.6, cols[1]], [1.6, cols[2]], [1.8, b.rand() < 0.78 ? '#5fe08a' : '#ef5a5a']];
    const total = segs.reduce((s, q) => s + q[0], 0);
    const gapW = (w - total) / 3;
    for (const [sw, c] of segs) { b.box(x, y, z, sw, 0.55, 0.05, c, 'emissive', FLAT); x += sw + gapW; }
  }
}
defineModel('departure_board', () => {
  const b = new VoxelBuilder({ seed: 108 });
  b.box(5.5, 0, 5.5, 5, 0.6, 5, '#2b2e33', 'metal');
  b.box(7.2, 0.6, 7.2, 1.6, 22, 1.6, '#4a5058', 'metal');
  b.box(0.6, 22, 6.4, 14.8, 11.2, 2.6, '#1b1d21');
  b.box(0.6, 33.2, 6.6, 14.8, 0.4, 2.2, '#3a3e44', 'metal');
  for (const [zf, dir] of [[9.0, 1], [6.4, -1]]) {
    const bgz = dir > 0 ? zf : zf - 0.08;
    b.box(1.2, 22.6, bgz, 13.6, 10, 0.08, '#0a1830', 'emissive', FLAT);
    const tz = dir > 0 ? zf + 0.08 : zf - 0.13;
    b.box(1.5, 31.3, tz, 13, 1.0, 0.05, '#f2c230', 'emissive', FLAT);       // header
    drawText(b, '^', 1.9, 31.35, tz + (dir > 0 ? 0.05 : -0.05), 0.13, 0.05, '#0a1830');
    boardRows(b, 1.6, 23.2, 12.8, tz);
  }
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ trash bin (dual)  [1,1]
defineModel('trash_bin', () => {
  const b = new VoxelBuilder({ seed: 109 });
  b.box(1.6, 0, 5.2, 12.8, 0.4, 5.6, '#3a3e44', 'metal');
  const lids = ['#3a3f46', '#2f7d3a'];
  [5, 11].forEach((cx, i) => {
    discRows(b, cx, 8, 2.8, 0, 0.4, 6.2, '#b2b8bf', 'metal', { snap: 0.25 });
    discRows(b, cx, 8, 3.0, 0, 6.6, 0.7, lids[i], 'std', { snap: 0.25 });
    discRows(b, cx, 8, 1.5, 0, 7.3, 0.1, '#0d0e10', 'std', { snap: 0.25, boxOpts: FLAT });
    b.box(cx - 1.6, 4, 10.75, 3.2, 1.2, 0.1, lids[i], 'std', FLAT);
    b.box(cx - 0.6, 4.3, 10.85, 1.2, 0.6, 0.06, '#f2f2f2', 'std', FLAT);
  });
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ ATM  [1,1]
defineModel('atm', () => {
  const b = new VoxelBuilder({ seed: 110 });
  b.box(2, 0, 2, 12, 15.5, 7.5, '#3b4048');                                  // surround
  b.box(3.5, 0, 9.5, 9, 12.5, 2, '#c9ccd1', 'metal');                         // fascia
  b.box(3.5, 12.5, 9.5, 9, 0.6, 3, '#2b2e33');                                // hood
  b.box(4.8, 8.2, 11.5, 6.4, 3.6, 0.3, BLACK);
  b.box(5.2, 8.6, 11.8, 5.6, 2.8, 0.08, '#3f8de0', 'emissive', FLAT);
  b.box(5.5, 10.6, 11.88, 5, 0.5, 0.05, '#e6f2ff', 'emissive', FLAT);
  b.box(5.5, 9.0, 11.88, 2.2, 0.8, 0.05, '#bfe0ff', 'emissive', FLAT);
  b.box(8.3, 9.0, 11.88, 2.2, 0.8, 0.05, '#bfe0ff', 'emissive', FLAT);
  b.box(4.2, 6.2, 11.5, 7.6, 0.6, 2.4, '#9aa0a8', 'metal');                    // keypad shelf
  b.box(5, 6.8, 12.1, 3, 0.2, 1.5, '#22252a');
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b.box(5.2 + c * 0.95, 7.0, 12.2 + r * 0.45, 0.75, 0.08, 0.32, '#c9ccd1', 'std', FLAT);
  b.box(9, 7.6, 11.5, 2, 0.6, 0.25, '#4fe08a', 'emissive', FLAT);              // card slot
  b.box(5.2, 4.4, 11.5, 5.6, 0.7, 0.25, '#111214');                            // cash slot
  b.box(3.6, 0.3, 11.5, 8.8, 0.4, 0.1, '#2b2e33', 'std', FLAT);
  b.box(2, 15.5, 2, 12, 4.8, 8.2, '#1d5fb0');                                  // sign
  b.box(2.3, 15.8, 10.2, 11.4, 4.2, 0.08, '#1f6fd8', 'emissive', FLAT);
  drawText(b, 'ATM', 8 - textWidth('ATM', 0.55) / 2, 16, 10.28, 0.55, 0.06, '#ffffff');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ vending machines (drinks + snacks)  [1,1]
function vending(b, x0, body, accent, products) {
  b.box(x0 + 0.2, 0, 4.2, 6.8, 0.4, 7.6, '#151619');
  b.box(x0, 0.4, 4, 7.2, 14.6, 7.6, body);
  b.box(x0, 0.4, 11.6, 7.2, 3.6, 1.4, body);
  b.box(x0 + 0.8, 1.2, 13.0, 3.8, 1.6, 0.1, '#0f1012', 'std', FLAT);           // pickup flap
  b.box(x0, 13.6, 11.6, 7.2, 1.4, 1.4, body);
  b.box(x0 + 0.4, 13.9, 13.0, 6.4, 0.8, 0.08, accent, 'emissive', FLAT);
  b.box(x0, 4, 11.6, 0.5, 9.6, 1.4, body);
  b.box(x0 + 5, 4, 11.6, 2.2, 9.6, 1.4, shadeHex(body));
  b.box(x0 + 5.4, 9.4, 13.0, 1.4, 2.6, 0.08, '#9fe0ff', 'emissive', FLAT);       // keypad
  b.box(x0 + 5.6, 7.6, 13.0, 1.0, 0.4, 0.08, '#151515', 'std', FLAT);
  b.box(x0 + 0.5, 4, 11.6, 4.5, 9.6, 0.1, '#b9c4da', 'emissive', FLAT);           // backlit interior
  for (let r = 0; r < 5; r++) {
    const y = 4.3 + r * 1.86;
    b.box(x0 + 0.5, y, 11.7, 4.5, 0.18, 1.1, '#8d949c', 'metal');
    for (let j = 0; j < 3; j++) b.box(x0 + 0.75 + j * 1.45, y + 0.18, 11.85, 1.1, 1.3, 0.8, products[(r * 3 + j + r) % products.length]);
  }
  b.box(x0 + 0.5, 4, 12.85, 4.5, 9.6, 0.1, '#7f98a8', 'glass');
}
function shadeHex(hex) { // slightly darker variant for panels
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.round(v * 0.82)).toString(16).padStart(2, '0');
  return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
}
defineModel('vending_machine', () => {
  const b = new VoxelBuilder({ seed: 111 });
  vending(b, 0.6, '#b8262b', '#ffd2d2', ['#d93a3a', '#f2f2f2', '#3a7bd5', '#f0b43c', '#5fd38a', '#2a2a2a']);
  vending(b, 8.2, '#2a2f38', '#ffb347', ['#e07a2a', '#f0d35a', '#7a3a2a', '#d9534f', '#6b4aa8', '#3fa0c0']);
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ water fountain + bottle filler  [1,1]
defineModel('water_fountain', () => {
  const b = new VoxelBuilder({ seed: 112 });
  b.box(3, 0, 2, 10, 14.5, 2.5, '#b7bcc2', 'metal');
  b.box(3.4, 14.5, 2, 9.2, 0.5, 2.5, '#8d949c', 'metal');
  b.box(5, 0, 4.5, 6, 6.6, 3, '#9aa0a8', 'metal');                           // pedestal shroud
  b.box(3.5, 6.6, 4.5, 9, 1.4, 5.5, '#c7ccd2', 'metal');                      // basin top y 8
  b.box(4.3, 7.6, 5.2, 7.4, 0.45, 4, '#6f7780', 'metal');                     // bowl (visible inset)
  b.box(4.3, 8.0, 5.2, 7.4, 0.05, 4, '#7e8790', 'metal', FLAT);
  b.box(7.4, 8.05, 5.4, 1.2, 0.9, 1.2, '#dfe3e7', 'metal');                    // bubbler
  b.box(7.7, 8.95, 6.4, 0.6, 0.3, 0.6, '#dfe3e7', 'metal');
  b.box(12.5, 6.8, 6.2, 0.7, 0.9, 1.6, '#2b2e33');                            // push button
  // bottle filler alcove
  b.box(4.6, 9.4, 4.5, 6.8, 0.4, 2, '#7e8790', 'metal');
  b.box(4.6, 13.4, 4.5, 6.8, 0.8, 2.4, '#c7ccd2', 'metal');
  b.box(7.4, 13.0, 5.2, 1.2, 0.4, 1.2, '#dfe3e7', 'metal');
  b.box(5.4, 13.55, 6.9, 2.4, 0.5, 0.08, '#5fd0ff', 'emissive', FLAT);
  b.box(4.6, 9.8, 4.5, 6.8, 3.2, 0.05, '#8fd0ff', 'emissive', FLAT);          // backlight
  b.box(9.2, 10.4, 4.55, 1.2, 1.6, 0.05, '#2a7fd0', 'emissive', FLAT);        // water drop icon
  return b.build({ footprint: [1, 1] });
});
