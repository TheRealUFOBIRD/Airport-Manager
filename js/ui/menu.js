// Main menu (shown while !game.running) + New / Host / Join / Load flows.
import { h, esc, copyText, fmtMoneyShort } from './dom.js';
import { icon, picto } from './icons.js';
import { openModal } from './modal.js';
import { START_MONEY } from '../core/constants.js';

export const DIFFICULTIES = {
  easy: { name: 'Easy', money: 3000000, desc: 'Generous budget. Relaxed airlines.' },
  normal: { name: 'Normal', money: 2000000, desc: 'The intended experience.' },
  hard: { name: 'Hard', money: 1000000, desc: 'Tight budget. Every dollar counts.' },
};

const NAMES_A = ['Riverside', 'Northgate', 'Silver Lake', 'Pine Valley', 'Harbor', 'Eastfield', 'Kingsbridge', 'Redwood', 'Blue Ridge', 'Westmoor', 'Lakeview', 'Stonehaven'];
const NAMES_B = ['International', 'Regional', 'Airport', 'Airfield', 'International Airport', 'Municipal'];
export const randomAirportName = () => `${NAMES_A[(Math.random() * NAMES_A.length) | 0]} ${NAMES_B[(Math.random() * NAMES_B.length) | 0]}`;

const LOGO = `<svg class="logo-mark" viewBox="0 0 64 64" width="64" height="64">
  <rect x="2" y="2" width="60" height="60" rx="6" fill="#ffc928"/>
  <g transform="translate(8 8) scale(2)"><path fill="#111" d="M21 15.5v-1.8l-7.5-4.7V4a1.5 1.5 0 00-3 0v5L3 13.7v1.8l7.5-2.3v4.5l-2 1.5V21l3.5-1 3.5 1v-1.8l-2-1.5v-4.5z" transform="rotate(45 12 12)"/></g>
</svg>`;

export function createMenu(game, ui, root) {
  const netOk = () => !!(game.net && typeof game.net.host === 'function');
  const ioOk = () => !!(game.io && typeof game.io.importSave === 'function');
  const fileInput = h('input', { type: 'file', accept: '.airport,.json,.gz,application/octet-stream', style: { display: 'none' } });

  const item = (id, ic, label, sub, onClick) => h('button.menu-item', { dataset: { id }, onclick: onClick },
    h('span.mi-ico', { html: picto(ic, 22) }),
    h('span.mi-text', h('span.mi-label', label), h('span.mi-sub', sub)),
    h('span.mi-arrow', { html: icon('chevron', 16) }));

  const btns = h('div.menu-items',
    item('new', 'plane', 'New Airport', 'Start a fresh airport from scratch', () => newDialog()),
    item('host', 'people', 'Host Co-op', 'Build together with a friend', () => hostDialog()),
    item('join', 'gate', 'Join Co-op', 'Enter a room code', () => joinDialog()),
    item('load', 'suitcase', 'Load Game', 'Open an .airport save file', () => pickFile((f) => loadFile(f))),
    h('div.menu-sep'),
    item('settings', 'wrench', 'Settings', 'Graphics, interface, player name', () => ui.openSettingsModal()),
    item('help', 'info', 'Controls & Help', 'How to play, keyboard and mouse', () => ui.help.open()));

  const el = h('div.menu',
    h('div.menu-vignette'),
    h('div.menu-col',
      h('div.menu-logo', { html: LOGO },
        h('div.logo-text', h('div.logo-title', { html: 'AIRPORT<span>MANAGER</span>' }), h('div.logo-sub', 'Build · Operate · Grow'))),
      btns,
      h('div.menu-foot', h('span', 'v0.1 · Three.js'), h('span.dot'), h('span', 'Co-op via WebRTC'), h('span.dot'), h('span', 'Saves are files on your device'))),
    h('div.menu-tip', h('div.tip-head', { html: picto('info', 15) + '<span>Did you know?</span>' }), h('div.tip-text')),
    fileInput);
  root.appendChild(el);

  const TIPS = [
    'Every airport starts with a runway and a control tower. Without them no flight will operate.',
    'Connect check-in desks to a baggage sorter with conveyor belts, or bags will pile up.',
    'Gates must be behind security. Link each gate desk to a stand in its inspector.',
    'Staff get tired. A staff room with lockers and a coffee machine keeps them working.',
    'Office desks raise your staff limit. Big airports need big back offices.',
    'Higher star ratings unlock bigger airlines and better paying contracts.',
    'In co-op the host owns the save file. Clients can keep playing offline if the host leaves.',
  ];
  let tipI = (Math.random() * TIPS.length) | 0;
  const tipText = el.querySelector('.tip-text');
  const nextTip = () => { tipText.textContent = TIPS[tipI++ % TIPS.length]; };
  nextTip();
  setInterval(() => { if (!game.running) nextTip(); }, 9000);

  function refreshAvailability() {
    const set = (id, ok, why) => {
      const b = btns.querySelector(`[data-id="${id}"]`);
      b.disabled = !ok; b.title = ok ? '' : why;
      b.classList.toggle('disabled', !ok);
    };
    set('host', netOk(), 'Multiplayer is not available in this build');
    set('join', !!(game.net && typeof game.net.join === 'function'), 'Multiplayer is not available in this build');
    set('load', ioOk(), 'Save files are not available in this build');
  }

  // ------------------------------------------------------------ helpers
  function pickFile(cb) {
    if (!ioOk()) return;
    fileInput.value = '';
    fileInput.onchange = () => { const f = fileInput.files?.[0]; if (f) cb(f); };
    fileInput.click();
  }

  async function loadFile(file) {
    const m = openModal({ title: 'Loading', icon: 'load', width: 360, closable: false, body: h('div.busy', h('div.spinner.sm'), h('span', 'Reading ' + file.name + '…')) });
    try {
      await game.io.importSave(file);
      m.close();
      if (!game.state) throw new Error('The save could not be loaded.');
      ui.toast(`Loaded ${game.state?.meta?.name || 'airport'}`, 'good');
    } catch (e) {
      m.close();
      errorModal('Could not load save', e);
    }
  }

  function errorModal(title, e) {
    openModal({ title, icon: 'error', width: 400, body: h('p.err-text', String(e?.message || e || 'Unknown error')), actions: [{ spacer: true }, { label: 'OK', kind: 'primary' }] });
  }

  function startNew(name, difficulty) {
    const d = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
    game.newGame({ name, difficulty, startMoney: d.money });
    // If the sim did not apply startMoney itself, apply it once at setup (host/offline only).
    const sim = game.state?.sim;
    if (sim && sim.money === START_MONEY && d.money !== START_MONEY) sim.money = d.money;
  }

  function nameField(label, value, max = 40, ph = '') {
    const input = h('input.input', { type: 'text', value, maxLength: max, placeholder: ph, spellcheck: false });
    return { input, el: h('label.field', h('span.field-label', label), input) };
  }

  function difficultyPicker(initial = 'normal') {
    let val = initial;
    const wrap = h('div.diff-grid');
    for (const [k, d] of Object.entries(DIFFICULTIES)) {
      const c = h('button.diff-card' + (k === val ? '.on' : ''), { type: 'button', dataset: { k } },
        h('div.diff-name', d.name), h('div.diff-money', fmtMoneyShort(d.money)), h('div.diff-desc', d.desc));
      c.onclick = () => { val = k; wrap.querySelectorAll('.diff-card').forEach((x) => x.classList.toggle('on', x.dataset.k === k)); };
      wrap.appendChild(c);
    }
    return { el: h('div.field', h('span.field-label', 'Difficulty'), wrap), get value() { return val; } };
  }

  // ------------------------------------------------------------ new airport
  function newDialog() {
    const name = nameField('Airport name', randomAirportName(), 40);
    const reroll = h('button.icon-btn.inline', { type: 'button', title: 'Random name', html: icon('rotate', 15), onclick: () => { name.input.value = randomAirportName(); } });
    name.el.appendChild(reroll);
    const diff = difficultyPicker();
    const go = () => { const n = name.input.value.trim() || 'My Airport'; m.close(); startNew(n, diff.value); };
    const m = openModal({
      title: 'New Airport', icon: 'plane', width: 480,
      body: h('div.form', name.el, diff.el),
      actions: [{ spacer: true }, { label: 'Cancel', kind: 'ghost' }, { label: 'Start Building', kind: 'primary', icon: 'play', onClick: () => { go(); return false; } }],
      onEnter: go,
    });
  }

  // ------------------------------------------------------------ host co-op
  function hostDialog() {
    if (!netOk()) return;
    const pname = nameField('Your name', ui.settings.playerName || 'Player', 20);
    let src = 'new', file = null;
    const aname = nameField('Airport name', randomAirportName(), 40);
    const diff = difficultyPicker();
    const fileLabel = h('span.file-name', 'No file chosen');
    const fileBtn = h('button.btn.ghost', { type: 'button', onclick: () => pickFile((f) => { file = f; fileLabel.textContent = f.name; }) }, h('span', { html: icon('load', 15) }), 'Choose save file…');
    const newBox = h('div.sub-form', aname.el, diff.el);
    const loadBox = h('div.sub-form', { style: { display: 'none' } }, h('div.file-row', fileBtn, fileLabel));
    const seg = h('div.seg',
      h('button.seg-btn.on', { type: 'button', dataset: { v: 'new' } }, 'New airport'),
      h('button.seg-btn', { type: 'button', dataset: { v: 'load' }, disabled: !ioOk() }, 'Load save file'));
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b || b.disabled) return;
      src = b.dataset.v;
      seg.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', x === b));
      newBox.style.display = src === 'new' ? '' : 'none';
      loadBox.style.display = src === 'load' ? '' : 'none';
    });
    const status = h('div.status-line');
    const m = openModal({
      title: 'Host Co-op', icon: 'users', width: 500,
      body: h('div.form', pname.el, h('div.field', h('span.field-label', 'Airport'), seg), newBox, loadBox, status),
      actions: [{ spacer: true }, { label: 'Cancel', kind: 'ghost' }, { id: 'go', label: 'Open Room', kind: 'primary', icon: 'wifi', onClick: () => { go(); return false; } }],
    });
    async function go() {
      const name = pname.input.value.trim() || 'Host';
      ui.setSetting('playerName', name);
      if (src === 'load' && !file) { status.className = 'status-line bad'; status.textContent = 'Choose a save file first.'; return; }
      const btn = m.button('go'); if (btn) btn.disabled = true;
      status.className = 'status-line'; status.innerHTML = '<span class="spinner sm"></span> Preparing airport…';
      try {
        if (src === 'load') await game.io.importSave(file);
        else startNew(aname.input.value.trim() || 'My Airport', diff.value);
        if (!game.state) throw new Error('No airport loaded.');
        status.innerHTML = '<span class="spinner sm"></span> Opening room…';
        const code = await game.net.host({ name });
        m.close();
        roomCodeModal(code || game.net?.code || ui.coop.code);
      } catch (e) {
        if (btn) btn.disabled = false;
        status.className = 'status-line bad';
        status.textContent = 'Could not host: ' + (e?.message || e);
      }
    }
  }

  function roomCodeModal(code) {
    const codeEl = h('div.room-code', code || '——————');
    const copy = h('button.btn.ghost', { onclick: async () => { if (await copyText(code)) { copy.lastChild.textContent = 'Copied!'; setTimeout(() => { copy.lastChild.textContent = 'Copy code'; }, 1500); } } }, h('span', { html: icon('copy', 15) }), h('span', 'Copy code'));
    openModal({
      title: 'Room is open', icon: 'wifi', width: 420,
      body: h('div.room-box', h('p.muted', 'Share this code with your co-op partner. They choose "Join Co-op" and enter it.'), codeEl, copy,
        h('p.small.muted', 'The code is also shown in the top bar while you play.')),
      actions: [{ spacer: true }, { label: 'Start Playing', kind: 'primary', icon: 'play' }],
    });
  }

  // ------------------------------------------------------------ join co-op
  function joinDialog() {
    if (!game.net?.join) return;
    const pname = nameField('Your name', ui.settings.playerName || 'Player', 20);
    const code = nameField('Room code', '', 6, 'ABC234');
    code.input.classList.add('code-input');
    code.input.addEventListener('input', () => { code.input.value = code.input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
    const status = h('div.status-line');
    let busy = false, offStatus = null, slowT = 0;
    const m = openModal({
      title: 'Join Co-op', icon: 'link', width: 420,
      body: h('div.form', pname.el, code.el, status),
      actions: [{ spacer: true }, { label: 'Cancel', kind: 'ghost', onClick: () => { if (busy) { try { game.net?.leave?.(); } catch {} } } }, { id: 'go', label: 'Join', kind: 'primary', icon: 'link', onClick: () => { go(); return false; } }],
      onEnter: () => go(),
      onClose: () => { offStatus?.(); clearTimeout(slowT); },
    });
    setTimeout(() => code.input.focus(), 50);
    async function go() {
      if (busy) return;
      const c = code.input.value.trim().toUpperCase();
      if (c.length < 4) { status.className = 'status-line bad'; status.textContent = 'Enter the 6-character room code.'; return; }
      const name = pname.input.value.trim() || 'Player';
      ui.setSetting('playerName', name);
      busy = true;
      const btn = m.button('go'); if (btn) btn.disabled = true;
      status.className = 'status-line'; status.innerHTML = '<span class="spinner sm"></span> Connecting to room ' + esc(c) + '…';
      offStatus?.();
      offStatus = game.events.on('net:status', (s) => {
        if (!s || m.closed) return;
        if (s.error) { status.className = 'status-line bad'; status.textContent = String(s.error); }
        else if (s.status) { status.className = 'status-line'; status.innerHTML = '<span class="spinner sm"></span> ' + esc(pretty(s.status)) + '…'; }
      });
      slowT = setTimeout(() => { if (busy && !m.closed) status.innerHTML = '<span class="spinner sm"></span> Still trying… make sure the host has the room open.'; }, 15000);
      try {
        await game.net.join(c, { name });
        busy = false;
        m.close();
        ui.toast('Joined co-op room ' + c, 'good');
      } catch (e) {
        busy = false; clearTimeout(slowT);
        if (btn) btn.disabled = false;
        status.className = 'status-line bad';
        status.textContent = 'Could not join: ' + (e?.message || e);
      }
    }
  }

  const pretty = (s) => String(s).replace(/[_-]+/g, ' ').replace(/^./, (x) => x.toUpperCase());

  return {
    el,
    update() { refreshAvailability(); },
    setVisible(v) { el.classList.toggle('hidden', !v); if (v) refreshAvailability(); },
    loadFile, pickFile, startNew, roomCodeModal,
  };
}
