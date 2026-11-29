// Sim views root: people, aircraft/vehicles, bags on belts and claims, litter, selection ring.
import * as THREE from 'three';
import { PeopleView } from './people.js';
import { CraftView } from './craft.js';
import { InstancedModel } from './instanced.js';

const BELT_TOP = 5 / 16;

export function createViews(game, ctx) {
  const scene = game.renderer.scene;
  let people = new PeopleView(game);
  let craft = new CraftView(game);
  const bags = new InstancedModel(scene, 'bag', 1200);
  const litter = new InstancedModel(scene, 'litter', 600, { shadow: false });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const bagCol = new THREE.Color();
  const pos = new Map(); // id -> [x,y,z] of rendered agents (for the selection ring)
  // selection ring
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 32), new THREE.MeshBasicMaterial({ color: 0x3aa7ff, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 5; ring.userData.noAO = true;
  scene.add(ring);
  let sel = null;
  let t = 0;

  function update(dt, src) {
    t += dt;
    const cam = game.renderer.camera;
    const camPos = cam ? cam.position : null;
    people.update(dt, src, camPos, pos);
    craft.update(dt, src, pos);
    const R = game.renderer;
    const fh = R.floorHeightAt ? (x, z) => R.floorHeightAt(x, z) || 0 : () => 0;
    const a = src.alpha;
    // bags on conveyors
    bags.begin();
    for (const b of src.bags()) {
      if (b.st && b.st !== 'belt') continue;
      const x = b.px !== undefined ? b.px + (b.x - b.px) * a : b.x, z = b.pz !== undefined ? b.pz + (b.z - b.pz) * a : b.z;
      q.setFromAxisAngle(up, ((b.id || 0) % 7) * 0.4);
      m.compose(v.set(x, BELT_TOP + fh(x, z), z), q, s);
      bags.push(m, bagCol.setHSL(((b.id || 3) * 0.137) % 1, 0.35, 0.35));
    }
    // bags circulating on baggage claims
    const I = src.I;
    if (I) for (const [cid, n] of src.claimBags) {
      const info = I.objInfo.get(cid);
      if (!info) continue;
      const w = info.def.size[0] - 0.9, h = info.def.size[1] - 0.9;
      const per = 2 * (w + h);
      const count = Math.min(n, 28);
      for (let i = 0; i < count; i++) {
        let d = ((t * 0.6 + i * per / Math.max(count, 8)) % per + per) % per;
        let lx, ly;
        if (d < w) { lx = d; ly = 0; } else if ((d -= w) < h) { lx = w; ly = d; } else if ((d -= h) < w) { lx = w - d; ly = h; } else { d -= w; lx = 0; ly = h - d; }
        const [gx, gz] = info.LP(lx + 0.45, ly + 0.45);
        q.setFromAxisAngle(up, i * 0.9);
        m.compose(v.set(gx, 0.36 + fh(gx, gz), gz), q, s);
        bags.push(m, bagCol.setHSL((i * 0.173 + cid * 0.07) % 1, 0.4, 0.33));
      }
    }
    bags.end();
    litter.begin();
    for (const l of src.litter()) {
      q.setFromAxisAngle(up, (l.x * 13.7) % 6.28);
      m.compose(v.set(l.x, fh(l.x, l.z) + 0.005, l.z), q, s);
      litter.push(m, null);
    }
    litter.end();
    // selection ring
    ring.visible = false;
    if (sel && (sel.kind === 'passenger' || sel.kind === 'staff' || sel.kind === 'aircraft' || sel.kind === 'flight')) {
      const key = sel.kind === 'aircraft' || sel.kind === 'flight' ? 'a' + sel.id : sel.id;
      const p = pos.get(key);
      if (p) {
        const big = typeof key === 'string';
        const sc = big ? 14 : 1;
        ring.scale.set(sc, sc, sc);
        ring.position.set(p[0], (big ? 0 : p[1]) + 0.04, p[2]);
        ring.visible = true;
      }
    }
  }
  return {
    update,
    setSelection(s2) { sel = s2; },
    reset() { people.dispose(scene); craft.dispose(); people = new PeopleView(game); craft = new CraftView(game); },
  };
}
