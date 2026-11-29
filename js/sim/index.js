// Simulation entry point: builds game.sim (ARCHITECTURE.md §6), registers sim commands, runs the fixed-step loop.
// Logic modules are three.js-free; views are loaded lazily once game.renderer.scene exists.
import { MAP_SIZE, GAME_MINUTES_PER_SECOND } from '../core/constants.js';
import { STAFF_ROLES, OBJECTS } from '../core/catalog.js';
import { TICK, MAX_TICKS_PER_FRAME, PATH_BUDGET } from './config.js';
import { makeRng } from './rng.js';
import { dayOf, fmtTime, fmtDayTime } from './time.js';
import { Pathfinder } from './pathfinding.js';
import { analyze } from './infra.js';
import { defaultSim, migrate } from './setup.js';
import { generateOffers, dailyContracts } from './airlines.js';
import { generateFlights, assignStands, updateFlights, cancelFlight, pruneFlights, refreshGate, isLive } from './flights.js';
import { updateAircraft, rebuildLocks } from './aircraft.js';
import { updateVehicles } from './vehicles.js';
import { updatePassengers, spawnDepartures, landsideDrop } from './passengers.js';
import { updateStaff, assignStaff } from './staff.js';
import { updateBags, vehicleAct as baggageAct } from './baggage.js';
import { rebuildServicePoints, rebuildQueues, updateService } from './service.js';
import { recordMoney, chargeDaily, closeDay, maxLoan, upgradeState } from './economy.js';
import { updateRating } from './rating.js';
import { checkObjectives } from './objectives.js';
import { inspect as doInspect, pick as doPick } from './inspect.js';
import { netSnapshot as snap, netApply as apply, clientAlpha } from './net.js';
import { registerSimCommands } from './commands.js';

const N = MAP_SIZE, NN = N * N;
const INCOME_MULT = new Set(['passengerFees', 'landingFees', 'retail', 'food', 'parking']);
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function init(game) {
  const pf = new Pathfinder();
  const rt = {};
  const ctx = {
    game, pf, rt, I: null, N,
    get sim() { return game.state?.sim; },
    get now() { return game.state.sim.time.minute; },
    rand: Math.random,
    newId() { const s = game.state.sim; return s.nextId++; },
    notify(text, level = 'info', x, y) {
      const extra = x != null ? { x, y } : {};
      game.notify(text, level, extra);
      const log = game.state?.sim?.log;
      if (log) { log.push({ t: game.state.sim.time.minute, text, level }); if (log.length > 60) log.splice(0, log.length - 60); }
    },
    earn(amount, cat) {
      if (!(amount > 0)) return;
      const m = INCOME_MULT.has(cat) ? game.state.sim.mult.income : 1;
      game.earn(Math.round(amount * m), cat);
    },
    charge(amount, cat) {
      amount = Math.round(amount);
      if (!(amount > 0)) return;
      game.state.sim.money -= amount;
      game.events.emit('money:changed', { delta: -amount, category: cat });
    },
    generateFlights: () => generateFlights(ctx),
    cancelFlight: (fl, reason, opts) => cancelFlight(ctx, fl, reason, opts),
    vehicleAct(v, leg, fl) {
      if (leg.act === 'drop') return landsideDrop(ctx, v);
      return baggageAct(ctx, v, leg, fl);
    },
    rebuildIndexes,
  };
  let acc = 0, tickCount = 0;
  let dirty = true, dirtyAt = 0, dirtyTicks = 0;
  let views = null, viewsLoading = false;
  const perf = { tickMs: 0, infraMs: 0, ticks: 0, frameMs: 0 };

  function resetRuntime() {
    rt.paxById = new Map(); rt.staffById = new Map(); rt.acById = new Map(); rt.flightById = new Map(); rt.contractById = new Map();
    rt.sps = new Map(); rt.spByObj = new Map(); rt.seatOcc = new Map(); rt.staffAt = new Map(); rt.rwLock = new Map(); rt.rwById = new Map();
    rt.flightCounts = new Map(); rt.sorterLoad = new Map(); rt.sorterAcc = new Map(); rt.claimBags = new Map();
    rt.beltOcc = new Uint8Array(NN); rt.litterGrid = new Uint16Array(NN); rt.litterDirty = true;
    rt.stats = new Map();
    rt.objStat = (id) => { let s = rt.stats.get(id); if (!s) { s = { served: 0, revenue: 0 }; rt.stats.set(id, s); } return s; };
    rt.client = null; rt.paxDead = false;
  }
  resetRuntime();

  function rebuildIndexes() {
    const sim = ctx.sim;
    if (!sim) return;
    rt.paxById.clear(); for (const p of sim.pax || []) rt.paxById.set(p.id, p);
    rt.staffById.clear(); for (const s of sim.staff || []) rt.staffById.set(s.id, s);
    rt.acById.clear(); for (const a of sim.aircraft || []) rt.acById.set(a.id, a);
    rt.flightById.clear(); for (const f of sim.flights || []) rt.flightById.set(f.id, f);
    rt.contractById.clear(); for (const c of sim.contracts || []) rt.contractById.set(c.id, c);
  }

  function rebuildInfra() {
    const t0 = nowMs();
    const sim = ctx.sim;
    ctx.I = analyze(game.state.world, sim);
    pf.clear();
    rt.rwById = new Map(ctx.I.runways.map((r) => [r.id, r]));
    rebuildServicePoints(ctx);
    if (sim && !game.isClient) {
      sim.staffLimit = ctx.I.staffLimit;
      // seats that disappeared
      const seatKeys = new Set(ctx.I.seats.map((s) => s.key));
      for (const [k, id] of rt.seatOcc) if (!seatKeys.has(k)) { rt.seatOcc.delete(k); const p = rt.paxById.get(id); if (p) { p.seat = -1; p.sit = false; if (p.st === 'wait' || p.st === 'eat') p.st = 'air'; } }
      for (const f of sim.flights) if (f.status === 'scheduled' || f.status === 'inbound') refreshGate(ctx, f);
    }
    rt.litterDirty = true;
    dirty = false; dirtyTicks = 0;
    perf.infraMs = nowMs() - t0;
  }
  const markDirty = () => { if (!dirty) { dirty = true; dirtyAt = nowMs(); dirtyTicks = 0; } };

  function rebuildLitterGrid() {
    const g = rt.litterGrid; g.fill(0);
    for (const l of ctx.sim.litter) { const tx = Math.floor(l.x), tz = Math.floor(l.z); if (tx >= 0 && tz >= 0 && tx < N && tz < N) g[tz * N + tx]++; }
    rt.litterDirty = false;
  }

  // ------------------------------------------------------------------ fixed step
  function midnight(prevDay) {
    const sim = ctx.sim;
    chargeDaily(ctx);
    closeDay(ctx, prevDay);
    dailyContracts(ctx);
    for (const k of ['paxToday', 'flightsToday', 'paxArrToday', 'missedToday', 'delayedToday', 'cancelledToday', 'retailToday']) sim.stats[k] = 0;
    if (ctx.rand() < 0.3) sim.wind = sim.wind ? 0 : 1;
    rebuildIndexes();
    generateFlights(ctx);
    rebuildIndexes();
  }

  function tick() {
    const sim = ctx.sim;
    const prev = sim.time.minute;
    sim.time.minute = Math.round((prev + TICK) * 100) / 100;
    tickCount++;
    if (dayOf(sim.time.minute) > dayOf(prev)) midnight(dayOf(prev));
    const minute = tickCount % 10 === 0;
    updateFlights(ctx, TICK);
    rebuildFlightIndexIfNeeded();
    updateAircraft(ctx, TICK);
    updateVehicles(ctx, TICK);
    updateService(ctx, TICK);
    updatePassengers(ctx, TICK, tickCount % 10);
    updateStaff(ctx, TICK);
    updateBags(ctx, TICK);
    if (minute) {
      spawnDepartures(ctx);
      assignStaff(ctx);
      updateRating(ctx);
      if (rt.litterDirty) rebuildLitterGrid();
      for (const p of sim.pax) if (p.dead) rt.paxDead = true;
    }
    if (tickCount % 50 === 0) {
      assignStands(ctx);
      checkObjectives(ctx);
      if (sim.stats.flightsM === undefined) { sim.stats.flightsM = 0; sim.stats.flightsL = 0; }
    }
    if (tickCount % 600 === 0) { pruneFlights(ctx); generateFlights(ctx); rebuildIndexes(); }
  }
  let flightLen = -1;
  function rebuildFlightIndexIfNeeded() {
    const sim = ctx.sim;
    if (sim.flights.length !== flightLen) {
      flightLen = sim.flights.length;
      rt.flightById.clear(); for (const f of sim.flights) rt.flightById.set(f.id, f);
      rt.contractById.clear(); for (const c of sim.contracts) rt.contractById.set(c.id, c);
    }
  }

  // ------------------------------------------------------------------ views
  function renderSource() {
    if (game.isClient) {
      const cl = rt.client;
      return {
        alpha: clientAlpha(ctx),
        forEachPerson: (cb) => { if (cl) for (const p of cl.people.values()) cb(p); },
        aircraft: () => (cl ? cl.aircraft.values() : []),
        vehicles: () => (cl ? cl.vehicles.values() : []),
        bags: () => (cl ? cl.bags : []),
        litter: () => (cl ? cl.litter : []),
        claimBags: rt.claimBags, I: ctx.I,
      };
    }
    const sim = ctx.sim;
    return {
      alpha: Math.min(1, acc / TICK),
      forEachPerson: (cb) => { for (const p of sim.pax) cb(p); for (const s of sim.staff) cb(s); },
      aircraft: () => sim.aircraft,
      vehicles: () => sim.vehicles,
      bags: () => sim.bags,
      litter: () => sim.litter,
      claimBags: rt.claimBags, I: ctx.I,
    };
  }
  function updateViews(dt) {
    if (!game.renderer?.scene || typeof window === 'undefined') return;
    if (!views && !viewsLoading) {
      viewsLoading = true;
      import('./views/index.js').then((m) => { views = m.createViews(game, ctx); }).catch((e) => { console.error('sim views failed', e); });
      return;
    }
    if (views && game.state) { try { views.update(dt, renderSource()); } catch (e) { console.error('sim views', e); } }
  }

  // ------------------------------------------------------------------ events
  for (const ev of ['world:changed', 'object:added', 'object:removed', 'object:changed', 'plots:changed']) game.events.on(ev, markDirty);
  game.events.on('money:changed', ({ delta, category }) => { if (!game.isClient && game.state?.sim?.ledger) recordMoney(game.state.sim, delta, category); });
  game.events.on('select', (sel) => { views?.setSelection?.(sel); });

  registerSimCommands(ctx);

  // ------------------------------------------------------------------ API
  game.sim = {
    ctx, perf,
    setupNewGame(state, opts = {}) {
      state.sim = defaultSim(opts, state.meta?.seed ?? 1);
    },
    onStateLoaded(state) {
      resetRuntime();
      if (!state.sim || !state.sim.time) state.sim = defaultSim({}, state.meta?.seed ?? 1);
      migrate(state.sim, state.meta?.seed ?? 1);
      ctx.rand = makeRng(state.sim);
      rebuildIndexes();
      flightLen = -1;
      acc = 0;
      rebuildInfra();
      rebuildQueues(ctx);
      for (const p of state.sim.pax) if (p.seat >= 0) rt.seatOcc.set(p.seat, p.id);
      rebuildLocks(ctx);
      assignStaff(ctx);
      if (!game.isClient && !state.sim.initDone) {
        state.sim.initDone = true;
        generateOffers(ctx, 3, { cls: 'S', minStars: 0 });
        checkObjectives(ctx);
      }
      views?.reset?.();
    },
    update(dt) {
      if (!game.state?.sim?.time) return;
      const t0 = nowMs();
      const sim = ctx.sim;
      if (dirty) { dirtyTicks++; if (!ctx.I || nowMs() - dirtyAt > 250 || dirtyTicks > 30) rebuildInfra(); }
      pf.resetBudget(PATH_BUDGET);
      acc += dt * GAME_MINUTES_PER_SECOND * (sim.time.speed || 0);
      let n = 0;
      const tt = nowMs();
      while (acc >= TICK && n < MAX_TICKS_PER_FRAME) { tick(); acc -= TICK; n++; }
      if (n >= MAX_TICKS_PER_FRAME) acc = Math.min(acc, TICK * 0.99);
      if (n) { perf.tickMs = (nowMs() - tt) / n; perf.ticks = n; }
      updateViews(dt);
      perf.frameMs = nowMs() - t0;
    },
    clientUpdate(dt) {
      if (!game.state) return;
      if (dirty && (nowMs() - dirtyAt > 250 || !ctx.I)) rebuildInfra();
      updateViews(dt);
    },
    netSnapshot(full) { return game.state?.sim ? snap(ctx, !!full) : {}; },
    netApply(d) { apply(ctx, d); },
    pick(raycaster) { return game.state ? doPick(ctx, raycaster, renderSource()) : null; },
    inspect(sel) { try { return doInspect(ctx, sel); } catch (e) { console.error('inspect', e); return null; } },
    issues() { return game.state && ctx.I ? issues() : []; },
    rooms() {
      if (!ctx.I) return [];
      return ctx.I.rooms.map((r) => ({ zone: r.zone, key: r.key, name: r.name, size: r.size, valid: r.valid, missing: r.missing.slice(), secure: r.secure, x: Math.floor(r.cx), y: Math.floor(r.cy) }));
    },
    // ---- extensions for UI / renderer
    refresh() { if (game.state) rebuildInfra(); },
    secureMap() { return ctx.I?.secure || null; },          // Uint8Array per tile: 0 none, 1 landside, 2 airside, 3 security lane
    runways() { return ctx.I?.runways || []; },
    stands() { return (ctx.I?.stands || []).map((s) => ({ id: s.id, name: s.name, cls: s.cls, reachable: s.reachable, gates: s.gates.slice(), x: s.cx, y: s.cz })); },
    gates() { return (ctx.I?.gates || []).map((g) => ({ id: g.id, name: g.name, standId: g.standId, valid: g.valid, secure: g.secure })); },
    gateways() { return (ctx.I?.gateways || []).map((g) => ({ id: g.id, name: g.name, owned: g.owned, connected: g.connected })); },
    maxLoan() { return game.state ? maxLoan(ctx) : 0; },
    upgradeStatus(u) { return game.state ? upgradeState(ctx, u) : { ok: false }; },
    fmtTime, fmtDayTime,
  };

  function issues() {
    const I = ctx.I, sim = ctx.sim;
    const out = I.issues.slice();
    const byRole = {};
    for (const info of I.objInfo.values()) {
      const role = info.def.staffRole;
      if (!role || !info.active) continue;
      if (info.fn === 'gate' || info.fn === 'info') continue; // gates are staffed on demand
      if (!rt.staffAt.has(info.id)) byRole[role] = (byRole[role] || 0) + 1;
    }
    for (const [role, n] of Object.entries(byRole)) {
      const have = sim.staff.filter((s) => s.role === role).length;
      out.push({ level: have ? 'info' : 'warn', text: `${n} ${OBJECTS_BY_ROLE(role)} unstaffed — hire ${STAFF_ROLES[role].name}s.` });
    }
    if (I.gates.length && !sim.staff.some((s) => s.role === 'gate')) out.push({ level: 'warn', text: 'No gate agents: boarding is very slow.' });
    if (I.fnList('sorter').length && !sim.staff.some((s) => s.role === 'baggage')) out.push({ level: 'warn', text: 'No baggage handlers: bags are sorted and loaded slowly.' });
    if (sim.litter.length > 40 && !sim.staff.some((s) => s.role === 'janitor')) out.push({ level: 'warn', text: 'Litter piling up: hire janitors.' });
    if (sim.money < 0) out.push({ level: 'error', text: 'You are in debt.' });
    if (sim.staff.length > sim.staffLimit) out.push({ level: 'warn', text: `Over staff limit (${sim.staff.length}/${sim.staffLimit}).` });
    return out;
  }
  const OBJECTS_BY_ROLE = (role) => ({ checkin: 'check-in desk(s)', security: 'security checkpoint(s)', gate: 'gate desk(s)', baggage: 'baggage sorter(s)' }[role] || 'station(s)');
  void OBJECTS; void isLive;
}
