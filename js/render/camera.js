// RTS camera: perspective camera orbiting a ground target.
// WASD/arrows pan (speed scales with zoom), Q/E rotate in 45° steps, wheel zoom toward cursor,
// right-drag pan (grab the ground), middle-drag orbit (yaw + pitch). Optional edge pan.
import * as THREE from 'three';
import { MAP_SIZE } from '../core/constants.js';
import { clamp } from './util.js';

const MIN_DIST = 6, MAX_DIST = 520;
const MIN_PITCH = THREE.MathUtils.degToRad(30), MAX_PITCH = THREE.MathUtils.degToRad(85);
const STEP = Math.PI / 4;

export function isTypingTarget(t) {
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

export class RTSControls {
  constructor(camera, dom, renderer) {
    this.camera = camera;
    this.dom = dom;
    this.r = renderer; // game.renderer api (screenToGround etc.)
    this.enabled = true;
    this.edgePan = false;
    this.target = new THREE.Vector3(MAP_SIZE / 2, 0, MAP_SIZE / 2);
    this.yaw = Math.PI / 4; this.pitch = THREE.MathUtils.degToRad(52); this.distance = 70;
    this.goal = { x: this.target.x, z: this.target.z, yaw: this.yaw, pitch: this.pitch, distance: this.distance };
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, inside: false };
    this.drag = null; // {button, x, y, moved, ground}
    this.bounds = { x0: -40, z0: -40, x1: MAP_SIZE + 40, z1: MAP_SIZE + 40 };
    this.lastRightDrag = false;
    this._bind();
    this.apply();
  }

  _bind() {
    const d = this.dom;
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
    d.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
    d.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    d.addEventListener('pointerenter', () => { this.mouse.inside = true; });
    d.addEventListener('pointerleave', () => { this.mouse.inside = false; });
    window.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.code;
      this.keys.add(k);
      if (!this.enabled) return;
      if (k === 'KeyQ') this.rotateStep(-1);
      else if (k === 'KeyE') this.rotateStep(1);
      if (k.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.drag = null; });
  }

  rotateStep(dir) {
    const g = this.goal;
    g.yaw = Math.round(g.yaw / STEP) * STEP + dir * STEP;
  }

  _wheel(e) {
    if (!this.enabled) return;
    e.preventDefault();
    const g = this.goal;
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const old = g.distance;
    const nd = clamp(old * Math.exp(clamp(delta, -300, 300) * 0.0013), MIN_DIST, MAX_DIST);
    const p = this.r.screenToGround(e.clientX, e.clientY);
    if (p) {
      const k = nd / old;
      g.x = p.x + (g.x - p.x) * k;
      g.z = p.z + (g.z - p.z) * k;
      this._clampGoal();
    }
    g.distance = nd;
  }

  _down(e) {
    if (!this.enabled) return;
    if (e.button !== 1 && e.button !== 2) return;
    if (e.button === 1) e.preventDefault();
    this.drag = { button: e.button, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, ground: this.r.screenToGround(e.clientX, e.clientY) };
    if (e.button === 2) this.lastRightDrag = false;
    try { this.dom.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }

  _move(e) {
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) { d.moved = true; if (d.button === 2) this.lastRightDrag = true; }
    if (!d.moved) return;
    if (d.button === 2) {
      // grab-the-ground pan
      const p = this.r.screenToGround(e.clientX, e.clientY);
      if (d.ground && p) {
        this.target.x += d.ground.x - p.x; this.target.z += d.ground.z - p.z;
        this._clampTarget();
        this.goal.x = this.target.x; this.goal.z = this.target.z;
        this.apply();
      } else {
        const s = this.distance * 0.0016;
        this._panLocal(-dx * s, dy * s, true);
      }
    } else if (d.button === 1) {
      this.goal.yaw -= dx * 0.006;
      this.goal.pitch = clamp(this.goal.pitch + dy * 0.004, MIN_PITCH, MAX_PITCH);
    }
  }

  _up(e) {
    const d = this.drag;
    if (!d || d.button !== e.button) return;
    if (d.button === 2) this.lastRightDrag = d.moved;
    this.drag = null;
  }

  /** True if the most recent right-button press turned into a camera drag. */
  get rightDragged() { return this.lastRightDrag || !!(this.drag && this.drag.button === 2 && this.drag.moved); }

  _panLocal(right, fwd, immediate = false) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // forward (toward where the camera looks) = (-sin, -cos); right = (cos, -sin)
    const dx = cy * right - sy * fwd, dz = -sy * right - cy * fwd;
    this.goal.x += dx; this.goal.z += dz;
    this._clampGoal();
    if (immediate) { this.target.x = this.goal.x; this.target.z = this.goal.z; }
  }

  _clampGoal() { const b = this.bounds; this.goal.x = clamp(this.goal.x, b.x0, b.x1); this.goal.z = clamp(this.goal.z, b.z0, b.z1); }
  _clampTarget() { const b = this.bounds; this.target.x = clamp(this.target.x, b.x0, b.x1); this.target.z = clamp(this.target.z, b.z0, b.z1); }

  focusOn(wx, wz, zoom) {
    this.goal.x = wx; this.goal.z = wz;
    if (zoom !== undefined && zoom !== null) this.goal.distance = clamp(zoom, MIN_DIST, MAX_DIST);
    this._clampGoal();
  }

  /** Jump immediately (no smoothing). */
  snap(wx, wz, distance, yaw, pitch) {
    const g = this.goal;
    if (wx !== undefined) { g.x = wx; g.z = wz; }
    if (distance !== undefined) g.distance = distance;
    if (yaw !== undefined) g.yaw = yaw;
    if (pitch !== undefined) g.pitch = pitch;
    this._clampGoal();
    this.target.set(g.x, 0, g.z); this.distance = g.distance; this.yaw = g.yaw; this.pitch = g.pitch;
    this.apply();
  }

  update(dt) {
    const g = this.goal;
    if (this.enabled) {
      let fx = 0, rx = 0;
      const K = this.keys;
      if (K.has('KeyW') || K.has('ArrowUp')) fx += 1;
      if (K.has('KeyS') || K.has('ArrowDown')) fx -= 1;
      if (K.has('KeyD') || K.has('ArrowRight')) rx += 1;
      if (K.has('KeyA') || K.has('ArrowLeft')) rx -= 1;
      if (this.edgePan && this.mouse.inside && !this.drag) {
        const rect = this.dom.getBoundingClientRect(), m = 6;
        if (this.mouse.x < rect.left + m) rx -= 1; else if (this.mouse.x > rect.right - m) rx += 1;
        if (this.mouse.y < rect.top + m) fx += 1; else if (this.mouse.y > rect.bottom - m) fx -= 1;
      }
      if (fx || rx) {
        const speed = (12 + g.distance * 1.1) * (K.has('ShiftLeft') || K.has('ShiftRight') ? 2.2 : 1) * dt;
        const l = Math.hypot(fx, rx);
        this._panLocal(rx / l * speed, fx / l * speed);
      }
    }
    // smoothing
    const k = 1 - Math.exp(-dt * 10);
    const kr = 1 - Math.exp(-dt * 8);
    this.target.x += (g.x - this.target.x) * k;
    this.target.z += (g.z - this.target.z) * k;
    this.distance = Math.exp(Math.log(this.distance) + (Math.log(g.distance) - Math.log(this.distance)) * k);
    this.yaw += (g.yaw - this.yaw) * kr;
    this.pitch += (g.pitch - this.pitch) * kr;
    this.apply();
  }

  apply() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const c = this.camera;
    c.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + sp * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance,
    );
    c.lookAt(this.target);
    c.updateMatrixWorld();
  }
}
