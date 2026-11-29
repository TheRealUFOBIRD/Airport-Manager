// Terrain: huge grass ground fading into fog, map border kerb (with gateway gaps), plot ownership tint +
// boundary lines, deterministic scenery (forests, bushes, rocks, farmland) on UNOWNED land inside the map
// and outside the map edge. Scenery on a plot disappears when the plot is bought.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE, START_PLOTS, GATEWAYS } from '../core/constants.js';
import { gatewayTiles } from '../core/state.js';
import { getModel, getMaterials } from '../models/library.js';
import { getTextures } from './textures.js';
import { GeoBuilder, mulberry32, fbm, clamp, clearGroup } from './util.js';

const FAR = 2200;            // ground extends this far beyond the map
const SCENERY_R = 150;       // scenery ring width outside the map
const BLOCK = 192;           // instancing block size (frustum culling granularity)
const UNOWNED = new THREE.Color(0.8, 0.79, 0.68);
const OWNED = new THREE.Color(1, 1, 1);
const N = MAP_SIZE, P = PLOTS_PER_SIDE;

export function makeGroundMaterial() {
  const tex = getTextures();
  const mat = new THREE.MeshStandardMaterial({ map: tex.grass, vertexColors: true, roughness: 0.97, metalness: 0, envMapIntensity: 0.6 });
  mat.name = 'ground';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.macroMap = { value: tex.macro };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform sampler2D macroMap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 mc = texture2D(macroMap, vWPos.xz / 90.0);
        vec4 mc2 = texture2D(macroMap, vWPos.xz / 23.0 + 0.37);
        float mm = mc.r * 0.7 + mc2.r * 0.3;
        diffuseColor.rgb *= mix(0.84, 1.1, mm);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.03, 0.68), smoothstep(0.5, 0.8, mc.g) * 0.5);`);
  };
  return mat;
}

const plotOf = (x, z) => (x >= 0 && z >= 0 && x < N && z < N) ? Math.floor(z / PLOT_SIZE) * P + Math.floor(x / PLOT_SIZE) : -1;

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.name = 'terrain';
    scene.add(this.group);
    this.groundMat = makeGroundMaterial();
    this.kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: getTextures().concrete });
    this.lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.proxyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, name: 'scenery_proxy' });
    this.fieldMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: getTextures().field, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this._buildOuter();
    this._buildKerb();
    this.mapGround = null;
    this.boundary = null;
    this.scenery = new THREE.Group(); this.scenery.name = 'scenery';
    this.group.add(this.scenery);
    this.seed = null;
    this.items = null; this.fields = null;
    this.roadBlocked = () => false;
  }

  _buildOuter() {
    const b = new GeoBuilder();
    const F = FAR, c = OWNED;
    const q = (x0, z0, x1, z1) => b.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], c, null, [0, 1, 0]);
    q(-F, -F, N + F, 0); q(-F, N, N + F, N + F); q(-F, 0, 0, N); q(N, 0, N + F, N);
    const m = new THREE.Mesh(b.toGeometry(), this.groundMat);
    m.receiveShadow = true; m.name = 'ground_outer';
    this.group.add(m);
  }

  _buildKerb() {
    const b = new GeoBuilder();
    const w = 0.35, h = 0.05, c = new THREE.Color('#bdb9b0');
    // gaps where gateways cross the border
    const gaps = { n: [], s: [], w: [], e: [] };
    for (const g of GATEWAYS) {
      const [dx, dy] = g.dir;
      if (dy === -1) gaps.s.push([g.x, g.x + g.width]); else if (dy === 1) gaps.n.push([g.x, g.x + g.width]);
      else if (dx === 1) gaps.w.push([g.y, g.y + g.width]); else gaps.e.push([g.y, g.y + g.width]);
    }
    const segs = (a0, a1, gs) => {
      const out = []; let a = a0;
      for (const [g0, g1] of gs.sort((p, q) => p[0] - q[0])) { if (g0 > a) out.push([a, g0]); a = Math.max(a, g1); }
      if (a < a1) out.push([a, a1]);
      return out;
    };
    for (const [a, e] of segs(-w, N + w, gaps.n)) b.box(a, 0, -w, e, h, 0, c);
    for (const [a, e] of segs(-w, N + w, gaps.s)) b.box(a, 0, N, e, h, N + w, c);
    for (const [a, e] of segs(0, N, gaps.w)) b.box(-w, 0, a, 0, h, e, c);
    for (const [a, e] of segs(0, N, gaps.e)) b.box(N, 0, a, N + w, h, e, c);
    const m = new THREE.Mesh(b.toGeometry(), this.kerbMat);
    m.receiveShadow = true; m.name = 'map_kerb';
    this.group.add(m);
  }

  /** plots: Uint8Array (1 = owned) or null (menu: start plots). */
  updatePlots(plots) {
    let owned = plots;
    if (!owned) { owned = new Uint8Array(P * P); for (const [px, py] of START_PLOTS) owned[py * P + px] = 1; }
    this.owned = owned;
    const isOwned = (px, py) => px >= 0 && py >= 0 && px < P && py < P && owned[py * P + px] === 1;
    const b = new GeoBuilder();
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
      const x0 = px * PLOT_SIZE, z0 = py * PLOT_SIZE, x1 = x0 + PLOT_SIZE, z1 = z0 + PLOT_SIZE;
      b.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], isOwned(px, py) ? OWNED : UNOWNED, null, [0, 1, 0]);
    }
    if (this.mapGround) { this.group.remove(this.mapGround); this.mapGround.geometry.dispose(); }
    this.mapGround = new THREE.Mesh(b.toGeometry(), this.groundMat);
    this.mapGround.receiveShadow = true; this.mapGround.name = 'ground_map';
    this.group.add(this.mapGround);

    const lb = new GeoBuilder(), y = 0.045, t = 0.07, W = new THREE.Color(1, 1, 1);
    const strip = (x0, z0, x1, z1) => lb.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], W, null, [0, 1, 0]);
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
      if (!isOwned(px, py)) continue;
      const x0 = px * PLOT_SIZE, z0 = py * PLOT_SIZE, x1 = x0 + PLOT_SIZE, z1 = z0 + PLOT_SIZE;
      if (py > 0 && !isOwned(px, py - 1)) strip(x0, z0 - t, x1, z0 + t);
      if (py < P - 1 && !isOwned(px, py + 1)) strip(x0, z1 - t, x1, z1 + t);
      if (px > 0 && !isOwned(px - 1, py)) strip(x0 - t, z0, x0 + t, z1);
      if (px < P - 1 && !isOwned(px + 1, py)) strip(x1 - t, z0, x1 + t, z1);
    }
    if (this.boundary) { this.group.remove(this.boundary); this.boundary.geometry.dispose(); }
    this.boundary = new THREE.Mesh(lb.toGeometry(), this.lineMat);
    this.boundary.renderOrder = 5; this.boundary.userData.noAO = true; this.boundary.name = 'owned_boundary';
    this.group.add(this.boundary);
    if (this.items) this._instance();
  }

  /** Generate deterministic scenery items for a seed (positions only; instancing happens per ownership). */
  generate(seed, roadBlocked) {
    this.seed = seed;
    if (roadBlocked) this.roadBlocked = roadBlocked;
    const rand = mulberry32((seed ^ 0x5eed) >>> 0);
    const R = SCENERY_R, M = 3;
    // gateway corridors inside the map
    const gw = GATEWAYS.map((g) => {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [tx, ty] of gatewayTiles(g)) { x0 = Math.min(x0, tx); z0 = Math.min(z0, ty); x1 = Math.max(x1, tx + 1); z1 = Math.max(z1, ty + 1); }
      const [dx, dy] = g.dir; // extend inward a bit so the future road has room
      return [x0 - 3 + Math.min(0, dx) * 6, z0 - 3 + Math.min(0, dy) * 6, x1 + 3 + Math.max(0, dx) * 6, z1 + 3 + Math.max(0, dy) * 6];
    });
    const blocked = (x, z) => {
      if (x > -M && z > -M && x < N + M && z < N + M && !(x > M && z > M && x < N - M && z < N - M)) return true; // border band
      for (const r of gw) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true;
      return this.roadBlocked(x, z);
    };
    // farmland
    const fields = [];
    const FIELD_COLORS = ['#c9b56a', '#7f9d48', '#8c7150', '#9db75c', '#b8a45a', '#6f8f3e'].map((h) => new THREE.Color(h));
    for (let i = 0; i < 600 && fields.length < 150; i++) {
      const w = 16 + rand() * 30, h = 12 + rand() * 26;
      const x = -R + rand() * (N + 2 * R - w), z = -R + rand() * (N + 2 * R - h);
      if (fields.some((f) => x < f.x1 + 3 && x + w > f.x0 - 3 && z < f.z1 + 3 && z + h > f.z0 - 3)) continue;
      let bad = false;
      for (let a = 0; a <= 4 && !bad; a++) for (let c = 0; c <= 4 && !bad; c++) if (blocked(x + w * a / 4, z + h * c / 4)) bad = true;
      if (bad) continue;
      const plots = new Set();
      for (const [cx, cz] of [[x, z], [x + w, z], [x, z + h], [x + w, z + h]]) plots.add(plotOf(Math.min(N - 1, Math.max(0, cx)), Math.min(N - 1, Math.max(0, cz))));
      const inMap = x + w > 0 && z + h > 0 && x < N && z < N;
      fields.push({ x0: x, z0: z, x1: x + w, z1: z + h, color: FIELD_COLORS[(rand() * FIELD_COLORS.length) | 0], rot: rand() < 0.5, plots: inMap ? [...plots] : [] });
    }
    const inField = (x, z, m = 0.8) => fields.some((f) => x > f.x0 - m && x < f.x1 + m && z > f.z0 - m && z < f.z1 + m);
    // scatter
    const items = []; // [x, z, yaw, scale, model, plot]
    const cell = 2.7;
    const o = ((seed >>> 3) % 1000) * 0.37;
    for (let gz = -R; gz < N + R; gz += cell) for (let gx = -R; gx < N + R; gx += cell) {
      const x = gx + rand() * cell, z = gz + rand() * cell;
      const r = rand();
      const forest = fbm(x / 38 + o, z / 38 - o, 3, seed & 0xffff);
      const dist = Math.max(-x, x - N, -z, z - N, 0);
      const fade = 1 - clamp((dist - R * 0.6) / (R * 0.4), 0, 1);
      const pTree = clamp((forest - 0.47) * 2.6, 0, 0.9) * fade + 0.02;
      let model = null;
      if (r < pTree) model = fbm(x / 60 - o, z / 60 + o, 2, (seed + 7) & 0xffff) > 0.52 ? 'tree_pine' : 'tree';
      else if (r < pTree + 0.04 * fade) model = 'bush';
      else if (r < pTree + 0.04 * fade + 0.01) model = 'rock';
      if (!model) continue;
      if (blocked(x, z) || inField(x, z)) continue;
      items.push([x, z, rand() * Math.PI * 2, model === 'rock' ? 0.5 + rand() * 0.9 : 0.75 + rand() * 0.6, model, plotOf(x, z)]);
    }
    // hedgerows
    for (const f of fields) {
      if (rand() < 0.45) continue;
      const side = (rand() * 4) | 0;
      const len = side < 2 ? f.x1 - f.x0 : f.z1 - f.z0;
      for (let s = 0.5; s < len; s += 1.1 + rand() * 0.6) {
        let x, z;
        if (side === 0) { x = f.x0 + s; z = f.z0 - 1; } else if (side === 1) { x = f.x0 + s; z = f.z1 + 1; }
        else if (side === 2) { x = f.x0 - 1; z = f.z0 + s; } else { x = f.x1 + 1; z = f.z0 + s; }
        if (blocked(x, z)) continue;
        items.push([x, z, rand() * 6.28, 0.8 + rand() * 0.5, rand() < 0.12 ? 'tree' : 'bush', plotOf(x, z)]);
      }
    }
    this.items = items; this.fields = fields;
    this._instance();
  }

  /** (Re)build instanced scenery for the current ownership. Full models near owned land, proxies elsewhere. */
  _instance() {
    clearGroup(this.scenery);
    const owned = this.owned;
    if (!this.items || !owned) return;
    const isOwnedPlot = (p) => p >= 0 && owned[p] === 1;
    // owned bbox for LOD distance
    let bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9;
    for (let i = 0; i < P * P; i++) if (owned[i]) { const px = i % P, py = (i / P) | 0; bx0 = Math.min(bx0, px * PLOT_SIZE); bz0 = Math.min(bz0, py * PLOT_SIZE); bx1 = Math.max(bx1, (px + 1) * PLOT_SIZE); bz1 = Math.max(bz1, (py + 1) * PLOT_SIZE); }
    const dOwned = (x, z) => Math.max(bx0 - x, x - bx1, bz0 - z, z - bz1, 0);
    // fields
    const fb = new GeoBuilder(), yy = 0.01;
    for (const f of this.fields) {
      if (f.plots.some(isOwnedPlot)) continue;
      const uv = f.rot ? [[f.z1, f.x0], [f.z1, f.x1], [f.z0, f.x1], [f.z0, f.x0]] : null;
      fb.quad([f.x0, yy, f.z1], [f.x1, yy, f.z1], [f.x1, yy, f.z0], [f.x0, yy, f.z0], f.color, uv, [0, 1, 0]);
    }
    if (!fb.empty) { const fm = new THREE.Mesh(fb.toGeometry(), this.fieldMat); fm.receiveShadow = true; fm.name = 'fields'; this.scenery.add(fm); }
    // items
    const NEAR = 28, CAP = { tree: 130, tree_pine: 90, bush: 260, rock: 140 };
    const near = {}, far = {};
    const cand = { tree: [], tree_pine: [], bush: [], rock: [] };
    for (const it of this.items) {
      if (isOwnedPlot(it[5])) continue;
      const d = dOwned(it[0], it[1]);
      if (d < NEAR) cand[it[4]].push([d, it]); else (far[it[4]] ||= []).push(it);
    }
    for (const k of Object.keys(cand)) {
      cand[k].sort((a, b) => a[0] - b[0]);
      near[k] = cand[k].slice(0, CAP[k]).map((e) => e[1]);
      for (const e of cand[k].slice(CAP[k])) (far[k] ||= []).push(e[1]);
    }
    const mats = getMaterials();
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const add = (geometry, mat, list, name, shadow) => {
      const im = new THREE.InstancedMesh(geometry, mat, list.length);
      list.forEach((it, i) => { p.set(it[0], 0, it[1]); q.setFromAxisAngle(up, it[2]); s.setScalar(it[3]); m4.compose(p, q, s); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      im.name = name; im.userData.sharedGeo = true;
      this.scenery.add(im);
    };
    const blocks = (list) => {
      const m = new Map();
      for (const it of list) { const k = Math.floor(it[0] / BLOCK) + ',' + Math.floor(it[1] / BLOCK); if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
      return m.values();
    };
    for (const model of ['tree', 'tree_pine', 'bush', 'rock']) {
      const def = getModel(model);
      if (near[model]?.length) for (const bl of blocks(near[model])) for (const part of def.parts) add(part.geometry, mats[part.mat] || mats.std, bl, 'scenery_' + model, part.mat !== 'glass' && model !== 'rock');
      if (far[model]?.length) { const proxy = proxyGeometry(def, model); for (const bl of blocks(far[model])) add(proxy, this.proxyMat, bl, 'scenery_far_' + model, model === 'tree' || model === 'tree_pine'); }
    }
  }
}

// ------------------------------------------------------------------ low-poly scenery proxies
const proxyCache = new Map();
function avgColor(def, pred) {
  const c = new THREE.Color(0, 0, 0); let n = 0;
  for (const part of def.parts) {
    const pos = part.geometry.attributes.position, col = part.geometry.attributes.color;
    if (!col) continue;
    for (let i = 0; i < pos.count; i += 3) { if (!pred(pos.getY(i))) continue; c.r += col.getX(i); c.g += col.getY(i); c.b += col.getZ(i); n++; }
  }
  return n ? c.multiplyScalar(1 / n) : null;
}
function colorize(g, c) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.deleteAttribute("uv");
  return g;
}
function proxyGeometry(def, kind) {
  if (proxyCache.get(kind)?.def === def) return proxyCache.get(kind).geo;
  const b = def.bounds;
  const h = Math.max(0.2, b.max.y - b.min.y);
  const r = Math.max(0.15, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2);
  const top = avgColor(def, (y) => y > h * 0.4) || new THREE.Color("#3f6b35");
  const low = avgColor(def, (y) => y < h * 0.3) || new THREE.Color("#5a4030");
  const parts = [];
  if (kind === "tree" || kind === "tree_pine") {
    const trunk = new THREE.CylinderGeometry(r * 0.1, r * 0.13, h * 0.4, 4, 1, true); trunk.translate(0, h * 0.2, 0);
    parts.push(colorize(trunk, low));
    let crown;
    if (kind === "tree_pine") { crown = new THREE.ConeGeometry(r, h * 0.85, 6, 1, true); crown.translate(0, h * 0.15 + h * 0.425, 0); }
    else { crown = new THREE.IcosahedronGeometry(1, 0); crown.scale(r, h * 0.36, r); crown.translate(0, h * 0.62, 0); }
    parts.push(colorize(crown, top));
  } else if (kind === "bush") {
    const g = new THREE.IcosahedronGeometry(1, 0); g.scale(r, h / 2, r); g.translate(0, h / 2, 0); parts.push(colorize(g, top));
  } else {
    const g = new THREE.DodecahedronGeometry(1, 0); g.scale(r, h / 2, r); g.translate(0, h / 2.4, 0); parts.push(colorize(g, avgColor(def, () => true) || low));
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  proxyCache.set(kind, { def, geo });
  return geo;
}
