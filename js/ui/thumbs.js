// Model thumbnails for the build bar: one small offscreen WebGLRenderer, three-quarter orthographic
// view, transparent background. Rendered lazily, at most one per frame (pump()), cached as data URLs.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createModelObject } from '../models/library.js';

const SIZE = 128;
const cache = new Map();     // modelId -> dataURL | null (failed)
const waiters = new Map();   // modelId -> Set<fn(url)>
const queue = [];            // modelIds (front = highest priority)
let R = null, failed = false;

function setup() {
  if (R || failed) return !!R;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xe4ecff, 0x40382e, 1.1));
    const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.6);
    fill.position.set(-6, 3, -2);
    scene.add(fill);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
    R = { renderer, scene, camera };
    canvas.addEventListener('webglcontextlost', () => { failed = true; R = null; });
    return true;
  } catch (e) {
    console.warn('[ui] thumbnail renderer unavailable', e);
    failed = true;
    return false;
  }
}

const DIR = new THREE.Vector3(0.9, 0.85, 1.25).normalize();
const _v = new THREE.Vector3();

function renderOne(id) {
  const { renderer, scene, camera } = R;
  const obj = createModelObject(id, { castShadow: false, receiveShadow: false });
  scene.add(obj);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) { scene.remove(obj); return null; }
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getBoundingSphere(new THREE.Sphere()).radius || 1;
  camera.position.copy(center).addScaledVector(DIR, radius * 4);
  camera.up.set(0, 1, 0);
  camera.lookAt(center);
  camera.updateMatrixWorld(true);
  // Tight fit: project the 8 box corners into view space.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const inv = camera.matrixWorldInverse;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    minX = Math.min(minX, _v.x); maxX = Math.max(maxX, _v.x); minY = Math.min(minY, _v.y); maxY = Math.max(maxY, _v.y);
  }
  const half = Math.max(maxX - minX, maxY - minY) / 2 * 1.08;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  camera.left = cx - half; camera.right = cx + half; camera.top = cy + half; camera.bottom = cy - half;
  camera.near = 0.01; camera.far = radius * 10;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  // Materials cloned for tints would leak; createModelObject without tint shares cached ones, so nothing to dispose.
  return url;
}

/** Get a cached thumbnail URL or undefined (not yet rendered) / null (failed). */
export const getThumb = (id) => cache.get(id);
export const thumbsAvailable = () => !failed;

/** Request a thumbnail; cb(url|null) is called when ready (immediately if cached). */
export function requestThumb(id, cb, priority = false) {
  if (cache.has(id)) { cb?.(cache.get(id)); return; }
  if (failed) { cb?.(null); return; }
  if (cb) { if (!waiters.has(id)) waiters.set(id, new Set()); waiters.get(id).add(cb); }
  const i = queue.indexOf(id);
  if (i >= 0) { if (priority && i > 0) { queue.splice(i, 1); queue.unshift(id); } return; }
  if (priority) queue.unshift(id); else queue.push(id);
}

/** Render up to one thumbnail (time-boxed). Call once per frame. */
export function pump(budgetMs = 6) {
  if (!queue.length) return;
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < budgetMs) {
    const id = queue.shift();
    let url = null;
    if (setup()) { try { url = renderOne(id); } catch (e) { console.warn('[ui] thumbnail failed', id, e); } }
    cache.set(id, url);
    const ws = waiters.get(id); waiters.delete(id);
    if (ws) for (const fn of ws) { try { fn(url); } catch (e) { console.error(e); } }
    if (failed) { for (const q of queue.splice(0)) { cache.set(q, null); const w = waiters.get(q); waiters.delete(q); w?.forEach((fn) => fn(null)); } }
    break; // one per frame keeps frame times smooth (model builds can be heavy)
  }
}
