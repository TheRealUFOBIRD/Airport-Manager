// Game menu panel, Settings (panel + modal), Help overlay.
import { h, esc, arr, copyText, fmtDayTime, num } from './dom.js';
import { icon, picto } from './icons.js';
import { segmented, toggleSwitch } from './widgets.js';
import { openModal, confirmModal } from './modal.js';

// ================================================================== SETTINGS FORM
export function settingsForm(game, ui) {
  const s = ui.settings;
  const row = (label, hint, ctrl) => h('div.set-row', h('div.set-label', h('b', label), hint ? h('span', hint) : null), h('div.set-ctrl', ctrl));
  const scaleVal = h('span.range-val', Math.round(s.uiScale * 100) + '%');
  const scale = h('input.range', { type: 'range', min: 75, max: 150, step: 5, value: Math.round(s.uiScale * 100) });
  scale.addEventListener('input', () => { scaleVal.textContent = scale.value + '%'; });
  scale.addEventListener('change', () => ui.setSetting('uiScale', Number(scale.value) / 100));
  const vol = h('input.range', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(s.volume * 100) });
  const volVal = h('span.range-val', Math.round(s.volume * 100) + '%');
  vol.addEventListener('input', () => { volVal.textContent = vol.value + '%'; ui.setSetting('volume', Number(vol.value) / 100); });
  const name = h('input.input', { type: 'text', value: s.playerName, maxLength: 20, spellcheck: false });
  name.addEventListener('change', () => { const v = name.value.trim(); if (v) ui.setSetting('playerName', v); else name.value = ui.settings.playerName; });

  return h('div.settings',
    h('div.section-title', 'Graphics'),
    row('Quality', 'Shadows, resolution and effects', segmented([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], s.quality, (v) => ui.setSetting('quality', v))),
    row('Walls', 'Cut-away lowers walls so you can see inside', segmented([['full', 'Full'], ['cut', 'Cut-away']], s.wallMode, (v) => ui.setSetting('wallMode', v))),
    row('Zone overlay', 'Always show painted zones', toggleSwitch(s.zoneOverlay, (v) => ui.setSetting('zoneOverlay', v))),
    h('div.section-title', 'Interface'),
    row('UI scale', null, h('div.range-wrap', scale, scaleVal)),
    row('Money pop-ups', 'Floating +/- amounts next to your balance', toggleSwitch(s.showFloaters, (v) => ui.setSetting('showFloaters', v))),
    row('Pause in menu', 'Pause while the game menu is open (single player)', toggleSwitch(s.autoPauseMenu, (v) => ui.setSetting('autoPauseMenu', v))),
    h('div.section-title', 'Player'),
    row('Name', 'Shown to your co-op partner', name),
    row('Volume', null, h('div.range-wrap', vol, volVal)),
    h('p.small.muted.pad', 'Settings are stored in this browser only. Save games are always files.'));
}

export function settingsPanel(game, ui) {
  return { id: 'settings', title: 'Settings', icon: 'settings', key: '', width: 420, build: () => settingsForm(game, ui) };
}

export function openSettingsModal(game, ui) {
  openModal({ title: 'Settings', icon: 'settings', width: 480, cls: 'settings-modal', body: settingsForm(game, ui), actions: [{ spacer: true }, { label: 'Done', kind: 'primary' }] });
}

// ================================================================== GAME MENU (modal, Esc)
export function openGameMenu(game, ui) {
  if (ui._gameMenu && !ui._gameMenu.closed) return ui._gameMenu;
  const role = game.net?.role || 'offline';
  const isClient = role === 'client';
  const ioOk = typeof game.io?.exportSave === 'function';
  const st = game.state;
  // Pause single-player games while the menu is open.
  let pausedFrom = 0;
  if (ui.settings.autoPauseMenu && role === 'offline' && st?.sim?.time) {
    const sp = num(st.sim.time.speed, 1);
    if (sp > 0) { pausedFrom = sp; game.dispatch({ type: 'setSpeed', speed: 0 }); }
  }
  let m;
  const btn = (ic, label, sub, onClick, { disabled = false, title = '', cls = '' } = {}) =>
    h('button.menu-item.compact' + (cls ? '.' + cls : ''), { onclick: onClick, disabled, title, class: disabled ? 'disabled' : null },
      h('span.mi-ico', { html: picto(ic, 18) }), h('span.mi-text', h('span.mi-label', label), sub ? h('span.mi-sub', sub) : null), h('span.mi-arrow', { html: icon('chevron', 14) }));
  const players = arr(game.net?.players).length ? arr(game.net.players) : ui.coop.players;
  const coop = role === 'offline' ? null : h('div.coop-box', { html: `<div class="section-title">Co-op · ${role === 'host' ? 'Hosting' : 'Connected'}</div>
    ${ui.coop.code ? `<div class="code-row"><span class="room-code sm">${esc(ui.coop.code)}</span><button class="btn ghost sm" data-copy>${icon('copy', 14)} Copy</button></div>` : ''}
    <div class="player-list">${players.map((p) => `<div class="pl"><span class="avatar" style="--c:${esc(p.color || '#888')}">${esc((p.name || '?')[0].toUpperCase())}</span>${esc(p.name || 'Player')}${p.isHost ? '<em>host</em>' : ''}</div>`).join('')}</div>` });
  coop?.querySelector('[data-copy]')?.addEventListener('click', async () => { if (await copyText(ui.coop.code)) ui.toast('Room code copied', 'good'); });
  const body = h('div.game-menu',
    h('div.game-info', h('div.gi-name', st?.meta?.name || 'Airport'), h('div.gi-sub', fmtDayTime(st?.sim?.time?.minute))),
    h('div.menu-items',
      btn('plane', 'Resume', null, () => m.close()),
      btn('suitcase', 'Save Game', 'Download an .airport file', () => { m.close(); ui.saveGame(); }, { disabled: !ioOk }),
      btn('gate', 'Load Game', isClient ? 'Only the host can load' : 'Open an .airport file', () => { m.close(); ui.menu.pickFile((f) => ui.menu.loadFile(f)); }, { disabled: isClient || typeof game.io?.importSave !== 'function' }),
      btn('wrench', 'Settings', null, () => { m.close(); openSettingsModal(game, ui); }),
      btn('info', 'Controls & Help', null, () => { m.close(); ui.help.open(); }),
      h('div.menu-sep'),
      btn('demolish', 'Quit to Main Menu', role !== 'offline' ? 'Leaves the co-op session' : 'Unsaved progress is lost', () => { m.close(); ui.quitToMenu(); }, { cls: 'danger' })),
    coop);
  m = openModal({
    title: 'Menu', icon: 'menu', width: 380, cls: 'game-menu-modal', body,
    onClose: () => { if (pausedFrom && game.state && num(game.state.sim?.time?.speed) === 0) game.dispatch({ type: 'setSpeed', speed: pausedFrom }); ui._gameMenu = null; },
  });
  ui._gameMenu = m;
  return m;
}
// ================================================================== HELP
export function createHelp(game, ui) {
  let m = null;
  const K = (...keys) => keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('');
  const controls = [
    [K('W', 'A', 'S', 'D') + ' / ' + K('←', '↑', '→', '↓'), 'Pan camera'],
    [K('Q', 'E'), 'Rotate camera'],
    ['<span class="mouse">Wheel</span>', 'Zoom'],
    ['<span class="mouse">Right-drag</span>', 'Pan'],
    ['<span class="mouse">Middle-drag</span>', 'Orbit'],
    ['<span class="mouse">Left-click / drag</span>', 'Use tool · select'],
    [K('R'), 'Rotate object'],
    [K('Esc') + ' / <span class="mouse">Right-click</span>', 'Cancel tool · close'],
    [K('Space'), 'Pause / resume'],
    [K('B'), 'Show / hide build dock'],
    [K('Enter'), 'Chat (co-op)'],
  ];
  const hotkeys = [['F', 'Flight board'], ['C', 'Contracts'], ['H', 'Staff'], ['M', 'Finance'], ['I', 'Airport status'], ['O', 'Goals'], ['U', 'Upgrades'], ['F1', 'This help'], ['Esc', 'Menu']];
  const steps = [
    ['land', 'Runway', 'Paint a straight Runway strip at least 4 tiles wide and long enough for your aircraft.'],
    ['tower', 'Control tower', 'Place a Control Tower (Objects › Airside). No flights operate without it.'],
    ['floor', 'Taxiway & apron', 'Connect the runway with Taxiway to an Apron, then place Stands on the apron facing the terminal.'],
    ['wall', 'Terminal & road', 'Lay Terminal floor, enclose it with walls and Sliding Doors. Connect a road from a map-edge road gateway to a Bus Stop or Taxi Stand.'],
    ['bag', 'Check-in & baggage', 'Place Check-in Desks, link them by Conveyor Belts to a Baggage Sorter in a Baggage Hall zone.'],
    ['lock', 'Security', 'A Security Checkpoint separates landside from the secure airside area.'],
    ['flights', 'Gates', 'Behind security, paint a Gate Lounge with a Gate Desk and seats. Link the desk to a stand.'],
    ['object', 'Facilities', 'Restrooms, food court, shops, benches and bins keep passengers happy (and spending).'],
    ['staff', 'Staff', 'Hire check-in, security, gate agents, janitors, baggage handlers and ground crew [H]. Give them a Staff Room.'],
    ['contracts', 'Contracts', 'Accept airline offers [C]. Deliver on-time flights to grow your rating and unlock bigger airlines.'],
  ];
  function body() {
    return h('div.help', { html: `
      <div class="help-col">
        <div class="section-title">How to play</div>
        <ol class="steps">${steps.map(([ic, t, d], i) => `<li><span class="step-n">${i + 1}</span><span class="step-ico">${icon(ic, 16)}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join('')}</ol>
      </div>
      <div class="help-col narrow">
        <div class="section-title">Controls</div>
        <div class="keys">${controls.map(([k, d]) => `<div class="key-row"><span class="kk">${k}</span><span>${esc(d)}</span></div>`).join('')}</div>
        <div class="section-title">Panels</div>
        <div class="keys two">${hotkeys.map(([k, d]) => `<div class="key-row"><span class="kk">${K(k)}</span><span>${esc(d)}</span></div>`).join('')}</div>
        <p class="small muted">Keyboard shortcuts are ignored while typing in a text field.</p>
      </div>` });
  }
  const api = {
    open() { if (m && !m.closed) return; m = openModal({ title: 'Controls & How to Play', icon: 'help', width: 900, cls: 'help-modal', body: body(), actions: [{ spacer: true }, { label: 'Got it', kind: 'primary' }], onClose: () => { m = null; ui.hud?.setActive(ui.panels.current); } }); ui.hud?.setActive(ui.panels.current); },
    close() { m?.close(); },
    toggle() { if (m && !m.closed) m.close(); else api.open(); },
    isOpen: () => !!(m && !m.closed),
  };
  return api;
}

export { confirmModal };
