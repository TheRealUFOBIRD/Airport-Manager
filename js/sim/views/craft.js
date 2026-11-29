// Aircraft and ground vehicles: one Group per entity (createModelObject), pooled by id, interpolated.
import * as THREE from 'three';
import { createModelObject } from '../../models/index.js';
import { cartPoses } from '../vehicles.js';
import { lerpAngle, InstancedModel } from './instanced.js';

const ROAD = { car: 400, taxi: 100, bus: 40 };

export class CraftView {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    this.root.name = 'sim_craft';
    game.renderer.scene.add(this.root);
    this.aircraft = new Map();
    this.vehicles = new Map();
    this.carts = new Map();
    // road traffic is instanced (can be hundreds of parked cars)
    this.road = {};
    for (const [t, cap] of Object.entries(ROAD)) this.road[t] = new InstancedModel(game.renderer.scene, t, cap);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.up = new THREE.Vector3(0, 1, 0);
    this.col = new THREE.Color(); this.white = new THREE.Color(1, 1, 1);
  }
  _get(map, id, model, tint) {
    let g = map.get(id);
    if (g && g.userData.key !== model + '|' + tint) { this.root.remove(g); g = null; }
    if (!g) {
      g = createModelObject(model, { tint: tint || null });
      g.userData.key = model + '|' + tint;
      g.rotation.order = 'YXZ';
      this.root.add(g);
      map.set(id, g);
    }
    g.userData.seen = this.frame;
    return g;
  }
  update(dt, src, pos) {
    this.frame = (this.frame || 0) + 1;
    const a = src.alpha;
    const R = this.game.renderer;
    const fh = R.floorHeightAt ? (x, z) => R.floorHeightAt(x, z) || 0 : () => 0;
    for (const ac of src.aircraft()) {
      const g = this._get(this.aircraft, ac.id, ac.model, ac.tint);
      g.visible = !ac.hid;
      if (ac.hid) continue;
      const x = ac.px + (ac.x - ac.px) * a, z = ac.pz + (ac.z - ac.pz) * a;
      const y = (ac.py ?? ac.y) + (ac.y - (ac.py ?? ac.y)) * a;
      g.position.set(x, y + (y < 0.05 ? fh(x, z) : 0), z);
      g.rotation.y = lerpAngle(ac.ph ?? ac.h, ac.h, a);
      g.rotation.x = -((ac.ppitch ?? ac.pitch) + (ac.pitch - (ac.ppitch ?? ac.pitch)) * a);
      pos.set('a' + ac.id, [x, y, z]);
    }
    for (const r of Object.values(this.road)) r.begin();
    for (const v of src.vehicles()) {
      const road = this.road[v.type];
      if (road) {
        if (v.hid) continue;
        const x = v.px + (v.x - v.px) * a, z = v.pz + (v.z - v.pz) * a;
        this.q.setFromAxisAngle(this.up, lerpAngle(v.ph ?? v.h, v.h, a));
        this.m.compose(this.v.set(x, fh(x, z), z), this.q, this.s);
        road.push(this.m, v.tint ? this.col.set(v.tint) : this.white);
        continue;
      }
      const g = this._get(this.vehicles, v.id, v.model, v.type === 'car' ? v.tint : null);
      g.visible = !v.hid;
      const x = v.px + (v.x - v.px) * a, z = v.pz + (v.z - v.pz) * a;
      g.position.set(x, fh(x, z), z);
      g.rotation.y = lerpAngle(v.ph ?? v.h, v.h, a);
      if (v.type === 'tug') {
        const poses = v.cartList || cartPoses(v, v.carts || 2);
        poses.forEach(([cx, cz, ch], i) => {
          const cg = this._get(this.carts, v.id * 4 + i, 'baggage_cart', null);
          cg.position.set(cx, fh(cx, cz), cz); cg.rotation.y = ch;
        });
      }
    }
    for (const r of Object.values(this.road)) r.end();
    for (const map of [this.aircraft, this.vehicles, this.carts]) {
      for (const [id, g] of map) {
        if (g.userData.seen === this.frame) continue;
        this.root.remove(g); map.delete(id);
        // createModelObject clones tinted materials per object: free them
        g.traverse((m) => { if (m.isMesh && (m.userData.mat === 'tint' || m.userData.mat === 'tintGlossy')) m.material.dispose(); });
      }
    }
  }
  dispose() { this.game.renderer.scene.remove(this.root); for (const r of Object.values(this.road)) r.dispose(this.game.renderer.scene); }
}
