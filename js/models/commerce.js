// Models: commerce (see ARCHITECTURE.md §8)
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';
import { FLAT, STEEL, BLACK, drawText, textWidth, chair, monitor } from './terminal.js';
import { tableForFour } from './facilities.js';

const pick = (b, arr) => arr[Math.floor(b.rand() * arr.length) % arr.length];

// Shared food-court shell: front counter (ly=1, z 21.6..30.4), back counter (z 1..7), menu board.
function foodShell(b, o) {
  // front counter
  b.box(1.3, 0, 22.2, 45.4, 0.7, 7.6, '#1f2125');
  b.box(1, 0.7, 22, 46, 7.3, 8, o.body);
  b.box(0.8, 8, 21.6, 46.4, 0.7, 8.8, o.top, o.topMat || 'std');                  // top y 8.7
  if (o.slats) for (let x = 1; x < 47; x += 2) b.box(x, 1, 30, 1.6, 6.8, 0.3, (x / 2) % 2 < 1 ? o.slats[0] : o.slats[1], 'std', { noise: 0.04 });
  b.box(1, 0.35, 30.3, 46, 0.3, 0.08, o.glow || '#ffd9a0', 'emissive', FLAT);
  // back counter + upper shelf/wall
  b.box(1, 0, 1, 46, 8, 6, o.backBody || o.body);
  b.box(0.8, 8, 0.8, 46.4, 0.6, 6.6, o.top, o.topMat || 'std');
  b.box(0.8, 8.6, 0.2, 46.4, 19.4, 0.8, o.wall);                                    // back wall panel
  b.box(0.8, 25.5, 0.4, 46.4, 2.5, 3.4, BLACK);                                     // light canopy
  b.box(1.2, 25.4, 1.0, 45.6, 0.12, 2.6, '#fff2d8', 'emissive', FLAT);
  // menu board (emissive) on the back wall
  b.box(4, 15, 1.0, 40, 10, 0.6, BLACK);
  b.box(4.4, 15.4, 1.6, 39.2, 9.2, 0.08, o.board, 'emissive', FLAT);
}
function menuLines(b, x, y, w, rows, z, c1 = '#f2efe6', c2 = '#f2c230') {
  for (let r = 0; r < rows; r++) {
    const ww = w * (0.55 + b.rand() * 0.3);
    b.box(x, y - r * 0.9, z, ww, 0.4, 0.05, c1, 'emissive', FLAT);
    b.box(x + w - 1.4, y - r * 0.9, z, 1.4, 0.4, 0.05, c2, 'emissive', FLAT);
  }
}
function register(b, x, z) {
  b.box(x, 8.7, z, 3.6, 1.2, 3, '#2a2c30');
  b.box(x + 0.4, 9.9, z + 0.6, 2.8, 2.2, 0.4, BLACK);
  b.box(x + 0.6, 10.1, z + 0.52, 2.4, 1.8, 0.08, '#5fa8ff', 'emissive', FLAT);
  b.box(x + 0.9, 9.9, z + 2.2, 1.8, 1.2, 0.3, BLACK);
  b.box(x + 1.05, 10.05, z + 2.5, 1.5, 0.9, 0.06, '#7fe0a0', 'emissive', FLAT);
}

// ------------------------------------------------------------------ café  [3,2]
defineModel('cafe_counter', () => {
  const b = new VoxelBuilder({ seed: 501 });
  foodShell(b, { body: '#efe9df', top: '#2d2f33', slats: ['#8c6a48', '#7d5d3e'], wall: '#5a4434', board: '#1d2226', backBody: '#7d5d3e' });
  // menu content
  const tw = textWidth('CAFE', 0.65);
  drawText(b, 'CAFE', 24 - tw / 2, 19.4, 1.68, 0.65, 0.05, '#f3c969');
  menuLines(b, 5.4, 23.2, 11, 8, 1.68);
  menuLines(b, 31.6, 23.2, 11, 8, 1.68);
  menuLines(b, 18.4, 17.6, 11.2, 2, 1.68, '#c9d4d9', '#f3c969');
  // pastry display case (left of front counter)
  b.box(2.2, 8.7, 22.4, 13.6, 0.6, 7.2, '#cfd3d8', 'metal');
  b.box(2.4, 9.3, 22.6, 13.2, 0.1, 6.8, '#f6f0e0', 'std', FLAT);
  b.box(2.4, 11.6, 22.6, 13.2, 0.25, 6.8, '#d8eef8', 'glass');                      // glass shelf
  const pastries = ['#c98a3c', '#a8642a', '#e3b36a', '#d97a8a', '#7a4a2a', '#efd9a8'];
  for (let s = 0; s < 2; s++) for (let i = 0; i < 6; i++) {
    const y = s ? 11.85 : 9.4;
    b.box(2.9 + i * 2.15, y, 24 + (i % 2) * 2.2, 1.6, 0.9, 1.6, pastries[(i + s * 3) % 6], 'std', { noise: 0.06 });
  }
  b.box(2.2, 9.3, 22.4, 13.6, 4.8, 7.2, '#d8eef8', 'glass');
  b.box(2.2, 14.1, 22.4, 13.6, 0.3, 7.2, '#cfd3d8', 'metal');
  b.box(2.6, 13.9, 23, 12.8, 0.18, 6, '#fff4dc', 'emissive', FLAT);
  register(b, 19.5, 23.2);
  b.box(24.4, 8.7, 27, 1.6, 2, 1.6, '#c9ccd1', 'metal');                             // tip jar
  // espresso machine + grinder
  b.box(31, 8.7, 23.2, 12, 4.8, 5.2, '#c3c8ce', 'metal');
  b.box(31, 13.5, 23.2, 12, 0.5, 5.2, '#2b2e33');
  b.box(31.2, 9.6, 28.4, 11.6, 1.2, 0.1, '#b8322c', 'std', FLAT);                    // red band (customer side)
  for (let i = 0; i < 3; i++) {                                                     // group heads (barista side)
    const gx = 32.6 + i * 3.6;
    b.box(gx, 11.2, 22.4, 1.6, 1.0, 0.8, '#d6dbe0', 'metal');
    b.box(gx - 0.4, 10.6, 21.8, 2.4, 0.6, 1.4, '#1c1e22');                           // portafilter
    b.box(gx + 0.1, 8.7, 21.9, 1.4, 0.3, 1.2, '#8d949c', 'metal');
  }
  b.box(43.2, 9.5, 22, 0.3, 3, 0.3, '#d6dbe0', 'metal');                             // steam wand
  for (let i = 0; i < 5; i++) b.box(31.8 + i * 2.2, 14, 24 + (i % 2), 1.4, 1.1, 1.4, '#f4f4f0');   // cups on top
  b.box(27.4, 8.7, 23.6, 2.6, 3.6, 2.6, '#1f2125');                                  // grinder
  b.box(27.7, 12.3, 23.9, 2, 2.2, 2, '#5a3a24', 'glass');
  b.box(27.5, 14.5, 23.7, 2.4, 0.4, 2.4, '#1f2125');
  // back counter: fridge, syrups, cups, sandwich chiller
  b.box(2, 0.6, 6.95, 10, 6.8, 0.1, '#e8f4ff', 'emissive', FLAT);                    // under-counter fridge
  for (let i = 0; i < 4; i++) b.box(2.6 + i * 2.4, 1.2, 7.05, 1.4, 2.4, 0.4, pick(b, ['#f2f2f2', '#c98a3c', '#5fd38a', '#f0b43c']));
  b.box(2, 0.6, 7.1, 10, 6.8, 0.1, '#d8eef8', 'glass');
  const syrup = ['#b8322c', '#d98f3e', '#6b3a2a', '#e3c36a', '#4a7a3a', '#8a3a6a'];
  for (let i = 0; i < 6; i++) b.box(14 + i * 1.3, 8.6, 2.2, 0.9, 2.8, 0.9, syrup[i], 'glossy');
  for (let i = 0; i < 4; i++) b.box(26 + i * 1.5, 8.6, 2.4, 1.2, 1.2 + i * 0.4, 1.2, '#f4f4f0');
  b.box(34, 8.6, 1.6, 11, 4.2, 4.6, '#cfd3d8', 'metal');                             // pastry chiller
  b.box(34.4, 9.2, 6.2, 10.2, 3.2, 0.1, '#fff4dc', 'emissive', FLAT);
  b.box(34.2, 9.0, 6.25, 10.6, 3.6, 0.1, '#d8eef8', 'glass');
  return b.build({ footprint: [3, 2] });
});

// ------------------------------------------------------------------ burger bar  [3,2]
function burgerIcon(b, x, y, z, s = 1) {
  const L = [['#c98a3c', 1.2, 0.2], ['#f2c230', 0.35, 0], ['#5a3220', 0.7, 0], ['#5fbf3a', 0.35, -0.2], ['#c98a3c', 0.7, 0]];
  let yy = y;
  for (let i = L.length - 1; i >= 0; i--) {
    const [c, h, inset] = L[i];
    b.box(x + inset * s, yy, z, (5 - inset * 2) * s, h * s, 0.05, c, 'emissive', FLAT);
    yy += h * s;
  }
}
defineModel('burger_counter', () => {
  const b = new VoxelBuilder({ seed: 502 });
  foodShell(b, { body: '#b8322c', top: '#c3c8ce', topMat: 'metal', wall: '#e9e3d6', board: '#141414', backBody: '#c3c8ce', glow: '#ffcf6a' });
  b.box(1, 3.4, 30.05, 46, 1.2, 0.1, '#f2c230', 'std', FLAT);                       // front stripes
  b.box(1, 5.2, 30.05, 46, 0.5, 0.1, '#f4f4f0', 'std', FLAT);
  const tw = textWidth('BURGER', 0.36);
  b.box(24 - tw / 2 - 0.8, 21.7, 1.68, tw + 1.6, 3.0, 0.05, '#b8322c', 'emissive', FLAT);
  drawText(b, 'BURGER', 24 - tw / 2, 21.95, 1.73, 0.36, 0.05, '#ffffff');
  // three menu panels with pictures
  for (let i = 0; i < 3; i++) {
    const px = 6 + i * 12.6;
    b.box(px, 16, 1.68, 10.4, 5.4, 0.05, '#2a2420', 'emissive', FLAT);
    burgerIcon(b, px + 0.6, 17.3, 1.73, 0.8);
    b.box(px + 5.4, 18.0, 1.73, 1.0, 2.2, 0.05, '#e03a2a', 'emissive', FLAT);         // fries/drink
    b.box(px + 6.8, 17.3, 1.73, 1.4, 2.8, 0.05, i === 1 ? '#3a7bd5' : '#f2c230', 'emissive', FLAT);
    b.box(px + 0.6, 16.4, 1.73, 6, 0.4, 0.05, '#f4f4f0', 'emissive', FLAT);
    b.box(px + 8.2, 16.4, 1.73, 1.6, 0.6, 0.05, '#f2c230', 'emissive', FLAT);
  }
  register(b, 6, 23.2);
  register(b, 22, 23.2);
  // trays ready for pick-up
  for (const tx of [12, 28]) {
    b.box(tx, 8.7, 24.5, 5.4, 0.25, 4, '#d9532c');
    b.box(tx + 0.5, 8.95, 25, 2.2, 1.0, 2.2, '#c98a3c');                              // wrapped burger
    b.box(tx + 3.2, 8.95, 25, 1.2, 1.6, 1.2, '#e03a2a');                              // fries box
    b.box(tx + 3.3, 10.55, 25.1, 1.0, 0.4, 1.0, '#f2c230');
    b.box(tx + 2.8, 8.95, 27.1, 1.4, 2.2, 1.4, '#f4f4f0');                            // cup
    b.box(tx + 3.4, 11.15, 27.6, 0.2, 0.8, 0.2, '#e03a2a');
  }
  // self-serve drink dispenser on the right of the counter
  b.box(36, 8.7, 22.6, 10, 6.4, 5, '#2b2e33');
  b.box(36.4, 12, 27.6, 9.2, 2.6, 0.08, '#ff6a3a', 'emissive', FLAT);
  for (let i = 0; i < 4; i++) {
    b.box(36.8 + i * 2.3, 10.6, 27.6, 1.6, 1.2, 0.6, '#c3c8ce', 'metal');
    b.box(37.2 + i * 2.3, 11.1, 27.7, 0.8, 0.6, 0.05, ['#d93a3a', '#3a7bd5', '#f0b43c', '#5fd38a'][i], 'emissive', FLAT);
  }
  b.box(36.4, 8.7, 27.6, 9.2, 0.4, 0.8, '#8d949c', 'metal');                         // drip grate
  // back line: fryer, grill + hood, heat-lamp pass
  b.box(2, 8.6, 1.8, 9, 1.8, 5, '#b5bac0', 'metal');                                  // fryer
  b.box(2.6, 10.4, 2.4, 3.4, 0.1, 3.8, '#c9a040', 'std', FLAT);
  b.box(6.8, 10.4, 2.4, 3.4, 0.1, 3.8, '#c9a040', 'std', FLAT);
  b.box(3.6, 10.5, 4.6, 1.2, 1.2, 0.6, '#1c1e22'); b.box(7.8, 10.5, 4.6, 1.2, 1.2, 0.6, '#1c1e22');
  b.box(13, 8.6, 1.8, 14, 0.8, 5, '#2b2e33');                                         // flat-top grill
  for (let i = 0; i < 5; i++) b.box(14 + i * 2.5, 9.4, 3 + (i % 2) * 1.2, 1.6, 0.4, 1.6, '#5a3220');
  b.box(12.4, 13.2, 1.0, 15.2, 1.4, 5.8, '#c3c8ce', 'metal');                         // low hood (below the menu)
  b.box(12.8, 13.1, 1.4, 14.4, 0.1, 5.0, '#ffd9a0', 'emissive', FLAT);
  b.box(30, 8.6, 1.6, 15, 0.4, 5.4, '#c3c8ce', 'metal');                              // pass shelf
  b.box(30, 13, 1.6, 15, 0.6, 5.4, '#c3c8ce', 'metal');
  b.box(30.4, 12.9, 2.2, 14.2, 0.1, 4.2, '#ff8a3a', 'emissive', FLAT);                // heat lamp
  for (let i = 0; i < 5; i++) b.box(31 + i * 2.8, 9.0, 3, 1.8, 1.0, 1.8, i % 2 ? '#f2c230' : '#c98a3c');
  return b.build({ footprint: [3, 2] });
});

// ------------------------------------------------------------------ dining table  [2,2]  seats like the staff table
defineModel('food_table', () => {
  const b = new VoxelBuilder({ seed: 503 });
  tableForFour(b, '#eae6de', '#8c6a48', { seat: '#a8774a', frame: '#1f2125', backH: 4.4 });
  b.box(6, 6.6, 13, 5.4, 0.25, 4, '#d9532c');                                         // tray
  b.box(6.5, 6.85, 13.4, 2.2, 1.0, 2.2, '#c98a3c');
  b.box(9.4, 6.85, 13.6, 1.2, 2.2, 1.2, '#f4f4f0');
  b.box(15, 6.6, 15.2, 1.6, 1.6, 1.0, '#c3c8ce', 'metal');                            // napkin holder
  b.box(15.2, 7.4, 15.1, 1.2, 0.9, 1.2, '#ffffff');
  b.box(22, 6.6, 17, 1.0, 2.4, 1.0, '#3a7bd5');                                       // bottle
  b.box(19.6, 6.6, 15.6, 1.2, 1.3, 1.2, '#f4f4f0');
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ newsstand  [2,2]
const COVERS = ['#d9534f', '#3a7bd5', '#f0b43c', '#5fd38a', '#e8e5dc', '#6b4aa8', '#2a2c30', '#e07a9a', '#3fa0c0', '#c9a040'];
defineModel('newsstand', () => {
  const b = new VoxelBuilder({ seed: 504 });
  const wood = '#7d5d3e', navy = '#1d2e4a';
  // back shelving
  b.box(1, 0, 1, 30, 16, 1, wood);
  b.box(1, 0, 2, 0.8, 16, 4.5, wood); b.box(30.2, 0, 2, 0.8, 16, 4.5, wood);
  b.box(1, 0, 2, 30, 1.2, 4.5, wood);
  for (let s = 0; s < 4; s++) {
    const y = 1.2 + s * 3.4;
    b.box(1.8, y + 3.1, 2, 28.4, 0.3, 4.5, wood);
    for (let x = 2.2; x < 29.4; x += 1.8) {
      const h = 2.2 + b.rand() * 0.6;
      b.box(x, y, 4.6 - b.rand() * 0.4, 1.6, h, 0.35, pick(b, COVERS), 'std', { noise: 0.05 });
    }
  }
  b.box(1, 16, 0.6, 30, 6, 1.4, navy);                                                  // sign above shelves
  const tw = textWidth('NEWS', 0.75);
  drawText(b, 'NEWS', 16 - tw / 2, 16.4, 2.0, 0.75, 0.06, '#ffffff');
  b.box(2, 21.2, 2.0, 28, 0.3, 0.06, '#f2c230', 'emissive', FLAT);
  // drinks fridge (right)
  b.box(24.5, 0, 7, 6.5, 14, 5.6, '#e6e6e6');
  b.box(25, 0.8, 12.6, 5.5, 12.4, 0.1, '#eaf6ff', 'emissive', FLAT);
  for (let s = 0; s < 4; s++) for (let i = 0; i < 3; i++) b.box(25.4 + i * 1.7, 1.2 + s * 3, 12.7, 1.2, 2.2, 0.6, pick(b, ['#d93a3a', '#3a7bd5', '#5fd38a', '#f0b43c', '#f2f2f2']), 'glossy');
  b.box(25, 0.8, 13.4, 5.5, 12.4, 0.1, '#d8eef8', 'glass');
  b.box(24.5, 13.2, 12.6, 6.5, 0.8, 0.9, '#c9302c');
  // tiered magazine rack (front left)
  for (let t = 0; t < 3; t++) {
    const z = 28 - t * 2.6, h = 2.5 + t * 2.4;
    b.box(1.6, 0, z, 11, h, 2.6, wood);
    for (let i = 0; i < 5; i++) b.box(2 + i * 2.1, h, z + 0.3, 1.8, 0.25, 2.1, pick(b, COVERS), 'std', { noise: 0.05 });
  }
  // counter (front right) with register and candy rack
  b.box(14.5, 0, 22, 16.5, 7.5, 8, '#e9e3d6');
  b.box(14.5, 1, 29.9, 16.5, 6.3, 0.2, navy);
  b.box(14.2, 7.5, 21.8, 17.1, 0.5, 8.4, '#2d2f33');
  register(b, 24, 22.6);
  b.box(15.2, 8, 26.4, 7, 3.4, 2.6, '#c9ccd1', 'metal');                                // candy rack
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) b.box(15.5 + i * 1.12, 8.6 + r * 1.5, 28.95, 0.9, 1.2, 0.2, pick(b, COVERS), 'std', { noise: 0.06 });
  return b.build({ footprint: [2, 2] });
});

// ------------------------------------------------------------------ duty free shop  [3,3]
const BOTTLES = ['#6b3a1a', '#8a5a2a', '#2f5a3a', '#c9a040', '#1f2a3a', '#7a2a3a', '#d8d4c8', '#3a6a8a', '#b87a3a'];
function bottleShelf(b, x0, x1, z, depth, y0, levels, dy, faceZ = true) {
  for (let s = 0; s < levels; s++) {
    const y = y0 + s * dy;
    b.box(x0, y - 0.3, z, x1 - x0, 0.3, depth, '#f4efe6');
    b.box(x0 + 0.1, y - 0.5, z + depth - 0.2, x1 - x0 - 0.2, 0.18, 0.12, '#fff1d0', 'emissive', FLAT);
    for (let x = x0 + 0.3; x < x1 - 1; x += 1.55) {
      const h = 1.6 + b.rand() * 1.2, c = pick(b, BOTTLES);
      b.box(x, y, z + depth * 0.35, 1.0, h, 1.0, c, 'glossy');
      b.box(x + 0.3, y + h, z + depth * 0.35 + 0.3, 0.4, 0.5, 0.4, '#2a2420');
    }
  }
}
defineModel('dutyfree_shop', () => {
  const b = new VoxelBuilder({ seed: 505 });
  const wall = '#2a2d33', lac = '#f4f1ea';
  b.box(0.5, 0, 0.5, 47, 0.25, 47, '#d9cdb8', 'std', { noise: 0, shade: 0 });           // wood floor
  for (let z = 4; z < 47; z += 4) b.box(0.5, 0.25, z, 47, 0.02, 0.1, '#c4b8a2', 'std', FLAT);
  // back wall + bottle shelving
  b.box(0.5, 0.25, 0.5, 47, 27, 1.5, wall);
  b.box(2, 0.25, 2, 44, 18, 1.2, lac);
  bottleShelf(b, 2, 46, 3.2, 3, 2.4, 5, 3.4);
  // side walls with perfume (left) and chocolates (right)
  for (const [x, wx] of [[0.5, 2.5], [45, 47.5]]) b.box(x, 0.25, 2, wx - x, 27, 30, wall);
  for (let s = 0; s < 4; s++) {
    const y = 2.6 + s * 3.4;
    b.box(2.5, y - 0.3, 4, 3, 0.3, 27, lac); b.box(42, y - 0.3, 4, 3, 0.3, 27, lac);
    for (let z = 4.4; z < 30; z += 1.6) {
      b.box(3.2, y, z, 1.3, 1.2 + b.rand() * 1.2, 1.0, pick(b, ['#e8d8c8', '#c9a0c8', '#f0d0a0', '#a0c8e8', '#e8a0a0', '#1f1f1f']), 'glossy');
      b.box(42.6, y, z, 1.8, 1.0 + b.rand() * 0.6, 1.2, pick(b, ['#5a3220', '#c9a040', '#7a2a3a', '#2f5a3a', '#e8d8c8', '#b8322c']));
    }
  }
  // glowing light columns on the front ends of the side walls
  b.box(0.5, 0.25, 32, 2.5, 27, 1.2, '#fff4dc', 'emissive', FLAT);
  b.box(45, 0.25, 32, 2.5, 27, 1.2, '#fff4dc', 'emissive', FLAT);
  // signage band on top of the back wall
  b.box(0.5, 27.25, 0.3, 47, 5.2, 2.6, '#14161a');
  const label = 'DUTY FREE', px = 0.62, tw = textWidth(label, px);
  drawText(b, label, 24 - tw / 2, 27.9, 2.9, px, 0.08, '#f3c969');
  b.box(3, 27.6, 2.9, 3.2, 3.2, 0.08, '#f3c969', 'emissive', FLAT);
  drawText(b, '^', 3.1, 27.7, 2.98, 0.42, 0.05, '#14161a');
  // centre display islands
  for (const x0 of [9, 26]) {
    b.box(x0, 0.25, 14, 13, 6, 9, lac);
    b.box(x0 - 0.2, 6.25, 13.8, 13.4, 0.4, 9.4, '#c9a86a', 'metal');
    for (let i = 0; i < 6; i++) {
      const gx = x0 + 0.8 + (i % 3) * 4.1, gz = 15 + Math.floor(i / 3) * 4;
      if (i % 2) b.box(gx, 6.65, gz, 3, 2 + b.rand() * 1.5, 3, pick(b, ['#b8322c', '#1f2a3a', '#c9a040', '#2f5a3a']));
      else { b.box(gx + 0.6, 6.65, gz + 0.6, 1.4, 3.2, 1.4, pick(b, BOTTLES), 'glossy'); b.box(gx + 1, 9.85, gz + 1, 0.6, 0.6, 0.6, '#2a2420'); }
    }
  }
  // perfume tester tower
  b.box(21.8, 0.25, 30, 4.4, 11, 4.4, '#14161a');
  b.box(22.2, 11.25, 30.4, 3.6, 0.3, 3.6, '#c9a86a', 'metal');
  for (let i = 0; i < 4; i++) b.box(22.4 + (i % 2) * 2, 11.55, 30.6 + Math.floor(i / 2) * 2, 1.2, 1.6, 1.2, pick(b, ['#e8d8c8', '#c9a0c8', '#f0d0a0', '#a0c8e8']), 'glass');
  b.box(22, 6, 34.4, 4, 3, 0.08, '#f3c969', 'emissive', FLAT);
  // front vitrine (watches & sunglasses) and checkout
  b.box(3, 0.25, 40, 16, 5.5, 5, lac);
  b.box(3.4, 5.75, 40.4, 15.2, 0.1, 4.2, '#2a2d33', 'std', FLAT);
  for (let i = 0; i < 7; i++) b.box(4 + i * 2.1, 5.85, 41.6 + (i % 2) * 1.2, 1.2, 0.3, 1.0, pick(b, ['#c9a86a', '#d6dbe0', '#1f1f1f']), 'metal');
  b.box(3.2, 5.8, 40.2, 15.6, 0.1, 4.6, '#fff4dc', 'emissive', FLAT);
  b.box(3, 5.75, 40, 16, 3, 5, '#d8eef8', 'glass');
  b.box(31, 0.25, 37, 14, 7.5, 6, '#14161a');
  b.box(30.8, 7.75, 36.8, 14.4, 0.5, 6.4, '#c9a86a', 'metal');
  b.box(31, 2, 43, 14, 0.4, 0.08, '#f3c969', 'emissive', FLAT);
  register(b, 39, 37.6);
  for (let i = 0; i < 3; i++) b.box(32 + i * 2.4, 8.25, 38 + (i % 2), 1.8, 2.4, 1.0, '#e8e2d4');  // paper bags
  return b.build({ footprint: [3, 3] });
});

// ------------------------------------------------------------------ shop shelf (double-sided gondola)  [2,1]
defineModel('shop_shelf', () => {
  const b = new VoxelBuilder({ seed: 506 });
  const metal = '#e9e9e6';
  b.box(1.2, 0, 3.2, 29.6, 1.0, 9.6, '#3a3f46');
  b.box(1, 0, 7.5, 30, 13.6, 1, metal);                                                   // spine
  b.box(1, 0, 3, 0.8, 13.6, 10, metal); b.box(30.2, 0, 3, 0.8, 13.6, 10, metal);          // end panels
  const goods = ['#d9534f', '#3a7bd5', '#f0b43c', '#5fd38a', '#f4f4f0', '#6b4aa8', '#e07a2a', '#3fa0c0', '#c9a040', '#2a2c30'];
  for (const side of [1, -1]) {
    for (let s = 0; s < 4; s++) {
      const y = 1 + s * 3.15;
      const z0 = side > 0 ? 8.5 : 3.2, d = 4.3;
      b.box(1.8, y - 0.25, z0, 28.4, 0.25, d, metal);
      b.box(1.8, y - 0.25, side > 0 ? z0 + d : z0 - 0.08, 28.4, 0.5, 0.08, '#ffd84a', 'std', FLAT);  // price rail
      let x = 2.1;
      while (x < 29.4) {
        const w = 1.4 + b.rand() * 1.6, h = 1.6 + b.rand() * 1.1;
        if (x + w > 29.9) break;
        const c = pick(b, goods);
        for (let k = 0; k < 2; k++) b.box(x, y, side > 0 ? z0 + 0.2 + k * 2.0 : z0 + 2.3 - k * 2.0, w - 0.15, h, 1.8, c, 'std', { noise: 0.04 });
        x += w;
      }
    }
  }
  b.box(1, 13.6, 3, 30, 0.6, 10, metal);
  b.box(10, 14.2, 7.6, 12, 2.4, 0.8, '#b8322c');                                          // header sign
  b.box(10.4, 14.5, 8.4, 11.2, 1.8, 0.06, '#ff6a5a', 'emissive', FLAT);
  b.box(10.4, 14.5, 7.54, 11.2, 1.8, 0.06, '#ff6a5a', 'emissive', FLAT);
  return b.build({ footprint: [2, 1] });
});
