// Builds a small but complete airport on the starting land via game.dispatch (used by the Node smoke
// test and for manual browser testing: import('/js/sim/test/demo.js').then(m => m.buildDemoAirport(game))).
import { generateOffers, acceptOffer } from '../airlines.js';

const F = { sidewalk: 1, tile: 2, road: 6, parking: 7, apron: 8, taxiway: 9, runway: 10 };
const Z = { restroom: 1, staffroom: 2, baggage: 3, gate: 4, foodcourt: 5, retail: 6 };

export function buildDemoAirport(game, { log = false } = {}) {
  const W = game.state.world;
  const d = (cmd) => { const r = game.dispatch(cmd); if (!r.ok && log) console.log('  ! command failed', JSON.stringify(cmd), r.reason); return r; };
  const floor = (x0, y0, x1, y1, f) => d({ type: 'buildFloor', x0, y0, x1, y1, floor: f });
  const zone = (x0, y0, x1, y1, z) => d({ type: 'paintZone', x0, y0, x1, y1, zone: z });
  const place = (objType, x, y, rot = 0) => (d({ type: 'placeObject', objType, x, y, rot }).ok ? W.nextObjectId - 1 : null);
  const walls = (pts, wall = 1) => { const tiles = []; for (const [x, y] of pts) tiles.push(x, y); return d({ type: 'buildWalls', tiles, wall }); };
  const line = (x0, y0, x1, y1) => { const o = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push([x, y]); return o; };
  game.state.sim.money += 1e6; // demo budget

  floor(200, 452, 310, 455, F.runway);
  floor(200, 456, 310, 458, F.taxiway);
  floor(215, 459, 272, 476, F.apron);
  floor(216, 478, 274, 499, F.tile);
  floor(216, 501, 274, 501, F.sidewalk);
  floor(200, 502, 300, 503, F.road);
  floor(250, 504, 270, 508, F.parking);
  const stands = [place('stand_small', 218, 461, 0), place('stand_small', 234, 461, 0), place('stand_small', 250, 461, 0)];
  place('control_tower', 290, 462, 0);
  place('fire_station', 280, 480, 0);
  place('fuel_depot', 203, 462, 0);
  place('vehicle_depot', 265, 461, 0);
  for (let x = 202; x <= 308; x += 8) { place('runway_light', x, 451, 0); }
  zone(216, 478, 229, 499, Z.baggage);
  zone(230, 478, 256, 486, Z.gate);
  zone(258, 478, 264, 482, Z.restroom);
  zone(266, 478, 274, 482, Z.staffroom);
  zone(258, 484, 274, 488, Z.foodcourt);
  zone(230, 487, 240, 488, Z.retail);
  place('security_checkpoint', 244, 488, 0);
  place('security_checkpoint', 248, 488, 0);
  for (const x of [234, 236, 238, 240]) place('checkin_desk', x, 494, 0);
  for (let x = 230; x <= 240; x++) place('conveyor', x, 493, 3);
  place('baggage_sorter', 227, 492, 0);
  const gates = [place('gate_desk', 232, 483, 0), place('gate_desk', 240, 483, 0), place('gate_desk', 252, 483, 0)];
  for (const [x, y] of [[235, 480], [243, 480], [247, 480], [251, 480], [235, 485], [244, 485], [255, 480]]) place('seat_row', x, y, 0);
  place('toilet_stall', 258, 478, 0); place('toilet_stall', 260, 478, 0); place('sink', 262, 478, 0);
  place('staff_locker', 268, 478, 0); place('staff_table', 270, 480, 0); place('coffee_machine', 272, 478, 0);
  place('cafe_counter', 262, 484, 0); place('food_table', 266, 486, 0); place('vending_machine', 272, 484, 0);
  place('newsstand', 232, 487, 2);
  place('baggage_claim', 255, 496, 0);
  place('info_desk', 262, 496, 0);
  place('trash_bin', 250, 492, 0); place('trash_bin', 238, 485, 0); place('trash_bin', 266, 484, 0);
  place('bus_stop', 240, 501, 0);
  place('taxi_stand', 262, 501, 0);
  place('plant_pot', 230, 498, 0); place('plant_pot', 272, 498, 0);
  // walls: outer ring with doors, security line
  const doorsN = [232, 233, 240, 241, 252, 253];
  const ring = [...line(215, 477, 275, 477), ...line(215, 500, 275, 500), ...line(215, 478, 215, 499), ...line(275, 478, 275, 499)];
  walls(ring.filter(([x, y]) => !((y === 477 && doorsN.includes(x)) || (y === 500 && x >= 244 && x <= 246))));
  walls([...doorsN.map((x) => [x, 477]), [244, 500], [245, 500], [246, 500]], 4);
  walls(line(230, 489, 274, 489).filter(([x]) => x < 244 || x > 250));
  walls([[247, 489]]);
  gates.forEach((g, i) => d({ type: 'setObjectData', id: g, key: 'standId', value: stands[i] }));
  game.sim.refresh();
  return { stands, gates };
}

export function hireDemoStaff(game, scale = 1) {
  const h = (role, count) => game.dispatch({ type: 'hireStaff', role, count: Math.ceil(count * scale) });
  h('checkin', 3); h('security', 2); h('gate', 2); h('baggage', 3); h('janitor', 1); h('ground', 1);
}

/** Accept extra generated regional contracts (stress testing). */
export function acceptDemoContracts(game, n = 3) {
  const ctx = game.sim.ctx;
  for (const o of game.state.sim.offers.slice()) acceptOffer(ctx, o.id);
  for (let i = 0; i < n; i++) {
    generateOffers(ctx, 1, { cls: 'S', minStars: 0 });
    const o = game.state.sim.offers[game.state.sim.offers.length - 1];
    if (o) acceptOffer(ctx, o.id);
  }
}
