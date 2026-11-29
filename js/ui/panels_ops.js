// Operations panels: Flights (FIDS), Contracts, Staff.
import { h, esc, num, arr, fmtMoney, fmtMoneyShort, fmtClock, dayOf, fmtDuration, fmtInt, setHTML, setText, syncList, clamp, pretty } from './dom.js';
import { icon, picto, starsHTML } from './icons.js';
import { airlineChip, classBadge, emptyHTML, barHTML, tabStrip, armButton, tileHTML } from './widgets.js';
import { STAFF_ROLES, OBJECTS } from '../core/catalog.js';
import { AIRCRAFT_CLASSES } from '../core/constants.js';
import { confirmModal } from './modal.js';

const sim = (game) => game.state?.sim || {};
const now = (game) => num(sim(game).time?.minute);
const airlineOf = (game, id) => arr(sim(game).airlines).find((a) => a && a.id === id);

function objName(game, id, prefix) {
  if (id == null) return '—';
  const o = game.state?.world?.objects?.get?.(id);
  const n = o?.data?.name ?? o?.data?.label;
  return n ? String(n) : prefix + id;
}

// ================================================================== FLIGHTS
const DEP_STATUS = {
  scheduled: ['Scheduled', ''], inbound: ['Inbound', ''], landing: ['Landing', ''], taxiIn: ['Taxiing in', ''],
  atStand: ['At stand', 'info'], boarding: ['Boarding', 'good blink'], pushback: ['Pushback', 'good'], taxiOut: ['Taxiing', 'good'],
  takeoff: ['Departing', 'good'], departed: ['Departed', 'dim'], cancelled: ['Cancelled', 'bad'],
};
const ARR_STATUS = {
  scheduled: ['Expected', ''], inbound: ['Approaching', 'info'], landing: ['Landing', 'good blink'], taxiIn: ['Landed', 'good'],
  atStand: ['Arrived', 'dim'], boarding: ['Arrived', 'dim'], pushback: ['Arrived', 'dim'], taxiOut: ['Arrived', 'dim'],
  takeoff: ['Arrived', 'dim'], departed: ['Arrived', 'dim'], cancelled: ['Cancelled', 'bad'],
};
const ARR_DONE = new Set(['atStand', 'boarding', 'pushback', 'taxiOut', 'takeoff', 'departed']);

function timeCell(t, today) {
  if (t == null) return '<td class="t">--:--</td>';
  const d = dayOf(t) - today;
  return `<td class="t">${fmtClock(t)}${d > 0 ? `<sup>+${d}</sup>` : ''}</td>`;
}

export function flightsPanel(game, ui, mode = null) {
  return {
    id: 'flights', title: 'Flights', icon: 'flights', key: 'F', width: 560,
    build(ctx) {
      ctx.tab = mode || 'dep';
      const tabs = mode ? null : tabStrip([['dep', 'Departures'], ['arr', 'Arrivals'], ['all', 'All today']], 'dep', (t) => { ctx.tab = t; this.update(ctx); });
      ctx.tabs = tabs || { setCount() {} };
      ctx.summary = h('div.tiles.four');
      ctx.board = h('div.fids');
      ctx.board.addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-id]');
        if (!tr) return;
        const id = isNaN(+tr.dataset.id) ? tr.dataset.id : +tr.dataset.id;
        game.events.emit('select', { kind: 'flight', id });
      });
      return h('div', ctx.summary, tabs, ctx.board);
    },
    update(ctx) {
      const s = sim(game);
      const flights = arr(s.flights).filter(Boolean);
      const t = now(game), today = dayOf(t);
      const st = s.stats || {};
      const active = flights.filter((f) => f.status !== 'departed' && f.status !== 'cancelled');
      const delayed = active.filter((f) => num(f.delay) > 0).length;
      const done = num(st.flightsToday, flights.filter((f) => f.status === 'departed').length);
      const onTime = s.rating?.onTime;
      setHTML(ctx.summary,
        tileHTML('Active', fmtInt(active.length)) +
        tileHTML('Departed', fmtInt(done)) +
        tileHTML('Delayed', fmtInt(delayed), { cls: delayed ? 'warn' : '' }) +
        tileHTML('On-time', onTime != null ? Math.round(onTime) + '%' : '—', { cls: onTime != null ? (onTime >= 80 ? 'good' : onTime >= 55 ? 'warn' : 'bad') : '' }));

      let rows = [], arrMode = ctx.tab === 'arr';
      if (ctx.tab === 'dep') rows = flights.filter((f) => f.status !== 'departed' || t - num(f.dep) - num(f.delay) < 60).sort((a, b) => num(a.dep) - num(b.dep));
      else if (ctx.tab === 'arr') rows = flights.filter((f) => !ARR_DONE.has(f.status) || t - num(f.arr) < 60).sort((a, b) => num(a.arr) - num(b.arr));
      else rows = flights.filter((f) => dayOf(f.dep ?? f.arr) === today || dayOf(f.arr ?? f.dep) === today).sort((a, b) => num(a.arr) - num(b.arr));
      ctx.tabs.setCount('dep', flights.filter((f) => f.status !== 'departed' && f.status !== 'cancelled').length);
      ctx.tabs.setCount('arr', flights.filter((f) => !ARR_DONE.has(f.status) && f.status !== 'cancelled').length);
      rows = rows.slice(0, 80);
      if (!rows.length) {
        setHTML(ctx.board, emptyHTML('flights', 'No flights scheduled', arr(s.contracts).length ? 'Flights appear here once contracts start.' : 'Accept an airline contract in the Contracts panel [C].'));
        return;
      }
      const head = arrMode
        ? '<tr><th>Time</th><th></th><th>Flight</th><th>AC</th><th>Stand</th><th>Pax</th><th>Remarks</th></tr>'
        : '<tr><th>Time</th><th></th><th>Flight</th><th>AC</th><th>Stand</th><th>Gate</th><th>Pax</th><th>Remarks</th></tr>';
      const body = rows.map((f) => {
        const al = airlineOf(game, f.airlineId);
        const delay = num(f.delay);
        const [lbl, cls] = (arrMode ? ARR_STATUS : DEP_STATUS)[f.status] || [pretty(f.status || '—'), ''];
        let remark = lbl, rcls = cls;
        const late = delay > 0 && f.status !== 'departed' && f.status !== 'cancelled' && !(arrMode && ARR_DONE.has(f.status));
        if (late && (f.status === 'scheduled' || f.status === 'inbound' || f.status === 'atStand')) { remark = 'Delayed'; rcls = 'warn'; }
        const tm = arrMode ? f.arr : f.dep;
        const paxTotal = arrMode ? num(f.paxArr) : num(f.paxDep);
        const paxNow = arrMode ? num(f.paxArr) : num(f.paxBoarded);
        const paxCell = arrMode ? `<td class="n">${fmtInt(paxTotal)}</td>`
          : `<td class="n"><span class="mini-bar fl" title="Checked in ${fmtInt(f.paxCheckedIn)} · Boarded ${fmtInt(f.paxBoarded)} of ${fmtInt(paxTotal)}"><i style="width:${paxTotal ? clamp(num(f.paxCheckedIn) / paxTotal * 100, 0, 100) : 0}%"></i><b style="width:${paxTotal ? clamp(paxNow / paxTotal * 100, 0, 100) : 0}%"></b></span>${fmtInt(paxNow)}/${fmtInt(paxTotal)}</td>`;
        return `<tr data-id="${esc(f.id)}" class="${f.status === 'cancelled' ? 'cx' : ''}">${timeCell(tm, today)}
          <td class="al">${airlineChip(al, { withName: false })}</td><td class="code" title="${esc(al?.name || '')}">${esc(f.code || '—')}</td><td>${classBadge(f.aircraftClass)}</td>
          <td class="loc">${esc(objName(game, f.standId, 'S'))}</td>${arrMode ? '' : `<td class="loc">${esc(objName(game, f.gateId, 'G'))}</td>`}
          ${paxCell}<td class="st ${rcls}">${esc(remark)}${late && delay ? `<em title="Expected ${fmtClock(num(tm) + delay)}">+${Math.round(delay)}m</em>` : ''}</td></tr>`;
      }).join('');
      setHTML(ctx.board, `<table><thead>${head}</thead><tbody>${body}</tbody></table>`);
    },
  };
}

// ================================================================== CONTRACTS
const NIGHT = (m) => { const hr = Math.floor((((m % 1440) + 1440) % 1440) / 60); return hr >= 23 || hr < 5; };

export function contractsPanel(game, ui, mode = null) {
  // Boarding-pass styled offer: airline colour band, "route" layout (HOME -> airline), perforated stub with actions.
  function offerCard(o) {
    const el = h('div.bpass');
    el.innerHTML = `<div class="bp-main"><div class="bp-top"></div><div class="bp-route"></div><div class="bp-fields"></div><div class="bp-req"></div></div>
      <div class="bp-stub"><div class="bp-stub-head">PAY</div><div class="bp-pay"></div><div class="bp-exp"></div><div class="bp-acts"></div></div>`;
    const acts = el.querySelector('.bp-acts');
    const accept = h('button.btn.primary.sm', { onclick: () => { const r = game.dispatch({ type: 'acceptOffer', offerId: o.id }); if (r?.ok) { ui.toast('Contract accepted', 'good'); el.classList.add('leaving'); } ui.panels.refreshSoon(); } }, 'Accept');
    const decline = h('button.btn.ghost.xs', { onclick: () => { game.dispatch({ type: 'declineOffer', offerId: o.id }); el.classList.add('leaving'); ui.panels.refreshSoon(); } }, 'Decline');
    acts.append(accept, decline);
    el._accept = accept;
    return el;
  }
  function updateOffer(el, o) {
    const s = sim(game);
    const al = airlineOf(game, o.airlineId);
    const times = arr(o.times);
    const perDay = (num(o.paxPerFlight) * num(o.payPerPax) + num(o.landingFee)) * times.length;
    const stars = num(s.rating?.stars);
    const lowStars = o.minStars != null && stars < num(o.minStars);
    const needsNight = times.some(NIGHT) && !s.unlocks?.nightops;
    const needsClass = (o.aircraftClass === 'M' && !s.unlocks?.medium) || (o.aircraftClass === 'L' && !s.unlocks?.large);
    const sig = JSON.stringify([o.id, al?.id, times, perDay, lowStars, needsNight, needsClass]);
    if (el._sig !== sig) {
      el._sig = sig;
      el.style.setProperty('--al', al?.color || '#888');
      el.style.setProperty('--al2', al?.color2 || al?.color || '#555');
      const home = (game.state?.meta?.name || 'HOME').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'HOM';
      el.querySelector('.bp-top').innerHTML = `<span class="bp-airline">${esc(al?.name || 'Airline')}</span>${al?.tier ? `<span class="tier">${'◆'.repeat(clamp(al.tier, 1, 3))}</span>` : ''}<div class="grow"></div>${classBadge(o.aircraftClass, true)}`;
      el.querySelector('.bp-route').innerHTML = `<div><b>${esc(al?.code || '???')}</b><span>Airline</span></div><span class="bp-plane">${picto('plane', 16)}</span><div><b>${esc(home)}</b><span>Your airport</span></div>
        <div class="bp-times">${times.map((m) => `<span class="${NIGHT(m) ? 'night' : ''}">${fmtClock(m)}</span>`).join('')}</div>`;
      el.querySelector('.bp-fields').innerHTML = `<div><span>Pax</span><b>${fmtInt(o.paxPerFlight)}</b></div><div><span>$/Pax</span><b>${fmtMoney(o.payPerPax)}</b></div>
        <div><span>Fee</span><b>${fmtMoneyShort(o.landingFee)}</b></div><div><span>Days</span><b>${fmtInt(o.durationDays)}</b></div>`;
      const req = [];
      if (lowStars) req.push(`<li class="bad">${icon('close', 11)} Needs ${num(o.minStars)}★ rating</li>`);
      if (needsClass) req.push(`<li class="bad">${icon('lock', 11)} Needs ${o.aircraftClass === 'L' ? 'Wide-body' : 'Narrow-body'} Operations</li>`);
      if (needsNight) req.push(`<li class="bad">${icon('lock', 11)} Night flights need Night Operations</li>`);
      for (const r of arr(o.requirements)) req.push(`<li>${icon('info', 11)} ${esc(r)}</li>`);
      el.querySelector('.bp-req').innerHTML = req.length ? `<ul class="reqs">${req.join('')}</ul>` : '';
      el.querySelector('.bp-pay').innerHTML = `${fmtMoneyShort(perDay)}<i>/day</i>`;
      el._accept.classList.toggle('warn', lowStars || needsClass || needsNight);
    }
    const left = o.expiresAt != null ? num(o.expiresAt) - now(game) : null;
    setHTML(el.querySelector('.bp-exp'), left != null ? (left > 0 ? 'Expires ' + fmtDuration(left) : 'Expiring') : '');
  }
  function contractCard(c) {
    const el = h('div.card.contract');
    el.innerHTML = '<div class="card-top"></div><div class="card-mid"></div><div class="card-actions"></div>';
    const cancel = armButton('Cancel contract', 'Click again to cancel', () => { game.dispatch({ type: 'cancelContract', contractId: c.id }); ui.panels.refreshSoon(); }, 'btn.ghost.sm.danger-text');
    el.querySelector('.card-actions').append(h('span.prog'), h('div.grow'), cancel);
    return el;
  }
  function updateContract(el, c) {
    const al = airlineOf(game, c.airlineId);
    const today = dayOf(now(game));
    const total = Math.max(1, num(c.endDay) - num(c.startDay));
    const left = Math.max(0, num(c.endDay) - today);
    const perDay = (num(c.paxPerFlight) * num(c.payPerPax) + num(c.landingFee)) * arr(c.times).length;
    const sat = num(c.satisfaction, 50);
    setHTML(el.querySelector('.card-top'), `${airlineChip(al)}<div class="grow"></div>${classBadge(c.aircraftClass, true)}`);
    setHTML(el.querySelector('.card-mid'), `
      <div class="times">${arr(c.times).map((m) => `<span class="time-chip ${NIGHT(m) ? 'night' : ''}">${fmtClock(m)}</span>`).join('')}</div>
      ${barHTML('Airline satisfaction', sat)}
      <div class="kv cols">
        <span>Flights</span><b>${fmtInt(c.flightsDone)}</b>
        <span>Late</span><b class="${num(c.flightsLate) ? 'warn' : ''}">${fmtInt(c.flightsLate)}</b>
        <span>Cancelled</span><b class="${num(c.flightsCancelled) ? 'bad' : ''}">${fmtInt(c.flightsCancelled)}</b>
        <span>Revenue</span><b class="good">${fmtMoneyShort(perDay)}/day</b>
      </div>`);
    setHTML(el.querySelector('.prog'), `<span class="mini-bar wide"><b style="width:${clamp((1 - left / total) * 100, 0, 100)}%"></b></span> ${left} day${left === 1 ? '' : 's'} left`);
  }

  return {
    id: 'contracts', title: 'Contracts', icon: 'contracts', key: 'C', width: 440,
    build(ctx) {
      ctx.tab = mode || (arr(sim(game).offers).length || !arr(sim(game).contracts).length ? 'offers' : 'active');
      ctx.tabs = mode ? { setCount() {} } : tabStrip([['offers', 'Offers'], ['active', 'Active']], ctx.tab, (t) => { ctx.tab = t; ctx.list.innerHTML = ''; ctx.list._keyed = null; this.update(ctx); });
      ctx.list = h('div.cards');
      ctx.empty = h('div');
      return h('div', mode ? null : ctx.tabs, ctx.empty, ctx.list);
    },
    update(ctx) {
      const s = sim(game);
      const offers = arr(s.offers).filter(Boolean), contracts = arr(s.contracts).filter(Boolean);
      ctx.tabs.setCount('offers', offers.length);
      ctx.tabs.setCount('active', contracts.length);
      if (ctx.tab === 'offers') {
        setHTML(ctx.empty, offers.length ? '' : emptyHTML('contracts', 'No offers right now', 'Airlines send new offers regularly. A better rating attracts bigger airlines.'));
        syncList(ctx.list, offers, (o) => 'o' + o.id, offerCard, updateOffer);
      } else {
        setHTML(ctx.empty, contracts.length ? '' : emptyHTML('contracts', 'No active contracts', 'Accept an offer to schedule daily flights.'));
        syncList(ctx.list, contracts, (c) => 'c' + c.id, contractCard, updateContract);
      }
    },
  };
}

// ================================================================== STAFF
const STATE_LABEL = { idle: 'Idle', working: 'Working', walking: 'Walking', resting: 'Resting', toWork: 'To work', toRest: 'To break', break: 'On break' };

export function staffPanel(game, ui) {
  function fireOne(role) {
    const list = arr(sim(game).staff).filter((s) => s && s.role === role);
    if (!list.length) return;
    const pick = list.find((s) => s.state === 'idle') || [...list].sort((a, b) => num(a.energy) - num(b.energy))[0];
    game.dispatch({ type: 'fireStaff', id: pick.id });
    ui.panels.refreshSoon();
  }
  function roleCard(role) {
    const r = STAFF_ROLES[role];
    const el = h('div.role-card', { style: { '--c': r.color } },
      h('div.role-top', h('span.role-dot'), h('div.role-name', r.name), h('div.grow'), h('span.role-wage', fmtMoney(r.wage) + '/day')),
      h('div.role-desc', r.desc),
      h('div.role-bottom',
        h('span.role-states'),
        h('div.grow'),
        h('div.stepper',
          h('button.step', { title: 'Fire one', html: icon('minus', 14), onclick: () => fireOne(role) }),
          h('span.step-val', '0'),
          h('button.step.plus', { title: 'Hire one (Shift: hire 5)', html: icon('plus', 14), onclick: (e) => { game.dispatch({ type: 'hireStaff', role, count: e.shiftKey ? 5 : 1 }); ui.panels.refreshSoon(); } }))));
    el._role = role;
    return el;
  }
  function staffRow(s) {
    const el = h('div.staff-row', { dataset: { id: s.id } });
    el.innerHTML = `<span class="role-dot"></span><span class="sr-name"></span><span class="sr-state"></span><span class="mini-bar energy"><b></b></span>`;
    const fire = armButton('Fire', 'Sure?', () => { game.dispatch({ type: 'fireStaff', id: s.id }); ui.panels.refreshSoon(); }, 'btn.ghost.xs');
    el.appendChild(fire);
    el.addEventListener('click', (e) => { if (e.target.closest('button')) return; game.events.emit('select', { kind: 'staff', id: s.id }); });
    return el;
  }
  function updateRow(el, s) {
    const r = STAFF_ROLES[s.role];
    el.firstChild.style.background = r?.color || '#888';
    setText(el.children[1], s.name || 'Staff #' + s.id);
    el.children[1].title = r?.name || s.role;
    setText(el.children[2], STATE_LABEL[s.state] || pretty(s.state || ''));
    const e = clamp(num(s.energy, 100), 0, 100);
    const b = el.children[3].firstChild;
    b.style.width = e + '%';
    b.className = e > 60 ? 'good' : e > 30 ? 'warn' : 'bad';
    el.children[3].title = `Energy ${Math.round(e)}%`;
  }

  return {
    id: 'staff', title: 'Staff', icon: 'staff', key: 'H', width: 460,
    build(ctx) {
      ctx.filter = 'all';
      ctx.head = h('div.staff-head');
      ctx.roles = h('div.role-grid');
      for (const role of Object.keys(STAFF_ROLES)) ctx.roles.appendChild(roleCard(role));
      const chips = h('div.chips', h('button.chip.on', { dataset: { f: 'all' } }, 'All'), ...Object.entries(STAFF_ROLES).map(([k, r]) => h('button.chip', { dataset: { f: k } }, h('span.role-dot', { style: { background: r.color } }), r.name.split(' ')[0])));
      chips.addEventListener('click', (e) => {
        const b = e.target.closest('.chip'); if (!b) return;
        ctx.filter = b.dataset.f;
        for (const c of chips.children) c.classList.toggle('on', c === b);
        this.update(ctx);
      });
      ctx.list = h('div.staff-list');
      ctx.listEmpty = h('div');
      return h('div', ctx.head, h('div.section-title', 'Hire'), ctx.roles, h('div.section-title', 'Employees'), chips, ctx.listEmpty, ctx.list);
    },
    update(ctx) {
      const s = sim(game);
      const staff = arr(s.staff).filter(Boolean);
      const lim = num(s.staffLimit, 0);
      const wages = staff.reduce((a, x) => a + num(x.wage, STAFF_ROLES[x.role]?.wage), 0);
      const avgE = staff.length ? staff.reduce((a, x) => a + num(x.energy, 100), 0) / staff.length : 0;
      setHTML(ctx.head, `<div class="tiles three">
        ${tileHTML('Employees', lim ? `${staff.length}<i>/${lim}</i>` : String(staff.length), { cls: lim && staff.length >= lim ? 'warn' : '' })}
        ${tileHTML('Wages', fmtMoneyShort(wages) + '<i>/day</i>')}
        ${tileHTML('Avg. energy', staff.length ? Math.round(avgE) + '%' : '—', { cls: staff.length ? (avgE > 60 ? 'good' : avgE > 30 ? 'warn' : 'bad') : '' })}
      </div>${lim ? barHTML(null, staff.length / lim * 100, { cls: staff.length >= lim ? 'bad' : staff.length / lim > 0.85 ? 'warn' : 'accent', small: true }) : ''}
      ${lim && staff.length >= lim ? `<div class="note warn">${icon('warn', 13)} Staff limit reached. Build office desks in an Office zone to hire more.</div>` : ''}`);
      for (const card of ctx.roles.children) {
        const list = staff.filter((x) => x.role === card._role);
        setText(card.querySelector('.step-val'), list.length);
        const working = list.filter((x) => x.state === 'working').length;
        const resting = list.filter((x) => x.state === 'resting' || x.state === 'break').length;
        setHTML(card.querySelector('.role-states'), list.length ? `<span class="good">${working} working</span>${resting ? ` · <span class="warn">${resting} rest</span>` : ''}` : '<span class="muted">None hired</span>');
        card.querySelector('.step').disabled = !list.length;
        card.querySelector('.step.plus').disabled = !!lim && staff.length >= lim;
      }
      const list = (ctx.filter === 'all' ? staff : staff.filter((x) => x.role === ctx.filter)).slice(0, 200);
      setHTML(ctx.listEmpty, list.length ? '' : emptyHTML('staff', 'No employees', 'Hire staff above. Desks, checkpoints and gates need people to operate.'));
      syncList(ctx.list, list, (x) => x.id, staffRow, updateRow);
    },
  };
}
