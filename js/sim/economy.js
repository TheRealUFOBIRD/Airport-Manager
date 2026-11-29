// Ledger (via money:changed), daily costs, loans, upgrades.
import { UPGRADES, OBJECTS } from '../core/catalog.js';
import { UTILITY_PER_TILE } from './config.js';
import { dayOf } from './time.js';

export const INCOME_CATS = ['passengerFees', 'landingFees', 'retail', 'food', 'parking', 'other', 'refund'];
export const EXPENSE_CATS = ['construction', 'land', 'wages', 'upkeep', 'utilities', 'loanInterest', 'penalties', 'other'];
const SKIP = new Set(['loan']);

export function recordMoney(sim, delta, category) {
  if (!delta || SKIP.has(category)) return;
  const t = sim.ledger.today;
  if (delta > 0) t.income[category] = (t.income[category] || 0) + delta;
  else t.expense[category] = (t.expense[category] || 0) - delta;
}

/** Daily fixed costs, charged at midnight before the ledger closes. */
export function chargeDaily(ctx) {
  const sim = ctx.sim, I = ctx.I, w = ctx.game.state.world;
  const wages = sim.staff.reduce((a, s) => a + (s.wage || 0), 0);
  if (wages) ctx.charge(wages, 'wages');
  let upkeep = 0;
  for (const o of w.objects.values()) upkeep += OBJECTS[o.type]?.upkeep || 0;
  if (upkeep) ctx.charge(Math.round(upkeep * sim.mult.cost), 'upkeep');
  const util = Math.round((I?.interiorTiles || 0) * UTILITY_PER_TILE * sim.mult.cost);
  if (util) ctx.charge(util, 'utilities');
  if (sim.loan.balance > 0) ctx.charge(Math.round(sim.loan.balance * sim.loan.dailyRate), 'loanInterest');
}

export function closeDay(ctx, day) {
  const sim = ctx.sim;
  const t = sim.ledger.today;
  const income = Object.values(t.income).reduce((a, b) => a + b, 0);
  const expense = Object.values(t.expense).reduce((a, b) => a + b, 0);
  const byCat = {};
  for (const [k, v] of Object.entries(t.income)) byCat[k] = Math.round((byCat[k] || 0) + v);
  for (const [k, v] of Object.entries(t.expense)) byCat[k] = Math.round((byCat[k] || 0) - v);
  const rec = { day, income: Math.round(income), expense: Math.round(expense), net: Math.round(income - expense), byCat, incomeByCat: t.income, expenseByCat: t.expense };
  sim.ledger.days.push(rec);
  if (sim.ledger.days.length > 30) sim.ledger.days.splice(0, sim.ledger.days.length - 30);
  sim.ledger.today = { income: {}, expense: {} };
  if (sim.money < 0) {
    sim.negDays++;
    if (sim.negDays >= 3) ctx.notify(`Bankruptcy warning: in debt for ${sim.negDays} days. Take a loan or cut costs!`, 'bad');
  } else sim.negDays = 0;
  ctx.game.events.emit('sim:day', { day, income: rec.income, expense: rec.expense });
  return rec;
}

export function assetValue(ctx) {
  let v = 0;
  for (const o of ctx.game.state.world.objects.values()) v += OBJECTS[o.type]?.cost || 0;
  return v;
}

export function maxLoan(ctx) {
  const sim = ctx.sim;
  const cap = 300000 + sim.rating.stars * 250000 + assetValue(ctx) * 0.25;
  return Math.max(0, Math.round((cap - sim.loan.balance) / 10000) * 10000);
}

export function takeLoan(ctx, amount) {
  amount = Math.round(Number(amount) || 0);
  if (amount <= 0) return { ok: false, reason: 'Invalid amount' };
  const max = maxLoan(ctx);
  if (amount > max) return { ok: false, reason: `Maximum loan available: $${max.toLocaleString('en-US')}` };
  ctx.sim.loan.balance += amount;
  ctx.game.earn(amount, 'loan');
  return { ok: true };
}

export function repayLoan(ctx, amount) {
  const sim = ctx.sim;
  amount = Math.min(Math.round(Number(amount) || 0), sim.loan.balance);
  if (amount <= 0) return { ok: false, reason: 'Nothing to repay' };
  if (sim.money < amount) return { ok: false, reason: 'Not enough money' };
  sim.loan.balance -= amount;
  ctx.game.spend(amount, 'loan');
  return { ok: true };
}

export function upgradeState(ctx, u) {
  const sim = ctx.sim;
  if (sim.unlocks[u.id]) return { owned: true, ok: false, reason: 'Owned' };
  const miss = u.requires.filter((r) => !sim.unlocks[r]);
  if (miss.length) return { ok: false, reason: 'Requires ' + miss.map((m) => UPGRADES.find((x) => x.id === m)?.name || m).join(', ') };
  if (sim.rating.stars + 1e-6 < u.rating) return { ok: false, reason: `Requires ${u.rating} stars` };
  if (sim.money < u.cost) return { ok: false, reason: 'Not enough money' };
  return { ok: true };
}

export function buyUpgrade(ctx, id, cmd) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return { ok: false, reason: 'Unknown upgrade' };
  const st = upgradeState(ctx, u);
  if (!st.ok) return { ok: false, reason: st.reason };
  if (!ctx.game.spend(u.cost, 'construction', cmd)) return { ok: false, reason: 'Not enough money' };
  ctx.sim.unlocks[id] = true;
  ctx.notify(`Upgrade purchased: ${u.name}`, 'good');
  return { ok: true };
}

export { dayOf };
