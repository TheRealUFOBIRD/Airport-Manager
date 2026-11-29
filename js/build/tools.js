// Tool implementations. Each tool: { enter(arg), exit(), hover(p), down(p), move(p), up(p), update(dt), cancelDrag() }
// p = { cx, cy, tile:{x,y}|null, shift, alt }
import * as THREE from 'three';
import { FLOORS, WALLS, ZONES, OBJECTS } from '../core/catalog.js';
import { MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE, DEMOLISH_REFUND, WALL_HEIGHT } from '../core/constants.js';
import { idx, isOwned, getObjectAt, inBounds, isGatewayTile } from '../core/state.js';
import { canPlaceObject, plotPrice } from '../core/commands.js';
import { footprint } from '../core/geometry.js';
import { GOOD, BAD, WARN, ACCENT } from './ghost.js';

const N = MAP_SIZE;
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const rectOf = (a, b) => ({ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });
const clampTile = (t) => ({ x: Math.max(0, Math.min(N - 1, t.x)), y: Math.max(0, Math.min(N - 1, t.y)) });

/** Tile under the cursor, clamped to the map while dragging. */
function dragTile(T, p) {
  if (p.tile) return p.tile;
  const g = T.game.renderer.screenToGround(p.cx, p.cy);
  return g ? clampTile({ x: Math.floor(g.x), y: Math.floor(g.z) }) : null;
}

// ------------------------------------------------------------------ rectangle-drag base
function rectTool(T, { color, preview, commit }) {
  let start = null, last = null;
  const show = (r) => {
    const info = preview(r);
    T.ghosts.rect.show(r.x0, r.y0, r.x1, r.y1, info.valid ? (info.color || color()) : BAD, { fillOpacity: info.fillOpacity ?? 0.28 });
    T.hover({ valid: info.valid, reason: info.reason, cost: info.cost, label: info.label, tx: r.x1, ty: r.y1 });
  };
  return {
    enter() { start = null; },
    exit() { start = null; T.ghosts.rect.hide(); },
    hover(p) {
      if (start) return;
      if (!p.tile) { T.ghosts.rect.hide(); T.hover(null); return; }
      last = p.tile;
      show({ x0: p.tile.x, y0: p.tile.y, x1: p.tile.x, y1: p.tile.y });
    },
    down(p) { const t = dragTile(T, p); if (!t) return; start = t; last = t; show(rectOf(start, t)); },
    move(p) { if (!start) return; const t = dragTile(T, p); if (!t) return; last = t; show(rectOf(start, t)); },
    up(p) {
      if (!start) return;
      const t = dragTile(T, p) || last;
      const r = rectOf(start, t);
      start = null;
      commit(r);
      this.hover(p);
    },
    cancelDrag() { if (!start) return false; start = null; T.ghosts.rect.hide(); T.hover(null); return true; },
  };
}

// ------------------------------------------------------------------ floor
function floorTool(T) {
  let fid = 1;
  const base = rectTool(T, {
    color: () => (fid ? new THREE.Color(FLOORS[fid].color) : WARN),
    preview(r) {
      const w = T.game.state.world, f = FLOORS[fid];
      let cost = 0, n = 0, unowned = 0;
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        if (!isOwned(w, x, y)) { unowned++; continue; }
        const k = idx(x, y);
        if (w.floor[k] === fid || w.objGrid[k] || isGatewayTile(x, y)) continue;
        if (f) cost += f.cost; else cost -= (FLOORS[w.floor[k]]?.cost || 0) * DEMOLISH_REFUND;
        n++;
      }
      const W = r.x1 - r.x0 + 1, H = r.y1 - r.y0 + 1;
      let reason = null;
      if (!n) reason = unowned ? 'Land not owned' : 'Nothing to change';
      else if (cost > T.game.money) reason = 'Not enough money';
      const name = f ? f.name : 'Remove floor';
      return { valid: !reason, reason, cost, label: `${name} · ${W}×${H}${n ? ` · ${n} tiles` : ''}`, color: f ? new THREE.Color(f.color).lerp(GOOD, 0.25) : WARN };
    },
    commit(r) { T.game.dispatch({ type: 'buildFloor', ...r, floor: fid }); },
  });
  return { ...base, enter(arg) { fid = arg | 0; base.enter(); } };
}

// ------------------------------------------------------------------ zone
function zoneTool(T) {
  let zid = 1;
  const base = rectTool(T, {
    color: () => (zid ? new THREE.Color(ZONES[zid].color) : WARN),
    preview(r) {
      const w = T.game.state.world;
      let n = 0;
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (isOwned(w, x, y) && w.zone[idx(x, y)] !== zid) n++;
      const z = ZONES[zid];
      const W = r.x1 - r.x0 + 1, H = r.y1 - r.y0 + 1;
      return { valid: n > 0, reason: n ? null : 'Nothing to change', cost: 0, label: `${z ? z.name : 'Clear zone'} · ${W}×${H}`, fillOpacity: 0.35 };
    },
    commit(r) { T.game.dispatch({ type: 'paintZone', ...r, zone: zid }); },
  });
  return { ...base, enter(arg) { zid = arg | 0; base.enter(); } };
}

// ------------------------------------------------------------------ demolish
function demolishTool(T) {
  let layers = ['objects', 'walls'];
  const base = rectTool(T, {
    color: () => BAD,
    preview(r) {
      const w = T.game.state.world;
      const L = new Set(layers);
      const objs = new Set(); let walls = 0, floors = 0, zones = 0, refund = 0;
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        const k = idx(x, y);
        if (L.has('objects') && w.objGrid[k]) objs.add(w.objGrid[k]);
        if (!isOwned(w, x, y)) continue;
        if (L.has('walls') && w.wall[k]) { walls++; refund += WALLS[w.wall[k]].cost * DEMOLISH_REFUND; }
        if (L.has('floors') && w.floor[k] && !w.objGrid[k] && !isGatewayTile(x, y)) { floors++; refund += FLOORS[w.floor[k]].cost * DEMOLISH_REFUND; }
        if (L.has('zones') && w.zone[k]) zones++;
      }
      for (const id of objs) { const o = w.objects.get(id); if (o) refund += OBJECTS[o.type].cost * DEMOLISH_REFUND; }
      const parts = [];
      if (objs.size) parts.push(`${objs.size} object${objs.size > 1 ? 's' : ''}`);
      if (walls) parts.push(`${walls} wall${walls > 1 ? 's' : ''}`);
      if (floors) parts.push(`${floors} floor tiles`);
      if (zones) parts.push(`${zones} zone tiles`);
      const any = parts.length > 0;
      return { valid: any, reason: any ? null : 'Nothing to demolish', cost: -refund, label: 'Demolish' + (any ? ': ' + parts.join(', ') : ''), color: BAD, fillOpacity: 0.32 };
    },
    commit(r) { T.game.dispatch({ type: 'demolish', ...r, layers: layers.slice() }); },
  });
  return { ...base, enter(arg) { layers = Array.isArray(arg) && arg.length ? arg : ['objects', 'walls']; base.enter(); } };
}

// ------------------------------------------------------------------ walls
function wallTool(T) {
  let wid = 1, start = null, last = null, shift = false;
  const H = () => (T.game.renderer.wallMode === 'cut' ? 0.35 : WALL_HEIGHT);
  function tilesFor(a, b, rectMode) {
    const out = [];
    if (rectMode) {
      const r = rectOf(a, b);
      for (let x = r.x0; x <= r.x1; x++) { out.push([x, r.y0, 'x']); if (r.y1 !== r.y0) out.push([x, r.y1, 'x']); }
      for (let y = r.y0 + 1; y < r.y1; y++) { out.push([r.x0, y, 'z']); if (r.x1 !== r.x0) out.push([r.x1, y, 'z']); }
      return out;
    }
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) >= Math.abs(dy)) { const s = Math.sign(dx) || 1; for (let i = 0; i <= Math.abs(dx); i++) out.push([a.x + i * s, a.y, 'x']); }
    else { const s = Math.sign(dy); for (let i = 0; i <= Math.abs(dy); i++) out.push([a.x, a.y + i * s, 'z']); }
    return out;
  }
  function evaluate(list) {
    const w = T.game.state.world, def = WALLS[wid];
    let cost = 0, n = 0; const ok = [];
    for (const [x, y] of list) {
      if (!inBounds(x, y) || !isOwned(w, x, y)) { ok.push(false); continue; }
      const k = idx(x, y);
      if (w.objGrid[k] || w.wall[k] === wid || isGatewayTile(x, y)) { ok.push(false); continue; }
      if (def) cost += def.cost - (w.wall[k] ? WALLS[w.wall[k]].cost * DEMOLISH_REFUND : 0);
      else cost -= (WALLS[w.wall[k]]?.cost || 0) * DEMOLISH_REFUND;
      ok.push(true); n++;
    }
    let reason = null;
    if (!n) reason = 'Nothing to build';
    else if (cost > T.game.money) reason = 'Not enough money';
    return { cost, n, ok, reason };
  }
  function show(list, p) {
    const ev = evaluate(list);
    const def = WALLS[wid];
    const h = def ? (def.kind === 'fence' ? Math.min(1, H()) : H()) : 0.15;
    const items = list.map(([x, y]) => ({ x, y, sx: 0.98, sz: 0.98, h }));
    T.ghosts.boxes.show(items, ev.reason ? BAD : def ? GOOD : WARN);
    const len = list.length;
    T.hover({ valid: !ev.reason, reason: ev.reason, cost: ev.cost, label: `${def ? def.name : 'Remove walls'} · ${len} tile${len > 1 ? 's' : ''}`, tx: p?.tile?.x, ty: p?.tile?.y });
  }
  return {
    enter(arg) { wid = arg | 0; start = null; },
    exit() { start = null; T.ghosts.boxes.hide(); },
    hover(p) {
      if (start) return;
      if (!p.tile) { T.ghosts.boxes.hide(); T.hover(null); return; }
      show([[p.tile.x, p.tile.y, 'x']], p);
    },
    down(p) { const t = dragTile(T, p); if (!t) return; start = t; last = t; shift = p.shift; show(tilesFor(start, t, shift), p); },
    move(p) { if (!start) return; const t = dragTile(T, p); if (!t) return; last = t; shift = p.shift; show(tilesFor(start, t, shift), p); },
    up(p) {
      if (!start) return;
      const t = dragTile(T, p) || last;
      const list = tilesFor(start, t, p.shift || shift);
      start = null;
      const tiles = [];
      for (const [x, y] of list) tiles.push(x, y);
      T.game.dispatch({ type: 'buildWalls', tiles, wall: wid });
      this.hover(p);
    },
    cancelDrag() { if (!start) return false; start = null; T.ghosts.boxes.hide(); T.hover(null); return true; },
  };
}

// ------------------------------------------------------------------ object placement
function objectTool(T) {
  let type = null, lineStart = null, lastPos = null;
  function posFor(tile) {
    const def = OBJECTS[type];
    const [fw, fh] = footprint(def, T.rot);
    return { x: tile.x - Math.floor((fw - 1) / 2), y: tile.y - Math.floor((fh - 1) / 2) };
  }
  function lineTiles(a, b) {
    const out = [];
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) >= Math.abs(dy)) { const s = Math.sign(dx) || 1; for (let i = 0; i <= Math.abs(dx); i++) out.push({ x: a.x + i * s, y: a.y }); }
    else { const s = Math.sign(dy); for (let i = 0; i <= Math.abs(dy); i++) out.push({ x: a.x, y: a.y + i * s }); }
    return out;
  }
  function showAt(tile, p) {
    const def = OBJECTS[type];
    if (!def || !tile) { T.ghosts.model.hide(); T.hover(null); return; }
    const pos = posFor(tile);
    lastPos = pos;
    const v = canPlaceObject(T.game, type, pos.x, pos.y, T.rot);
    const baseY = T.game.renderer.floorHeightAt(tile.x + 0.5, tile.y + 0.5);
    T.ghosts.model.show(type, pos.x, pos.y, T.rot, v.ok, baseY);
    T.hover({ valid: v.ok, reason: v.ok ? null : v.reason, cost: def.cost, label: def.name, tx: tile.x, ty: tile.y });
  }
  const is1x1 = () => { const d = OBJECTS[type]; return d && d.size[0] === 1 && d.size[1] === 1; };
  return {
    enter(arg) { type = arg; lineStart = null; if (!OBJECTS[type]) console.warn('[tools] unknown object type', arg); },
    exit() { lineStart = null; T.ghosts.model.hide(); T.ghosts.boxes.hide(); },
    hover(p) { if (lineStart) return; showAt(p.tile, p); },
    refresh(p) { if (!lineStart) showAt(p.tile, p); },
    down(p) {
      if (!p.tile || !OBJECTS[type]) return;
      if (p.shift && is1x1()) { lineStart = p.tile; this.move(p); }
    },
    move(p) {
      if (!lineStart) return;
      const t = dragTile(T, p); if (!t) return;
      const list = lineTiles(lineStart, t);
      let okN = 0;
      const items = list.map((tt) => { const ok = canPlaceObject(T.game, type, tt.x, tt.y, T.rot, { ignoreMoney: true }).ok; if (ok) okN++; return { x: tt.x, y: tt.y, sx: 0.8, sz: 0.8, h: 0.5, ok }; });
      T.ghosts.boxes.show(items.filter((i) => i.ok), GOOD);
      showAt(t, p);
      const cost = okN * OBJECTS[type].cost;
      T.hover({ valid: okN > 0 && cost <= T.game.money, reason: okN ? (cost > T.game.money ? 'Not enough money' : null) : 'Cannot place here', cost, label: `${OBJECTS[type].name} × ${okN}`, tx: t.x, ty: t.y });
    },
    up(p) {
      if (!OBJECTS[type]) return;
      if (lineStart) {
        const t = dragTile(T, p) || lineStart;
        const list = lineTiles(lineStart, t);
        lineStart = null;
        T.ghosts.boxes.hide();
        for (const tt of list) if (canPlaceObject(T.game, type, tt.x, tt.y, T.rot).ok) T.game.dispatch({ type: 'placeObject', objType: type, x: tt.x, y: tt.y, rot: T.rot });
        showAt(p.tile, p);
        return;
      }
      if (!p.tile) return;
      const pos = posFor(p.tile);
      const res = T.game.dispatch({ type: 'placeObject', objType: type, x: pos.x, y: pos.y, rot: T.rot });
      if (res && res.ok) T.game.events.emit('tool:placed', { objType: type, x: pos.x, y: pos.y, rot: T.rot });
      showAt(p.tile, p);
    },
    cancelDrag() { if (!lineStart) return false; lineStart = null; T.ghosts.boxes.hide(); return true; },
  };
}

// ------------------------------------------------------------------ plots
function plotTool(T) {
  function info(tile) {
    const w = T.game.state.world, P = PLOTS_PER_SIDE;
    const px = Math.floor(tile.x / PLOT_SIZE), py = Math.floor(tile.y / PLOT_SIZE);
    const owned = (a, b) => a >= 0 && b >= 0 && a < P && b < P && w.plots[b * P + a] === 1;
    const own = owned(px, py);
    const adj = owned(px + 1, py) || owned(px - 1, py) || owned(px, py + 1) || owned(px, py - 1);
    const price = plotPrice(w);
    let reason = null;
    if (own) reason = 'Already owned';
    else if (!adj) reason = 'Plot must border land you own';
    else if (price > T.game.money) reason = 'Not enough money';
    return { px, py, own, adj, price, reason };
  }
  return {
    enter() {},
    exit() { T.ghosts.rect.hide(); },
    hover(p) {
      if (!p.tile) { T.ghosts.rect.hide(); T.hover(null); return; }
      const i = info(p.tile);
      const col = i.own ? ACCENT : i.reason ? BAD : WARN;
      T.ghosts.rect.show(i.px * PLOT_SIZE, i.py * PLOT_SIZE, i.px * PLOT_SIZE + PLOT_SIZE - 1, i.py * PLOT_SIZE + PLOT_SIZE - 1, col, { fillOpacity: 0.16, y: 0.1 });
      const label = i.own ? 'Owned land' : `Land plot (${i.px + 1}, ${i.py + 1})${i.adj ? '' : ' · not adjacent'}`;
      T.hover({ valid: !i.reason, reason: i.own ? null : i.reason, cost: i.own ? 0 : i.price, label, tx: p.tile.x, ty: p.tile.y, plot: [i.px, i.py], borders: i.adj });
    },
    down() {},
    move() {},
    up(p) {
      if (!p.tile) return;
      const i = info(p.tile);
      if (i.own) return;
      T.game.dispatch({ type: 'buyPlot', px: i.px, py: i.py });
      this.hover(p);
    },
    cancelDrag() { return false; },
  };
}

// ------------------------------------------------------------------ select
function selectTool(T) {
  let downAt = null;
  return {
    enter() {},
    exit() { T.ghosts.hoverBox.hide(); },
    hover(p) {
      const o = p.tile ? getObjectAt(T.game.state.world, p.tile.x, p.tile.y) : null;
      if (o && !(T.selected && T.selected.kind === 'object' && T.selected.id === o.id)) T.ghosts.hoverBox.showObject(o, T.game.renderer);
      else T.ghosts.hoverBox.hide();
      T.hoverObject = o ? o.id : null;
      T.hover(null);
    },
    down(p) { downAt = { x: p.cx, y: p.cy }; },
    move() {},
    up(p) {
      if (!downAt || Math.hypot(p.cx - downAt.x, p.cy - downAt.y) > 6) { downAt = null; return; }
      downAt = null;
      let sel = null;
      try { sel = T.game.sim?.pick?.(T.game.renderer.raycaster(p.cx, p.cy)) || null; } catch (e) { console.error(e); }
      if (!sel && p.tile) {
        const o = getObjectAt(T.game.state.world, p.tile.x, p.tile.y);
        if (o) sel = { kind: 'object', id: o.id };
      }
      T.select(sel);
      this.hover(p);
    },
    cancelDrag() { return false; },
  };
}

export const TOOL_FACTORIES = {
  select: selectTool, floor: floorTool, wall: wallTool, zone: zoneTool, object: objectTool,
  demolish: demolishTool, plot: plotTool,
};
