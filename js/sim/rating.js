// Airport rating: components 0..100 smoothed over time; stars 0..5 unlock better offers/upgrades.
export function emaRating(sim, key, value, alpha) {
  const r = sim.rating;
  r[key] = Math.max(0, Math.min(100, r[key] + (value - r[key]) * alpha));
}

function facilitiesScore(I) {
  let s = 0;
  const validRoom = (key) => I.rooms.some((r) => r.key === key && r.valid);
  const anyFn = (fn) => (I.fnList(fn) || []).some((o) => o.active);
  if (validRoom('restroom')) s += 15;
  if (validRoom('foodcourt') && anyFn('food')) s += 14;
  if (validRoom('retail') && anyFn('shop')) s += 14;
  if (validRoom('staffroom')) s += 9;
  if (anyFn('claim')) s += 10;
  if (anyFn('info')) s += 5;
  if (I.seats.length >= 20) s += 9; else s += I.seats.length * 0.4;
  if (I.gates.some((g) => g.valid && g.secure)) s += 8;
  if (anyFn('vending') || anyFn('drink')) s += 4;
  if (I.fnList('jetbridge').length) s += 6;
  if (I.hangar) s += 3;
  if (I.fuelDepots.length) s += 3;
  s -= I.rooms.filter((r) => !r.valid && r.missing.length).length * 4;
  return Math.max(0, Math.min(100, s));
}

/** Called every game minute. */
export function updateRating(ctx) {
  const sim = ctx.sim, I = ctx.I, r = sim.rating;
  // cleanliness
  const area = Math.max(60, I.interiorTiles);
  let dirty = 0;
  for (const room of I.rooms) if (room.key === 'restroom' && (sim.roomDirt[room.first] || 0) > 50) dirty++;
  const clean = 100 - (sim.litter.length / (area / 50)) * 9 - dirty * 10;
  emaRating(sim, 'cleanliness', clean, 0.01);
  // security
  const cps = I.fnList('security') || [];
  const staffed = cps.filter((c) => ctx.rt.staffAt.has(c.id)).length;
  const breach = I.gates.some((g) => g.info.secure === 1);
  let sec = cps.length ? 55 + 35 * (staffed / cps.length) : 15;
  if (breach) sec = Math.min(sec, 15);
  if (I.fnList('fence') && !breach) sec += 5;
  emaRating(sim, 'security', sec, 0.02);
  emaRating(sim, 'facilities', facilitiesScore(I), 0.02);
  const cs = sim.contracts;
  emaRating(sim, 'airlines', cs.length ? cs.reduce((a, c) => a + c.satisfaction, 0) / cs.length : 60, 0.01);
  r.score = 0.26 * r.satisfaction + 0.2 * r.onTime + 0.14 * r.cleanliness + 0.12 * r.security + 0.14 * r.facilities + 0.14 * r.airlines;
  const cap = 1.2 + sim.stats.flightsTotal / 12;
  r.target = Math.max(0, Math.min(5, cap, (r.score - 35) / 11));
  r.stars = Math.max(0, Math.min(5, r.stars + (r.target - r.stars) * 0.0015));
  r.stars = Math.round(r.stars * 1000) / 1000;
}
