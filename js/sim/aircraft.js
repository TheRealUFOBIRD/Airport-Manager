// Aircraft entities: approach -> rollout -> taxi -> parked -> pushback -> taxi -> lineup -> takeoff -> climb.
// State lives in sim.aircraft (plain JSON). id === flight id.
import { AIRCRAFT_CLASSES, MAP_SIZE } from '../core/constants.js';
import { AC } from './config.js';
import { runwayAxis, runwaysFor, standPark, onRunwayRect } from './infra.js';
import { pursue, savePrev, wrapAngle, turnToward } from './movement.js';
import { onTouchdown, onParked, onDeparted, cancelFlight, setStatus } from './flights.js';
import { releaseVehicles, requestVehicle } from './vehicles.js';

const N = MAP_SIZE;
// Model anchors (models agent): pax door on the model's -X side, cargo on +X. With nose +Z, model -X is
// the "r" side of acPoint below (r = (-fz, fx)), so door offsets are positive r, service side negative r.
const HALF_W = { S: 0.7, M: 1.0, L: 1.5 };
const DOOR_Z = { S: 3.6, M: 5.65, L: 8.95 };

/** Points around a parked/posed aircraft. pose {x,z,yaw}. */
export function acPoint(pose, cls, kind) {
  const L = AIRCRAFT_CLASSES[cls].length, span = AIRCRAFT_CLASSES[cls].span, hw = HALF_W[cls], dz = DOOR_Z[cls];
  const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
  const rx = -fz, rz = fx; // model -X side
  const P = (f, r) => ({ x: pose.x + fx * f + rx * r, z: pose.z + fz * f + rz * r });
  switch (kind) {
    case 'door': return P(dz, hw + 0.1);
    case 'stairs': { const p = P(dz, hw + 1.5); p.yaw = pose.yaw - Math.PI / 2; return p; }
    case 'stairsFoot': return P(dz, hw + 2.7);
    case 'cargo': { const p = P(-L * 0.14, -(hw + 1.4)); p.yaw = pose.yaw - Math.PI / 2; return p; }
    case 'cargoFwd': { const p = P(L * 0.1, -(hw + 1.4)); p.yaw = pose.yaw - Math.PI / 2; return p; }
    case 'fuel': { const p = P(-L * 0.04, -span * 0.27); p.yaw = pose.yaw + Math.PI; return p; }
    case 'catering': { const p = P(-L * 0.36, hw + 1.6); p.yaw = pose.yaw - Math.PI / 2; return p; }
    case 'nose': { const p = P(L / 2 + 1.3, 0); p.yaw = pose.yaw + Math.PI; return p; }
    default: return P(0, 0);
  }
}

export function acPose(ac) { return { x: ac.x, z: ac.z, yaw: ac.h }; }

function rwById(ctx, id) { return ctx.rt.rwById.get(id) || null; }

// ----------------------------------------------------------------- runway locks
function arrivalsSoon(ctx, rw, exceptId) {
  for (const o of ctx.sim.aircraft) {
    if (o.id === exceptId || o.rwId !== rw.id || o.phase !== 'approach') continue;
    const dtd = (o.tdx - o.x) * o.ux + (o.tdz - o.z) * o.uz;
    if (dtd / Math.max(1, o.spd) < 4.2) return true;
  }
  return false;
}
function tryLock(ctx, rw, ac) {
  const holder = ctx.rt.rwLock.get(rw.id);
  if (holder != null && holder !== ac.id) {
    if (!ctx.rt.acById.has(holder)) ctx.rt.rwLock.delete(rw.id); // stale
    else return false;
  }
  if (holder === ac.id) return true;
  if (ac.phase !== 'approach' && arrivalsSoon(ctx, rw, ac.id)) return false;
  ctx.rt.rwLock.set(rw.id, ac.id);
  if (!ac.locks.includes(rw.id)) ac.locks.push(rw.id);
  return true;
}
function unlock(ctx, ac, rwId) {
  if (ctx.rt.rwLock.get(rwId) === ac.id) ctx.rt.rwLock.delete(rwId);
  ac.locks = ac.locks.filter((r) => r !== rwId);
}
export function unlockAll(ctx, ac) { for (const r of ac.locks.slice()) unlock(ctx, ac, r); }

// ----------------------------------------------------------------- spawn
export function spawnAircraft(ctx, fl) {
  const I = ctx.I;
  const stand = I.standById.get(fl.standId);
  const rwi = runwaysFor(I, fl.aircraftClass, stand)[0];
  if (!rwi) return false;
  const rw = rwi.rw;
  // spacing: no other arrival close on this runway
  for (const o of ctx.sim.aircraft) {
    if (o.rwId === rw.id && o.phase === 'approach') {
      const dtd = (o.tdx - o.x) * o.ux + (o.tdz - o.z) * o.uz;
      if (dtd > AC.approachDist - 100) return false;
    }
  }
  const dir = ctx.sim.wind & 1;
  const ax = runwayAxis(rw, dir);
  const tdx = ax.sx + ax.ux * 6, tdz = ax.sz + ax.uz * 6;
  const D = AC.approachDist;
  const airline = ctx.sim.airlines.find((a) => a.id === fl.airlineId);
  const ac = {
    id: fl.id, cls: fl.aircraftClass, model: AIRCRAFT_CLASSES[fl.aircraftClass].model,
    tint: airline?.color || '#ffffff', tint2: airline?.color2 || '#ffffff',
    phase: 'approach', x: tdx - ax.ux * D, z: tdz - ax.uz * D, y: D * AC.glide, h: Math.atan2(ax.ux, ax.uz), pitch: 0.03,
    spd: AC.approachSpeed, rwId: rw.id, dir, ux: ax.ux, uz: ax.uz, tdx, tdz,
    path: null, pi: 0, target: null, locks: [], t: 0, standId: fl.standId, blockedT: 0, blockedBy: null, gear: 1, hid: false, roll: 0,
  };
  savePrev(ac);
  ctx.sim.aircraft.push(ac);
  ctx.rt.acById.set(ac.id, ac);
  return true;
}

function removeAircraft(ctx, ac) {
  unlockAll(ctx, ac);
  ac.dead = true;
  ctx.rt.acById.delete(ac.id);
}

// ----------------------------------------------------------------- planning
function planTaxiIn(ctx, ac) {
  const I = ctx.I;
  const stand = I.standById.get(ac.standId);
  if (!stand) return null;
  const wp = ctx.pf.find(I.maskTaxi, Math.floor(ac.x), Math.floor(ac.z), Math.floor(stand.binX), Math.floor(stand.binZ),
    { key: 'taxiS' + stand.id, alt: I.maskTaxiAll, rect: stand.rect, clearance: 0.45, look: 24 });
  if (!wp) return wp;
  const park = standPark(stand, ac.cls);
  return wp.concat([stand.binX + stand.fx * 0.5, stand.binZ + stand.fy * 0.5, park.x, park.z]);
}

function lineupPoint(ctx, ac) {
  const rw = rwById(ctx, ac.rwId);
  if (!rw) return null;
  const ax = runwayAxis(rw, ctx.sim.wind & 1);
  ac.dir = ctx.sim.wind & 1; ac.ux = ax.ux; ac.uz = ax.uz;
  const off = Math.min(AIRCRAFT_CLASSES[ac.cls].length * 0.5 + 1, 10);
  return { x: ax.sx + ax.ux * off, z: ax.sz + ax.uz * off, yaw: Math.atan2(ax.ux, ax.uz) };
}

function planTaxiOut(ctx, ac, fromX, fromZ) {
  const I = ctx.I;
  const stand = I.standById.get(ac.standId);
  const lp = lineupPoint(ctx, ac);
  if (!lp) return null;
  const rect = stand ? stand.rect : null;
  const wp = ctx.pf.find(I.maskTaxi, Math.floor(fromX), Math.floor(fromZ), Math.floor(lp.x), Math.floor(lp.z),
    { key: 'taxiO' + (stand ? stand.id : 0), alt: I.maskTaxiAll, rect, clearance: 0.45, look: 24 });
  if (!wp) return wp;
  return wp.concat([lp.x, lp.z]);
}

export function startPushback(ctx, ac, fl) {
  const I = ctx.I;
  const stand = I.standById.get(ac.standId);
  releaseVehicles(ctx, fl, ['stairs', 'catering']);
  ac.phase = 'pushback'; ac.t = 0; ac.spd = 0;
  const L = AIRCRAFT_CLASSES[ac.cls].length;
  const fx = Math.sin(ac.h), fz = Math.cos(ac.h);
  let ex, ez;
  if (stand) {
    const k = Math.floor(stand.boutZ) * N + Math.floor(stand.boutX);
    if (I.maskTaxiAll[k]) { ex = stand.boutX; ez = stand.boutZ; } else { ex = stand.binX; ez = stand.binZ; }
  } else { ex = ac.x - fx * L * 0.6; ez = ac.z - fz * L * 0.6; }
  // direction the taxi-out path leaves in
  let path = planTaxiOut(ctx, ac, ex, ez);
  let dx = -fx, dz = -fz;
  if (path && path.length >= 4) {
    for (let i = 2; i < path.length; i += 2) {
      const vx = path[i] - ex, vz = path[i + 1] - ez, d = Math.hypot(vx, vz);
      if (d >= 3) { dx = vx / d; dz = vz / d; break; }
    }
  }
  if (dx * -fx + dz * -fz > 0.7) { dx = -fz; dz = fx; } // path leads straight away: swing sideways
  let x2 = ex - dx * L * 0.45, z2 = ez - dz * L * 0.45;
  const k2 = Math.floor(z2) * N + Math.floor(x2);
  if (!(x2 >= 0 && z2 >= 0 && x2 < N && z2 < N && I.maskTaxiAll[k2])) { x2 = ex; z2 = ez; }
  else {
    const p2 = planTaxiOut(ctx, ac, x2, z2);
    if (p2) path = p2;
  }
  const arc = Math.hypot(ex - ac.x, ez - ac.z) + Math.hypot(x2 - ex, z2 - ez);
  ac.pb = { x0: ac.x, z0: ac.z, x1: ex, z1: ez, x2, z2, dur: Math.max(1.5, arc / AC.pushSpeed), t: 0, h0: ac.h };
  ac.path = path || null; ac.pi = 0; ac.target = 'runway';
  ac.pushPlanned = !!path;
  requestVehicle(ctx, 'pushback', fl);
}

// ----------------------------------------------------------------- per tick
export function updateAircraft(ctx, dt) {
  const sim = ctx.sim;
  let dead = false;
  for (const ac of sim.aircraft) {
    savePrev(ac);
    const fl = ctx.rt.flightById.get(ac.id);
    if (!fl) { removeAircraft(ctx, ac); dead = true; continue; }
    try { step(ctx, ac, fl, dt); } catch (e) { console.error('aircraft step', e); removeAircraft(ctx, ac); }
    if (ac.dead) dead = true;
  }
  if (dead) sim.aircraft = sim.aircraft.filter((a) => !a.dead);
}

function step(ctx, ac, fl, dt) {
  const I = ctx.I;
  const L = AIRCRAFT_CLASSES[ac.cls].length;
  switch (ac.phase) {
    case 'approach': {
      const rw = rwById(ctx, ac.rwId);
      if (!rw) { removeAircraft(ctx, ac); cancelFlight(ctx, fl, `${fl.code} diverted: runway closed.`); return; }
      const dtd = (ac.tdx - ac.x) * ac.ux + (ac.tdz - ac.z) * ac.uz;
      const target = dtd > 40 ? AC.approachSpeed : AC.touchdownSpeed + (AC.approachSpeed - AC.touchdownSpeed) * Math.max(0, dtd) / 40;
      ac.spd += Math.max(-6 * dt, Math.min(6 * dt, target - ac.spd));
      ac.x += ac.ux * ac.spd * dt; ac.z += ac.uz * ac.spd * dt;
      const F = AC.flare;
      if (dtd > F) { ac.y = dtd * AC.glide; ac.pitch = 0.035; }
      else { const r = Math.max(0, dtd) / F; ac.y = F * AC.glide * Math.pow(r, 1.7); ac.pitch = 0.035 + 0.09 * (1 - r); }
      if (dtd < 32 && !ac.locks.includes(rw.id)) {
        if (!tryLock(ctx, rw, ac)) {
          if (dtd > 9) ac.spd = Math.max(15, ac.spd - 10 * dt); // slow down and hope the runway clears
          else { ac.phase = 'goaround'; ctx.notify(`${fl.code} going around: runway occupied.`, 'warn'); return; }
        }
      }
      if (dtd <= 0) {
        ac.y = 0; ac.phase = 'rollout'; ac.roll = 0;
        onTouchdown(ctx, fl);
      }
      return;
    }
    case 'rollout': {
      const rd = AC.rollout[ac.cls];
      const dec = (AC.touchdownSpeed ** 2 - AC.exitSpeed ** 2) / (2 * rd);
      ac.spd = Math.max(AC.exitSpeed, ac.spd - dec * dt);
      ac.pitch = Math.max(0, ac.pitch - 0.25 * dt);
      const rw = rwById(ctx, ac.rwId);
      // don't roll off the runway end while waiting for a path
      const endD = rw ? (() => { const ax = runwayAxis(rw, ac.dir); return (ax.ex - ac.x) * ac.ux + (ax.ez - ac.z) * ac.uz; })() : 99;
      if (endD < L * 0.5 + 2) ac.spd = Math.max(0, ac.spd - 20 * dt);
      ac.x += ac.ux * ac.spd * dt; ac.z += ac.uz * ac.spd * dt; ac.roll += ac.spd * dt;
      if (ac.spd <= AC.exitSpeed + 0.01 || endD < L * 0.5 + 2) {
        const wp = planTaxiIn(ctx, ac);
        if (wp === undefined) return;
        if (wp === null) { teleportPark(ctx, ac, fl); return; }
        ac.path = wp; ac.pi = 0; ac.target = 'stand'; ac.phase = 'taxi';
        setStatus(ctx, fl, 'taxiIn');
      }
      return;
    }
    case 'taxi': taxi(ctx, ac, fl, dt, L); return;
    case 'parking': {
      const stand = I.standById.get(ac.standId);
      const yaw = stand ? stand.yaw : ac.h;
      ac.h = turnToward(ac.h, yaw, 0.9 * dt);
      if (Math.abs(wrapAngle(yaw - ac.h)) < 0.01) { ac.phase = 'parked'; onParked(ctx, fl); }
      return;
    }
    case 'parked': return;
    case 'pushback': {
      const pb = ac.pb;
      pb.t = Math.min(1, pb.t + dt / pb.dur);
      const t = pb.t, u = 1 - t;
      ac.x = u * u * pb.x0 + 2 * u * t * pb.x1 + t * t * pb.x2;
      ac.z = u * u * pb.z0 + 2 * u * t * pb.z1 + t * t * pb.z2;
      const tx = 2 * u * (pb.x1 - pb.x0) + 2 * t * (pb.x2 - pb.x1), tz = 2 * u * (pb.z1 - pb.z0) + 2 * t * (pb.z2 - pb.z1);
      if (Math.hypot(tx, tz) > 0.05) ac.h = turnToward(ac.h, Math.atan2(-tx, -tz), 1.2 * dt);
      ac.spd = -AC.pushSpeed;
      if (t >= 1) {
        ac.spd = 0;
        if (!ac.path) {
          const p = planTaxiOut(ctx, ac, ac.x, ac.z);
          if (p === undefined) return;
          if (p === null) { teleportLineup(ctx, ac, fl); return; }
          ac.path = p;
        }
        ac.pi = 0; ac.phase = 'taxi'; ac.target = 'runway'; ac.t = 0;
        setStatus(ctx, fl, 'taxiOut');
      }
      return;
    }
    case 'lineup': {
      const lp = lineupPoint(ctx, ac);
      if (!lp) { ac.phase = 'takeoff'; ac.roll = 0; return; }
      const rw = rwById(ctx, ac.rwId);
      if (rw && !tryLock(ctx, rw, ac)) { ac.spd = 0; return; }
      ac.h = turnToward(ac.h, lp.yaw, 1.0 * dt);
      ac.x += (lp.x - ac.x) * Math.min(1, dt * 2); ac.z += (lp.z - ac.z) * Math.min(1, dt * 2);
      if (Math.abs(wrapAngle(lp.yaw - ac.h)) < 0.02) {
        ac.phase = 'takeoff'; ac.roll = 0; ac.spd = 0; ac.h = lp.yaw;
        setStatus(ctx, fl, 'takeoff');
      }
      return;
    }
    case 'takeoff': {
      const rd = AC.rotateDist[ac.cls];
      const a = AC.rotateSpeed ** 2 / (2 * rd);
      ac.spd = Math.min(AC.rotateSpeed * 1.4, ac.spd + a * dt);
      const fx = Math.sin(ac.h), fz = Math.cos(ac.h);
      ac.x += fx * ac.spd * dt; ac.z += fz * ac.spd * dt; ac.roll += ac.spd * dt;
      if (ac.roll > rd) {
        ac.pitch = Math.min(0.17, ac.pitch + 0.5 * dt);
        ac.y += ac.spd * Math.sin(AC.climbAngle) * dt * Math.min(1, (ac.roll - rd) / 8);
        if (ac.y > 2) ac.gear = 0;
      }
      if (ac.y > 4) unlockAll(ctx, ac);
      if (ac.y > AC.despawnAlt || Math.hypot(ac.x - N / 2, ac.z - N / 2) > N * 1.4) {
        removeAircraft(ctx, ac);
        onDeparted(ctx, fl);
      }
      return;
    }
    case 'goaround': {
      unlockAll(ctx, ac);
      ac.spd = Math.min(AC.approachSpeed * 1.2, ac.spd + 5 * dt);
      ac.x += ac.ux * ac.spd * dt; ac.z += ac.uz * ac.spd * dt;
      ac.y += ac.spd * 0.14 * dt; ac.pitch = Math.min(0.15, ac.pitch + 0.3 * dt);
      if (ac.y > 22) { ac.phase = 'holding'; ac.t = 4; ac.hid = true; }
      return;
    }
    case 'holding': {
      ac.t -= dt;
      if (ac.t > 0) return;
      const rw = rwById(ctx, ac.rwId);
      if (!rw) { removeAircraft(ctx, ac); cancelFlight(ctx, fl, `${fl.code} diverted: runway closed.`); return; }
      const ax = runwayAxis(rw, ctx.sim.wind & 1);
      ac.ux = ax.ux; ac.uz = ax.uz; ac.dir = ctx.sim.wind & 1;
      ac.tdx = ax.sx + ax.ux * 6; ac.tdz = ax.sz + ax.uz * 6;
      ac.x = ac.tdx - ax.ux * AC.approachDist; ac.z = ac.tdz - ax.uz * AC.approachDist; ac.y = AC.approachDist * AC.glide;
      ac.h = Math.atan2(ax.ux, ax.uz); ac.spd = AC.approachSpeed; ac.pitch = 0.03; ac.hid = false; ac.gear = 1;
      ac.phase = 'approach'; savePrev(ac);
      return;
    }
    default: return;
  }
}

function aheadOnRunway(ctx, ac, L) {
  // sample along the path ahead; return the first runway the nose would enter that we don't hold
  const wp = ac.path; const n = wp.length >> 1;
  const D = L / 2 + 3.5;
  let px = ac.x, pz = ac.z, acc = 0;
  for (let j = ac.pi; j < n && acc < D; j++) {
    const qx = wp[2 * j], qz = wp[2 * j + 1];
    const seg = Math.hypot(qx - px, qz - pz);
    const steps = Math.max(1, Math.ceil(seg));
    for (let s = 1; s <= steps && acc < D; s++) {
      const x = px + (qx - px) * s / steps, z = pz + (qz - pz) * s / steps;
      acc += seg / steps;
      for (const rw of ctx.I.runways) {
        if (ac.locks.includes(rw.id)) continue;
        if (onRunwayRect(rw, x, z, 0)) return rw;
      }
    }
    px = qx; pz = qz;
  }
  return null;
}

function taxi(ctx, ac, fl, dt, L) {
  // runway crossing / entry clearance
  const rw = aheadOnRunway(ctx, ac, L);
  let limit = null;
  if (rw && !tryLock(ctx, rw, ac)) limit = 0;
  // simple conflict avoidance
  const fx = Math.sin(ac.h), fz = Math.cos(ac.h);
  ac.blockedBy = null;
  if (ac.blockedT < 5) {
    for (const o of ctx.sim.aircraft) {
      if (o === ac || o.dead || o.y > 1 || o.phase === 'parked' || o.phase === 'holding' || o.phase === 'approach') continue;
      const dx = o.x - ac.x, dz = o.z - ac.z;
      const along = dx * fx + dz * fz;
      if (along <= 0) continue;
      const lat = Math.abs(dx * fz - dz * fx);
      const Lo = AIRCRAFT_CLASSES[o.cls].length;
      if (along < (L + Lo) * 0.42 + 2.5 && lat < 4) {
        if (o.blockedBy === ac.id && ac.id < o.id) continue; // deadlock: lower id goes
        ac.blockedBy = o.id; limit = 0; break;
      }
    }
  }
  if (limit === 0) ac.blockedT += dt; else ac.blockedT = Math.max(0, ac.blockedT - dt * 0.5);
  if (ac.blockedT >= 5 && limit === 0 && !rw) limit = null; // ghost through after a long jam
  if (ac.blockedT > 8) ac.blockedT = 0;
  const done = pursue(ac, dt, { vmax: AC.taxiSpeed, accel: 3, decel: 4, turnR: AC.taxiTurnRadius, look: 2.6, minTurn: 0.3, limit, arrive: 0.5 });
  // release runways we have left
  for (const id of ac.locks.slice()) {
    const r = ctx.rt.rwById.get(id);
    if (!r) { unlock(ctx, ac, id); continue; }
    const nose = onRunwayRect(r, ac.x + fx * L / 2, ac.z + fz * L / 2, 0.5);
    const tail = onRunwayRect(r, ac.x - fx * L / 2, ac.z - fz * L / 2, 0.5);
    const mid = onRunwayRect(r, ac.x, ac.z, 0.5);
    const isDepRunway = ac.target === 'runway' && id === ac.rwId;
    if (!nose && !tail && !mid && !isDepRunway) unlock(ctx, ac, id);
  }
  if (!done) return;
  ac.path = null;
  if (ac.target === 'stand') { ac.phase = 'parking'; }
  else { ac.phase = 'lineup'; }
}

function teleportPark(ctx, ac, fl) {
  const stand = ctx.I.standById.get(ac.standId);
  if (!stand) { removeAircraft(ctx, ac); cancelFlight(ctx, fl, `${fl.code} cancelled: stand unavailable.`); return; }
  const p = standPark(stand, ac.cls);
  unlockAll(ctx, ac);
  ac.x = p.x; ac.z = p.z; ac.h = p.yaw; ac.y = 0; ac.pitch = 0; ac.spd = 0; savePrev(ac);
  ac.phase = 'parked';
  ctx.notify(`${fl.code}: no taxi route to ${stand.name} — towed there. Connect it to the runway with taxiway/apron.`, 'warn', Math.floor(p.x), Math.floor(p.z));
  onParked(ctx, fl);
}

function teleportLineup(ctx, ac, fl) {
  const lp = lineupPoint(ctx, ac);
  if (!lp) { removeAircraft(ctx, ac); onDeparted(ctx, fl); return; }
  ac.x = lp.x; ac.z = lp.z; ac.h = lp.yaw; savePrev(ac);
  ac.phase = 'lineup';
  setStatus(ctx, fl, 'taxiOut');
}

export function rebuildLocks(ctx) {
  ctx.rt.rwLock.clear();
  for (const ac of ctx.sim.aircraft) for (const id of ac.locks || []) ctx.rt.rwLock.set(id, ac.id);
}
