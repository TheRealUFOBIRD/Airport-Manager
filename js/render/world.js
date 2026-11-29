// World view: chunked floors / walls / roofs synced incrementally from state events.
import * as THREE from 'three';
import { MAP_SIZE, WALL_HEIGHT } from '../core/constants.js';
import { buildFloorChunk, buildMarkings, createFloorMaterials } from './floors.js';
import { buildWallChunk, buildRoofChunk, computeRoofMask, createWallMaterials, CUT_HEIGHT } from './walls.js';
import { clearGroup, smoothstep } from './util.js';

export const CHUNK = 32;
const NC = MAP_SIZE / CHUNK;

export class WorldView {
  constructor(scene) {
    this.root = new THREE.Group(); this.root.name = 'world';
    scene.add(this.root);
    this.floorMats = createFloorMaterials();
    this.wallMats = createWallMaterials();
    const mk = (name) => { const g = new THREE.Group(); g.name = name; this.root.add(g); return g; };
    this.floorG = mk('floors'); this.wallG = mk('walls'); this.roofG = mk('roofs'); this.markG = mk('markings');
    this.floorChunks = new Array(NC * NC).fill(null);
    this.wallChunks = new Array(NC * NC).fill(null);
    this.roofChunks = new Array(NC * NC).fill(null);
    this.dirtyFloor = new Set(); this.dirtyWall = new Set();
    this.markDirty = false; this.roofDirty = false;
    this.roofMask = null;
    this.world = null;
    this.wallMode = 'full';
    this.roofOpacity = 0;
  }

  setWorld(world) {
    this.world = world;
    for (let i = 0; i < NC * NC; i++) { this.dirtyFloor.add(i); this.dirtyWall.add(i); }
    this.markDirty = true; this.roofDirty = true; this.roofMask = null; this.roofOpacity = 0;
    if (!world) this.process();
  }

  _chunksInRect(x0, y0, x1, y1, pad, set) {
    const c0x = Math.max(0, Math.floor((x0 - pad) / CHUNK)), c1x = Math.min(NC - 1, Math.floor((x1 + pad) / CHUNK));
    const c0y = Math.max(0, Math.floor((y0 - pad) / CHUNK)), c1y = Math.min(NC - 1, Math.floor((y1 + pad) / CHUNK));
    for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) set.add(cy * NC + cx);
  }

  onWorldChanged(ev) {
    const L = ev.layers || [];
    if (L.includes('floor')) { this._chunksInRect(ev.x0, ev.y0, ev.x1, ev.y1, 8, this.dirtyFloor); this.markDirty = true; this.roofDirty = true; }
    if (L.includes('wall')) { this._chunksInRect(ev.x0, ev.y0, ev.x1, ev.y1, 1, this.dirtyWall); this._chunksInRect(ev.x0, ev.y0, ev.x1, ev.y1, 1, this.dirtyFloor); this.roofDirty = true; }
  }

  setWallMode(mode) {
    if (mode === this.wallMode) return;
    this.wallMode = mode;
    for (let i = 0; i < NC * NC; i++) this.dirtyWall.add(i);
  }

  /** Apply pending rebuilds. Returns true if anything changed. */
  process() {
    const w = this.world;
    let changed = false;
    if (this.dirtyFloor.size) {
      for (const ci of this.dirtyFloor) this._rebuild(this.floorChunks, this.floorG, ci, (x0, y0) => buildFloorChunk(w, x0, y0, CHUNK, this.floorMats));
      this.dirtyFloor.clear(); changed = true;
    }
    if (this.dirtyWall.size) {
      const H = this.wallMode === 'cut' ? CUT_HEIGHT : WALL_HEIGHT;
      for (const ci of this.dirtyWall) this._rebuild(this.wallChunks, this.wallG, ci, (x0, y0) => buildWallChunk(w, x0, y0, CHUNK, this.wallMats, H));
      this.dirtyWall.clear(); changed = true;
    }
    if (this.markDirty) {
      this.markDirty = false;
      clearGroup(this.markG);
      if (w) for (const m of buildMarkings(w)) this.markG.add(m);
      changed = true;
    }
    if (this.roofDirty) {
      this.roofDirty = false;
      const mask = w ? computeRoofMask(w) : null;
      const old = this.roofMask;
      for (let ci = 0; ci < NC * NC; ci++) {
        if (old && mask && !chunkDiffers(old, mask, ci)) continue;
        this._rebuild(this.roofChunks, this.roofG, ci, (x0, y0) => (mask ? buildRoofChunk(mask, x0, y0, CHUNK, { roof: this.wallMats.roof, roofRim: this.wallMats.roofRim }) : []));
      }
      this.roofMask = mask;
      changed = true;
    }
    return changed;
  }

  _rebuild(arr, parent, ci, fn) {
    const old = arr[ci];
    if (old) { clearGroup(old); parent.remove(old); }
    arr[ci] = null;
    if (!this.world) return;
    const cx = ci % NC, cy = (ci / NC) | 0;
    const meshes = fn(cx * CHUNK, cy * CHUNK);
    if (!meshes.length) return;
    const g = new THREE.Group();
    for (const m of meshes) g.add(m);
    g.name = 'chunk_' + cx + '_' + cy;
    parent.add(g);
    arr[ci] = g;
  }

  /** Roofs fade in only when zoomed far out; hidden in cut mode. */
  updateRoofs(distance, dt) {
    const target = this.wallMode === 'cut' ? 0 : smoothstep(95, 140, distance);
    const k = 1 - Math.exp(-dt * 6);
    this.roofOpacity += (target - this.roofOpacity) * k;
    if (Math.abs(this.roofOpacity - target) < 0.004) this.roofOpacity = target;
    const o = this.roofOpacity;
    this.roofG.visible = o > 0.01;
    for (const m of [this.wallMats.roof, this.wallMats.roofRim]) {
      const tr = o < 0.999;
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
      m.opacity = o;
    }
  }

  setNight(night) {
    for (const m of this.floorMats) if (m && m.userData.interior) m.emissiveIntensity = 0.32 * night;
  }
}

function chunkDiffers(a, b, ci) {
  const cx = ci % NC, cy = (ci / NC) | 0;
  const x0 = Math.max(0, cx * CHUNK - 1), x1 = Math.min(MAP_SIZE - 1, cx * CHUNK + CHUNK);
  const y0 = Math.max(0, cy * CHUNK - 1), y1 = Math.min(MAP_SIZE - 1, cy * CHUNK + CHUNK);
  for (let y = y0; y <= y1; y++) {
    const r = y * MAP_SIZE;
    for (let x = x0; x <= x1; x++) if (a[r + x] !== b[r + x]) return true;
  }
  return false;
}
