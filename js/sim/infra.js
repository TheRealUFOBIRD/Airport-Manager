// Infrastructure analysis: derived caches recomputed from the world on world:changed / state:loaded.
// Pure logic (no three.js). Nothing here is stored in state.
import { FLOORS, WALLS, ZONES, OBJECTS, BASE_STAFF_LIMIT, STAFF_PER_OFFICE_DESK } from '../core/catalog.js';
import { MAP_SIZE, AIRCRAFT_CLASSES, RUNWAY_MIN_WIDTH, GATEWAYS, PLOTS_PER_SIDE, PLOT_SIZE } from '../core/constants.js';
import { footprint, localToGrid, localPointToGrid, DIRS } from '../core/geometry.js';
import { gatewayTiles, isOwned } from '../core/state.js';
import { bfsField, nearestPassable } from './pathfinding.js';
import { CLASS_RANK } from './config.js';

const N = MAP_SIZE, NN = N * N;
export const CLS = { grass: 0, exterior: 1, interior: 2, road: 3, parking: 4, apron: 5, taxiway: 6, runway: 7 };
const CLS_OF_FLOOR = FLOORS.map((f) => (f ? CLS[f.cls] : 0));
const ZONE_STAFF = ZONES.map((z) => !!(z && z.staffOnly));
const ZKEY = Object.fromEntries(ZONES.filter(Boolean).map((z) => [z.key, z.id]));
const CLASSES = ['S', 'M', 'L'];

let version = 0;
// Work area: bounding box of owned land (everything buildable lies inside it). Per-tile passes only
// visit these tiles, so a 512x512 map costs about as much as the land actually owned.
let T = new Int32Array(0), TL = 0, BX0 = 0, BY0 = 0, BX1 = -1, BY1 = -1;
function workArea(world) {
  const P = PLOTS_PER_SIDE;
  let x0 = N, y0 = N, x1 = -1, y1 = -1;
  for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
    if (!world.plots[py * P + px]) continue;
    x0 = Math.min(x0, px * PLOT_SIZE); y0 = Math.min(y0, py * PLOT_SIZE);
    x1 = Math.max(x1, px * PLOT_SIZE + PLOT_SIZE - 1); y1 = Math.max(y1, py * PLOT_SIZE + PLOT_SIZE - 1);
  }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = -1; y1 = -1; }
  BX0 = x0; BY0 = y0; BX1 = x1; BY1 = y1;
  const n = Math.max(0, (x1 - x0 + 1) * (y1 - y0 + 1));
  if (T.length !== n) T = new Int32Array(n);
  let i = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) T[i++] = y * N + x;
  TL = n;
}

// --------------------------------------------------------------- object info
function makeInfo(obj) {
  const def = OBJECTS[obj.type];
  if (!def) return null;
  const [w, h] = def.size;
  const [fw, fh] = footprint(def, obj.rot);
  const rot = obj.rot & 3;
  const L = (lx, ly) => localToGrid(obj.x, obj.y, rot, w, h, lx, ly);
  const LP = (px, py) => localPointToGrid(obj.x, obj.y, rot, w, h, px, py);
  const [fx, fy] = DIRS[rot];
  const info = {
    id: obj.id, obj, def, type: obj.type, fn: def.fn, rot,
    x0: obj.x, y0: obj.y, x1: obj.x + fw - 1, y1: obj.y + fh - 1,
    cx: obj.x + fw / 2, cz: obj.y + fh / 2, fx, fy, yaw: rot * Math.PI / 2,
    L, LP,
    spots: (def.userSpots || []).map(([a, b]) => L(a, b)),
    staffSpots: (def.staffSpots || []).map(([a, b]) => L(a, b)),
    // seats face the object front, except tables whose back row (ly=1) faces the other way
    seats: (def.seats || []).map(([a, b], i) => {
      const [tx, ty] = L(a, b);
      const flip = (obj.type === 'staff_table' || obj.type === 'food_table') && b === 1;
      return { key: obj.id * 8 + i, tx, ty, wx: tx + 0.5, wz: ty + 0.5, yaw: rot * Math.PI / 2 + (flip ? Math.PI : 0), objId: obj.id };
    }),
    walk: (def.walkable || []).map(([a, b]) => L(a, b)),
    active: true, room: -1, secure: 0,
  };
  return info;
}

export const inRect = (i, x, y) => x >= i.x0 && x <= i.x1 && y >= i.y0 && y <= i.y1;

// --------------------------------------------------------------- main
export function analyze(world, sim) {
  workArea(world);
  const I = { version: ++version, issues: [], bbox: [BX0, BY0, BX1, BY1] };
  const cls = I.cls = new Uint8Array(NN);
  const fl = world.floor, wl = world.wall, zn = world.zone, og = world.objGrid;
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) cls[k] = CLS_OF_FLOOR[fl[k]] || 0;


  // objects
  const infos = I.objInfo = new Map();
  const byFn = I.byFn = new Map();
  const block = I.block = new Uint8Array(NN); // 0 free, 1 solid, 2 lane (security), 3 non-solid object
  const staffSpotMask = new Uint8Array(NN);
  for (const obj of world.objects.values()) {
    const info = makeInfo(obj);
    if (!info) continue;
    infos.set(obj.id, info);
    if (!byFn.has(info.fn)) byFn.set(info.fn, []);
    byFn.get(info.fn).push(info);
    const solid = info.def.solid !== false;
    for (let y = info.y0; y <= info.y1; y++) for (let x = info.x0; x <= info.x1; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      block[y * N + x] = solid ? 1 : 3;
    }
    for (const [x, y] of info.walk) if (x >= 0 && y >= 0 && x < N && y < N) block[y * N + x] = info.fn === 'security' ? 2 : 0;
    for (const [x, y] of info.staffSpots) if (x >= 0 && y >= 0 && x < N && y < N) staffSpotMask[y * N + x] = 1;
    if (info.def.zone) {
      const zc = zn[Math.floor(info.cz) * N + Math.floor(info.cx)];
      info.active = ZONES[zc]?.key === info.def.zone;
    }
  }
  const fnList = (fn) => byFn.get(fn) || [];
  I.fnList = fnList;

  // --------------------------------------------------------- masks
  const maskDep = I.maskDep = new Uint8Array(NN);
  const maskArr = I.maskArr = new Uint8Array(NN);
  const maskStaff = I.maskStaff = new Uint8Array(NN);
  const maskTaxiAll = I.maskTaxiAll = new Uint8Array(NN);
  const maskVeh = I.maskVeh = new Uint8Array(NN);
  const PAXC = [0, 10, 10, 30, 13, 16, 0, 0];
  const STAFFC = [18, 10, 10, 20, 12, 12, 22, 35];
  const TAXIC = [0, 0, 0, 0, 0, 16, 10, 30];
  const VEHC = [0, 30, 0, 10, 14, 10, 14, 60];
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) {
    const c = cls[k];
    const w = wl[k];
    if (w) {
      const wd = WALLS[w];
      if (wd?.pass === 'all') { maskDep[k] = maskArr[k] = 10; maskStaff[k] = 10; if (wd.kind === 'door') I.hasDoor = true; }
      else if (wd?.pass === 'staff') { maskStaff[k] = 10; if (wd.kind === 'fence') maskVeh[k] = 12; }
      continue;
    }
    const b = block[k];
    if (b === 1) { if (staffSpotMask[k]) maskStaff[k] = 10; continue; }
    if (b === 2) { maskArr[k] = 14; maskStaff[k] = 12; continue; }
    const staffOnly = ZONE_STAFF[zn[k]];
    if (!staffOnly) { maskDep[k] = PAXC[c]; maskArr[k] = PAXC[c]; }
    maskStaff[k] = STAFFC[c];
    maskTaxiAll[k] = TAXIC[c];
    maskVeh[k] = VEHC[c];
  }
  // taxi edge penalty keeps aircraft on the centre line of wide taxiways
  const edge = new Uint8Array(NN);
  for (let y = BY0; y <= BY1; y++) for (let x = BX0; x <= BX1; x++) {
    const k = y * N + x;
    if (!maskTaxiAll[k]) continue;
    let e = 0;
    for (let j = -2; j <= 2 && e < 2; j++) for (let i = -2; i <= 2; i++) {
      const tx = x + i, ty = y + j;
      if (tx < 0 || ty < 0 || tx >= N || ty >= N || !maskTaxiAll[ty * N + tx]) { e = Math.max(e, (Math.abs(i) <= 1 && Math.abs(j) <= 1) ? 2 : 1); }
    }
    edge[k] = e;
  }
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) if (edge[k]) maskTaxiAll[k] = Math.min(255, Math.round(maskTaxiAll[k] * (edge[k] === 2 ? 2.2 : 1.35)));
  const maskTaxi = I.maskTaxi = maskTaxiAll.slice();
  for (const s of fnList('stand')) {
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) maskTaxi[y * N + x] = 0;
  }

  // --------------------------------------------------------- rooms
  const roomId = I.roomId = new Int32Array(NN).fill(-1);
  const rooms = I.rooms = [];
  const stack = new Int32Array(NN);
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) {
    const z = zn[k];
    if (!z || roomId[k] >= 0 || (wl[k] && WALLS[wl[k]]?.kind !== 'door')) continue;
    const id = rooms.length;
    const room = { id, zone: z, key: ZONES[z]?.key, name: ZONES[z]?.name, size: 0, x0: N, y0: N, x1: 0, y1: 0, sx: 0, sy: 0, objects: [], valid: false, missing: [], secure: true, first: k, tiles: [] };
    let sp = 0; stack[sp++] = k; roomId[k] = id;
    while (sp) {
      const t = stack[--sp];
      const x = t % N, y = (t / N) | 0;
      room.size++; room.sx += x; room.sy += y;
      if (room.tiles.length < 4000) room.tiles.push(t);
      if (x < room.x0) room.x0 = x; if (x > room.x1) room.x1 = x; if (y < room.y0) room.y0 = y; if (y > room.y1) room.y1 = y;
      const nb = [x > 0 ? t - 1 : -1, x < N - 1 ? t + 1 : -1, y > 0 ? t - N : -1, y < N - 1 ? t + N : -1];
      for (const n of nb) {
        if (n < 0 || roomId[n] >= 0 || zn[n] !== z) continue;
        if (wl[n] && WALLS[wl[n]]?.kind !== 'door') continue;
        roomId[n] = id; stack[sp++] = n;
      }
    }
    room.cx = room.sx / room.size + 0.5; room.cy = room.sy / room.size + 0.5;
    rooms.push(room);
  }
  for (const info of infos.values()) {
    const k = Math.floor(info.cz) * N + Math.floor(info.cx);
    const r = roomId[k];
    info.room = r;
    if (r >= 0) rooms[r].objects.push(info);
  }
  for (const room of rooms) {
    const zdef = ZONES[room.zone];
    const types = new Set(room.objects.filter((o) => o.active).map((o) => o.type));
    room.missing = (zdef?.requires || []).filter((t) => !types.has(t));
    room.valid = room.missing.length === 0 && room.size >= 4;
  }

  // --------------------------------------------------------- road network, gateways, spawns, secure area
  // Road network = road + parking floor reachable from an owned gateway stub (gateways are protected road).
  const maskRoad = I.maskRoad = new Uint8Array(NN);
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) {
    const c = cls[k];
    if ((c === CLS.road || c === CLS.parking) && !wl[k] && block[k] !== 1) maskRoad[k] = c === CLS.road ? 10 : 14;
  }
  const gateways = I.gateways = [];
  const gwSources = [];
  const stub = new Set();
  for (const g of GATEWAYS) for (const [x, y] of gatewayTiles(g)) stub.add(y * N + x);
  for (const g of GATEWAYS) {
    const tiles = gatewayTiles(g).filter(([x, y]) => x >= 0 && y >= 0 && x < N && y < N);
    if (!tiles.length) continue;
    const inner = tiles[tiles.length - 1];
    const owned = isOwned(world, inner[0], inner[1]);
    for (const [x, y] of tiles) maskRoad[y * N + x] = 10;
    const [dx, dy] = g.dir;
    const px = dy ? 1 : 0, py = dx ? 1 : 0; // lane offset direction (lane 0 at g.x,g.y)
    // right-hand traffic: inbound uses the lane on the right of the inbound direction
    const rightIsPlus = (-dy * px + dx * py) > 0; // right vector of dir = (-dy, dx)
    const inLane = rightIsPlus ? 1 : 0, outLane = 1 - inLane;
    const lanePt = (lane, i) => ({ x: g.x + 0.5 + px * lane + dx * i, z: g.y + 0.5 + py * lane + dy * i });
    const a = lanePt(inLane, -3), b = lanePt(outLane, -3);
    const gw = { id: g.id, name: g.name, main: !!g.main, owned, dir: g.dir, inner, connected: false, inX: a.x, inZ: a.z, outX: b.x, outZ: b.z, entry: tiles[0] };
    for (const [x, y] of tiles) {
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const nk = ny * N + nx;
        if (!stub.has(nk) && maskRoad[nk] && isOwned(world, nx, ny)) gw.connected = true;
      }
    }
    gateways.push(gw);
    if (owned) for (const [x, y] of tiles) gwSources.push(y * N + x);
  }
  const roadDist = I.roadDist = bfsField(maskRoad, gwSources);
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) if (roadDist[k] < 0) maskRoad[k] = 0; // only the connected network is drivable
  I.connectedGateways = gateways.filter((g) => g.owned && g.connected);
  I.roadConnected = I.connectedGateways.length > 0;

  const spawns = I.spawns = [];       // valid (road-connected) arrival points
  I.badSpawns = [];
  const entry = [];                   // all landside entry tiles (secure-area flood seeds)
  const ring = (info) => {
    const out = [];
    for (let y = info.y0 - 1; y <= info.y1 + 1; y++) for (let x = info.x0 - 1; x <= info.x1 + 1; x++) {
      if (inRect(info, x, y) || x < 0 || y < 0 || x >= N || y >= N) continue;
      out.push([x, y]);
    }
    return out;
  };
  for (const info of fnList('spawn')) {
    const fcx = info.cx + info.fx * 1.0, fcz = info.cz + info.fy * 1.0;
    let best = null, bd = 1e9;
    for (const [x, y] of ring(info)) {
      if (!maskDep[y * N + x]) continue;
      const d = Math.hypot(x + 0.5 - fcx, y + 0.5 - fcz);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    // curb: connected road tile within 2 tiles of the footprint
    let curb = null, cd = 1e9;
    for (let y = info.y0 - 2; y <= info.y1 + 2; y++) for (let x = info.x0 - 2; x <= info.x1 + 2; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N || cls[y * N + x] !== CLS.road || roadDist[y * N + x] < 0) continue;
      const d = Math.hypot(x + 0.5 - info.cx, y + 0.5 - info.cz);
      if (d < cd) { cd = d; curb = [x, y]; }
    }
    const type = info.type === 'taxi_stand' ? 'taxi' : 'bus';
    if (best) entry.push(best[1] * N + best[0]);
    if (best && curb) spawns.push({ type, objId: info.id, tx: best[0], ty: best[1], cx: curb[0], cy: curb[1] });
    else I.badSpawns.push({ type, info, reason: !best ? 'cannot be reached on foot' : 'not next to a connected road' });
  }
  const parking = [];
  let parkingAny = 0;
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) {
    if (cls[k] !== CLS.parking || !maskDep[k]) continue;
    parkingAny++; entry.push(k);
    if (roadDist[k] >= 0) parking.push(k);
  }
  I.parkingAny = parkingAny;
  if (parking.length) {
    const step = Math.max(1, Math.floor(parking.length / 64));
    for (let i = 0; i < parking.length; i += step) spawns.push({ type: 'car', tx: parking[i] % N, ty: (parking[i] / N) | 0, cx: parking[i] % N, cy: (parking[i] / N) | 0 });
  }
  I.hasRealSpawn = spawns.length > 0;
  const landDist = I.landDist = bfsField(maskDep, entry.length ? entry : spawns.map((s) => s.ty * N + s.tx));
  const secure = I.secure = new Uint8Array(NN); // 0 none, 1 landside, 2 airside/secure, 3 security lane
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) {
    if (block[k] === 2) secure[k] = 3;
    else if (landDist[k] >= 0) secure[k] = 1;
    else if (maskArr[k] || maskStaff[k] && cls[k] === CLS.interior) secure[k] = 2;
  }
  for (const info of infos.values()) {
    const s = info.spots[0];
    if (s && s[0] >= 0 && s[1] >= 0 && s[0] < N && s[1] < N) info.secure = secure[s[1] * N + s[0]];
  }
  for (const room of rooms) {
    room.secure = true;
    for (const t of room.tiles) if (secure[t] === 1) { room.secure = false; break; }
  }

  // --------------------------------------------------------- runways
  I.runways = detectRunways(world, cls, block, wl);
  const lights = fnList('runwaylight');
  for (const rw of I.runways) {
    let n = 0;
    for (const l of lights) if (l.x0 >= rw.x0 - 2 && l.x0 <= rw.x1 + 2 && l.y0 >= rw.y0 - 2 && l.y0 <= rw.y1 + 2) n++;
    rw.lights = n >= Math.max(4, Math.floor(rw.length / 10));
    rw.lightCount = n;
  }
  I.maxRunwayClass = null;
  for (const r of I.runways) if (r.maxClass && (!I.maxRunwayClass || CLASS_RANK[r.maxClass] > CLASS_RANK[I.maxRunwayClass])) I.maxRunwayClass = r.maxClass;
  I.nightCapable = I.runways.some((r) => r.lights);

  // --------------------------------------------------------- stands
  const rwFields = I.rwFields = I.runways.map((rw) => {
    const src = [];
    for (let y = rw.y0; y <= rw.y1; y++) for (let x = rw.x0; x <= rw.x1; x++) src.push(y * N + x);
    return bfsField(maskTaxi, src);
  });
  const stands = I.stands = [];
  const standInfos = fnList('stand').slice().sort((a, b) => a.id - b.id);
  standInfos.forEach((info, i) => {
    const S = info.def.size[0];
    const st = {
      id: info.id, info, cls: info.def.aircraftClass, size: S, name: info.obj.data?.name || `Stand ${i + 1}`,
      cx: info.cx, cz: info.cz, fx: info.fx, fy: info.fy, yaw: info.yaw,
      rect: { x0: info.x0, y0: info.y0, x1: info.x1, y1: info.y1 },
      rwDist: rwFields.map(() => -1), reachable: false, gates: [], jetBridge: null,
    };
    for (const [x, y] of ring(info)) {
      const k = y * N + x;
      rwFields.forEach((f, r) => { if (f[k] >= 0 && (st.rwDist[r] < 0 || f[k] < st.rwDist[r])) st.rwDist[r] = f[k]; });
    }
    // stand touching a runway directly
    I.runways.forEach((rw, r) => {
      if (info.x0 <= rw.x1 + 1 && info.x1 >= rw.x0 - 1 && info.y0 <= rw.y1 + 1 && info.y1 >= rw.y0 - 1 && st.rwDist[r] < 0) st.rwDist[r] = 0;
    });
    st.reachable = st.rwDist.some((d, r) => d >= 0 && I.runways[r].maxClass);
    // back points: entry inside the stand and just outside
    const h = S / 2;
    st.binX = st.cx - st.fx * (h - 1.5); st.binZ = st.cz - st.fy * (h - 1.5);
    st.boutX = st.cx - st.fx * (h + 1.5); st.boutZ = st.cz - st.fy * (h + 1.5);
    stands.push(st);
  });
  I.standById = new Map(stands.map((s) => [s.id, s]));

  // jet bridges
  for (const jb of fnList('jetbridge')) {
    let stand = null;
    for (const d of [7, 8, 9]) {
      for (const lx of [0, 1]) {
        const [x, y] = jb.L(lx, d);
        stand = stands.find((s) => x >= s.rect.x0 && x <= s.rect.x1 && y >= s.rect.y0 && y <= s.rect.y1) || null;
        if (stand) break;
      }
      if (stand) break;
    }
    const pts = [[1, -0.6], [1, 0.4], [1, 6.6]].map(([px, py]) => jb.LP(px, py));
    jb.bridge = { standId: stand?.id ?? null, path: pts.flat() };
    if (stand && !stand.jetBridge) stand.jetBridge = { objId: jb.id, path: pts.flat(), rear: pts[0] };
  }

  // --------------------------------------------------------- gates
  const gates = I.gates = [];
  for (const g of fnList('gate')) {
    const sid = g.obj.data?.standId;
    const stand = sid != null ? I.standById.get(sid) : null;
    const room = g.room >= 0 ? rooms[g.room] : null;
    const gate = { id: g.id, info: g, standId: stand ? stand.id : null, linked: !!stand, room: g.room, secure: g.secure === 2, valid: !!(room && room.key === 'gate' && g.active), name: g.obj.data?.name || null };
    gates.push(gate);
    if (stand) stand.gates.push(gate.id);
  }
  gates.sort((a, b) => a.id - b.id).forEach((g, i) => { if (!g.name) g.name = 'Gate ' + (i + 1); });
  I.gateById = new Map(gates.map((g) => [g.id, g]));

  // --------------------------------------------------------- baggage
  const objAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? null : infos.get(og[y * N + x]) || null;
  const follow = (x, y) => {
    const seen = new Set();
    for (let n = 0; n < 600; n++) {
      const o = objAt(x, y);
      if (!o) return null;
      if (o.fn === 'sorter') return o.id;
      if (o.fn !== 'conveyor') return null;
      const k = y * N + x;
      if (seen.has(k)) return null;
      seen.add(k);
      x += o.fx; y += o.fy;
    }
    return null;
  };
  I.checkins = [];
  for (const d of fnList('checkin')) {
    const needsBelt = !!d.def.staffRole;
    let feed = null, sorterId = null;
    if (needsBelt) {
      for (const [x, y] of ring(d)) {
        const o = objAt(x, y);
        if (!o || o.fn !== 'conveyor') continue;
        if (inRect(d, x + o.fx, y + o.fy)) continue; // points back into desk
        const s = follow(x, y);
        if (s != null) { feed = [x, y]; sorterId = s; break; }
        if (!feed) feed = [x, y];
      }
    }
    d.feed = feed; d.sorterId = sorterId;
    I.checkins.push(d);
  }
  const vehPoint = (info) => nearestPassable(maskVeh, Math.floor(info.cx), Math.floor(info.cz), 40);
  I.sorters = fnList('sorter').filter((s) => s.active);
  for (const s of fnList('sorter')) s.apron = vehPoint(s);
  I.claims = fnList('claim');
  for (const c of I.claims) c.apron = vehPoint(c);
  I.fuelDepots = fnList('fuel');
  for (const f of I.fuelDepots) f.apron = vehPoint(f);
  I.vehDepots = fnList('depot');
  for (const v of I.vehDepots) v.apron = vehPoint(v);

  // --------------------------------------------------------- amenities, seats, staff rooms
  const secureOf = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : secure[y * N + x];
  I.seats = [];
  for (const s of fnList('seat')) for (const seat of s.seats) { seat.room = s.room; seat.secure = secureOf(seat.tx, seat.ty) || secureOf(seat.tx + s.fx, seat.ty + s.fy); I.seats.push(seat); }
  I.staffRooms = rooms.filter((r) => r.key === 'staffroom' && r.valid);
  for (const r of I.staffRooms) {
    r.restSpots = [];
    const kinds = new Set();
    for (const o of r.objects) {
      if (o.fn === 'rest' || o.fn === 'locker') {
        kinds.add(o.type);
        for (const s of o.seats) r.restSpots.push({ x: s.wx, z: s.wz, yaw: s.yaw, sit: true, key: s.key });
        for (const [x, y] of o.spots) if (maskStaff[y * N + x]) r.restSpots.push({ x: x + 0.5, z: y + 0.5, yaw: o.yaw + Math.PI, sit: false });
      }
    }
    for (let i = 0; i < r.tiles.length && r.restSpots.length < 6; i += 7) {
      const t = r.tiles[i];
      if (maskStaff[t]) r.restSpots.push({ x: (t % N) + 0.5, z: ((t / N) | 0) + 0.5, yaw: 0, sit: false });
    }
    r.quality = 1 + 0.3 * (kinds.has('coffee_machine') ? 1 : 0) + 0.25 * (kinds.has('staff_sofa') ? 1 : 0) + 0.2 * (kinds.has('staff_table') ? 1 : 0);
  }
  let officeDesks = 0;
  for (const r of rooms) if (r.key === 'office' && r.valid) officeDesks += r.objects.filter((o) => o.type === 'office_desk').length;
  I.officeDesks = officeDesks;
  I.staffLimit = BASE_STAFF_LIMIT + STAFF_PER_OFFICE_DESK * officeDesks;

  // comfort / bins / info coverage
  const comfort = I.comfort = new Float32Array(NN);
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) comfort[k] = FLOORS[fl[k]]?.comfort || 0;
  const binMap = I.binMap = new Uint8Array(NN);
  const infoMap = I.infoMap = new Uint8Array(NN);
  const splat = (cx, cz, r, fn) => {
    for (let y = Math.max(0, Math.floor(cz - r)); y <= Math.min(N - 1, Math.floor(cz + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(N - 1, Math.floor(cx + r)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cz);
        if (d <= r) fn(y * N + x, d);
      }
  };
  for (const info of infos.values()) {
    if (info.def.comfort) splat(info.cx, info.cz, 5, (k, d) => { comfort[k] += info.def.comfort * (1 - d / 6); });
    if (info.fn === 'bin') splat(info.cx, info.cz, 5, (k) => { binMap[k] = 1; });
    if (info.fn === 'info') splat(info.cx, info.cz, 9, (k) => { infoMap[k] = 1; });
  }

  // counts
  let interior = 0;
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) if (cls[k] === CLS.interior) interior++;
  I.interiorTiles = interior;
  I.tower = fnList('tower').length > 0;
  I.fire = fnList('fire').length > 0;
  I.radar = fnList('radar').length > 0;
  I.hangar = fnList('hangar').length > 0;
  I.capability = capability(I);

  staticIssues(I, sim);
  return I;
}

// ----------------------------------------------------------------- runways
function detectRunways(world, cls, block, wl) {
  const W = RUNWAY_MIN_WIDTH;
  const used = new Uint8Array(NN);
  const isR = (x, y) => x >= 0 && y >= 0 && x < N && y < N && cls[y * N + x] === CLS.runway && !used[y * N + x] && block[y * N + x] !== 1 && !wl[y * N + x];
  const out = [];
  let bx0 = N, by0 = N, bx1 = -1, by1 = -1;
  for (let ti = 0, k = T[0]; ti < TL; k = T[++ti]) if (cls[k] === CLS.runway) { const x = k % N, y = (k / N) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  if (bx1 < 0) return out;
  for (let iter = 0; iter < 6; iter++) {
    let best = null;
    for (const horiz of [true, false]) {
      const B0 = horiz ? by0 : bx0, B1 = horiz ? by1 : bx1, A0 = horiz ? bx0 : by0, A1 = horiz ? bx1 + 1 : by1 + 1;
      for (let b = B0; b + W - 1 <= B1; b++) {
        let run = 0;
        for (let a = A0; a <= A1; a++) {
          let full = a < A1;
          for (let w = 0; full && w < W; w++) full = horiz ? isR(a, b + w) : isR(b + w, a);
          if (full) run++;
          else {
            if (run > 0 && (!best || run > best.len)) best = { horiz, b, a0: a - run, len: run };
            run = 0;
          }
        }
      }
    }
    if (!best || best.len < Math.max(20, W * 3)) break;
    // widen the band while full rows exist on either side (max width 10)
    let b0 = best.b, b1 = best.b + W - 1;
    const rowFull = (b) => { for (let a = best.a0; a < best.a0 + best.len; a++) if (!(best.horiz ? isR(a, b) : isR(b, a))) return false; return true; };
    while (b1 - b0 + 1 < 10 && rowFull(b1 + 1)) b1++;
    while (b1 - b0 + 1 < 10 && rowFull(b0 - 1)) b0--;
    const rw = best.horiz
      ? { horiz: true, x0: best.a0, x1: best.a0 + best.len - 1, y0: b0, y1: b1 }
      : { horiz: false, x0: b0, x1: b1, y0: best.a0, y1: best.a0 + best.len - 1 };
    rw.length = best.len; rw.width = b1 - b0 + 1;
    rw.id = `${rw.x0},${rw.y0},${rw.x1},${rw.y1}`;
    rw.maxClass = null;
    for (const c of CLASSES) if (rw.length >= AIRCRAFT_CLASSES[c].minRunway) rw.maxClass = c;
    for (let y = rw.y0; y <= rw.y1; y++) for (let x = rw.x0; x <= rw.x1; x++) used[y * N + x] = 1;
    out.push(rw);
  }
  return out;
}

/** Runway axis for a landing/takeoff direction (dir 0 = towards +axis). */
export function runwayAxis(rw, dir) {
  if (rw.horiz) {
    const cz = (rw.y0 + rw.y1 + 1) / 2;
    return dir ? { sx: rw.x1 + 1, sz: cz, ex: rw.x0, ez: cz, ux: -1, uz: 0 } : { sx: rw.x0, sz: cz, ex: rw.x1 + 1, ez: cz, ux: 1, uz: 0 };
  }
  const cx = (rw.x0 + rw.x1 + 1) / 2;
  return dir ? { sx: cx, sz: rw.y1 + 1, ex: cx, ez: rw.y0, ux: 0, uz: -1 } : { sx: cx, sz: rw.y0, ex: cx, ez: rw.y1 + 1, ux: 0, uz: 1 };
}
export const onRunwayRect = (rw, x, z, pad = 0) => x >= rw.x0 - pad && x < rw.x1 + 1 + pad && z >= rw.y0 - pad && z < rw.y1 + 1 + pad;

export const classFits = (standCls, acCls) => CLASS_RANK[standCls] >= CLASS_RANK[acCls];

/** Which classes the airport can currently operate. */
function capability(I) {
  const res = {};
  for (const c of CLASSES) {
    const rw = I.runways.some((r) => r.maxClass && CLASS_RANK[r.maxClass] >= CLASS_RANK[c]);
    const stand = I.stands.some((s) => s.reachable && classFits(s.cls, c) && s.rwDist.some((d, i) => d >= 0 && I.runways[i].maxClass && CLASS_RANK[I.runways[i].maxClass] >= CLASS_RANK[c]));
    const fire = c === 'S' || I.fire;
    res[c] = { ok: rw && stand && fire && I.tower, runway: rw, stand, fire, tower: I.tower };
  }
  return res;
}

/** Runways usable for a class, sorted by taxi distance to the stand. */
export function runwaysFor(I, acCls, stand) {
  const list = [];
  I.runways.forEach((rw, i) => {
    if (!rw.maxClass || CLASS_RANK[rw.maxClass] < CLASS_RANK[acCls]) return;
    const d = stand ? stand.rwDist[i] : 0;
    if (stand && d < 0) return;
    list.push({ rw, i, d });
  });
  list.sort((a, b) => a.d - b.d);
  return list;
}

/** Parking pose for an aircraft class on a stand: origin at the stand centre (matches stand markings),
 *  nose towards the stand front. Smaller aircraft on bigger stands move forward to their stop line. */
export function standPark(stand, acCls) {
  const sizeFor = AIRCRAFT_CLASSES[acCls].standSize;
  const off = Math.max(0, (stand.size - sizeFor) / 2);
  return { x: stand.cx + stand.fx * off, z: stand.cz + stand.fy * off, yaw: stand.yaw };
}

// ----------------------------------------------------------------- issues (static part)
function staticIssues(I, sim) {
  const out = I.issues;
  const add = (level, text, x, y) => out.push(x != null ? { level, text, x, y } : { level, text });
  if (!I.runways.length) add('error', 'No runway: paint a straight Runway strip at least 4 tiles wide and 50 long.');
  else {
    const longest = I.runways.reduce((a, r) => (r.length > a.length ? r : a));
    if (!longest.maxClass) add('error', `Runway too short (${longest.length} tiles, regional jets need ${AIRCRAFT_CLASSES.S.minRunway}).`, longest.x0, longest.y0);
    const need = (sim?.contracts || []).reduce((m, c) => (CLASS_RANK[c.aircraftClass] > CLASS_RANK[m] ? c.aircraftClass : m), 'S');
    if (longest.maxClass && CLASS_RANK[longest.maxClass] < CLASS_RANK[need]) add('error', `Runway too short for ${AIRCRAFT_CLASSES[need].name} contracts (needs ${AIRCRAFT_CLASSES[need].minRunway} tiles).`, longest.x0, longest.y0);
    if (sim?.unlocks?.nightops && !I.nightCapable) add('warn', 'Night operations need runway lights along the runway edges.', longest.x0, longest.y0);
  }
  if (!I.tower) add('error', 'No control tower: flights cannot operate.');
  const needsFire = (sim?.contracts || []).some((c) => c.aircraftClass !== 'S');
  if (needsFire && !I.fire) add('error', 'Fire station required for narrow-body and wide-body flights.');
  if (!I.stands.length) add('error', 'No aircraft stands. Place a stand on apron.');
  for (const s of I.stands) if (!s.reachable) add('error', `${s.name} cannot be reached from a runway by taxiway/apron.`, Math.floor(s.cx), Math.floor(s.cz));
  for (const g of I.gates) {
    const [x, y] = [g.info.x0, g.info.y0];
    if (!g.valid) add('warn', `${g.name}: gate desk must be inside a Gate Lounge zone.`, x, y);
    if (!g.linked) add('warn', `${g.name} is not linked to a stand (select it to link).`, x, y);
    if (g.info.secure === 1) add('error', `Security breach: ${g.name} is reachable from landside without passing security.`, x, y);
    else if (!g.secure) add('warn', `${g.name} is not reachable by passengers.`, x, y);
  }
  for (const s of I.stands) {
    if (s.gates.length || s.jetBridge) continue;
    if (I.gates.length) add('info', `${s.name} has no linked gate; the nearest gate will be used.`, Math.floor(s.cx), Math.floor(s.cz));
  }
  if (!I.gates.length && I.stands.length) add('error', 'No gate desk. Build a Gate Lounge with a Gate Desk behind security.');
  for (const room of I.rooms) {
    if (!room.valid && room.missing.length) add('warn', `${room.name} is missing: ${room.missing.map((t) => OBJECTS[t]?.name || t).join(', ')}.`, Math.floor(room.cx), Math.floor(room.cy));
  }
  for (const info of I.objInfo.values()) if (!info.active) add('warn', `${info.def.name} is outside a ${ZONES[ZKEY[info.def.zone]]?.name} zone.`, info.x0, info.y0);
  if (!I.staffRooms.length) add('warn', 'No valid Staff Room: staff recover energy slowly.');
  const desks = I.checkins.filter((d) => d.def.staffRole);
  if (!desks.length) add('error', 'No check-in desks.');
  if (!I.fnList('sorter').length && desks.length) add('error', 'No baggage sorter: place one inside a Baggage Hall.');
  for (const d of desks) {
    if (d.sorterId == null) add('warn', 'Check-in desk not connected to a baggage sorter by conveyors (bags carried manually, slow).', d.x0, d.y0);
    if (d.secure === 2) add('warn', 'Check-in desk is behind security; passengers cannot reach it.', d.x0, d.y0);
  }
  if (!I.fnList('security').length) add('error', 'No security checkpoint.');
  if (!I.roadConnected) add('error', 'No road connection to the motorway — connect a road to a gateway.');
  else if (!I.hasRealSpawn) add('error', 'No bus stop, taxi stand or car park on the connected road network.');
  for (const b of I.badSpawns) add('warn', (b.type === 'taxi' ? 'Taxi stand ' : 'Bus stop ') + b.reason + '.', b.info.x0, b.info.y0);
  if (I.parkingAny && !I.spawns.some((s) => s.type === 'car')) add('warn', 'Car park is not connected to the road network.');
  if (!I.fnList('toilet').length) add('info', 'No restrooms: passengers get uncomfortable.');
  if (!I.fnList('claim').length) add('info', 'No baggage claim: arriving passengers wait for bags at the exit.');
  if (!I.fuelDepots.length && I.stands.length) add('info', 'No fuel depot: aircraft are fuelled by an external service (slower, costs extra).');
  for (const s of I.fnList('sorter')) if (!s.apron) add('warn', 'Baggage sorter has no apron access for baggage tugs.', s.x0, s.y0);
}
