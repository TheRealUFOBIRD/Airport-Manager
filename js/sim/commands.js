// Sim commands (scope 'sim': host-only, results reach clients through snapshots).
import { registerCommand } from '../core/commands.js';
import { SPEEDS } from '../core/constants.js';
import { hireStaff, fireStaff } from './staff.js';
import { acceptOffer, cancelContract } from './airlines.js';
import { assignStandCmd } from './flights.js';
import { buyUpgrade, takeLoan, repayLoan } from './economy.js';

export function registerSimCommands(ctx) {
  const reg = (type, apply) => registerCommand(type, { scope: 'sim', apply: (game, cmd) => (game.state?.sim ? apply(cmd) : { ok: false, reason: 'No game' }) });
  reg('setSpeed', (c) => {
    const s = Number(c.speed);
    if (!SPEEDS.includes(s)) return { ok: false, reason: 'Invalid speed' };
    ctx.sim.time.speed = s;
    return { ok: true };
  });
  reg('hireStaff', (c) => hireStaff(ctx, c.role, c.count ?? 1));
  reg('fireStaff', (c) => fireStaff(ctx, c.id));
  reg('acceptOffer', (c) => acceptOffer(ctx, c.offerId));
  reg('declineOffer', (c) => {
    const i = ctx.sim.offers.findIndex((o) => o.id === c.offerId);
    if (i < 0) return { ok: false, reason: 'No such offer' };
    ctx.sim.offers.splice(i, 1);
    return { ok: true };
  });
  reg('cancelContract', (c) => cancelContract(ctx, c.contractId));
  reg('assignStand', (c) => assignStandCmd(ctx, c.flightId, c.standId));
  reg('buyUpgrade', (c) => buyUpgrade(ctx, c.upgradeId, c));
  reg('takeLoan', (c) => takeLoan(ctx, c.amount));
  reg('repayLoan', (c) => repayLoan(ctx, c.amount));
}
