// Models: gates (see ARCHITECTURE.md §8)
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';
import { FLAT, STEEL, BLACK, drawText, textWidth, discRows, monitor } from './terminal.js';

// ------------------------------------------------------------------ gate desk  [2,2]
// Desk on the front row (ly=1); staff stands on tile (0,0); display tower on tile (1,0).
defineModel('gate_desk', () => {
  const b = new VoxelBuilder({ seed: 301 });
  const lam = '#e9e7e1', navy = '#243a63', top = '#d0c9bd';
  b.box(2, 0, 19.8, 28, 0.7, 9.4, '#24272b');
  b.box(1.6, 0.7, 19.2, 28.8, 6.8, 10.4, lam);
  b.box(1.6, 0.9, 29.6, 28.8, 6.4, 0.5, navy);                                 // front panel
  b.box(1.6, 5.4, 30.1, 28.8, 0.6, 0.08, '#58b4ff', 'emissive', FLAT);          // light line
  b.box(1.2, 7.5, 18.8, 29.6, 0.5, 11.2, top);
  b.box(1.6, 8.0, 26.6, 28.8, 1.0, 1.0, lam);
  b.box(1.2, 9.0, 26.2, 29.6, 0.4, 4.0, top);                                    // passenger ledge
  monitor(b, 3.2, 8, 23, 4.6, 3.2, -1);
  monitor(b, 11, 8, 23, 4.6, 3.2, -1);
  b.box(3.6, 8, 19.6, 3.8, 0.3, 1.4, '#2b2e33');
  b.box(11.4, 8, 19.6, 3.8, 0.3, 1.4, '#2b2e33');
  b.box(17.2, 8, 19.4, 2, 1.0, 1.6, '#30343a');                                   // phone/mic
  b.box(18, 9.0, 20, 0.25, 2.2, 0.25, '#30343a');
  // boarding pass gate readers on the ledge (face passengers)
  for (const x of [6, 22]) {
    b.box(x, 9.4, 27, 3, 1.4, 2.2, '#2d3138');
    b.box(x + 0.4, 10.8, 27.4, 2.2, 0.08, 1.4, '#3fe08a', 'emissive', FLAT);
  }
  // display tower behind the desk (tile 1,0)
  b.box(19, 0, 3, 11, 0.6, 5, '#2b2e33', 'metal');
  b.box(20.5, 0.6, 3.6, 8, 12.4, 3, '#3a3f46', 'metal');
  b.box(19, 13, 3, 11, 13, 4.4, '#1d2025');
  b.box(19.5, 13.5, 7.4, 10, 12, 0.08, '#0d2244', 'emissive', FLAT);
  b.box(20, 19.2, 7.48, 4.2, 5.6, 0.05, '#f5c400', 'emissive', FLAT);
  drawText(b, 'A', 20.6, 19.9, 7.53, 0.6, 0.05, '#111111');
  drawText(b, '12', 24.8, 19.9, 7.53, 0.6, 0.05, '#ffffff');
  b.box(20, 16.6, 7.48, 4.2, 0.9, 0.05, '#ffffff', 'emissive', FLAT);              // flight
  b.box(24.8, 16.6, 7.48, 4.2, 0.9, 0.05, '#dfe7f0', 'emissive', FLAT);            // destination
  b.box(20, 14.6, 7.48, 2.6, 0.9, 0.05, '#f2c230', 'emissive', FLAT);              // time
  b.box(23.2, 14.6, 7.48, 5.8, 0.9, 0.05, '#3fe08a', 'emissive', FLAT);            // BOARDING
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ gate seating  [3,1]
// Seats centred on each tile (x = 8, 24, 40 voxels; z = 8), facing +Z, seat top 0.225.
defineModel('seat_row', () => {
  const b = new VoxelBuilder({ seed: 302 });
  const shell = '#262d38', cush = '#3b4a62', frame = '#9aa1a9';
  b.box(1, 2.1, 6.4, 46, 0.9, 1.4, '#7d848d', 'metal');                         // beam
  for (const x of [3.6, 44.4]) {                                                 // T-legs
    b.box(x - 0.6, 0.4, 6.5, 1.2, 1.7, 1.2, frame, 'metal');
    b.box(x - 0.7, 0, 3.4, 1.4, 0.4, 9.4, frame, 'metal');
  }
  for (let i = 0; i < 3; i++) {
    const cx = 8 + i * 16;
    b.box(cx - 0.8, 2.6, 6.8, 1.6, 0.4, 2.2, frame, 'metal');                     // bracket
    b.box(cx - 4, 2.7, 5.6, 8, 0.5, 7.4, shell);                                  // seat pan
    b.box(cx - 3.7, 3.2, 6.2, 7.4, 0.4, 6.6, cush);                               // cushion top y 3.6
    b.box(cx - 4, 3.2, 4.8, 8, 4.0, 0.9, shell);                                  // backrest lower
    b.box(cx - 4, 7.2, 4.4, 8, 2.4, 0.9, shell);                                  // backrest upper (reclined)
    b.box(cx - 3.7, 3.6, 5.7, 7.4, 3.6, 0.4, cush);
    b.box(cx - 3.7, 7.2, 5.3, 7.4, 2.0, 0.4, cush);
  }
  // armrests + charging consoles between seats
  for (const x of [3.4, 44.6]) {
    b.box(x - 0.4, 3.2, 8.2, 0.8, 2.1, 0.8, frame, 'metal');
    b.box(x - 0.6, 5.3, 6.0, 1.2, 0.45, 5.8, '#1f2227');
  }
  for (const x of [16, 32]) {
    b.box(x - 3.4, 2.6, 5.4, 6.8, 3.0, 6.2, '#3a3f46');
    b.box(x - 3.7, 5.6, 5.1, 7.4, 0.5, 6.8, '#cfc8bb');                           // table top
    b.box(x - 1.5, 4.4, 11.6, 3, 0.6, 0.08, '#111');                              // outlets
    b.box(x - 1.2, 4.55, 11.68, 0.7, 0.3, 0.05, '#58b4ff', 'emissive', FLAT);
    b.box(x + 0.5, 4.55, 11.68, 0.7, 0.3, 0.05, '#58b4ff', 'emissive', FLAT);
  }
  return b.build({ footprint: [3, 1] });
});

// ------------------------------------------------------------------ gate sign  [1,1]
defineModel('gate_sign', () => {
  const b = new VoxelBuilder({ seed: 303 });
  discRows(b, 8, 8, 2.6, 0, 0, 0.5, '#2b2e33', 'metal', { snap: 0.25 });
  b.box(7.2, 0.5, 7.2, 1.6, 25, 1.6, '#596069', 'metal');
  b.box(0.8, 25.5, 6.6, 14.4, 8.2, 2.8, '#1b1e23');
  b.box(0.8, 33.7, 6.9, 14.4, 0.4, 2.2, STEEL, 'metal');
  for (const [zf, mir] of [[9.4, false], [6.6, true]]) {
    const z = mir ? zf - 0.08 : zf, tz = mir ? zf - 0.13 : zf + 0.08;
    b.box(1.3, 26, z, 13.4, 7.2, 0.08, '#10284d', 'emissive', FLAT);
    const sx = mir ? 9.2 : 1.8;                                                     // letter tile
    b.box(sx, 26.8, tz, 5.0, 5.6, 0.05, '#f5c400', 'emissive', FLAT);
    const az = mir ? tz - 0.05 : tz + 0.05;
    drawText(b, 'A', sx + 1.0, 27.5, az, 0.6, 0.05, '#111111', 'emissive', { mirror: mir });
    const nx = mir ? 1.8 : 7.6;
    drawText(b, '12', nx + (6.6 - textWidth('12', 0.6)) / 2, 27.5, tz, 0.6, 0.05, '#ffffff', 'emissive', { mirror: mir });
  }
  b.box(0.6, 25.3, 6.4, 14.8, 0.3, 3.2, BLACK);
  return b.build({ footprint: [1, 1] });
});
