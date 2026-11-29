// Management panels: Finance, Upgrades, Airport Status, Objectives.
import { h, esc, num, arr, fmtMoney, fmtMoneyShort, fmtInt, setHTML, syncList, clamp, pretty, safe, dayOf } from './dom.js';
import { icon, starsHTML } from './icons.js';
import { barHTML, emptyHTML, tileHTML } from './widgets.js';
import { UPGRADES, OBJECT_LIST, OBJECTS, ZONES } from '../core/catalog.js';

const sim = (game) => game.state?.sim || {};

const CAT_NAMES = {
  flights: 'Flight income', flight: 'Flight income', landing: 'Landing fees', landingFees: 'Landing fees', pax: 'Passenger fees', passengers: 'Passenger fees',
  tickets: 'Ticket fees', retail: 'Retail', shops: 'Retail', food: 'Food & drink', parking: 'Parking', atm: 'ATM fees', vending: 'Vending',
  construction: 'Construction', land: 'Land', wages: 'Wages', salaries: 'Wages', upkeep: 'Maintenance', maintenance: 'Maintenance',
  loan: 'Loans', interest: 'Loan interest', refund: 'Refunds', upgrades: 'Upgrades', upgrade: 'Upgrades', penalty: 'Penalties', penalties: 'Penalties',
  fuel: 'Fuel sales', contracts: 'Contract bonus', bonus: 'Bonuses', objectives: 'Objective rewards', reward: 'Rewards', other: 'Other', hiring: 'Hiring',
};
const catName = (k) => CAT_NAMES[k] || pretty(k);
const sumObj = (o) => Object.values(o || {}).reduce((a, v) => a + num(v), 0);

// ================================================================== FINANCE
function chartSVG(days, today) {
  const W = 408, H = 150, PL = 4, PR = 4, PT = 12, PB = 18;
  const data = [...days.slice(-29), today].filter(Boolean);
  if (!data.length) return '';
  const max = Math.max(1, ...data.map((d) => Math.max(num(d.income), num(d.expense))));
  const n = Math.max(data.length, 14);
  const bw = (W - PL - PR) / n;
  const mid = PT + (H - PT - PB) / 2;
  const sc = (H - PT - PB) / 2 / max;
  let bars = '', pts = [];
  data.forEach((d, i) => {
    const x = PL + i * bw;
    const inc = num(d.income), exp = num(d.expense), net = d.net != null ? num(d.net) : inc - exp;
    const isToday = d === today;
    bars += `<g class="cbar${isToday ? ' today' : ''}"><title>${isToday ? 'Today (so far)' : 'Day ' + (num(d.day) + 1)}\nIncome ${fmtMoney(inc)}\nExpenses ${fmtMoney(exp)}\nNet ${fmtMoney(net)}</title>
      <rect x="${x}" y="${PT}" width="${bw}" height="${H - PT - PB}" fill="transparent"/>
      <rect class="inc" x="${x + bw * 0.14}" y="${mid - inc * sc}" width="${bw * 0.72}" height="${Math.max(0.5, inc * sc)}" rx="1.5"/>
      <rect class="exp" x="${x + bw * 0.14}" y="${mid}" width="${bw * 0.72}" height="${Math.max(0.5, exp * sc)}" rx="1.5"/></g>`;
    pts.push(`${(x + bw / 2).toFixed(1)},${(mid - net * sc).toFixed(1)}`);
  });
  const labels = data.map((d, i) => (d !== today && (i % 5 === 0) ? `<text x="${PL + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">D${num(d.day) + 1}</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line x1="0" x2="${W}" y1="${mid}" y2="${mid}" class="zero"/>
    <line x1="0" x2="${W}" y1="${PT}" y2="${PT}" class="grid"/><line x1="0" x2="${W}" y1="${H - PB}" y2="${H - PB}" class="grid"/>
    <text x="${W - 2}" y="${PT - 3}" text-anchor="end">+${fmtMoneyShort(max)}</text><text x="${W - 2}" y="${H - PB + 11}" text-anchor="end">−${fmtMoneyShort(max)}</text>
    ${bars}${pts.length > 1 ? `<polyline class="net" points="${pts.join(' ')}"/>` : ''}${labels}</svg>`;
}

function catList(obj, cls) {
  const entries = Object.entries(obj || {}).filter(([, v]) => num(v)).sort((a, b) => num(b[1]) - num(a[1]));
  if (!entries.length) return '<div class="muted small pad">Nothing yet today</div>';
  const max = Math.max(...entries.map(([, v]) => Math.abs(num(v))));
  return entries.map(([k, v]) => `<div class="cat-row"><span>${esc(catName(k))}</span><b class="${cls}">${fmtMoney(v)}</b><i style="width:${Math.abs(num(v)) / max * 100}%" class="${cls}"></i></div>`).join('');
}

export function financePanel(game, ui) {
  return {
    id: 'finance', title: 'Finance', icon: 'finance', key: 'M', width: 460,
    build(ctx) {
      ctx.tiles = h('div.tiles.four');
      ctx.chart = h('div.chart-box');
      ctx.today = h('div.two-col');
      ctx.loan = h('div.loan-box');
      const loanBtns = h('div.btn-row',
        h('button.btn.sm', { onclick: () => take(100000) }, 'Borrow $100k'),
        h('button.btn.sm', { onclick: () => take(500000) }, 'Borrow $500k'),
        h('div.grow'),
        h('button.btn.sm.ghost', { dataset: { r: 1 }, onclick: () => repay(100000) }, 'Repay $100k'),
        h('button.btn.sm.ghost', { dataset: { r: 2 }, onclick: () => repay(Infinity) }, 'Repay all'));
      ctx.loanBtns = loanBtns;
      const take = (amount) => { game.dispatch({ type: 'takeLoan', amount }); ui.panels.refreshSoon(); };
      const repay = (amount) => {
        const bal = num(sim(game).loan?.balance);
        const a = Math.min(amount, bal, Math.max(0, num(sim(game).money)));
        if (a <= 0) { ui.toast(bal ? 'Not enough money to repay' : 'No loan to repay', 'warn'); return; }
        game.dispatch({ type: 'repayLoan', amount: Math.round(a) }); ui.panels.refreshSoon();
      };
      return h('div', ctx.tiles,
        h('div.section-title', 'Last 30 days', h('span.legend', { html: '<i class="inc"></i>Income <i class="exp"></i>Expenses <i class="net"></i>Net' })), ctx.chart,
        h('div.section-title', 'Today'), ctx.today,
        h('div.section-title', 'Bank loan'), ctx.loan, loanBtns);
    },
    update(ctx) {
      const s = sim(game);
      const L = s.ledger || {};
      const tIn = sumObj(L.today?.income), tEx = sumObj(L.today?.expense);
      const days = arr(L.days).filter(Boolean);
      const last7 = days.slice(-7);
      const avgNet = last7.length ? last7.reduce((a, d) => a + (d.net != null ? num(d.net) : num(d.income) - num(d.expense)), 0) / last7.length : null;
      setHTML(ctx.tiles,
        tileHTML('Balance', fmtMoneyShort(s.money), { cls: num(s.money) < 0 ? 'bad' : '' }) +
        tileHTML('Income today', fmtMoneyShort(tIn), { cls: 'good' }) +
        tileHTML('Expenses today', fmtMoneyShort(tEx), { cls: 'bad' }) +
        tileHTML('Avg. net (7d)', avgNet == null ? '—' : (avgNet >= 0 ? '+' : '') + fmtMoneyShort(avgNet), { cls: avgNet == null ? '' : avgNet >= 0 ? 'good' : 'bad' }));
      const today = { day: dayOf(s.time?.minute), income: tIn, expense: tEx, net: tIn - tEx };
      const sig = JSON.stringify(days.slice(-30).map((d) => [d.day, d.income, d.expense])) + '|' + Math.round(tIn / 500) + '|' + Math.round(tEx / 500);
      if (ctx.chart._sig !== sig) {
        ctx.chart._sig = sig;
        ctx.chart.innerHTML = days.length || tIn || tEx ? chartSVG(days, today) : emptyHTML('finance', 'No history yet', 'Daily results appear here after the first day.');
      }
      setHTML(ctx.today, `<div><div class="col-head good">Income <b>${fmtMoney(tIn)}</b></div>${catList(L.today?.income, 'good')}</div>
        <div><div class="col-head bad">Expenses <b>${fmtMoney(tEx)}</b></div>${catList(L.today?.expense, 'bad')}</div>`);
      const loan = s.loan || {};
      const bal = num(loan.balance), rate = num(loan.dailyRate);
      const ratePct = rate > 0.5 ? rate : rate * 100; // accept either a fraction or a percentage
      setHTML(ctx.loan, `<div class="kv cols">
        <span>Outstanding</span><b class="${bal ? 'warn' : ''}">${fmtMoney(bal)}</b>
        <span>Interest rate</span><b>${ratePct ? ratePct.toFixed(2) + '% / day' : '—'}</b>
        <span>Interest / day</span><b>${bal && ratePct ? fmtMoney(bal * ratePct / 100) : '—'}</b>
        <span>Net worth</span><b>${fmtMoneyShort(num(s.money) - bal)}</b></div>`);
      for (const b of ctx.loanBtns.querySelectorAll('[data-r]')) b.disabled = !bal;
    },
  };
}

// ================================================================== UPGRADES
export function upgradesPanel(game, ui) {
  const UPG = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
  function card(u) {
    const unlocks = OBJECT_LIST.filter((o) => o.unlock === u.id);
    const el = h('div.card.upgrade', { dataset: { id: u.id } });
    el.innerHTML = `<div class="up-head"><span class="up-ico">${icon('upgrades', 18)}</span><div class="grow"><div class="up-name">${esc(u.name)}</div><div class="up-desc">${esc(u.desc)}</div></div><div class="up-cost">${fmtMoneyShort(u.cost)}</div></div>
      <div class="up-meta">${u.rating ? `<span class="req-r" title="Required rating">${starsHTML(u.rating, 11)}</span>` : ''}
        ${u.requires?.length ? `<span class="req-u">${icon('link', 12)} ${u.requires.map((r) => esc(UPG[r]?.name || r)).join(', ')}</span>` : ''}
        ${unlocks.length ? `<span class="unl">${icon('object', 12)} ${unlocks.map((o) => esc(o.name)).join(', ')}</span>` : ''}</div>
      <div class="card-actions"><span class="up-why"></span><div class="grow"></div></div>`;
    const buy = h('button.btn.primary.sm', { onclick: () => { const r = game.dispatch({ type: 'buyUpgrade', upgradeId: u.id }); if (r?.ok) ui.toast(`${u.name} purchased`, 'good'); ui.panels.refreshSoon(); } }, 'Buy');
    el.querySelector('.card-actions').appendChild(buy);
    el._buy = buy;
    return el;
  }
  function update(el, u) {
    const s = sim(game);
    const owned = !!s.unlocks?.[u.id];
    const missing = arr(u.requires).filter((r) => !s.unlocks?.[r]);
    const stars = num(s.rating?.stars);
    const lowStars = u.rating && stars < u.rating;
    const poor = num(s.money) < u.cost;
    el.classList.toggle('owned', owned);
    let why = '';
    if (owned) why = `<span class="good">${icon('check', 13)} Owned</span>`;
    else if (missing.length) why = `<span class="bad">${icon('lock', 12)} Requires ${missing.map((r) => esc(UPG[r]?.name || r)).join(', ')}</span>`;
    else if (lowStars) why = `<span class="bad">${icon('status', 12)} Needs ${u.rating}★ rating (you have ${stars.toFixed(1)})</span>`;
    else if (poor) why = `<span class="warn">${icon('money', 12)} Not enough money</span>`;
    else why = '<span class="muted">Available</span>';
    setHTML(el.querySelector('.up-why'), why);
    el._buy.style.display = owned ? 'none' : '';
    el._buy.disabled = !!(missing.length || lowStars || poor);
  }
  return {
    id: 'upgrades', title: 'Upgrades', icon: 'upgrades', key: 'U', width: 440,
    build(ctx) { ctx.head = h('div'); ctx.list = h('div.cards'); return h('div', ctx.head, ctx.list); },
    update(ctx) {
      const s = sim(game);
      const owned = UPGRADES.filter((u) => s.unlocks?.[u.id]).length;
      setHTML(ctx.head, `<div class="tiles two">${tileHTML('Owned', `${owned}<i>/${UPGRADES.length}</i>`)}${tileHTML('Rating', starsHTML(s.rating?.stars, 14))}</div>`);
      const sorted = [...UPGRADES].sort((a, b) => (!!s.unlocks?.[a.id] - !!s.unlocks?.[b.id]) || a.cost - b.cost);
      syncList(ctx.list, sorted, (u) => u.id, card, update);
    },
  };
}

// ================================================================== STATUS
const RATING_KEYS = [['satisfaction', 'Passenger satisfaction', 'person'], ['onTime', 'On-time performance', 'clock'], ['cleanliness', 'Cleanliness', 'sun'], ['security', 'Security', 'lock'], ['facilities', 'Facilities', 'object'], ['airlines', 'Airline relations', 'flights']];
const LEVEL_ICON = { error: 'error', warn: 'warn', info: 'info' };
const ZONE_BY_KEY = Object.fromEntries(ZONES.filter(Boolean).map((z) => [z.key, z]));

export function statusPanel(game, ui) {
  return {
    id: 'status', title: 'Airport Status', icon: 'status', key: 'I', width: 440,
    build(ctx) {
      ctx.top = h('div.status-top');
      ctx.bars = h('div.rating-bars');
      ctx.stats = h('div.tiles.four');
      ctx.issues = h('div.issues');
      ctx.rooms = h('div.rooms');
      ctx.issues.addEventListener('click', (e) => {
        const r = e.target.closest('[data-x]'); if (!r) return;
        try { game.renderer?.focusOn?.(+r.dataset.x + 0.5, +r.dataset.y + 0.5); } catch (err) { console.warn(err); }
      });
      return h('div', ctx.top, ctx.bars, ctx.stats, h('div.section-title', 'Issues'), ctx.issues, h('div.section-title', 'Rooms'), ctx.rooms);
    },
    update(ctx) {
      const s = sim(game);
      const R = s.rating || {};
      const stars = num(R.stars);
      setHTML(ctx.top, `<div class="big-rating"><div class="br-num">${stars.toFixed(1)}</div><div>${starsHTML(stars, 22)}<div class="muted small">${esc(game.state?.meta?.name || '')}</div></div></div>`);
      setHTML(ctx.bars, RATING_KEYS.map(([k, label, ic]) => (R[k] == null ? '' : `<div class="rb">${icon(ic, 14)}${barHTML(label, R[k])}</div>`)).join('') || '<div class="muted small pad">No rating data yet.</div>');
      const st = s.stats || {};
      setHTML(ctx.stats,
        tileHTML('Pax today', fmtInt(st.paxToday)) + tileHTML('Pax total', fmtInt(st.paxTotal)) +
        tileHTML('Flights today', fmtInt(st.flightsToday)) + tileHTML('Flights total', fmtInt(st.flightsTotal)));

      const issues = arr(safe(() => game.sim?.issues?.(), [])).filter(Boolean);
      const order = { error: 0, warn: 1, info: 2 };
      issues.sort((a, b) => (order[a.level] ?? 3) - (order[b.level] ?? 3));
      setHTML(ctx.issues, issues.length ? issues.slice(0, 40).map((i) => {
        const pos = typeof i.x === 'number' && typeof i.y === 'number';
        return `<div class="issue ${esc(i.level || 'info')} ${pos ? 'clickable' : ''}" ${pos ? `data-x="${i.x}" data-y="${i.y}" title="Show on map"` : ''}>${icon(LEVEL_ICON[i.level] || 'info', 15)}<span>${esc(i.text)}</span>${pos ? icon('target', 13, 'go') : ''}</div>`;
      }).join('') : `<div class="issue ok">${icon('good', 15)}<span>No problems detected. Your airport is running smoothly.</span></div>`);

      const rooms = arr(safe(() => game.sim?.rooms?.(), [])).filter(Boolean);
      setHTML(ctx.rooms, rooms.length ? rooms.map((r) => {
        const z = typeof r.zone === 'number' ? ZONES[r.zone] : ZONE_BY_KEY[r.zone];
        const miss = arr(r.missing).map((m) => OBJECTS[m]?.name || pretty(m));
        return `<div class="room ${r.valid ? 'ok' : 'bad'}"><i style="background:${esc(z?.color || '#888')}"></i><span class="rn">${esc(z?.name || pretty(r.zone))}</span><span class="rs">${fmtInt(r.size)} tiles</span>
          <span class="rv">${r.valid ? icon('check', 14) + ' OK' : icon('warn', 13) + ' ' + (miss.length ? 'Missing ' + esc(miss.join(', ')) : 'Invalid')}</span></div>`;
      }).join('') : emptyHTML('zone', 'No rooms yet', 'Paint zones (restroom, gate lounge, staff room…) with the Zones tool.'));
    },
  };
}

// ================================================================== OBJECTIVES
export function objectivesPanel(game, ui) {
  return {
    id: 'objectives', title: 'Objectives', icon: 'objectives', key: 'O', width: 400,
    build(ctx) { ctx.head = h('div'); ctx.list = h('div.objectives'); return h('div', ctx.head, ctx.list); },
    update(ctx) {
      const list = arr(sim(game).objectives).filter(Boolean);
      const done = list.filter((o) => o.done).length;
      setHTML(ctx.head, list.length ? `<div class="obj-progress"><span>${done} of ${list.length} complete</span>${barHTML(null, done / list.length * 100, { cls: 'accent', small: true })}</div>` : '');
      if (!list.length) { setHTML(ctx.list, emptyHTML('objectives', 'No objectives', 'Objectives will appear as your airport grows.')); return; }
      const sorted = [...list.filter((o) => !o.done), ...list.filter((o) => o.done)];
      setHTML(ctx.list, sorted.map((o) => {
        const p = o.progress != null ? clamp(num(o.progress) <= 1 ? num(o.progress) * 100 : num(o.progress), 0, 100) : null;
        const reward = o.reward == null ? '' : typeof o.reward === 'number' ? fmtMoneyShort(o.reward) : esc(o.reward);
        return `<div class="obj ${o.done ? 'done' : ''}"><span class="obj-check">${o.done ? icon('check', 14) : ''}</span>
          <div class="grow"><div class="obj-text">${esc(o.text)}</div>${p != null && !o.done ? barHTML(null, p, { cls: 'accent', small: true }) : ''}</div>
          ${reward ? `<span class="obj-reward" title="Reward">${icon('gift', 13)} ${reward}</span>` : ''}</div>`;
      }).join(''));
    },
  };
}
