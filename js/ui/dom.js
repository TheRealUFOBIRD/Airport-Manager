// Small DOM + formatting helpers shared by all UI modules.

/**
 * Create an element.  h('div.card.big', {onclick, style:{...}, dataset:{...}, html:'..', title}, ...children)
 * Children may be strings, nodes, arrays, null/false (skipped).
 */
export function h(sel, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    if (attrs != null && attrs !== false) children.unshift(attrs);
    attrs = {};
  }
  const parts = sel.split('.');
  const el = document.createElement(parts[0] || 'div');
  if (parts.length > 1) el.className = parts.slice(1).join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
export const arr = (v) => (Array.isArray(v) ? v : []);

const NF = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const fmtInt = (n) => NF.format(Math.round(num(n)));

/** "$1,234,567" (or "-$1,234") */
export function fmtMoney(n) {
  n = Math.round(num(n));
  return (n < 0 ? '-$' : '$') + NF.format(Math.abs(n));
}
/** "$1.25M", "$340k", "$900" */
export function fmtMoneyShort(n) {
  n = num(n);
  const a = Math.abs(n), s = n < 0 ? '-$' : '$';
  if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 1 : 2).replace(/\.0+$/, '') + 'B';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
  if (a >= 1e4) return s + Math.round(a / 1e3) + 'k';
  if (a >= 1e3) return s + (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return s + Math.round(a);
}
export const signed = (n, f = fmtMoney) => (num(n) > 0 ? '+' : '') + f(n);

/** minute of day (or absolute minute) -> "14:25" */
export function fmtClock(minute) {
  const m = ((Math.floor(num(minute)) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
export const dayOf = (minute) => Math.floor(num(minute) / 1440);
/** absolute minute -> "Day 3 · 14:25" (days shown 1-based) */
export const fmtDayTime = (minute) => `Day ${dayOf(minute) + 1} · ${fmtClock(minute)}`;

export function fmtDuration(min) {
  min = Math.max(0, Math.round(num(min)));
  if (min >= 1440) { const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60); return `${d}d ${hh}h`; }
  if (min >= 60) return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
  return `${min}m`;
}

export const pct = (v) => `${Math.round(clamp(num(v), 0, 100))}%`;
export const cap = (s) => String(s ?? '').replace(/^./, (c) => c.toUpperCase());
/** camelCase / snake_case -> "Title Case" */
export function pretty(s) {
  return String(s ?? '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Level colour class for a 0..100 value */
export const levelClass = (v) => (v >= 66 ? 'good' : v >= 36 ? 'warn' : 'bad');

/** Keyed list reconciliation: keeps DOM nodes for unchanged keys. */
export function syncList(container, items, key, create, update) {
  const map = container._keyed || (container._keyed = new Map());
  const seen = new Set();
  let prev = null;
  for (const it of items) {
    const k = key(it);
    seen.add(k);
    let el = map.get(k);
    if (!el) { el = create(it); map.set(k, el); }
    update?.(el, it);
    const want = prev ? prev.nextSibling : container.firstChild;
    if (el !== want) container.insertBefore(el, want);
    prev = el;
  }
  for (const [k, el] of map) if (!seen.has(k)) { el.remove(); map.delete(k); }
}

/** Set textContent only when changed (avoids layout churn). */
export function setText(el, t) { t = String(t); if (el && el.textContent !== t) el.textContent = t; }
export function setHTML(el, t) { if (el && el._html !== t) { el._html = t; el.innerHTML = t; } }

export function isTypingTarget(t) {
  if (!t || !t.tagName) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }); ta.value = text;
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
}

/** Run fn safely, returning fallback on error. */
export function safe(fn, fallback) {
  try { const v = fn(); return v === undefined ? fallback : v; } catch (e) { return fallback; }
}
