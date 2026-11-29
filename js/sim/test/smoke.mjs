// Node smoke test for the simulation logic (no three.js). Run: node js/sim/test/smoke.mjs [days]
import { game } from '../../core/game.js';
import { init } from '../index.js';
import { OBJECTS } from '../../core/catalog.js';
import { START_MINUTE } from '../../core/constants.js';

let errors = 0;
const origErr = console.error;
console.error = (...a) => { errors++; origErr('[ERR]', ...a); };
const notes = [];
game.events.on('notify', (n) => { notes.push(n); });

init(game);
game.newGame({ name: 'Smoke', seed: 42 });
const sim = () => game.state.sim;
const W = game.state.world;

import { buildDemoAirport, hireDemoStaff, acceptDemoContracts } from './demo.js';
const STRESS = Number(process.argv[3] || 0);
const { gates } = buildDemoAirport(game, { log: true });
const gate = gates[0];
game.sim.refresh();
const I = game.sim.ctx.I;
console.log('runways', I.runways.map((r) => `${r.length}x${r.width} ${r.maxClass}`), 'stands reachable', I.stands.map((s) => s.reachable),
  'gates', I.gates.map((g) => `${g.name} linked=${g.linked} secure=${g.secure} valid=${g.valid}`));
console.log('spawns', I.spawns.map((s) => s.type).join(','), 'roadConnected', I.roadConnected, 'checkins', I.checkins.map((c) => c.sorterId));
console.log('infra ms', game.sim.perf.infraMs.toFixed(1));
console.log('issues:'); for (const i of game.sim.issues()) console.log('  -', i.level, i.text);

hireDemoStaff(game, STRESS ? 2 : 1);
console.log('offers', sim().offers.map((o) => `${o.aircraftClass} ${o.times.length}x ${o.paxPerFlight}pax`));
acceptDemoContracts(game, STRESS);
game.dispatch({ type: 'setSpeed', speed: 8 });

const money0 = sim().money;

const days = Number(process.argv[2] || 3);
const t0 = Date.now();
let maxPax = 0, maxAc = 0, frames = 0, worst = 0, nan = 0;
const statusSeen = new Set();
game.events.on('sim:flight', ({ flight }) => statusSeen.add(flight.status));
while (sim().time.minute < START_MINUTE + days * 1440) {
  const a = Date.now();
  game.sim.update(0.3);
  worst = Math.max(worst, Date.now() - a);
  frames++;
  maxPax = Math.max(maxPax, sim().pax.length);
  maxAc = Math.max(maxAc, sim().aircraft.length);
  if (frames % 200 === 0) {
    for (const e of [...sim().pax, ...sim().staff, ...sim().aircraft, ...sim().vehicles]) if (!Number.isFinite(e.x) || !Number.isFinite(e.z)) nan++;
  }
  if (frames % 1200 === 0) {
    const s = sim();
    console.log(`  ${game.sim.fmtDayTime(s.time.minute)} money=${Math.round(s.money)} pax=${s.pax.length} ac=${s.aircraft.length} veh=${s.vehicles.length} flights done=${s.stats.flightsTotal} stars=${s.rating.stars.toFixed(2)} litter=${s.litter.length}`);
  }
}
const s = sim();
const done = s.flights.filter((f) => f.status === 'departed');
const boarded = done.reduce((a, f) => a + f.paxBoarded, 0);
const booked = done.reduce((a, f) => a + f.paxDep, 0);
console.log('\n=== results ===');
console.log('real time', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'frames', frames, 'worst frame ms', worst);
console.log('flightsTotal', s.stats.flightsTotal, 'cancelled', s.stats.cancelledTotal, 'statuses', [...statusSeen].join(','));
console.log('boarded', boarded, '/', booked, 'missed total', s.stats.missedTotal, 'maxPax', maxPax, 'maxAircraft', maxAc);
console.log('flights detail', done.slice(-6).map((f) => `${f.code} boarded ${f.paxBoarded}/${f.paxDep} bags ${f.bagsLoaded}/${f.bagsTotal} delay ${Math.round(f.delay)} virt ${f.paxVirtual}`));
console.log('money', Math.round(money0), '->', Math.round(s.money), 'ledger days', s.ledger.days.map((x) => x.net));
console.log('rating', JSON.stringify(s.rating));
console.log('objectives done', s.objectives.filter((o) => o.done).map((o) => o.id).join(','));
console.log('staff', s.staff.map((x) => `${x.role}:${x.state}:${Math.round(x.energy)}`).join(' '));
console.log('bad notes', notes.filter((n) => n.level === 'bad').slice(-8).map((n) => n.text));
console.log('warn notes', [...new Set(notes.filter((n) => n.level === 'warn').map((n) => n.text))].slice(0, 10));
const snapF = JSON.stringify(game.sim.netSnapshot(false)).length, snapFull = JSON.stringify(game.sim.netSnapshot(true)).length;
console.log('snapshot sizes fast/full', snapF, snapFull);
// inspect every kind
for (const o of W.objects.values()) game.sim.inspect({ kind: 'object', id: o.id });
if (s.pax[0]) console.log('inspect pax', JSON.stringify(game.sim.inspect({ kind: 'passenger', id: s.pax[0].id })));
console.log('inspect staff', JSON.stringify(game.sim.inspect({ kind: 'staff', id: s.staff[0].id })));
console.log('inspect gate', JSON.stringify(game.sim.inspect({ kind: 'object', id: gate })));
// save/load roundtrip
const ser = JSON.parse(JSON.stringify(game.serialize()));
game.loadSerialized(ser);
for (let i = 0; i < 200; i++) game.sim.update(0.3);
console.log('after reload ok, pax', sim().pax.length, 'flights', sim().stats.flightsTotal);

const fails = [];
if (errors) fails.push(`${errors} console errors`);
if (nan) fails.push(`${nan} NaN positions`);
if (s.stats.flightsTotal < 2) fails.push('too few flights completed');
if (boarded < booked * 0.5) fails.push('too few passengers boarded');
if (!s.ledger.days.length) fails.push('no ledger days');
console.log(fails.length ? '\nFAIL: ' + fails.join('; ') : '\nPASS');
process.exit(fails.length ? 1 : 0);
void OBJECTS;
