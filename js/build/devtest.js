// Dev helper (not imported by the game): builds a small test airport on the start land (south border).
// Usage in the console: (await import('./js/build/devtest.js')).buildTestAirport(game)
export function buildTestAirport(game, { seed = 4242 } = {}) {
  game.newGame({ seed });
  const d = (c) => { const r = game.dispatch(c); if (!r.ok) console.warn('fail', c.type, r.reason); return r.ok; };
  game.state.sim.money = 1e8;
  game.state.sim.unlocks = { medium: true, large: true, jetbridge: true, selfservice: true, advsecurity: true, dutyfree: true };
  const X = 192, Y = 448; // start land min corner
  d({ type: 'buildFloor', x0: X + 6, y0: Y + 2, x1: X + 122, y1: Y + 7, floor: 10 });       // runway
  d({ type: 'buildFloor', x0: X + 12, y0: Y + 11, x1: X + 114, y1: Y + 13, floor: 9 });     // taxiway
  d({ type: 'buildFloor', x0: X + 16, y0: Y + 8, x1: X + 18, y1: Y + 10, floor: 9 });
  d({ type: 'buildFloor', x0: X + 108, y0: Y + 8, x1: X + 110, y1: Y + 10, floor: 9 });
  d({ type: 'buildFloor', x0: X + 30, y0: Y + 14, x1: X + 100, y1: Y + 30, floor: 8 });     // apron
  d({ type: 'buildFloor', x0: X + 36, y0: Y + 32, x1: X + 96, y1: Y + 42, floor: 2 });      // terminal
  d({ type: 'buildFloor', x0: X + 44, y0: Y + 34, x1: X + 52, y1: Y + 40, floor: 4 });
  d({ type: 'buildFloor', x0: X + 66, y0: Y + 34, x1: X + 76, y1: Y + 40, floor: 3 });
  const t = []; for (let x = X + 35; x <= X + 97; x++) t.push(x, Y + 31, x, Y + 43); for (let y = Y + 32; y <= Y + 42; y++) t.push(X + 35, y, X + 97, y);
  d({ type: 'buildWalls', tiles: t, wall: 1 });
  const g = []; for (let x = X + 38; x <= X + 94; x++) if (x % 5) g.push(x, Y + 31); d({ type: 'buildWalls', tiles: g, wall: 3 });
  d({ type: 'buildWalls', tiles: [X + 50, Y + 43, X + 51, Y + 43, X + 70, Y + 43], wall: 4 });
  d({ type: 'buildWalls', tiles: [X + 60, Y + 31], wall: 5 });
  const b = []; for (let y = Y + 32; y <= Y + 42; y++) b.push(X + 97, y); d({ type: 'buildWalls', tiles: b, wall: 2 });
  d({ type: 'buildFloor', x0: X + 30, y0: Y + 44, x1: X + 100, y1: Y + 46, floor: 1 });     // sidewalk
  d({ type: 'buildFloor', x0: X + 20, y0: Y + 47, x1: X + 110, y1: Y + 50, floor: 6 });     // road
  d({ type: 'buildFloor', x0: 236, y0: Y + 51, x1: 237, y1: 501, floor: 6 });               // to gateway S1
  d({ type: 'buildFloor', x0: X + 56, y0: Y + 51, x1: X + 96, y1: Y + 60, floor: 7 });      // parking
  const f = []; for (let x = X + 20; x <= X + 29; x++) f.push(x, Y + 20); d({ type: 'buildWalls', tiles: f, wall: 6 }); d({ type: 'buildWalls', tiles: [X + 24, Y + 20], wall: 7 });
  d({ type: 'paintZone', x0: X + 44, y0: Y + 34, x1: X + 52, y1: Y + 40, zone: 4 });
  d({ type: 'paintZone', x0: X + 88, y0: Y + 34, x1: X + 94, y1: Y + 38, zone: 1 });
  d({ type: 'placeObject', objType: 'stand_medium', x: X + 34, y: Y + 14, rot: 2 });
  d({ type: 'placeObject', objType: 'checkin_desk', x: X + 40, y: Y + 34, rot: 0 });
  d({ type: 'placeObject', objType: 'checkin_desk', x: X + 41, y: Y + 34, rot: 0 });
  d({ type: 'placeObject', objType: 'security_checkpoint', x: X + 56, y: Y + 34, rot: 2 });
  d({ type: 'placeObject', objType: 'gate_desk', x: X + 46, y: Y + 34, rot: 0 });
  d({ type: 'placeObject', objType: 'seat_row', x: X + 46, y: Y + 38, rot: 0 });
  d({ type: 'placeObject', objType: 'toilet_stall', x: X + 89, y: Y + 34, rot: 0 });
  d({ type: 'placeObject', objType: 'control_tower', x: X + 10, y: Y + 20, rot: 0 });
  for (let x = X + 32; x < X + 100; x += 6) d({ type: 'placeObject', objType: 'street_lamp', x, y: Y + 45, rot: 0 });
  for (let x = X + 8; x < X + 122; x += 4) { d({ type: 'placeObject', objType: 'runway_light', x, y: Y + 1, rot: 0 }); d({ type: 'placeObject', objType: 'runway_light', x, y: Y + 8, rot: 0 }); }
  if (game.state.sim.time) game.state.sim.time.speed = 0;
  game.renderer.controls.snap(X + 64, Y + 36, 60, Math.PI / 4, 0.9);
}
