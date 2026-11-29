// Right-side drawer with 4 sections (Operations, Staff, Finance, Airport), closed by default.
// Sections may have sub-tabs; each sub-tab is a panel def { build(ctx) -> Node, update?(ctx) }.
// Content refreshes at 2 Hz while visible.
import { h, esc, setText } from './dom.js';
import { icon, picto } from './icons.js';

export function createPanels(game, ui, root) {
  const sections = [];           // { id, title, picto, key, subs:[{id,label,def}] }
  const subIndex = new Map();    // sub id or section id -> { section, sub }
  let cur = null;                // { section, sub, ctx }
  let acc = 0;

  // Closed-state handles (right edge) + the drawer itself.
  const handles = h('div.drawer-handles');
  const tabs = h('div.drawer-tabs');
  const subTabs = h('div.drawer-subtabs');
  const body = h('div.drawer-body');
  const drawer = h('div.drawer',
    h('div.drawer-head', tabs, h('button.drawer-x', { title: 'Close (Esc)', html: icon('close', 16), onclick: () => close() })),
    subTabs, body);
  root.append(handles, drawer);

  /** addSection({ id, title, picto, key, subs:[{ id, label, def }] }) */
  function addSection(s) {
    sections.push(s);
    subIndex.set(s.id, { section: s, sub: s.subs[0] });
    for (const sub of s.subs) subIndex.set(sub.id, { section: s, sub });
    const mk = (cls) => h('button.' + cls, { dataset: { s: s.id }, title: `${s.title}${s.key ? ` [${s.key}]` : ''}`, onclick: () => toggle(s.id) },
      h('span.dt-ico', { html: picto(s.picto, cls === 'drawer-handle' ? 22 : 18) }), h('span.dt-label', s.title), h('span.dt-badge'));
    handles.appendChild(mk('drawer-handle'));
    tabs.appendChild(mk('drawer-tab'));
  }
  // Back-compat for single panel defs.
  function register(def) { addSection({ id: def.id, title: def.title, picto: def.picto || 'info', key: def.key, subs: [{ id: def.id, label: def.title, def }] }); }

  function open(id) {
    const hit = subIndex.get(id);
    if (!hit) return;
    const { section, sub } = hit;
    if (cur && cur.section === section && cur.sub === sub) return;
    if (cur) { try { cur.sub.def.onClose?.(cur.ctx); } catch (e) { console.error(e); } }
    const wasOpen = !!cur;
    subTabs.innerHTML = '';
    if (section.subs.length > 1) {
      for (const s of section.subs) subTabs.appendChild(h('button.drawer-subtab' + (s === sub ? '.on' : ''), { onclick: () => open(s.id) }, s.label, h('span.st-count', { dataset: { sub: s.id } })));
    }
    subTabs.style.display = section.subs.length > 1 ? '' : 'none';
    body.innerHTML = '';
    body.scrollTop = 0;
    const ctx = { body, game, ui, panel: sub.def };
    cur = { section, sub, ctx };
    try {
      const node = sub.def.build(ctx);
      if (node) body.appendChild(node);
      sub.def.update?.(ctx, 0);
    } catch (e) {
      console.error(`[ui] panel ${sub.id} failed`, e);
      body.innerHTML = `<div class="empty">${icon('error', 28)}<b>Panel error</b><span>${esc(e.message)}</span></div>`;
    }
    for (const t of [...tabs.children, ...handles.children]) t.classList.toggle('on', t.dataset.s === section.id);
    drawer.classList.add('open');
    root.classList.add('drawer-open');
    if (!wasOpen) drawer.dataset.anim = '1';
    acc = 0;
    sub.def.onOpen?.(ctx);
  }

  function close() {
    if (!cur) return;
    try { cur.sub.def.onClose?.(cur.ctx); } catch (e) { console.error(e); }
    cur = null;
    drawer.classList.remove('open');
    root.classList.remove('drawer-open');
    for (const t of [...tabs.children, ...handles.children]) t.classList.remove('on');
  }

  /** Toggle: same section open -> close; otherwise open (keeping the sub-tab if id is a section id). */
  function toggle(id) {
    const hit = subIndex.get(id);
    if (!hit) return;
    if (cur && (cur.sub.id === id || (cur.section.id === id))) { close(); return; }
    open(id);
  }

  function badge(sectionId, n, level = 'info') {
    for (const b of drawer.querySelectorAll(`[data-s="${sectionId}"] .dt-badge`)) { setText(b, n ? (n > 99 ? '99+' : String(n)) : ''); b.className = 'dt-badge ' + level; }
    for (const b of handles.querySelectorAll(`[data-s="${sectionId}"] .dt-badge`)) { setText(b, n ? (n > 99 ? '99+' : String(n)) : ''); b.className = 'dt-badge ' + level; }
  }
  function subCount(subId, n) { const b = subTabs.querySelector(`[data-sub="${subId}"]`); if (b) setText(b, n ? String(n) : ''); }

  function update(dt) {
    if (!cur) return;
    acc += dt;
    if (acc < 0.5) return; // 2 Hz
    acc = 0;
    try { cur.sub.def.update?.(cur.ctx, dt); } catch (e) { console.error(`[ui] panel ${cur.sub.id} update failed`, e); }
  }

  return {
    addSection, register, open, close: () => close(), toggle, update, badge, subCount,
    refreshSoon: () => { acc = 0.45; },
    get current() { return cur?.sub.id || null; },
    get section() { return cur?.section.id || null; },
    isOpen: () => !!cur,
    handles, drawer,
  };
}
