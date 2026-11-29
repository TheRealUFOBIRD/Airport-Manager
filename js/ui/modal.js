// Modal dialogs (stacked). Used by the main menu and in-game confirmations.
import { h } from './dom.js';
import { icon } from './icons.js';

let layer = null;
const stack = [];

export function initModals(root) {
  layer = h('div.modal-layer');
  root.appendChild(layer);
}

export const modalOpen = () => stack.length > 0;

/**
 * openModal({ title, icon, body, actions:[{label, kind:'primary'|'danger'|'ghost', onClick(m) -> false keeps open, disabled}],
 *             width, closable, onClose, cls })
 */
export function openModal(o) {
  const m = { closed: false };
  const head = h('div.modal-head',
    o.icon ? h('span.modal-icon', { html: icon(o.icon, 18) }) : null,
    h('h3', o.title || ''),
    o.closable === false ? null : h('button.icon-btn.modal-x', { title: 'Close (Esc)', html: icon('close', 16), onclick: () => m.close() }));
  const body = h('div.modal-body');
  const foot = h('div.modal-foot');
  const card = h('div.modal.glass' + (o.cls ? '.' + o.cls : ''), { style: { width: o.width ? o.width + 'px' : null } }, head, body, foot);
  const back = h('div.modal-back', { onmousedown: (e) => { if (e.target === back && o.closable !== false && o.backdropClose !== false) m.close(); } }, card);
  m.el = card; m.body = body; m.foot = foot;
  m.setBody = (node) => { body.innerHTML = ''; if (typeof node === 'string') body.innerHTML = node; else if (node) body.appendChild(node); };
  m.setTitle = (t) => { head.querySelector('h3').textContent = t; };
  m.setActions = (actions = []) => {
    foot.innerHTML = '';
    foot.style.display = actions.length ? '' : 'none';
    for (const a of actions) {
      if (a.spacer) { foot.appendChild(h('div.grow')); continue; }
      const b = h('button.btn' + (a.kind ? '.' + a.kind : ''), {
        disabled: !!a.disabled, title: a.title || null,
        onclick: async () => {
          if (b.disabled) return;
          const r = await a.onClick?.(m);
          if (r !== false && !a.keepOpen) m.close();
        },
      }, a.icon ? h('span', { html: icon(a.icon, 15) }) : null, a.label);
      if (a.id) b.dataset.id = a.id;
      foot.appendChild(b);
    }
  };
  m.button = (id) => foot.querySelector(`[data-id="${id}"]`);
  m.close = () => {
    if (m.closed) return;
    m.closed = true;
    const i = stack.indexOf(m); if (i >= 0) stack.splice(i, 1);
    back.classList.add('out');
    setTimeout(() => back.remove(), 160);
    o.onClose?.(m);
  };
  m.closable = o.closable !== false;
  m.setBody(o.body);
  m.setActions(o.actions || []);
  layer.appendChild(back);
  stack.push(m);
  requestAnimationFrame(() => {
    back.classList.add('in');
    const f = card.querySelector('[autofocus], input:not([type=checkbox]):not([type=radio]):not([type=file]), select');
    if (f) f.focus();
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && o.onEnter) { e.preventDefault(); o.onEnter(m); }
  });
  return m;
}

/** Close the topmost closable modal. Returns true if one was closed. */
export function closeTopModal() {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].closable) { stack[i].close(); return true; }
  return false;
}
export function closeAllModals() { for (const m of [...stack]) m.close(); }

/** Simple confirm dialog -> Promise<boolean> */
export function confirmModal({ title, text, confirm = 'Confirm', danger = false, icon: ic = 'warn' }) {
  return new Promise((res) => {
    let done = false;
    openModal({
      title, icon: ic, width: 380,
      body: h('p.muted', text),
      actions: [
        { spacer: true },
        { label: 'Cancel', kind: 'ghost', onClick: () => { done = true; res(false); } },
        { label: confirm, kind: danger ? 'danger' : 'primary', onClick: () => { done = true; res(true); } },
      ],
      onClose: () => { if (!done) res(false); },
    });
  });
}
