// Guided progression: objectives are checked automatically and pay a cash reward once.
const LIST = [
  ['road', 'Connect a road from the South Motorway gateway to your terminal', 15000, (c) => c.I.roadConnected],
  ['runway', 'Build a runway (4+ tiles wide, 50+ long)', 20000, (c) => c.I.runways.some((r) => r.maxClass)],
  ['tower', 'Place a Control Tower', 20000, (c) => c.I.tower],
  ['stand', 'Add taxiway + apron and a stand reachable from the runway', 25000, (c) => c.I.stands.some((s) => s.reachable)],
  ['terminal', 'Build a terminal: floor, walls and a sliding door', 20000, (c) => c.I.interiorTiles >= 40 && !!c.I.hasDoor],
  ['busstop', 'Place a Bus Stop next to the connected road', 10000, (c) => c.I.spawns.some((s) => s.type === 'bus')],
  ['checkin', 'Check-in desk linked by conveyors to a sorter in a Baggage Hall', 25000, (c) => c.I.checkins.some((d) => d.sorterId != null && c.I.objInfo.get(d.sorterId)?.active)],
  ['security', 'Place a Security Checkpoint', 20000, (c) => (c.I.fnList('security') || []).length > 0],
  ['gate', 'Gate Lounge with a Gate Desk linked to a stand, behind security', 25000, (c) => c.I.gates.some((g) => g.valid && g.linked && g.secure)],
  ['restroom', 'Build a valid Restroom (toilets + sinks)', 10000, (c) => c.I.rooms.some((r) => r.key === 'restroom' && r.valid)],
  ['staffroom', 'Build a Staff Room with lockers', 10000, (c) => c.I.staffRooms.length > 0],
  ['hire', 'Hire check-in, security, gate and baggage staff', 10000, (c) => ['checkin', 'security', 'gate', 'baggage'].every((r) => c.sim.staff.some((s) => s.role === r))],
  ['contract', 'Accept your first airline contract', 15000, (c) => c.sim.contracts.length > 0 || c.sim.stats.flightsTotal > 0],
  ['firstflight', 'Complete your first flight', 30000, (c) => c.sim.stats.flightsTotal >= 1],
  ['food', 'Open a Food Court with a café', 15000, (c) => c.I.rooms.some((r) => r.key === 'foodcourt' && r.objects.some((o) => o.fn === 'food'))],
  ['claim', 'Place a Baggage Claim for arriving passengers', 15000, (c) => (c.I.fnList('claim') || []).length > 0],
  ['stars2', 'Reach a 2-star rating', 50000, (c) => c.sim.rating.stars >= 2],
  ['upgrade', 'Buy your first upgrade', 50000, (c) => Object.keys(c.sim.unlocks).length > 0],
  ['ten', 'Complete 10 flights', 60000, (c) => c.sim.stats.flightsTotal >= 10],
  ['fuel', 'Build a Fuel Depot and hire Ground Crew', 30000, (c) => c.I.fuelDepots.length > 0 && c.sim.staff.some((s) => s.role === 'ground')],
  ['retail', 'Open a Retail area with a shop', 25000, (c) => c.I.rooms.some((r) => r.key === 'retail' && r.objects.some((o) => o.fn === 'shop'))],
  ['narrow', 'Handle a narrow-body flight', 100000, (c) => c.sim.stats.flightsM > 0],
  ['stars3', 'Reach a 3-star rating', 150000, (c) => c.sim.rating.stars >= 3],
  ['fifty', 'Complete 50 flights', 200000, (c) => c.sim.stats.flightsTotal >= 50],
  ['wide', 'Handle a wide-body flight', 300000, (c) => c.sim.stats.flightsL > 0],
  ['stars5', 'Reach a 5-star rating', 1000000, (c) => c.sim.rating.stars >= 4.95],
];

export function makeObjectives() {
  return LIST.map(([id, text, reward]) => ({ id, text, reward, done: false }));
}

export function checkObjectives(ctx) {
  const sim = ctx.sim;
  const byId = new Map(LIST.map((l) => [l[0], l[3]]));
  let first = true;
  for (const o of sim.objectives) {
    if (o.done) continue;
    const fn = byId.get(o.id);
    let ok = false;
    try { ok = !!fn?.(ctx); } catch { ok = false; }
    if (ok) {
      o.done = true;
      ctx.earn(o.reward, 'other');
      ctx.notify(`Objective complete: ${o.text} (+$${o.reward.toLocaleString('en-US')})`, 'good');
    } else if (first) { o.active = true; first = false; continue; }
    o.active = false;
  }
}
