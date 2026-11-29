// game.tools — build tools (select, floor, wall, zone, object, demolish, plot).
// Pointer listeners on the WebGL canvas only (UI overlays sit above it). See ARCHITECTURE.md §6.
import { OBJECTS } from '../core/catalog.js';
import { isTypingTarget } from '../render/camera.js';
import { RectGhost, TileBoxes, ModelGhost, SelectBox, ACCENT } from './ghost.js';
import { TOOL_FACTORIES } from './tools.js';
import * as THREE from 'three';

class Tools {
  constructor(game) {
    this.game = game;
    this.current = { tool: 'select', arg: null };
    this.rot = 0;
    this.selected = null;
    this.hoverObject = null;
    this.impls = {};
    for (const [k, f] of Object.entries(TOOL_FACTORIES)) this.impls[k] = f(this);
    this.impl = this.impls.select;
    const scene = game.renderer.scene;
    this.ghosts = {
      rect: new RectGhost(scene),
      boxes: new TileBoxes(scene),
      model: new ModelGhost(scene),
      selBox: new SelectBox(scene, ACCENT, 1),
      hoverBox: new SelectBox(scene, new THREE.Color('#ffffff'), 0.55),
    };
    this.pointer = { cx: 0, cy: 0, over: false, shift: false, alt: false };
    this.leftDown = false;
    this.rightDown = null;
    this._lastHoverKey = '';
    this._lastHover = null;
    this._bind();
  }

  // ------------------------------------------------------------------ public API
  setTool(tool, arg = null) {
    if (!this.impls[tool]) { console.warn('[tools] unknown tool', tool); tool = 'select'; arg = null; }
    this.impl.cancelDrag?.();
    this.impl.exit?.();
    this.leftDown = false;
    this.current = { tool, arg };
    this.impl = this.impls[tool];
    if (tool !== 'select') this.ghosts.hoverBox.hide();
    this.impl.enter?.(arg);
    this.hover(null);
    this.game.events.emit('tool:changed', { tool, arg });
    this._refresh();
  }
  rotate(dir = 1) { this.rot = (this.rot + (dir > 0 ? 1 : 3)) & 3; this._refresh(); }
  cancel() {
    if (this.impl.cancelDrag?.()) { this.leftDown = false; this._refresh(); return; }
    if (this.current.tool !== 'select') this.setTool('select');
    else if (this.selected) this.select(null);
  }

  select(sel) {
    const same = (a, b) => (!a && !b) || (a && b && a.kind === b.kind && a.id === b.id);
    if (same(sel, this.selected)) return;
    this.selected = sel || null;
    this.game.events.emit('select', this.selected);
  }

  /** Emit tool:hover (deduplicated). payload extends {x, y (client px), valid, reason, cost, label, tx, ty}. */
  hover(info) {
    let payload = null;
    if (info) payload = { x: this.pointer.cx, y: this.pointer.cy, valid: !!info.valid, reason: info.reason || null, cost: info.cost ?? 0, label: info.label || '', ...info };
    if (payload) { payload.x = this.pointer.cx; payload.y = this.pointer.cy; }
    const key = payload ? [payload.x, payload.y, payload.valid, payload.reason, payload.cost, payload.label].join('|') : '';
    if (key === this._lastHoverKey) return;
    this._lastHoverKey = key;
    this._lastHover = payload;
    this.game.events.emit('tool:hover', payload);
  }

  update(dt) {
    const g = this.game;
    if (!g.state) { this._hideAll(); return; }
    this.impl.update?.(dt);
    // selection box follows the selected object
    const s = this.selected;
    if (s && s.kind === 'object') {
      const o = g.state.world.objects.get(s.id);
      if (o) { this.ghosts.selBox.showObject(o, g.renderer); this.ghosts.selBox.pulse(dt); }
      else { this.ghosts.selBox.hide(); this.select(null); }
    } else this.ghosts.selBox.hide();
  }

  // ------------------------------------------------------------------ internals
  _hideAll() {
    for (const gh of Object.values(this.ghosts)) gh.hide();
  }

  _p() {
    const P = this.pointer, r = this.game.renderer;
    return { cx: P.cx, cy: P.cy, tile: r.screenToTile(P.cx, P.cy), shift: P.shift, alt: P.alt };
  }

  _refresh() {
    if (!this.game.state || !this.pointer.over) return;
    const p = this._p();
    if (this.impl.refresh) this.impl.refresh(p); else this.impl.hover?.(p);
  }

  _bind() {
    const canvas = this.game.renderer.webgl.domElement;
    const g = this.game;
    canvas.addEventListener('pointerdown', (e) => {
      if (!g.state || !g.running) return;
      this._track(e);
      if (e.button === 0) {
        this.leftDown = true;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        this.impl.down?.(this._p());
      } else if (e.button === 2) {
        this.rightDown = { x: e.clientX, y: e.clientY };
      }
    });
    window.addEventListener('pointermove', (e) => {
      this._track(e);
      this.pointer.over = e.target === canvas;
      if (!g.state || !g.running) return;
      const p = this._p();
      if (this.leftDown) { this.impl.move?.(p); return; }
      if (!this.pointer.over) {
        this.hover(null);
        this.ghosts.hoverBox.hide();
        if (this.current.tool !== 'select') { this.ghosts.rect.hide(); this.ghosts.model.hide(); if (this.current.tool === 'wall') this.ghosts.boxes.hide(); }
        return;
      }
      this.impl.hover?.(p);
    });
    window.addEventListener('pointerup', (e) => {
      this._track(e);
      if (!g.state || !g.running) { this.leftDown = false; this.rightDown = null; return; }
      if (e.button === 0 && this.leftDown) {
        this.leftDown = false;
        this.impl.up?.(this._p());
      } else if (e.button === 2 && this.rightDown) {
        const moved = Math.hypot(e.clientX - this.rightDown.x, e.clientY - this.rightDown.y) > 5;
        this.rightDown = null;
        if (!moved && !g.renderer.controls.rightDragged && e.target === canvas) this.cancel();
      }
    });
    window.addEventListener('keydown', (e) => {
      this.pointer.shift = e.shiftKey;
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey) return;
      if (!g.state || !g.running) return;
      if (e.code === 'Escape') { this.cancel(); }
      else if (e.code === 'KeyR' && !e.repeat) { this.rotate(e.shiftKey ? -1 : 1); }
      else if ((e.code === 'Delete' || e.code === 'Backspace') && this.selected && this.selected.kind === 'object') {
        const id = this.selected.id;
        if (g.state.world.objects.get(id)) { g.dispatch({ type: 'removeObject', id }); this.select(null); e.preventDefault(); }
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this._shiftChanged();
    });
    window.addEventListener('keyup', (e) => {
      this.pointer.shift = e.shiftKey;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this._shiftChanged();
    });
    window.addEventListener('blur', () => { this.leftDown = false; this.rightDown = null; });

    g.events.on('state:loaded', () => {
      this.selected = null;
      this.setTool('select');
      this.game.events.emit('select', null);
    });
    g.events.on('select', (sel) => { this.selected = sel || null; });
    g.events.on('object:removed', (o) => { if (this.selected && this.selected.kind === 'object' && this.selected.id === o.id) this.select(null); });
    // keep previews current while the world changes under the cursor (money, other players)
    const refresh = () => { if (!this.leftDown) this._refresh(); };
    g.events.on('world:changed', refresh);
    g.events.on('money:changed', refresh);
  }

  _shiftChanged() { if (this.leftDown && this.game.state) this.impl.move?.(this._p()); }

  _track(e) { this.pointer.cx = e.clientX; this.pointer.cy = e.clientY; this.pointer.shift = e.shiftKey; this.pointer.alt = e.altKey; }
}

export function init(game) {
  if (!game.renderer || !game.renderer.webgl) {
    game.tools = { current: { tool: 'select', arg: null }, rot: 0, selected: null, setTool() {}, rotate() {}, cancel() {}, update() {} };
    return;
  }
  game.tools = new Tools(game);
  void OBJECTS;
}
