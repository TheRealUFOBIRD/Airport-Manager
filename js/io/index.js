// Save files: export / import `.airport` files (gzip-compressed JSON, plain JSON fallback).
// Saves are files the player keeps — never browser storage.
//
// game.io = {
//   exportSave()            → Promise<{filename, size}>  downloads <airport-name>-day<N>.airport
//   createSaveBlob()        → Promise<{blob, filename, compressed}>  (no download; used by exportSave / tests)
//   importSave(file|Blob)   → Promise<state>   offline/host only; friendly errors via notify + rejection
//   openFileDialog()        → opens a file picker and imports the chosen save
//   canImport()             → boolean (false while connected as a co-op client)
// }
// Also: drag & drop a .airport/.json file onto the window, Ctrl+S exports while a game is running.
import { SAVE_FORMAT, SAVE_VERSION, GAME_NAME } from '../core/constants.js';

const GAME_VERSION = '1.0.0';
const MAX_FILE_BYTES = 64 * 1024 * 1024;

export function init(game) {
  const canImport = () => !(game.net && game.net.role === 'client');

  function slug(name) {
    const s = String(name || 'airport').replace(/ß/g, 'ss').replace(/æ/gi, 'ae').replace(/[øØ]/g, 'o').replace(/ł/gi, 'l').normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'airport';
  }

  function currentDay() {
    const m = game.state?.sim?.time?.minute;
    return Number.isFinite(m) ? Math.floor(m / 1440) + 1 : 1;
  }

  async function gzip(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return await new Response(stream).blob();
  }

  async function gunzipToText(buf) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed save files.');
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }

  async function createSaveBlob() {
    if (!game.state) throw new Error('No game to save.');
    const data = game.serialize();
    data.savedAt = new Date().toISOString();
    data.game = { name: GAME_NAME, version: GAME_VERSION };
    const json = JSON.stringify(data);
    const filename = `${slug(game.state.meta?.name)}-day${currentDay()}.airport`;
    if (typeof CompressionStream !== 'undefined') {
      try {
        const blob = await gzip(json);
        return { blob: new Blob([blob], { type: 'application/octet-stream' }), filename, compressed: true };
      } catch (e) { console.warn('[io] gzip failed, saving plain JSON', e); }
    }
    return { blob: new Blob([json], { type: 'application/json' }), filename, compressed: false };
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function exportSave() {
    if (!game.state) { game.notify('No game running — nothing to save.', 'warn'); throw new Error('No game'); }
    try {
      const { blob, filename } = await createSaveBlob();
      download(blob, filename);
      game.notify(`Game saved as ${filename}`, 'good');
      return { filename, size: blob.size };
    } catch (e) {
      console.error('[io] export failed', e);
      game.notify('Could not save the game: ' + (e.message || e), 'bad');
      throw e;
    }
  }

  function validate(data) {
    if (!data || typeof data !== 'object') throw new Error('This file is not an Airport Manager save.');
    if (data.format !== SAVE_FORMAT) throw new Error('This file is not an Airport Manager save.');
    if (typeof data.version !== 'number') throw new Error('The save file has no version information.');
    if (data.version > SAVE_VERSION) throw new Error('This save is from a newer version of the game.');
    const w = data.world;
    const bad = !w || typeof w !== 'object' || typeof w.floor !== 'string' || typeof w.wall !== 'string' ||
      typeof w.zone !== 'string' || !Array.isArray(w.objects) ||
      !Array.isArray(w.plots) || !Number.isFinite(w.size) || !Number.isFinite(w.nextObjectId);
    if (bad) throw new Error('The save file is damaged (world data missing).');
    if (data.sim != null && typeof data.sim !== 'object') throw new Error('The save file is damaged (simulation data).');
  }

  async function readSave(file) {
    if (!file || typeof file.arrayBuffer !== 'function') throw new Error('No file selected.');
    if (file.size > MAX_FILE_BYTES) throw new Error('This file is too large to be a save game.');
    const buf = new Uint8Array(await file.arrayBuffer());
    if (!buf.length) throw new Error('The file is empty.');
    let text;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      try { text = await gunzipToText(buf); } catch (e) { throw new Error(e.message?.includes('browser') ? e.message : 'The save file is damaged (could not decompress).'); }
    } else {
      text = new TextDecoder().decode(buf);
    }
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('This file is not an Airport Manager save (unreadable data).'); }
    validate(data);
    return data;
  }

  async function importSave(file) {
    if (!canImport()) {
      const msg = 'Only the host can load a save game during co-op.';
      game.notify(msg, 'warn');
      throw new Error(msg);
    }
    try {
      const data = await readSave(file);
      if (!canImport()) throw new Error('Only the host can load a save game during co-op.');
      try { game.loadSerialized(data); } catch (e) {
        console.error('[io] load failed', e);
        throw new Error(e.message && /save|version/i.test(e.message) ? e.message : 'The save file could not be loaded: ' + (e.message || e));
      }
      game.notify(`Loaded “${game.state?.meta?.name || 'airport'}”`, 'good');
      return game.state;
    } catch (e) {
      game.notify(e.message || String(e), 'bad');
      throw e;
    }
  }

  function openFileDialog() {
    if (!canImport()) { game.notify('Only the host can load a save game during co-op.', 'warn'); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.airport,.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      input.remove();
      if (f) importSave(f).catch(() => {});
    });
    document.body.appendChild(input);
    input.click();
  }

  // ------------------------------------------------------------ drag & drop
  const hasFiles = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // never let the browser navigate to the file (would lose the game)
    e.dataTransfer.dropEffect = canImport() ? 'copy' : 'none';
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (!canImport()) { game.notify('Only the host can load a save game during co-op.', 'warn'); return; }
    if (!/\.(airport|json)$/i.test(f.name)) { game.notify('Drop an .airport save file to load it.', 'warn'); return; }
    importSave(f).catch(() => {});
  });

  // ------------------------------------------------------------ Ctrl+S
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (String(e.key).toLowerCase() !== 's') return;
    if (!game.state || !game.running) return;
    e.preventDefault();
    if (e.repeat) return;
    exportSave().catch(() => {});
  });

  game.io = { exportSave, createSaveBlob, importSave, readSave, openFileDialog, canImport };
}
