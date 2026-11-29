// UI entry point. Builds every UI component and exposes game.ui = { update, toast, openPanel, closePanel, settings, ... }.
//
// Quit to menu (the core has no quit method): we call game.net?.leave?.(), then set game.running = false,
// game.state = null and emit 'select' null + 'state:loaded' null so every subsystem resets to the menu backdrop.
import { h, isTypingTarget } from './dom.js';
import { loadSettings, saveSettings, applySettings } from './settings.js';
import { initModals, modalOpen, closeTopModal, closeAllModals, openModal } from './modal.js';
import { createToasts } from './toasts.js';
import { createHUD } from './hud.js';
import { createBuildBar } from './buildbar.js';
import { createCursorTip } from './tooltip.js';
import { createPanels } from './panels.js';
import { flightsPanel, contractsPanel, staffPanel } from './panels_ops.js';
import { financePanel, upgradesPanel, statusPanel, objectivesPanel } from './panels_biz.js';
import { openGameMenu, openSettingsModal, createHelp } from './panels_game.js';
import { createInspector } from './inspector.js';
import { createChat } from './chat.js';
import { createDayEnd } from './dayend.js';
import { createMenu } from './menu.js';
import { pump as pumpThumbs } from './thumbs.js';

const PANEL_KEYS = { f: 'flights', c: 'offers', h: 'staff', m: 'finance', u: 'upgrades', i: 'status', o: 'objectives' };

export function init(game, root) {
  root.innerHTML = '';
  root.classList.add('ui-root');
  const settings = loadSettings();

  const ui = {
    settings,
    coop: { code: null, players: [], status: null },
    _menuPausedFrom: 0,
  };
  game.ui = ui;

  // ---- components (DOM order = stacking order for equal z-index)
  ui.hud = createHUD(game, ui, root);
  ui.buildbar = createBuildBar(game, ui, root);
  ui.panels = createPanels(game, ui, root);
  const leftStack = h('div.left-stack');
  root.appendChild(leftStack);
  ui.chat = createChat(game, ui, leftStack);
  ui.inspector = createInspector(game, ui, leftStack);
  ui.dayend = createDayEnd(game, ui, root);
  ui.tip = createCursorTip(game, ui, root);
  ui.menu = createMenu(game, ui, root);
  const toasts = createToasts(game, root);
  initModals(root);
  ui.help = createHelp(game, ui);

  // Drawer: 4 sections. Legacy ids (flights, contracts, status, objectives, upgrades...) map to sub-tabs.
  ui.panels.addSection({ id: 'ops', title: 'Operations', picto: 'plane', key: 'F', subs: [
    { id: 'flights', label: 'Departures', def: flightsPanel(game, ui, 'dep') },
    { id: 'arrivals', label: 'Arrivals', def: flightsPanel(game, ui, 'arr') },
    { id: 'offers', label: 'Offers', def: contractsPanel(game, ui, 'offers') },
    { id: 'contracts', label: 'Contracts', def: contractsPanel(game, ui, 'active') },
  ] });
  ui.panels.addSection({ id: 'staff', title: 'Staff', picto: 'staff', key: 'H', subs: [{ id: 'staff', label: 'Staff', def: staffPanel(game, ui) }] });
  ui.panels.addSection({ id: 'finance', title: 'Finance', picto: 'finance', key: 'M', subs: [{ id: 'finance', label: 'Finance', def: financePanel(game, ui) }] });
  ui.panels.addSection({ id: 'airport', title: 'Airport', picto: 'tower', key: 'I', subs: [
    { id: 'status', label: 'Status', def: statusPanel(game, ui) },
    { id: 'objectives', label: 'Goals', def: objectivesPanel(game, ui) },
    { id: 'upgrades', label: 'Upgrades', def: upgradesPanel(game, ui) },
  ] });

  // ---- public API (ARCHITECTURE §6)
  ui.toast = (text, level = 'info', extra) => toasts.toast(text, level, extra);
  ui.openGameMenu = () => openGameMenu(game, ui);
  ui.openPanel = (id) => { if (id === 'game') ui.openGameMenu(); else if (id === 'settings') openSettingsModal(game, ui); else if (id === 'help') ui.help.open(); else ui.panels.open(id); };
  ui.closePanel = () => ui.panels.close();
  ui.openSettingsModal = () => openSettingsModal(game, ui);
  ui.setSetting = (k, v) => {
    if (settings[k] === v) return;
    settings[k] = v;
    saveSettings(settings);
    applySettings(game, settings, root, k);
    game.events.emit('settings:changed', { ...settings });
  };
  ui.saveGame = async () => {
    if (typeof game.io?.exportSave !== 'function' || !game.state) return;
    try { await game.io.exportSave(); ui.toast('Game saved to your downloads', 'good'); } catch (e) { ui.toast('Save failed: ' + (e?.message || e), 'bad'); }
  };
  ui.quitToMenu = async () => {
    const role = game.net?.role || 'offline';
    const canSave = typeof game.io?.exportSave === 'function' && role !== 'client';
    openModal({
      title: 'Quit to main menu?', icon: 'exit', width: 420,
      body: h('p.muted', role === 'host' ? 'This closes the co-op room for everyone. Unsaved progress will be lost.' : role === 'client' ? 'You will leave the co-op session.' : 'Unsaved progress will be lost.'),
      actions: [
        { spacer: true },
        { label: 'Cancel', kind: 'ghost' },
        canSave ? { label: 'Save & Quit', kind: 'ghost', icon: 'save', onClick: async () => { await ui.saveGame(); doQuit(); } } : null,
        { label: 'Quit', kind: 'danger', icon: 'exit', onClick: () => doQuit() },
      ].filter(Boolean),
    });
  };
  function doQuit() {
    ui._menuPausedFrom = 0;
    ui.panels.close(true);
    ui.inspector.close(false);
    closeAllModals();
    try { game.tools?.setTool?.('select'); } catch (e) { console.warn(e); }
    try { game.net?.leave?.(); } catch (e) { console.warn('[ui] net.leave failed', e); }
    game.running = false;
    game.events.emit('select', null);
    game.state = null;
    game.events.emit('state:loaded', null);
    syncMode(true);
  }
  ui.doQuit = doQuit;
  let lastCancel = 0;
  ui.markToolCancel = () => { lastCancel = performance.now(); };

  // ---- settings
  applySettings(game, settings, root);

  // ---- mode (menu vs in-game)
  let running = null;
  function syncMode(force = false) {
    const r = !!game.running && !!game.state;
    if (r === running && !force) return;
    running = r;
    root.classList.toggle('in-game', r);
    root.classList.toggle('in-menu', !r);
    ui.menu.setVisible(!r);
    if (!r) { ui.panels.close(true); ui.inspector.close(false); ui.tip.hide(); ui.chat.close(); }
  }
  syncMode(true);

  game.events.on('state:loaded', (st) => {
    syncMode(true);
    if (st) {
      ui.hud.forceRefresh();
      // Renderer rebuilds on load: re-apply view settings afterwards.
      setTimeout(() => applySettings(game, settings, root, 'wallMode'), 0);
      setTimeout(() => applySettings(game, settings, root, 'zoneOverlay'), 0);
    }
  });

  // ---- net
  let prevPlayers = null;
  game.events.on('net:status', (p) => {
    if (!p) return;
    ui.coop.status = p.status || null;
    if (p.code) ui.coop.code = p.code;
    if (p.role === 'offline') { ui.coop.code = null; ui.coop.players = []; prevPlayers = null; }
    if (p.error && game.running) ui.toast(String(p.error), 'bad');
    else if (game.running && (p.status === 'disconnected' || p.status === 'host-left' || p.status === 'closed') && p.role !== 'host') ui.toast('Connection to host lost', 'warn');
  });
  game.events.on('net:players', (list) => {
    list = Array.isArray(list) ? list : [];
    if (prevPlayers && game.running) {
      const ids = new Set(prevPlayers.map((p) => p.id));
      const now = new Set(list.map((p) => p.id));
      for (const p of list) if (!ids.has(p.id) && p.id !== game.localPlayer?.id) ui.toast(`${p.name || 'A player'} joined`, 'good');
      for (const p of prevPlayers) if (!now.has(p.id) && p.id !== game.localPlayer?.id) ui.toast(`${p.name || 'A player'} left`, 'warn');
    }
    prevPlayers = list;
    ui.coop.players = list;
  });

  // ---- input
  // Clicks / wheel on UI must not leak to world tools listening on window/document.
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'dblclick']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });

  // Keep side elements clear of the (centred) build bar on narrower screens.
  const bbEl = ui.buildbar.el;
  function layout() {
    const z = settings.uiScale || 1;
    const W = window.innerWidth / z;
    const side = (W - bbEl.offsetWidth) / 2;
    root.style.setProperty('--bb-h', (bbEl.classList.contains('hidden') ? 0 : bbEl.offsetHeight) + 'px');
    root.classList.toggle('bb-tight-left', side < 400);
    root.classList.toggle('bb-tight-right', side < 580);
  }
  try { new ResizeObserver(layout).observe(bbEl); } catch { /* old browser */ }
  window.addEventListener('resize', layout);
  game.events.on('settings:changed', layout);
  ui.layout = layout;
  root.addEventListener('contextmenu', (e) => { if (!isTypingTarget(e.target)) e.preventDefault(); });

  function handleEsc(e) {
    if (closeTopModal()) { e.preventDefault(); return; }
    if (!game.running) return;
    if (ui.chat.isOpen()) { ui.chat.close(); return; }
    const t = game.tools?.current?.tool ?? ui.buildbar.currentTool().tool;
    if (t && t !== 'select') {
      try { if (typeof game.tools?.cancel === 'function') game.tools.cancel(); else game.tools?.setTool?.('select'); } catch (err) { console.warn(err); }
      return;
    }
    if (performance.now() - lastCancel < 120) return; // tools already consumed this Esc
    if (ui.inspector.isOpen()) { ui.inspector.close(true); return; }
    if (ui.panels.isOpen()) { ui.panels.close(); return; }
    if (ui.buildbar.isTrayOpen()) { ui.buildbar.closeTray(); return; }
    ui.openGameMenu();
  }

  window.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) return;
    if (e.key === 'Escape') { handleEsc(e); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'F1') { e.preventDefault(); ui.help.toggle(); return; }
    if (modalOpen() || !game.running) return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
      if (!e.repeat) ui.hud.togglePause();
      return;
    }
    if (e.key === 'Enter') { if (ui.chat.open()) e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.key === '?') { ui.help.toggle(); return; }
    const k = e.key.toLowerCase();
    if (PANEL_KEYS[k]) { ui.panels.toggle(PANEL_KEYS[k]); return; }
    if (k === 'b') { ui.buildbar.toggle(); }
  }, true);

  // ---- per-frame update (components throttle themselves)
  let menuAcc = 1;
  ui.update = (dt) => {
    syncMode();
    if (running) {
      ui.hud.update(dt);
      ui.buildbar.update(dt);
      ui.panels.update(dt);
      ui.inspector.update(dt);
      ui.chat.update(dt);
      pumpThumbs();
    } else {
      menuAcc += dt;
      if (menuAcc > 1) { menuAcc = 0; ui.menu.update(); }
    }
  };

  return ui;
}
