// Models: decor + scenery (see ARCHITECTURE.md §8)
// Foliage uses grid voxels (face culling + AO). Trees/hedge/bush use a coarser unit to stay light.
import { defineModel } from './library.js';
import { VoxelBuilder, mix } from './voxel.js';
import { FLAT, discRows } from './terminal.js';

/** Colour function for foliage: vertical gradient + per-voxel jitter (+ optional accent voxels). */
function leaves(b, dark, light, y0, y1, accent = null, accentP = 0) {
  return (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    const r = b.rand();
    if (accent && r < accentP) return accent[Math.floor(b.rand() * accent.length)];
    return mix(dark, light, t * 0.55 + r * 0.45);
  };
}
/** Horizontal voxel disc of radius r at layer y (cells centred on (cx, cz) boundary). */
function disc(b, cx, y, cz, r, color, mat = 'std') {
  const R = Math.ceil(r);
  for (let a = -R; a < R; a++) for (let c = -R; c < R; c++) {
    if ((a + 0.5) ** 2 + (c + 0.5) ** 2 <= r * r) {
      const col = typeof color === 'function' ? color(cx + a, y, cz + c) : color;
      if (col) b.set(cx + a, y, cz + c, col, mat);
    }
  }
}

// ------------------------------------------------------------------ potted plant  [1,1]
defineModel('plant_pot', () => {
  const b = new VoxelBuilder({ seed: 901 });
  discRows(b, 8, 8, 3.6, 0, 0, 0.6, '#2a2c30', 'std', { snap: 0.25 });
  discRows(b, 8, 8, 4, 0, 0.6, 4.6, '#3b3f45', 'std', { snap: 0.25 });
  discRows(b, 8, 8, 4.4, 3.6, 5.2, 0.6, '#4a4e55', 'std', { snap: 0.25 });
  discRows(b, 8, 8, 3.6, 0, 5.0, 0.4, '#3a2a1e', 'std', { snap: 0.25 });
  const f = leaves(b, '#2c5a2a', '#6aa04a', 5, 14);
  b.ellipsoid(8, 9.5, 8, 4.6, 4.2, 4.6, f);
  b.ellipsoid(6.5, 12.5, 9, 2.6, 2.4, 2.6, f);
  b.ellipsoid(9.8, 12, 6.8, 2.4, 2.2, 2.4, f);
  for (const [x, y, z] of [[3, 9, 8], [12, 9, 7], [8, 9, 3], [7, 9, 12], [8, 14, 8], [4, 11, 5], [11, 11, 11]]) b.set(x, y, z, mix('#4a8a3a', '#7ab85a', b.rand()));
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ indoor palm  [1,1]
defineModel('palm_indoor', () => {
  const b = new VoxelBuilder({ seed: 902 });
  b.box(3.5, 0, 3.5, 9, 0.6, 9, '#2a2c30');
  b.box(3.8, 0.6, 3.8, 8.4, 5.6, 8.4, '#d8d4cc');
  b.box(3.4, 6.2, 3.4, 9.2, 0.6, 9.2, '#c9c4ba');
  b.box(4.4, 6.0, 4.4, 7.2, 0.6, 7.2, '#3a2a1e');
  for (let i = 0; i < 2; i++) b.box(4.3 + i * 4.2, 6.6, 5 + i * 3, 1.2, 0.3, 1, '#9a9890', 'std', FLAT);   // pebbles
  // segmented trunk with slight lean
  for (let s = 0; s < 9; s++) {
    const y = 6.6 + s * 1.8, off = s * 0.08;
    b.box(7.2 + off, y, 7.2, 1.6, 1.9, 1.6, s % 2 ? '#7a5a3a' : '#6a4c30', 'std', { noise: 0.05 });
    b.box(7.0 + off, y + 1.4, 7.0, 2.0, 0.4, 2.0, '#5a4028', 'std', FLAT);
  }
  // fronds
  const top = 22.8, cx = 8.6, cz = 8;
  for (let f = 0; f < 8; f++) {
    const a = f / 8 * Math.PI * 2 + 0.3, len = 6 + (f % 3) * 0.6, lift = f % 2 ? 1.5 : 0.9;
    for (let s = 0.8; s <= len; s += 0.55) {
      const x = cx + Math.cos(a) * s, z = cz + Math.sin(a) * s, y = top + lift * s - 0.2 * s * s;
      const w = s < len * 0.35 ? 1.1 : s < len - 1.2 ? 1.9 : 1.2;
      const col = mix('#2f6a2a', '#6aa84a', s / len * 0.6 + b.rand() * 0.3);
      b.box(Math.min(15.2 - w, Math.max(0.8, x - w / 2)), y, Math.min(15.2 - w, Math.max(0.8, z - w / 2)), w, 0.45, w, col, 'std', { noise: 0.04, shade: 0.1 });
    }
  }
  b.box(7.4, top - 0.4, 6.8, 2.4, 2, 2.4, '#3f7a32');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ deciduous tree  [1,1]  (~3.5 units, canopy overhangs a little)
defineModel('tree', () => {
  const b = new VoxelBuilder({ unit: 1 / 12, seed: 903 });
  const bark = '#5d4330';
  b.box(4.4, 0, 4.4, 3.2, 1.2, 3.2, '#4a3426');
  b.box(5, 0, 5, 2, 22, 2, bark, 'std', { noise: 0.04 });
  b.box(6.6, 13, 5.4, 3.6, 1.2, 1.2, bark); b.box(2.2, 15, 6, 3.4, 1.2, 1.2, bark);
  b.box(5.6, 16, 2.4, 1.2, 1.2, 3.4, bark);
  const f = leaves(b, '#2f5a25', '#79a845', 14, 42, ['#5a8a32', '#8ab850'], 0.06);
  b.ellipsoid(6, 28, 6, 7.6, 10, 7.6, f);
  b.ellipsoid(2.5, 22, 8, 4.4, 3.8, 4.4, f);
  b.ellipsoid(9.8, 21.5, 4, 4.2, 3.6, 4.2, f);
  b.ellipsoid(4.5, 36, 7.5, 4.6, 4.4, 4.6, f);
  b.ellipsoid(8.5, 34, 4.5, 4.2, 4.2, 4.2, f);
  b.ellipsoid(6, 39, 5.5, 3.2, 3.2, 3.2, f);
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ pine tree  [1,1]  (~4 units)
defineModel('tree_pine', () => {
  const b = new VoxelBuilder({ unit: 1 / 12, seed: 904 });
  b.box(5.2, 0, 5.2, 1.6, 12, 1.6, '#5a3e2c', 'std', { noise: 0.04 });
  const f = leaves(b, '#1f3d26', '#4a7a46', 6, 48, ['#2a4a2e'], 0.08);
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const y0 = 6 + t * 6, rb = 7.4 - t * 1.0;
    for (let k = 0; k < 8; k++) {
      const r = rb * (1 - k / 10.5);
      if (r < 0.7) break;
      disc(b, 6, y0 + k, 6, r, (x, y, z) => {
        const edge = Math.hypot(x + 0.5 - 6, z + 0.5 - 6) > r - 1.1;
        const c = f(x, y, z);
        return edge && k === 0 ? mix(c, '#1a3020', 0.35) : c;
      });
    }
  }
  for (let y = 43; y < 48; y++) b.set(5, y, 5, mix('#3a6a3a', '#5a8a4a', b.rand())), b.set(6, y - 1, 6, '#3a6a3a');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ trimmed hedge  [1,1]  (tiles seamlessly)
defineModel('hedge', () => {
  const b = new VoxelBuilder({ unit: 1 / 10, seed: 905 });
  const f = leaves(b, '#2b4f26', '#5f8f42', 0, 8);
  b.fill(0, 0, 0, 10, 7, 10, f);
  for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) if (b.rand() < 0.28) b.set(x, 7, z, f(x, 7, z));
  for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) if ((x === 0 || x === 9 || z === 0 || z === 9) && b.rand() < 0.2) b.set(x, 0, z, '#24401f');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ art sculpture  [2,2]
defineModel('sculpture', () => {
  const b = new VoxelBuilder({ seed: 906 });
  b.box(3, 0, 3, 26, 2, 26, '#d9d5cc', 'std', { noise: 0.01 });
  b.box(5, 2, 5, 22, 1.2, 22, '#c9c4ba', 'std', { noise: 0.01 });
  b.box(5.5, 1.2, 28.9, 6, 0.6, 0.12, '#c9a86a', 'metal', FLAT);                       // plaque
  // polished steel ring standing on edge
  const cx = 16, cy = 15.2, cz = 16, R = 9.6, r = 2.4;
  for (let y = 2; y < 29; y++) for (let x = 3; x < 29; x++) for (let z = 13; z < 19; z++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dz = z + 0.5 - cz;
    const q = Math.hypot(dx, dy) - R;
    if (q * q + dz * dz <= r * r) b.set(x, y, z, mix('#c9cfd6', '#eef2f5', (y - 3) / 26), 'metal');
  }
  // red sphere held in the ring + thin rod
  b.box(15.6, 3.2, 15.6, 0.8, 9, 0.8, '#9aa1a9', 'metal');
  b.sphere(16, 15.2, 16, 3.3, '#c0392b', 'glossy');
  // low offset blocks
  b.box(6, 3.2, 6, 5, 3, 5, '#2a2d33', 'glossy');
  b.box(21.5, 3.2, 21, 4, 5.5, 4, '#e0b52c', 'glossy');
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ planter box  [2,1]
defineModel('planter_box', () => {
  const b = new VoxelBuilder({ seed: 907 });
  b.box(1, 0, 3, 30, 4.6, 10, '#8b8a85', 'std', { noise: 0.02 });
  for (let x = 1.6; x < 30.5; x += 2) b.box(x, 0.4, 12.95, 1.6, 4, 0.12, '#9a6a3f', 'std', { noise: 0.06 });   // wood cladding
  for (let x = 1.6; x < 30.5; x += 2) b.box(x, 0.4, 2.93, 1.6, 4, 0.12, '#9a6a3f', 'std', { noise: 0.06 });
  b.box(0.8, 4.6, 2.8, 30.4, 0.7, 1, '#a19f99'); b.box(0.8, 4.6, 12.2, 30.4, 0.7, 1, '#a19f99');
  b.box(0.8, 4.6, 3.8, 1, 0.7, 8.4, '#a19f99'); b.box(30.2, 4.6, 3.8, 1, 0.7, 8.4, '#a19f99');
  b.box(1.8, 4.6, 3.8, 28.4, 0.4, 8.4, '#3a2a1e');
  const f = leaves(b, '#2f5a2a', '#6aa04a', 5, 11, ['#e07a9a', '#f2d35a', '#f4f4f0'], 0.07);
  [[5.5, 4.2], [12, 3.6], [19.5, 4.0], [26.5, 3.8]].forEach(([x, rr], i) => {
    b.ellipsoid(x, 7.2 + (i % 2) * 0.4, 8, rr, 3.2 + (i % 2) * 0.6, 3.6, f);
  });
  return b.build({ footprint: [2, 1] });
});

// ------------------------------------------------------------------ scenery: bush (no footprint, centred)
defineModel('bush', () => {
  const b = new VoxelBuilder({ unit: 1 / 12, seed: 908 });
  const f = leaves(b, '#2c5226', '#6a9a45', 0, 6, ['#7aaa50'], 0.06);
  b.ellipsoid(0, 3, 0, 4.4, 3.4, 4.0, f);
  b.ellipsoid(3.2, 2.4, 1.2, 3.0, 2.5, 3.0, f);
  b.ellipsoid(-2.8, 2.2, -1.4, 3.0, 2.4, 2.8, f);
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) { const v = b.get(x, 0, z); if (v) b.set(x, 0, z, '#24401f'); }
  return b.build();
});

// ------------------------------------------------------------------ scenery: rock (no footprint, centred)
defineModel('rock', () => {
  const b = new VoxelBuilder({ seed: 909 });
  const blobs = [[0, 2, 0, 5, 3.6, 4.2], [4, 1.5, 2, 3.2, 2.4, 3], [-3.5, 1.2, -2.5, 2.6, 2, 2.4]];
  for (const [cx, cy, cz, rx, ry, rz] of blobs) {
    b.ellipsoid(cx, cy, cz, rx, ry, rz, (x, y, z) => {
      const n = Math.sin(x * 1.7 + z * 0.9) * 0.5 + Math.cos(z * 1.3 - y * 2.1) * 0.5;
      if (n > 0.75 && y > cy) return null;
      const moss = y >= cy + ry * 0.45 && b.rand() < 0.35;
      const t = Math.min(1, b.rand() * 0.6 + (y - cy + ry) / (ry * 5));
      return moss ? mix('#4e5c34', '#62713c', b.rand()) : mix('#5f5d58', '#86837c', t);
    });
  }
  return b.build();
});
