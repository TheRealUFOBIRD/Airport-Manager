// Co-op chat (visible while game.net.role is host/client). Enter opens the input.
import { h, esc } from './dom.js';

const FADE_AFTER = 12000;

export function createChat(game, ui, root) {
  const log = h('div.chat-log');
  const input = h('input.chat-input', { type: 'text', maxLength: 200, placeholder: 'Message…  (Enter to send, Esc to close)', spellcheck: false });
  const el = h('div.chat.hidden', log, h('div.chat-bar', input));
  root.appendChild(el);
  let isOpen = false;

  const active = () => { const r = game.net?.role; return !!game.running && (r === 'host' || r === 'client'); };

  function add(msg) {
    if (!msg || !msg.text) return;
    const line = h('div.chat-line' + (msg.system ? '.system' : ''), {
      html: msg.system ? esc(msg.text) : `<b style="color:${esc(msg.color || '#9fd0ff')}">${esc(msg.name || 'Player')}</b> ${esc(msg.text)}`,
    });
    line._t = performance.now();
    log.appendChild(line);
    while (log.childElementCount > 60) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    el.classList.add('recent');
  }

  function open() {
    if (!active()) return false;
    isOpen = true;
    el.classList.add('open');
    input.focus();
    log.scrollTop = log.scrollHeight;
    return true;
  }
  function close() {
    isOpen = false;
    el.classList.remove('open');
    input.value = '';
    input.blur();
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const text = input.value.trim();
      if (text) game.events.emit('chat:send', { text });
      close();
      e.preventDefault();
    } else if (e.key === 'Escape') { close(); e.preventDefault(); }
  });
  input.addEventListener('blur', () => { if (isOpen) setTimeout(() => { if (document.activeElement !== input) close(); }, 0); });

  game.events.on('chat:message', add);
  game.events.on('state:loaded', () => { if (!game.state) { log.innerHTML = ''; close(); } });

  let acc = 0;
  function update(dt) {
    acc += dt;
    if (acc < 0.5) return;
    acc = 0;
    el.classList.toggle('hidden', !active());
    if (!isOpen) {
      const t = performance.now();
      let any = false;
      for (const l of log.children) { const old = t - l._t > FADE_AFTER; l.classList.toggle('old', old); if (!old) any = true; }
      el.classList.toggle('recent', any);
    }
  }

  return { el, open, close, update, isOpen: () => isOpen, add };
}
