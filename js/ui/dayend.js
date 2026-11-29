// End-of-day summary card on `sim:day` ({day, income, expense}). Auto-hides.
import { h, num, arr, fmtMoney, fmtInt, dayOf } from './dom.js';
import { icon, starsHTML } from './icons.js';

export function createDayEnd(game, ui, root) {
  const el = h('div.dayend.glass');
  root.appendChild(el);
  let timer = 0, lastStars = null;

  game.events.on('state:loaded', () => { lastStars = num(game.state?.sim?.rating?.stars, null); hide(); });

  function hide() { el.classList.remove('on'); clearTimeout(timer); }

  game.events.on('sim:day', (p) => {
    if (!game.state || !game.running) return;
    const s = game.state.sim || {};
    const cur = dayOf(s.time?.minute);
    const d = num(p?.day, cur);
    const finished = d === cur ? d - 1 : d; // event may carry the new day or the finished one
    const lastLedger = arr(s.ledger?.days).slice(-1)[0];
    const income = num(p?.income, num(lastLedger?.income));
    const expense = num(p?.expense, num(lastLedger?.expense));
    const net = income - expense;
    const pax = p?.pax ?? lastLedger?.pax ?? s.stats?.paxYesterday ?? null;
    const flights = p?.flights ?? lastLedger?.flights ?? s.stats?.flightsYesterday ?? null;
    const stars = num(s.rating?.stars);
    const dStars = lastStars == null ? 0 : stars - lastStars;
    lastStars = stars;
    el.innerHTML = `
      <div class="de-head">${icon('sun', 16)}<span>End of Day ${Math.max(1, finished + 1)}</span><button class="icon-btn" data-x>${icon('close', 14)}</button></div>
      <div class="de-net ${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '+' : ''}${fmtMoney(net)}</div>
      <div class="de-grid">
        <span>Income</span><b class="good">${fmtMoney(income)}</b>
        <span>Expenses</span><b class="bad">${fmtMoney(expense)}</b>
        ${pax != null ? `<span>Passengers</span><b>${fmtInt(pax)}</b>` : ''}
        ${flights != null ? `<span>Flights</span><b>${fmtInt(flights)}</b>` : ''}
        <span>Rating</span><b>${starsHTML(stars, 12)} <em class="${dStars > 0.04 ? 'good' : dStars < -0.04 ? 'bad' : 'muted'}">${Math.abs(dStars) > 0.04 ? (dStars > 0 ? '▲ ' : '▼ ') + Math.abs(dStars).toFixed(1) : '—'}</em></b>
      </div>
      <div class="de-foot"><button class="btn ghost xs" data-f>Finance details</button></div>
      <div class="de-timer"></div>`;
    el.querySelector('[data-x]').onclick = hide;
    el.querySelector('[data-f]').onclick = () => { hide(); ui.panels.open('finance'); };
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(hide, 9000);
  });
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { if (el.classList.contains('on')) timer = setTimeout(hide, 3000); });

  return { hide };
}
