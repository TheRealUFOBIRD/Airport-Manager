// Default sim state (plain JSON) + migration for older/partial saves.
import { START_MONEY, START_MINUTE, MAP_SIZE } from '../core/constants.js';
import { BASE_STAFF_LIMIT } from '../core/catalog.js';
import { DIFFICULTY, LOAN_RATE } from './config.js';
import { makeAirlines } from './airlines.js';
import { makeObjectives } from './objectives.js';

export function defaultSim(opts = {}, seed = 1) {
  const difficulty = DIFFICULTY[opts.difficulty] ? opts.difficulty : 'normal';
  const D = DIFFICULTY[difficulty];
  const money = Number.isFinite(opts.startMoney) ? opts.startMoney : Math.round(START_MONEY * D.money);
  const sim = {
    time: { minute: START_MINUTE, speed: 1 },
    money,
    unlocks: {},
    loan: { balance: 0, dailyRate: LOAN_RATE[difficulty] },
    ledger: { today: { income: {}, expense: {} }, days: [] },
    rating: { stars: 1, satisfaction: 70, onTime: 80, cleanliness: 80, security: 60, facilities: 20, airlines: 60, score: 50 },
    airlines: [],
    offers: [],
    contracts: [],
    flights: [],
    staff: [],
    staffLimit: BASE_STAFF_LIMIT,
    stats: {
      paxToday: 0, paxTotal: 0, flightsToday: 0, flightsTotal: 0, paxArrToday: 0, missedToday: 0, missedTotal: 0,
      delayedToday: 0, cancelledToday: 0, cancelledTotal: 0, retailToday: 0, activePax: 0, avgMood: 70,
    },
    objectives: makeObjectives(),
    // ---- extensions (sim-internal, documented in report)
    difficulty, mult: { income: D.income, cost: D.cost },
    rng: (seed >>> 0) || 1,
    nextId: 1,
    wind: 0,
    pax: [], bags: [], litter: [], aircraft: [], vehicles: [],
    roomDirt: {},
    negDays: 0,
    log: [],
    queueState: {},
  };
  sim.airlines = makeAirlines(sim);
  return sim;
}

/** Fill missing fields so any older or partial state works. */
export function migrate(sim, seed = 1) {
  const d = defaultSim({}, seed);
  for (const k of Object.keys(d)) {
    if (sim[k] === undefined || sim[k] === null) sim[k] = d[k];
  }
  for (const k of Object.keys(d.stats)) if (sim.stats[k] === undefined) sim.stats[k] = d.stats[k];
  for (const k of Object.keys(d.rating)) if (sim.rating[k] === undefined) sim.rating[k] = d.rating[k];
  if (!sim.time.speed && sim.time.speed !== 0) sim.time.speed = 1;
  if (!sim.ledger.today) sim.ledger.today = { income: {}, expense: {} };
  if (!Array.isArray(sim.ledger.days)) sim.ledger.days = [];
  if (!sim.airlines.length) sim.airlines = makeAirlines(sim);
  // objectives: add new ones from newer versions, keep done flags
  const have = new Map(sim.objectives.map((o) => [o.id, o]));
  sim.objectives = makeObjectives().map((o) => (have.has(o.id) ? { ...o, done: have.get(o.id).done } : o));
  // sanity for agents
  const ok = (v) => Number.isFinite(v) && v >= -50 && v <= MAP_SIZE + 400;
  sim.pax = sim.pax.filter((p) => ok(p.x) && ok(p.z));
  for (const s of sim.staff) { if (!ok(s.x) || !ok(s.z)) { s.x = MAP_SIZE / 2; s.z = MAP_SIZE / 2; s.state = 'idle'; s.path = null; } }
  return sim;
}
