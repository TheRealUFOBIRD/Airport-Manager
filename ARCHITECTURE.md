# Airport Manager — Architecture & Contracts

Static HTML5 game (no build step) hosted on GitHub Pages. Three.js r170 via import map
(`three`, `three/addons/`), PeerJS 1.5.4 (global `Peer`) for WebRTC co-op. Plain ES modules.
Run locally with `node tools/serve.mjs 8080` → http://localhost:8080.

**Everything here is a contract between modules. Do not change a contract silently — if you
must extend one, extend it backwards-compatibly and document it in this file.**

## 1. File ownership

| Area | Files | Owner |
|---|---|---|
| Core (state, commands, catalog, geometry, game, events, constants) | `js/core/*` | lead (read-only for others; additive edits to `catalog.js` OK if documented) |
| Voxel builder + model registry | `js/models/voxel.js`, `js/models/library.js` | lead |
| 3D models | `js/models/*.js` (except the two above), `js/models/index.js`, `tools/model-viewer.html` | models agent |
| Rendering, terrain, textures, world view, camera, build tools | `js/render/*`, `js/build/*` | render agent |
| Simulation (passengers, staff, flights, aircraft, economy, rooms, pathfinding) + its 3D views | `js/sim/*` | sim agent |
| UI (menus, HUD, panels, CSS) | `js/ui/*`, `css/*` | UI agent |
| Multiplayer + save files | `js/net/*`, `js/io/*` | net agent |
| Boot | `index.html`, `js/main.js` | lead |

## 2. Units & coordinates

- **1 tile = 1 world unit ≈ 2 m.** Map is `MAP_SIZE`=192 tiles square. Grid `(x, y)` ↔ world `(x, 0, y)`;
  tile centre = `(x+0.5, 0, y+0.5)`. Grid **y = world +Z**. World +Y is up.
- Land is split into 32×32 plots (16×16 = 256 plots, map 512×512 tiles ≈ 1 km). Start owns a 4×2 block on the
  SOUTH map border (`START_PLOTS`). Only owned tiles are buildable. Price: `plotPrice(world)`.
- **Road gateways** (`GATEWAYS` in constants, helpers `gatewayTiles(g)`, `isGatewayTile(x,y)`, `gatewayInfo(world,g)`
  in state.js): pre-built 2-lane public road stubs from the map border inward. They cannot be removed or built over.
  ALL landside traffic (cars, taxis, buses, passengers arriving/leaving, staff commuting, fuel/catering supply
  trucks) enters and leaves the map only through gateways whose inner end is connected by player-built road
  tiles to the airport (bus stop / taxi stand / car park). Outside the map the renderer draws the public highway
  network that the gateways connect to (with ambient traffic). Gateways on unowned plots work once bought.
  S1 "South Motorway" (main) and S2 start inside the starting land.
- **Walls are full-tile blocks** (one wall type per tile, 1×1×WALL_HEIGHT, no thin/connecting walls). Glass blocks, door blocks (passable per WALLS.pass) and fences follow the same rule.
- Scale references: person 0.9 tall, door opening 1.15, desk/counter 0.5, seat 0.22, wall `WALL_HEIGHT`=1.6.
- Objects have rotation `rot` 0..3. In the object's local frame (rot 0) the footprint is `size=[w,h]`
  (local `lx∈[0,w)`, `ly∈[0,h)`) and the **front faces +ly** (world +Z). Rotations map front to
  r0:+y, r1:+x, r2:−y, r3:−x; three.js `rotation.y = rot * π/2`. `obj.x, obj.y` = min corner of the
  rotated footprint. Use `js/core/geometry.js` (`footprint`, `localToGrid`, `objLocalToWorld`, `objectCenter`, `DIRS`).

## 3. State

`game.state = { version, meta:{name, seed, createdAt}, world, sim }`

`world` (see `js/core/state.js`): `floor`, `wall`, `zone` (Uint8Array per tile, indices into `FLOORS`, `WALLS`,
`ZONES`), `objects` (Map id → `{id,type,x,y,rot,data}`), `objGrid` (Int32Array, derived),
`plots` (Uint8Array), `plotsBought`, `nextObjectId`.

`sim` is **plain JSON** owned by the sim agent (no class instances / typed arrays / THREE objects; keep caches
outside the state). Fields the UI relies on:

```
sim.time        { minute, speed }      // minute: absolute game minutes (day = floor(minute/1440)); speed ∈ SPEEDS
sim.money       number
sim.unlocks     { [upgradeId]: true }
sim.loan        { balance, dailyRate }
sim.ledger      { today:{income:{cat:n}, expense:{cat:n}}, days:[{day, income, expense, net, byCat:{...}}] } // last 30 days
sim.rating      { stars 0..5, satisfaction, onTime, cleanliness, security, facilities, airlines }   // each 0..100
sim.airlines    [{ id, name, code, color, color2, tier 1..3, relation 0..100 }]
sim.offers      [{ id, airlineId, aircraftClass 'S'|'M'|'L', times:[minuteOfDay], paxPerFlight, payPerPax, landingFee,
                   durationDays, expiresAt, minStars, requirements:[text] }]
sim.contracts   [{ id, airlineId, aircraftClass, times:[minuteOfDay], paxPerFlight, payPerPax, landingFee,
                   startDay, endDay, satisfaction 0..100, flightsDone, flightsLate, flightsCancelled }]
sim.flights     [{ id, contractId, airlineId, code, aircraftClass, arr, dep, standId, gateId, status, paxDep,
                   paxCheckedIn, paxBoarded, paxArr, bagsTotal, bagsLoaded, delay }]
                   status: scheduled|inbound|landing|taxiIn|atStand|boarding|pushback|taxiOut|takeoff|departed|cancelled
sim.staff       [{ id, name, role, wage, energy 0..100, state, assignedId }]
sim.staffLimit  number
sim.stats       { paxToday, paxTotal, flightsToday, flightsTotal, ... }
sim.objectives  [{ id, text, done, reward }]
```

## 4. Commands (all mutations)

`game.dispatch(cmd)` from anywhere. Offline/host executes; a client forwards to the host. Registry in
`js/core/commands.js` (`registerCommand(type, {scope, prepare?, apply})`). `scope:'world'` commands are
re-broadcast by the host and applied on clients via `game.applyRemoteCommand`. `scope:'sim'` commands run
only on the host; clients see results via sim snapshots. `apply` must be deterministic given `cmd`
(`prepare` stamps ids/seeds on the host). Money: `game.spend(amount, category, cmd)` / `game.earn(amount, category)`.

World commands (lead, implemented):
| type | params |
|---|---|
| `buildFloor` | `x0,y0,x1,y1, floor` (0 removes) |
| `buildWalls` | `tiles:[x,y,x,y…], wall` (0 removes) |
| `paintZone` | `x0,y0,x1,y1, zone` (0 clears) |
| `placeObject` | `objType, x, y, rot` |
| `removeObject` | `id` |
| `setObjectData` | `id, key, value` (e.g. gate desk `standId`, stand `name`) |
| `demolish` | `x0,y0,x1,y1, layers:['objects','walls','floors','zones']` |
| `buyPlot` | `px, py` |

Validation helper for previews: `canPlaceObject(game, type, x, y, rot)` → `{ok, reason, cost}`; `plotPrice(world)`.

Sim commands (sim agent implements, `scope:'sim'`):
| type | params |
|---|---|
| `setSpeed` | `speed` |
| `hireStaff` | `role, count` |
| `fireStaff` | `id` |
| `acceptOffer` / `declineOffer` | `offerId` |
| `cancelContract` | `contractId` |
| `assignStand` | `flightId, standId` |
| `buyUpgrade` | `upgradeId` |
| `takeLoan` / `repayLoan` | `amount` |

## 5. Events (`game.events`)

| event | payload | emitted by |
|---|---|---|
| `state:loaded` | state | core (new game / load / join) — rebuild everything |
| `world:changed` | `{x0,y0,x1,y1,layers:['floor'|'wall'|'zone'|'objects'|'plots']}` | core |
| `object:added` / `object:removed` / `object:changed` | obj | core |
| `plots:changed` | `{px,py}` | core |
| `money:changed` | `{delta, category}` | core |
| `command:applied` | `{cmd, scope}` | core (host/offline only) |
| `notify` | `{text, level:'info'|'good'|'warn'|'bad', x?, y?}` | anyone → UI toast |
| `tool:changed` | `{tool, arg}` | tools |
| `tool:hover` | `{x, y, valid, reason, cost, label}` or null | tools |
| `select` | `{kind:'object'|'passenger'|'staff'|'aircraft'|'flight', id}` or null | tools / UI |
| `sim:day` | `{day, income, expense}` | sim |
| `sim:flight` | `{flight}` (status changed) | sim |
| `net:status` | `{role, status, code?, error?}` | net |
| `net:players` | `players[]` | net |
| `chat:send` | `{text}` | UI → net |
| `chat:message` | `{name, color, text, system?}` | net → UI |
| `settings:changed` | settings object | UI |

## 6. Subsystem interfaces

Every module exports `init(game, ...)` (called by `js/main.js`, order: sim, render, build, io, net, ui).
The main loop calls `sim.update(dt)` (host/offline) or `sim.clientUpdate(dt)` (client), then
`tools.update`, `net.update`, `ui.update`, `renderer.update`, `renderer.render` — every frame, `dt` in seconds.
**Every module must work while `game.state` is null (main menu).**

### game.renderer (render agent)
`scene, camera, webgl (THREE.WebGLRenderer), controls, update(dt), render(), setQuality('low'|'medium'|'high'),
quality, setOverlay(null|'zones'|'plots'|'secure'), overlay, setWallMode('full'|'cut'), wallMode,
screenToGround(clientX, clientY) → {x, z} | null  (world point on y=0),
screenToTile(clientX, clientY) → {x, y} | null, raycaster(clientX, clientY) → THREE.Raycaster,
projectToScreen(x, y, z) → {x, y, visible}, focusOn(wx, wz, zoom?), getDayLight() → 0 (night)..1 (day)`.
Keyboard: WASD/arrows pan, Q/E rotate, wheel zoom, right-drag pan, middle-drag rotate.
**All keyboard handlers ignore events whose target is an input/textarea/select.**

### game.tools (render agent, `js/build`)
`setTool(tool, arg)` — tools: `select`, `floor`(floorId), `wall`(wallId, 0 = remove), `zone`(zoneId, 0 = clear),
`object`(objType), `demolish`(layers?), `plot`. `current {tool,arg}`, `rot`, `rotate()`,
`cancel()`, `update(dt)`, `selected`. R rotates, Esc/right-click cancels.
Shows ghost previews (green valid / red invalid) with cost labels. Emits `tool:changed`, `tool:hover`, `select`.
Select tool: first `game.sim.pick(raycaster)` for agents/aircraft, then objects via tile.

### game.sim (sim agent)
`setupNewGame(state, opts)`, `onStateLoaded(state)`, `update(dt)`, `clientUpdate(dt)`,
`netSnapshot(full:boolean) → json`, `netApply(json)`,
`pick(raycaster) → {kind,id}|null`, `inspect({kind,id}) → {title, subtitle?, stats:[[label,value]], bars:[[label,0..1]], actions:[{label, cmd, danger?}]}|null`,
`issues() → [{level:'error'|'warn'|'info', text, x?, y?}]` (airport validation for the UI),
`rooms() → [{zone, size, valid, missing:[objType]}]`.
The sim owns its 3D views (passengers, staff, aircraft, vehicles, bags) and adds them to `game.renderer.scene`.

### game.net (net agent)
`role 'offline'|'host'|'client'`, `host({name}) → Promise<code>`, `join(code, {name}) → Promise`, `leave()`,
`players [{id,name,color,isHost}]`, `sendCommand(cmd)`, `update(dt)`. Renders remote players' cursors.

### game.io (net agent)
`exportSave()` downloads `<name>-day<N>.airport`; `importSave(file) → Promise`. Uses `game.serialize()` /
`game.loadSerialized(data)`. Gzip via CompressionStream when available (detect magic `1f 8b` on import, fall back to JSON).

### game.ui (UI agent)
`init(game, rootEl)`, `update(dt)`, `toast(text, level)`, `openPanel(id)`, `settings` (graphics quality, wall mode,
volume, player name; persisted in localStorage — settings only, never the save game).

## 7. Multiplayer protocol (host-authoritative, PeerJS data channels, JSON)

Peer id = `airport-manager-<CODE>` (6 chars A–Z/2–9). Messages `{t, ...}`:
`hello{name}` → `welcome{you:{id,color}, state:<serialized>, players}`; `cmd{cmd}` (client→host request, host→clients
broadcast of applied world commands); `reject{reason}`; `snap{d}` (fast, 10 Hz: `sim.netSnapshot(false)`);
`simfull{d}` (every 2 s: `sim.netSnapshot(true)`); `cursor{x,y,tool}`; `chat{name,color,text}`; `players{list}`;
`ping{t}`/`pong{t}`. When the host loads a save, it re-sends `welcome` to everyone.
If the host disconnects, clients may "continue offline" with their current state.

## 8. Models (`js/models`)

`defineModel(id, () => builder.build({footprint:[w,h]}))`. Use `VoxelBuilder` (`js/models/voxel.js`). Unit defaults
to 1/16 tile per voxel (16 voxels per tile); aircraft may use 1/8. Origin = footprint centre at floor level; front
faces +Z. Material keys: `std, metal, glossy, glass, emissive, tint, tintGlossy` (tint parts are multiplied by a
per-instance colour → shirts, liveries, car paint). Object models are rendered with InstancedMesh per (model, part).

Required ids: every `model` in `OBJECT_LIST` plus
`aircraft_small|medium|large` (nose +Z, length/span per `AIRCRAFT_CLASSES`, livery parts `tintGlossy`; anchors
`door` (front-left door, sill height), `cargo`, `nose`), `person_body_a|b|c` (feet at y=0, ~0.9 tall, shirt `tint`,
legs NOT included; anchor `hip`), `person_leg` (pivot at hip y=0, extends down to −0.42), `suitcase`,
`car`, `taxi`, `bus`, `baggage_tug`, `baggage_cart`, `fuel_truck`, `catering_truck`, `pushback_tug`, `stairs_truck`,
`bag`, `litter`, scenery `bush`, `rock`.

## 9. Style

Semi-realistic, grounded: muted real-world materials (concrete, brushed steel, glass, carpet), warm interior light,
crisp shadows, ACES tone mapping, subtle AO, day/night cycle with emissive windows/lamps at night.
UI: dark translucent glass panels, Inter font, accent `#3aa7ff`, good = `#5fd38a`, warn = `#f0b43c`, bad = `#ef5a5a`.

## 10. Performance budget

60 fps on a mid laptop at "medium": InstancedMesh everywhere, no per-object Mesh for static stuff, path requests
time-sliced, sim at fixed step (e.g. 10 Hz logic, interpolated rendering), ≤ 1 shadow-casting light, GC-free hot loops.
