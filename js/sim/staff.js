// Staff: hiring, station assignment with priorities, energy/rest, janitors, drivers.
import { STAFF_ROLES } from '../core/catalog.js';
import { MAP_SIZE } from '../core/constants.js';
import { STAFF_SPEED, ENERGY_DRAIN, ENERGY_REST, ENERGY_REST_POOR, REST_AT } from './config.js';
import { personName, hash01 } from './rng.js';
import { stepWalk, savePrev } from './movement.js';
import { goTo, stopWalk } from './agents.js';
import { gateDemand } from './flights.js';
import { queueLenOf } from './service.js';
import { dispatchLandside } from './vehicles.js';

const N = MAP_SIZE;
export const ROLE_IDS = Object.keys(STAFF_ROLES);

export function staffCount(ctx, role) {
  let n = 0;
  for (const s of ctx.sim.staff) if (s.role === role) n++;
  return n;
}

function spawnPoint(ctx) {
  const I = ctx.I;
  const sp = I.spawns.find((s) => s.type === 'bus') || I.spawns[0];
  if (sp) return { x: sp.tx + 0.5, z: sp.ty + 0.5 };
  if (I.staffRooms.length) return { x: I.staffRooms[0].cx, z: I.staffRooms[0].cy };
  return { x: N / 2, z: N / 2 };
}

export function hireStaff(ctx, role, count = 1) {
  const sim = ctx.sim;
  if (!STAFF_ROLES[role]) return { ok: false, reason: 'Unknown role' };
  count = Math.max(1, Math.min(20, count | 0));
  const free = sim.staffLimit - sim.staff.length;
  if (free <= 0) return { ok: false, reason: `Staff limit reached (${sim.staffLimit}). Build offices with desks.` };
  const n = Math.min(count, free);
  for (let i = 0; i < n; i++) {
    const id = ctx.newId();
    const p = spawnPoint(ctx);
    const s = {
      id, name: personName(id), role, wage: Math.round(STAFF_ROLES[role].wage * sim.mult.cost), energy: 100, state: 'arriving',
      assignedId: null, x: p.x + (hash01(id) - 0.5), z: p.z + (hash01(id + 1) - 0.5), h: 0,
      path: null, pi: 0, gx: null, gz: null, spd: STAFF_SPEED * (0.92 + hash01(id + 2) * 0.16),
      ox: (hash01(id + 3) - 0.5) * 0.3, oz: (hash01(id + 4) - 0.5) * 0.3, hid: false, sit: false, eff: 1, task: null, t: 0, hiredAt: ctx.now,
    };
    savePrev(s);
    sim.staff.push(s);
    ctx.rt.staffById.set(id, s);
    // commute in by car (or bus) through a connected road gateway
    const sp = ctx.I.spawns.find((x) => x.type === 'car') || ctx.I.spawns.find((x) => x.type === 'bus');
    if (sp && dispatchLandside(ctx, sp.type === 'car' ? 'car' : 'bus', sp, { staff: [id], park: sp.type === 'car' ? 480 + ctx.rand() * 300 : 0 })) {
      s.state = 'commute'; s.hid = true; s.commuteT = ctx.now;
    }
  }
  return { ok: true, hired: n, reason: n < count ? `Only ${n} hired (staff limit).` : undefined };
}

export function fireStaff(ctx, id) {
  const sim = ctx.sim;
  const s = ctx.rt.staffById.get(id);
  if (!s) return { ok: false, reason: 'No such staff member' };
  if (s.vehicleId != null) {
    const v = sim.vehicles.find((x) => x.id === s.vehicleId);
    if (v) v.staffId = null;
  }
  if (s.task?.litterId) { const l = sim.litter.find((x) => x.id === s.task.litterId); if (l) l.claim = 0; }
  sim.staff = sim.staff.filter((x) => x !== s);
  ctx.rt.staffById.delete(id);
  return { ok: true };
}

// ----------------------------------------------------------------- driver helpers (vehicles)
const available = (s) => !s.hid && (s.state === 'idle' || s.state === 'arriving' || (s.state === 'resting' && s.energy > 55));

export function findIdleStaff(ctx, role, x, z) {
  let best = null, bd = 1e9;
  for (const s of ctx.sim.staff) {
    if (s.role !== role || !available(s) || s.assignedId != null || s.energy < 15) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best && role === 'baggage') { // borrow a sorter operator whose sorter is idle
    for (const s of ctx.sim.staff) {
      if (s.role !== 'baggage' || s.state !== 'working' || s.energy < 15) continue;
      if ((ctx.rt.sorterLoad.get(s.assignedId) || 0) > 0) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
  }
  return best;
}
export function startDriving(ctx, s, v) {
  s.assignedId = null; s.state = 'driving'; s.hid = true; s.sit = false; s.vehicleId = v.id; stopWalk(s);
}
export function stopDriving(ctx, staffId, v) {
  const s = ctx.rt.staffById.get(staffId);
  if (!s || s.vehicleId !== v.id) return;
  s.vehicleId = null; s.hid = false; s.state = 'idle'; s.x = v.x; s.z = v.z; savePrev(s);
}

// ----------------------------------------------------------------- stations
function stations(ctx) {
  const I = ctx.I, rt = ctx.rt;
  const demand = gateDemand(ctx);
  const out = [];
  for (const info of I.objInfo.values()) {
    const role = info.def.staffRole;
    if (!role || !info.active || !info.staffSpots.length) continue;
    const [tx, ty] = info.staffSpots[0];
    let pr = 5;
    if (info.fn === 'checkin') pr = 12 + queueLenOf(rt, info.id) * 2;
    else if (info.fn === 'info') pr = 3;
    else if (info.fn === 'security') pr = 22 + queueLenOf(rt, info.id) * 2;
    else if (info.fn === 'gate') pr = demand.get(info.id) ? 45 + queueLenOf(rt, info.id) : 2;
    else if (info.fn === 'sorter') pr = 16 + Math.min(20, (rt.sorterLoad.get(info.id) || 0));
    out.push({ info, role, pr, x: tx + 0.5, z: ty + 0.5 });
  }
  out.sort((a, b) => b.pr - a.pr);
  return out;
}

export function assignStaff(ctx) {
  const rt = ctx.rt, sim = ctx.sim;
  const st = stations(ctx);
  const byObj = new Map();
  for (const s of sim.staff) if (s.assignedId != null) {
    if (!ctx.I.objInfo.has(s.assignedId)) { s.assignedId = null; if (s.state === 'working' || s.state === 'toWork') s.state = 'idle'; continue; }
    byObj.set(s.assignedId, s);
  }
  const prOf = new Map(st.map((x) => [x.info.id, x.pr]));
  for (const station of st) {
    if (byObj.has(station.info.id)) continue;
    let best = null, bd = 1e9;
    for (const s of sim.staff) {
      if (s.role !== station.role || s.assignedId != null || !available(s) || s.energy < REST_AT + 5) continue;
      const d = Math.hypot(s.x - station.x, s.z - station.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best && station.pr >= 40) { // steal from a low-priority station
      for (const s of sim.staff) {
        if (s.role !== station.role || s.assignedId == null || s.energy < REST_AT + 5) continue;
        if ((prOf.get(s.assignedId) ?? 0) < station.pr - 25) { byObj.delete(s.assignedId); best = s; break; }
      }
    }
    if (!best) continue;
    best.assignedId = station.info.id; best.state = 'toWork'; best.sit = false; stopWalk(best);
    byObj.set(station.info.id, best);
  }
  rt.staffAt.clear();
  for (const s of sim.staff) if (s.state === 'working' && s.assignedId != null) rt.staffAt.set(s.assignedId, s);
}

// ----------------------------------------------------------------- per tick
export function updateStaff(ctx, dt) {
  const I = ctx.I, sim = ctx.sim;
  const hasRoom = I.staffRooms.length > 0;
  for (const s of sim.staff) {
    savePrev(s);
    if (s.state === 'commute') { if (ctx.now - (s.commuteT || 0) > 90) { s.state = 'arriving'; s.hid = false; } continue; }
    if (s.state === 'driving') { const v = sim.vehicles.find((x) => x.id === s.vehicleId); if (v) { s.x = v.x; s.z = v.z; } else { s.state = 'idle'; s.hid = false; s.vehicleId = null; } s.energy = Math.max(0, s.energy - ENERGY_DRAIN * 0.7 * dt); continue; }
    s.eff = (0.5 + 0.5 * s.energy / 100) * (hasRoom ? 1 : 0.85);
    if (s.path) {
      if (stepWalk(s, dt)) { s.path = null; arrived(ctx, s); }
      s.energy = Math.max(0, s.energy - ENERGY_DRAIN * 0.5 * dt);
      continue;
    }
    if (s.wait > 0) { s.wait -= dt; continue; }
    think(ctx, s, dt, hasRoom);
  }
}

function arrived(ctx, s) {
  if (s.state === 'toWork') {
    const info = ctx.I.objInfo.get(s.assignedId);
    if (!info) { s.state = 'idle'; s.assignedId = null; return; }
    s.state = 'working'; s.h = info.yaw;
  } else if (s.state === 'toRest') {
    s.state = 'resting';
    if (s.restSpot) { s.sit = !!s.restSpot.sit; s.h = s.restSpot.yaw || 0; }
  } else if (s.state === 'toClean') { s.state = 'cleaning'; s.t = s.task?.kind === 'room' ? 3 : 0.4; }
}

function think(ctx, s, dt, hasRoom) {
  const I = ctx.I, sim = ctx.sim;
  switch (s.state) {
    case 'toWork': {
      const info = I.objInfo.get(s.assignedId);
      if (!info) { s.state = 'idle'; s.assignedId = null; return; }
      const [tx, ty] = info.staffSpots[0];
      const r = goTo(ctx, s, tx + 0.5, ty + 0.5, 'maskStaff');
      if (r === false) { s.state = 'idle'; s.assignedId = null; s.wait = 3; s.unreach = (s.unreach || 0) + 1; }
      return;
    }
    case 'working': {
      if (s.assignedId == null || !I.objInfo.has(s.assignedId)) { s.state = 'idle'; s.assignedId = null; return; }
      s.energy = Math.max(0, s.energy - ENERGY_DRAIN * dt);
      if (s.energy < REST_AT) {
        const relief = sim.staff.some((o) => o !== s && o.role === s.role && o.assignedId == null && available(o) && o.energy > 60);
        if (relief || s.energy < 10) { s.assignedId = null; goRest(ctx, s, hasRoom); }
      }
      return;
    }
    case 'resting': {
      const room = s.restRoom != null && hasRoom ? I.staffRooms.find((r) => r.first === s.restRoom) : null;
      const rate = room ? ENERGY_REST * (room.quality || 1) : ENERGY_REST_POOR;
      s.energy = Math.min(100, s.energy + rate * dt);
      if (s.energy >= 96) { s.state = 'idle'; s.sit = false; }
      return;
    }
    case 'cleaning': {
      s.t -= dt;
      if (s.t > 0) return;
      const task = s.task; s.task = null; s.state = 'idle';
      if (task?.kind === 'litter') { sim.litter = sim.litter.filter((l) => l.id !== task.litterId); ctx.rt.litterDirty = true; }
      if (task?.kind === 'room') sim.roomDirt[task.room] = 0;
      return;
    }
    case 'cleanFail': s.state = 'idle'; return;
    case 'arriving': case 'idle': default: {
      s.state = 'idle';
      s.energy = Math.max(0, s.energy - ENERGY_DRAIN * 0.25 * dt);
      if (s.energy < 45 && hasRoom) { goRest(ctx, s, hasRoom); return; }
      if (s.role === 'janitor' && janitorTask(ctx, s)) return;
      // wander to the staff room when nothing to do (counts as resting)
      if (hasRoom && s.energy < 92 && !s.idleGo) { s.idleGo = true; goRest(ctx, s, hasRoom); return; }
      s.wait = 1 + hash01(s.id + Math.floor(ctx.now)) * 1.5;
      s.idleGo = false;
    }
  }
}

function goRest(ctx, s, hasRoom) {
  s.sit = false;
  if (!hasRoom) { s.state = 'resting'; s.restRoom = null; return; }
  let best = null, bd = 1e9;
  for (const r of ctx.I.staffRooms) { const d = Math.hypot(r.cx - s.x, r.cy - s.z); if (d < bd) { bd = d; best = r; } }
  const spots = best.restSpots;
  const spot = spots.length ? spots[Math.floor(hash01(s.id) * spots.length)] : { x: best.cx, z: best.cy };
  s.restRoom = best.first; s.restSpot = spot;
  s.state = 'toRest';
  const r = goTo(ctx, s, spot.x, spot.z, 'maskStaff');
  if (r === false) { s.state = 'resting'; s.restRoom = null; }
  else if (r === 'wait') s.state = 'idle';
}

function janitorTask(ctx, s) {
  const sim = ctx.sim, I = ctx.I;
  // dirty restrooms first
  let room = null;
  for (const r of I.rooms) {
    if (r.key !== 'restroom') continue;
    if ((sim.roomDirt[r.first] || 0) > 25 && !sim.staff.some((o) => o.task?.room === r.first)) { room = r; break; }
  }
  if (room) {
    s.task = { kind: 'room', room: room.first };
    s.state = 'toClean';
    const r = goTo(ctx, s, room.cx, room.cy, 'maskStaff');
    if (r !== true) { s.task = null; s.state = 'idle'; s.wait = 2; }
    return true;
  }
  let best = null, bd = 1e9;
  for (const l of sim.litter) {
    if (l.claim) continue;
    const d = Math.abs(l.x - s.x) + Math.abs(l.z - s.z);
    if (d < bd) { bd = d; best = l; }
  }
  if (!best) return false;
  s.task = { kind: 'litter', litterId: best.id };
  const r = goTo(ctx, s, best.x, best.z, 'maskStaff');
  if (r === true) { best.claim = s.id; s.state = 'toClean'; return true; }
  if (r === false) { best.claim = -1; } // unreachable: never retry
  s.task = null; s.wait = 1;
  return true;
}
