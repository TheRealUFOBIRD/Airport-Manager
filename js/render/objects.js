// Placed objects: one InstancedMesh per (model id, part), dynamic capacity, swap-remove.
// Also night "light pools" (additive ground glow) under lamps.
import * as THREE from 'three';
import { OBJECTS } from '../core/catalog.js';
import { objectCenter } from '../core/geometry.js';
import { getModel, getMaterials, TINT_MATS } from '../models/library.js';
import { getTextures } from './textures.js';
import { floorHeightAt } from './floors.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

export class ObjectLayer {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'objects';
    scene.add(this.group);
    this.models = new Map(); // modelId -> { def, meshes:[InstancedMesh], ids:[], cap }
    this.slots = new Map();  // objId -> { model, index }
    this.world = null;
    // light pools
    const tex = getTextures();
    this.poolMat = new THREE.MeshBasicMaterial({
      map: tex.lightPool, color: new THREE.Color('#ffcf8a'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, toneMapped: true,
    });
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.poolGeo = pg;
    this.pools = null;
    this.poolsDirty = true;
  }

  clear() {
    for (const e of this.models.values()) for (const m of e.meshes) { this.group.remove(m); m.dispose(); }
    this.models.clear();
    this.slots.clear();
    this.poolsDirty = true;
  }

  rebuild(world) {
    this.clear();
    this.world = world;
    if (!world) return;
    for (const obj of world.objects.values()) this.add(obj);
  }

  _entry(modelId) {
    let e = this.models.get(modelId);
    const def = getModel(modelId);
    if (e && e.def !== def) { // model was redefined: rebuild this entry
      const ids = e.ids.slice();
      for (const m of e.meshes) { this.group.remove(m); m.dispose(); }
      this.models.delete(modelId);
      e = null;
      const ne = this._entry(modelId);
      for (const id of ids) { const o = this.world?.objects.get(id); if (o) { this.slots.delete(id); this._push(ne, o); } }
      return ne;
    }
    if (!e) {
      e = { def, meshes: [], ids: [], cap: 0 };
      this.models.set(modelId, e);
      this._grow(e, 16);
    }
    return e;
  }

  _grow(e, cap) {
    const mats = getMaterials();
    const old = e.meshes;
    e.meshes = e.def.parts.map((part, pi) => {
      const mat = mats[part.mat] || mats.std;
      const im = new THREE.InstancedMesh(part.geometry, mat, cap);
      im.count = e.ids.length;
      im.castShadow = part.mat !== 'glass' && part.mat !== 'emissive';
      im.receiveShadow = true;
      im.userData.sharedGeo = true;
      im.userData.mat = part.mat;
      im.userData.modelEntry = e;
      if (part.mat === 'glass') { im.userData.noAO = true; im.renderOrder = 2; }
      im.name = 'obj_' + part.mat;
      if (TINT_MATS.has(part.mat)) { im.setColorAt(0, _c.set(1, 1, 1)); }
      const o = old[pi];
      if (o) {
        im.instanceMatrix.array.set(o.instanceMatrix.array.subarray(0, e.ids.length * 16));
        if (o.instanceColor && im.instanceColor) im.instanceColor.array.set(o.instanceColor.array.subarray(0, e.ids.length * 3));
        this.group.remove(o); o.dispose();
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.boundingSphere = null;
      this.group.add(im);
      return im;
    });
    e.cap = cap;
  }

  _matrix(obj) {
    const [cx, cz] = objectCenter(obj);
    const y = floorHeightAt(this.world, Math.floor(cx), Math.floor(cz)) + 0.003;
    _p.set(cx, y, cz);
    _q.setFromAxisAngle(_up, (obj.rot & 3) * Math.PI / 2);
    return _m.compose(_p, _q, _s);
  }

  _push(e, obj) {
    if (e.ids.length >= e.cap) this._grow(e, e.cap * 2);
    const i = e.ids.length;
    e.ids.push(obj.id);
    this.slots.set(obj.id, { model: e, index: i });
    this._write(e, i, obj);
    for (const m of e.meshes) m.count = e.ids.length;
  }

  _write(e, i, obj) {
    const mat = this._matrix(obj);
    const tint = obj.data && obj.data.tint;
    for (const m of e.meshes) {
      m.setMatrixAt(i, mat);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) { m.setColorAt(i, _c.set(tint || '#ffffff')); m.instanceColor.needsUpdate = true; }
      m.boundingSphere = null;
    }
  }

  add(obj) {
    const def = OBJECTS[obj.type];
    if (!def) return;
    if (this.slots.has(obj.id)) this.remove(obj);
    const e = this._entry(def.model);
    this._push(e, obj);
    if (def.fn === 'light' || def.fn === 'runwaylight') this.poolsDirty = true;
  }

  remove(obj) {
    const s = this.slots.get(obj.id);
    if (!s) return;
    const e = s.model, i = s.index, last = e.ids.length - 1;
    if (i !== last) {
      const movedId = e.ids[last];
      e.ids[i] = movedId;
      this.slots.get(movedId).index = i;
      for (const m of e.meshes) {
        m.getMatrixAt(last, _m); m.setMatrixAt(i, _m);
        if (m.instanceColor) { m.getColorAt(last, _c); m.setColorAt(i, _c); m.instanceColor.needsUpdate = true; }
        m.instanceMatrix.needsUpdate = true;
      }
    }
    e.ids.pop();
    for (const m of e.meshes) { m.count = e.ids.length; m.boundingSphere = null; }
    this.slots.delete(obj.id);
    const def = OBJECTS[obj.type];
    if (def && (def.fn === 'light' || def.fn === 'runwaylight')) this.poolsDirty = true;
  }

  changed(obj) {
    const s = this.slots.get(obj.id);
    if (!s) { this.add(obj); return; }
    this._write(s.model, s.index, obj);
  }

  /** Refresh all object heights in a tile rect (after floor changes). */
  refreshRect(x0, y0, x1, y1) {
    if (!this.world) return;
    for (const obj of this.world.objects.values()) {
      if (obj.x > x1 + 1 || obj.y > y1 + 1) continue;
      const [cx, cz] = objectCenter(obj);
      if (cx < x0 - 1 || cz < y0 - 1 || cx > x1 + 2 || cz > y1 + 2) continue;
      this.changed(obj);
    }
  }

  /** Bounds of an object's model in world space (for selection boxes): {box: Box3}. */
  worldBox(obj, out = new THREE.Box3()) {
    const def = OBJECTS[obj.type];
    const md = getModel(def.model);
    out.copy(md.bounds).applyMatrix4(this._matrix(obj));
    return out;
  }

  /** Night glow pools. night 0..1. */
  updatePools(night) {
    if (this.poolsDirty) {
      this.poolsDirty = false;
      if (this.pools) { this.group.remove(this.pools); this.pools.dispose(); this.pools = null; }
      const list = [];
      if (this.world) for (const o of this.world.objects.values()) {
        const d = OBJECTS[o.type];
        if (d && d.fn === 'light') list.push([o, 3.8]);
        else if (d && d.fn === 'runwaylight') list.push([o, 1.4]);
      }
      if (list.length) {
        const im = new THREE.InstancedMesh(this.poolGeo, this.poolMat, list.length);
        list.forEach(([o, r], i) => {
          const [cx, cz] = objectCenter(o);
          _p.set(cx, floorHeightAt(this.world, Math.floor(cx), Math.floor(cz)) + 0.012, cz);
          _q.identity(); _s.set(r, 1, r);
          im.setMatrixAt(i, _m.compose(_p, _q, _s));
        });
        _s.set(1, 1, 1);
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.userData.noAO = true; im.userData.sharedGeo = true;
        im.renderOrder = 6; im.name = 'light_pools';
        this.pools = im;
        this.group.add(im);
      }
    }
    this.poolMat.opacity = 0.42 * night;
    if (this.pools) this.pools.visible = night > 0.02;
  }
}
