// Baggage: bags on conveyor chains -> sorter -> tug trips to aircraft; arrival bags -> baggage claim.
import { MAP_SIZE } from '../core/constants.js';
import { DIRS } from '../core/geometry.js';
import { OPS } from './config.js';
import { acPoint, acPose } from './aircraft.js';
import { requestVehicle, homeFor } from './vehicles.js';
import { findIdleStaff, staffCount } from './staff.js';
import { isLive } from './flights.js';

const N = MAP_SIZE;
const BELT_SPEED = 2.2;

export function createBag(ctx, desk, fl) {
  const I = ctx.I;
  const b = { id: ctx.newId(), fid: fl.id, st: 'belt', x: desk.cx, z: desk.cz, tile: -1, sorterId: null, t: 0, stuck: 0 };
  if (desk.feed && desk.sorterId != null) {
    b.tile = desk.feed[1] * N + desk.feed[0];
    b.sorterId = desk.sorterId;
    b.x = (desk.cx + desk.feed[0] + 0.5) / 2; b.z = (desk.cz + desk.feed[1] + 0.5) / 2;
  } else if (I.sorters.length) {
    b.st = 'manual'; b.t = 6; b.sorterId = nearestSorter(I, desk.cx, desk.cz)?.id ?? null;
  } else { b.st = 'direct'; b.t = 10; }
  b.px = b.x; b.pz = b.z;
  ctx.sim.bags.push(b);
  return b;
}

function nearestSorter(I, x, z) {
  let best = null, bd = 1e9;
  for (const s of I.sorters) { const d = Math.hypot(s.cx - x, s.cz - z); if (d < bd) { bd = d; best = s; } }
  return best;
}

export function updateBags(ctx, dt) {
  const sim = ctx.sim, I = ctx.I, rt = ctx.rt, og = ctx.game.state.world.objGrid;
  const occ = rt.beltOcc;
  occ.fill(0);
  for (const b of sim.bags) if (b.st === 'belt' && b.tile >= 0) occ[b.tile]++;
  const sorterLoad = rt.sorterLoad; sorterLoad.clear();
  let dead = false;
  for (const b of sim.bags) {
    b.px = b.x; b.pz = b.z;
    if (b.st === 'belt') {
      const cx = (b.tile % N) + 0.5, cz = ((b.tile / N) | 0) + 0.5;
      const dx = cx - b.x, dz = cz - b.z, d = Math.hypot(dx, dz);
      const step = BELT_SPEED * dt;
      if (d > step) { b.x += dx / d * step; b.z += dz / d * step; continue; }
      b.x = cx; b.z = cz;
      const info = I.objInfo.get(og[b.tile]);
      if (!info || (info.fn !== 'conveyor' && info.fn !== 'sorter')) { toManual(I, b); continue; }
      if (info.fn === 'sorter') { b.st = 'sorter'; b.sorterId = info.id; continue; }
      const [fx, fy] = DIRS[info.rot];
      const nx = (b.tile % N) + fx, ny = ((b.tile / N) | 0) + fy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) { toManual(I, b); continue; }
      const nk = ny * N + nx;
      const ninfo = I.objInfo.get(og[nk]);
      if (ninfo && ninfo.fn === 'sorter') { b.st = 'sorter'; b.sorterId = ninfo.id; continue; }
      if (ninfo && ninfo.fn === 'conveyor' && occ[nk] < 2) { occ[b.tile]--; occ[nk]++; b.tile = nk; b.stuck = 0; continue; }
      b.stuck += dt;
      if (b.stuck > 8) toManual(I, b);
    } else if (b.st === 'manual') {
      b.t -= dt;
      if (b.t <= 0) {
        if (b.sorterId != null && I.objInfo.has(b.sorterId)) b.st = 'sorter';
        else { const s = nearestSorter(I, b.x, b.z); if (s) { b.sorterId = s.id; b.st = 'sorter'; } else { b.st = 'direct'; b.t = 4; } }
      }
    } else if (b.st === 'direct') {
      b.t -= dt;
      if (b.t <= 0) { sorted(ctx, b); b.dead = true; dead = true; }
    } else if (b.st === 'sorter') {
      if (!I.objInfo.has(b.sorterId)) { b.st = 'manual'; b.t = 3; b.sorterId = null; continue; }
      sorterLoad.set(b.sorterId, (sorterLoad.get(b.sorterId) || 0) + 1);
    }
  }
  // sorters process their queues
  for (const [sid, n] of sorterLoad) {
    const staffed = rt.staffAt.get(sid);
    const eff = staffed ? staffed.eff : 0.25;
    const rate = 5 * eff * (sim.unlocks.autobaggage ? 2 : 1);
    let acc = (rt.sorterAcc.get(sid) || 0) + rate * dt;
    let k = Math.min(n, Math.floor(acc));
    acc -= k;
    rt.sorterAcc.set(sid, Math.min(acc, 3));
    if (!k) continue;
    for (const b of sim.bags) {
      if (k <= 0) break;
      if (b.st === 'sorter' && b.sorterId === sid && !b.dead) { sorted(ctx, b); b.dead = true; dead = true; k--; }
    }
    rt.objStat(sid).served += Math.min(n, Math.floor(rate * dt + 0.5));
  }
  if (dead) sim.bags = sim.bags.filter((b) => !b.dead);
  // claim belts content (for views/inspect)
  rt.claimBags.clear();
  for (const f of sim.flights) {
    // aircraft already gone but arrival bags still pending: ground staff bring them in manually
    if (f.parkedAt != null && f.status !== 'atStand' && f.status !== 'boarding' && f.arrBags > f.arrBagsDelivered + f.arrBagsInTransit) {
      f.arrAcc = (f.arrAcc || 0) + dt * 3;
      while (f.arrAcc >= 1 && f.arrBagsDelivered < f.arrBags) { f.arrAcc -= 1; f.arrBagsDelivered++; }
    }
    if (f.claimId == null) continue;
    const n = f.arrBagsDelivered - f.arrBagsTaken;
    if (n > 0) rt.claimBags.set(f.claimId, (rt.claimBags.get(f.claimId) || 0) + n);
  }
}

function toManual(I, b) { b.st = 'manual'; b.t = 5; b.stuck = 0; b.tile = -1; if (b.sorterId == null) b.sorterId = nearestSorter(I, b.x, b.z)?.id ?? null; }

function sorted(ctx, b) {
  const fl = ctx.rt.flightById.get(b.fid);
  if (fl && isLive(fl)) fl.bagsSorted++;
  else ctx.sim.stats.bagsLost = (ctx.sim.stats.bagsLost || 0) + 1;
}

// ----------------------------------------------------------------- per-flight at stand
function tugCount(ctx, fl, kind) {
  let n = 0;
  for (const v of ctx.sim.vehicles) if (v.type === 'tug' && v.fid === fl.id && v.kind === kind) n++;
  return n;
}

export function chooseClaim(ctx, fl) {
  const stand = ctx.I.standById.get(fl.standId);
  let best = null, bd = 1e9;
  for (const c of ctx.I.claims) {
    const d = stand ? Math.hypot(c.cx - stand.cx, c.cz - stand.cz) : 0;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

export function flightBaggage(ctx, fl, dt) {
  const I = ctx.I, now = ctx.now;
  const ac = ctx.rt.acById.get(fl.id);
  if (!ac) return;
  const pose = acPose(ac);
  const t = now - fl.parkedAt;
  const handlers = staffCount(ctx, 'baggage');
  const cap = OPS.tugCapacity;
  // ---- departing bags
  const need = fl.bagsSorted - fl.bagsLoaded - fl.bagsInTransit;
  if (need > 0) {
    const sorter = I.sorters.find((s) => s.apron) || null;
    const canTug = sorter && handlers > 0;
    if (canTug) {
      if (tugCount(ctx, fl, 'dep') < (need > cap ? 2 : 1)) {
        const h = findIdleStaff(ctx, 'baggage', sorter.apron[0], sorter.apron[1]);
        if (h) {
          const cargo = acPoint(pose, fl.aircraftClass, 'cargo');
          const home = homeFor(ctx, { x: sorter.apron[0] + 0.5, z: sorter.apron[1] + 0.5 });
          const v = requestVehicle(ctx, 'tug', fl, {
            staff: h, start: { x: sorter.apron[0] + 0.5, z: sorter.apron[1] + 0.5 },
            legs: [
              { x: sorter.apron[0] + 0.5, z: sorter.apron[1] + 0.5, wait: 0.8, act: 'loadDep' },
              { x: cargo.x, z: cargo.z, yaw: cargo.yaw, wait: 1.2, act: 'unloadDep' },
              { x: home.x, z: home.z, act: 'despawn' },
            ],
          });
          if (v) v.kind = 'dep';
        }
      }
    } else {
      fl.manualAcc += dt * 1.6;
      while (fl.manualAcc >= 1 && fl.bagsSorted - fl.bagsLoaded - fl.bagsInTransit > 0) { fl.manualAcc -= 1; fl.bagsLoaded++; }
    }
  }
  // ---- arriving bags
  if (t >= 3 && fl.arrBags > fl.arrBagsDelivered + fl.arrBagsInTransit) {
    if (fl.claimId == null) { const c = chooseClaim(ctx, fl); fl.claimId = c ? c.id : -1; }
    const claim = fl.claimId >= 0 ? I.objInfo.get(fl.claimId) : null;
    if (claim && claim.apron && handlers > 0) {
      if (tugCount(ctx, fl, 'arr') < 1) {
        const cargo = acPoint(pose, fl.aircraftClass, 'cargoFwd');
        const h = findIdleStaff(ctx, 'baggage', cargo.x, cargo.z);
        if (h) {
          const home = homeFor(ctx, { x: claim.apron[0] + 0.5, z: claim.apron[1] + 0.5 });
          const v = requestVehicle(ctx, 'tug', fl, {
            staff: h, start: home,
            legs: [
              { x: cargo.x, z: cargo.z, yaw: cargo.yaw, wait: 1.2, act: 'loadArr' },
              { x: claim.apron[0] + 0.5, z: claim.apron[1] + 0.5, wait: 0.8, act: 'unloadArr' },
              { x: home.x, z: home.z, act: 'despawn' },
            ],
          });
          if (v) v.kind = 'arr';
        }
      }
    } else if (t >= 6) {
      fl.arrAcc = (fl.arrAcc || 0) + dt * 2.5;
      while (fl.arrAcc >= 1 && fl.arrBagsDelivered < fl.arrBags) { fl.arrAcc -= 1; fl.arrBagsDelivered++; }
    }
  }
}

/** Vehicle leg actions for baggage tugs. */
export function vehicleAct(ctx, v, leg, fl) {
  if (!fl) return;
  const cap = OPS.tugCapacity;
  switch (leg.act) {
    case 'loadDep': {
      const n = Math.max(0, Math.min(cap, fl.bagsSorted - fl.bagsLoaded - fl.bagsInTransit));
      v.load = n; fl.bagsInTransit += n;
      if (!n) { v.li = v.legs.length - 2; } // nothing to carry: go home
      break;
    }
    case 'unloadDep':
      fl.bagsInTransit = Math.max(0, fl.bagsInTransit - v.load);
      if (fl.status === 'atStand' || fl.status === 'boarding') fl.bagsLoaded += v.load;
      v.load = 0;
      break;
    case 'loadArr': {
      const n = Math.max(0, Math.min(cap, fl.arrBags - fl.arrBagsDelivered - fl.arrBagsInTransit));
      v.load = n; fl.arrBagsInTransit += n;
      break;
    }
    case 'unloadArr':
      fl.arrBagsInTransit = Math.max(0, fl.arrBagsInTransit - v.load);
      fl.arrBagsDelivered += v.load; v.load = 0;
      break;
    default: break;
  }
}
