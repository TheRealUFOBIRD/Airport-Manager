// Sky dome + day/night cycle: sun arc, sunrise/sunset colours, blue hour, moon-lit night, stars.
// Also drives the lights, fog and a PMREM environment generated from the sky itself.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
  gl_Position.z *= 0.99999;
}`;

const FRAG = /* glsl */`
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 moonDir;
uniform float sunDisc;
uniform float glow;
uniform float night;
uniform float stars;
varying vec3 vDir;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.42);
  vec3 col = mix(horizon, zenith, t);
  float sd = max(dot(d, sunDir), 0.0);
  float hz = 1.0 - clamp(h * 2.5, 0.0, 1.0);
  col += sunColor * (pow(sd, 5.0) * 0.22 * (0.4 + hz) + pow(sd, 48.0) * 0.5) * glow;
  col += sunColor * smoothstep(0.99955, 0.99975, sd) * sunDisc;
  float md = max(dot(d, moonDir), 0.0);
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.99965, 0.9998, md) * night * 2.2;
  col += vec3(0.20, 0.26, 0.40) * pow(md, 24.0) * night * 0.25;
  if (stars > 0.0 && h > 0.0) {
    vec3 p = d * 260.0;
    vec3 cell = floor(p);
    float r = hash13(cell);
    if (r > 0.9965) {
      vec3 c = cell + 0.5 + (vec3(hash13(cell + 1.7), hash13(cell + 3.1), hash13(cell + 5.3)) - 0.5) * 0.6;
      float dd = length(p - c);
      float tw = 0.6 + 0.4 * hash13(cell + 9.1);
      col += vec3(0.9, 0.93, 1.0) * smoothstep(0.32, 0.0, dd) * stars * tw * smoothstep(0.0, 0.25, h) * 1.6;
    }
  }
  col = mix(col, horizon, smoothstep(0.0, -0.06, h));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function makeSkyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(1, 1, 1) },
      moonDir: { value: new THREE.Vector3(0, 1, 0) },
      sunDisc: { value: 20 }, glow: { value: 1 }, night: { value: 0 }, stars: { value: 0 },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  });
}

// Key colours (sRGB hex) for sky gradient states.
const C = (h) => new THREE.Color(h);
const PAL = {
  day: { zen: C('#3f7fd0'), hor: C('#b8d3ea') },
  golden: { zen: C('#5577b0'), hor: C('#e8c39a') },
  sunset: { zen: C('#3d4f86'), hor: C('#f0915a') },
  blue: { zen: C('#16224a'), hor: C('#3b4a78') },
  night: { zen: C('#03060f'), hor: C('#0c1426') },
};

const _a = new THREE.Color(), _b = new THREE.Color();
function blendPal(elev, out) {
  // elev = sin(sun altitude)
  let A, B, t;
  if (elev > 0.35) { out.zen.copy(PAL.day.zen); out.hor.copy(PAL.day.hor); return; }
  if (elev > 0.12) { A = PAL.golden; B = PAL.day; t = (elev - 0.12) / 0.23; }
  else if (elev > 0.0) { A = PAL.sunset; B = PAL.golden; t = elev / 0.12; }
  else if (elev > -0.1) { A = PAL.blue; B = PAL.sunset; t = (elev + 0.1) / 0.1; }
  else if (elev > -0.22) { A = PAL.night; B = PAL.blue; t = (elev + 0.22) / 0.12; }
  else { out.zen.copy(PAL.night.zen); out.hor.copy(PAL.night.hor); return; }
  t = t * t * (3 - 2 * t);
  out.zen.copy(_a.copy(A.zen).lerp(B.zen, t));
  out.hor.copy(_b.copy(A.hor).lerp(B.hor, t));
}

const SUN_LOW = C('#ff8a45'), SUN_MID = C('#ffd2a0'), SUN_HIGH = C('#fff4e4');
const MOON = C('#9db4e8');

export class SkySystem {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.material = makeSkyMaterial();
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.scale.setScalar(3000);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.name = 'sky';
    scene.add(this.mesh);

    // environment scene (same shader, dimmer sun so reflections don't sparkle)
    this.envMaterial = makeSkyMaterial();
    this.envMaterial.depthTest = false;
    this.envScene = new THREE.Scene();
    const envMesh = new THREE.Mesh(geo, this.envMaterial);
    envMesh.scale.setScalar(50);
    this.envScene.add(envMesh);
    // dark ground hemisphere for the env so the bottom half reflects ground, not sky
    const groundMat = new THREE.MeshBasicMaterial({ color: 0x334028, side: THREE.BackSide, depthTest: false });
    this.envGroundMat = groundMat;
    const g = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), groundMat);
    g.renderOrder = 1;
    this.envScene.add(g);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.envKey = null;

    this.state = {
      minute: 0, elev: 0.5, daylight: 1, night: 0,
      sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), lightDir: new THREE.Vector3(),
      lightColor: new THREE.Color(), lightIntensity: 3,
      zen: new THREE.Color(), hor: new THREE.Color(),
      hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), hemiIntensity: 0.5,
      envIntensity: 1, emissiveBoost: 1, exposure: 1,
    };
  }

  /** minute = minute of day (0..1440, fractional ok). */
  compute(minute) {
    const s = this.state;
    s.minute = minute;
    const theta = (minute - 780) / 1440 * Math.PI * 2; // 13:00 = solar noon
    const elev = Math.cos(theta) * 0.64 + 0.12;
    s.elev = elev;
    // horizontal: east (+X) in the morning, sweeping through south (+Z) to west
    const hx = -Math.sin(theta), hz = Math.cos(theta) * 0.55 + 0.35;
    const hl = Math.hypot(hx, hz) || 1;
    const ch = Math.sqrt(Math.max(0, 1 - elev * elev));
    s.sunDir.set(hx / hl * ch, elev, hz / hl * ch).normalize();
    const melev = clamp(-elev * 0.9 + 0.15, 0.2, 0.75);
    const mc = Math.sqrt(1 - melev * melev);
    s.moonDir.set(-hx / hl * mc, melev, -hz / hl * mc * 0.6 + 0.4 * mc).normalize();

    s.daylight = smoothstep(-0.14, 0.22, elev);
    s.night = 1 - smoothstep(-0.2, 0.02, elev);
    blendPal(elev, s);

    const sunI = smoothstep(-0.03, 0.14, elev);
    const moonI = 1 - smoothstep(-0.12, -0.03, elev);
    if (elev > -0.035) {
      s.lightDir.copy(s.sunDir);
      if (s.lightDir.y < 0.06) { s.lightDir.y = 0.06; s.lightDir.normalize(); }
      const t = smoothstep(0.0, 0.45, elev);
      s.lightColor.copy(SUN_LOW).lerp(SUN_MID, smoothstep(0, 0.5, t)).lerp(SUN_HIGH, smoothstep(0.5, 1, t));
      s.lightIntensity = 2.2 * sunI;
    } else {
      s.lightDir.copy(s.moonDir);
      s.lightColor.copy(MOON);
      s.lightIntensity = 0.55 * moonI;
    }
    s.hemiSky.copy(s.zen).lerp(s.hor, 0.5).lerp(_b.set('#f2efe8'), 0.45 * s.daylight);
    s.hemiGround.set('#4b5236').lerp(_a.set('#0d1118'), s.night);
    s.hemiIntensity = lerp(0.55, 1.5, s.night) * lerp(0.7, 1, s.daylight);
    s.envIntensity = lerp(0.3, 0.55, s.daylight);
    s.emissiveBoost = lerp(1.0, 2.6, s.night);
    s.exposure = lerp(1.35, 0.85, s.daylight);
    return s;
  }

  update(minute, camera, force = false) {
    const s = this.compute(minute);
    this.mesh.position.copy(camera.position);
    for (const [m, sunDisc, glow] of [[this.material, 22, 1], [this.envMaterial, 3, 0.6]]) {
      const u = m.uniforms;
      u.zenith.value.copy(s.zen); u.horizon.value.copy(s.hor);
      u.sunDir.value.copy(s.sunDir); u.moonDir.value.copy(s.moonDir);
      u.sunColor.value.copy(s.lightColor).multiplyScalar(s.elev > -0.035 ? 1 : 0);
      if (s.elev <= -0.035) u.sunColor.value.copy(SUN_LOW).multiplyScalar(smoothstep(-0.15, -0.035, s.elev) * 0.6);
      u.sunDisc.value = sunDisc * smoothstep(-0.05, 0.02, s.elev);
      u.glow.value = glow * (0.4 + 0.6 * (1 - smoothstep(0.1, 0.6, s.elev)));
      u.night.value = s.night;
      u.stars.value = smoothstep(0.5, 1, s.night);
    }
    // regenerate the environment map when the sky has changed noticeably
    const key = Math.round(minute / 8);
    if (force || key !== this.envKey) {
      this.envKey = key;
      this.envGroundMat.color.set('#3a4530').multiplyScalar(lerp(0.08, 1, s.daylight));
      const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
    }
    return s;
  }
}
