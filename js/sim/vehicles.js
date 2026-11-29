// Ground service vehicles (stairs, fuel, catering, pushback tug, baggage tug + carts).
// A vehicle executes a list of data-only legs: {x, z, yaw?, wait?, until?, act?}.
import { MAP_SIZE } from '../core/constants.js';
import { VEH_SPEED, OPS } from './config.js';
import { pursue, savePrev, turnToward } from './movement.js';
import { nearestPassable } from './pathfinding.js';
import { standPark } from './infra.js';
import { acPoint, acPose } from './aircraft.js';
import { findIdleStaff, startDriving, stopDriving } from './staff.js';

const N = MAP_SIZE;
const MODELS = { stairs: 'stairs_truck', fuel: 'fuel_truck', catering: 'catering_truck', pushback: 'pushback_tug', tug: 'baggage_tug', bus: 'bus', car: 'car', taxi: 'taxi' };

function poseFor(ctx, fl) {
  const ac = ctx.rt.acById.get(fl.id);
  if (ac && (ac.phase === 'parked' || ac.phase === 'parking')) return acPose(ac);
  const stand = ctx.I.standById.get(fl.standId);
  return stand ? standPark(stand, fl.aircraftClass) : null;
}

/** Where service vehicles come from: vehicle depot near the stand, else just behind the stand. */
export function homeFor(ctx, near) {
  const I = ctx.I;
  let best = null, bd = 1e9;
  for (const d of I.vehDepots) {
    if (!d.apron) continue;
    const dd = near ? Math.hypot(d.apron[0] - near.x, d.apron[1] - near.z) : 0;
    if (dd < bd) { bd = dd; best = { x: d.apron[0] + 0.5, z: d.apron[1] + 0.5, depot: true }; }
  }
  if (best) return best;
  if (near && near.stand) return { x: near.stand.boutX, z: near.stand.boutZ, depot: false };
  return near ? { x: near.x, z: near.z, depot: false } : null;
}

function spawn(ctx, type, at, legs, extra = {}) {
  const v = {
    id: ctx.newId(), type, model: MODELS[type] || type, x: at.x, z: at.z, h: at.yaw ?? 0, spd: 0,
    path: null, pi: 0, legs, li: 0, state: 'plan', t: 0, hid: false, tr: [], ...extra,
  };
  savePrev(v);
  ctx.sim.vehicles.push(v);
  return v;
}

export function requestVehicle(ctx, kind, fl, opts = {}) {
  const I = ctx.I;
  const pose = poseFor(ctx, fl);
  if (!pose) return false;
  const stand = I.standById.get(fl.standId);
  const home = homeFor(ctx, { x: pose.x, z: pose.z, stand });
  if (!home) return false;
  const cls = fl.aircraftClass;
  if (kind === 'stairs') {
    const p = acPoint(pose, cls, 'stairs');
    const v = spawn(ctx, 'stairs', home, [{ x: p.x, z: p.z, yaw: p.yaw, until: 'push' }, { x: home.x, z: home.z, act: 'despawn' }], { fid: fl.id });
    if (!home.depot) { v.x = p.x - Math.sin(p.yaw) * 8; v.z = p.z - Math.cos(p.yaw) * 8; savePrev(v); }
    return v;
  }
  if (kind === 'catering') {
    const p = acPoint(pose, cls, 'catering');
    return spawn(ctx, 'catering', home, [{ x: p.x, z: p.z, yaw: p.yaw, wait: OPS.catering }, { x: home.x, z: home.z, act: 'despawn' }], { fid: fl.id });
  }
  if (kind === 'fuel') {
    const dep = I.fuelDepots.find((d) => d.apron);
    if (!dep) return false;
    const crew = findIdleStaff(ctx, 'ground', dep.apron[0], dep.apron[1]);
    if (!crew) return false;
    const start = { x: dep.apron[0] + 0.5, z: dep.apron[1] + 0.5 };
    const p = acPoint(pose, cls, 'fuel');
    const v = spawn(ctx, 'fuel', start, [{ x: p.x, z: p.z, yaw: p.yaw, wait: OPS.fuelTruck, act: 'fuelDone' }, { x: start.x, z: start.z, act: 'despawn' }], { fid: fl.id, staffId: crew.id });
    startDriving(ctx, crew, v);
    return v;
  }
  if (kind === 'pushback') {
    const ac = ctx.rt.acById.get(fl.id);
    if (!ac) return false;
    const p = acPoint(acPose(ac), cls, 'nose');
    return spawn(ctx, 'pushback', { x: p.x, z: p.z, yaw: p.yaw }, [{ x: home.x, z: home.z, act: 'despawn' }], { fid: fl.id, attach: ac.id, state: 'attached' });
  }
  if (kind === 'tug') {
    // opts: {legs, staff, start}
    const v = spawn(ctx, 'tug', opts.start || home, opts.legs, { fid: fl.id, staffId: opts.staff?.id ?? null, load: 0, carts: 2 });
    if (opts.staff) startDriving(ctx, opts.staff, v);
    return v;
  }
  return false;
}

export function releaseVehicles(ctx, fl, kinds) {
  for (const v of ctx.sim.vehicles) {
    if (v.fid !== fl.id || !kinds.includes(v.type)) continue;
    const leg = v.legs[v.li];
    if (leg && leg.until) { v.li++; v.state = 'plan'; }
  }
}

function legDone(ctx, v, leg) {
  const fl = ctx.rt.flightById.get(v.fid);
  switch (leg.act) {
    case 'fuelDone': if (fl) fl.fuel = 1; break;
    case 'despawn': v.dead = true; break;
    default: if (leg.act) ctx.vehicleAct?.(v, leg, fl); break;
  }
}

export function updateVehicles(ctx, dt) {
  let dead = false;
  for (const v of ctx.sim.vehicles) {
    savePrev(v);
    try { stepVehicle(ctx, v, dt); } catch (e) { console.error('vehicle', e); v.dead = true; }
    if (v.dead) {
      dead = true;
      if (v.staffId != null) stopDriving(ctx, v.staffId, v);
    }
  }
  if (dead) ctx.sim.vehicles = ctx.sim.vehicles.filter((v) => !v.dead);
}

function stepVehicle(ctx, v, dt) {
  if (v.state === 'attached') {
    const ac = ctx.rt.acById.get(v.attach);
    if (ac && ac.phase === 'pushback') {
      const p = acPoint(acPose(ac), ac.cls, 'nose');
      v.x = p.x; v.z = p.z; v.h = p.yaw;
      return;
    }
    v.state = 'plan';
  }
  const leg = v.legs[v.li];
  if (!leg) { v.dead = true; return; }
  if (v.state === 'plan') {
    const I = ctx.I;
    const mk = v.mask || 'maskVeh';
    const mask = I[mk];
    const s = nearestPassable(mask, Math.floor(v.x), Math.floor(v.z), 6);
    const g = nearestPassable(mask, Math.floor(leg.x), Math.floor(leg.z), 6);
    let wp = null;
    if (s && g) wp = ctx.pf.find(mask, s[0], s[1], g[0], g[1], { key: mk, clearance: 0.3, look: mk === 'maskRoad' ? 6 : 16 });
    if (wp === undefined) return;
    if (!wp) { v.x = leg.x; v.z = leg.z; savePrev(v); v.state = 'arrive'; v.t = 0; return; }
    v.path = (mk === 'maskRoad' ? keepRight(wp, 0.45) : wp).concat([leg.x, leg.z]); v.pi = 0; v.state = 'drive';
  }
  if (v.state === 'drive') {
    const done = pursue(v, dt, { vmax: v.vmax || VEH_SPEED, accel: 5, decel: 6, turnR: v.turnR || 1.3, look: 1.8, minTurn: 0.8, arrive: 0.4 });
    trail(v);
    if (done) { v.state = 'arrive'; v.t = 0; v.path = null; }
    return;
  }
  if (v.state === 'arrive') {
    if (leg.yaw != null) v.h = turnToward(v.h, leg.yaw, 2.5 * dt);
    v.t += dt;
    if (leg.act === 'despawn') { legDone(ctx, v, leg); return; }
    if (leg.until === 'push') {
      const fl = ctx.rt.flightById.get(v.fid);
      if (fl && (fl.status === 'atStand' || fl.status === 'boarding')) return;
      v.li++; v.state = 'plan'; return;
    }
    if (v.t >= (leg.wait || 0)) { legDone(ctx, v, leg); if (!v.dead) { v.li++; v.state = 'plan'; } }
  }
}

function trail(v) {
  const tr = v.tr;
  const n = tr.length;
  if (n < 2 || Math.hypot(tr[n - 2] - v.x, tr[n - 1] - v.z) > 0.35) {
    tr.push(Math.round(v.x * 100) / 100, Math.round(v.z * 100) / 100);
    if (tr.length > 24) tr.splice(0, 2);
  }
}

/** Positions of carts behind a tug along its trail: [[x,z,h], ...]. */
export function cartPoses(v, count = 2, spacing = 1.15) {
  const out = [];
  const tr = v.tr || [];
  let px = v.x, pz = v.z, acc = 0, want = spacing;
  for (let i = tr.length - 2; i >= 0 && out.length < count; i -= 2) {
    const qx = tr[i], qz = tr[i + 1];
    const seg = Math.hypot(qx - px, qz - pz);
    while (seg > 1e-4 && acc + seg >= want && out.length < count) {
      const t = (want - acc) / seg;
      out.push([px + (qx - px) * t, pz + (qz - pz) * t, Math.atan2(px - qx, pz - qz)]);
      want += spacing;
    }
    acc += seg; px = qx; pz = qz;
  }
  while (out.length < count) {
    const k = out.length + 1;
    out.push([v.x - Math.sin(v.h) * spacing * k, v.z - Math.cos(v.h) * spacing * k, v.h]);
  }
  return out;
}

/** Offset a path to the right of travel (right-hand traffic on 2-lane roads). */
function keepRight(wp, d) {
  const n = wp.length >> 1;
  if (n < 2) return wp;
  const out = new Array(wp.length);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = wp[2 * b] - wp[2 * a], dz = wp[2 * b + 1] - wp[2 * a + 1];
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    // right of heading (dx,dz) is (-dz, dx)
    out[2 * i] = wp[2 * i] - dz * d; out[2 * i + 1] = wp[2 * i + 1] + dx * d;
  }
  return out;
}

// ----------------------------------------------------------------- landside traffic via gateways
const CAR_COLORS = ['#c9c9c9', '#2b2f36', '#f2f2f2', '#7a1f1f', '#1f3f7a', '#5a6068', '#2f5a3a', '#b08a3a', '#8a8f96', '#3a2a5a'];
export const LANDSIDE_CAP = 140;
const LS_SPEED = { car: 9, taxi: 9, bus: 7 };

function pickGateway(ctx) {
  const gws = ctx.I.connectedGateways;
  if (!gws.length) return null;
  let tot = 0; for (const g of gws) tot += g.main ? 3 : 1;
  let r = ctx.rand() * tot;
  for (const g of gws) { r -= g.main ? 3 : 1; if (r <= 0) return g; }
  return gws[0];
}

export function landsideCount(ctx) {
  let n = 0;
  for (const v of ctx.sim.vehicles) if (v.type === 'car' || v.type === 'taxi' || v.type === 'bus') n++;
  return n;
}

/**
 * Send a road vehicle from a gateway to a spawn point (curb / parking tile) and back out.
 * payload: { cargo: [{fid}] departing passengers, staff: [ids], pickup: [paxIds], park: minutes }
 * Returns the vehicle or null (no connected gateway / traffic cap).
 */
export function dispatchLandside(ctx, type, spawn, payload = {}) {
  const gw = pickGateway(ctx);
  if (!gw || landsideCount(ctx) >= LANDSIDE_CAP) return null;
  const curb = { x: spawn.cx + 0.5, z: spawn.cy + 0.5 };
  const legs = [{ x: curb.x, z: curb.z, wait: type === 'bus' ? 1.2 : 0.5, act: 'drop' }];
  if (payload.park) legs.push({ x: curb.x, z: curb.z, wait: payload.park });
  legs.push({ x: gw.outX, z: gw.outZ, act: 'despawn' });
  const v = spawn_(ctx, type, { x: gw.inX, z: gw.inZ, yaw: Math.atan2(gw.dir[0], gw.dir[1]) }, legs, {
    mask: 'maskRoad', vmax: LS_SPEED[type], turnR: type === 'bus' ? 2.2 : 1.4,
    spawnRef: { objId: spawn.objId ?? null, tx: spawn.tx, ty: spawn.ty, cx: spawn.cx, cy: spawn.cy, type: spawn.type },
    cargo: payload.cargo || [], staff: payload.staff || [], pickup: payload.pickup || [],
    tint: type === 'car' ? CAR_COLORS[Math.floor(ctx.rand() * CAR_COLORS.length)] : null,
  });
  return v;
}

/** A vehicle that starts at a curb/parking tile and drives out (pax leaving by car/taxi). */
export function departLandside(ctx, type, spawn, payload = {}) {
  const gws = ctx.I.connectedGateways;
  if (!gws.length || landsideCount(ctx) >= LANDSIDE_CAP) return null;
  const gw = pickGateway(ctx);
  const at = { x: spawn.cx + 0.5, z: spawn.cy + 0.5 };
  return spawn_(ctx, type, at, [{ x: at.x, z: at.z, wait: 0.4, act: 'drop' }, { x: gw.outX, z: gw.outZ, act: 'despawn' }], {
    mask: 'maskRoad', vmax: LS_SPEED[type], turnR: 1.4,
    spawnRef: { objId: spawn.objId ?? null, tx: spawn.tx, ty: spawn.ty, cx: spawn.cx, cy: spawn.cy, type: spawn.type },
    cargo: [], staff: [], pickup: payload.pickup || [],
    tint: type === 'car' ? CAR_COLORS[Math.floor(ctx.rand() * CAR_COLORS.length)] : null,
  });
}
const spawn_ = (ctx, type, at, legs, extra) => spawn(ctx, type, at, legs, extra);
