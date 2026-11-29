// game.renderer — WebGL renderer, lighting + day/night, post-processing, terrain, world view, camera.
// See ARCHITECTURE.md §6 for the public API. Extensions are documented at the bottom of this file.
import * as THREE from 'three';
import { MAP_SIZE, PLOT_SIZE, PLOTS_PER_SIDE, START_PLOTS } from '../core/constants.js';
import { FLOORS } from '../core/catalog.js';
import { getMaterials } from '../models/library.js';
import { getTextures, setAnisotropy } from './textures.js';
import { SkySystem } from './sky.js';
import { PostChain } from './post.js';
import { RTSControls } from './camera.js';
import { Terrain } from './terrain.js';
import { WorldView } from './world.js';
import { ObjectLayer } from './objects.js';
import { OutsideWorld } from './outside.js';
import { Overlays } from './overlays.js';
import { floorHeightAt } from './floors.js';
import { clamp } from './util.js';

const QUALITY = {
  low: { pixelRatio: 1, shadowMap: 1024 },
  medium: { pixelRatio: 1.5, shadowMap: 2048 },
  high: { pixelRatio: 2, shadowMap: 4096 },
};
const MENU_MINUTE = 16 * 60 + 40;       // golden afternoon behind the main menu
const NO_STATE_MINUTE = 15 * 60 + 30;   // pleasant afternoon without sim time

export async function init(game, container) {
  const webgl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
  webgl.outputColorSpace = THREE.SRGBColorSpace;
  webgl.toneMapping = THREE.ACESFilmicToneMapping;
  webgl.toneMappingExposure = 1;
  webgl.shadowMap.enabled = true;
  webgl.shadowMap.type = THREE.PCFSoftShadowMap;
  webgl.setClearColor(0x000000, 1);
  webgl.info.autoReset = false;
  const canvas = webgl.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%'; canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.tabIndex = -1;
  container.appendChild(canvas);

  setAnisotropy(Math.min(8, webgl.capabilities.getMaxAnisotropy()));
  const tex = getTextures();

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb8d3ea, 150, 600);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 6000);

  // ---- subtle grain detail on the shared model materials (world-space UVs, near-white)
  const mm = getMaterials();
  for (const k of ['std', 'tint']) { if (mm[k] && !mm[k].map) { mm[k].map = tex.grain; mm[k].needsUpdate = true; } }

  // ---- lights
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 700;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4b5236, 0.5);
  scene.add(hemi);

  const sky = new SkySystem(webgl, scene);
  const post = new PostChain(webgl, scene, camera);
  const terrain = new Terrain(scene);
  const world = new WorldView(scene);
  const objects = new ObjectLayer(scene);
  const outside = new OutsideWorld(scene, world.floorMats);
  const overlays = new Overlays(scene);

  const R = {
    scene, camera, webgl, controls: null,
    quality: 'medium', overlay: null, wallMode: 'full',
    sun, hemi, sky, post, terrain, world, objects, outside, overlays,
    overlayGroups: { zones: overlays.zones, plots: overlays.plots, secure: overlays.secure },
    stats: { fps: 0, frameMs: 0, calls: 0, triangles: 0 },
    _ray: new THREE.Raycaster(),
    _size: { w: 1, h: 1 },
  };
  game.renderer = R;

  // ------------------------------------------------------------------ helpers
  const _ndc = new THREE.Vector2();
  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _hit = new THREE.Vector3();
  R.raycaster = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    R._ray.setFromCamera(_ndc, camera);
    return R._ray;
  };
  R.screenToGround = (clientX, clientY, y = 0) => {
    const ray = R.raycaster(clientX, clientY).ray;
    if (ray.direction.y > -1e-4) return null;
    _plane.constant = -y;
    if (!ray.intersectPlane(_plane, _hit)) return null;
    if (_hit.distanceTo(ray.origin) > 4000) return null;
    return { x: _hit.x, z: _hit.z };
  };
  R.screenToTile = (clientX, clientY) => {
    const p = R.screenToGround(clientX, clientY);
    if (!p) return null;
    const x = Math.floor(p.x), y = Math.floor(p.z);
    if (x < 0 || y < 0 || x >= MAP_SIZE || y >= MAP_SIZE) return null;
    return { x, y };
  };
  const _pv = new THREE.Vector3();
  R.projectToScreen = (x, y, z) => {
    const r = canvas.getBoundingClientRect();
    _pv.set(x, y, z).project(camera);
    const visible = _pv.z > -1 && _pv.z < 1 && Math.abs(_pv.x) <= 1.05 && Math.abs(_pv.y) <= 1.05;
    return { x: r.left + (_pv.x + 1) / 2 * r.width, y: r.top + (1 - _pv.y) / 2 * r.height, visible };
  };
  R.focusOn = (wx, wz, zoom) => R.controls.focusOn(wx, wz, zoom);
  R.getDayLight = () => sky.state.daylight;
  R.getNight = () => sky.state.night;
  R.getSunDirection = () => sky.state.lightDir;
  R.floorHeightAt = (wx, wz) => floorHeightAt(game.state?.world, Math.floor(wx), Math.floor(wz));

  // ------------------------------------------------------------------ quality / modes
  function applySize() {
    const w = Math.max(1, container.clientWidth || window.innerWidth), h = Math.max(1, container.clientHeight || window.innerHeight);
    R._size.w = w; R._size.h = h;
    const pr = Math.min(window.devicePixelRatio || 1, QUALITY[R.quality].pixelRatio);
    webgl.setPixelRatio(pr);
    webgl.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    post.setSize(w, h, pr);
  }
  R.setQuality = (q) => {
    if (!QUALITY[q]) q = 'medium';
    R.quality = q;
    const Q = QUALITY[q];
    if (sun.shadow.mapSize.x !== Q.shadowMap) {
      sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    const pr = Math.min(window.devicePixelRatio || 1, Q.pixelRatio);
    webgl.setPixelRatio(pr);
    post.build(q, R._size.w, R._size.h, pr);
    applySize();
  };
  R.setOverlay = (o) => { R.overlay = o || null; };
  R.setWallMode = (m) => { R.wallMode = m === 'cut' ? 'cut' : 'full'; world.setWallMode(R.wallMode); };

  // ------------------------------------------------------------------ controls
  R.controls = new RTSControls(camera, canvas, R);
  R.setQuality('medium');
  new ResizeObserver(applySize).observe(container);
  window.addEventListener('resize', applySize);

  // ------------------------------------------------------------------ state sync
  let zonesDirty = true, plotsDirty = true, gatewaysDirty = true;
  function ownedCenter(w) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let py = 0; py < PLOTS_PER_SIDE; py++) for (let px = 0; px < PLOTS_PER_SIDE; px++) {
      if (!w.plots[py * PLOTS_PER_SIDE + px]) continue;
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
    }
    if (x1 < 0) return [MAP_SIZE / 2, MAP_SIZE / 2];
    return [(x0 + x1 + 1) * PLOT_SIZE / 2, (y0 + y1 + 1) * PLOT_SIZE / 2];
  }
  function fullRebuild(state) {
    const w = state ? state.world : null;
    world.setWorld(w);
    objects.rebuild(w);
    terrain.updatePlots(w ? w.plots : null);
    const seed = state ? (state.meta?.seed ?? 1) : 1337;
    if (seed !== terrain.seed || !terrain.items) terrain.generate(seed, outside.blocked);
    if (seed !== outside.trafficSeed) outside.buildTraffic(seed);
    outside.updateGateways(w);
    zonesDirty = true; plotsDirty = true;
  }
  const ev = game.events;
  ev.on('state:loaded', (state) => {
    fullRebuild(state || null);
    if (!state) { wasRunning = false; return; }
    const [cx, cz] = ownedCenter(state.world);
    R.controls.snap(cx, cz, 78, Math.PI / 4, THREE.MathUtils.degToRad(52));
    wasRunning = true;
  });
  ev.on('world:changed', (e) => {
    if (!game.state) return;
    world.onWorldChanged(e);
    const L = e.layers || [];
    if (L.includes('zone')) zonesDirty = true;
    if (L.includes('plots')) { plotsDirty = true; }
    if (L.includes('floor')) { objects.refreshRect(e.x0, e.y0, e.x1, e.y1); objects.poolsDirty = true; gatewaysDirty = true; }
    if (L.includes('plots')) gatewaysDirty = true;
  });
  ev.on('plots:changed', () => { plotsDirty = true; });
  ev.on('object:added', (o) => objects.add(o));
  ev.on('object:removed', (o) => objects.remove(o));
  ev.on('object:changed', (o) => objects.changed(o));
  ev.on('settings:changed', (s) => {
    if (!s) return;
    const q = s.quality || s.graphics || s.graphicsQuality;
    if (q && q !== R.quality && QUALITY[q]) R.setQuality(q);
    if (s.wallMode) R.setWallMode(s.wallMode);
    if (typeof s.edgePan === 'boolean') R.controls.edgePan = s.edgePan;
  });

  fullRebuild(null);
  let wasRunning = false;
  let menuYaw = 0.6, hlT = 0;
  const MENU_C = [0, 0];
  for (const [px, py] of START_PLOTS) { MENU_C[0] += (px + 0.5) * PLOT_SIZE / START_PLOTS.length; MENU_C[1] += (py + 0.5) * PLOT_SIZE / START_PLOTS.length; }
  R.controls.snap(MENU_C[0], MENU_C[1], 175, menuYaw, 0.42);

  // ------------------------------------------------------------------ frame
  const _basis = new THREE.Matrix4(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
  const _st = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _zero = new THREE.Vector3();
  let fpsAcc = 0, fpsN = 0;

  function updateShadowCamera(target, dir, distance) {
    const S = clamp(distance * 0.8, 14, 170);
    const cam = sun.shadow.camera;
    if (cam.right !== S) { cam.left = -S; cam.right = S; cam.top = S; cam.bottom = -S; cam.updateProjectionMatrix(); }
    sun.shadow.normalBias = 0.02 + S * 0.0005;
    const texel = (2 * S) / sun.shadow.mapSize.x;
    _basis.lookAt(dir, _zero, _up);
    _basis.extractBasis(_ax, _ay, _az);
    const px = Math.round(target.dot(_ax) / texel) * texel;
    const py = Math.round(target.dot(_ay) / texel) * texel;
    const pz = target.dot(_az);
    _st.copy(_ax).multiplyScalar(px).addScaledVector(_ay, py).addScaledVector(_az, pz);
    sun.target.position.copy(_st);
    sun.position.copy(_st).addScaledVector(dir, 320);
    sun.target.updateMatrixWorld();
  }

  R.update = (dt) => {
    const t0 = performance.now();
    const c = R.controls;
    // camera: cinematic orbit in the menu
    if (!game.running || !game.state) {
      if (wasRunning) { fullRebuild(game.state); wasRunning = false; }
      menuYaw += dt * 0.035;
      c.enabled = false;
      c.snap(MENU_C[0] + Math.sin(menuYaw * 0.7) * 20, MENU_C[1] + 6 + Math.cos(menuYaw * 0.5) * 10, 150, menuYaw, 0.38);
    } else {
      c.enabled = true;
      c.update(dt);
    }
    camera.near = clamp(c.distance * 0.04, 0.2, 8);
    camera.updateProjectionMatrix();

    // time of day
    let minute = NO_STATE_MINUTE;
    if (!game.running || !game.state) minute = MENU_MINUTE;
    else if (game.state.sim && game.state.sim.time && typeof game.state.sim.time.minute === 'number') minute = game.state.sim.time.minute;
    const mod = ((minute % 1440) + 1440) % 1440;
    const s = sky.update(mod, camera);
    sun.color.copy(s.lightColor);
    sun.intensity = s.lightIntensity;
    hemi.color.copy(s.hemiSky);
    hemi.groundColor.copy(s.hemiGround);
    hemi.intensity = s.hemiIntensity;
    scene.environmentIntensity = s.envIntensity;
    webgl.toneMappingExposure = s.exposure;
    scene.fog.color.copy(s.hor);
    scene.fog.near = 60 + c.distance * 0.9;
    scene.fog.far = 380 + c.distance * 2.6;
    updateShadowCamera(c.target, s.lightDir, c.distance);
    mm.emissive.color.setScalar(s.emissiveBoost);
    outside.update(dt, s.night, s.emissiveBoost);
    world.setNight(s.night);
    post.setNight(s.night);
    objects.updatePools(s.night);

    // world sync
    world.process();
    if (zonesDirty) { zonesDirty = false; overlays.buildZones(game.state?.world); }
    if (plotsDirty) {
      plotsDirty = false;
      overlays.buildPlots(game.state?.world);
      terrain.updatePlots(game.state ? game.state.world.plots : null);
    }
    world.updateRoofs(c.distance, dt);
    if (gatewaysDirty && game.state) { gatewaysDirty = false; outside.updateGateways(game.state.world); }

    // overlays
    const tool = game.tools?.current?.tool;
    hlT += dt;
    const roadTool = tool === 'floor' && FLOORS[game.tools?.current?.arg]?.cls === 'road';
    outside.setHighlight(!!game.state && (roadTool || R.overlay === 'gateways'), hlT);
    overlays.zones.visible = !!game.state && (R.overlay === 'zones' || tool === 'zone');
    overlays.plots.visible = !!game.state && (R.overlay === 'plots' || tool === 'plot');
    overlays.secure.visible = !!game.state && R.overlay === 'secure';

    // stats
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 0.5) { R.stats.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    R.stats.updateMs = performance.now() - t0;
  };

  R.render = () => {
    const t0 = performance.now();
    webgl.info.reset();
    post.render();
    R.stats.frameMs = performance.now() - t0;
    R.stats.calls = webgl.info.render.calls;
    R.stats.triangles = webgl.info.render.triangles;
  };

  // warm up shaders a little so the first frame doesn't hitch
  try { webgl.compile(scene, camera); } catch (_) { /* ignore */ }
}

/*
 * API extensions (backwards compatible with ARCHITECTURE.md §6):
 *   renderer.getNight() -> 0..1, renderer.getSunDirection() -> Vector3 (current shadow light dir)
 *   renderer.floorHeightAt(wx, wz) -> floor top height at a world position (interior floors are raised 0.03)
 *   renderer.overlayGroups.{zones,plots,secure} -> THREE.Group (sim may add meshes to `secure`)
 *   renderer.screenToGround(cx, cy, y = 0) optional plane height
 *   renderer.stats {fps, frameMs, calls, triangles}
 *   renderer.objects.worldBox(obj) -> Box3 of a placed object's model
 */
