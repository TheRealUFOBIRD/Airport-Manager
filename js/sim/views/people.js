// Passengers + staff: instanced bodies (3 variants, shirt tint), two instanced legs with walk swing,
// sitting pose, suitcases. Legs are skipped when the camera is far away.
import * as THREE from 'three';
import { STAFF_ROLES } from '../../core/catalog.js';
import { shirtOf, variantOf } from '../rng.js';
import { InstancedModel, lerpAngle } from './instanced.js';

const HIP = 0.42, LEG_X = 0.053, SEAT_DROP = 0.17;
const CAP = 1500;

export class PeopleView {
  constructor(game) {
    this.game = game;
    const scene = game.renderer.scene;
    this.bodies = ['person_body_a', 'person_body_b', 'person_body_c'].map((id) => new InstancedModel(scene, id, CAP));
    this.legs = new InstancedModel(scene, 'person_leg', CAP * 2, { shadow: false });
    this.cases = new InstancedModel(scene, 'suitcase', 800);
    const hip = this.bodies[0].anchors.hip;
    this.hipY = hip ? hip[1] : HIP;
    this.anim = new Map(); // id -> {lx, lz, phase, seen}
    this.frame = 0;
    this.m = new THREE.Matrix4(); this.m2 = new THREE.Matrix4(); this.m3 = new THREE.Matrix4();
    this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    this.e = new THREE.Euler();
    this.col = new THREE.Color();
    this.colors = new Map();
    this.roleColors = Object.fromEntries(Object.entries(STAFF_ROLES).map(([k, r]) => [k, new THREE.Color(r.color)]));
    this.legColor = new THREE.Color('#2e3440');
  }
  colorFor(p) {
    if (p.role) return this.roleColors[p.role] || this.legColor;
    let c = this.colors.get(p.id);
    if (!c) { c = new THREE.Color(shirtOf(p.id)); this.colors.set(p.id, c); if (this.colors.size > 5000) this.colors.clear(); }
    return c;
  }
  update(dt, src, camPos, pos) {
    this.frame++;
    const a = src.alpha;
    const R = this.game.renderer;
    const fh = R.floorHeightAt ? (x, z) => R.floorHeightAt(x, z) || 0 : () => 0;
    for (const b of this.bodies) b.begin();
    this.legs.begin(); this.cases.begin();
    const far = camPos ? camPos.y > 95 : false;
    const { m, m2, m3, q, v, s, e } = this;
    const anim = this.anim, frame = this.frame;
    pos.clear();
    src.forEachPerson((p) => {
      if (p.hid) return;
      const x = p.px !== undefined ? p.px + (p.x - p.px) * a : p.x;
      const z = p.pz !== undefined ? p.pz + (p.z - p.pz) * a : p.z;
      const h = p.ph !== undefined ? lerpAngle(p.ph, p.h, a) : p.h;
      if (camPos) { const dx = x - camPos.x, dz = z - camPos.z; if (dx * dx + dz * dz > 260 * 260) return; }
      let st = anim.get(p.id);
      if (!st) { st = { lx: x, lz: z, phase: Math.random() * 6, amp: 0 }; anim.set(p.id, st); }
      const moved = Math.hypot(x - st.lx, z - st.lz);
      st.lx = x; st.lz = z; st.seen = frame;
      st.phase += moved * 7.5;
      const moving = moved > 0.0005 && !p.sit;
      st.amp += ((moving ? 0.55 : 0) - st.amp) * Math.min(1, dt * 10);
      const y = fh(x, z) - (p.sit ? SEAT_DROP : 0);
      pos.set(p.id, [x, y, z]);
      q.setFromAxisAngle(v.set(0, 1, 0), h);
      m.compose(v.set(x, y, z), q, s);
      const body = this.bodies[variantOf(p.id)];
      body.push(m, this.colorFor(p));
      if (!far) {
        for (let side = -1; side <= 1; side += 2) {
          const ang = p.sit ? -Math.PI / 2 : Math.sin(st.phase) * st.amp * side;
          e.set(ang, 0, 0);
          m2.makeRotationFromEuler(e);
          m2.setPosition(LEG_X * side, this.hipY, 0);
          m3.multiplyMatrices(m, m2);
          this.legs.push(m3, this.legColor);
        }
      }
      if (p.carry && !p.sit) {
        m2.makeTranslation(0.24, 0, -0.08);
        m3.multiplyMatrices(m, m2);
        this.cases.push(m3, this.colorFor(p));
      }
    });
    for (const b of this.bodies) b.end();
    this.legs.end(); this.cases.end();
    if (frame % 300 === 0) for (const [id, st] of anim) if (frame - st.seen > 60) anim.delete(id);
  }
  dispose(scene) { for (const b of this.bodies) b.dispose(scene); this.legs.dispose(scene); this.cases.dispose(scene); }
}
