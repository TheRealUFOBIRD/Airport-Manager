// Overlays: zones (translucent tiles + outlines), plots (owned / for sale / locked + price labels),
// and an empty `secure` group the simulation may fill.
import * as THREE from 'three';
import { ZONES } from '../core/catalog.js';
import { MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE } from '../core/constants.js';
import { plotPrice } from '../core/commands.js';
import { GeoBuilder } from './util.js';
import { labelTexture } from './textures.js';

const N = MAP_SIZE;
const OY = 0.055;

function overlayMat(opacity) {
  return new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, toneMapped: false,
  });
}

export function formatMoney(v) { return '$' + Math.round(v).toLocaleString('en-US'); }

export class Overlays {
  constructor(scene) {
    this.zones = new THREE.Group(); this.zones.name = 'overlay_zones';
    this.plots = new THREE.Group(); this.plots.name = 'overlay_plots';
    this.secure = new THREE.Group(); this.secure.name = 'overlay_secure';
    for (const g of [this.zones, this.plots, this.secure]) { g.visible = false; g.userData.noAO = true; scene.add(g); }
    this.fillMat = overlayMat(0.3);
    this.lineMat = overlayMat(0.9);
    this.plotFill = overlayMat(0.1);
    this.plotLine = overlayMat(0.85);
    this.zoneColors = ZONES.map((z) => (z ? new THREE.Color(z.color) : null));
  }

  _clear(g) {
    for (let i = g.children.length - 1; i >= 0; i--) {
      const c = g.children[i]; g.remove(c);
      c.geometry?.dispose?.();
      if (c.isSprite) c.material.dispose();
    }
  }

  buildZones(world) {
    this._clear(this.zones);
    if (!world) return;
    const z = world.zone;
    const fill = new GeoBuilder(), line = new GeoBuilder();
    const Z = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : z[y * N + x];
    const y = OY, t = 0.06;
    const q = (b, x0, z0, x1, z1, c) => b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, null, [0, 1, 0]);
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
      const v = z[ty * N + tx];
      if (!v) continue;
      const c = this.zoneColors[v];
      if (!c) continue;
      q(fill, tx, ty, tx + 1, ty + 1, c);
      if (Z(tx, ty - 1) !== v) q(line, tx, ty, tx + 1, ty + t, c);
      if (Z(tx, ty + 1) !== v) q(line, tx, ty + 1 - t, tx + 1, ty + 1, c);
      if (Z(tx - 1, ty) !== v) q(line, tx, ty, tx + t, ty + 1, c);
      if (Z(tx + 1, ty) !== v) q(line, tx + 1 - t, ty, tx + 1, ty + 1, c);
    }
    if (!fill.empty) { const m = new THREE.Mesh(fill.toGeometry(), this.fillMat); m.renderOrder = 20; this.zones.add(m); }
    if (!line.empty) { const m = new THREE.Mesh(line.toGeometry(), this.lineMat); m.renderOrder = 21; this.zones.add(m); }
  }

  buildPlots(world) {
    this._clear(this.plots);
    if (!world) return;
    const P = PLOTS_PER_SIDE;
    const owned = (px, py) => px >= 0 && py >= 0 && px < P && py < P && world.plots[py * P + px] === 1;
    const fill = new GeoBuilder(), line = new GeoBuilder();
    const y = 0.07, t = 0.25;
    const C_OWN = new THREE.Color('#5fd38a'), C_BUY = new THREE.Color('#f0b43c'), C_NO = new THREE.Color('#59606a');
    const q = (b, x0, z0, x1, z1, c) => b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, null, [0, 1, 0]);
    const price = plotPrice(world);
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
      const x0 = px * PLOT_SIZE, z0 = py * PLOT_SIZE, x1 = x0 + PLOT_SIZE, z1 = z0 + PLOT_SIZE;
      const own = owned(px, py);
      const adj = !own && (owned(px + 1, py) || owned(px - 1, py) || owned(px, py + 1) || owned(px, py - 1));
      const c = own ? C_OWN : adj ? C_BUY : C_NO;
      if (adj) q(fill, x0 + t, z0 + t, x1 - t, z1 - t, c);
      const i = 0.4;
      q(line, x0 + i, z0 + i, x1 - i, z0 + i + t, c); q(line, x0 + i, z1 - i - t, x1 - i, z1 - i, c);
      q(line, x0 + i, z0 + i, x0 + i + t, z1 - i, c); q(line, x1 - i - t, z0 + i, x1 - i, z1 - i, c);
      if (adj) {
        const tex = labelTexture(formatMoney(price), { accent: '#f0b43c' });
        const sm = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false, transparent: true });
        const s = new THREE.Sprite(sm);
        const h = 0.028;
        s.scale.set(h * tex.userData.aspect, h, 1);
        s.position.set(x0 + PLOT_SIZE / 2, 1.5, z0 + PLOT_SIZE / 2);
        s.renderOrder = 50;
        s.userData.plot = [px, py];
        this.plots.add(s);
      }
    }
    if (!fill.empty) { const m = new THREE.Mesh(fill.toGeometry(), this.plotFill); m.renderOrder = 20; this.plots.add(m); }
    if (!line.empty) { const m = new THREE.Mesh(line.toGeometry(), this.plotLine); m.renderOrder = 21; this.plots.add(m); }
  }
}
