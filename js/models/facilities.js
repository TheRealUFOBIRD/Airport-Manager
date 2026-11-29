// Models: facilities (see ARCHITECTURE.md §8)
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';
import { FLAT, STEEL, BLACK, chair, monitor } from './terminal.js';

const CHROME = '#d6dbe0';
const PORCELAIN = '#f3f3f0';

// ------------------------------------------------------------------ toilet stall  [1,1]  (user enters from the front)
defineModel('toilet_stall', () => {
  const b = new VoxelBuilder({ seed: 401 });
  const part = '#6f8a93', door = '#7d97a0';
  b.box(0.4, 0, 0.4, 15.2, 16, 1.0, '#dcd9d2');                                   // back wall panel
  for (let y = 2; y < 16; y += 2) b.box(0.6, y, 1.4, 14.8, 0.08, 0.04, '#c4c0b7', 'std', FLAT);  // tile grout
  b.box(0.4, 1, 1.4, 1, 14, 14, part);                                             // side partitions
  b.box(14.6, 1, 1.4, 1, 14, 14, part);
  for (const x of [0.5, 14.7]) for (const z of [2.5, 14]) b.box(x, 0, z, 0.8, 1, 0.8, CHROME, 'metal');
  b.box(1.4, 1, 14.4, 1.6, 14, 1, part);                                           // pilasters
  b.box(13.4, 1, 14.4, 1.2, 14, 1, part);
  b.box(1.4, 0, 14.6, 1.6, 1, 0.6, CHROME, 'metal');
  b.box(13.4, 0, 14.6, 1.2, 1, 0.6, CHROME, 'metal');
  b.box(0.3, 15, 14.3, 15.4, 0.6, 1.2, CHROME, 'metal');                           // head rail
  b.box(0.3, 15, 1.4, 1.2, 0.5, 12.9, CHROME, 'metal');
  b.box(14.5, 15, 1.4, 1.2, 0.5, 12.9, CHROME, 'metal');
  // door ajar (~65 deg inward, hinged at the right pilaster)
  const th = 65 * Math.PI / 180, len = 10.2, N = 9;
  for (let s = 0; s < N; s++) {
    const t = (s + 0.5) / N * len;
    const x = 13.2 - t * Math.cos(th), z = 14.5 - t * Math.sin(th);
    b.box(x - 0.65, 1.5, z - 0.65, 1.3, 13, 1.3, door, 'std', { noise: 0.01 });
  }
  { const t = len * 0.9; b.box(13.2 - t * Math.cos(th) - 0.3, 7.5, 14.5 - t * Math.sin(th) + 0.6, 0.6, 0.5, 0.6, CHROME, 'metal'); }
  b.box(13.5, 7.2, 15.4, 0.8, 0.8, 0.1, '#3fbf5a', 'std', FLAT);                   // vacant indicator
  // toilet (left of centre so the door clears it)
  b.box(4.2, 3.4, 1.4, 5.6, 4.4, 2.2, PORCELAIN);                                 // cistern
  b.box(4.0, 7.8, 1.3, 6.0, 0.4, 2.4, '#ffffff');
  b.box(6.4, 8.2, 2.2, 1.2, 0.2, 0.8, CHROME, 'metal');
  b.box(5.6, 0, 4.4, 2.8, 2.4, 3.6, PORCELAIN);                                    // pedestal
  b.box(4.6, 2.4, 3.6, 4.8, 0.9, 6.2, PORCELAIN);                                  // bowl, top y 3.3
  b.box(5.7, 3.3, 5.0, 2.6, 0.05, 3.4, '#9dbccc', 'std', FLAT);                    // water
  // seat ring (4 pieces) + lid up
  b.box(4.6, 3.3, 3.8, 4.8, 0.35, 1.2, '#fafaf8');
  b.box(4.6, 3.3, 8.4, 4.8, 0.35, 1.3, '#fafaf8');
  b.box(4.6, 3.3, 5.0, 1.1, 0.35, 3.4, '#fafaf8');
  b.box(8.3, 3.3, 5.0, 1.1, 0.35, 3.4, '#fafaf8');
  b.box(4.6, 3.65, 3.6, 4.8, 4.0, 0.45, '#fafaf8');
  // paper holder on the left partition, small bin
  b.box(1.4, 6.2, 8, 0.5, 1.4, 1.8, CHROME, 'metal');
  b.box(1.9, 6.3, 8.2, 1.1, 1.1, 1.4, '#ffffff');
  b.box(1.6, 0, 11, 1.6, 2.4, 1.6, STEEL, 'metal');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ sink (double vanity + mirror)  [1,1]
defineModel('sink', () => {
  const b = new VoxelBuilder({ seed: 402 });
  const wood = '#6f5a48', stone = '#e4e0d8';
  b.box(1.4, 0, 2.4, 13.2, 0.8, 5.6, '#2a2d31');
  b.box(1, 0.8, 2, 14, 5.4, 6.4, wood);
  b.box(7.9, 1.2, 8.4, 0.2, 4.6, 0.05, '#4c3d30', 'std', FLAT);
  // counter top with two basin openings (x 3..7 and 9..13, z 3.6..7.4)
  b.box(0.8, 6.2, 1.8, 14.4, 0.8, 1.8, stone);
  b.box(0.8, 6.2, 7.4, 14.4, 0.8, 1.4, stone);
  b.box(0.8, 6.2, 3.6, 2.2, 0.8, 3.8, stone);
  b.box(7, 6.2, 3.6, 2, 0.8, 3.8, stone);
  b.box(13, 6.2, 3.6, 2.2, 0.8, 3.8, stone);
  for (const x of [3, 9]) {
    b.box(x, 5.2, 3.6, 4, 1.2, 3.8, PORCELAIN);                                    // basin floor y 6.4
    b.box(x + 1.7, 6.4, 5.2, 0.6, 0.05, 0.6, '#6a6e73', 'metal', FLAT);
    b.box(x + 1.6, 7, 2.2, 0.8, 1.8, 0.8, CHROME, 'metal');                        // faucet
    b.box(x + 1.7, 8.4, 2.6, 0.6, 0.4, 1.7, CHROME, 'metal');
  }
  b.box(7.5, 7, 2.3, 1, 1.6, 0.9, '#e8e8e8');                                       // soap
  b.box(7.65, 8.6, 2.5, 0.7, 0.4, 0.4, '#3a3a3a');
  // backsplash + mirror + light bar
  b.box(0.8, 7, 1.0, 14.4, 1.4, 0.8, stone);
  b.box(1.2, 9, 0.9, 13.6, 9, 0.4, '#e3eaee', 'metal', { noise: 0, shade: 0.04 });
  b.box(1.0, 8.8, 0.7, 14, 0.2, 0.7, '#8d949c', 'metal');
  b.box(1.2, 18.2, 0.9, 13.6, 0.6, 0.7, '#3a3f46', 'metal');
  b.box(1.4, 18.0, 1.0, 13.2, 0.2, 0.55, '#fff4dc', 'emissive', FLAT);
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ staff lockers  [1,1]
defineModel('staff_locker', () => {
  const b = new VoxelBuilder({ seed: 403 });
  const body = '#56697d', doorC = '#6c8299';
  b.box(1.2, 0, 2.2, 13.6, 0.6, 6.2, '#25282c');
  b.box(1, 0.6, 2, 14, 14.4, 6.6, body);
  b.box(0.8, 15, 1.8, 14.4, 0.4, 7, '#46566a');
  const W = 14 / 3;
  for (let c = 0; c < 3; c++) for (let t = 0; t < 2; t++) {
    const x = 1.15 + c * W, y = 0.8 + t * 7.2;
    if (c === 2 && t === 1) {                                                       // open door
      b.box(x, y, 8.6, 4.37, 6.9, 0.05, '#1e252b', 'std', FLAT);
      b.box(x + 0.2, y + 3.2, 8.65, 4, 0.2, 0.05, '#8d949c', 'std', FLAT);
      b.box(x + 0.6, y + 0.4, 8.65, 3, 2.6, 0.5, '#f07a1e');                         // hi-vis vest
      b.box(x + 0.6, y + 1.4, 9.15, 3, 0.3, 0.05, '#e8e8e2', 'std', FLAT);
      b.box(x + 1.0, y + 3.4, 8.65, 2.4, 1.2, 1.4, '#3a5f8a');                       // cap / bag
      b.box(14.75, y, 8.85, 0.25, 6.9, 4.2, doorC);
      continue;
    }
    b.box(x, y, 8.6, 4.37, 6.9, 0.25, doorC, 'std', { noise: 0.02 });
    for (let k = 0; k < 3; k++) b.box(x + 0.8, y + 5.2 + k * 0.45, 8.85, 2.8, 0.2, 0.06, '#2c3640', 'std', FLAT);
    b.box(x + 3.5, y + 2.6, 8.85, 0.4, 1.3, 0.35, CHROME, 'metal');
    b.box(x + 0.6, y + 4.2, 8.85, 1.1, 0.5, 0.05, '#f2f2ee', 'std', FLAT);
  }
  // bench in front of the lockers (low, leaves the user tile free)
  b.box(2, 0, 11.2, 0.8, 2.6, 2.2, STEEL, 'metal');
  b.box(13.2, 0, 11.2, 0.8, 2.6, 2.2, STEEL, 'metal');
  b.box(1.6, 2.6, 10.8, 12.8, 0.6, 3, '#a8774a');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ staff table  [2,2]
// Seats at tile centres: row ly=0 faces +Z, row ly=1 faces -Z (towards the table).
export function tableForFour(b, top, edge, chairOpts) {
  b.box(4, 6.0, 12, 24, 0.6, 8, top);
  b.box(4, 5.7, 12, 24, 0.3, 8, edge);
  for (const x of [5, 26.2]) for (const z of [13, 18.2]) b.box(x, 0, z, 0.8, 5.7, 0.8, '#3a3f46', 'metal');
  b.box(5.4, 4.8, 13.4, 21.2, 0.4, 0.4, '#3a3f46', 'metal');
  b.box(5.4, 4.8, 18.2, 21.2, 0.4, 0.4, '#3a3f46', 'metal');
  for (const cx of [8, 24]) { chair(b, cx, 8, 1, chairOpts); chair(b, cx, 24, -1, chairOpts); }
}
defineModel('staff_table', () => {
  const b = new VoxelBuilder({ seed: 404 });
  tableForFour(b, '#c9ad85', '#9a7c58', { seat: '#4f6b5a', frame: '#2f3338' });
  // mugs, newspaper, snack plate
  b.box(7, 6.6, 14, 0.9, 1.0, 0.9, '#f2f2ee'); b.box(7.9, 6.9, 14.3, 0.3, 0.5, 0.3, '#f2f2ee');
  b.box(22.5, 6.6, 17, 0.9, 1.0, 0.9, '#d9534f');
  b.box(13, 6.6, 13.2, 4, 0.12, 3, '#e8e5dc', 'std', FLAT);
  b.box(13.4, 6.72, 13.6, 3.2, 0.03, 0.3, '#555', 'std', FLAT);
  b.box(17.5, 6.6, 16.4, 3, 0.2, 3, '#ffffff'); b.box(18.2, 6.8, 17.1, 1.6, 0.4, 1.4, '#c98a3c');
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ coffee machine on a cabinet  [1,1]
defineModel('coffee_machine', () => {
  const b = new VoxelBuilder({ seed: 405 });
  b.box(1.8, 0, 2.2, 12.4, 0.6, 6.6, '#25282c');
  b.box(1.5, 0.6, 2, 13, 6.4, 7, '#7b8590');
  b.box(7.9, 1, 9, 0.2, 5.6, 0.05, '#5e6670', 'std', FLAT);
  b.box(6.6, 5.4, 9, 0.4, 0.8, 0.3, CHROME, 'metal'); b.box(9, 5.4, 9, 0.4, 0.8, 0.3, CHROME, 'metal');
  b.box(1.2, 7, 1.8, 13.6, 0.6, 7.6, '#d7d3cc');                                   // counter top y 7.6
  // bean-to-cup machine
  b.box(4, 7.6, 2.4, 7, 8.4, 5.4, '#26292e');
  b.box(4.3, 11.6, 7.8, 6.4, 4.0, 0.3, '#b5bac0', 'metal');
  b.box(5.0, 13.8, 8.1, 3, 1.2, 0.08, '#7fd8ff', 'emissive', FLAT);
  for (let i = 0; i < 3; i++) b.box(8.4 + i * 0.7, 13.9, 8.1, 0.5, 0.5, 0.1, '#e8e8e8', 'std', FLAT);
  b.box(5.2, 8.2, 7.8, 4.6, 3.4, 0.1, '#141518', 'std', FLAT);                    // dispense bay
  b.box(6.9, 10.6, 7.8, 1.2, 0.8, 1.0, CHROME, 'metal');                             // spout
  b.box(5.2, 7.6, 7.8, 4.6, 0.4, 1.8, '#8d949c', 'metal');                           // drip tray
  b.box(7.0, 8.0, 8.2, 1.0, 1.3, 1.0, '#f4f4f0');                                    // cup
  b.box(5, 16, 3, 3, 1.4, 3, '#3a2a20');                                             // bean hopper
  b.box(5.2, 17.4, 3.2, 2.6, 0.3, 2.6, '#1c1e22');
  // cups, sugar, milk
  for (let i = 0; i < 3; i++) b.box(11.8, 7.6 + i * 0.9, 3.2, 1.3, 0.9, 1.3, i % 2 ? '#e8e8e4' : '#f4f4f0');
  b.box(12, 7.6, 6.2, 1.1, 1.6, 1.1, '#ffffff'); b.box(12, 9.2, 6.2, 1.1, 0.3, 1.1, '#2a6fd6');
  b.box(2.2, 7.6, 6, 1.4, 1.2, 1.4, '#c9a27a');
  return b.build({ footprint: [1, 1] });
});

// ------------------------------------------------------------------ staff sofa  [2,1]  seats at tile centres, facing +Z
defineModel('staff_sofa', () => {
  const b = new VoxelBuilder({ seed: 406 });
  const fab = '#4c5a66', cush = '#5a6a78';
  for (const [x, z] of [[1.6, 3.6], [29.6, 3.6], [1.6, 13.4], [29.6, 13.4]]) b.box(x, 0, z, 0.8, 0.7, 0.8, '#3a2a1e');
  b.box(1, 0.7, 4, 30, 2.1, 10.6, fab);
  b.box(1, 0.7, 2.6, 30, 8.6, 3.0, fab);                                           // back
  b.box(1, 0.7, 2.6, 2.2, 5.8, 12, fab);                                           // arms
  b.box(28.8, 0.7, 2.6, 2.2, 5.8, 12, fab);
  b.box(3.2, 2.8, 5.6, 12.7, 0.9, 8.8, cush, 'std', { noise: 0.02 });                // seat cushions top 3.7
  b.box(16.1, 2.8, 5.6, 12.7, 0.9, 8.8, cush, 'std', { noise: 0.02 });
  b.box(3.2, 3.7, 4.4, 12.7, 5.0, 1.3, cush, 'std', { noise: 0.02 });                // back cushions
  b.box(16.1, 3.7, 4.4, 12.7, 5.0, 1.3, cush, 'std', { noise: 0.02 });
  b.box(3.8, 3.7, 5.7, 3.2, 2.8, 0.9, '#d98f3e');                                  // throw pillow
  b.box(25.4, 6.5, 3.2, 2.6, 0.15, 1.9, '#e8e5dc', 'std', FLAT);                   // magazine on arm
  return b.build({ footprint: [2, 1] });
});

// ------------------------------------------------------------------ office desk  [2,1]  user works from the front
defineModel('office_desk', () => {
  const b = new VoxelBuilder({ seed: 407 });
  const oak = '#d3c2a4', frame = '#3a3f46';
  b.box(1, 6, 1.2, 30, 0.6, 8.8, oak);                                               // top y 6.6
  b.box(1.5, 0, 1.8, 0.7, 6, 7.6, frame, 'metal');
  b.box(29.8, 0, 1.8, 0.7, 6, 7.6, frame, 'metal');
  b.box(2.2, 2.6, 2, 27.6, 3.4, 0.4, frame, 'metal');                                  // modesty panel
  b.box(22, 0, 2.6, 6.4, 6, 6.4, '#b9b2a4');                                         // drawer pedestal
  for (let k = 0; k < 3; k++) {
    b.box(22.2, 0.3 + k * 1.9, 9, 6, 1.7, 0.1, '#c7c0b2', 'std', FLAT);
    b.box(24.4, 1.4 + k * 1.9, 9.1, 1.6, 0.3, 0.3, CHROME, 'metal');
  }
  monitor(b, 3.8, 6.6, 3.4, 7.2, 4.0, 1, '#4f8fd0');
  monitor(b, 11.6, 6.6, 3.2, 6.0, 3.6, 1, '#3f7fc0');
  b.box(5.4, 6.6, 6.4, 5.2, 0.3, 1.6, '#2b2e33');                                     // keyboard
  b.box(11.6, 6.6, 6.8, 0.8, 0.3, 1.2, '#2b2e33');                                    // mouse
  b.box(19.6, 6.6, 3.6, 3.6, 0.5, 4.2, '#f4f4f0'); b.box(19.8, 7.1, 3.8, 3.2, 0.3, 3.8, '#e6e2d8');  // paper stack
  b.box(26.5, 6.6, 6.5, 1.0, 1.1, 1.0, '#2a6fd6');                                   // mug
  b.box(27, 6.6, 2.2, 1.6, 0.3, 1.6, frame); b.box(27.6, 6.9, 2.6, 0.4, 4.2, 0.4, frame);  // desk lamp
  b.box(25.8, 11.1, 2.4, 2.8, 0.9, 1.6, frame); b.box(26.0, 11.0, 2.6, 2.4, 0.1, 1.2, '#fff1cc', 'emissive', FLAT);
  // office chair (faces -Z, towards the desk), in the free space at the front of tile lx=0
  b.box(5.4, 0.3, 12.6, 5.2, 0.5, 0.8, '#26292e');
  b.box(7.6, 0.3, 10.4, 0.8, 0.5, 5.2, '#26292e');
  b.box(7.6, 0.8, 12.6, 0.8, 2.2, 0.8, STEEL, 'metal');
  b.box(5.3, 3, 10.4, 5.4, 0.8, 5.0, '#2b2f36');                                     // seat top y 3.8
  b.box(5.5, 3.8, 14.8, 5, 5.8, 0.8, '#2b2f36');                                     // backrest
  b.box(5.0, 4.6, 11.5, 0.5, 0.4, 3.4, BLACK); b.box(10.5, 4.6, 11.5, 0.5, 0.4, 3.4, BLACK);
  b.box(5.0, 3.8, 13.2, 0.5, 0.8, 0.5, BLACK); b.box(10.5, 3.8, 13.2, 0.5, 0.8, 0.5, BLACK);
  return b.build({ footprint: [2, 1] });
});

// ------------------------------------------------------------------ filing cabinets + printer  [1,1]
defineModel('filing_cabinet', () => {
  const b = new VoxelBuilder({ seed: 408 });
  const body = '#9aa1a8';
  [[1, 10.4, 4], [5.75, 10.4, 4], [10.5, 6, 2]].forEach(([x0, h, n]) => {
    b.box(x0, 0, 1.5, 4.5, h, 6, body);
    const dh = (h - 0.3) / n;
    for (let k = 0; k < n; k++) {
      const y = 0.3 + k * dh;
      b.box(x0 + 0.2, y, 7.5, 4.1, dh - 0.3, 0.25, '#a9b0b7');
      b.box(x0 + 1.5, y + dh * 0.55, 7.75, 1.5, 0.3, 0.35, CHROME, 'metal');
      b.box(x0 + 1.7, y + dh * 0.55 + 0.5, 7.75, 1.1, 0.5, 0.05, '#f2f2ee', 'std', FLAT);
    }
  });
  // box files on top
  ['#2a6fd6', '#d9534f', '#3a3f46', '#f0b43c'].forEach((c, i) => b.box(1.3 + i * 1.0, 10.4, 2.2, 0.9, 2.6, 4, c));
  b.box(6, 10.4, 2, 4, 0.6, 5.2, '#f4f4f0');                                         // paper trays
  b.box(6, 11.0, 2, 4, 0.6, 5.2, '#e6e2d8');
  // printer on the low cabinet
  b.box(10.6, 6, 2, 4.4, 2.4, 5.2, '#e6e6e2');
  b.box(10.8, 8.4, 2.4, 4.0, 0.3, 3.4, '#3a3d42');
  b.box(11.2, 6.9, 7.2, 3.2, 0.3, 1.4, '#3a3d42');
  b.box(11.4, 7.2, 7.4, 2.8, 0.1, 1.2, '#ffffff', 'std', FLAT);
  b.box(14.2, 8, 7.2, 0.5, 0.2, 0.06, '#5fe08a', 'emissive', FLAT);
  return b.build({ footprint: [1, 1] });
});
