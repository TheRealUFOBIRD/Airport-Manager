// Movement primitives shared by agents, vehicles and aircraft. Headings are three.js yaw:
// forward = (sin h, cos h) in (x, z).
export const TAU = Math.PI * 2;
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export const headingTo = (dx, dz) => Math.atan2(dx, dz);
export function turnToward(h, target, maxStep) {
  const e = wrapAngle(target - h);
  return wrapAngle(h + Math.max(-maxStep, Math.min(maxStep, e)));
}
export function savePrev(e) { e.px = e.x; e.pz = e.z; e.ph = e.h; if (e.y !== undefined) { e.py = e.y; e.ppitch = e.pitch; } }

/**
 * Walker: follows e.path (flat [x,z...]) from index e.pi, then a final leg to (e.gx, e.gz).
 * Intermediate waypoints get the agent's personal offset (e.ox, e.oz). Returns true when arrived.
 */
export function stepWalk(e, dt) {
  let rem = e.spd * dt;
  const wp = e.path;
  const n = wp ? wp.length >> 1 : 0;
  let i = e.pi;
  let moved = 0;
  while (rem > 1e-6) {
    let tx, tz;
    if (i < n) {
      const last = i === n - 1;
      tx = wp[2 * i] + (last ? 0 : e.ox || 0); tz = wp[2 * i + 1] + (last ? 0 : e.oz || 0);
      if (last && e.gx !== undefined && e.gx !== null) { tx = wp[2 * i]; tz = wp[2 * i + 1]; }
    } else if (i === n && e.gx !== undefined && e.gx !== null) { tx = e.gx; tz = e.gz; }
    else break;
    const dx = tx - e.x, dz = tz - e.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4) e.h = turnToward(e.h, Math.atan2(dx, dz), 10 * dt + 0.25);
    if (d <= rem) { e.x = tx; e.z = tz; rem -= d; moved += d; i++; }
    else { e.x += dx / d * rem; e.z += dz / d * rem; moved += rem; rem = 0; }
  }
  e.pi = i;
  e.walk = (e.walk || 0) + moved;
  const done = i >= n + ((e.gx !== undefined && e.gx !== null) ? 1 : 0);
  return done;
}

/** Set a straight walk to (x, z). */
export function walkDirect(e, x, z) {
  e.path = []; e.pi = 0; e.gx = x; e.gz = z;
}

/**
 * Pure-pursuit path follower for vehicles/aircraft. e: {x,z,h,spd,path,pi}. opts: {vmax, accel, decel,
 * turnR, look, minTurn, reverse}. Returns true when the end was reached.
 */
export function pursue(e, dt, o) {
  const wp = e.path;
  const n = wp.length >> 1;
  if (!n) return true;
  // advance past reached waypoints
  while (e.pi < n - 1) {
    const dx = wp[2 * e.pi] - e.x, dz = wp[2 * e.pi + 1] - e.z;
    const d = Math.hypot(dx, dz);
    // also skip if waypoint is behind us and next one is closer
    if (d < Math.max(0.9, o.look * 0.55)) { e.pi++; continue; }
    break;
  }
  // lookahead target
  let tx = wp[2 * e.pi], tz = wp[2 * e.pi + 1];
  let dist0 = Math.hypot(tx - e.x, tz - e.z);
  let need = o.look - dist0;
  for (let j = e.pi; need > 0 && j < n - 1; j++) {
    const ax = wp[2 * j], az = wp[2 * j + 1], bx = wp[2 * j + 2], bz = wp[2 * j + 3];
    const seg = Math.hypot(bx - ax, bz - az);
    if (seg >= need) { tx = ax + (bx - ax) * need / seg; tz = az + (bz - az) * need / seg; need = 0; }
    else { tx = bx; tz = bz; need -= seg; }
  }
  // remaining distance (only matters near the end)
  let remain = 1e9;
  if (e.pi >= n - 4) {
    remain = dist0;
    for (let j = e.pi; j < n - 1; j++) remain += Math.hypot(wp[2 * j + 2] - wp[2 * j], wp[2 * j + 3] - wp[2 * j + 1]);
  }
  const lastX = wp[2 * n - 2], lastZ = wp[2 * n - 1];
  const dLast = Math.hypot(lastX - e.x, lastZ - e.z);
  if (e.pi === n - 1 && dLast < (o.arrive || 0.35)) { e.spd = 0; return true; }
  const desired = Math.atan2(tx - e.x, tz - e.z);
  const err = wrapAngle(desired - e.h);
  const rate = Math.max(o.minTurn || 0.35, Math.abs(e.spd) / o.turnR);
  e.h = wrapAngle(e.h + Math.max(-rate * dt, Math.min(rate * dt, err)));
  let vt = o.vmax * Math.max(0.22, Math.min(1, 1 - Math.abs(err) / 1.3));
  vt = Math.min(vt, Math.sqrt(2 * o.decel * Math.max(0, remain)) + 0.25);
  if (o.limit != null) vt = Math.min(vt, o.limit);
  if (e.spd < vt) e.spd = Math.min(vt, e.spd + o.accel * dt);
  else e.spd = Math.max(vt, e.spd - o.decel * dt);
  const step = e.spd * dt;
  e.x += Math.sin(e.h) * step; e.z += Math.cos(e.h) * step;
  // passed the final point?
  if (e.pi === n - 1 && dLast < 1.2 && Math.abs(err) > 1.9) { e.spd = 0; return true; }
  return false;
}

export function pathRemaining(e) {
  const wp = e.path; if (!wp) return 0;
  const n = wp.length >> 1;
  if (e.pi >= n) return 0;
  let r = Math.hypot(wp[2 * e.pi] - e.x, wp[2 * e.pi + 1] - e.z);
  for (let j = e.pi; j < n - 1; j++) r += Math.hypot(wp[2 * j + 2] - wp[2 * j], wp[2 * j + 3] - wp[2 * j + 1]);
  return r;
}
