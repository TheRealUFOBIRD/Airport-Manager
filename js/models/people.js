// Models: people (see ARCHITECTURE.md §8)
//
// person_body_a|b|c : torso + arms + head, NO legs. Feet level at y = 0, top of head ~0.9.
//                     Shirt/jacket/sleeves are `tint` (white vertex colour) -> per-instance shirt/uniform colour.
//                     Origin = (0,0,0) is directly below the hip centre. Anchor `hip` = [0, 0.42, 0].
// person_leg        : one leg + shoe, pivot (hip) at y = 0, extends down to y = -0.42. Toe points +Z.
//                     Mount two legs at hip ± LEG_OFFSET_X on x (0.053 units).
// suitcase, bag, litter : small props, origin = bounds centre on x/z, bottom at y = 0.
import { defineModel } from './library.js';
import { VoxelBuilder } from './voxel.js';

export const HIP_HEIGHT = 0.42;
export const LEG_OFFSET_X = 0.053;

const HIP = 6.72;          // 0.42 units in voxels (1/16)
const SHIRT = '#f4f4f4', SLEEVE = '#ebebeb', COLLAR = '#ffffff';
const FL = { noise: 0, shade: 0 };

// footprint [0,0] keeps the authored origin exactly (x/z = 0 at the hip axis, y = 0 at the feet).
const buildExact = (b) => b.build({ footprint: [0, 0] });

function body(b, v) {
  const { skin, trousers, belt = '#2a2420', longSleeves = false, narrow = false } = v;
  const sw = narrow ? 1.85 : 1.95;                          // half chest width
  // pelvis (trouser colour, overlaps the top of the legs so the joint never shows)
  b.box(-1.72, 6.0, -1.0, 3.44, 1.7, 2.0, trousers);
  b.box(-1.78, 7.45, -1.05, 3.56, 0.32, 2.1, belt, 'std', FL);
  b.box(-0.3, 7.47, 1.05, 0.6, 0.28, 0.06, '#b9a46a', 'metal', FL);       // buckle
  // torso (tint)
  b.box(-1.74, 7.7, -1.05, 3.48, 1.8, 2.1, SHIRT, 'tint', { noise: 0, shade: 0.1 });
  b.box(-sw, 9.4, -1.15, sw * 2, 1.75, 2.3, SHIRT, 'tint', { noise: 0, shade: 0.08 });
  b.box(-sw + 0.1, 11.1, -1.0, sw * 2 - 0.2, 0.45, 2.0, SHIRT, 'tint', { noise: 0, shade: 0.05 });
  b.box(-0.9, 11.3, -0.75, 1.8, 0.4, 1.6, COLLAR, 'tint', FL);             // collar
  b.box(-0.08, 7.8, 1.15, 0.16, 3.2, 0.05, '#d4d4d4', 'tint', FL);         // placket
  // arms
  for (const s of [-1, 1]) {
    const ax = s > 0 ? sw : -sw - 0.92;
    b.box(ax, 9.1, -0.55, 0.92, 2.3, 1.1, SLEEVE, 'tint', { noise: 0, shade: 0.1 });
    if (longSleeves) b.box(ax + 0.04, 7.4, -0.5, 0.84, 1.75, 1.0, SLEEVE, 'tint', { noise: 0, shade: 0.1 });
    else b.box(ax + 0.08, 7.4, -0.47, 0.78, 1.75, 0.94, skin);
    b.box(ax + 0.08, 6.45, -0.45, 0.78, 0.98, 0.92, skin);                 // hand
  }
  // neck + head
  b.box(-0.55, 11.4, -0.5, 1.1, 0.7, 1.0, skin);
  b.box(-1.2, 12.0, -1.15, 2.4, 2.3, 2.35, skin, 'std', { noise: 0, shade: 0.1 });
  b.box(-1.3, 12.7, -0.3, 0.1, 0.7, 0.6, skin, 'std', FL);                 // ears
  b.box(1.2, 12.7, -0.3, 0.1, 0.7, 0.6, skin, 'std', FL);
  b.box(-0.75, 13.15, 1.2, 0.42, 0.38, 0.06, '#1b1b1b', 'std', FL);       // eyes
  b.box(0.33, 13.15, 1.2, 0.42, 0.38, 0.06, '#1b1b1b', 'std', FL);
  b.box(-0.18, 12.6, 1.2, 0.36, 0.5, 0.22, skin);                          // nose
  b.box(-0.45, 12.3, 1.2, 0.9, 0.12, 0.05, '#7a3f35', 'std', FL);          // mouth
}

// ------------------------------------------------------------------ A: light skin, short brown hair
defineModel('person_body_a', () => {
  const b = new VoxelBuilder({ seed: 201 });
  const hair = '#5a3b22';
  body(b, { skin: '#e8bd9c', trousers: '#2c3646' });
  b.box(-1.3, 14.0, -1.27, 2.6, 0.5, 2.6, hair);
  b.box(-1.3, 12.6, -1.32, 2.6, 1.5, 0.4, hair);
  b.box(-1.32, 13.1, -1.2, 0.22, 1.0, 1.4, hair);
  b.box(1.1, 13.1, -1.2, 0.22, 1.0, 1.4, hair);
  b.box(-1.25, 13.75, 1.15, 2.5, 0.35, 0.15, hair);
  b.box(-0.8, 13.6, 1.2, 0.5, 0.12, 0.06, hair, 'std', FL);                // brows
  b.box(0.3, 13.6, 1.2, 0.5, 0.12, 0.06, hair, 'std', FL);
  b.anchor('hip', 0, HIP, 0);
  return buildExact(b);
});

// ------------------------------------------------------------------ B: dark skin, cropped black hair, beard, backpack, long sleeves
defineModel('person_body_b', () => {
  const b = new VoxelBuilder({ seed: 202 });
  const hair = '#17120f', pack = '#3c4652';
  body(b, { skin: '#6f4630', trousers: '#3a3732', belt: '#1a1a1a', longSleeves: true });
  b.box(-1.26, 14.0, -1.22, 2.52, 0.4, 2.5, hair);
  b.box(-1.26, 12.9, -1.27, 2.52, 1.2, 0.3, hair);
  b.box(-1.26, 13.3, -1.2, 0.18, 0.8, 1.5, hair);
  b.box(1.08, 13.3, -1.2, 0.18, 0.8, 1.5, hair);
  b.box(-1.0, 12.0, 1.1, 2.0, 0.45, 0.18, hair);                           // beard
  b.box(-1.24, 12.0, 0.2, 0.2, 0.9, 1.0, hair);
  b.box(1.04, 12.0, 0.2, 0.2, 0.9, 1.0, hair);
  b.box(-0.8, 13.6, 1.2, 0.5, 0.12, 0.06, hair, 'std', FL);
  b.box(0.3, 13.6, 1.2, 0.5, 0.12, 0.06, hair, 'std', FL);
  // backpack
  b.box(-1.6, 8.0, -2.55, 3.2, 3.4, 1.4, pack);
  b.box(-1.5, 11.3, -2.3, 3.0, 0.4, 1.1, pack);
  b.box(-1.15, 8.3, -2.9, 2.3, 1.6, 0.35, '#2f3741');                      // pocket
  b.box(-1.2, 9.95, -2.92, 2.4, 0.12, 0.06, '#c9a21e', 'std', FL);         // zip
  for (const x of [-1.45, 1.0]) {
    b.box(x, 11.15, -1.25, 0.45, 0.32, 2.45, '#2a3038');                   // straps over shoulders
    b.box(x, 8.7, 1.15, 0.45, 2.6, 0.09, '#2a3038', 'std', FL);
  }
  b.anchor('hip', 0, HIP, 0);
  return buildExact(b);
});

// ------------------------------------------------------------------ C: medium skin, long auburn hair, shoulder handbag
defineModel('person_body_c', () => {
  const b = new VoxelBuilder({ seed: 203 });
  const hair = '#9b4a26', skin = '#c68c66';
  body(b, { skin, trousers: '#232428', belt: '#5a3a24', narrow: true });
  b.box(-1.3, 14.0, -1.27, 2.6, 0.48, 2.6, hair);
  b.box(-1.3, 10.4, -1.4, 2.6, 3.7, 0.5, hair);                            // long back
  b.box(-1.33, 11.5, -1.25, 0.26, 2.6, 1.7, hair);
  b.box(1.07, 11.5, -1.25, 0.26, 2.6, 1.7, hair);
  b.box(-1.25, 13.65, 1.15, 1.5, 0.45, 0.15, hair);                        // side-swept fringe
  b.box(0.25, 13.85, 1.15, 1.0, 0.25, 0.15, hair);
  b.box(-0.45, 12.3, 1.2, 0.9, 0.14, 0.06, '#a8403f', 'std', FL);         // lips
  // handbag on the right shoulder
  b.box(2.82, 6.9, -0.85, 0.75, 1.9, 2.0, '#7a4a2a');
  b.box(2.84, 8.45, -0.85, 0.8, 0.35, 2.0, '#5e3820');
  b.box(3.57, 7.6, -0.2, 0.06, 0.5, 0.7, '#c8a85a', 'metal', FL);
  b.box(2.9, 8.8, -0.12, 0.16, 2.7, 0.28, '#5e3820');
  b.box(1.3, 11.45, -0.12, 1.75, 0.2, 0.28, '#5e3820');
  b.anchor('hip', 0, HIP, 0);
  return buildExact(b);
});

// ------------------------------------------------------------------ leg: pivot at y=0 (hip), down to -0.42
defineModel('person_leg', () => {
  const b = new VoxelBuilder({ seed: 204 });
  const tr = '#2d323b';
  b.box(-0.82, -3.2, -0.82, 1.64, 3.2, 1.64, tr, 'std', { noise: 0, shade: 0.06 });   // thigh
  b.box(-0.76, -5.95, -0.76, 1.52, 2.8, 1.52, tr, 'std', { noise: 0, shade: 0.1 });   // shin
  b.box(-0.8, -6.47, -0.95, 1.6, 0.6, 2.55, '#3a2c24');                                // shoe
  b.box(-0.84, -6.72, -1.0, 1.68, 0.26, 2.7, '#121212', 'std', FL);                    // sole
  b.box(-0.6, -6.0, -0.55, 1.2, 0.12, 1.2, '#e8e8e8', 'std', FL);                      // sock line
  return buildExact(b);
});

// ------------------------------------------------------------------ rolling suitcase (tint shell)
defineModel('suitcase', () => {
  const b = new VoxelBuilder({ seed: 205 });
  b.box(0, 0.6, 0, 3.4, 5.0, 2.0, '#f2f2f2', 'tint', { noise: 0 });
  for (const x of [0.6, 1.58, 2.56]) b.box(x, 1.0, 2.0, 0.25, 4.2, 0.06, '#cfcfcf', 'tint', FL);
  b.box(-0.04, 3.0, -0.04, 3.48, 0.2, 2.08, '#3a3a3a', 'std', FL);                    // zip seam
  for (const [x, z] of [[0.1, 0.1], [2.7, 0.1], [0.1, 1.3], [2.7, 1.3]]) b.box(x, 0, z, 0.6, 0.6, 0.6, '#1b1b1b');
  for (const x of [0.7, 2.45]) b.box(x, 5.6, 0.75, 0.25, 3.0, 0.25, '#aab0b8', 'metal');
  b.box(0.6, 8.6, 0.65, 2.2, 0.45, 0.45, '#1b1b1b');                                   // grip
  b.box(1.2, 5.6, 1.35, 1.0, 0.35, 0.4, '#262626');                                    // carry handle
  return b.build();
});

// ------------------------------------------------------------------ checked bag (~0.25 long) for belts and carts
defineModel('bag', () => {
  const b = new VoxelBuilder({ seed: 206 });
  b.box(0, 0, 0, 4, 1.9, 2.6, '#f2f2f2', 'tint', { noise: 0 });
  b.box(0.15, 1.9, 0.15, 3.7, 0.12, 2.3, '#e2e2e2', 'tint', FL);
  b.box(0.2, 2.02, 1.22, 3.6, 0.08, 0.16, '#2a2a2a', 'std', FL);                        // zip
  b.box(1.3, 2.0, 0.9, 0.2, 0.5, 0.8, '#222'); b.box(2.5, 2.0, 0.9, 0.2, 0.5, 0.8, '#222');
  b.box(1.3, 2.5, 0.9, 1.4, 0.2, 0.8, '#222');                                          // handle
  b.box(4.0, 0.6, 1.0, 0.08, 0.9, 0.6, '#f07a2a', 'std', FL);                           // tag
  b.box(4.08, 0.7, 1.1, 0.04, 0.7, 0.4, '#ffffff', 'std', FL);
  b.box(-0.05, 0.3, 0.3, 0.05, 1.2, 2.0, '#dedede', 'tint', FL);
  return b.build();
});

// ------------------------------------------------------------------ litter (flat, on the floor)
defineModel('litter', () => {
  const b = new VoxelBuilder({ seed: 207 });
  // crumpled paper
  b.box(0, 0, 0.4, 1.2, 0.35, 1.0, '#e9e6dc'); b.box(0.5, 0, 0, 0.9, 0.45, 0.9, '#f2efe6');
  b.box(0.2, 0.3, 0.3, 0.7, 0.2, 0.7, '#dcd8cc');
  // paper cup on its side
  b.box(1.8, 0, 1.0, 1.5, 0.7, 0.7, '#f4f4f0'); b.box(2.2, 0, 0.98, 0.7, 0.72, 0.74, '#8a5a34');
  b.box(3.3, 0.05, 1.05, 0.15, 0.6, 0.6, '#2a2a2a', 'std', FL);
  // wrapper
  b.box(0.9, 0, 1.7, 1.1, 0.12, 0.6, '#d9534f', 'std', { noise: 0.05, shade: 0 });
  return b.build();
});
