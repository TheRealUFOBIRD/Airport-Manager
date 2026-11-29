// Preview visuals for the build tools: rectangles, wall pillars, model ghosts with interaction
// spot markers and selection boxes. All flagged noAO, no shadows, drawn on top.
import * as THREE from 'three';
import { OBJECTS } from '../core/catalog.js';
import { footprint, objectCenter } from '../core/geometry.js';
import { getModel } from '../models/library.js';

export const GOOD = new THREE.Color('#5fd38a');
export const BAD = new THREE.Color('#ef5a5a');
export const ACCENT = new THREE.Color('#3aa7ff');
export const WARN = new THREE.Color('#f0b43c');

function ghostMat(color, opacity, depthTest = true) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, depthTest,
    polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10, toneMapped: false,
  });
}
function mark(o) {
  o.traverse((c) => { c.userData.noAO = true; c.castShadow = false; c.receiveShadow = false; c.renderOrder = Math.max(c.renderOrder, 30); });
  return o;
}

// ------------------------------------------------------------------ rectangle (fill + outline)
export class RectGhost {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'ghost_rect';
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); pg.translate(0.5, 0, 0.5);
    this.fillMat = ghostMat(GOOD, 0.28);
    this.lineMat = ghostMat(GOOD, 0.95);
    this.fill = new THREE.Mesh(pg, this.fillMat);
    this.lines = [0, 1, 2, 3].map(() => new THREE.Mesh(pg, this.lineMat));
    this.group.add(this.fill, ...this.lines);
    this.group.visible = false;
    mark(this.group);
    scene.add(this.group);
  }
  show(x0, y0, x1, y1, color, { y = 0.09, fillOpacity = 0.28, inset = 0 } = {}) {
    const ax = Math.min(x0, x1) + inset, ay = Math.min(y0, y1) + inset;
    const w = Math.abs(x1 - x0) + 1 - inset * 2, h = Math.abs(y1 - y0) + 1 - inset * 2;
    this.fillMat.color.copy(color); this.lineMat.color.copy(color);
    this.fillMat.opacity = fillOpacity;
    this.fill.position.set(ax, y, ay); this.fill.scale.set(w, 1, h);
    const t = Math.min(0.08, w / 4, h / 4);
    const L = this.lines;
    L[0].position.set(ax, y + 0.002, ay); L[0].scale.set(w, 1, t);
    L[1].position.set(ax, y + 0.002, ay + h - t); L[1].scale.set(w, 1, t);
    L[2].position.set(ax, y + 0.002, ay); L[2].scale.set(t, 1, h);
    L[3].position.set(ax + w - t, y + 0.002, ay); L[3].scale.set(t, 1, h);
    this.group.visible = true;
  }
  hide() { this.group.visible = false; }
}

// ------------------------------------------------------------------ tiles as boxes (walls / object lines)
export class TileBoxes {
  constructor(scene, height = 1) {
    this.geo = new THREE.BoxGeometry(1, 1, 1); this.geo.translate(0, 0.5, 0);
    this.mat = ghostMat(GOOD, 0.42);
    this.scene = scene;
    this.cap = 0; this.mesh = null; this.height = height;
    this._grow(128);
  }
  _grow(cap) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); }
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    mark(this.mesh);
    this.scene.add(this.mesh);
    this.cap = cap;
  }
  /** items: [{x, y, sx, sz, h}] tile coords; box centred on tile. */
  show(items, color) {
    if (items.length > this.cap) this._grow(Math.max(items.length, this.cap * 2));
    const m = new THREE.Matrix4();
    items.forEach((it, i) => {
      m.makeScale(it.sx ?? 1, it.h ?? this.height, it.sz ?? 1);
      m.setPosition(it.x + 0.5, it.y0 ?? 0, it.y + 0.5);
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.count = items.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mat.color.copy(color);
    this.mesh.visible = items.length > 0;
  }
  hide() { this.mesh.visible = false; this.mesh.count = 0; }
}

// ------------------------------------------------------------------ model ghost
export class ModelGhost {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.name = 'ghost_model';
    this.group.visible = false;
    scene.add(this.group);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: GOOD, transparent: true, opacity: 0.62, depthWrite: true, emissive: GOOD, emissiveIntensity: 0.25, roughness: 0.6 });
    this.glassMat = new THREE.MeshBasicMaterial({ color: GOOD, transparent: true, opacity: 0.25, depthWrite: false });
    this.padMat = ghostMat(GOOD, 0.22);
    this.userSpotMat = ghostMat(new THREE.Color('#4fd0ff'), 0.85);
    this.staffSpotMat = ghostMat(new THREE.Color('#ffb03a'), 0.85);
    this.arrowMat = ghostMat(new THREE.Color('#ffffff'), 0.9);
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.padGeo = pg;
    this.spotGeo = new THREE.CircleGeometry(0.2, 20); this.spotGeo.rotateX(-Math.PI / 2);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, 0, 0.3], 3));
    tri.setIndex([0, 2, 1]); tri.computeVertexNormals();
    this.arrowGeo = tri;
    this.type = null; this.def = null;
  }

  setType(type) {
    const def = OBJECTS[type];
    const md = def ? getModel(def.model) : null;
    if (this.type === type && this.def === md) return;
    this.type = type; this.def = md;
    for (let i = this.group.children.length - 1; i >= 0; i--) this.group.remove(this.group.children[i]);
    if (!def) return;
    const body = new THREE.Group();
    for (const part of md.parts) {
      const m = new THREE.Mesh(part.geometry, part.mat === 'glass' ? this.glassMat : this.mat);
      body.add(m);
    }
    body.position.y = 0.01;
    this.group.add(body);
    // footprint pad + spot markers (local frame: origin = footprint centre, front = +Z)
    const [w, h] = def.size;
    const pad = new THREE.Mesh(this.padGeo, this.padMat);
    pad.scale.set(w, 1, h); pad.position.y = 0.08;
    this.group.add(pad);
    const spot = (list, mat) => {
      for (const [lx, ly] of list || []) {
        const s = new THREE.Mesh(this.spotGeo, mat);
        s.position.set(lx + 0.5 - w / 2, 0.1, ly + 0.5 - h / 2);
        this.group.add(s);
      }
    };
    spot(def.userSpots, this.userSpotMat);
    spot(def.staffSpots, this.staffSpotMat);
    const ar = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    ar.position.set(0, 0.11, h / 2 + 0.08);
    this.group.add(ar);
    mark(this.group);
  }

  show(type, x, y, rot, valid, baseY = 0) {
    this.setType(type);
    const def = OBJECTS[type];
    if (!def) { this.hide(); return; }
    const [cx, cz] = objectCenter({ type, x, y, rot });
    this.group.position.set(cx, baseY, cz);
    this.group.rotation.y = (rot & 3) * Math.PI / 2;
    const c = valid ? GOOD : BAD;
    this.mat.color.copy(c); this.mat.emissive.copy(c); this.glassMat.color.copy(c); this.padMat.color.copy(c);
    this.group.visible = true;
  }
  hide() { this.group.visible = false; }
}

// ------------------------------------------------------------------ selection / hover box
export class SelectBox {
  constructor(scene, color, opacity = 1) {
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
    this.lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false });
    this.lines = new THREE.LineSegments(new THREE.EdgesGeometry(g), this.lineMat);
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.padMat = ghostMat(color, 0.18 * opacity);
    this.pad = new THREE.Mesh(pg, this.padMat);
    this.group = new THREE.Group(); this.group.add(this.lines, this.pad);
    this.group.visible = false;
    mark(this.group);
    this.lines.renderOrder = 40;
    scene.add(this.group);
    this.t = 0;
  }
  /** Box around an object (model bounds + footprint). */
  showObject(obj, renderer) {
    const def = OBJECTS[obj.type];
    if (!def) { this.hide(); return; }
    const [fw, fh] = footprint(def, obj.rot);
    const [cx, cz] = objectCenter(obj);
    let top = 0.6;
    try { const b = renderer.objects.worldBox(obj); if (isFinite(b.max.y)) top = Math.max(0.2, b.max.y); } catch (_) { /* ignore */ }
    const pad = 0.06;
    this.lines.scale.set(fw + pad, top + 0.04, fh + pad);
    this.lines.position.set(cx, 0, cz);
    this.pad.scale.set(fw + pad, 1, fh + pad);
    this.pad.position.set(cx, 0.09, cz);
    this.group.visible = true;
  }
  pulse(dt) {
    this.t += dt;
    this.lineMat.opacity = 0.65 + 0.35 * Math.sin(this.t * 5);
  }
  hide() { this.group.visible = false; }
}
