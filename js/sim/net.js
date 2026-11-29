// Host -> client sim snapshots. Fast snapshot: compact arrays for rendering. Full: whole sim JSON
// minus bulky agent arrays (those travel in the fast snapshot).
import { STATE_CODES } from './inspect.js';
import { ROLE_IDS } from './staff.js';
import { cartPoses } from './vehicles.js';

const HEAVY = new Set(['pax', 'bags', 'litter', 'aircraft', 'vehicles']);
const VTYPES = ['stairs', 'fuel', 'catering', 'pushback', 'tug', 'car', 'taxi', 'bus'];
const VMODEL = { stairs: 'stairs_truck', fuel: 'fuel_truck', catering: 'catering_truck', pushback: 'pushback_tug', tug: 'baggage_tug', car: 'car', taxi: 'taxi', bus: 'bus' };
const CLS = ['S', 'M', 'L'];
const q = (v, s) => Math.round(v * s);

function personFlags(p, staff) {
  let f = (p.hid ? 1 : 0) | (p.sit ? 2 : 0) | (p.carry ? 4 : 0);
  if (staff) f |= 8 | ((ROLE_IDS.indexOf(p.role) & 7) << 4);
  f |= (Math.max(0, Math.min(127, Math.round(p.mood ?? 70))) << 7);
  if (!staff) f |= ((Math.max(0, STATE_CODES.indexOf(p.st)) & 31) << 14);
  if (!staff && p.kind === 'arr') f |= 1 << 19;
  return f;
}

export function netSnapshot(ctx, full) {
  const sim = ctx.sim;
  if (!sim) return {};
  const out = { t: sim.time.minute, sp: sim.time.speed, m: Math.round(sim.money), st: sim.rating.stars };
  const ag = [];
  for (const p of sim.pax) ag.push(p.id, q(p.x, 20), q(p.z, 20), q(p.h, 40), personFlags(p, false), p.fid);
  for (const s of sim.staff) ag.push(s.id, q(s.x, 20), q(s.z, 20), q(s.h, 40), personFlags(s, true), 0);
  out.ag = ag;
  const ac = [];
  for (const a of sim.aircraft) ac.push(a.id, q(a.x, 20), q(a.y, 20), q(a.z, 20), q(a.h, 100), q(a.pitch, 100), (a.gear ? 1 : 0) | (a.hid ? 2 : 0), CLS.indexOf(a.cls));
  out.ac = ac;
  out.vh = sim.vehicles.map((v) => {
    const r = [v.id, VTYPES.indexOf(v.type), q(v.x, 20), q(v.z, 20), q(v.h, 40), v.tint || 0];
    if (v.type === 'tug') for (const [x, z, h] of cartPoses(v, v.carts || 2)) r.push(q(x, 20), q(z, 20), q(h, 40));
    return r;
  });
  const bg = [];
  for (const b of sim.bags) if (b.st === 'belt') bg.push(q(b.x, 20), q(b.z, 20));
  out.bg = bg;
  const lt = [];
  for (const l of sim.litter) lt.push(q(l.x, 10), q(l.z, 10));
  out.lt = lt;
  out.cb = [...ctx.rt.claimBags].flat();
  if (full) {
    const s = {};
    for (const k of Object.keys(sim)) if (!HEAVY.has(k)) s[k] = sim[k];
    out.sim = JSON.parse(JSON.stringify(s));
  }
  return out;
}

/** Client side: apply a snapshot into proxies used by the views (interpolated by clientAlpha). */
export function netApply(ctx, d) {
  const game = ctx.game;
  if (!game.state || !d) return;
  const cl = ctx.rt.client || (ctx.rt.client = { people: new Map(), aircraft: new Map(), vehicles: new Map(), bags: [], litter: [], last: 0, interval: 100 });
  if (d.sim) {
    const sim = game.state.sim;
    for (const k of Object.keys(d.sim)) sim[k] = d.sim[k];
    ctx.rebuildIndexes?.();
  }
  const sim = game.state.sim;
  if (d.t != null) { sim.time = sim.time || {}; sim.time.minute = d.t; sim.time.speed = d.sp; }
  if (d.m != null) sim.money = d.m;
  if (d.st != null && sim.rating) sim.rating.stars = d.st;
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (cl.last) cl.interval = Math.max(40, Math.min(400, cl.interval * 0.8 + (now - cl.last) * 0.2));
  cl.last = now;
  if (d.ag) {
    const seen = new Set();
    for (let i = 0; i < d.ag.length; i += 6) {
      const id = d.ag[i]; seen.add(id);
      let p = cl.people.get(id);
      const x = d.ag[i + 1] / 20, z = d.ag[i + 2] / 20, h = d.ag[i + 3] / 40, f = d.ag[i + 4];
      if (!p) { p = { id, x, z, h }; cl.people.set(id, p); }
      p.px = p.x; p.pz = p.z; p.ph = p.h; p.x = x; p.z = z; p.h = h;
      p.hid = !!(f & 1); p.sit = !!(f & 2); p.carry = !!(f & 4);
      p.role = (f & 8) ? ROLE_IDS[(f >> 4) & 7] : undefined;
      p.mood = (f >> 7) & 127; p.sc = (f >> 14) & 31; p.st = STATE_CODES[p.sc];
      p.kind = (f >> 19) & 1 ? 'arr' : 'dep'; p.fid = d.ag[i + 5];
    }
    for (const id of cl.people.keys()) if (!seen.has(id)) cl.people.delete(id);
  }
  if (d.ac) {
    const seen = new Set();
    for (let i = 0; i < d.ac.length; i += 8) {
      const id = d.ac[i]; seen.add(id);
      let a = cl.aircraft.get(id);
      const x = d.ac[i + 1] / 20, y = d.ac[i + 2] / 20, z = d.ac[i + 3] / 20, h = d.ac[i + 4] / 100, pitch = d.ac[i + 5] / 100;
      const fl = sim.flights?.find((f) => f.id === id);
      const airline = fl && sim.airlines?.find((al) => al.id === fl.airlineId);
      const cls = CLS[d.ac[i + 7]] || 'S';
      if (!a) { a = { id, x, y, z, h, pitch, cls, model: { S: 'aircraft_small', M: 'aircraft_medium', L: 'aircraft_large' }[cls] }; cl.aircraft.set(id, a); }
      a.px = a.x; a.py = a.y; a.pz = a.z; a.ph = a.h; a.ppitch = a.pitch;
      a.x = x; a.y = y; a.z = z; a.h = h; a.pitch = pitch;
      a.gear = d.ac[i + 6] & 1; a.hid = !!(d.ac[i + 6] & 2);
      a.tint = airline?.color || '#ffffff'; a.tint2 = airline?.color2 || '#ffffff';
    }
    for (const id of cl.aircraft.keys()) if (!seen.has(id)) cl.aircraft.delete(id);
  }
  if (d.vh) {
    const seen = new Set();
    for (const r of d.vh) {
      const id = r[0]; seen.add(id);
      let v = cl.vehicles.get(id);
      const type = VTYPES[r[1]];
      const x = r[2] / 20, z = r[3] / 20, h = r[4] / 40;
      if (!v) { v = { id, type, model: VMODEL[type], x, z, h, tint: r[5] || null }; cl.vehicles.set(id, v); }
      v.px = v.x; v.pz = v.z; v.ph = v.h; v.x = x; v.z = z; v.h = h;
      if (r.length > 6) { v.cartList = []; for (let j = 6; j < r.length; j += 3) v.cartList.push([r[j] / 20, r[j + 1] / 20, r[j + 2] / 40]); }
    }
    for (const id of cl.vehicles.keys()) if (!seen.has(id)) cl.vehicles.delete(id);
  }
  if (d.bg) { const b = []; for (let i = 0; i < d.bg.length; i += 2) b.push({ x: d.bg[i] / 20, z: d.bg[i + 1] / 20 }); cl.bags = b; }
  if (d.lt) { const l = []; for (let i = 0; i < d.lt.length; i += 2) l.push({ x: d.lt[i] / 10, z: d.lt[i + 1] / 10 }); cl.litter = l; }
  if (d.cb) { ctx.rt.claimBags.clear(); for (let i = 0; i < d.cb.length; i += 2) ctx.rt.claimBags.set(d.cb[i], d.cb[i + 1]); }
}

export function clientAlpha(ctx) {
  const cl = ctx.rt.client;
  if (!cl || !cl.last) return 1;
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  return Math.max(0, Math.min(1, (now - cl.last) / cl.interval));
}
