// Model registry + shared materials.
//   defineModel(id, buildFn)  buildFn() must return a ModelDef from VoxelBuilder.build()
//   getModel(id)              lazily builds + caches. Unknown ids return a neutral placeholder box.
//   createModelObject(id, {tint}) -> THREE.Group with one Mesh per part (for single objects / previews)
//
// Material keys usable in VoxelBuilder parts:
//   std      matte painted / plastic / concrete
//   metal    brushed metal
//   glossy   polished paint (aircraft fuselage, cars)
//   glass    transparent glass
//   emissive self-lit (screens, lamps, signs) - brighter at night
//   tint     like std but multiplied by a per-instance color (shirts, liveries, cars)
//   tintGlossy like glossy but per-instance tinted
import * as THREE from 'three';
import { VoxelBuilder } from './voxel.js';
import { OBJECTS } from '../core/catalog.js';

const builders = new Map();
const cache = new Map();

export function defineModel(id, buildFn) { builders.set(id, buildFn); cache.delete(id); }
export function hasModel(id) { return builders.has(id); }
export function listModels() { return [...builders.keys()]; }

export function getModel(id) {
  if (cache.has(id)) return cache.get(id);
  let def;
  const fn = builders.get(id);
  if (fn) {
    try { def = fn(); } catch (e) { console.error('Model build failed:', id, e); }
  }
  if (!def) def = placeholder(id);
  cache.set(id, def);
  return def;
}

function placeholder(id) {
  const obj = Object.values(OBJECTS).find((o) => o.model === id);
  const [w, h] = obj ? obj.size : [1, 1];
  const b = new VoxelBuilder({ unit: 1 / 8 });
  b.box(1, 0, 1, w * 8 - 2, 6, h * 8 - 2, '#9aa0a8');
  b.box(1, 6, h * 8 - 3, w * 8 - 2, 1, 2, '#e0e4ea');
  return b.build({ footprint: [w, h] });
}

// ------------------------------------------------------------ shared materials
let MATS = null;
export function getMaterials() {
  if (MATS) return MATS;
  MATS = {
    std: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.8 }),
    glossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    glass: new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.32,
      depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide,
    }),
    emissive: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }),
    tint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0 }),
    tintGlossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
  };
  for (const [k, m] of Object.entries(MATS)) m.name = 'mat_' + k;
  return MATS;
}
export const TINT_MATS = new Set(['tint', 'tintGlossy']);

/** Build a Group for a single instance of a model (ghost previews, aircraft, vehicles). */
export function createModelObject(id, { tint = null, castShadow = true, receiveShadow = true } = {}) {
  const def = getModel(id);
  const mats = getMaterials();
  const group = new THREE.Group();
  group.name = 'model_' + id;
  for (const part of def.parts) {
    let mat = mats[part.mat] || mats.std;
    if (tint && TINT_MATS.has(part.mat)) { mat = mat.clone(); mat.color = new THREE.Color(tint); }
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = castShadow && part.mat !== 'glass';
    mesh.receiveShadow = receiveShadow;
    mesh.userData.mat = part.mat;
    group.add(mesh);
  }
  group.userData.anchors = def.anchors;
  return group;
}
