// The world beyond the map border: a motorway along the south border, perimeter roads on the
// other sides, connector roads to every gateway, outward highways, AIRPORT signs, gateway markers
// (highlighted while the road tool is active) and ambient traffic with headlights at night.
import * as THREE from 'three';
import { MAP_SIZE, GATEWAYS } from '../core/constants.js';
import { FLOORS } from '../core/catalog.js';
import { gatewayTiles } from '../core/state.js';
import { getModel, getMaterials, TINT_MATS } from '../models/library.js';
import { getTextures } from './textures.js';
import { GeoBuilder, mulberry32 } from './util.js';

const N = MAP_SIZE;
const FARR = 1000;           // roads run this far beyond the map
const TRAFFIC_R = 320;       // traffic window beyond the map (vehicles wrap outside this)
const ROAD_Y = 0.008, MARK_Y = 0.0095;
export const MOTORWAY_Z = N + 18, MW_HALF = 3.9;
export const WEST_X = -16, EAST_X = N + 16, NORTH_Z = -16, LOCAL_HALF = 1.6;

/** Static road layout (deterministic). rects: {x0,z0,x1,z1,kind}. lanes: {ax,az,bx,bz,n,vmax}. */
export function outsideLayout() {
  const roads = [], lanes = [], signs = [], markers = [];
  const R = (x0, z0, x1, z1, kind, axis) => roads.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), kind, axis });
  const mz = MOTORWAY_Z;
  R(-FARR, mz - MW_HALF, N + FARR, mz + MW_HALF, 'motorway', 'x');
  R(WEST_X - LOCAL_HALF, -FARR, WEST_X + LOCAL_HALF, mz - MW_HALF, 'local', 'z');
  R(EAST_X - LOCAL_HALF, -FARR, EAST_X + LOCAL_HALF, mz - MW_HALF, 'local', 'z');
  R(-FARR, NORTH_Z - LOCAL_HALF, N + FARR, NORTH_Z + LOCAL_HALF, 'local', 'x');
  const T = TRAFFIC_R;
  // motorway: eastbound on the south carriageway (right-hand traffic), westbound north
  for (const o of [1.25, 2.55]) {
    lanes.push({ ax: -T, az: mz + o, bx: N + T, bz: mz + o, n: 16, vmax: o > 2 ? 7 : 9 });
    lanes.push({ ax: N + T, az: mz - o, bx: -T, bz: mz - o, n: 16, vmax: o > 2 ? 7 : 9 });
  }
  lanes.push({ ax: WEST_X - 0.55, az: -T, bx: WEST_X - 0.55, bz: mz - MW_HALF, n: 7, vmax: 5 });
  lanes.push({ ax: WEST_X + 0.55, az: mz - MW_HALF, bx: WEST_X + 0.55, bz: -T, n: 7, vmax: 5 });
  lanes.push({ ax: EAST_X - 0.55, az: -T, bx: EAST_X - 0.55, bz: mz - MW_HALF, n: 7, vmax: 5 });
  lanes.push({ ax: EAST_X + 0.55, az: mz - MW_HALF, bx: EAST_X + 0.55, bz: -T, n: 7, vmax: 5 });
  lanes.push({ ax: -T, az: NORTH_Z + 0.55, bx: N + T, bz: NORTH_Z + 0.55, n: 7, vmax: 5 });
  lanes.push({ ax: N + T, az: NORTH_Z - 0.55, bx: -T, bz: NORTH_Z - 0.55, n: 7, vmax: 5 });

  for (const g of GATEWAYS) {
    const [dx, dy] = g.dir;
    const w = g.width;
    // connector from the border to the perimeter road + optional outward highway
    if (dy === -1) { // south border
      R(g.x, N, g.x + w, mz - MW_HALF, 'connector', 'z');
      signs.push({ x: g.x + w + 1.0, z: mz - MW_HALF - 2.2, face: [0, 1], g, big: !!g.main });
      markers.push({ g, ax: g.x, az: N, bx: g.x + w, bz: N, out: [0, 1] });
      if (g.main) {
        signs.push({ x: g.x - 46, z: mz + MW_HALF + 1.4, face: [-1, 0], g, big: true, motorway: true });
        signs.push({ x: g.x + w + 46, z: mz - MW_HALF - 1.4, face: [1, 0], g, big: true, motorway: true });
      }
    } else if (dx === 1) { // west border
      R(WEST_X + LOCAL_HALF, g.y, 0, g.y + w, 'connector', 'x');
      signs.push({ x: WEST_X + LOCAL_HALF + 2.2, z: g.y - 1.0, face: [-1, 0], g });
      markers.push({ g, ax: 0, az: g.y, bx: 0, bz: g.y + w, out: [-1, 0] });
      if (/Highway/.test(g.name)) {
        R(-FARR, g.y, WEST_X - LOCAL_HALF, g.y + w, 'local', 'x');
        lanes.push({ ax: WEST_X - LOCAL_HALF, az: g.y + 0.5, bx: -T, bz: g.y + 0.5, n: 4, vmax: 6 });
        lanes.push({ ax: -T, az: g.y + 1.5, bx: WEST_X - LOCAL_HALF, bz: g.y + 1.5, n: 4, vmax: 6 });
      }
    } else if (dx === -1) { // east border
      R(N, g.y, EAST_X - LOCAL_HALF, g.y + w, 'connector', 'x');
      signs.push({ x: EAST_X - LOCAL_HALF - 2.2, z: g.y + w + 1.0, face: [1, 0], g });
      markers.push({ g, ax: N, az: g.y, bx: N, bz: g.y + w, out: [1, 0] });
      if (/Highway/.test(g.name)) {
        R(EAST_X + LOCAL_HALF, g.y, N + FARR, g.y + w, 'local', 'x');
        lanes.push({ ax: N + T, az: g.y + 0.5, bx: EAST_X + LOCAL_HALF, bz: g.y + 0.5, n: 4, vmax: 6 });
        lanes.push({ ax: EAST_X + LOCAL_HALF, az: g.y + 1.5, bx: N + T, bz: g.y + 1.5, n: 4, vmax: 6 });
      }
    } else { // north border
      R(g.x, NORTH_Z + LOCAL_HALF, g.x + w, 0, 'connector', 'z');
      signs.push({ x: g.x - 1.0, z: NORTH_Z + LOCAL_HALF + 2.2, face: [0, -1], g });
      markers.push({ g, ax: g.x, az: 0, bx: g.x + w, bz: 0, out: [0, -1] });
      R(g.x, -FARR, g.x + w, NORTH_Z - LOCAL_HALF, 'local', 'z');
      lanes.push({ ax: g.x + 0.5, az: NORTH_Z - LOCAL_HALF, bx: g.x + 0.5, bz: -T, n: 4, vmax: 6 });
      lanes.push({ ax: g.x + 1.5, az: -T, bx: g.x + 1.5, bz: NORTH_Z - LOCAL_HALF, n: 4, vmax: 6 });
    }
  }
  return { roads, lanes, signs, markers };
}

/** True if (x, z) is on or right beside an off-map road (for scenery placement). */
export function makeRoadBlocker(layout, margin = 3) {
  const rs = layout.roads.map((r) => [r.x0 - margin, r.z0 - margin, r.x1 + margin, r.z1 + margin]);
  const ss = layout.signs.map((s) => [s.x - 3, s.z - 3, s.x + 3, s.z + 3]);
  const all = rs.concat(ss);
  return (x, z) => { for (const r of all) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true; return false; };
}

function signTexture(g, big) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d6b40'; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#f2f2ec'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, 484, 228);
  ctx.fillStyle = '#f2f2ec'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 92px Inter, Arial, sans-serif';
  ctx.fillText('✈ AIRPORT', 256, 102);
  ctx.font = '600 40px Inter, Arial, sans-serif';
  ctx.fillText(big ? (g.main ? 'EXIT  →  ' + g.name : g.name) : g.name, 256, 190);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class OutsideWorld {
  constructor(scene, floorMats) {
    this.group = new THREE.Group(); this.group.name = 'outside';
    scene.add(this.group);
    this.layout = outsideLayout();
    this.blocked = makeRoadBlocker(this.layout);
    this.markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    this.solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: getTextures().concrete });
    this.metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fd8ff') });
    this.roadMat = floorMats[FLOORS.findIndex((f) => f && f.key === 'road')];
    this._buildRoads();
    this._buildSigns();
    this._buildMarkers();
    this.traffic = null;
    this.trafficSeed = null;
  }

  _buildRoads() {
    const road = new GeoBuilder(), mark = new GeoBuilder(), solid = new GeoBuilder();
    const W = new THREE.Color('#e6e6df'), Yl = new THREE.Color('#e3b02e'), BAR = new THREE.Color('#c9c6bf');
    const q = (b, x0, z0, x1, z1, c, y) => b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, null, [0, 1, 0]);
    const roads = this.layout.roads;
    const inOther = (r, x, z) => roads.some((o) => o !== r && o.kind !== 'connector' && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);
    const WHITE = new THREE.Color(1, 1, 1);
    for (const r of roads) {
      q(road, r.x0, r.z0, r.x1, r.z1, WHITE, ROAD_Y);
      const along = r.axis === 'x';
      const a0 = along ? r.x0 : r.z0, a1 = along ? r.x1 : r.z1;
      const c0 = along ? r.z0 : r.x0, c1 = along ? r.z1 : r.x1;
      const line = (aa0, aa1, cc0, cc1, col) => {
        const am = (aa0 + aa1) / 2, cm = (cc0 + cc1) / 2;
        if (inOther(r, along ? am : cm, along ? cm : am)) return;
        if (along) q(mark, aa0, cc0, aa1, cc1, col, MARK_Y); else q(mark, cc0, aa0, cc1, aa1, col, MARK_Y);
      };
      const step = r.kind === 'motorway' ? 6 : 4;
      if (r.kind === 'motorway') {
        const cm = (c0 + c1) / 2;
        // median barrier + yellow inner edges, white outer edges, lane dashes
        for (let a = a0; a < a1; a += 12) {
          const e = Math.min(a1, a + 12);
          if (!inOther(r, along ? a + 6 : cm, along ? cm : a + 6)) {
            if (along) solid.box(a, 0, cm - 0.14, e, 0.32, cm + 0.14, BAR, null, 0.2); else solid.box(cm - 0.14, 0, a, cm + 0.14, 0.32, e, BAR, null, 0.2);
          }
          line(a, e, cm - 0.55, cm - 0.48, Yl); line(a, e, cm + 0.48, cm + 0.55, Yl);
          line(a, e, c0 + 0.45, c0 + 0.52, W); line(a, e, c1 - 0.52, c1 - 0.45, W);
        }
        for (let a = a0; a < a1; a += step) { line(a, a + 3, cm - 1.93, cm - 1.87, W); line(a, a + 3, cm + 1.87, cm + 1.93, W); }
      } else {
        const cm = (c0 + c1) / 2;
        for (let a = a0; a < a1; a += 12) {
          const e = Math.min(a1, a + 12);
          if (r.kind !== 'connector') { line(a, e, c0 + 0.18, c0 + 0.24, W); line(a, e, c1 - 0.24, c1 - 0.18, W); }
        }
        for (let a = a0; a < a1; a += step) line(a, Math.min(a1, a + 2), cm - 0.04, cm + 0.04, r.kind === 'connector' ? W : Yl);
      }
    }
    const rm = new THREE.Mesh(road.toGeometry(), this.roadMat); rm.receiveShadow = true; rm.name = 'outside_roads';
    const mm = new THREE.Mesh(mark.toGeometry(), this.markMat); mm.receiveShadow = true; mm.name = 'outside_markings';
    const sm = new THREE.Mesh(solid.toGeometry(), this.solidMat); sm.receiveShadow = true; sm.castShadow = true; sm.name = 'outside_barriers';
    this.group.add(rm, mm, sm);
  }

  _buildSigns() {
    const metal = new GeoBuilder();
    const POST = new THREE.Color('#8a9096'), GREEN = new THREE.Color('#1d6b40');
    const panelMat = new Map();
    for (const s of this.layout.signs) {
      const big = !!s.big;
      const W = big ? 4.2 : 2.6, H = big ? 2.1 : 1.3, y0 = big ? 2.0 : 1.2, th = 0.08;
      const [fx, fz] = s.face; // panel faces this direction
      const rx = -fz, rz = fx; // right vector
      // posts
      for (const sgn of [-1, 1]) {
        const px = s.x + rx * sgn * (W / 2 - 0.25), pz = s.z + rz * sgn * (W / 2 - 0.25);
        metal.box(px - 0.06, 0, pz - 0.06, px + 0.06, y0 + H, pz + 0.06, POST, null, 0.15);
      }
      // panel box (back + edges), text plane on the front
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, th), new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.6 }));
      box.castShadow = true; box.receiveShadow = true;
      const key = s.g.id + (big ? 'B' : '');
      if (!panelMat.has(key)) panelMat.set(key, new THREE.MeshBasicMaterial({ map: signTexture(s.g, big), toneMapped: true }));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.98, H * 0.96), panelMat.get(key));
      face.position.z = th / 2 + 0.003;
      g.add(box, face);
      g.position.set(s.x - fx * 0.12, y0 + H / 2, s.z - fz * 0.12);
      g.rotation.y = Math.atan2(fx, fz);
      g.name = 'sign_' + s.g.id;
      this.signMats = panelMat;
      this.group.add(g);
    }
    const m = new THREE.Mesh(metal.toGeometry(), this.metalMat); m.castShadow = true; m.receiveShadow = true; m.name = 'sign_posts';
    this.group.add(m);
  }

  /** Entrance pillars at every gateway on the map border + highlight meshes for the road tool. */
  _buildMarkers() {
    const solid = new GeoBuilder(), glow = new GeoBuilder();
    const P = new THREE.Color('#e9e6df'), BAND = new THREE.Color('#2f6fb0');
    this.highlights = [];
    const hlGroup = new THREE.Group(); hlGroup.name = 'gateway_highlights'; hlGroup.visible = false;
    for (const m of this.layout.markers) {
      const g = m.g;
      // pillars just outside the border on both sides of the stub
      const pts = g.dir[1] ? [[g.x - 0.45, m.az], [g.x + g.width + 0.45, m.az]] : [[m.ax, g.y - 0.45], [m.ax, g.y + g.width + 0.45]];
      for (const [px, pz] of pts) {
        const ox = m.out[0] * 0.4, oz = m.out[1] * 0.4;
        const cx = px + ox, cz = pz + oz;
        solid.box(cx - 0.22, 0, cz - 0.22, cx + 0.22, 1.25, cz + 0.22, P, null, 0.15);
        solid.box(cx - 0.24, 1.0, cz - 0.24, cx + 0.24, 1.12, cz + 0.24, BAND, null, 0);
        glow.box(cx - 0.16, 1.25, cz - 0.16, cx + 0.16, 1.32, cz + 0.16, new THREE.Color(1, 1, 1), null, 0);
      }
      // highlight: translucent strip over the stub + arrow at the inner end
      const tiles = gatewayTiles(g);
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [tx, ty] of tiles) { x0 = Math.min(x0, tx); z0 = Math.min(z0, ty); x1 = Math.max(x1, tx + 1); z1 = Math.max(z1, ty + 1); }
      const mat = new THREE.MeshBasicMaterial({ color: '#f0b43c', transparent: true, opacity: 0.45, depthWrite: false, depthTest: false, toneMapped: false });
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), mat);
      strip.position.set((x0 + x1) / 2, 0.06, (z0 + z1) / 2);
      const arrowG = new THREE.BufferGeometry();
      arrowG.setAttribute('position', new THREE.Float32BufferAttribute([-1.2, 0, 0, 1.2, 0, 0, 0, 0, 1.6], 3));
      arrowG.setIndex([0, 2, 1, 0, 1, 2]);
      const arrow = new THREE.Mesh(arrowG, mat);
      const inner = tiles[tiles.length - 1];
      const [dx, dy] = g.dir;
      const ix = dy ? g.x + g.width / 2 : inner[0] + 0.5 + dx * 0.5, iz = dx ? g.y + g.width / 2 : inner[1] + 0.5 + dy * 0.5;
      arrow.position.set(ix + dx * 0.6, 0.07, iz + dy * 0.6);
      arrow.rotation.y = Math.atan2(dx, dy);
      for (const o of [strip, arrow]) { o.renderOrder = 40; o.userData.noAO = true; hlGroup.add(o); }
      this.highlights.push({ g, mat, inner: tiles.slice(-g.width), connected: false, owned: false });
    }
    const sm = new THREE.Mesh(solid.toGeometry(), this.solidMat); sm.castShadow = true; sm.receiveShadow = true; sm.name = 'gateway_pillars';
    const gm = new THREE.Mesh(glow.toGeometry(), this.glowMat); gm.name = 'gateway_lights';
    this.group.add(sm, gm);
    this.hlGroup = hlGroup;
    this.group.add(hlGroup);
  }

  /** Recompute gateway connection state (call after floor / plot changes). */
  updateGateways(world) {
    if (!world) return;
    const roadLike = new Set(FLOORS.filter((f) => f && (f.cls === 'road' || f.cls === 'parking')).map((f) => f.id));
    const P = N / 32;
    for (const h of this.highlights) {
      const [dx, dy] = h.g.dir;
      let conn = false, owned = false;
      for (const [tx, ty] of h.inner) {
        const nx = tx + dx, ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        if (roadLike.has(world.floor[ny * N + nx])) conn = true;
        if (world.plots[Math.floor(ty / 32) * P + Math.floor(tx / 32)] === 1) owned = true;
      }
      h.connected = conn; h.owned = owned;
      h.mat.color.set(conn ? '#5fd38a' : owned ? '#f0b43c' : '#8a8f96');
    }
  }

  // ------------------------------------------------------------------ traffic
  buildTraffic(seed) {
    if (this.traffic) {
      for (const m of this.traffic.meshes) { this.group.remove(m); m.dispose(); }
      for (const m of this.traffic.lightMeshes) { this.group.remove(m); m.dispose(); }
    }
    const rand = mulberry32((seed ^ 0x7a11c) >>> 0);
    const MODELS = [['car', 0.56], ['taxi', 0.1], ['bus', 0.09], ['fuel_truck', 0.12], ['catering_truck', 0.13]];
    const pick = () => { let r = rand(); for (const [m, p] of MODELS) { if ((r -= p) < 0) return m; } return 'car'; };
    const PAINT = ['#c8ccd2', '#1f2329', '#f2f2f0', '#7a1e22', '#1e3f78', '#4b5560', '#2f5a3a', '#a8a39a', '#b8862c'].map((h) => new THREE.Color(h));
    const vehicles = [];
    const lanes = this.layout.lanes.map((l) => {
      const dx = l.bx - l.ax, dz = l.bz - l.az, len = Math.hypot(dx, dz);
      return { ...l, len, ux: dx / len, uz: dz / len, yaw: Math.atan2(dx, dz), list: [] };
    });
    for (const L of lanes) {
      for (let i = 0; i < L.n; i++) {
        const model = (L.vmax > 8 && rand() < 0.5) ? 'car' : pick();
        const v = { lane: L, s: (i + rand() * 0.6) / L.n * L.len, vmax: L.vmax * (0.8 + rand() * 0.35) * (model === 'car' || model === 'taxi' ? 1 : 0.8), v: 0, model, color: PAINT[(rand() * PAINT.length) | 0] };
        v.v = v.vmax;
        L.list.push(v); vehicles.push(v);
      }
    }
    vehicles.forEach((v, i) => { v.li = i; });
    // instanced meshes per (model, part)
    const mats = getMaterials();
    const byModel = new Map();
    for (const v of vehicles) { if (!byModel.has(v.model)) byModel.set(v.model, []); byModel.get(v.model).push(v); }
    const meshes = [];
    for (const [model, list] of byModel) {
      const def = getModel(model);
      const b = def.bounds;
      const dims = { w: b.max.x - b.min.x, h: b.max.y - b.min.y, len: b.max.z - b.min.z, cz: (b.max.z + b.min.z) / 2 };
      list.forEach((v, i) => { v.idx = i; v.dims = dims; });
      const parts = def.parts.map((part) => {
        const im = new THREE.InstancedMesh(part.geometry, mats[part.mat] || mats.std, list.length);
        im.frustumCulled = false; im.castShadow = part.mat !== 'glass'; im.receiveShadow = true;
        im.userData.sharedGeo = true; im.name = 'traffic_' + model;
        if (part.mat === 'glass') im.userData.noAO = true;
        if (TINT_MATS.has(part.mat)) list.forEach((v, i) => im.setColorAt(i, v.color));
        this.group.add(im); meshes.push(im);
        return im;
      });
      for (const v of list) v.parts = parts;
    }
    // lights: unit geometry scaled per vehicle (w, h, len)
    const mk = (z, color, beam) => {
      const g = new GeoBuilder();
      if (beam) {
        const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.012, 1.5);
        return pg;
      }
      for (const sx of [-0.36, 0.36]) g.box(sx - 0.07, 0.3, z - 0.02, sx + 0.07, 0.38, z + 0.02, color, null, 0);
      return g.toGeometry();
    };
    const head = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4dc'), toneMapped: true });
    const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a1a'), toneMapped: true });
    const beam = new THREE.MeshBasicMaterial({ map: getTextures().lightPool, color: new THREE.Color('#ffe7b8'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const lightMeshes = [
      new THREE.InstancedMesh(mk(0.5, new THREE.Color(1, 1, 1)), head, vehicles.length),
      new THREE.InstancedMesh(mk(-0.5, new THREE.Color(1, 1, 1)), tail, vehicles.length),
      new THREE.InstancedMesh(mk(0, null, true), beam, vehicles.length),
    ];
    for (const m of lightMeshes) { m.frustumCulled = false; m.userData.noAO = true; m.name = 'traffic_lights'; this.group.add(m); }
    lightMeshes[2].renderOrder = 6;
    this.traffic = { vehicles, lanes, meshes, lightMeshes, head, tail, beam };
    this.trafficSeed = seed;
  }

  update(dt, night, boost) {
    const T = this.traffic;
    if (this.signMats) for (const m of this.signMats.values()) m.color.setScalar(1 - 0.55 * night);
    if (!T) return;
    const m4 = _m4, p = _p, q = _q, s = _s;
    for (const L of T.lanes) {
      const list = L.list;
      list.sort((a, b) => a.s - b.s);
      for (let i = 0; i < list.length; i++) {
        const v = list[i], ahead = list[(i + 1) % list.length];
        let gap = ahead.s - v.s; if (gap <= 0) gap += L.len;
        const safe = (v.dims.len + ahead.dims.len) / 2 + 2.5;
        const target = list.length > 1 ? Math.min(v.vmax, Math.max(0, (gap - safe) * 0.9)) : v.vmax;
        v.v += (target - v.v) * Math.min(1, dt * 2.5);
        v.s += v.v * dt;
        if (v.s >= L.len) v.s -= L.len;
      }
    }
    for (const v of T.vehicles) {
      const L = v.lane;
      p.set(L.ax + L.ux * v.s, 0.01, L.az + L.uz * v.s);
      q.setFromAxisAngle(_up, L.yaw);
      s.set(1, 1, 1);
      m4.compose(p, q, s);
      for (const im of v.parts) im.setMatrixAt(v.idx, m4);
      const d = v.dims;
      s.set(d.w, d.h, d.len);
      _p2.set(0, 0, d.cz).applyQuaternion(q).add(p);
      m4.compose(_p2, q, s);
      T.lightMeshes[0].setMatrixAt(v.li, m4);
      T.lightMeshes[1].setMatrixAt(v.li, m4);
      s.set(d.w * 1.8, 1, d.len * 1.2);
      m4.compose(_p2, q, s);
      T.lightMeshes[2].setMatrixAt(v.li, m4);
    }
    for (const im of T.meshes) im.instanceMatrix.needsUpdate = true;
    for (const im of T.lightMeshes) im.instanceMatrix.needsUpdate = true;
    T.head.color.set('#fff4dc').multiplyScalar(0.15 + night * 2.4 * boost / 2.6);
    T.tail.color.set('#ff2a1a').multiplyScalar(0.35 + night * 1.8);
    T.beam.opacity = 0.32 * night;
    T.lightMeshes[2].visible = night > 0.02;
    T.lightMeshes[0].visible = night > 0.02;
    this.glowMat.color.set('#9fd8ff').multiplyScalar(0.6 + night * 2.0);
    if (this.signMats) for (const m of this.signMats.values()) m.color.setScalar(1 - 0.55 * night);
  }

  /** Show gateway highlights (road tool) with a gentle pulse. */
  setHighlight(on, t) {
    this.hlGroup.visible = on;
    if (!on) return;
    const k = 0.35 + 0.25 * (0.5 + 0.5 * Math.sin(t * 4));
    for (const h of this.highlights) h.mat.opacity = h.connected ? 0.3 : h.owned ? k + 0.15 : 0.22;
  }
}

const _m4 = new THREE.Matrix4(), _p = new THREE.Vector3(), _p2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
