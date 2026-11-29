// Models: road + ground-support vehicles. All face +Z, origin centred at ground level (build() without footprint).
// Tinted parts (`tintGlossy`, white vertex colour): car body, bus livery band, catering box band.
// Anchors: hitch (rear tow point of baggage_tug, front tow point of pushback_tug, drawbar eye of baggage_cart),
//          hitchRear (baggage_cart rear coupling), lift (catering box front sill), top (stairs_truck platform front edge).
import { defineModel } from './library.js';
import { WB, only } from './aircraft.js';

const TIRE = '#1c1d20';
const DARK = '#2a2d31';
const GLASS = '#1d2731';
const CHROME = '#c3c8ce';
const HEAD = '#fff4d6';
const TAIL = '#ff2a22';
const AMBER = '#ffae1a';

const sideLine = (W, x0, x1, y0, y1, z0, z1, c = '#2b2e33') => {
  W.box(x1 + 0.002, y0, z0, 0.001, y1 - y0, z1 - z0, c, 'std', { faces: only('px'), shade: 0, noise: 0 });
  W.box(x0 - 0.003, y0, z0, 0.001, y1 - y0, z1 - z0, c, 'std', { faces: only('nx'), shade: 0, noise: 0 });
};

// ------------------------------------------------------------------ sedan / taxi
function sedan({ body = '#ffffff', mat = 'tintGlossy', taxi = false, seed = 3 }) {
  const W = new WB({ seed });
  const hx = 0.45;
  // wheels + arches
  for (const sx of [-1, 1]) for (const z of [0.7, -0.68]) {
    W.wheel(sx * 0.37, 0.16, z, 0.16, 0.12, TIRE, '#c9ced4');
    W.cb(sx * 0.37, 0.12, z, 0.14, 0.2, 0.36, '#121314', 'std', { noise: 0 }); // arch shadow
  }
  W.cb(0, 0.1, 0, 0.6, 0.2, 2.1, '#1b1c1f', 'std');                         // underbody
  // lower body (sills + bumper corners), shoulder, hood, trunk
  W.bb(-hx, 0.12, -0.46, hx, 0.3, 0.48, body, mat, { noise: 0 });
  W.bb(-hx + 0.01, 0.12, 0.88, hx - 0.01, 0.3, 1.06, body, mat, { noise: 0 });
  W.bb(-hx + 0.01, 0.12, -1.06, hx - 0.01, 0.3, -0.88, body, mat, { noise: 0 });
  W.bb(-hx, 0.3, -1.07, hx, 0.45, 1.05, body, mat, { noise: 0 });
  W.bb(-hx + 0.03, 0.45, 0.42, hx - 0.03, 0.48, 1.0, body, mat, { noise: 0 });           // hood
  W.bb(-hx + 0.03, 0.45, -1.02, hx - 0.03, 0.5, -0.6, body, mat, { noise: 0 });          // trunk
  // cabin greenhouse (stepped windscreen + rear window)
  const layers = [[0.45, 0.43, -0.62, 0.12], [0.57, 0.3, -0.5, 0.16]];
  layers.forEach(([y, zf, zb, lh], i) => W.bb(-hx + 0.04 + i * 0.02, y, zb, hx - 0.04 - i * 0.02, y + lh, zf, GLASS, 'glossy', { noise: 0, shade: 0 }));
  W.bb(-hx + 0.09, 0.73, -0.4, hx - 0.09, 0.765, 0.22, body, mat, { noise: 0 });         // roof
  // pillars
  for (const sx of [-1, 1]) {
    W.bb(sx * (hx - 0.035), 0.45, -0.12, sx * (hx - 0.075), 0.73, -0.05, body, mat, { noise: 0 });
    W.bb(sx * (hx - 0.05), 0.45, -0.62, sx * (hx - 0.1), 0.73, -0.44, body, mat, { noise: 0 });
  }
  // bumpers, grille, lights, plates, mirrors
  W.bb(-hx + 0.02, 0.13, 1.05, hx - 0.02, 0.27, 1.1, DARK, 'std');
  W.bb(-0.2, 0.31, 1.05, 0.2, 0.39, 1.06, '#16181b', 'glossy');
  W.bb(-hx + 0.02, 0.13, -1.1, hx - 0.02, 0.27, -1.06, DARK, 'std');
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.26, 0.34, 1.05, sx * 0.42, 0.41, 1.07, HEAD, 'emissive');
    W.bb(sx * 0.27, 0.36, -1.08, sx * 0.43, 0.42, -1.07, TAIL, 'emissive');
    W.bb(sx * 0.45, 0.5, 0.33, sx * 0.52, 0.56, 0.4, body, mat);
  }
  W.bb(-0.11, 0.17, 1.1, 0.11, 0.23, 1.11, '#e8e8e2', 'std');
  W.bb(-0.11, 0.17, -1.11, 0.11, 0.23, -1.1, '#e8e8e2', 'std');
  // door seams + handles
  sideLine(W, -hx, hx, 0.17, 0.45, 0.4, 0.41);
  sideLine(W, -hx, hx, 0.17, 0.45, -0.1, -0.09);
  sideLine(W, -hx, hx, 0.17, 0.45, -0.6, -0.59);
  for (const z of [0.25, -0.25]) { W.bb(hx, 0.39, z, hx + 0.01, 0.41, z + 0.07, CHROME, 'metal'); W.bb(-hx - 0.01, 0.39, z, -hx, 0.41, z + 0.07, CHROME, 'metal'); }
  if (taxi) {
    // roof sign + checker band
    W.bb(-0.16, 0.765, -0.14, 0.16, 0.86, 0.0, '#fff1b8', 'emissive');
    W.bb(-0.17, 0.765, -0.15, 0.17, 0.78, 0.01, '#222', 'std');
    for (let i = 0; i < 14; i++) {
      const z = -0.95 + i * 0.13, c = i % 2 ? '#141414' : '#f4f4f0';
      sideLine(W, -hx, hx, 0.36, 0.4, z, z + 0.065, c);
      sideLine(W, -hx, hx, 0.32, 0.36, z + 0.065, z + 0.13, c);
    }
  }
  return W.build();
}

// ------------------------------------------------------------------ apron shuttle bus
function bus() {
  const W = new WB({ seed: 21 });
  const hx = 0.66, z0 = -3.0, z1 = 3.0;
  const WHITE = '#eef0f2';
  for (const sx of [-1, 1]) for (const z of [2.15, -2.15]) {
    W.wheel(sx * 0.54, 0.24, z, 0.24, 0.2, TIRE, '#b9bec4');
    W.cb(sx * 0.54, 0.15, z, 0.22, 0.38, 0.56, '#111214', 'std', { noise: 0 });
  }
  W.cb(0, 0.1, 0, 1.0, 0.1, 5.8, '#1b1c1f', 'std');
  // lower body with arch cut-outs
  const segs = [[z0 + 0.04, -2.45], [-1.85, 1.85], [2.45, z1 - 0.04]];
  for (const [a, b] of segs) W.bb(-hx, 0.14, a, hx, 0.44, b, WHITE, 'glossy', { noise: 0 });
  W.bb(-hx + 0.1, 0.14, z0 + 0.1, hx - 0.1, 0.44, z1 - 0.1, WHITE, 'glossy', { noise: 0 });
  W.bb(-hx, 0.44, z0 + 0.02, hx, 0.5, z1 - 0.02, WHITE, 'glossy', { noise: 0 });
  // livery band (tinted) along the skirt
  for (const [a, b] of segs) {
    W.box(hx + 0.002, 0.2, a, 0.001, 0.16, b - a, '#ffffff', 'tintGlossy', { faces: only('px'), shade: 0, noise: 0 });
    W.box(-hx - 0.003, 0.2, a, 0.001, 0.16, b - a, '#ffffff', 'tintGlossy', { faces: only('nx'), shade: 0, noise: 0 });
  }
  // glass house
  W.bb(-hx + 0.02, 0.5, z0 + 0.06, hx - 0.02, 1.32, z1 - 0.04, GLASS, 'glossy', { noise: 0, shade: 0 });
  // window pillars
  for (let z = z0 + 0.1; z <= z1 - 0.05; z += 0.62) W.bb(-hx, 0.5, z, hx, 1.32, z + 0.06, WHITE, 'glossy', { noise: 0, shade: 0 });
  // doors (both sides): glass with frames
  for (const dz of [-1.5, 0.3, 2.0]) for (const sx of [-1, 1]) {
    const x = sx * hx;
    W.bb(x - 0.01, 0.16, dz - 0.42, x + 0.01, 1.32, dz + 0.42, '#3a4048', 'metal');
    W.bb(x - 0.012, 0.2, dz - 0.37, x + 0.012, 1.26, dz - 0.02, '#26313c', 'glossy', { shade: 0 });
    W.bb(x - 0.012, 0.2, dz + 0.02, x + 0.012, 1.26, dz + 0.37, '#26313c', 'glossy', { shade: 0 });
  }
  // roof + AC pods
  W.bb(-hx, 1.32, z0 + 0.02, hx, 1.42, z1 - 0.02, WHITE, 'glossy', { noise: 0 });
  W.bb(-hx + 0.05, 1.42, z0 + 0.1, hx - 0.05, 1.44, z1 - 0.1, '#d9dcdf', 'std');
  for (const z of [-1.6, 1.0]) { W.cb(0, 1.44, z, 0.9, 0.14, 1.1, '#c7cbcf', 'std'); W.cb(0, 1.58, z, 0.5, 0.02, 0.6, '#8d939a', 'metal'); }
  // front: windscreen, display, lights, bumper
  W.bb(-hx + 0.04, 0.55, z1 - 0.03, hx - 0.04, 1.2, z1 - 0.01, '#111820', 'glossy', { shade: 0 });
  W.bb(-0.4, 1.23, z1 - 0.02, 0.4, 1.3, z1, '#ff9a1f', 'emissive');
  W.bb(-hx + 0.02, 0.14, z1 - 0.04, hx - 0.02, 0.3, z1 + 0.04, DARK, 'std');
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.45, 0.33, z1, sx * 0.6, 0.41, z1 + 0.02, HEAD, 'emissive');
    W.bb(sx * 0.45, 0.33, z0 - 0.02, sx * 0.6, 0.45, z0, TAIL, 'emissive');
    W.bb(sx * (hx + 0.02), 0.95, z1 - 0.15, sx * (hx + 0.1), 1.15, z1 - 0.1, DARK, 'std'); // mirrors
  }
  W.bb(-hx + 0.02, 0.14, z0 - 0.04, hx - 0.02, 0.3, z0 + 0.04, DARK, 'std');
  W.bb(-hx + 0.06, 0.55, z0, hx - 0.06, 1.2, z0 + 0.02, '#111820', 'glossy', { shade: 0 });
  W.cb(0, 1.44, -2.6, 0.1, 0.06, 0.1, AMBER, 'emissive');
  return W.build();
}

// ------------------------------------------------------------------ truck chassis helper
function chassis(W, { len, z0, axles, r = 0.25, track = 0.5, dual = [] , cabZ, cabH = 1.45, cabColor = '#ffffff', cabMat = 'glossy', hx = 0.62 }) {
  W.bb(-0.42, 0.3, z0 + 0.05, 0.42, 0.48, z0 + len - 0.1, '#2b2e33', 'metal');
  axles.forEach((z) => {
    for (const sx of [-1, 1]) {
      W.wheel(sx * track, r, z, r, 0.18, TIRE, '#b8bdc3');
      if (dual.includes(z)) W.wheel(sx * (track - 0.19), r, z, r, 0.17, TIRE, '#8f959c');
      W.bb(sx * (track - 0.15), r * 2 + 0.02, z - r - 0.08, sx * (track + 0.14), r * 2 + 0.06, z + r + 0.08, '#1d1f22', 'std'); // mudguard
    }
  });
  // cab
  const [c0, c1] = cabZ;
  W.bb(-hx, 0.4, c0, hx, cabH - 0.05, c1, cabColor, cabMat, { noise: 0 });
  W.bb(-hx + 0.03, cabH - 0.05, c0 + 0.03, hx - 0.03, cabH, c1 - 0.08, cabColor, cabMat, { noise: 0 });
  // windscreen, side windows
  W.bb(-hx + 0.05, 0.92, c1 - 0.004, hx - 0.05, cabH - 0.1, c1 + 0.004, GLASS, 'glossy', { shade: 0 });
  for (const sx of [-1, 1]) W.bb(sx * (hx - 0.004), 0.92, c0 + 0.12, sx * (hx + 0.004), cabH - 0.1, c1 - 0.08, GLASS, 'glossy', { shade: 0 });
  sideLine(W, -hx, hx, 0.45, cabH - 0.1, c0 + 0.08, c0 + 0.09);
  // bumper, grille, lights, mirrors
  W.bb(-hx + 0.01, 0.3, c1 - 0.02, hx - 0.01, 0.48, c1 + 0.06, DARK, 'std');
  W.bb(-0.3, 0.55, c1, 0.3, 0.8, c1 + 0.012, '#1a1c1f', 'std');
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.42, 0.56, c1, sx * 0.58, 0.64, c1 + 0.02, HEAD, 'emissive');
    W.bb(sx * (hx + 0.02), 0.95, c1 - 0.2, sx * (hx + 0.08), 1.2, c1 - 0.14, DARK, 'std');
  }
  W.cb(0, cabH, (c0 + c1) / 2 - 0.1, 0.12, 0.07, 0.1, AMBER, 'emissive');
}

// ------------------------------------------------------------------ fuel truck (5 long)
function fuelTruck() {
  const W = new WB({ seed: 41 });
  const RED = '#c4302b';
  chassis(W, { len: 4.9, z0: -2.45, axles: [1.75, -1.15, -1.72], dual: [-1.15, -1.72], cabZ: [1.45, 2.45], cabColor: RED, hx: 0.6 });
  // tank: rounded elliptical cylinder along z
  const t0 = -2.38, t1 = 1.3;
  W.loftZ({ z0: t0, z1: t1, dz: 1 / 16, dy: 1 / 16, prof: (z) => {
    const e = Math.min(z - t0, t1 - z); const k = e < 0.18 ? 0.7 + 0.3 * Math.sqrt(e / 0.18) : 1;
    return { cy: 1.06, ry: 0.56 * k, rx: 0.6 * k, n: 2.6 };
  }, paint: (y) => (y > 0.86 && y < 0.98 ? [RED, 'glossy'] : ['#f1f2f3', 'glossy']) });
  // saddles
  for (const z of [-1.9, -0.6, 0.8]) W.cb(0, 0.46, z, 1.0, 0.2, 0.14, '#3a3e44', 'metal');
  // top catwalk, hatches, rails
  W.bb(-0.22, 1.62, -2.0, 0.22, 1.66, 0.9, '#9aa0a7', 'metal');
  for (const z of [-1.5, -0.5, 0.5]) W.cb(0, 1.66, z, 0.24, 0.05, 0.24, '#7e848b', 'metal');
  for (const sx of [-1, 1]) {
    for (let z = -1.9; z <= 0.9; z += 0.7) W.cb(sx * 0.24, 1.62, z, 0.025, 0.22, 0.025, '#d0d4d8', 'metal');
    W.bb(sx * 0.24 - 0.012, 1.82, -1.92, sx * 0.24 + 0.012, 1.845, 0.92, '#d0d4d8', 'metal');
  }
  // rear: hose cabinet, ladder, lights
  W.bb(-0.55, 0.42, -2.5, 0.55, 0.9, -2.3, '#5d636a', 'metal');
  W.bb(-0.4, 0.5, -2.52, 0.4, 0.84, -2.5, '#1e2023', 'std');
  for (let y = 0.6; y < 1.6; y += 0.15) W.bb(0.32, y, -2.46, 0.5, y + 0.025, -2.42, '#c9ced3', 'metal');
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.33, 1.0, -2.46, sx * 0.31, 1.6, -2.42, '#c9ced3', 'metal');
    W.bb(sx * 0.38, 0.32, -2.52, sx * 0.55, 0.4, -2.5, TAIL, 'emissive');
  }
  // side cabinets between axles + hazard placard
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.42, 0.34, -0.85, sx * 0.6, 0.66, 1.0, '#d9dcdf', 'metal');
    W.bb(sx * 0.6, 0.38, -0.8, sx * 0.605, 0.62, 0.95, '#b8bdc2', 'metal', { shade: 0 });
    W.bb(sx * 0.605, 1.0, -0.2, sx * 0.615, 1.2, 0.05, '#f08a1c', 'std', { shade: 0 });
  }
  return W.build();
}

// ------------------------------------------------------------------ catering high-loader
function cateringTruck() {
  const W = new WB({ seed: 43 });
  const WHITE = '#eef0f2';
  chassis(W, { len: 4.5, z0: -2.25, axles: [1.55, -1.5], dual: [-1.5], cabZ: [1.25, 2.25], cabColor: WHITE, cabH: 1.35, hx: 0.6 });
  sideLine(W, -0.6, 0.6, 0.48, 0.58, 1.25, 2.25, '#2c6fbf');
  // scissor lift (two crossed arms each side)
  const yA = 0.5, yB = 1.48, za = -1.9, zb = 0.7;
  for (const sx of [-1, 1]) {
    const n = 22;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      W.cb(sx * 0.42, yA + (yB - yA) * t - 0.04, za + (zb - za) * t, 0.06, 0.08, 0.14, '#43484f', 'metal');
      W.cb(sx * 0.42, yB - (yB - yA) * t - 0.04, za + (zb - za) * t, 0.06, 0.08, 0.14, '#43484f', 'metal');
    }
    W.cb(sx * 0.3, 0.95, -0.6, 0.06, 0.06, 0.06, '#e0b42a', 'metal');
  }
  W.cb(0, 0.92, -0.6, 0.84, 0.05, 0.05, '#2b2e33', 'metal');
  // hydraulic ram
  W.bb(-0.05, 0.5, -1.6, 0.05, 0.6, -0.2, '#c9ced3', 'metal');
  // box body
  const b0 = -2.2, b1 = 0.95, by = 1.5, bh = 1.15, hx = 0.62;
  W.bb(-hx, by - 0.08, b0, hx, by, b1 + 0.02, '#4a4f56', 'metal');
  W.bb(-hx, by, b0, hx, by + bh, b1, WHITE, 'glossy', { noise: 0 });
  W.bb(-hx + 0.02, by + bh, b0 + 0.02, hx - 0.02, by + bh + 0.03, b1 - 0.02, '#d9dcdf', 'std');
  // livery band (tinted) + roll door
  for (const sx of [-1, 1]) {
    const x = sx * (hx + 0.002) - (sx < 0 ? 0.001 : 0);
    W.box(x, by + bh - 0.3, b0 + 0.05, 0.001, 0.2, b1 - b0 - 0.1, '#ffffff', 'tintGlossy', { faces: only(sx > 0 ? 'px' : 'nx'), shade: 0, noise: 0 });
  }
  sideLine(W, -hx, hx, by + 0.08, by + bh - 0.38, -0.9, -0.88);
  sideLine(W, -hx, hx, by + 0.08, by + bh - 0.38, 0.1, 0.12);
  for (let y = by + 0.15; y < by + bh - 0.4; y += 0.09) sideLine(W, -hx, hx, y, y + 0.008, -0.88, 0.1, '#c5c9ce');
  // front service door + platform with rails over the cab roof
  W.bb(-0.3, by + 0.05, b1, 0.3, by + 1.0, b1 + 0.01, '#c9cdd2', 'metal');
  W.bb(-0.55, by - 0.04, b1, 0.55, by, b1 + 0.75, '#7d838a', 'metal');
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.55 - 0.02, by, b1 + 0.05, sx * 0.55 + 0.02, by + 0.5, b1 + 0.09, '#f0c020', 'metal');
    W.bb(sx * 0.55 - 0.02, by, b1 + 0.68, sx * 0.55 + 0.02, by + 0.5, b1 + 0.72, '#f0c020', 'metal');
    W.bb(sx * 0.55 - 0.015, by + 0.48, b1 + 0.05, sx * 0.55 + 0.015, by + 0.52, b1 + 0.72, '#f0c020', 'metal');
  }
  W.bb(-0.56, by - 0.04, b1 + 0.73, 0.56, by + 0.04, b1 + 0.77, '#1c1c1c', 'std'); // rubber bumper
  for (const sx of [-1, 1]) W.bb(sx * 0.38, 0.32, -2.28, sx * 0.55, 0.4, -2.25, TAIL, 'emissive');
  W.anchor('lift', 0, by, b1 + 0.77);
  return W.build();
}

// ------------------------------------------------------------------ baggage tractor (~1.4 long)
function baggageTug() {
  const W = new WB({ seed: 51 });
  const BODY = '#c8452c';
  for (const sx of [-1, 1]) for (const z of [0.42, -0.42]) W.wheel(sx * 0.3, 0.14, z, 0.14, 0.12, TIRE, '#c2c6cb');
  W.bb(-0.24, 0.1, -0.68, 0.24, 0.24, 0.66, '#24272b', 'metal');
  // hood / engine bay
  W.bb(-0.36, 0.22, 0.1, 0.36, 0.5, 0.7, BODY, 'glossy');
  W.bb(-0.33, 0.5, 0.14, 0.33, 0.53, 0.66, BODY, 'glossy');
  W.bb(-0.2, 0.3, 0.7, 0.2, 0.44, 0.71, '#1b1d20', 'std');
  for (const sx of [-1, 1]) W.bb(sx * 0.22, 0.36, 0.7, sx * 0.32, 0.42, 0.72, HEAD, 'emissive');
  // rear deck, fenders
  W.bb(-0.38, 0.22, -0.7, 0.38, 0.33, 0.1, BODY, 'glossy');
  for (const sx of [-1, 1]) for (const z of [0.42, -0.42]) W.bb(sx * 0.23, 0.3, z - 0.18, sx * 0.39, 0.34, z + 0.18, '#1d1f22', 'std');
  // seat, steering column, dash
  W.bb(-0.2, 0.33, -0.45, 0.2, 0.43, -0.12, '#2a2c30', 'std');
  W.bb(-0.2, 0.43, -0.48, 0.2, 0.68, -0.42, '#2a2c30', 'std');
  W.bb(-0.03, 0.5, 0.02, 0.03, 0.62, 0.08, '#1b1d20', 'std');
  W.bb(-0.11, 0.62, -0.03, 0.11, 0.64, 0.05, '#1b1d20', 'std');
  // canopy (roll cage + roof)
  for (const sx of [-1, 1]) for (const z of [0.12, -0.62]) W.cb(sx * 0.33, 0.33, z, 0.04, 0.6, 0.04, '#33373c', 'metal');
  W.bb(-0.37, 0.93, -0.66, 0.37, 0.97, 0.16, '#e9ebed', 'std');
  W.cb(0, 0.97, -0.25, 0.08, 0.05, 0.08, AMBER, 'emissive');
  W.bb(-0.33, 0.6, 0.11, 0.33, 0.9, 0.12, GLASS, 'glass');
  // tow hitch
  W.bb(-0.06, 0.16, -0.82, 0.06, 0.22, -0.68, '#4a4f55', 'metal');
  for (const sx of [-1, 1]) W.bb(sx * 0.26, 0.26, -0.71, sx * 0.34, 0.3, -0.7, TAIL, 'emissive');
  W.anchor('hitch', 0, 0.19, -0.82);
  return W.build();
}

// ------------------------------------------------------------------ baggage dolly with suitcases
function baggageCart() {
  const W = new WB({ seed: 53 });
  const FRAME = '#5a6068';
  for (const sx of [-1, 1]) for (const z of [0.5, -0.5]) {
    W.wheel(sx * 0.3, 0.09, z, 0.09, 0.07, TIRE, '#aab0b6');
    W.cb(sx * 0.3, 0.12, z, 0.03, 0.09, 0.03, FRAME, 'metal');
  }
  W.bb(-0.34, 0.18, -0.72, 0.34, 0.22, 0.72, FRAME, 'metal');
  W.bb(-0.38, 0.22, -0.75, 0.38, 0.26, 0.75, '#8c9299', 'metal'); // deck
  // rails & corner posts
  for (const sx of [-1, 1]) {
    for (const z of [-0.73, 0, 0.73]) W.cb(sx * 0.36, 0.26, z, 0.03, 0.3, 0.03, '#3d6fae', 'metal');
    W.bb(sx * 0.36 - 0.015, 0.52, -0.74, sx * 0.36 + 0.015, 0.55, 0.74, '#3d6fae', 'metal');
  }
  W.bb(-0.37, 0.26, -0.76, 0.37, 0.56, -0.73, '#3d6fae', 'metal');
  // drawbar
  W.bb(-0.03, 0.12, 0.72, 0.03, 0.16, 1.12, '#2b2e33', 'metal');
  W.bb(-0.06, 0.11, 1.1, 0.06, 0.17, 1.16, '#2b2e33', 'metal');
  W.bb(-0.04, 0.16, -0.82, 0.04, 0.2, -0.72, '#2b2e33', 'metal');
  // suitcases
  const cases = [
    [-0.17, 0.26, -0.5, 0.26, 0.16, 0.36, '#2c3e66'], [0.15, 0.26, -0.48, 0.3, 0.2, 0.42, '#a8322d'],
    [-0.15, 0.26, -0.04, 0.3, 0.22, 0.4, '#24272b'], [0.16, 0.26, 0.02, 0.26, 0.15, 0.36, '#2f7d78'],
    [-0.14, 0.26, 0.46, 0.28, 0.18, 0.38, '#7b7f86'], [0.17, 0.26, 0.48, 0.24, 0.24, 0.34, '#d08b2a'],
    [-0.05, 0.42, -0.25, 0.42, 0.14, 0.3, '#5b4a7a'], [0.02, 0.4, 0.28, 0.36, 0.12, 0.28, '#3d6a3a'],
  ];
  for (const [x, y, z, w, h, d, c] of cases) {
    W.cb(x, y, z, w, h, d, c, 'std', { noise: 0.06 });
    W.cb(x, y + h, z, w * 0.35, 0.025, 0.03, '#1c1c1c', 'std');
  }
  W.anchor('hitch', 0, 0.14, 1.16);
  W.anchor('hitchRear', 0, 0.18, -0.82);
  return W.build();
}

// ------------------------------------------------------------------ pushback tug (low, wide, yellow)
function pushbackTug() {
  const W = new WB({ seed: 61 });
  const Y = '#efb714';
  for (const sx of [-1, 1]) for (const z of [0.6, -0.6]) {
    W.wheel(sx * 0.5, 0.22, z, 0.22, 0.2, TIRE, '#9aa0a6');
    W.cb(sx * 0.5, 0.06, z, 0.24, 0.42, 0.5, '#141517', 'std', { noise: 0 });
  }
  // body with arch cut-outs
  W.bb(-0.62, 0.14, -0.32, 0.62, 0.46, 0.32, Y, 'glossy');
  W.bb(-0.62, 0.14, 0.88, 0.62, 0.42, 1.02, Y, 'glossy');
  W.bb(-0.62, 0.14, -1.02, 0.62, 0.46, -0.88, Y, 'glossy');
  W.bb(-0.36, 0.14, -0.95, 0.36, 0.46, 0.95, Y, 'glossy');
  W.bb(-0.64, 0.46, -1.02, 0.64, 0.5, 0.86, Y, 'glossy');
  W.bb(-0.6, 0.42, 0.86, 0.6, 0.46, 1.0, Y, 'glossy');
  // front bumper with chevrons + tow pin
  W.bb(-0.64, 0.14, 1.02, 0.64, 0.34, 1.1, '#18191b', 'std');
  for (let i = 0; i < 8; i++) {
    const x = -0.6 + i * 0.15;
    W.bb(x, 0.36, 1.0, x + 0.075, 0.44, 1.005, '#141414', 'std', { faces: only('pz'), shade: 0 });
  }
  W.bb(-0.08, 0.18, 1.1, 0.08, 0.26, 1.22, '#3b3f45', 'metal');
  // sunken cab
  W.bb(-0.34, 0.5, -0.75, 0.34, 0.58, 0.05, '#3a3e44', 'metal');
  W.bb(-0.3, 0.58, -0.7, 0.3, 0.88, 0.0, GLASS, 'glossy', { shade: 0 });
  for (const sx of [-1, 1]) for (const z of [-0.72, -0.02]) W.cb(sx * 0.31, 0.58, z, 0.04, 0.32, 0.04, Y, 'glossy');
  W.bb(-0.35, 0.88, -0.76, 0.35, 0.93, 0.06, Y, 'glossy');
  W.cb(0, 0.93, -0.4, 0.09, 0.06, 0.09, AMBER, 'emissive');
  // lights, rear grille, step
  for (const sx of [-1, 1]) {
    W.bb(sx * 0.42, 0.36, 1.0, sx * 0.56, 0.42, 1.02, HEAD, 'emissive');
    W.bb(sx * 0.42, 0.36, -1.04, sx * 0.56, 0.42, -1.02, TAIL, 'emissive');
  }
  W.bb(-0.3, 0.2, -1.04, 0.3, 0.32, -1.02, '#1a1b1d', 'std');
  W.bb(-0.64, 0.5, 0.35, -0.62, 0.502, 0.8, '#202124', 'std');
  W.anchor('hitch', 0, 0.22, 1.22);
  return W.build();
}

// ------------------------------------------------------------------ passenger stairs truck
function stairsTruck() {
  const W = new WB({ seed: 71 });
  const WHITE = '#eef0f2', STEEL = '#c2c7cc', STR = '#d7dadd';
  chassis(W, { len: 3.5, z0: -1.75, axles: [1.1, -1.15], r: 0.2, track: 0.42, cabZ: [0.75, 1.75], cabColor: WHITE, cabH: 1.12, hx: 0.5 });
  sideLine(W, -0.5, 0.5, 0.42, 0.52, 0.75, 1.75, '#e0b020');
  // stairs from the rear (low) up to the platform over the cab
  const zs = -1.7, ze = 1.45, ys = 0.62, ye = 1.6, n = 12;
  const x0 = -0.3, x1 = 0.34;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const z = zs + (ze - zs) * t0, y = ys + (ye - ys) * t1;
    W.bb(x0, y - 0.035, z, x1, y, z + (ze - zs) / n + 0.02, STEEL, 'metal');
    for (const sx of [x0 - 0.04, x1]) W.bb(sx, y - 0.14, z, sx + 0.04, y + 0.03, z + (ze - zs) / n + 0.01, STR, 'glossy');
  }
  // platform at the top front + handrails
  const pz0 = ze, pz1 = 2.25;
  W.bb(x0 - 0.04, ye - 0.06, pz0, x1 + 0.04, ye, pz1, '#9fa5ac', 'metal');
  W.bb(x0 - 0.04, ye - 0.12, pz1 - 0.02, x1 + 0.04, ye, pz1 + 0.05, '#1c1c1c', 'std');
  for (const sx of [x0 - 0.04, x1 + 0.02]) {
    for (let i = 0; i <= n; i += 3) {
      const t = i / n; const z = zs + (ze - zs) * t + 0.08, y = ys + (ye - ys) * Math.min(1, t + 1 / n);
      W.bb(sx, y, z, sx + 0.025, y + 0.5, z + 0.025, '#f0c020', 'metal');
    }
    for (let i = 0; i < 20; i++) {
      const t = i / 20; const z = zs + (ze - zs) * t + 0.08, y = ys + (ye - ys) * t + 0.5 + (ye - ys) / n;
      W.bb(sx, y, z, sx + 0.025, y + 0.035, z + (ze - zs) / 20 + 0.01, '#f0c020', 'metal');
    }
    W.bb(sx, ye, pz1 - 0.3, sx + 0.025, ye + 0.55, pz1 - 0.27, '#f0c020', 'metal');
    W.bb(sx, ye + 0.52, ze + 0.05, sx + 0.025, ye + 0.555, pz1 - 0.27, '#f0c020', 'metal');
  }
  // support frame under the stairs
  for (const z of [-0.7, 0.4]) for (const sx of [x0, x1 - 0.05]) {
    const t = (z - zs) / (ze - zs); const y = ys + (ye - ys) * t;
    W.bb(sx, 0.48, z, sx + 0.05, y - 0.1, z + 0.05, '#80868d', 'metal');
  }
  W.bb(x0, 0.48, -1.75, x1, 0.62, -1.4, '#80868d', 'metal');
  W.bb(x0 + 0.03, 1.12, 0.9, x1 - 0.03, ye - 0.06, 1.0, '#80868d', 'metal');
  for (const sx of [-1, 1]) W.bb(sx * 0.3, 0.32, -1.78, sx * 0.45, 0.4, -1.75, TAIL, 'emissive');
  W.anchor('top', 0, ye, pz1 + 0.05);
  return W.build();
}

defineModel('car', () => sedan({ body: '#ffffff', mat: 'tintGlossy' }));
defineModel('taxi', () => sedan({ body: '#f2c12e', mat: 'glossy', taxi: true, seed: 5 }));
defineModel('bus', bus);
defineModel('baggage_tug', baggageTug);
defineModel('baggage_cart', baggageCart);
defineModel('fuel_truck', fuelTruck);
defineModel('catering_truck', cateringTruck);
defineModel('pushback_tug', pushbackTug);
defineModel('stairs_truck', stairsTruck);
