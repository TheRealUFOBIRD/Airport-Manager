// Fictional airlines, contract offers and contract lifecycle.
import { AIRCRAFT_CLASSES } from '../core/constants.js';
import { CLASS_FEES, CLASS_RANK, NIGHT_START, NIGHT_END, CANCEL_COMP } from './config.js';
import { makeRng, rint, rrange } from './rng.js';
import { dayOf, minuteOfDay, isNight, fmtTime } from './time.js';

// All names are invented. tier = largest class flown (1 S, 2 M, 3 L).
const AIRLINE_DEFS = [
  ['Bluefinch Air', 'BF', '#2f6fd6', '#f2c14e', 1],
  ['Corvane Airways', 'CV', '#9b2335', '#e8e2d0', 2],
  ['Duskwing Regional', 'DW', '#4b3f72', '#f08a4b', 1],
  ['Emberfield Air', 'EF', '#d9572b', '#2b2d33', 2],
  ['Fernhollow Express', 'FH', '#2e8b57', '#f4f1e8', 1],
  ['Glimmerjet', 'GJ', '#e0b22c', '#1f3a5f', 2],
  ['Halcyra Airlines', 'HY', '#1d7f8c', '#f5f5f5', 3],
  ['Ironvale Air', 'IV', '#5c6570', '#d93a3a', 2],
  ['Juniperline', 'JL', '#6a9a3a', '#22303c', 1],
  ['Kestova Airways', 'KV', '#c23b6e', '#f7e9ee', 3],
  ['Lumora Air', 'LM', '#7a4fd0', '#ffd166', 2],
  ['Northgale Airways', 'NG', '#1b3b6f', '#8ecae6', 3],
  ['Oakridge Connect', 'OC', '#8a5a2b', '#efe6d8', 1],
  ['Pelirra Pacific', 'PP', '#0f9d8a', '#ff7f50', 3],
];

export function makeAirlines(sim) {
  const rand = makeRng({ rng: (sim.rng ^ 0xa5a5) >>> 0 });
  return AIRLINE_DEFS.map(([name, code, color, color2, tier], i) => ({
    id: i + 1, name, code, color, color2, tier, relation: Math.round(45 + rand() * 20),
  }));
}

const CLASSES = ['S', 'M', 'L'];
export const MIN_STARS = { S: 0, M: 1.5, L: 3 };

function allowedClasses(sim) {
  const out = ['S'];
  if (sim.unlocks.medium) out.push('M');
  if (sim.unlocks.large) out.push('L');
  return out;
}

function nightAllowed(ctx) { return !!(ctx.sim.unlocks.nightops && ctx.I?.nightCapable); }

/** Pick daily departure times (minute of day) that respect night restrictions. */
function pickTimes(ctx, cls, count) {
  const rand = ctx.rand;
  const ta = AIRCRAFT_CLASSES[cls].turnaround;
  const night = nightAllowed(ctx);
  const lo = night ? ta + 10 : NIGHT_END + ta + 30;
  const hi = night ? 1440 - 10 : NIGHT_START - 10;
  const out = [];
  for (let tries = 0; out.length < count && tries < 60; tries++) {
    const t = Math.round((lo + rand() * (hi - lo)) / 5) * 5;
    if (out.every((o) => Math.abs(o - t) >= 150)) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

export function requirementsFor(cls, times = []) {
  const req = [`Runway ≥ ${AIRCRAFT_CLASSES[cls].minRunway} tiles`, `${AIRCRAFT_CLASSES[cls].name} stand`, 'Control tower'];
  if (cls !== 'S') req.push('Fire station');
  if (times.some((t) => isNight(t))) req.push('Night operations + runway lights');
  return req;
}

export function makeOffer(ctx, { cls = null, airline = null, minStars = null, renewal = null } = {}) {
  const sim = ctx.sim, rand = ctx.rand;
  const stars = sim.rating.stars;
  if (!cls) {
    const allowed = allowedClasses(sim);
    const w = allowed.map((c) => (c === 'S' ? 1 : c === 'M' ? 1.3 : 1.1));
    let r = rand() * w.reduce((a, b) => a + b, 0);
    cls = allowed[0];
    for (let i = 0; i < allowed.length; i++) { r -= w[i]; if (r <= 0) { cls = allowed[i]; break; } }
  }
  if (!airline) {
    const cands = sim.airlines.filter((a) => a.tier >= CLASS_RANK[cls]);
    const busy = new Set(sim.offers.map((o) => o.airlineId));
    const pool = cands.filter((a) => !busy.has(a.id));
    const list = pool.length ? pool : cands;
    let tot = list.reduce((s, a) => s + 10 + a.relation, 0), r = rand() * tot;
    airline = list[0];
    for (const a of list) { r -= 10 + a.relation; if (r <= 0) { airline = a; break; } }
  }
  const aspirational = minStars == null && rand() < 0.18;
  const ms = minStars ?? Math.max(MIN_STARS[cls], aspirational ? Math.floor(stars) + 1 : 0);
  const freq = Math.min(3, 1 + (rand() < 0.25 + stars * 0.1 ? 1 : 0) + (stars >= 3 && rand() < 0.3 ? 1 : 0));
  const times = renewal ? renewal.times.slice() : pickTimes(ctx, cls, freq);
  if (!times.length) return null;
  const [p0, p1] = AIRCRAFT_CLASSES[cls].pax;
  const fees = CLASS_FEES[cls];
  const bonus = 1 + 0.04 * stars + (aspirational ? 0.12 : 0) + (renewal ? 0.06 : 0);
  const offer = {
    id: ctx.newId(),
    airlineId: airline.id,
    aircraftClass: cls,
    times,
    paxPerFlight: renewal ? renewal.paxPerFlight : Math.round(p0 + (p1 - p0) * rrange(rand, 0.3, 1)),
    payPerPax: Math.round(rrange(rand, fees.pay[0], fees.pay[1]) * bonus),
    landingFee: Math.round(rrange(rand, fees.landing[0], fees.landing[1]) * bonus / 50) * 50,
    durationDays: renewal ? Math.min(30, (renewal.endDay - renewal.startDay) + 3) : rint(rand, 5, 10) + Math.round(stars * 2),
    expiresAt: sim.time.minute + 1440 * (renewal ? 1.5 : rint(rand, 1, 2)),
    minStars: Math.round(ms * 2) / 2,
    requirements: requirementsFor(cls, times),
  };
  if (renewal) offer.renewalOf = renewal.id;
  return offer;
}

export function generateOffers(ctx, n, opts = {}) {
  for (let i = 0; i < n; i++) {
    if (ctx.sim.offers.length >= 8) break;
    const o = makeOffer(ctx, opts);
    if (o) ctx.sim.offers.push(o);
  }
}

export function acceptOffer(ctx, offerId) {
  const sim = ctx.sim;
  const i = sim.offers.findIndex((o) => o.id === offerId);
  if (i < 0) return { ok: false, reason: 'Offer no longer available' };
  const o = sim.offers[i];
  if (sim.rating.stars + 1e-6 < o.minStars) return { ok: false, reason: `Requires ${o.minStars} stars` };
  if (o.aircraftClass === 'M' && !sim.unlocks.medium) return { ok: false, reason: 'Requires Narrow-body Operations upgrade' };
  if (o.aircraftClass === 'L' && !sim.unlocks.large) return { ok: false, reason: 'Requires Wide-body Operations upgrade' };
  sim.offers.splice(i, 1);
  const today = dayOf(sim.time.minute);
  const airline = sim.airlines.find((a) => a.id === o.airlineId);
  const c = {
    id: ctx.newId(), airlineId: o.airlineId, aircraftClass: o.aircraftClass, times: o.times.slice(),
    paxPerFlight: o.paxPerFlight, payPerPax: o.payPerPax, landingFee: o.landingFee,
    startDay: today, endDay: today + o.durationDays, satisfaction: 70,
    flightsDone: 0, flightsLate: 0, flightsCancelled: 0,
    flightNos: o.times.map(() => rint(ctx.rand, 100, 989)), lastGen: sim.time.minute,
  };
  sim.contracts.push(c);
  if (airline) airline.relation = Math.min(100, airline.relation + 3);
  ctx.notify(`Contract signed with ${airline?.name || 'airline'}: ${o.times.length}× daily ${AIRCRAFT_CLASSES[o.aircraftClass].name}.`, 'good');
  ctx.generateFlights();
  return { ok: true, contractId: c.id };
}

export function cancelContract(ctx, contractId, { penalty = true, reason = null } = {}) {
  const sim = ctx.sim;
  const i = sim.contracts.findIndex((c) => c.id === contractId);
  if (i < 0) return { ok: false, reason: 'No such contract' };
  const c = sim.contracts[i];
  const airline = sim.airlines.find((a) => a.id === c.airlineId);
  if (penalty) {
    const fee = contractPenalty(c);
    ctx.charge(fee, 'penalties');
    if (airline) airline.relation = Math.max(0, airline.relation - 20);
  }
  sim.contracts.splice(i, 1);
  for (const f of sim.flights) {
    if (f.contractId === c.id && (f.status === 'scheduled' || f.status === 'inbound') && !ctx.rt.acById.has(f.id)) ctx.cancelFlight(f, null, { silent: true, noPenalty: true });
  }
  if (reason) ctx.notify(reason, 'bad');
  return { ok: true };
}

export function contractPenalty(c) {
  return Math.round((c.landingFee * c.times.length * 3 + CANCEL_COMP[c.aircraftClass] * 2) / 100) * 100;
}

/** Daily: expire offers, end/terminate contracts, renewals, new offers. */
export function dailyContracts(ctx) {
  const sim = ctx.sim, rand = ctx.rand;
  const today = dayOf(sim.time.minute);
  for (const c of sim.contracts.slice()) {
    const airline = sim.airlines.find((a) => a.id === c.airlineId);
    if (airline) airline.relation = Math.max(0, Math.min(100, airline.relation + (c.satisfaction - 55) * 0.08));
    if (today >= c.endDay) {
      sim.contracts.splice(sim.contracts.indexOf(c), 1);
      if (c.satisfaction >= 55) {
        const o = makeOffer(ctx, { cls: c.aircraftClass, airline, minStars: 0, renewal: c });
        if (o) { sim.offers.unshift(o); ctx.notify(`${airline?.name} contract ended — they offer a renewal.`, 'info'); }
      } else ctx.notify(`${airline?.name} contract ended. They were not satisfied enough to renew.`, 'warn');
      continue;
    }
    if (c.satisfaction < 28 && rand() < 0.3) {
      cancelContract(ctx, c.id, { penalty: false, reason: `${airline?.name} terminated their contract (satisfaction ${Math.round(c.satisfaction)}%).` });
      if (airline) airline.relation = Math.max(0, airline.relation - 10);
    }
  }
  sim.offers = sim.offers.filter((o) => o.expiresAt > sim.time.minute);
  const stars = sim.rating.stars;
  generateOffers(ctx, 2 + Math.floor(stars * 0.8));
}

export function contractLabel(sim, c) {
  const a = sim.airlines.find((x) => x.id === c.airlineId);
  return `${a?.name || '?'} · ${c.times.map(fmtTime).join(', ')}`;
}
export { minuteOfDay };
