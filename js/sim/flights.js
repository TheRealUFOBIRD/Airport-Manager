// Flight generation from contracts, stand/gate assignment, flight lifecycle and ground operations.
import { AIRCRAFT_CLASSES } from '../core/constants.js';
import { AC, OPS, BOARD_LEAD, GATE_CLOSE, MAX_DELAY, CANCEL_COMP, CLASS_RANK, BAG_CHANCE } from './config.js';
import { rint, rrange } from './rng.js';
import { dayOf, isNight } from './time.js';
import { classFits, runwaysFor } from './infra.js';
import { spawnAircraft, startPushback } from './aircraft.js';
import { requestVehicle } from './vehicles.js';
import { spawnArrival, flightGone } from './passengers.js';
import { flightBaggage } from './baggage.js';
import { emaRating } from './rating.js';

const DONE = new Set(['departed', 'cancelled']);
export const isLive = (f) => !DONE.has(f.status);

export function setStatus(ctx, fl, status) {
  if (fl.status === status) return;
  fl.status = status;
  ctx.game.events.emit('sim:flight', { flight: fl });
}

// ----------------------------------------------------------------- generation
export function generateFlights(ctx) {
  const sim = ctx.sim, now = ctx.now;
  const today = dayOf(now);
  for (const c of sim.contracts) {
    const airline = sim.airlines.find((a) => a.id === c.airlineId);
    const ta = AIRCRAFT_CLASSES[c.aircraftClass].turnaround;
    for (let day = today; day <= today + 1; day++) {
      if (day >= c.endDay) break;
      c.times.forEach((t, ti) => {
        const dep = day * 1440 + t;
        if (dep <= c.lastGen) return;
        c.lastGen = dep;
        const arr = dep - ta;
        if (arr < now + 22) return; // too soon to operate
        sim.flights.push(makeFlight(ctx, c, airline, ti, arr, dep));
      });
    }
  }
  assignStands(ctx);
}

function makeFlight(ctx, c, airline, ti, arr, dep) {
  const rand = ctx.rand, stars = ctx.sim.rating.stars;
  const cls = c.aircraftClass;
  const max = AIRCRAFT_CLASSES[cls].pax[1];
  const load = () => Math.max(1, Math.min(max, Math.round(c.paxPerFlight * rrange(rand, 0.78, 1.0) * (0.9 + 0.04 * stars))));
  const lateP = ctx.I?.radar ? 0.07 : 0.15;
  const late = rand() < lateP ? rint(rand, 6, 35) : (rand() < 0.35 ? rint(rand, 0, 5) : 0);
  return {
    id: ctx.newId(), contractId: c.id, airlineId: c.airlineId, code: `${airline?.code || 'XX'} ${c.flightNos?.[ti] ?? 100 + ti}`,
    aircraftClass: cls, arr, dep, standId: null, gateId: null, status: 'scheduled',
    paxDep: load(), paxCheckedIn: 0, paxBoarded: 0, paxArr: load(), bagsTotal: 0, bagsLoaded: 0, delay: 0,
    // extensions
    late, paxSpawned: 0, paxVirtual: 0, paxDeplaned: 0, deplaneAcc: 0,
    arrBags: 0, arrBagsDelivered: 0, arrBagsTaken: 0, arrBagsInTransit: 0,
    bagsSorted: 0, bagsInTransit: 0, bagsMissed: 0, manualAcc: 0,
    fuel: 0, fuelMode: null, doorsOpen: false, parkedAt: null, actualArr: null, actualDep: null,
    claimId: null, moodSum: 0, moodN: 0, missed: 0, standLocked: false, gateClosed: false,
    vehicles: {}, nextTry: 0,
  };
}

// ----------------------------------------------------------------- stands & gates
function window(f, now) {
  const a = f.arr + (f.late || 0) - 10;
  let b = f.dep + (f.delay || 0) + 18;
  if (f.status === 'atStand' || f.status === 'boarding') b = Math.max(b, now + 18);
  return [a, b];
}
const usesStand = (f) => isLive(f) && f.status !== 'taxiOut' && f.status !== 'takeoff';

export function standFree(ctx, stand, fl) {
  const [a1, b1] = window(fl, ctx.now);
  for (const f2 of ctx.sim.flights) {
    if (f2 === fl || f2.standId !== stand.id || !usesStand(f2)) continue;
    const [a2, b2] = window(f2, ctx.now);
    if (a1 < b2 && a2 < b1) return false;
  }
  return true;
}

export function standUsable(ctx, stand, cls) {
  if (!stand || !stand.reachable || !classFits(stand.cls, cls)) return false;
  return runwaysFor(ctx.I, cls, stand).length > 0;
}

export function gateForStand(ctx, stand) {
  const I = ctx.I;
  if (!stand) return null;
  const linked = I.gates.filter((g) => g.standId === stand.id && g.valid);
  if (linked.length) return linked.find((g) => g.secure) || linked[0];
  let best = null, bd = 1e9;
  for (const g of I.gates) {
    if (!g.valid) continue;
    const d = Math.hypot(g.info.cx - stand.cx, g.info.cz - stand.cz) + (g.linked ? 30 : 0) + (g.secure ? 0 : 50);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

export function assignStands(ctx) {
  const I = ctx.I, sim = ctx.sim, now = ctx.now;
  if (!I) return;
  const list = sim.flights.filter((f) => (f.status === 'scheduled' || f.status === 'inbound') && f.arr - now < 1440).sort((a, b) => a.arr - b.arr);
  for (const fl of list) {
    let stand = fl.standId != null ? I.standById.get(fl.standId) : null;
    if (stand && standUsable(ctx, stand, fl.aircraftClass) && (fl.standLocked || standFree(ctx, stand, fl))) { refreshGate(ctx, fl); continue; }
    if (fl.standLocked && stand) { refreshGate(ctx, fl); continue; }
    fl.standId = null; fl.standLocked = false;
    let best = null, bs = -1e9;
    for (const s of I.stands) {
      if (!standUsable(ctx, s, fl.aircraftClass) || !standFree(ctx, s, fl)) continue;
      const gate = gateForStand(ctx, s);
      const rw = runwaysFor(I, fl.aircraftClass, s)[0];
      let score = 0;
      if (s.gates.length) score += 100;
      if (gate) score += 30;
      if (s.jetBridge) score += 15;
      score -= (CLASS_RANK[s.cls] - CLASS_RANK[fl.aircraftClass]) * 25;
      score -= (rw ? rw.d : 100) * 0.1;
      if (score > bs) { bs = score; best = s; }
    }
    if (best) fl.standId = best.id;
    refreshGate(ctx, fl);
  }
}

export function refreshGate(ctx, fl) {
  const stand = fl.standId != null ? ctx.I.standById.get(fl.standId) : null;
  const g = gateForStand(ctx, stand);
  fl.gateId = g ? g.id : null;
}

/** Manual stand assignment (command). */
export function assignStandCmd(ctx, flightId, standId) {
  const fl = ctx.rt.flightById.get(flightId);
  if (!fl) return { ok: false, reason: 'No such flight' };
  if (!(fl.status === 'scheduled' || fl.status === 'inbound')) return { ok: false, reason: 'Flight already arrived' };
  if (standId == null) { fl.standLocked = false; fl.standId = null; assignStands(ctx); return { ok: true }; }
  const stand = ctx.I.standById.get(standId);
  if (!stand) return { ok: false, reason: 'No such stand' };
  if (!classFits(stand.cls, fl.aircraftClass)) return { ok: false, reason: 'Stand too small for this aircraft' };
  if (!standFree(ctx, stand, fl)) return { ok: false, reason: 'Stand is occupied at that time' };
  fl.standId = stand.id; fl.standLocked = true;
  refreshGate(ctx, fl);
  return { ok: true };
}

// ----------------------------------------------------------------- lifecycle
export function leadTime(ctx, fl) {
  const stand = ctx.I.standById.get(fl.standId);
  const rw = runwaysFor(ctx.I, fl.aircraftClass, stand)[0];
  const taxi = rw ? rw.d + 10 : 50;
  const approach = AC.approachDist / ((AC.approachSpeed + AC.touchdownSpeed) / 2);
  return approach + 2 + taxi / (AC.taxiSpeed * 0.55) + 1;
}

function infraProblem(ctx, fl) {
  const I = ctx.I, cls = fl.aircraftClass;
  if (!I.tower) return 'no control tower';
  if (!I.runways.some((r) => r.maxClass && CLASS_RANK[r.maxClass] >= CLASS_RANK[cls])) return 'no runway long enough';
  if (cls !== 'S' && !I.fire) return 'no fire station';
  if (isNight(fl.arr + fl.late) && !(ctx.sim.unlocks.nightops && I.nightCapable)) return 'night operations not possible';
  return null;
}

export function updateFlights(ctx, dt) {
  const sim = ctx.sim, now = ctx.now, rt = ctx.rt;
  for (const fl of sim.flights) {
    switch (fl.status) {
      case 'scheduled':
        if (now >= fl.arr - 60) setStatus(ctx, fl, 'inbound');
        break;
      case 'inbound': {
        if (rt.acById.has(fl.id)) break;
        const stand = fl.standId != null ? ctx.I.standById.get(fl.standId) : null;
        if ((!stand || !standUsable(ctx, stand, fl.aircraftClass)) && now >= fl.nextTry) {
          fl.nextTry = now + 1; fl.standLocked = false; fl.standId = null;
          assignStands(ctx);
        }
        const spawnAt = fl.arr + fl.late - leadTime(ctx, fl);
        if (now < spawnAt) break;
        const prob = infraProblem(ctx, fl);
        if (prob) { cancelFlight(ctx, fl, `${fl.code} cancelled: ${prob}.`); break; }
        if (fl.standId == null) {
          if (now > fl.arr + fl.late + 60) cancelFlight(ctx, fl, `${fl.code} cancelled: no free stand.`);
          else if (!fl.holdNotified) { fl.holdNotified = true; ctx.notify(`${fl.code} is holding: no free compatible stand.`, 'warn'); }
          fl.late += dt; // holding pattern
          break;
        }
        if (spawnAircraft(ctx, fl)) setStatus(ctx, fl, 'landing');
        else fl.late += dt;
        break;
      }
      case 'atStand': case 'boarding':
        groundOps(ctx, fl, dt);
        break;
      default: break;
    }
  }
}

function groundOps(ctx, fl, dt) {
  const now = ctx.now, sim = ctx.sim;
  const ac = ctx.rt.acById.get(fl.id);
  if (!ac) return;
  const t = now - fl.parkedAt;
  const ta = AIRCRAFT_CLASSES[fl.aircraftClass].turnaround;
  const contract = ctx.rt.contractById.get(fl.contractId);
  const stand = ctx.I.standById.get(fl.standId);
  // service vehicles
  if (!fl.vehicles.stairs && !(stand && stand.jetBridge && sim.unlocks.jetbridge !== false)) { fl.vehicles.stairs = 1; requestVehicle(ctx, 'stairs', fl); }
  if (!fl.vehicles.catering && t > 3 && ctx.I.vehDepots.length) { fl.vehicles.catering = 1; requestVehicle(ctx, 'catering', fl); }
  if (!fl.doorsOpen && t >= OPS.stairs) fl.doorsOpen = true;
  // deplaning
  if (fl.doorsOpen && fl.paxDeplaned < fl.paxArr) {
    const rate = fl.paxArr / Math.max(7, ta * 0.2);
    fl.deplaneAcc += rate * dt;
    while (fl.deplaneAcc >= 1 && fl.paxDeplaned < fl.paxArr) {
      fl.deplaneAcc -= 1; fl.paxDeplaned++;
      spawnArrival(ctx, fl, ac);
      if (contract) ctx.earn(contract.payPerPax, 'passengerFees');
    }
  }
  // fuel
  if (!fl.fuelMode && t >= 2) {
    if (!requestVehicle(ctx, 'fuel', fl)) {
      fl.fuelMode = 'external';
      ctx.charge({ S: 900, M: 2200, L: 4800 }[fl.aircraftClass] * sim.mult.cost, 'utilities');
    } else fl.fuelMode = 'truck';
  }
  if (fl.fuelMode === 'external') fl.fuel = Math.min(1, fl.fuel + dt / OPS.fuelExternal);
  flightBaggage(ctx, fl, dt);
  // boarding
  const lead = BOARD_LEAD[fl.aircraftClass];
  if (fl.status === 'atStand' && now >= fl.dep - lead && fl.paxDeplaned >= fl.paxArr) setStatus(ctx, fl, 'boarding');
  if (fl.status !== 'boarding') return;
  if (fl.paxVirtual > 0) { // agents above the cap board in the background
    const n = Math.min(fl.paxVirtual, Math.ceil(dt * 8));
    fl.paxVirtual -= n; fl.paxBoarded += n; fl.moodSum += 65 * n; fl.moodN += n;
  }
  const cnt = ctx.rt.flightCounts.get(fl.id) || { air: 0, walk: 0, land: 0 };
  if (!fl.gateClosed && now >= fl.dep - GATE_CLOSE) {
    fl.gateClosed = true;
    if (cnt.land) flightGone(ctx, fl, { landsideOnly: true });
  }
  if (now < fl.dep) return;
  fl.delay = now - fl.dep;
  const bagsLeft = fl.bagsTotal - fl.bagsMissed - fl.bagsLoaded;
  let ready = fl.fuel >= 1 && cnt.walk === 0 && (cnt.air === 0 || fl.delay > 25) && (bagsLeft <= 0 || fl.delay > 45) && fl.paxVirtual === 0;
  if (fl.delay >= MAX_DELAY) ready = true;
  if (!ready) {
    if (!fl.delayNotified && fl.delay > 15) {
      fl.delayNotified = true;
      const why = fl.fuel < 1 ? 'refuelling' : bagsLeft > 0 ? 'baggage loading' : 'boarding';
      ctx.notify(`${fl.code} delayed (${why}).`, 'warn', Math.floor(ac.x), Math.floor(ac.z));
    }
    return;
  }
  flightGone(ctx, fl, {});
  if (bagsLeft > 0) fl.bagsLeftBehind = bagsLeft;
  fl.actualDep = now;
  setStatus(ctx, fl, 'pushback');
  startPushback(ctx, ac, fl);
}

export function onTouchdown(ctx, fl) {
  const c = ctx.rt.contractById.get(fl.contractId);
  if (c) ctx.earn(c.landingFee, 'landingFees');
}

export function onParked(ctx, fl) {
  fl.parkedAt = ctx.now; fl.actualArr = ctx.now;
  fl.arrBags = Math.round(fl.paxArr * BAG_CHANCE);
  setStatus(ctx, fl, 'atStand');
}

export function onDeparted(ctx, fl) {
  const sim = ctx.sim;
  const c = ctx.rt.contractById.get(fl.contractId);
  if (c) {
    ctx.earn(c.payPerPax * fl.paxBoarded, 'passengerFees');
    c.flightsDone++;
    if (fl.delay > 15) c.flightsLate++;
    const avgMood = fl.moodN ? fl.moodSum / fl.moodN : 65;
    let ds = fl.delay <= 10 ? 2.5 : -Math.min(14, fl.delay / 6);
    ds += (avgMood - 60) / 12;
    if (fl.bagsLeftBehind) ds -= Math.min(6, fl.bagsLeftBehind / 5);
    if (fl.paxDep && fl.missed / fl.paxDep > 0.2) ds -= 3;
    c.satisfaction = Math.max(0, Math.min(100, c.satisfaction + ds));
  }
  emaRating(sim, 'onTime', fl.delay <= 10 ? 100 : Math.max(0, 100 - (fl.delay - 10) * 2), 0.12);
  sim.stats.flightsToday++; sim.stats.flightsTotal++;
  if (fl.aircraftClass === 'M') sim.stats.flightsM = (sim.stats.flightsM || 0) + 1;
  if (fl.aircraftClass === 'L') sim.stats.flightsL = (sim.stats.flightsL || 0) + 1;
  sim.stats.paxToday += fl.paxBoarded; sim.stats.paxTotal += fl.paxBoarded;
  if (fl.delay > 15) sim.stats.delayedToday++;
  setStatus(ctx, fl, 'departed');
  if (sim.stats.flightsTotal === 1) ctx.notify(`First flight ${fl.code} departed!`, 'good');
}

export function cancelFlight(ctx, fl, reason, { silent = false, noPenalty = false } = {}) {
  if (!isLive(fl)) return;
  const sim = ctx.sim;
  const c = ctx.rt.contractById.get(fl.contractId);
  flightGone(ctx, fl, { cancelled: true });
  if (!noPenalty) {
    ctx.charge(CANCEL_COMP[fl.aircraftClass] * sim.mult.cost, 'penalties');
    if (c) { c.flightsCancelled++; c.satisfaction = Math.max(0, c.satisfaction - 12); }
    emaRating(sim, 'onTime', 0, 0.08);
    sim.stats.cancelledToday++; sim.stats.cancelledTotal++;
  }
  setStatus(ctx, fl, 'cancelled');
  if (!silent && reason) ctx.notify(reason, 'bad');
}

/** Remove old finished flights (keep a day of history for the UI). */
export function pruneFlights(ctx) {
  const now = ctx.now;
  ctx.sim.flights = ctx.sim.flights.filter((f) => isLive(f) || f.dep + (f.delay || 0) > now - 1440);
}

/** Flights that will use a gate soon (for staff priority). */
export function gateDemand(ctx) {
  const now = ctx.now, out = new Map();
  for (const f of ctx.sim.flights) {
    if (f.gateId == null || !isLive(f)) continue;
    const lead = BOARD_LEAD[f.aircraftClass];
    if (f.status === 'boarding' || (f.dep - lead - now < 50 && f.dep - now > -MAX_DELAY)) out.set(f.gateId, (out.get(f.gateId) || 0) + 1);
  }
  return out;
}
