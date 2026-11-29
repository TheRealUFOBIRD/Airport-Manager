// Service points (one per object userSpot) with passenger queues. Queues are runtime (rt.sps) and are
// rebuilt from passenger fields (p.q, p.qT) after loading.
import { MAP_SIZE } from '../core/constants.js';
import { hash01 } from './rng.js';
import { walkDirect } from './movement.js';
import { goTo } from './agents.js';
import { serviceTime, serviceStart, serviceDone } from './passengers.js';

const N = MAP_SIZE;
export const SERVICE_FNS = new Set(['checkin', 'security', 'gate', 'food', 'shop', 'vending', 'drink', 'toilet', 'atm', 'info', 'sink']);

export function rebuildServicePoints(ctx) {
  const I = ctx.I, rt = ctx.rt;
  const old = rt.sps;
  const sps = new Map();
  rt.spByObj = new Map();
  for (const info of I.objInfo.values()) {
    if (!SERVICE_FNS.has(info.fn) || !info.active) continue;
    info.spots.forEach(([tx, ty], i) => {
      const key = info.id * 8 + i;
      const sp = old.get(key) || { key, objId: info.id, idx: i, kind: info.fn, list: [], busy: null, timer: 0 };
      sp.kind = info.fn; sp.info = info;
      sp.sx = tx + 0.5; sp.sz = ty + 0.5;
      const mask = I.maskArr;
      sp.ok = tx >= 0 && ty >= 0 && tx < N && ty < N && mask[ty * N + tx] > 0;
      sp.secure = sp.ok ? I.secure[ty * N + tx] : 0;
      // queue slots extend away from the object (its front)
      const slots = [];
      let lx = sp.sx, lz = sp.sz;
      for (let k = 0; k < 14; k++) {
        const x = sp.sx + info.fx * k * 0.55, z = sp.sz + info.fy * k * 0.55;
        const t = Math.floor(z) * N + Math.floor(x);
        if (x < 0 || z < 0 || x >= N || z >= N || !mask[t] || (k > 0 && I.objInfo.get(ctx.game.state.world.objGrid[t])?.def.solid !== false && ctx.game.state.world.objGrid[t])) break;
        slots.push(x, z); lx = x; lz = z;
      }
      sp.slots = slots.length ? slots : [sp.sx, sp.sz];
      sp.lx = lx; sp.lz = lz;
      sps.set(key, sp);
      if (!rt.spByObj.has(info.id)) rt.spByObj.set(info.id, []);
      rt.spByObj.get(info.id).push(sp);
    });
  }
  // release passengers whose service point vanished
  for (const [key, sp] of old) {
    if (sps.has(key)) continue;
    for (const id of sp.list) { const p = rt.paxById.get(id); if (p && p.q === key) { p.q = null; p.st = 'reconsider'; p.hid = false; p.sit = false; } }
  }
  rt.sps = sps;
}

/** Rebuild queue membership from passenger fields (after load). */
export function rebuildQueues(ctx) {
  const rt = ctx.rt;
  for (const sp of rt.sps.values()) { sp.list = []; sp.busy = null; sp.timer = 0; }
  const members = ctx.sim.pax.filter((p) => p.q != null).sort((a, b) => a.qT - b.qT);
  for (const p of members) {
    const sp = rt.sps.get(p.q);
    if (sp) sp.list.push(p.id); else { p.q = null; p.st = 'reconsider'; }
  }
}

export function queueLenOf(rt, objId) {
  const l = rt.spByObj?.get(objId);
  if (!l) return 0;
  let n = 0;
  for (const sp of l) n += sp.list.length;
  return n;
}

export function slotPos(sp, i, id) {
  const n = sp.slots.length >> 1;
  if (i < n) return [sp.slots[2 * i], sp.slots[2 * i + 1]];
  // overflow: crowd around the queue end
  const a = hash01(id) * Math.PI * 2, r = 0.4 + 0.9 * hash01(id + 7);
  return [sp.lx + Math.cos(a) * r, sp.lz + Math.sin(a) * r];
}

export function joinQueue(ctx, sp, p) {
  p.q = sp.key; p.qT = ctx.now + p.id * 1e-9; p.qJoin = ctx.now;
  sp.list.push(p.id);
  const [x, z] = slotPos(sp, sp.list.length - 1, p.id);
  const mask = p.kind === 'arr' ? 'maskArr' : 'maskDep';
  const r = goTo(ctx, p, x, z, mask);
  if (r === false) { leaveQueue(ctx, p); return false; }
  if (r === 'wait') p.needPath = [x, z];
  return true;
}

export function leaveQueue(ctx, p) {
  const sp = ctx.rt.sps.get(p.q);
  p.q = null;
  if (!sp) return;
  const i = sp.list.indexOf(p.id);
  if (i >= 0) sp.list.splice(i, 1);
  if (sp.busy === p.id) { sp.busy = null; sp.timer = 0; }
  advance(ctx, sp, i);
}

function advance(ctx, sp, from = 0) {
  for (let i = Math.max(0, from); i < sp.list.length && i < 16; i++) {
    const p = ctx.rt.paxById.get(sp.list[i]);
    if (!p || p.path && p.path.length > 0) continue; // still walking in from afar
    const [x, z] = slotPos(sp, i, p.id);
    if (Math.abs(p.x - x) + Math.abs(p.z - z) > 0.05) walkDirect(p, x, z);
  }
}

export function updateService(ctx, dt) {
  const rt = ctx.rt;
  for (const sp of rt.sps.values()) {
    if (!sp.list.length) continue;
    let head = rt.paxById.get(sp.list[0]);
    while (sp.list.length && (!head || head.q !== sp.key)) { sp.list.shift(); sp.busy = null; head = rt.paxById.get(sp.list[0]); advance(ctx, sp); }
    if (!head) continue;
    if (sp.busy == null) {
      if (head.path || head.needPath) continue; // not there yet
      if (Math.abs(head.x - sp.sx) + Math.abs(head.z - sp.sz) > 0.8) { walkDirect(head, sp.sx, sp.sz); continue; }
      const t = serviceTime(ctx, sp, head);
      if (t == null) continue;
      sp.busy = head.id; sp.timer = t;
      head.wait = (head.wait || 0) + (ctx.now - (head.qJoin ?? ctx.now));
      serviceStart(ctx, sp, head);
      continue;
    }
    sp.timer -= dt;
    if (sp.timer > 0) continue;
    sp.busy = null;
    sp.list.shift();
    head.q = null;
    const st = rt.objStat(sp.objId); st.served++;
    serviceDone(ctx, sp, head);
    advance(ctx, sp);
  }
}
