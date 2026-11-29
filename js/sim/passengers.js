// Passengers: spawning, departure flow (check-in -> security -> airside needs -> gate -> boarding),
// arrivals (deplane -> baggage claim -> exit), mood, needs and litter.
import { MAP_SIZE } from '../core/constants.js';
import {
  PAX_CAP, PAX_SPEED, PAX_RUSH_SPEED, DEP_SPAWN_START, DEP_SPAWN_END, CHECKIN_CLOSE, BAG_CHANCE, PARKING_FEE,
} from './config.js';
import { hash01 } from './rng.js';
import { stepWalk, savePrev, walkDirect } from './movement.js';
import { goTo, stopWalk } from './agents.js';
import { joinQueue, leaveQueue, slotPos } from './service.js';
import { createBag, chooseClaim } from './baggage.js';
import { acPoint, acPose } from './aircraft.js';
import { dispatchLandside, departLandside } from './vehicles.js';
import { emaRating } from './rating.js';
import { isLive } from './flights.js';

const N = MAP_SIZE;
const PRICES = {
  newsstand: [6, 14], dutyfree_shop: [25, 75], cafe_counter: [6, 12], burger_counter: [9, 17],
  vending_machine: [3, 5], atm: [2, 2],
};

// ----------------------------------------------------------------- creation
function newPax(ctx, kind, fl, x, z) {
  const rand = ctx.rand;
  const id = ctx.newId();
  const p = {
    id, kind, fid: fl.id, st: 'new', x, z, h: rand() * 6.28, path: null, pi: 0, gx: null, gz: null,
    spd: PAX_SPEED * (0.85 + rand() * 0.3), ox: (rand() - 0.5) * 0.44, oz: (rand() - 0.5) * 0.44,
    mood: 68 + rand() * 14, bag: rand() < BAG_CHANCE, carry: false, hid: false, sit: false,
    nWc: rand() * 0.5, nFood: rand() * 0.55, nShop: rand() < 0.55 ? 0.3 + rand() * 0.6 : 0,
    wealth: 0.6 + rand() * 0.9, spent: 0, wait: 0, walk: 0, q: null, qT: 0, qJoin: 0, t: 0, seat: -1,
    checked: false, secured: false, via: null, stuck: 0, act: null, born: ctx.now,
  };
  p.carry = p.bag;
  savePrev(p);
  ctx.sim.pax.push(p);
  ctx.rt.paxById.set(id, p);
  return p;
}

function pickSpawn(ctx) {
  const sp = ctx.I.spawns;
  if (!sp.length) return null;
  const w = { bus: 0.5, taxi: 0.25, car: 0.25 / Math.max(1, sp.filter((s) => s.type === 'car').length), walk: 0.3 };
  let tot = 0;
  for (const s of sp) tot += w[s.type] || 0.2;
  let r = ctx.rand() * tot;
  for (const s of sp) { r -= w[s.type] || 0.2; if (r <= 0) return s; }
  return sp[sp.length - 1];
}

/** Per game-minute: release departing passengers for upcoming flights (they arrive by road vehicles). */
export function spawnDepartures(ctx) {
  const now = ctx.now, sim = ctx.sim, rand = ctx.rand;
  if (!sim.busQueue) sim.busQueue = {};
  for (const fl of sim.flights) {
    if (!isLive(fl) || fl.paxSpawned >= fl.paxDep) continue;
    if (fl.status === 'pushback' || fl.status === 'taxiOut' || fl.status === 'takeoff') continue;
    const start = fl.dep - DEP_SPAWN_START, end = fl.dep - DEP_SPAWN_END;
    if (now < start) continue;
    const frac = Math.min(1, (now - start) / (end - start));
    const target = Math.round(fl.paxDep * frac);
    let n = Math.min(target - fl.paxSpawned, 14);
    while (n > 0) {
      const s = pickSpawn(ctx);
      if (!s || sim.pax.length >= PAX_CAP) { // virtual passenger (agent cap, or no road access)
        n--; fl.paxSpawned++; fl.paxVirtual++; fl.paxCheckedIn++;
        if (!s) fl.moodSum -= 20; // passengers had to find their own way in
        if (rand() < BAG_CHANCE) { fl.bagsTotal++; fl.bagsSorted++; }
        continue;
      }
      if (s.type === 'bus') {
        const q = sim.busQueue[s.objId] || (sim.busQueue[s.objId] = { fids: [], t: now });
        if (!q.fids.length) q.t = now;
        q.fids.push(fl.id); n--; fl.paxSpawned++;
        continue;
      }
      const g = Math.min(n, 1 + Math.floor(rand() * (s.type === 'car' ? 3 : 2)));
      const cargo = []; for (let i = 0; i < g; i++) cargo.push(fl.id);
      n -= g; fl.paxSpawned += g;
      const v = dispatchLandside(ctx, s.type, s, { cargo, park: s.type === 'car' ? 120 + rand() * 240 : 0 });
      if (!v) for (const fid of cargo) dropPax(ctx, fid, s);
    }
  }
  // buses leave the depot when full enough or after a few minutes
  for (const key of Object.keys(sim.busQueue)) {
    const q = sim.busQueue[key];
    if (!q.fids.length) continue;
    if (q.fids.length < 14 && now - q.t < 5) continue;
    const s = ctx.I.spawns.find((x) => x.objId === +key);
    const fids = q.fids.splice(0, 40);
    q.t = now;
    if (!s) { for (const fid of fids) { const fl = ctx.rt.flightById.get(fid); if (fl) { fl.paxVirtual++; fl.paxCheckedIn++; } } continue; }
    if (!dispatchLandside(ctx, 'bus', s, { cargo: fids })) for (const fid of fids) dropPax(ctx, fid, s);
  }
}

function dropPax(ctx, fid, s) {
  const fl = ctx.rt.flightById.get(fid);
  if (!fl || !isLive(fl)) return;
  if (ctx.sim.pax.length >= PAX_CAP) { fl.paxVirtual++; fl.paxCheckedIn++; return; }
  const p = newPax(ctx, 'dep', fl, s.tx + 0.2 + ctx.rand() * 0.6, s.ty + 0.2 + ctx.rand() * 0.6);
  p.via = s.type;
  if (s.type === 'car') ctx.earn(PARKING_FEE, 'parking');
}

/** Vehicle reached its curb/parking spot: drop passengers/staff, pick up waiting travellers. */
export function landsideDrop(ctx, v) {
  const s = v.spawnRef;
  if (!s) return;
  for (const fid of v.cargo || []) dropPax(ctx, fid, s);
  v.cargo = [];
  for (const id of v.staff || []) {
    const st = ctx.rt.staffById.get(id);
    if (st && st.state === 'commute') { st.hid = false; st.state = 'arriving'; st.x = s.tx + 0.5; st.z = s.ty + 0.5; savePrev(st); }
  }
  v.staff = [];
  let cap = v.type === 'bus' ? 40 : 4;
  for (const id of v.pickup || []) { const p = ctx.rt.paxById.get(id); if (p && !p.dead) { exitFinal(ctx, p); cap--; } }
  v.pickup = [];
  if (v.type === 'bus') {
    for (const p of ctx.sim.pax) {
      if (cap <= 0) break;
      if (!p.dead && p.st === 'pickup' && p.pickAt === s.objId) { exitFinal(ctx, p); cap--; }
    }
  }
}

/** Called by ground ops for each deplaning passenger. */
export function spawnArrival(ctx, fl, ac) {
  if (ctx.sim.pax.length >= PAX_CAP) { ctx.sim.stats.paxArrToday++; return; }
  const stand = ctx.I.standById.get(fl.standId);
  const pose = acPose(ac);
  let p;
  if (stand && stand.jetBridge) {
    const bp = stand.jetBridge.path; // rear ... front
    p = newPax(ctx, 'arr', fl, bp[bp.length - 2], bp[bp.length - 1]);
    p.path = []; for (let i = bp.length - 2; i >= 0; i -= 2) p.path.push(bp[i], bp[i + 1]);
    p.pi = 0; p.gx = null;
  } else {
    const door = acPoint(pose, fl.aircraftClass, 'door');
    const foot = acPoint(pose, fl.aircraftClass, 'stairsFoot');
    p = newPax(ctx, 'arr', fl, door.x, door.z);
    walkDirect(p, foot.x + p.ox, foot.z + p.oz);
  }
  p.st = 'deplane'; p.carry = false; p.checked = true; p.secured = true;
  p.nWc = ctx.rand() * 0.4; p.nShop = 0;
  ctx.sim.stats.paxArrToday++;
}

// ----------------------------------------------------------------- helpers
const maskOf = (p) => (p.kind === 'arr' || p.missed ? 'maskArr' : 'maskDep');
function flightOf(ctx, p) { return ctx.rt.flightById.get(p.fid) || null; }

function walkTo(ctx, p, x, z, st) {
  const r = goTo(ctx, p, x, z, maskOf(p));
  if (r === 'wait') { p.needPath = [x, z]; p.st = st; return true; }
  if (r === false) return false;
  p.st = st;
  return true;
}

function releaseSeat(ctx, p) {
  if (p.seat >= 0 && ctx.rt.seatOcc.get(p.seat) === p.id) ctx.rt.seatOcc.delete(p.seat);
  p.seat = -1; p.sit = false;
}

function remove(ctx, p) {
  if (p.q != null) leaveQueue(ctx, p);
  releaseSeat(ctx, p);
  p.dead = true;
  ctx.rt.paxById.delete(p.id);
  ctx.rt.paxDead = true;
}

function recordMood(ctx, p, fl) {
  const sim = ctx.sim;
  emaRating(sim, 'satisfaction', p.mood, 0.012);
  sim.stats.avgMood = sim.stats.avgMood + (p.mood - sim.stats.avgMood) * 0.02;
  if (fl) { fl.moodSum += p.mood; fl.moodN++; }
}

function fail(ctx, p) {
  p.stuck++; p.t = 1.5; p.mood -= 2;
  p.st = 'reconsider';
}

// ----------------------------------------------------------------- decisions
function decide(ctx, p) {
  const fl = flightOf(ctx, p);
  if (p.kind === 'arr') return decideArrival(ctx, p, fl);
  if (!fl || !isLive(fl) || p.missed) return goLeave(ctx, p);
  if (fl.status === 'pushback' || fl.status === 'taxiOut' || fl.status === 'takeoff') return missFlight(ctx, p, fl);
  if (!p.checked) return goCheckin(ctx, p, fl);
  if (!p.secured) return goSecurity(ctx, p, fl);
  return airside(ctx, p, fl);
}

function nearestSp(ctx, p, kinds, filter) {
  let best = null, bs = 1e9;
  for (const sp of ctx.rt.sps.values()) {
    if (!kinds.has(sp.kind) || !sp.ok || !filter(sp)) continue;
    const s = Math.abs(sp.sx - p.x) + Math.abs(sp.sz - p.z) + sp.list.length * 6 + (sp.penalty || 0);
    if (s < bs) { bs = s; best = sp; }
  }
  return best;
}
const K_CHECKIN = new Set(['checkin']), K_SEC = new Set(['security']), K_GATE = new Set(['gate']);

function goCheckin(ctx, p, fl) {
  if (ctx.now > fl.dep - CHECKIN_CLOSE) return missFlight(ctx, p, fl);
  const staffAt = ctx.rt.staffAt;
  let best = null, bs = 1e9;
  for (const sp of ctx.rt.sps.values()) {
    if (sp.kind !== 'checkin' || !sp.ok || sp.secure !== 1) continue;
    const kiosk = !sp.info.def.staffRole;
    if (kiosk && p.bag) continue;
    const staffed = kiosk || staffAt.has(sp.objId);
    const s = Math.abs(sp.sx - p.x) * 0.4 + Math.abs(sp.sz - p.z) * 0.4 + sp.list.length * 3 + (staffed ? 0 : 40) + (kiosk ? -3 : 0);
    if (s < bs) { bs = s; best = sp; }
  }
  if (!best || p.stuck > 6) { // nowhere to check in: forgiving fallback
    p.checked = true; fl.paxCheckedIn++; p.mood -= 6;
    if (p.bag) { fl.bagsTotal++; fl.bagsSorted++; p.carry = false; }
    return goSecurity(ctx, p, fl);
  }
  p.st = 'queue';
  if (!joinQueue(ctx, best, p)) fail(ctx, p);
}

function goSecurity(ctx, p, fl) {
  const best = nearestSp(ctx, p, K_SEC, (sp) => sp.secure === 1);
  if (!best || p.stuck > 8) {
    // no checkpoint reachable: if the gate is reachable anyway (security breach) walk on
    p.secured = true; p.mood -= best ? 8 : 2;
    return airside(ctx, p, fl);
  }
  p.st = 'queue';
  if (!joinQueue(ctx, best, p)) fail(ctx, p);
}

function airside(ctx, p, fl) {
  const now = ctx.now;
  const boardAt = fl.dep - 34;
  const left = boardAt - now;
  if (fl.status === 'boarding' || left < 12) return goGate(ctx, p, fl);
  const secureSide = 2;
  const filt = (sp) => sp.secure === secureSide && sp.list.length < 6;
  let kinds = null;
  if (p.nWc > 0.55 && !p.didWc) kinds = new Set(['toilet']);
  else if (p.nFood > 0.5 && left > 18 && !p.didFood) kinds = new Set(['food', 'vending']);
  else if (p.nShop > 0.35 && left > 20 && !p.didShop) kinds = new Set(['shop']);
  else if (p.nFood > 0.35 && !p.didDrink) kinds = new Set(['drink', 'vending']);
  if (kinds) {
    const sp = nearestSp(ctx, p, kinds, filt);
    if (sp && Math.abs(sp.sx - p.x) + Math.abs(sp.sz - p.z) < 70) {
      p.st = 'queue';
      if (joinQueue(ctx, sp, p)) return;
    }
    if (kinds.has('toilet')) p.didWc = true; else if (kinds.has('shop')) p.didShop = true; else if (kinds.has('food')) p.didFood = true; else p.didDrink = true;
  }
  goGate(ctx, p, fl);
}

function goGate(ctx, p, fl) {
  const I = ctx.I;
  const gate = fl.gateId != null ? I.gateById.get(fl.gateId) : null;
  releaseSeat(ctx, p);
  p.atGate = gate ? gate.id : null;
  // seat in the gate lounge (or anywhere secure if the gate is unknown)
  let best = null, bd = 1e9;
  const gx = gate ? gate.info.cx : p.x, gz = gate ? gate.info.cz : p.z;
  for (const s of I.seats) {
    if (ctx.rt.seatOcc.has(s.key)) continue;
    if (gate ? s.room !== gate.room : s.secure !== 2) continue;
    const d = Math.abs(s.wx - gx) + Math.abs(s.wz - gz) + hash01(p.id + s.key) * 3;
    if (d < bd) { bd = d; best = s; }
  }
  if (best && (gate || bd < 40)) {
    ctx.rt.seatOcc.set(best.key, p.id);
    p.seat = best.key; p.seatX = best.wx; p.seatZ = best.wz; p.seatYaw = best.yaw;
    p.act = 'wait';
    if (walkTo(ctx, p, best.wx, best.wz, 'toSeat')) return;
    releaseSeat(ctx, p);
  }
  if (gate && gate.room >= 0) {
    const room = I.rooms[gate.room];
    const t = room.tiles[Math.floor(hash01(p.id * 3 + ctx.now) * room.tiles.length)];
    if (t != null && I.maskDep[t]) {
      p.act = 'wait';
      if (walkTo(ctx, p, (t % N) + 0.2 + hash01(p.id) * 0.6, ((t / N) | 0) + 0.2 + hash01(p.id + 9) * 0.6, 'toSeat')) return;
    }
  }
  p.st = 'wait'; p.t = 2;
}

function goBoard(ctx, p, fl) {
  const I = ctx.I;
  const stand = I.standById.get(fl.standId);
  const ac = ctx.rt.acById.get(fl.id);
  releaseSeat(ctx, p);
  if (!stand || !ac) return board(ctx, p, fl);
  p.carry = false;
  if (stand.jetBridge) {
    const r = stand.jetBridge.rear;
    p.boardStage = 'bridge';
    if (walkTo(ctx, p, r[0], r[1], 'toBoard')) return;
  } else {
    const foot = acPoint(acPose(ac), fl.aircraftClass, 'stairsFoot');
    p.boardStage = 'stairs';
    if (walkTo(ctx, p, foot.x + p.ox, foot.z + p.oz, 'toBoard')) return;
  }
  // no walking route to the aircraft: apron bus
  p.st = 'bus'; p.hid = true; p.t = 4; p.mood -= 4; stopWalk(p);
}

function board(ctx, p, fl) {
  fl.paxBoarded++;
  recordMood(ctx, p, fl);
  remove(ctx, p);
}

export function missFlight(ctx, p, fl, delta = 30) {
  if (p.missed) return goLeave(ctx, p);
  p.missed = true; p.mood = Math.max(0, p.mood - delta);
  if (fl) {
    fl.missed++;
    if (p.bag && p.checked) fl.bagsMissed++;
  }
  ctx.sim.stats.missedToday++; ctx.sim.stats.missedTotal++;
  if (p.q != null) leaveQueue(ctx, p);
  releaseSeat(ctx, p);
  p.hid = false;
  goLeave(ctx, p);
}

/** Flight leaving/cancelled: everyone not on board misses it. */
export function flightGone(ctx, fl, { landsideOnly = false, cancelled = false } = {}) {
  for (const p of ctx.sim.pax) {
    if (p.dead || p.fid !== fl.id || p.kind !== 'dep' || p.missed) continue;
    if (landsideOnly && p.secured) continue;
    if (!cancelled && (p.st === 'toBoard' || p.st === 'bus' || p.st === 'boardWalk')) { board(ctx, p, fl); continue; }
    missFlight(ctx, p, fl, cancelled ? 20 : 30);
  }
  if (!landsideOnly) { fl.missed += fl.paxVirtual; fl.paxVirtual = 0; }
}

function decideArrival(ctx, p, fl) {
  if (p.bag && !p.carry) {
    if (fl && fl.claimId == null) { const c = chooseClaim(ctx, fl); fl.claimId = c ? c.id : -1; }
    const claim = fl && fl.claimId >= 0 ? ctx.I.objInfo.get(fl.claimId) : null;
    if (claim && claim.spots.length && p.stuck < 6) {
      const [tx, ty] = claim.spots[Math.floor(hash01(p.id) * claim.spots.length)];
      p.claimAt = ctx.now;
      if (walkTo(ctx, p, tx + 0.15 + hash01(p.id + 2) * 0.7, ty + 0.15 + hash01(p.id + 5) * 0.7, 'toClaim')) return;
      return fail(ctx, p);
    }
    p.carry = true; p.bag = false; p.mood -= 3; // bags handed out at the exit
  }
  goLeave(ctx, p);
}

function goLeave(ctx, p) {
  releaseSeat(ctx, p);
  p.sit = false; p.hid = false;
  const sp = (p.via && ctx.I.spawns.find((s) => s.type === p.via)) || pickSpawn(ctx);
  if (!sp || p.stuck > 6) { exitFinal(ctx, p); return; }
  if (!p.via) p.via = sp.type;
  p.leaveSp = { type: sp.type, objId: sp.objId ?? null, tx: sp.tx, ty: sp.ty, cx: sp.cx, cy: sp.cy };
  if (!walkTo(ctx, p, sp.tx + 0.5, sp.ty + 0.5, 'leave')) fail(ctx, p);
}

/** Reached the landside spawn: leave by car / taxi / bus (visible vehicles). */
function exit(ctx, p) {
  const s = p.leaveSp;
  if (s && s.type === 'car') { departLandside(ctx, 'car', s); return exitFinal(ctx, p); }
  if (s && s.type === 'taxi') {
    const v = departLandside(ctx, 'taxi', s, { pickup: [p.id] });
    if (!v) return exitFinal(ctx, p);
    p.st = 'pickup'; p.t = 30; return;
  }
  if (s && s.type === 'bus') {
    p.st = 'pickup'; p.pickAt = s.objId; p.t = 45;
    const coming = ctx.sim.vehicles.some((v) => v.type === 'bus' && v.li === 0 && v.spawnRef?.objId === s.objId);
    const queued = ctx.sim.busQueue?.[s.objId]?.fids?.length;
    if (!coming && !queued && !dispatchLandside(ctx, 'bus', s, {})) return exitFinal(ctx, p);
    return;
  }
  exitFinal(ctx, p);
}

function exitFinal(ctx, p) {
  const fl = flightOf(ctx, p);
  if (p.kind === 'arr') { if (p.via === 'car') ctx.earn(PARKING_FEE, 'parking'); recordMood(ctx, p, null); if (fl) { fl.moodSum += p.mood * 0.5; fl.moodN += 0.5; } }
  else recordMood(ctx, p, null);
  remove(ctx, p);
}

// ----------------------------------------------------------------- service hooks (service.js)
export function serviceTime(ctx, sp, p) {
  const st = ctx.rt.staffAt.get(sp.objId);
  const eff = st ? st.eff : 0;
  switch (sp.kind) {
    case 'checkin': {
      if (!sp.info.def.staffRole) return 0.5;
      return (p.bag ? 1.1 : 0.6) / (eff || 0.2);
    }
    case 'security': return 0.55 / (sp.info.def.speed || 1) / (eff || 0.15);
    case 'gate': {
      const fl = flightOf(ctx, p);
      if (!fl || fl.status !== 'boarding') return null;
      return 0.07 / (eff || 0.3);
    }
    case 'food': return 1.2;
    case 'shop': return 2.5 + hash01(p.id) * 2.5;
    case 'vending': return 0.4;
    case 'drink': return 0.3;
    case 'toilet': return 2.4;
    case 'sink': return 0.4;
    case 'atm': return 0.5;
    case 'info': return 0.6 / (eff || 0.5);
    default: return 0.5;
  }
}

export function serviceStart(ctx, sp, p) {
  p.st = 'svc';
  if (sp.kind === 'toilet') { p.hid = true; p.x = sp.info.cx; p.z = sp.info.cz; savePrev(p); }
  else p.h = sp.info.yaw + Math.PI;
}

function pay(ctx, sp, p, cat) {
  const pr = PRICES[sp.info.type] || [4, 8];
  const amt = Math.round((pr[0] + (pr[1] - pr[0]) * hash01(p.id + ctx.now)) * p.wealth);
  p.spent += amt;
  ctx.earn(amt, cat);
  ctx.rt.objStat(sp.objId).revenue += amt;
  if (cat === 'retail') ctx.sim.stats.retailToday += amt;
}

export function serviceDone(ctx, sp, p) {
  const fl = flightOf(ctx, p);
  switch (sp.kind) {
    case 'checkin': {
      if (!fl || !isLive(fl)) return goLeave(ctx, p);
      p.checked = true; fl.paxCheckedIn++;
      if (p.bag) { createBag(ctx, sp.info, fl); fl.bagsTotal++; p.carry = false; }
      if (ctx.now - p.qJoin < 10) p.mood += 2;
      return goSecurity(ctx, p, fl);
    }
    case 'security': {
      const L = sp.info.L;
      const pts = [L(1, 2), L(1, 1), L(1, 0), L(1, -1)];
      p.path = []; for (const [x, y] of pts) p.path.push(x + 0.5, y + 0.5);
      p.pi = 0; p.gx = null; p.st = 'lane';
      return;
    }
    case 'gate': if (fl) return goBoard(ctx, p, fl); return goLeave(ctx, p);
    case 'toilet': {
      p.hid = false; p.nWc = 0; p.didWc = true; p.mood += 3;
      const room = sp.info.room;
      if (room >= 0) {
        const key = ctx.I.rooms[room].first;
        const dirt = ctx.sim.roomDirt[key] || 0;
        if (dirt > 50) p.mood -= 6;
        ctx.sim.roomDirt[key] = Math.min(100, dirt + 1.2);
      }
      p.x = sp.sx; p.z = sp.sz; savePrev(p);
      break;
    }
    case 'food': {
      pay(ctx, sp, p, 'food'); p.nFood = 0; p.didFood = true; p.mood += 4;
      // eat at a nearby seat
      let best = null, bd = 14;
      for (const s of ctx.I.seats) {
        if (ctx.rt.seatOcc.has(s.key) || s.secure !== sp.secure) continue;
        const d = Math.abs(s.wx - p.x) + Math.abs(s.wz - p.z);
        if (d < bd) { bd = d; best = s; }
      }
      if (best) {
        ctx.rt.seatOcc.set(best.key, p.id);
        p.seat = best.key; p.seatX = best.wx; p.seatZ = best.wz; p.seatYaw = best.yaw; p.act = 'eat';
        if (walkTo(ctx, p, best.wx, best.wz, 'toSeat')) return;
        releaseSeat(ctx, p);
      }
      p.st = 'eat'; p.t = 4;
      return;
    }
    case 'shop': if (hash01(p.id * 13) < 0.8) pay(ctx, sp, p, 'retail'); p.nShop = 0; p.didShop = true; p.mood += 2; break;
    case 'vending': pay(ctx, sp, p, 'food'); p.nFood = Math.max(0, p.nFood - 0.5); p.didDrink = true; break;
    case 'drink': p.nFood = Math.max(0, p.nFood - 0.2); p.didDrink = true; p.mood += 1; break;
    case 'atm': pay(ctx, sp, p, 'other'); break;
    case 'info': p.mood += 3; break;
    default: break;
  }
  p.st = p.kind === 'arr' ? 'reconsider' : 'air';
  p.t = 0;
}

// ----------------------------------------------------------------- per tick
function onArrive(ctx, p) {
  const fl = flightOf(ctx, p);
  switch (p.st) {
    case 'queue': { // re-snap to the current queue slot (the queue may have advanced meanwhile)
      const sp = ctx.rt.sps.get(p.q);
      if (sp) { const i = sp.list.indexOf(p.id); if (i >= 0) { const [x, z] = slotPos(sp, i, p.id); if (Math.abs(p.x - x) + Math.abs(p.z - z) > 0.3) walkDirect(p, x, z); } }
      return;
    }
    case 'lane': p.secured = true; p.st = 'air'; p.t = 0; return;
    case 'toSeat':
      if (p.seat >= 0) { p.sit = true; p.x = p.seatX; p.z = p.seatZ; p.h = p.seatYaw; }
      p.st = p.act === 'eat' ? 'eat' : 'wait'; p.t = p.act === 'eat' ? 5 + hash01(p.id) * 3 : 1;
      return;
    case 'toBoard': {
      if (!fl || !isLive(fl)) return goLeave(ctx, p);
      const stand = ctx.I.standById.get(fl.standId);
      const ac = ctx.rt.acById.get(fl.id);
      if (p.boardStage === 'bridge' && stand?.jetBridge) {
        const bp = stand.jetBridge.path;
        p.path = bp.slice(2); p.pi = 0; p.gx = null; p.st = 'boardWalk'; p.boardStage = 'in';
        return;
      }
      if (p.boardStage === 'stairs' && ac) {
        const door = acPoint(acPose(ac), fl.aircraftClass, 'door');
        walkDirect(p, door.x, door.z); p.st = 'boardWalk'; p.boardStage = 'in';
        return;
      }
      return board(ctx, p, fl);
    }
    case 'boardWalk': if (fl) board(ctx, p, fl); else remove(ctx, p); return;
    case 'deplane': p.st = 'reconsider'; p.t = 0; return decide(ctx, p);
    case 'toClaim': p.st = 'claim'; p.t = 0.3; p.h = Math.atan2(-p.ox, -p.oz); return;
    case 'leave': return exit(ctx, p);
    default: p.t = 0; return;
  }
}

function think(ctx, p) {
  const fl = flightOf(ctx, p);
  switch (p.st) {
    case 'wait': {
      if (!fl || !isLive(fl)) return goLeave(ctx, p);
      if (fl.status === 'pushback' || fl.status === 'taxiOut' || fl.status === 'takeoff') return missFlight(ctx, p, fl);
      if (fl.gateId != null && p.atGate !== fl.gateId) return goGate(ctx, p, fl);
      if (fl.status === 'boarding') {
        const sps = fl.gateId != null ? (ctx.rt.spByObj.get(fl.gateId) || []) : [];
        let best = null;
        for (const sp of sps) if (sp.ok && (!best || sp.list.length < best.list.length)) best = sp;
        if (best) { releaseSeat(ctx, p); p.st = 'queue'; if (joinQueue(ctx, best, p)) return; }
        return goBoard(ctx, p, fl); // no usable gate desk: walk straight to the aircraft
      }
      if (fl.dep - 32 - ctx.now > 25 && (p.nWc > 0.75 || p.nFood > 0.8) && !p.sit) { p.didWc = false; p.didFood = false; return airside(ctx, p, fl); }
      p.t = 0.6 + hash01(p.id + ctx.now) * 0.8;
      return;
    }
    case 'eat': releaseSeat(ctx, p); p.st = 'air'; return fl && isLive(fl) ? airside(ctx, p, fl) : goLeave(ctx, p);
    case 'claim': {
      if (fl && fl.arrBagsDelivered - fl.arrBagsTaken > 0) {
        fl.arrBagsTaken++; p.carry = true; p.bag = false;
        if (ctx.now - p.claimAt < 15) p.mood += 2;
        return goLeave(ctx, p);
      }
      if (!fl || ctx.now - p.claimAt > 75) { p.mood -= 20; p.bag = false; return goLeave(ctx, p); }
      p.t = 0.4;
      return;
    }
    case 'bus': return fl ? board(ctx, p, fl) : remove(ctx, p);
    case 'pickup': return exitFinal(ctx, p); // waited too long: left on foot
    case 'svc': case 'queue': return;
    case 'air': return fl && isLive(fl) ? airside(ctx, p, fl) : goLeave(ctx, p);
    default: return decide(ctx, p);
  }
}

export function updatePassengers(ctx, dt, minuteTick) {
  const sim = ctx.sim, I = ctx.I, rt = ctx.rt;
  const counts = rt.flightCounts; counts.clear();
  const litterGrid = rt.litterGrid;
  for (let i = 0; i < sim.pax.length; i++) {
    const p = sim.pax[i];
    if (p.dead) continue;
    savePrev(p);
    try {
      if (p.needPath) {
        const [x, z] = p.needPath;
        const r = goTo(ctx, p, x, z, maskOf(p));
        if (r !== 'wait') { p.needPath = null; if (r === false) { if (p.q != null) leaveQueue(ctx, p); fail(ctx, p); } }
      } else if (p.path) {
        const sp0 = p.spd;
        if (p.q != null && p.path.length === 0) p.spd = Math.max(sp0, 3.2); // shuffling forward in a queue
        const arrived = stepWalk(p, dt);
        p.spd = sp0;
        if (arrived) { p.path = null; p.gx = null; onArrive(ctx, p); }
      } else if (p.q == null) {
        p.t -= dt;
        if (p.t <= 0) think(ctx, p);
      }
    } catch (e) { console.error('pax', e); remove(ctx, p); continue; }
    if (p.dead) continue;
    // flight readiness counters
    if (p.kind === 'dep' && !p.missed) {
      let c = counts.get(p.fid);
      if (!c) { c = { air: 0, walk: 0, land: 0 }; counts.set(p.fid, c); }
      if (p.st === 'toBoard' || p.st === 'boardWalk' || p.st === 'bus') c.walk++;
      else if (p.secured || p.st === 'lane') c.air++;
      else c.land++;
    }
    // per-minute: mood, needs, litter (staggered across ticks)
    if (((p.id + minuteTick) % 10) === 0) minuteUpdate(ctx, p, I, litterGrid);
  }
  if (rt.paxDead) { sim.pax = sim.pax.filter((p) => !p.dead); rt.paxDead = false; }
  sim.stats.activePax = sim.pax.length;
}

function minuteUpdate(ctx, p, I, litterGrid) {
  const tx = Math.floor(p.x), tz = Math.floor(p.z);
  if (tx < 0 || tz < 0 || tx >= N || tz >= N) return;
  const k = tz * N + tx;
  let d = 0;
  if (p.q != null && ctx.now - p.qJoin > 6) d -= 0.18;
  d += Math.min(4, I.comfort[k]) * 0.03;
  d -= 0.07 * Math.min(4, litterGrid[k] + (litterGrid[k + 1] || 0) + (litterGrid[k - 1] || 0));
  if (p.sit) d += 0.06; else if (p.st === 'wait') d -= 0.05;
  if (p.nWc > 0.9) d -= 0.2;
  if (p.nFood > 0.95) d -= 0.12;
  if (I.infoMap[k]) d += 0.02;
  if (p.walk > 160) d -= 0.03;
  const fl = ctx.rt.flightById.get(p.fid);
  if (p.kind === 'dep' && fl && fl.delay > 5 && fl.status === 'boarding') d -= 0.08;
  p.mood = Math.max(0, Math.min(100, p.mood + d));
  if (!p.hid) {
    p.nWc = Math.min(1, p.nWc + 0.0045);
    p.nFood = Math.min(1, p.nFood + 0.0035);
  }
  // speed: hurry when late
  if (p.kind === 'dep' && fl && !p.secured && fl.dep - ctx.now < 40) p.spd = Math.max(p.spd, PAX_RUSH_SPEED);
  // litter
  if (!p.hid && ctx.sim.litter.length < 450) {
    const c = I.cls[k];
    if ((c === 1 || c === 2) && ctx.rand() < 0.006 * (I.binMap[k] ? 0.2 : 1)) {
      ctx.sim.litter.push({ id: ctx.newId(), x: p.x + (ctx.rand() - 0.5) * 0.4, z: p.z + (ctx.rand() - 0.5) * 0.4, claim: 0 });
      ctx.rt.litterDirty = true;
    }
  }
}
