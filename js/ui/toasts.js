// Toast notifications (from the `notify` event and game.ui.toast).
import { h } from './dom.js';
import { icon } from './icons.js';

const ICONS = { info: 'info', good: 'good', warn: 'warn', bad: 'error' };
const LIFE = { info: 4500, good: 4500, warn: 6000, bad: 8000 };
const MAX = 5;

export function createToasts(game, root) {
  const box = h('div.toasts');
  root.appendChild(box);
  const live = []; // {el, text, level, t, count}

  function remove(t) {
    const i = live.indexOf(t); if (i >= 0) live.splice(i, 1);
    t.el.classList.add('out');
    clearTimeout(t.timer);
    setTimeout(() => t.el.remove(), 220);
  }
  function arm(t) {
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { if (!t.hover) remove(t); else arm(t); }, LIFE[t.level] || 5000);
  }

  function toast(text, level = 'info', extra = {}) {
    if (!text) return;
    level = ICONS[level] ? level : 'info';
    text = String(text);
    // De-duplicate repeated messages (e.g. "Not enough money" while dragging).
    const dup = live.find((t) => t.text === text && t.level === level);
    if (dup) {
      dup.count++;
      dup.el.querySelector('.toast-count').textContent = '×' + dup.count;
      dup.el.classList.remove('bump'); void dup.el.offsetWidth; dup.el.classList.add('bump');
      arm(dup);
      return;
    }
    const hasPos = typeof extra.x === 'number' && typeof extra.y === 'number';
    const el = h('div.toast.' + level + (hasPos ? '.clickable' : ''),
      h('span.toast-ico', { html: icon(ICONS[level], 16) }),
      h('span.toast-text', text),
      h('span.toast-count'),
      hasPos ? h('span.toast-go', { html: icon('target', 14), title: 'Show on map' }) : null);
    const t = { el, text, level, count: 1, hover: false };
    el.addEventListener('mouseenter', () => { t.hover = true; });
    el.addEventListener('mouseleave', () => { t.hover = false; });
    el.addEventListener('click', () => {
      if (hasPos) { try { game.renderer?.focusOn?.(extra.x + 0.5, extra.y + 0.5); } catch (e) { console.warn(e); } }
      remove(t);
    });
    box.appendChild(el);
    live.push(t);
    requestAnimationFrame(() => el.classList.add('in'));
    arm(t);
    while (live.length > MAX) remove(live[0]);
  }

  game.events.on('notify', (p) => { if (p) toast(p.text, p.level, p); });
  return { toast, clear: () => [...live].forEach(remove) };
}
