// game.sim.inspect / pick. Concise output: short labels, max ~6 stats.
import { OBJECTS, STAFF_ROLES, ZONES } from '../core/catalog.js';
import { AIRCRAFT_CLASSES } from '../core/constants.js';
import { personName } from './rng.js';
import { fmtTime } from './time.js';
import { queueLenOf } from './service.js';
import { standFree, isLive } from './flights.js';
import { classFits } from './infra.js';

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const pct = (v) => Math.round(v) + '%';

export const PAX_STATE = {
  new: 'Arriving', reconsider: 'Thinking', queue: 'Queueing', svc: 'Being served', lane: 'Security', air: 'Airside',
  toSeat: 'Walking', wait: 'Waiting at gate', eat: 'Eating', toBoard: 'Boarding', boardWalk: 'Boarding', bus: 'Apron bus',
  deplane: 'Deplaning', toClaim: 'To baggage claim', claim: 'Waiting for bags', leave: 'Leaving', pickup: 'Waiting for ride',
};
export const STATE_CODES = Object.keys(PAX_STATE);
const STAFF_STATE = {
  arriving: 'Arriving', commute: 'Commuting', toWork: 'Going to work', working: 'Working', idle: 'Idle', toRest: 'Going on break',
  resting: 'On break', toClean: 'Cleaning', cleaning: 'Cleaning', driving: 'Driving',
};
export const FLIGHT_STATUS = {
  scheduled: 'Scheduled', inbound: 'Inbound', landing: 'Landing', taxiIn: 'Taxiing in', atStand: 'At stand', boarding: 'Boarding',
  pushback: 'Pushback', taxiOut: 'Taxiing out', takeoff: 'Take-off', departed: 'Departed', cancelled: 'Cancelled',
};

function flightInfo(ctx, fl) {
  const sim = ctx.sim;
  const airline = sim.airlines.find((a) => a.id === fl.airlineId);
  const stand = ctx.I?.standById.get(fl.standId);
  const gate = ctx.I?.gateById.get(fl.gateId);
  const arrived = fl.parkedAt != null;
  return {
    title: fl.code,
    subtitle: `${airline?.name || ''} · ${AIRCRAFT_CLASSES[fl.aircraftClass].name}`,
    stats: [
      ['Status', FLIGHT_STATUS[fl.status] || fl.status],
      ['Times', `${fmtTime(fl.arr)} → ${fmtTime(fl.dep)}`],
      ['Stand', `${stand?.name || '—'}${gate ? ' · ' + gate.name : ''}`],
      ['Pax', arrived ? `${fl.paxBoarded}/${fl.paxDep} boarded` : `${fl.paxDep} booked`],
      ['Bags', `${fl.bagsLoaded}/${Math.max(fl.bagsTotal, fl.bagsLoaded)}`],
      ['Delay', fl.delay > 0 ? Math.round(fl.delay) + ' min' : (fl.late > 5 && !arrived ? `+${Math.round(fl.late)} late` : 'On time')],
    ],
    bars: [['Boarding', fl.paxDep ? fl.paxBoarded / fl.paxDep : 0], ['Fuel', fl.fuel || 0]],
    actions: [],
  };
}

function objectInfo(ctx, obj) {
  const def = OBJECTS[obj.type];
  if (!def) return null;
  const I = ctx.I, rt = ctx.rt;
  const info = I?.objInfo.get(obj.id);
  const out = { title: def.name, subtitle: def.desc, stats: [], bars: [], actions: [] };
  const S = out.stats;
  const staff = rt.staffAt.get(obj.id);
  const room = info && info.room >= 0 ? I.rooms[info.room] : null;
  if (def.staffRole) S.push(['Staff', staff ? staff.name : 'Unstaffed']);
  if (info && rt.spByObj?.has(obj.id) && def.fn !== 'gate') S.push(['Queue', queueLenOf(rt, obj.id)]);
  const stat = rt.stats.get(obj.id);
  switch (def.fn) {
    case 'checkin':
      if (def.staffRole) S.push(['Baggage', info?.sorterId != null ? 'Connected' : 'No conveyor link']);
      if (stat) S.push(['Served', stat.served]);
      break;
    case 'security': if (stat) S.push(['Screened', stat.served]); break;
    case 'gate': {
      const g = I?.gateById.get(obj.id);
      const stand = g?.standId != null ? I.standById.get(g.standId) : null;
      S.unshift(['Gate', g?.name || '—']);
      S.push(['Stand', stand ? stand.name : 'Not linked']);
      S.push(['Secure', g?.secure ? 'Yes' : 'No']);
      const next = ctx.sim.flights.filter((f) => f.gateId === obj.id && isLive(f)).sort((a, b) => a.dep - b.dep)[0];
      S.push(['Next', next ? `${next.code} ${fmtTime(next.dep)}` : '—']);
      const near = nearestStandFor(ctx, obj);
      if (near && (!stand || near.id !== stand.id)) out.actions.push({ label: `Link ${near.name}`, cmd: { type: 'setObjectData', id: obj.id, key: 'standId', value: near.id } });
      if (stand) out.actions.push({ label: 'Unlink stand', cmd: { type: 'setObjectData', id: obj.id, key: 'standId', value: null } });
      break;
    }
    case 'stand': {
      const st = I?.standById.get(obj.id);
      if (!st) break;
      out.title = st.name;
      S.push(['Class', AIRCRAFT_CLASSES[st.cls].name]);
      S.push(['Taxi route', st.reachable ? 'OK' : 'Not connected']);
      S.push(['Gate', st.gates.length ? st.gates.map((id) => I.gateById.get(id)?.name).join(', ') : 'Nearest gate']);
      const fls = ctx.sim.flights.filter((f) => f.standId === obj.id && isLive(f)).sort((a, b) => a.arr - b.arr);
      const cur = fls.find((f) => f.parkedAt != null);
      S.push(['Now', cur ? `${cur.code} (${FLIGHT_STATUS[cur.status]})` : 'Free']);
      const nx = fls.find((f) => f.parkedAt == null);
      S.push(['Next', nx ? `${nx.code} ${fmtTime(nx.arr)}` : '—']);
      if (st.jetBridge) S.push(['Jet bridge', 'Attached']);
      break;
    }
    case 'sorter': {
      S.push(['Bags waiting', rt.sorterLoad.get(obj.id) || 0]);
      if (stat) S.push(['Sorted', stat.served]);
      S.push(['Apron access', info?.apron ? 'Yes' : 'No']);
      break;
    }
    case 'claim': S.push(['Bags on belt', rt.claimBags.get(obj.id) || 0]); break;
    case 'food': case 'shop': case 'vending': case 'atm':
      if (stat) { S.push(['Customers', stat.served]); S.push(['Revenue', money(stat.revenue)]); }
      break;
    case 'toilet': case 'sink':
      if (room) S.push(['Cleanliness', pct(100 - (ctx.sim.roomDirt[room.first] || 0))]);
      break;
    case 'conveyor': {
      let n = 0; for (const b of ctx.sim.bags) if (b.st === 'belt' && b.tile === obj.y * ctx.N + obj.x) n++;
      S.push(['Bags', n]);
      break;
    }
    case 'tower': S.push(['Status', 'Operational']); break;
    case 'spawn': {
      const ok = I?.spawns.some((s) => s.objId === obj.id);
      S.push(['Road', ok ? 'Connected' : 'Not connected']);
      break;
    }
    default: break;
  }
  if (room) {
    S.push(['Room', `${room.name} (${room.valid ? 'valid' : 'missing ' + room.missing.map((t) => OBJECTS[t]?.name || t).join(', ')})`]);
  } else if (def.zone && info && !info.active) S.push(['Room', `Needs ${ZONES.find((z) => z && z.key === def.zone)?.name} zone`]);
  if (def.upkeep) S.push(['Upkeep', money(def.upkeep) + '/day']);
  out.stats = S.slice(0, 7);
  return out;
}

export function nearestStandFor(ctx, gateObj) {
  const I = ctx.I;
  if (!I) return null;
  const info = I.objInfo.get(gateObj.id);
  if (!info) return null;
  let best = null, bd = 1e9;
  for (const s of I.stands) {
    const taken = I.gates.some((g) => g.standId === s.id && g.id !== gateObj.id);
    const d = Math.hypot(s.cx - info.cx, s.cz - info.cz) + (taken ? 60 : 0) + (s.reachable ? 0 : 40);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

export function inspect(ctx, sel) {
  if (!sel || !ctx.game.state) return null;
  const { kind, id } = sel;
  const sim = ctx.sim, rt = ctx.rt;
  if (kind === 'object') {
    const obj = ctx.game.state.world.objects.get(id);
    return obj ? objectInfo(ctx, obj) : null;
  }
  if (kind === 'aircraft' || kind === 'flight') {
    const fl = sim.flights.find((f) => f.id === id);
    if (!fl) return null;
    const r = flightInfo(ctx, fl);
    if (kind === 'flight' && (fl.status === 'scheduled' || fl.status === 'inbound') && ctx.I) {
      for (const s of ctx.I.stands) {
        if (s.id === fl.standId || !classFits(s.cls, fl.aircraftClass) || !s.reachable || !standFree(ctx, s, fl)) continue;
        r.actions.push({ label: `Use ${s.name}`, cmd: { type: 'assignStand', flightId: fl.id, standId: s.id } });
        if (r.actions.length >= 3) break;
      }
    }
    return r;
  }
  if (kind === 'passenger') {
    const p = rt.paxById.get(id) || rt.client?.people.get(id);
    if (!p) return null;
    const fl = sim.flights.find((f) => f.id === p.fid);
    const gate = fl && ctx.I?.gateById.get(fl.gateId);
    const st = p.st || STATE_CODES[p.sc] || 'new';
    const stats = [
      ['Doing', PAX_STATE[st] || st],
      ['Flight', fl ? `${fl.code} ${p.kind === 'arr' ? 'arrived' : fmtTime(fl.dep)}` : '—'],
    ];
    if (p.kind !== 'arr' && gate) stats.push(['Gate', gate.name]);
    if (p.bag !== undefined) stats.push(['Bags', p.carry ? 'Carrying' : p.bag && p.checked ? 'Checked in' : p.bag ? 'At claim' : 'None']);
    if (p.spent) stats.push(['Spent', money(p.spent)]);
    const bars = [['Mood', (p.mood ?? 60) / 100]];
    if (p.nWc !== undefined) bars.push(['Toilet', 1 - p.nWc], ['Hunger', 1 - p.nFood]);
    return { title: personName(id), subtitle: p.kind === 'arr' ? 'Arriving passenger' : 'Departing passenger', stats, bars, actions: [] };
  }
  if (kind === 'staff') {
    const s = rt.staffById.get(id) || sim.staff.find((x) => x.id === id);
    if (!s) return null;
    const obj = s.assignedId != null ? ctx.game.state.world.objects.get(s.assignedId) : null;
    return {
      title: s.name, subtitle: STAFF_ROLES[s.role]?.name || s.role,
      stats: [['Doing', STAFF_STATE[s.state] || s.state], ['Station', obj ? OBJECTS[obj.type].name : '—'], ['Energy', pct(s.energy)], ['Wage', money(s.wage) + '/day']],
      bars: [['Energy', s.energy / 100]],
      actions: [{ label: 'Fire', cmd: { type: 'fireStaff', id: s.id }, danger: true }],
    };
  }
  return null;
}

// ----------------------------------------------------------------- picking (ray vs bounding spheres)
export function pick(ctx, raycaster, src) {
  const ray = raycaster?.ray;
  if (!ray) return null;
  const o = ray.origin, d = ray.direction;
  let best = null, bt = Infinity;
  const test = (cx, cy, cz, r, kind, id) => {
    const ox = cx - o.x, oy = cy - o.y, oz = cz - o.z;
    const t = ox * d.x + oy * d.y + oz * d.z;
    if (t < 0 || t >= bt) return;
    const d2 = ox * ox + oy * oy + oz * oz - t * t;
    if (d2 <= r * r) { bt = t; best = { kind, id }; }
  };
  src.forEachPerson((p) => { if (!p.hid) test(p.x, p.sit ? 0.35 : 0.48, p.z, 0.38, p.role ? 'staff' : 'passenger', p.id); });
  for (const a of src.aircraft()) {
    if (a.hid) continue;
    const C = AIRCRAFT_CLASSES[a.cls] || AIRCRAFT_CLASSES.S;
    const fx = Math.sin(a.h), fz = Math.cos(a.h);
    const r = C.length * 0.16;
    for (const k of [-0.32, 0, 0.32]) test(a.x + fx * C.length * k, (a.y || 0) + r * 0.8, a.z + fz * C.length * k, r, 'aircraft', a.id);
  }
  return best;
}
