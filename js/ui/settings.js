// UI settings. Persisted in localStorage (settings only — never the save game).
const KEY = 'airport-manager-settings';

export const DEFAULTS = {
  quality: 'medium',      // low | medium | high   -> game.renderer.setQuality
  wallMode: 'full',       // full | cut            -> game.renderer.setWallMode
  zoneOverlay: false,     //                       -> game.renderer.setOverlay('zones' | null)
  uiScale: 1,             // 0.8 .. 1.4
  playerName: 'Player',
  volume: 0.7,            // 0..1 (for a future audio module)
  edgePan: false,         // hint for the camera (render agent may read game.ui.settings.edgePan)
  showFloaters: true,     // money +/- floating deltas
  autoPauseMenu: true,    // pause while the game menu is open (offline only)
};

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { s = {}; }
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (k in s && typeof s[k] === typeof DEFAULTS[k]) out[k] = s[k];
  out.uiScale = Math.max(0.75, Math.min(1.5, Number(out.uiScale) || 1));
  return out;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
}

/** Push settings into the other subsystems. Every call is defensive (they may be stubs). */
export function applySettings(game, s, root, changed = null) {
  const all = !changed;
  const r = game.renderer;
  try { if ((all || changed === 'quality') && r?.setQuality && r.quality !== s.quality) r.setQuality(s.quality); } catch (e) { console.warn(e); }
  try { if ((all || changed === 'wallMode') && r?.setWallMode && r.wallMode !== s.wallMode) r.setWallMode(s.wallMode); } catch (e) { console.warn(e); }
  try {
    if ((all || changed === 'zoneOverlay') && r?.setOverlay) {
      if (s.zoneOverlay) r.setOverlay('zones');
      else if (r.overlay === 'zones') r.setOverlay(null);
    }
  } catch (e) { console.warn(e); }
  if (all || changed === 'uiScale') { root.style.setProperty('zoom', String(s.uiScale)); root.style.setProperty('--ui-zoom', String(s.uiScale)); }
  if (all || changed === 'playerName') {
    const n = String(s.playerName || '').trim().slice(0, 20);
    if (n && game.localPlayer) game.localPlayer.name = n;
  }
}
