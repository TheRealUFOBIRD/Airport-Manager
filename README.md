# ✈️ Airport Manager

Build and run your own airport — in voxel 3D, right in the browser, alone or together with a friend.

**Play:** https://therealufobird.github.io/Airport-Manager/

## Features
- **Voxel 3D, top-down** — semi-realistic lighting, shadows, day/night cycle, glowing runway lights at night.
- **Build everything**: runways, taxiways, aprons, stands, terminals (floors, walls, glass, doors), rooms (restrooms, staff rooms, baggage halls, gate lounges, food courts, retail, offices).
- **Huge map**: start on a small plot at the edge of a 1 km² map, connect roads to the motorway gateways and buy land to expand.
- **Manage** passengers, staff and airlines: check-in → baggage → security → shops & food → gates → boarding, while aircraft land, taxi, turn around and take off.
- **Airline contracts**, finances, loans, upgrades (narrow-body, wide-body, jet bridges, duty free, night ops …), star rating and objectives.
- **Co-op multiplayer** — two players build and manage the same airport at the same time (peer-to-peer via WebRTC, just share a room code).
- **Save games as files** — export/import `.airport` files; nothing is stored in your browser.

## Controls
| Input | Action |
|---|---|
| WASD / arrows, right-drag | Pan |
| Q / E, middle-drag | Rotate |
| Mouse wheel | Zoom |
| R | Rotate object |
| Esc / right-click | Cancel tool |
| Space | Pause |
| Ctrl+S | Export save |

## Run locally
No build step. Serve the folder with any static server, e.g.

```
node tools/serve.mjs 8080
```

then open http://localhost:8080. `tools/model-viewer.html` previews every 3D model.

## Tech
Three.js r170 (ES modules via import map), PeerJS (WebRTC) for co-op, procedural voxel models and textures. See [ARCHITECTURE.md](ARCHITECTURE.md).
