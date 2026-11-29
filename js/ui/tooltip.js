// Cursor tooltip driven by the tools' `tool:hover` event ({x, y, valid, reason, cost, label} | null).
import { h, esc, fmtMoney, num } from './dom.js';
import { icon } from './icons.js';

export function createCursorTip(game, ui, root) {
  const el = h('div.cursor-tip');
  root.appendChild(el);
  let mx = -1000, my = -1000, data = null, overUI = false;

  const place = () => {
    const z = ui.settings.uiScale || 1;
    let x = mx / z + 18, y = my / z + 20;
    const w = el.offsetWidth, hh = el.offsetHeight;
    const W = window.innerWidth / z, H = window.innerHeight / z;
    if (x + w > W - 6) x = mx / z - w - 14;
    if (y + hh > H - 6) y = my / z - hh - 14;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };

  window.addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    // Hide while the pointer is over an interactive UI element.
    const t = e.target;
    // (#ui itself is pointer-events:none, so any target inside it is an interactive UI element.)
    overUI = !!(t && t.closest && t.closest('#ui'));
    el.classList.toggle('on', !!data && !overUI && game.running);
    if (data) place();
  }, { passive: true });

  game.events.on('tool:hover', (p) => {
    data = p || null;
    if (!data || (!data.label && data.cost == null && !data.reason)) { data = null; el.classList.remove('on'); return; }
    const invalid = data.valid === false;
    const cost = data.cost;
    let html = '';
    if (data.label) html += `<div class="ct-label">${esc(data.label)}</div>`;
    if (cost != null && cost !== 0) {
      const neg = num(cost) < 0;
      const poor = !neg && num(cost) > game.money;
      html += `<div class="ct-cost ${neg ? 'refund' : poor ? 'poor' : ''}">${neg ? '+' + fmtMoney(-cost) + ' refund' : fmtMoney(cost)}</div>`;
    }
    if (invalid && data.reason) html += `<div class="ct-reason">${icon('warn', 12)} ${esc(data.reason)}</div>`;
    el.innerHTML = html;
    el.classList.toggle('invalid', invalid);
    el.classList.toggle('on', !overUI && game.running && !!html);
    place();
  });
  game.events.on('state:loaded', () => { data = null; el.classList.remove('on'); });

  return { hide: () => { data = null; el.classList.remove('on'); } };
}
