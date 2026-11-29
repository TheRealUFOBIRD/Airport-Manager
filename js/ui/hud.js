// Slim top bar (money · clock + speed · rating · alerts [· co-op when online] · menu) and the "Next objective" sign.
import { h, fmtMoney, fmtMoneyShort, fmtClock, dayOf, num, arr, setText, setHTML, copyText, esc, safe } from './dom.js';
import { icon, picto, starsHTML } from './icons.js';
import { SPEEDS } from '../core/constants.js';

export function createHUD(game, ui, root) {
  // ------------------------------------------------------------ top bar
  const moneyVal = h('span.flap.money-val', '$0');
  const floaters = h('div.floaters');
  const money = h('button.tb-cell.tb-money', { title: 'Balance — Finance [M]', onclick: () => ui.panels.toggle('finance') }, moneyVal, floaters);

  const dayEl = h('span.tb-day');
  const clockEl = h('span.flap.tb-clock');
  const speedBox = h('div.speed');
  for (const s of SPEEDS) {
    speedBox.appendChild(h('button.speed-btn', {
      dataset: { s }, title: s === 0 ? 'Pause [Space]' : `${s}× speed`,
      html: s === 0 ? icon('pause', 12) : `${s}×`,
      onclick: () => setSpeed(s),
    }));
  }
  const timeCell = h('div.tb-cell.tb-time', h('div.tb-dt', dayEl, clockEl), speedBox);

  const starsEl = h('button.tb-cell.tb-stars', { title: 'Airport rating — Airport [I]', onclick: () => ui.panels.toggle('status') });
  const alertsN = h('b');
  const alerts = h('button.tb-cell.tb-alerts', { title: 'Problems at your airport [I]', onclick: () => ui.panels.toggle('status') }, h('span.al-ico', { html: picto('alert', 16) }), alertsN);

  const coopCode = h('button.coop-code', { title: 'Room code — click to copy' });
  const coopPlayers = h('div.coop-players');
  const coopPing = h('span.coop-ping');
  const coop = h('div.tb-cell.tb-coop.hidden', coopCode, coopPlayers, coopPing);
  coopCode.onclick = async () => { const c = ui.coop.code; if (c && await copyText(c)) ui.toast('Room code ' + c + ' copied', 'good'); };

  const menuBtn = h('button.tb-cell.tb-menu', { title: 'Menu [Esc]', html: picto('menu', 16), onclick: () => ui.openGameMenu() });

  const bar = h('div.topbar', money, timeCell, starsEl, alerts, coop, menuBtn);
  root.appendChild(bar);

  // ------------------------------------------------------------ next objective sign (top-left)
  const objText = h('span.obj-text');
  const objReward = h('span.obj-reward');
  const objective = h('button.next-obj.hidden', { title: 'Goals [O]', onclick: () => ui.panels.toggle('objectives') },
    h('span.obj-tag', 'NEXT'), h('span.obj-arrow', { html: icon('chevron', 14) }), objText, objReward);
  root.appendChild(objective);

  // ------------------------------------------------------------ speed
  let lastSpeed = 1;
  const curSpeed = () => num(game.state?.sim?.time?.speed, 1);
  function setSpeed(s) {
    if (!game.state) return;
    if (s > 0) lastSpeed = s;
    game.dispatch({ type: 'setSpeed', speed: s });
    renderSpeed(s);
  }
  function togglePause() { setSpeed(curSpeed() > 0 ? 0 : (lastSpeed || 1)); }
  let shownSpeed = null;
  function renderSpeed(s) {
    if (s === shownSpeed) return;
    shownSpeed = s;
    for (const b of speedBox.children) b.classList.toggle('on', Number(b.dataset.s) === s);
    bar.classList.toggle('paused', s === 0);
  }

  // ------------------------------------------------------------ money (tweened counter + floating deltas)
  let shownMoney = null;
  let pendPos = 0, pendNeg = 0, flushT = 0;
  game.events.on('money:changed', (p) => { const d = num(p?.delta); if (d > 0) pendPos += d; else pendNeg += d; });
  function spawnFloater(v) {
    if (!ui.settings.showFloaters || Math.abs(v) < 1) return;
    if (floaters.childElementCount > 5) floaters.firstChild.remove();
    const f = h('div.floater.' + (v > 0 ? 'pos' : 'neg'), (v > 0 ? '+' : '−') + fmtMoneyShort(Math.abs(v)).replace('-', ''));
    f.addEventListener('animationend', () => f.remove());
    floaters.appendChild(f);
  }

  // ------------------------------------------------------------ update
  let acc = 0, slowAcc = 1, lastStars = null;
  function update(dt) {
    if (!game.state) return;
    const sim = game.state.sim || {};
    const target = num(sim.money);
    if (shownMoney === null) shownMoney = target;
    if (shownMoney !== target) {
      const diff = target - shownMoney;
      shownMoney = Math.abs(diff) < 1 ? target : shownMoney + diff * Math.min(1, dt * 8);
      setText(moneyVal, fmtMoney(shownMoney));
      moneyVal.classList.toggle('neg', target < 0);
    }
    flushT += dt;
    if (flushT > 0.4) {
      flushT = 0;
      if (pendPos) { spawnFloater(pendPos); pendPos = 0; }
      if (pendNeg) { spawnFloater(pendNeg); pendNeg = 0; }
    }

    acc += dt; slowAcc += dt;
    if (acc < 0.2) return; // 5 Hz
    acc = 0;
    const minute = num(sim.time?.minute);
    setText(dayEl, `DAY ${dayOf(minute) + 1}`);
    setText(clockEl, fmtClock(minute));
    setText(moneyVal, fmtMoney(shownMoney));
    renderSpeed(curSpeed());
    if (curSpeed() > 0) lastSpeed = curSpeed();
    const stars = num(sim.rating?.stars);
    if (stars !== lastStars) { lastStars = stars; setHTML(starsEl, starsHTML(stars, 14)); }
    updateCoop();
    if (slowAcc >= 1) { slowAcc = 0; updateSlow(); }
  }

  function updateCoop() {
    const role = game.net?.role;
    const on = !!role && role !== 'offline';
    coop.classList.toggle('hidden', !on);
    if (!on) return;
    const code = ui.coop.code || game.net?.code || null;
    if (code && !ui.coop.code) ui.coop.code = code;
    setText(coopCode, code || (role === 'client' ? 'CO-OP' : '…'));
    coopCode.disabled = !code;
    const players = arr(game.net?.players).length ? arr(game.net.players) : ui.coop.players;
    const sig = players.map((p) => `${p.id}|${p.name}|${p.color}|${p.isHost}`).join(',');
    if (coopPlayers._sig !== sig) {
      coopPlayers._sig = sig;
      coopPlayers.innerHTML = players.map((p) => `<span class="avatar" style="--c:${esc(p.color || '#888')}" title="${esc(p.name || 'Player')}${p.isHost ? ' (host)' : ''}">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span>`).join('');
    }
    const ping = game.net?.ping ?? game.net?.latency;
    if (typeof ping === 'number' && role === 'client') { setText(coopPing, Math.round(ping) + 'ms'); coopPing.className = 'coop-ping ' + (ping < 80 ? 'good' : ping < 180 ? 'warn' : 'bad'); }
    else setText(coopPing, '');
  }

  function updateSlow() {
    const sim = game.state?.sim || {};
    // Alerts = issues (errors + warnings).
    const issues = arr(safe(() => game.sim?.issues?.(), [])).filter(Boolean);
    const errs = issues.filter((i) => i.level === 'error').length;
    const warns = issues.filter((i) => i.level === 'warn').length;
    const n = errs + warns;
    setText(alertsN, n ? String(n) : 'OK');
    alerts.className = 'tb-cell tb-alerts ' + (errs ? 'bad' : warns ? 'warn' : 'ok');
    alerts.title = n ? `${errs} problem${errs === 1 ? '' : 's'}, ${warns} warning${warns === 1 ? '' : 's'} — click for details [I]` : 'No problems — Airport [I]';
    ui.panels.badge?.('airport', n, errs ? 'bad' : 'warn');
    ui.panels.badge?.('ops', arr(sim.offers).length, 'info');
    // Next objective.
    const objs = arr(sim.objectives);
    const next = objs.find((o) => o && o.active && !o.done) || objs.find((o) => o && !o.done);
    objective.classList.toggle('hidden', !next);
    if (next) {
      setText(objText, next.text || '');
      setText(objReward, next.reward == null ? '' : typeof next.reward === 'number' ? '+' + fmtMoneyShort(next.reward) : String(next.reward));
    }
  }

  game.events.on('state:loaded', () => { shownMoney = null; lastStars = null; pendPos = pendNeg = 0; floaters.innerHTML = ''; acc = 1; slowAcc = 1; });

  return { bar, update, togglePause, setSpeed, setActive() {}, forceRefresh: () => { acc = 1; slowAcc = 1; } };
}
