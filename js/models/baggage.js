// Models: baggage (see ARCHITECTURE.md §8)
//
// Belt height: conveyor belt surface (and the sorter's intake belt) is at y = BELT_TOP (0.31 units);
// belt runs along local Z across the whole tile (z 0..1) so segments join seamlessly.
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';
import { FLAT, STEEL, STEEL_DARK, BLACK, discRows } from './terminal.js';

export const BELT_TOP = 5 / 16;
const YELLOW = '#e0b52c';

/** Conveyor segment spanning z0..z1 with its centre line at x = cx (voxels). Belt top y = 5. */
function belt(b, cx, z0, z1, legs = true) {
  const len = z1 - z0;
  b.box(cx - 6.5, 2.4, z0, 1.5, 3.3, len, '#8f969e', 'metal');                     // side frames
  b.box(cx + 5, 2.4, z0, 1.5, 3.3, len, '#8f969e', 'metal');
  b.box(cx - 6.6, 5.7, z0, 0.9, 0.7, len, '#c3c8ce', 'metal');                     // guard lips
  b.box(cx + 5.7, 5.7, z0, 0.9, 0.7, len, '#c3c8ce', 'metal');
  b.box(cx - 5, 4.4, z0, 10, 0.6, len, '#26282b', 'std', { noise: 0 });            // belt top y 5.0
  for (let z = z0 + 0.7; z < z1 - 0.3; z += 2) b.box(cx - 5, 5.0, z, 10, 0.06, 0.5, '#1b1c1e', 'std', FLAT);
  for (let z = z0 + 1.5; z + 1 <= z1; z += 4) b.box(cx - 5, 3.2, z, 10, 0.9, 1, '#a9b0b8', 'metal', { noise: 0.01 });  // return rollers
  if (legs) for (let z = z0 + 7.2; z < z1; z += 16) {
    b.box(cx - 6, 0, z, 1, 2.4, 1.6, STEEL_DARK, 'metal');
    b.box(cx + 5, 0, z, 1, 2.4, 1.6, STEEL_DARK, 'metal');
    b.box(cx - 6.2, 0, z - 0.3, 1.4, 0.3, 2.2, '#3a3e44', 'metal');
    b.box(cx + 4.8, 0, z - 0.3, 1.4, 0.3, 2.2, '#3a3e44', 'metal');
    b.box(cx - 5, 0.9, z + 0.4, 10, 0.6, 0.8, STEEL_DARK, 'metal');
  }
}

// ------------------------------------------------------------------ conveyor  [1,1] (moves toward +Z)
defineModel('conveyor', () => {
  const b = new VoxelBuilder({ seed: 601 });
  belt(b, 8, 0, 16);
  b.box(1.4, 3.6, 8.2, 0.1, 0.8, 0.5, '#f2f2f2', 'std', FLAT);                     // direction arrows on the frame
  b.box(14.5, 3.6, 8.2, 0.1, 0.8, 0.5, '#f2f2f2', 'std', FLAT);
  b.box(1.4, 3.75, 8.7, 0.1, 0.5, 0.4, '#f2f2f2', 'std', FLAT);
  b.box(14.5, 3.75, 8.7, 0.1, 0.5, 0.4, '#f2f2f2', 'std', FLAT);
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ baggage sorter  [3,3]
// Intake belt enters from the front at lx=1 (aligned with conveyors), staff tile (1,0) behind stays free.
defineModel('baggage_sorter', () => {
  const b = new VoxelBuilder({ seed: 602 });
  const body = '#5b6b7a', bodyDark = '#4a5866';
  belt(b, 24, 34, 48);
  // ATR scanner arch over the intake
  b.box(16.6, 0, 39, 1.8, 12, 3.5, '#e6e6e1'); b.box(29.6, 0, 39, 1.8, 12, 3.5, '#e6e6e1');
  b.box(16.6, 12, 38.8, 14.8, 2.6, 3.9, '#e6e6e1');
  b.box(18.4, 12.6, 42.7, 11.2, 1.2, 0.08, '#43c6ff', 'emissive', FLAT);
  b.box(18.4, 11.95, 39.6, 11.2, 0.05, 2.4, '#ff5a3a', 'emissive', FLAT);         // scan line
  // main machine
  b.box(8.4, 0, 18.4, 31.2, 1, 15.2, '#25282c');
  b.box(8, 1, 18, 32, 14, 16, body);
  b.box(12, 15, 20, 24, 3, 12, bodyDark);
  b.box(7.9, 13.4, 17.9, 32.2, 0.6, 16.2, YELLOW);                                   // trim band
  b.box(18.5, 4, 34, 11, 6.5, 0.08, '#101114', 'std', FLAT);                       // intake mouth
  for (let i = 0; i < 6; i++) b.box(18.7 + i * 1.78, 4.4, 34.08, 1.7, 6, 0.08, i % 2 ? '#2a2c30' : '#34373c', 'std', FLAT);
  for (let i = 0; i < 5; i++) b.box(13 + i * 4.4, 16, 31.95, 3.2, 0.3, 0.1, '#2f3a44', 'std', FLAT);  // vents
  b.box(31.5, 6, 34, 7, 5, 0.1, BLACK, 'std', FLAT);                                // front status screen
  b.box(31.8, 6.3, 34.1, 6.4, 4.4, 0.06, '#123a2a', 'emissive', FLAT);
  for (let r = 0; r < 4; r++) b.box(32.2, 6.7 + r * 1, 34.16, 2 + (r * 1.3) % 3.5, 0.45, 0.04, '#5fe08a', 'emissive', FLAT);
  // hazard stripes on the front corners
  for (const x0 of [8, 38]) for (let k = 0; k < 4; k++) b.box(x0, 1 + k * 2.4, 34, 2, 1.2, 0.08, k % 2 ? BLACK : YELLOW, 'std', FLAT);
  // stack light
  b.box(35.4, 18, 21.4, 1.2, 1.2, 1.2, STEEL, 'metal');
  b.box(35.5, 19.2, 21.5, 1, 1, 1, '#3fe06a', 'emissive', FLAT);
  b.box(35.5, 20.2, 21.5, 1, 1, 1, '#ffb43a', 'emissive', FLAT);
  b.box(35.5, 21.2, 21.5, 1, 1, 1, '#ff4a3a', 'emissive', FLAT);
  // catwalk rail on top
  for (const [x, z] of [[12.4, 20.4], [35, 20.4], [12.4, 31], [35, 31]]) b.box(x, 18, z, 0.6, 3.4, 0.6, YELLOW);
  b.box(12.4, 21.4, 20.4, 23.2, 0.5, 0.6, YELLOW); b.box(12.4, 21.4, 31, 23.2, 0.5, 0.6, YELLOW);
  b.box(12.4, 21.4, 20.4, 0.6, 0.5, 11.2, YELLOW);
  // staff control desk on the back face (faces the staff tile)
  b.box(19, 4, 16.6, 10, 7, 1.4, '#2b2e33');
  b.box(19.4, 7.4, 16.52, 6, 3.2, 0.08, '#1e4a7a', 'emissive', FLAT);
  b.box(19.9, 8.8, 16.46, 3, 0.4, 0.05, '#bfe0ff', 'emissive', FLAT);
  b.box(25.9, 9.4, 16.52, 0.8, 0.8, 0.08, '#ff4a3a', 'emissive', FLAT);
  b.box(25.9, 8.0, 16.52, 0.8, 0.8, 0.08, '#3fe06a', 'emissive', FLAT);
  b.box(19, 4, 15.2, 10, 0.5, 1.4, '#3a3f46');                                     // keyboard shelf
  // floor walkway lines for the staff tile
  b.box(16.3, 0, 0.5, 0.4, 0.22, 15.5, YELLOW, 'std', FLAT);
  b.box(31.3, 0, 0.5, 0.4, 0.22, 15.5, YELLOW, 'std', FLAT);
  // sorting chutes (back left / back right) into collection bins
  for (const x0 of [2, 36]) {
    for (let s = 0; s < 6; s++) {
      const z = 18 - (s + 1) * 2, y = 11.5 - s * 1.2;
      b.box(x0, y, z, 10, 0.5, 2.3, '#c3c8ce', 'metal', { noise: 0.01 });
      b.box(x0, y, z, 0.5, 1.8, 2.3, '#9aa1a9', 'metal');
      b.box(x0 + 9.5, y, z, 0.5, 1.8, 2.3, '#9aa1a9', 'metal');
    }
    for (const lx of [x0 + 0.5, x0 + 8.7]) b.box(lx, 0, 9, 0.8, 9, 0.8, STEEL_DARK, 'metal');
    // collection bin (low stainless table with rim)
    b.box(x0 - 0.5, 0, 0.8, 11, 3.2, 5.6, '#8d949c', 'metal');
    b.box(x0 - 0.5, 3.2, 0.8, 11, 0.8, 0.5, YELLOW); b.box(x0 - 0.5, 3.2, 5.9, 11, 0.8, 0.5, YELLOW);
    b.box(x0 - 0.5, 3.2, 1.3, 0.5, 0.8, 4.6, YELLOW); b.box(x0 + 10, 3.2, 1.3, 0.5, 0.8, 4.6, YELLOW);
    const bagC = ['#2d3a4f', '#8a2a2a', '#1f1f1f', '#3a5a3a', '#6a4a8a'];
    for (let i = 0; i < 3; i++) {
      const bx = x0 + 0.6 + i * 3.1, c = bagC[(i + x0) % bagC.length];
      b.box(bx, 3.2, 1.6 + (i % 2) * 0.8, 2.8, 1.6, 3.2, c);
      b.box(bx + 1, 4.8, 2.6 + (i % 2) * 0.8, 0.8, 0.3, 1.2, '#151515');
    }
  }
  return b.build({ footprint: [3, 3] });
});

// ------------------------------------------------------------------ baggage claim carousel  [5,2]
defineModel('baggage_claim', () => {
  const b = new VoxelBuilder({ seed: 603 });
  const cx = 40, cz = 16, L = 26, ro = 13, ri = 7;
  discRows(b, cx, cz, ro - 0.4, 0, 0, 3, '#3a3e44', 'metal', { L });                // skirt
  discRows(b, cx, cz, ro - 0.2, 0, 0.6, 0.4, '#1e2024', 'std', { L });             // kick line
  // slat band (grid voxels, alternating plates)
  const A = '#c3c8ce', B = '#a7adb5';
  for (let z = 0; z < 32; z++) for (let x = 0; x < 80; x++) {
    const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
    const sx = Math.max(0, Math.abs(dx) - L);
    const d = Math.hypot(sx, dz);
    if (d < ri || d >= ro - 0.3) continue;
    let idx;
    if (sx === 0) idx = Math.floor(x / 2);
    else idx = Math.floor((Math.atan2(dz, sx) + Math.PI) * 10 / 2.2);
    b.set(x, 3, z, idx % 2 ? A : B, 'metal');
  }
  discRows(b, cx, cz, ro, ro - 0.6, 3, 0.9, '#121316', 'std', { L, snap: 0.25 });   // rubber bumper
  // centre island
  discRows(b, cx, cz, ri, 0, 0, 4.4, '#9aa1a9', 'metal', { L });
  discRows(b, cx, cz, ri - 1.2, 0, 4.4, 0.8, '#c3c8ce', 'metal', { L });
  // feeder hatch at the back
  b.box(33, 0, 0.4, 14, 6.5, 3, '#5a6068', 'metal');
  b.box(34, 3.6, 3.4, 12, 2.6, 0.08, '#101114', 'std', FLAT);
  for (let i = 0; i < 7; i++) b.box(34.1 + i * 1.7, 3.7, 3.48, 1.6, 2.4, 0.06, i % 2 ? '#2a2c30' : '#34373c', 'std', FLAT);
  b.box(33, 6.5, 0.4, 14, 0.4, 3, YELLOW);
  // display pillar on the island (both sides)
  b.box(10.6, 5.2, 14.8, 2.4, 13, 2.4, '#2a2d33', 'metal');
  b.box(5.8, 15, 14.6, 12, 6.4, 2.8, BLACK);
  for (const [z, s] of [[17.4, 1], [14.52, -1]]) {
    b.box(6.2, 15.4, z, 11.2, 5.6, 0.08, '#0d2244', 'emissive', FLAT);
    const tz = s > 0 ? z + 0.08 : z - 0.05;
    b.box(6.6, 16.2, tz, 4, 4, 0.05, '#f5c400', 'emissive', FLAT);
    b.box(7.6, 17.2, tz + (s > 0 ? 0.05 : -0.05), 2, 2, 0.05, '#111111', 'emissive', FLAT);
    b.box(11.2, 19.2, tz, 5.6, 0.7, 0.05, '#ffffff', 'emissive', FLAT);
    b.box(11.2, 17.8, tz, 4.4, 0.7, 0.05, '#dfe7f0', 'emissive', FLAT);
    b.box(11.2, 16.4, tz, 3.2, 0.7, 0.05, '#3fe08a', 'emissive', FLAT);
  }
  return b.build({ footprint: [5, 2] });
});
