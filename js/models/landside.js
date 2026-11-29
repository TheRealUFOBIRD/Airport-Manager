// Models: landside (see ARCHITECTURE.md §8)
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';
import { FLAT, STEEL, STEEL_DARK, BLACK, drawText, textWidth, discRows } from './terminal.js';

const POST = '#3a3f46';
const WOOD = '#a0703f';

// ------------------------------------------------------------------ bus stop shelter  [3,1] (road in front, +Z)
defineModel('bus_stop', () => {
  const b = new VoxelBuilder({ seed: 701 });
  for (const [x, z] of [[2.5, 2], [2.5, 12.6], [43.5, 2], [43.5, 12.6]]) b.box(x, 0, z, 1, 18, 1, POST, 'metal');
  b.box(1.5, 18, 1, 45, 0.8, 14, '#2f3439', 'metal');                               // roof frame
  b.box(2.5, 18.8, 2, 43, 0.3, 12, '#cfe6f2', 'glass');                             // glass roof
  b.box(1.5, 17.6, 14.4, 45, 0.4, 0.6, '#fff1cc', 'emissive', FLAT);                // front light strip
  b.box(3.5, 1, 2.2, 40, 16, 0.4, '#cfe6f2', 'glass');                              // back glass
  b.box(3.5, 0.6, 2.1, 40, 0.4, 0.6, POST, 'metal');
  b.box(3.5, 17, 2.1, 40, 0.4, 0.6, POST, 'metal');
  b.box(3.5, 8.5, 2.1, 40, 0.3, 0.6, STEEL, 'metal');
  b.box(2.6, 1, 3, 0.4, 16, 9.6, '#cfe6f2', 'glass');                               // left side glass
  // advertising light box (right end)
  b.box(43.6, 0.5, 3, 1.6, 16.5, 9.6, '#2b2e33');
  for (const x of [43.52, 45.2]) {
    b.box(x, 2, 3.6, 0.08, 13, 8.4, '#e8f2ff', 'emissive', FLAT);
    const xo = x < 44 ? x - 0.05 : x + 0.08;
    b.box(xo, 9, 3.6, 0.05, 6, 8.4, '#3a8ad8', 'emissive', FLAT);
    b.box(xo, 4, 5, 0.05, 4, 5.6, '#f0b43c', 'emissive', FLAT);
    b.box(xo, 11, 4.5, 0.05, 1.6, 6.6, '#ffffff', 'emissive', FLAT);
  }
  // bench
  for (const x of [8, 22, 36]) b.box(x, 0, 4, 1, 3.2, 3, POST, 'metal');
  for (let k = 0; k < 3; k++) b.box(6, 3.2, 3.4 + k * 1.2, 34, 0.5, 1.0, WOOD);
  b.box(6, 3.7, 2.7, 34, 3.6, 0.5, WOOD);
  // timetable panel
  b.box(4, 6, 2.65, 4, 6, 0.2, '#f4f4f0', 'std', FLAT);
  for (let r = 0; r < 6; r++) b.box(4.4, 6.6 + r * 0.9, 2.86, 3.2, 0.3, 0.04, '#555a60', 'std', FLAT);
  // stop sign pole (front right)
  b.box(46.4, 0, 14, 0.8, 24, 0.8, '#8d949c', 'metal');
  b.box(43, 20, 13.7, 4.8, 4.8, 1.4, '#1b7a3a');
  for (const [z, mir] of [[15.1, false], [13.62, true]]) {
    b.box(43.4, 20.4, z, 4, 4, 0.08, '#f5c400', 'emissive', FLAT);
    drawText(b, '%', 43.5 + (4 - textWidth('%', 0.55)) / 2, 20.8, mir ? z - 0.05 : z + 0.08, 0.55, 0.05, '#1b5a2a', 'emissive', { mirror: mir });
  }
  return b.build({ footprint: [3, 1] });
});

// ------------------------------------------------------------------ taxi stand  [3,1]
defineModel('taxi_stand', () => {
  const b = new VoxelBuilder({ seed: 702 });
  // queue rail
  for (const x of [2, 12, 22, 32]) {
    b.box(x - 0.5, 0, 2.5, 1, 7.2, 1, '#c9ced4', 'metal');
    b.box(x - 0.9, 0, 2.1, 1.8, 0.3, 1.8, STEEL_DARK, 'metal');
  }
  b.box(1.5, 7, 2.6, 31, 0.6, 0.8, '#c9ced4', 'metal');
  b.box(1.5, 3.6, 2.7, 31, 0.4, 0.6, '#c9ced4', 'metal');
  // small canopy over the waiting area
  b.box(3, 0, 4.2, 0.8, 17, 0.8, POST, 'metal'); b.box(30, 0, 4.2, 0.8, 17, 0.8, POST, 'metal');
  b.box(1.5, 17, 1.5, 31, 0.8, 9, '#2f3439', 'metal');
  b.box(1.5, 17.8, 1.5, 31, 0.4, 9, YELLOWISH());
  b.box(2, 16.9, 9.8, 30, 0.12, 0.5, '#fff1cc', 'emissive', FLAT);
  // sign
  b.box(42.1, 0, 2.4, 1, 21, 1, POST, 'metal');
  b.box(36.6, 17, 2, 11, 4.6, 1.8, '#1b1d21');
  for (const [z, mir] of [[3.8, false], [1.92, true]]) {
    b.box(36.9, 17.3, z, 10.4, 4, 0.08, '#f5c400', 'emissive', FLAT);
    const tw = textWidth('TAXI', 0.46);
    drawText(b, 'TAXI', 36.6 + (11 - tw) / 2, 17.6, mir ? z - 0.05 : z + 0.08, 0.46, 0.05, '#141414', 'emissive', { mirror: mir });
  }
  // kerb markings
  b.box(1, 0, 13.4, 46, 0.22, 0.8, '#e0b52c', 'std', FLAT);
  for (let x = 2; x < 46; x += 4) b.box(x, 0, 11.4, 2, 0.22, 0.6, '#e0b52c', 'std', FLAT);
  return b.build({ footprint: [3, 1] });
});
function YELLOWISH() { return '#d9b02c'; }

// ------------------------------------------------------------------ parking pay station  [1,1]
defineModel('parking_machine', () => {
  const b = new VoxelBuilder({ seed: 703 });
  b.box(4.5, 0, 5, 7, 0.8, 6, '#8d8c86');
  b.box(5, 0.8, 5.5, 6, 12, 5, '#d6d8db');
  b.box(5, 0.8, 10.5, 6, 0.6, 0.1, '#1d5fb0', 'std', FLAT);
  b.box(4.6, 12.8, 5.1, 6.8, 0.6, 5.8, '#2b2f36');
  b.box(5.6, 8.6, 10.5, 4.8, 3, 0.3, BLACK);
  b.box(5.9, 8.9, 10.8, 4.2, 2.4, 0.08, '#7fc4ff', 'emissive', FLAT);
  b.box(5.4, 11.8, 10.5, 5.2, 0.4, 1.2, '#2b2f36');                                  // hood
  b.box(5.8, 6.6, 10.5, 2, 1.4, 0.3, '#2b2e33');                                     // keypad
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b.box(5.95 + c * 0.6, 6.75 + r * 0.42, 10.8, 0.45, 0.3, 0.05, '#c9ccd1', 'std', FLAT);
  b.box(8.4, 7.4, 10.5, 1.6, 0.4, 0.2, '#4fe08a', 'emissive', FLAT);                  // card
  b.box(8.4, 6.4, 10.5, 1.6, 0.3, 0.2, '#111');                                      // ticket slot
  b.box(6.4, 3.2, 10.5, 3.2, 1.2, 0.3, '#2b2e33');                                   // coin tray
  b.box(6, 13.4, 7.4, 4, 4.4, 1.2, '#1d5fb0');                                       // P sign
  for (const [z, mir] of [[8.6, false], [7.32, true]]) {
    b.box(6.3, 13.7, z, 3.4, 3.8, 0.08, '#1f6fd8', 'emissive', FLAT);
    drawText(b, 'P', 6.3 + (3.4 - textWidth('P', 0.45)) / 2, 14.1, mir ? z - 0.05 : z + 0.08, 0.45, 0.05, '#ffffff', 'emissive', { mirror: mir });
  }
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ street lamp  [1,1]  (~2.75 units tall)
defineModel('street_lamp', () => {
  const b = new VoxelBuilder({ seed: 704 });
  const c = '#59606a';
  b.box(5.8, 0, 5.8, 4.4, 1.2, 4.4, '#3a3e44', 'metal');
  b.box(6.4, 1.2, 6.4, 3.2, 2.2, 3.2, c, 'metal');
  b.box(7.3, 3.4, 7.3, 1.4, 39.4, 1.4, c, 'metal');
  b.box(7.15, 20, 7.15, 1.7, 0.4, 1.7, '#3a3e44', 'metal');
  b.box(7.4, 41.6, 7.6, 1.2, 0.8, 4.6, c, 'metal');                                  // arm toward +Z
  b.box(7.5, 40.8, 8.6, 1.0, 0.8, 1.0, c, 'metal');
  b.box(6, 41.2, 10.8, 4, 1.8, 4.6, '#2b2f36', 'metal');                             // lamp head
  b.box(6.4, 43, 11.2, 3.2, 0.5, 3.8, '#3a3e44', 'metal');
  b.box(6.4, 41.1, 11.2, 3.2, 0.1, 3.8, '#fff0c8', 'emissive', FLAT);                // light lens
  b.anchor('light', 8, 41, 13.1);
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ monumental AIRPORT sign  [4,1]
defineModel('airport_sign', () => {
  const b = new VoxelBuilder({ seed: 705 });
  b.box(1, 0, 3, 62, 3.6, 10, '#4a4d52', 'std', { noise: 0.02 });
  b.box(0.6, 3.6, 2.6, 62.8, 0.6, 10.8, '#5e6166');
  b.box(1.5, 2.4, 13.0, 61, 0.4, 0.1, '#ffe7b8', 'emissive', FLAT);                  // LED wash
  b.box(1.5, 2.4, 2.9, 61, 0.4, 0.1, '#ffe7b8', 'emissive', FLAT);
  const px = 1.5, label = 'AIRPORT', tw = textWidth(label, px), x0 = 32 - tw / 2;
  drawText(b, label, x0, 4.2, 6, px, 3, '#efeee8', 'std');
  drawText(b, label, x0, 4.2, 9, px, 0.1, '#fff8ea', 'emissive');                    // glowing faces
  // ground spotlights
  for (let x = 6; x < 60; x += 10) {
    b.box(x, 0, 14, 1.6, 0.8, 1.2, '#2b2e33', 'metal');
    b.box(x + 0.3, 0.8, 14.2, 1.0, 0.08, 0.8, '#fff1cc', 'emissive', FLAT);
  }
  return b.build({ footprint: [4, 1] });
});

// ------------------------------------------------------------------ fountain  [3,3]
defineModel('fountain', () => {
  const b = new VoxelBuilder({ seed: 706 });
  const stone = '#cbc4b6', cap = '#ddd6c8', water = '#3a8fc4', spray = '#e2f4ff';
  const c = 24;
  discRows(b, c, c, 23, 20.5, 0, 4, stone);
  discRows(b, c, c, 23.4, 20.2, 4, 0.8, cap);
  discRows(b, c, c, 20.6, 0, 0, 1, '#4b6672');                                       // basin floor
  for (let i = 0; i < 10; i++) {                                                     // underwater lights
    const a = i / 10 * Math.PI * 2;
    b.box(c + Math.cos(a) * 18 - 0.5, 1, c + Math.sin(a) * 18 - 0.5, 1, 0.3, 1, '#cdeeff', 'emissive', FLAT);
  }
  discRows(b, c, c, 20.6, 0, 2.8, 0.4, water, 'glass');                              // water surface y 3.2
  // central tiered fountain
  discRows(b, c, c, 4, 0, 1, 7.2, stone);
  discRows(b, c, c, 9.4, 0, 8.2, 1.0, stone);
  discRows(b, c, c, 9.6, 8.4, 9.2, 0.8, cap);
  discRows(b, c, c, 8.4, 0, 9.2, 0.5, water, 'glass');
  discRows(b, c, c, 9.8, 9.2, 3.2, 6.0, spray, 'glass');                             // falling curtain
  discRows(b, c, c, 2, 0, 9.2, 6, stone);
  discRows(b, c, c, 4.6, 0, 15.2, 0.8, stone);
  discRows(b, c, c, 4.8, 4.0, 16, 0.6, cap);
  discRows(b, c, c, 4.9, 4.3, 9.7, 5.5, spray, 'glass');
  b.box(23.2, 16, 23.2, 1.6, 9, 1.6, spray, 'glass');                                // central jet
  b.box(22.6, 24.4, 22.6, 2.8, 1.2, 2.8, spray, 'glass');
  for (let i = 0; i < 8; i++) {                                                     // ring jets
    const a = i / 8 * Math.PI * 2 + 0.2, r = 15;
    const x = c + Math.cos(a) * r, z = c + Math.sin(a) * r;
    b.box(x - 0.4, 3.2, z - 0.4, 0.8, 5 + (i % 2) * 2, 0.8, spray, 'glass');
    b.box(x - 0.8, 3.2, z - 0.8, 1.6, 0.25, 1.6, '#ffffff', 'glass');
  }
  return b.build({ footprint: [3, 3] });
});

// ------------------------------------------------------------------ park bench  [2,1]  seats at tile centres, facing +Z
defineModel('bench_outdoor', () => {
  const b = new VoxelBuilder({ seed: 707 });
  const iron = '#25282c';
  for (const x of [1.6, 16, 30.4]) {
    const end = x !== 16;
    b.box(x - 0.5, 0, 11.4, 1, 3.4, 1, iron, 'metal');
    b.box(x - 0.5, 0, 4.4, 1, 3.4, 1, iron, 'metal');
    b.box(x - 0.5, 3.0, 4.4, 1, 0.5, 8, iron, 'metal');
    b.box(x - 0.5, 3.4, 3.9, 1, 6.4, 0.9, iron, 'metal');                            // back upright
    if (end) { b.box(x - 0.5, 5.6, 5, 1, 0.5, 7.6, iron, 'metal'); b.box(x - 0.5, 3.4, 11.6, 1, 2.2, 0.8, iron, 'metal'); }
  }
  for (let k = 0; k < 4; k++) b.box(1, 3.5, 5.0 + k * 1.75, 30, 0.45, 1.4, WOOD, 'std', { noise: 0.05 });   // seat top y 3.95
  for (let k = 0; k < 3; k++) b.box(1, 4.6 + k * 1.5, 4.7 - k * 0.3, 30, 1.0, 0.5, WOOD, 'std', { noise: 0.05 });
  return b.build({ footprint: [2, 1] });
});

// ------------------------------------------------------------------ flag pole  [1,1]  (~3.5 units)
defineModel('flag_pole', () => {
  const b = new VoxelBuilder({ seed: 708 });
  b.box(0.5, 0, 5.5, 5, 1, 5, '#9a988f');
  b.box(0.9, 1, 5.9, 4.2, 0.4, 4.2, '#b0ada4');
  b.box(2.4, 1.4, 7.4, 1.2, 54.6, 1.2, '#d6d9dd', 'metal');
  b.box(2.2, 56, 7.2, 1.6, 1.0, 1.6, '#e2c15a', 'metal');
  b.box(3.6, 45.6, 7.9, 0.2, 9.6, 0.2, '#8d949c', 'metal');                           // halyard
  const bands = ['#1d4f9a', '#f4f4f0', '#1d4f9a'];
  for (let i = 0; i < 12; i++) {
    const zo = Math.sin(i * 0.75) * 0.9, sag = i * 0.12;
    for (let k = 0; k < 3; k++) {
      const h = k === 1 ? 2 : 3;
      const y = 46 - sag + (k === 0 ? 5 : k === 1 ? 3 : 0);
      b.box(3.6 + i, y, 7.8 + zo, 1.02, h, 0.4, bands[k], 'std', { noise: 0.01, shade: 0.05 });
    }
  }
  return b.build({ footprint: [1, 1] });
});
