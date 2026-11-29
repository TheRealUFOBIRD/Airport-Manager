// Time helpers. sim.time.minute = absolute game minutes since day 0 00:00.
import { MINUTES_PER_DAY } from '../core/constants.js';
import { NIGHT_START, NIGHT_END } from './config.js';

export const dayOf = (m) => Math.floor(m / MINUTES_PER_DAY);
export const minuteOfDay = (m) => ((m % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
const pad = (n) => (n < 10 ? '0' : '') + n;
export function fmtTime(m) {
  const md = Math.floor(minuteOfDay(m));
  return pad(Math.floor(md / 60)) + ':' + pad(md % 60);
}
export const fmtDayTime = (m) => `Day ${dayOf(m) + 1} ${fmtTime(m)}`;
export function isNight(m) {
  const md = minuteOfDay(m);
  return md >= NIGHT_START || md < NIGHT_END;
}
