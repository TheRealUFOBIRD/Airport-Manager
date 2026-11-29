// Reusable UI fragments (HTML strings + small element builders).
import { h, esc, clamp, num, levelClass, pct } from './dom.js';
import { icon } from './icons.js';
import { AIRCRAFT_CLASSES } from '../core/constants.js';

/** Horizontal meter. value 0..100. */
export function barHTML(label, value, { cls = null, suffix = null, small = false } = {}) {
  const v = clamp(num(value), 0, 100);
  const c = cls || levelClass(v);
  return `<div class="meter ${small ? 'sm' : ''}">${label != null ? `<div class="meter-head"><span>${esc(label)}</span><b>${suffix ?? pct(v)}</b></div>` : ''}<div class="meter-track"><div class="meter-fill ${c}" style="width:${v}%"></div></div></div>`;
}

export function airlineChip(al, { withName = true } = {}) {
  if (!al) return `<span class="al-chip unknown"><i style="--c:#667;--c2:#334"></i>${withName ? '<span>Unknown airline</span>' : ''}</span>`;
  return `<span class="al-chip" title="${esc(al.name)}"><i style="--c:${esc(al.color || '#3aa7ff')};--c2:${esc(al.color2 || al.color || '#1d5a8f')}">${esc((al.code || '').slice(0, 3))}</i>${withName ? `<span>${esc(al.name || al.code || '')}</span>` : ''}</span>`;
}

export function classBadge(c, long = false) {
  const k = AIRCRAFT_CLASSES[c];
  return `<span class="cls-badge cls-${esc(c)}" title="${esc(k?.name || c)}">${long && k ? esc(k.name) : esc(c || '?')}</span>`;
}

export function emptyHTML(ic, title, text = '') {
  return `<div class="empty">${icon(ic, 28)}<b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div>`;
}

export function tileHTML(label, value, { cls = '', sub = '' } = {}) {
  return `<div class="tile ${cls}"><span>${esc(label)}</span><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
}

/** Tab strip element. tabs: [[id,label]], onChange(id) */
export function tabStrip(tabs, active, onChange) {
  const el = h('div.tabs');
  const set = (id) => { for (const b of el.children) b.classList.toggle('on', b.dataset.id === id); };
  for (const [id, label] of tabs) {
    el.appendChild(h('button.tab', { dataset: { id }, onclick: () => { set(id); onChange(id); } }, h('span.tab-label', label), h('span.tab-count')));
  }
  set(active);
  el.setCount = (id, n) => { const b = el.querySelector(`[data-id="${id}"] .tab-count`); if (b) b.textContent = n ? String(n) : ''; };
  el.set = set;
  return el;
}

/** Segmented control element. options: [[value,label]] */
export function segmented(options, value, onChange) {
  const el = h('div.seg');
  for (const [v, label] of options) {
    el.appendChild(h('button.seg-btn' + (v === value ? '.on' : ''), {
      type: 'button', dataset: { v: String(v) },
      onclick: () => { for (const b of el.children) b.classList.toggle('on', b.dataset.v === String(v)); onChange(v); },
    }, label));
  }
  el.setValue = (v) => { for (const b of el.children) b.classList.toggle('on', b.dataset.v === String(v)); };
  return el;
}

export function toggleSwitch(checked, onChange) {
  const input = h('input', { type: 'checkbox', checked: !!checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label.switch', input, h('span.switch-track', h('span.switch-knob')));
}

/** Two-click confirm button: first click arms, second confirms. */
export function armButton(label, armedLabel, onConfirm, cls = 'btn.danger.sm') {
  const b = h('button.' + cls, label);
  let t = 0;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (b.classList.contains('armed')) { clearTimeout(t); b.classList.remove('armed'); b.textContent = label; onConfirm(); return; }
    b.classList.add('armed'); b.textContent = armedLabel;
    t = setTimeout(() => { b.classList.remove('armed'); b.textContent = label; }, 2500);
  });
  return b;
}
