// Shared walker helpers for passengers and staff.
import { MAP_SIZE } from '../core/constants.js';
import { nearestPassable } from './pathfinding.js';
import { walkDirect } from './movement.js';

const N = MAP_SIZE;

/**
 * Plan a walk to world point (gx, gz) on mask `maskName` (key of infra). Returns
 * true (path set), 'wait' (pathfinder budget exhausted, retry next tick) or false (unreachable).
 */
export function goTo(ctx, e, gx, gz, maskName) {
  const mask = ctx.I[maskName];
  let sx = Math.floor(e.x), sy = Math.floor(e.z);
  let tx = Math.floor(gx), ty = Math.floor(gz);
  if (sx === tx && sy === ty) { walkDirect(e, gx, gz); return true; }
  if (sx < 0 || sy < 0 || sx >= N || sy >= N || !mask[sy * N + sx]) {
    const s = nearestPassable(mask, sx, sy, 4);
    if (!s) return false;
    [sx, sy] = s;
  }
  if (tx < 0 || ty < 0 || tx >= N || ty >= N || !mask[ty * N + tx]) {
    const t = nearestPassable(mask, tx, ty, 3);
    if (!t) return false;
    [tx, ty] = t;
    if (tx !== Math.floor(gx) || ty !== Math.floor(gz)) { gx = tx + 0.5; gz = ty + 0.5; }
  }
  if (sx === tx && sy === ty) { walkDirect(e, gx, gz); return true; }
  const wp = ctx.pf.find(mask, sx, sy, tx, ty, { key: maskName });
  if (wp === undefined) return 'wait';
  if (wp === null) return false;
  e.path = wp; e.pi = wp.length > 2 ? 1 : 0; e.gx = gx; e.gz = gz;
  return true;
}

export const stopWalk = (e) => { e.path = null; e.pi = 0; e.gx = null; e.gz = null; };
export const isWalking = (e) => e.path !== null && e.path !== undefined;

export function tileOf(e) { return Math.floor(e.z) * N + Math.floor(e.x); }
