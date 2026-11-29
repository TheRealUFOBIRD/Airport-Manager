// Co-op multiplayer: host-authoritative over PeerJS (WebRTC data channels, public PeerJS broker).
//
// game.net = {
//   role 'offline'|'host'|'client', status, code, players [{id,name,color,isHost,ping}], maxPlayers,
//   host({name}) → Promise<code>      requires a running game
//   join(code, {name}) → Promise       resolves once the host's state is loaded locally
//   leave(), sendCommand(cmd), update(dt), kick(playerId)
// }
//
// Wire protocol (all messages JSON objects {t, ...}; see ARCHITECTURE.md §7):
//   client → host : hello{name,v}  cmd{cmd}  cursor{x,y,tool}  chat{text}  ping{ts}  pong{ts}  bye
//   host → client : welcome{you:{id,color,name}, state, players, code}  cmd{cmd}  reject{reason,type}
//                   snap{d}  simfull{d}  cursor{id,x,y,tool}  chat{name,color,text,system?}
//                   players{list}  ping{ts}  pong{ts}  kick{reason}  bye
//   both          : chunk{id,i,n,s}  — PeerJS 'json' serialization refuses messages ≥ 16300 bytes, so larger
//                   messages are JSON-stringified and split into string chunks, reassembled on receipt.
import * as THREE from 'three';
import { PLAYER_COLORS } from '../core/constants.js';

const PREFIX = 'airport-manager-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PROTOCOL = 1;
const MAX_PLAYERS = 4;
const SNAP_MS = 100;
const FULL_MS = 2000;
const PING_MS = 2000;
const TIMEOUT_MS = 10000;
const CONNECT_TIMEOUT_MS = 20000;
const CURSOR_S = 0.1;
const DIRECT_MAX_BYTES = 16000;    // PeerJS chunkedMTU is 16300; stay below it
const BACKPRESSURE_BYTES = 1 << 20; // skip snapshots to a peer whose channel has > 1 MB queued
const PEER_OPTIONS = { debug: 1 };

const now = () => performance.now();
const enc = new TextEncoder();

export function init(game) {
  let role = 'offline';
  let status = 'idle';
  let code = null;
  let players = [];
  let peer = null;
  let session = 0;                 // incremented on every teardown; stale callbacks compare against it
  let myName = 'Player';
  // host
  const links = new Map();         // connectionId → link {conn, player, welcomed, lastRecv, chunks, dropped}
  let nextPlayerNum = 2;
  let snapAcc = 0, fullAcc = 0;
  // client
  let hostLink = null;             // {conn, lastRecv, chunks}
  let welcomed = false;
  let applyingWelcome = false;
  // shared
  let pingAcc = 0;
  let chunkSeq = 0;
  let lastPingKey = '', lastPingBroadcast = 0;

  // ================================================================ helpers
  const emitStatus = (error) => game.events.emit('net:status', { role, status, code, error });
  function setStatus(st, error) { status = st; emitStatus(error); }
  const publicPlayers = () => players.map((p) => ({ id: p.id, name: p.name, color: p.color, isHost: !!p.isHost, ping: p.ping | 0 }));

  function cleanName(name) {
    let n = typeof name === 'string' ? name : (game.ui?.settings?.playerName || game.localPlayer?.name || '');
    n = String(n).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
    return n || 'Player';
  }
  function cleanText(text) {
    return String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 300);
  }
  function makeCode() {
    const a = new Uint32Array(6);
    crypto.getRandomValues(a);
    let s = '';
    for (const v of a) s += ALPHABET[v % ALPHABET.length];
    return s;
  }
  function normalizeCode(c) {
    return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function friendlyError(err) {
    switch (err && err.type) {
      case 'peer-unavailable': return 'Room not found. Check the code and make sure the host is still online.';
      case 'unavailable-id': return 'Could not create a room right now. Please try again.';
      case 'network': case 'socket-error': case 'socket-closed': case 'server-error':
        return 'Could not reach the co-op server. Check your internet connection.';
      case 'browser-incompatible': return 'Your browser does not support WebRTC, which co-op needs.';
      case 'webrtc': return 'The peer-to-peer connection failed (a firewall or VPN may be blocking it).';
      default: return 'Co-op error: ' + ((err && (err.message || err.type)) || 'unknown');
    }
  }
  function localPlayerReset() {
    game.localPlayer = { id: 'local', name: myName, color: game.localPlayer?.color || PLAYER_COLORS[0] };
  }

  // ================================================================ framing (send / receive)
  /** Turn a message into one or more frames that each fit PeerJS's JSON size limit. */
  function frames(msg) {
    const s = JSON.stringify(msg);
    if (s.length * 3 < DIRECT_MAX_BYTES || enc.encode(s).byteLength < DIRECT_MAX_BYTES) return [msg];
    // chunk payload s is re-escaped inside the frame: ASCII expands ≤ 2×, other UTF-16 units ≤ 3 bytes
    const size = /[^\x00-\x7f]/.test(s) ? 4000 : 7000;
    const n = Math.ceil(s.length / size);
    const id = ++chunkSeq;
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = { t: 'chunk', id, i, n, s: s.slice(i * size, (i + 1) * size) };
    return out;
  }
  function sendFrames(link, fr) {
    const c = link && link.conn;
    if (!c || !c.open) return;
    try { for (const f of fr) c.send(f); } catch (e) { console.warn('[net] send failed', e); }
  }
  const send = (link, msg) => sendFrames(link, frames(msg));
  function congested(link) {
    const dc = link.conn && link.conn.dataChannel;
    return !!(dc && dc.bufferedAmount > BACKPRESSURE_BYTES) || (link.conn && link.conn.bufferSize > 64);
  }
  /** Host: send to all welcomed clients (optionally excluding one link). */
  function broadcast(msg, except = null, skipCongested = false) {
    let fr = null;
    for (const l of links.values()) {
      if (!l.welcomed || l === except || l.dropped) continue;
      if (skipCongested && congested(l)) continue;
      if (!fr) fr = frames(msg);
      sendFrames(l, fr);
    }
  }
  function welcomedCount() { let n = 0; for (const l of links.values()) if (l.welcomed && !l.dropped) n++; return n; }

  function receive(link, data, handler) {
    if (!data || typeof data !== 'object' || typeof data.t !== 'string') return;
    link.lastRecv = now();
    if (data.t === 'chunk') {
      const { id, i, n } = data;
      if (!(n > 0 && n < 20000 && i >= 0 && i < n) || typeof data.s !== 'string') return;
      let c = link.chunks.get(id);
      if (!c) {
        if (link.chunks.size > 16) link.chunks.clear();
        c = { n, parts: new Array(n), got: 0 };
        link.chunks.set(id, c);
      }
      if (c.parts[i] === undefined) { c.parts[i] = data.s; c.got++; }
      if (c.got === c.n) {
        link.chunks.delete(id);
        let msg;
        try { msg = JSON.parse(c.parts.join('')); } catch (e) { console.warn('[net] bad chunked message', e); return; }
        if (msg && typeof msg === 'object' && msg.t !== 'chunk') handler(link, msg);
      }
      return;
    }
    handler(link, data);
  }

  // ================================================================ teardown
  function teardown() {
    session++;
    for (const l of links.values()) { l.dropped = true; try { l.conn.close(); } catch {} }
    links.clear();
    if (hostLink) { try { hostLink.conn.close(); } catch {} }
    hostLink = null;
    const p = peer;
    peer = null;
    // give queued 'bye' messages a moment to flush before the RTCPeerConnections are torn down
    if (p) setTimeout(() => { try { p.destroy(); } catch {} }, 250);
    welcomed = false;
    players = [];
    clearCursors();
    snapAcc = fullAcc = pingAcc = 0;
  }

  // ================================================================ HOST
  function host(opts = {}) {
    if (role !== 'offline' || peer) return Promise.reject(new Error('Already in a co-op session.'));
    if (!game.state || !game.running) return Promise.reject(new Error('Start or load a game before hosting.'));
    if (typeof Peer === 'undefined') return Promise.reject(new Error('The co-op library failed to load (check your internet connection).'));
    myName = cleanName(opts.name);
    const my = ++session;
    code = null;
    setStatus('connecting');
    return new Promise((resolve, reject) => {
      let attempts = 0;
      let done = false;
      const timer = setTimeout(() => fail('Could not reach the co-op server (timed out).'), CONNECT_TIMEOUT_MS);
      function fail(msg) {
        if (done || my !== session) return;
        done = true; clearTimeout(timer);
        teardown(); role = 'offline'; code = null;
        setStatus('error', msg);
        reject(new Error(msg));
      }
      function attempt() {
        if (my !== session) return;
        const c = makeCode();
        const p = new Peer(PREFIX + c, PEER_OPTIONS);
        peer = p;
        let opened = false;
        p.on('open', () => {
          if (my !== session || done) { try { p.destroy(); } catch {} return; }
          opened = true; done = true; clearTimeout(timer);
          role = 'host'; code = c;
          game.localPlayer = { id: 'P1', name: myName, color: PLAYER_COLORS[0] };
          players = [{ id: 'P1', name: myName, color: PLAYER_COLORS[0], isHost: true, ping: 0 }];
          nextPlayerNum = 2;
          setStatus('hosting');
          game.events.emit('net:players', publicPlayers());
          resolve(c);
        });
        p.on('connection', (conn) => { if (my === session) onIncoming(conn); else try { conn.close(); } catch {} });
        p.on('disconnected', () => {
          // lost the signalling server: existing connections keep working; re-register so new players can join
          if (my !== session || !opened) return;
          setTimeout(() => { if (my === session && peer === p && !p.destroyed && p.disconnected) { try { p.reconnect(); } catch {} } }, 2000);
        });
        p.on('error', (err) => {
          if (my !== session) return;
          if (!opened) {
            try { p.destroy(); } catch {}
            if (err.type === 'unavailable-id' && ++attempts < 6) return attempt();
            return fail(friendlyError(err));
          }
          console.warn('[net] host peer error', err.type, err);
        });
      }
      attempt();
    });
  }

  function onIncoming(conn) {
    if (role !== 'host') { try { conn.close(); } catch {} return; }
    const link = { conn, player: null, welcomed: false, lastRecv: now(), chunks: new Map(), dropped: false };
    links.set(conn.connectionId || conn.peer + Math.random(), link);
    conn.on('open', () => { link.lastRecv = now(); });
    conn.on('data', (d) => { if (!link.dropped) receive(link, d, hostHandle); });
    conn.on('close', () => dropLink(link, 'left'));
    conn.on('error', (e) => { console.warn('[net] client connection error', e); dropLink(link, 'lost connection'); });
  }

  function dropLink(link, why) {
    if (link.dropped) return;
    link.dropped = true;
    for (const [k, l] of links) if (l === link) links.delete(k);
    try { link.conn.close(); } catch {}
    const p = link.player;
    if (p && role === 'host') {
      players = players.filter((x) => x !== p);
      removeCursor(p.id);
      broadcastPlayers();
      systemChat(why === 'timed out' ? `${p.name} timed out` : `${p.name} left the airport`);
    }
  }

  function kick(id, reason = 'You were removed from the session by the host.') {
    if (role !== 'host') return;
    for (const l of links.values()) if (l.player && l.player.id === id) {
      send(l, { t: 'kick', reason });
      setTimeout(() => dropLink(l, 'kicked'), 300);
    }
  }

  function freeColor() {
    const used = new Set(players.map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[players.length % PLAYER_COLORS.length];
  }

  function sendWelcome(link, stateData) {
    const p = link.player;
    send(link, {
      t: 'welcome', v: PROTOCOL, code,
      you: { id: p.id, color: p.color, name: p.name },
      state: stateData || game.serialize(),
      players: publicPlayers(),
    });
    link.welcomed = true;
  }

  function broadcastPlayers() {
    const list = publicPlayers();
    game.events.emit('net:players', list);
    broadcast({ t: 'players', list });
  }

  function deliverChat(msg) {
    // host: show locally + relay to every client
    game.events.emit('chat:message', msg);
    broadcast({ t: 'chat', ...msg });
  }
  const systemChat = (text) => deliverChat({ name: '', color: '#9aa7b4', text, system: true });

  function hostHandle(link, m) {
    if (m.t === 'hello') {
      if (link.player) return;
      if (m.v !== PROTOCOL) {
        send(link, { t: 'kick', reason: 'Game version mismatch — both players need to reload the page.' });
        setTimeout(() => dropLink(link, 'rejected'), 500);
        return;
      }
      if (players.length >= MAX_PLAYERS) {
        send(link, { t: 'kick', reason: `This airport is full (${MAX_PLAYERS} players max).` });
        setTimeout(() => dropLink(link, 'rejected'), 500);
        return;
      }
      if (!game.state) { send(link, { t: 'kick', reason: 'The host has no game running.' }); setTimeout(() => dropLink(link, 'rejected'), 500); return; }
      const player = { id: 'P' + nextPlayerNum++, name: cleanName(m.name), color: freeColor(), isHost: false, ping: 0 };
      link.player = player;
      players.push(player);
      sendWelcome(link);
      broadcastPlayers();
      systemChat(`${player.name} joined the airport`);
      return;
    }
    if (m.t === 'bye') { dropLink(link, 'left'); return; }
    if (m.t === 'ping') { send(link, { t: 'pong', ts: m.ts }); return; }
    if (m.t === 'pong') {
      if (link.player && Number.isFinite(m.ts)) link.player.ping = Math.max(0, Math.round(now() - m.ts));
      return;
    }
    const p = link.player;
    if (!p || !link.welcomed) return;
    switch (m.t) {
      case 'cmd': {
        const cmd = m.cmd;
        if (!cmd || typeof cmd !== 'object' || typeof cmd.type !== 'string') return;
        cmd.by = p.id;
        delete cmd.remote;
        if (!game.state) { send(link, { t: 'reject', reason: 'The host has no game running.', type: cmd.type }); return; }
        const res = game.execute(cmd); // world-scope success is broadcast by the command:applied listener
        if (!res || !res.ok) send(link, { t: 'reject', reason: (res && res.reason) || 'Not possible', type: cmd.type });
        return;
      }
      case 'cursor': {
        const c = sanitizeCursor(m);
        setCursor(p.id, p.name, p.color, c);
        broadcast({ t: 'cursor', id: p.id, ...c }, link);
        return;
      }
      case 'chat': {
        const text = cleanText(m.text);
        if (text) deliverChat({ name: p.name, color: p.color, text });
        return;
      }
      default: return;
    }
  }

  // ================================================================ CLIENT
  function join(rawCode, opts = {}) {
    if (role !== 'offline' || peer) return Promise.reject(new Error('Already in a co-op session.'));
    const c = normalizeCode(rawCode);
    if (!new RegExp(`^[${ALPHABET}]{6}$`).test(c)) return Promise.reject(new Error('Room codes are 6 letters/digits.'));
    if (typeof Peer === 'undefined') return Promise.reject(new Error('The co-op library failed to load (check your internet connection).'));
    myName = cleanName(opts.name);
    const my = ++session;
    code = c;
    welcomed = false;
    setStatus('connecting');
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => fail('Could not connect to the room (timed out).'), CONNECT_TIMEOUT_MS);
      function fail(msg) {
        if (settled || my !== session) return;
        settled = true; clearTimeout(timer);
        teardown(); role = 'offline'; code = null;
        setStatus('error', msg);
        reject(new Error(msg));
      }
      function succeed() {
        if (settled) return;
        settled = true; clearTimeout(timer);
        resolve(code);
      }
      const p = new Peer(PEER_OPTIONS);
      peer = p;
      p.on('open', () => {
        if (my !== session) return;
        const conn = p.connect(PREFIX + c, { reliable: true, serialization: 'json', metadata: { name: myName } });
        const link = { conn, lastRecv: now(), chunks: new Map() };
        hostLink = link;
        conn.on('open', () => { link.lastRecv = now(); send(link, { t: 'hello', name: myName, v: PROTOCOL }); });
        conn.on('data', (d) => { if (my === session) receive(link, d, (l, m) => clientHandle(m, succeed, fail)); });
        conn.on('close', () => {
          if (my !== session) return;
          if (!settled) fail('The connection to the room was closed.');
          else hostLost('The connection to the host was lost.');
        });
        conn.on('error', (e) => { console.warn('[net] host connection error', e); });
      });
      p.on('error', (err) => {
        if (my !== session) return;
        if (!settled) return fail(friendlyError(err));
        console.warn('[net] client peer error', err.type, err);
        if (err.type === 'webrtc' || err.type === 'peer-unavailable') hostLost('The connection to the host was lost.');
      });
      p.on('disconnected', () => { /* signalling lost; the data connection to the host stays up */ });
    });
  }

  function clientHandle(m, succeed, fail) {
    switch (m.t) {
      case 'welcome': {
        if (!m.state || !m.you) return;
        game.localPlayer = { id: m.you.id, name: m.you.name || myName, color: m.you.color };
        myName = game.localPlayer.name;
        players = Array.isArray(m.players) ? m.players : [];
        const first = !welcomed;
        role = 'client';
        applyingWelcome = true;
        try {
          game.loadSerialized(m.state);
        } catch (e) {
          console.error('[net] failed to load host state', e);
          applyingWelcome = false;
          if (first) { role = 'offline'; localPlayerReset(); fail('Could not load the host\'s airport: ' + (e.message || e)); }
          else hostLost('Could not load the host\'s airport.');
          return;
        } finally { applyingWelcome = false; }
        welcomed = true;
        clearCursors();
        setStatus('connected');
        game.events.emit('net:players', players.slice());
        if (first) { succeed(); game.notify(`Joined room ${code}`, 'good'); }
        else game.notify('The host loaded a different save — airport re-synced.', 'info');
        return;
      }
      case 'kick':
        if (!welcomed) fail(m.reason || 'The host refused the connection.');
        else hostLost(m.reason || 'You were removed from the session.');
        return;
      case 'bye':
        if (!welcomed) fail('The host closed the room.');
        else hostLost('The host ended the session.');
        return;
      case 'ping': send(hostLink, { t: 'pong', ts: m.ts }); return;
      case 'pong': return; // liveness only (host-measured pings arrive with the players list)
      default: break;
    }
    if (!welcomed || role !== 'client') return;
    switch (m.t) {
      case 'cmd': if (m.cmd && typeof m.cmd.type === 'string') game.applyRemoteCommand(m.cmd); return;
      case 'reject': game.notify(m.reason || 'The host rejected that action.', 'warn'); return;
      case 'snap': case 'simfull':
        if (m.d != null && game.sim?.netApply) { try { game.sim.netApply(m.d); } catch (e) { console.error('[net] netApply failed', e); } }
        return;
      case 'cursor': {
        if (m.id === game.localPlayer.id) return;
        const p = players.find((x) => x.id === m.id);
        if (p) setCursor(p.id, p.name, p.color, sanitizeCursor(m));
        return;
      }
      case 'chat':
        game.events.emit('chat:message', { name: String(m.name || ''), color: m.color || '#9aa7b4', text: cleanText(m.text), ...(m.system ? { system: true } : {}) });
        return;
      case 'players':
        if (!Array.isArray(m.list)) return;
        players = m.list;
        for (const id of [...cursors.keys()]) if (!players.some((p) => p.id === id)) removeCursor(id);
        game.events.emit('net:players', players.slice());
        return;
      default: return;
    }
  }

  /** Client lost the host: keep playing offline from the current state. */
  function hostLost(reason) {
    if (role !== 'client') return;
    teardown();
    role = 'offline';
    code = null;
    localPlayerReset();
    setStatus('disconnected', reason);
    game.events.emit('net:players', []);
    game.events.emit('chat:message', { name: '', color: '#9aa7b4', text: reason, system: true });
    game.notify(`${reason} You can keep playing offline — this airport is now your own copy (Ctrl+S to save it).`, 'warn');
  }

  // ================================================================ common API
  function leave() {
    if (role === 'host') {
      broadcast({ t: 'bye' });
    } else if (hostLink) {
      send(hostLink, { t: 'bye' });
    }
    const wasOnline = role !== 'offline' || !!peer;
    teardown();
    role = 'offline';
    code = null;
    localPlayerReset();
    if (wasOnline || status !== 'idle') {
      setStatus('idle');
      game.events.emit('net:players', []);
    }
  }

  function sendCommand(cmd) {
    if (role !== 'client' || !hostLink || !welcomed) {
      game.notify('Not connected to the host.', 'warn');
      return;
    }
    send(hostLink, { t: 'cmd', cmd });
  }

  // world commands applied by the host → every client (including the author)
  game.events.on('command:applied', ({ cmd, scope }) => {
    if (role !== 'host' || scope !== 'world' || !links.size) return;
    broadcast({ t: 'cmd', cmd });
  });

  game.events.on('state:loaded', () => {
    if (applyingWelcome) return; // our own join/re-sync — never echo
    if (role === 'host') {
      // host loaded a save / started a new game: re-sync everyone
      if (!welcomedCount()) return;
      const data = game.serialize();
      for (const l of links.values()) if (l.welcomed && !l.dropped && l.player) sendWelcome(l, data);
      broadcastPlayers();
      systemChat('The host loaded a different airport.');
    } else if (role === 'client') {
      // a local new game / load while connected as a client diverges from the host → leave the session
      queueMicrotask(() => {
        if (role !== 'client') return;
        leave();
        game.notify('You left the co-op session.', 'info');
      });
    }
  });

  game.events.on('chat:send', (payload) => {
    const text = cleanText(payload && payload.text);
    if (!text) return;
    const me = game.localPlayer;
    if (role === 'host') deliverChat({ name: me.name, color: me.color, text });
    else if (role === 'client' && hostLink && welcomed) send(hostLink, { t: 'chat', text });
    else game.events.emit('chat:message', { name: me.name, color: me.color, text });
  });

  // heartbeat on a timer (not rAF) so it keeps running while a tab is in the background
  setInterval(() => {
    if (role === 'offline' && !peer) return;
    const t = now();
    pingAcc += 1000;
    const doPing = pingAcc >= PING_MS;
    if (doPing) pingAcc = 0;
    if (role === 'host') {
      for (const l of [...links.values()]) {
        if (l.dropped) continue;
        const limit = l.welcomed ? TIMEOUT_MS : TIMEOUT_MS * 1.5;
        if (t - l.lastRecv > limit) { dropLink(l, 'timed out'); continue; }
        if (doPing && l.welcomed) send(l, { t: 'ping', ts: t });
      }
      if (doPing && welcomedCount()) {
        // refresh the list (carries pings) only when something visibly changed, or every 10 s
        const key = players.map((p) => `${p.id}:${Math.round((p.ping | 0) / 10)}`).join(',');
        if (key !== lastPingKey || t - lastPingBroadcast > 10000) { lastPingKey = key; lastPingBroadcast = t; broadcastPlayers(); }
      }
    } else if (role === 'client' && hostLink && welcomed) {
      if (t - hostLink.lastRecv > TIMEOUT_MS) { hostLost('The connection to the host timed out.'); return; }
      if (doPing) send(hostLink, { t: 'ping', ts: t });
    }
  }, 1000);

  window.addEventListener('beforeunload', () => {
    if (role === 'offline' && !peer) return;
    try { leave(); } catch {}
  });

  // ================================================================ presence (cursors)
  let mouseX = 0, mouseY = 0, mouseIn = false;
  let cursorAcc = 0, lastCursorKey = '';
  window.addEventListener('pointermove', (e) => { mouseX = e.clientX; mouseY = e.clientY; mouseIn = true; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouseIn = false; });
  window.addEventListener('blur', () => { mouseIn = false; });

  function sanitizeCursor(m) {
    const ok = Number.isFinite(m.x) && Number.isFinite(m.y);
    return { x: ok ? Math.round(m.x) : null, y: ok ? Math.round(m.y) : null, tool: typeof m.tool === 'string' ? m.tool.slice(0, 24) : null };
  }

  function localCursor() {
    const r = game.renderer;
    let x = null, y = null;
    if (mouseIn && r) {
      let tile = null;
      try {
        if (typeof r.screenToTile === 'function') tile = r.screenToTile(mouseX, mouseY);
        else if (typeof r.screenToGround === 'function') {
          const g = r.screenToGround(mouseX, mouseY);
          if (g) tile = { x: Math.floor(g.x), y: Math.floor(g.z) };
        }
      } catch { tile = null; }
      if (tile && Number.isFinite(tile.x) && Number.isFinite(tile.y)) { x = Math.floor(tile.x); y = Math.floor(tile.y); }
    }
    const tool = game.tools?.current?.tool ?? null;
    return { x, y, tool: typeof tool === 'string' ? tool : null };
  }

  const cursors = new Map(); // playerId → {group, ring, marker, tag, x, z, tx, tz, visible, phase}
  let tagLayer = null;
  let ringGeo = null, markerGeo = null;

  function ensureTagLayer() {
    if (tagLayer && tagLayer.isConnected) return tagLayer;
    tagLayer = document.createElement('div');
    tagLayer.id = 'net-presence';
    tagLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4;';
    (document.getElementById('ui') || document.body).appendChild(tagLayer);
    return tagLayer;
  }

  function makeCursor(id, name, color) {
    if (!ringGeo) {
      ringGeo = new THREE.RingGeometry(0.36, 0.5, 32); ringGeo.rotateX(-Math.PI / 2);
      markerGeo = new THREE.ConeGeometry(0.16, 0.38, 4); markerGeo.rotateX(Math.PI); // point down
    }
    const col = new THREE.Color(color);
    const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const markMat = new THREE.MeshBasicMaterial({ color: col });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.05; ring.renderOrder = 20;
    const marker = new THREE.Mesh(markerGeo, markMat);
    marker.position.y = 1.9;
    const group = new THREE.Group();
    group.name = 'remote-cursor-' + id;
    group.add(ring, marker);
    group.visible = false;
    const tag = document.createElement('div');
    tag.style.cssText = 'position:absolute;left:0;top:0;display:none;white-space:nowrap;font:600 12px Inter,system-ui,sans-serif;' +
      'color:#fff;background:rgba(12,16,22,.78);padding:2px 7px;border-radius:4px;border-left:3px solid ' + color + ';' +
      'box-shadow:0 1px 4px rgba(0,0,0,.35);will-change:transform;';
    ensureTagLayer().appendChild(tag);
    const cur = { id, name, color, group, ring, marker, ringMat, markMat, tag, x: 0, z: 0, tx: 0, tz: 0, visible: false, fresh: true, tool: null, phase: Math.random() * 6 };
    cursors.set(id, cur);
    return cur;
  }

  function setCursor(id, name, color, c) {
    let cur = cursors.get(id);
    if (cur && cur.color !== color) { removeCursor(id); cur = null; }
    if (!cur) cur = makeCursor(id, name, color);
    cur.name = name;
    cur.tool = c.tool;
    cur.tag.textContent = c.tool && c.tool !== 'select' ? `${name} · ${c.tool}` : name;
    if (c.x == null) { cur.visible = false; return; }
    cur.tx = c.x + 0.5; cur.tz = c.y + 0.5;
    if (!cur.visible || cur.fresh) { cur.x = cur.tx; cur.z = cur.tz; cur.fresh = false; }
    cur.visible = true;
  }

  function removeCursor(id) {
    const cur = cursors.get(id);
    if (!cur) return;
    cur.group.parent?.remove(cur.group);
    cur.ringMat.dispose(); cur.markMat.dispose();
    cur.tag.remove();
    cursors.delete(id);
  }
  function clearCursors() { for (const id of [...cursors.keys()]) removeCursor(id); }

  let time = 0;
  function renderCursors(dt) {
    const r = game.renderer;
    const scene = r && r.scene;
    const k = 1 - Math.exp(-dt * 14);
    for (const cur of cursors.values()) {
      if (scene && cur.group.parent !== scene) scene.add(cur.group); // survive scene rebuilds
      const show = cur.visible && !!game.state;
      cur.group.visible = show;
      if (!show) { cur.tag.style.display = 'none'; continue; }
      cur.x += (cur.tx - cur.x) * k; cur.z += (cur.tz - cur.z) * k;
      cur.group.position.set(cur.x, 0, cur.z);
      cur.marker.position.y = 1.9 + Math.sin(time * 3 + cur.phase) * 0.12;
      cur.marker.rotation.y = time * 1.5 + cur.phase;
      let sp = null;
      if (r && typeof r.projectToScreen === 'function') { try { sp = r.projectToScreen(cur.x, 2.35, cur.z); } catch { sp = null; } }
      if (sp && sp.visible !== false && Number.isFinite(sp.x) && Number.isFinite(sp.y)) {
        cur.tag.style.display = 'block';
        cur.tag.style.transform = `translate(${Math.round(sp.x)}px,${Math.round(sp.y)}px) translate(-50%,-100%)`;
      } else cur.tag.style.display = 'none';
    }
  }

  // ================================================================ per-frame update
  function update(dt) {
    time += dt;
    if (role !== 'offline' && !game.state) { leave(); return; } // back to main menu
    if (role === 'host' && links.size) {
      const clients = welcomedCount();
      if (clients && game.sim && typeof game.sim.netSnapshot === 'function') {
        snapAcc += dt * 1000; fullAcc += dt * 1000;
        if (fullAcc >= FULL_MS) {
          fullAcc = 0; snapAcc = 0;
          let d = null;
          try { d = game.sim.netSnapshot(true); } catch (e) { console.error('[net] netSnapshot(full) failed', e); }
          if (d != null) broadcast({ t: 'simfull', d }, null, true);
        } else if (snapAcc >= SNAP_MS) {
          snapAcc = Math.min(snapAcc - SNAP_MS, SNAP_MS);
          let d = null;
          try { d = game.sim.netSnapshot(false); } catch (e) { console.error('[net] netSnapshot failed', e); }
          if (d != null) broadcast({ t: 'snap', d }, null, true);
        }
      }
    }
    if ((role === 'host' && welcomedCount()) || (role === 'client' && welcomed)) {
      cursorAcc += dt;
      if (cursorAcc >= CURSOR_S) {
        cursorAcc = 0;
        const c = localCursor();
        const key = `${c.x},${c.y},${c.tool}`;
        if (key !== lastCursorKey) {
          lastCursorKey = key;
          if (role === 'host') broadcast({ t: 'cursor', id: game.localPlayer.id, ...c });
          else send(hostLink, { t: 'cursor', ...c });
        }
      }
    } else lastCursorKey = '';
    if (cursors.size) renderCursors(dt);
  }

  game.net = {
    get role() { return role; },
    get status() { return status; },
    get code() { return code; },
    get players() { return publicPlayers(); },
    get localId() { return game.localPlayer.id; },
    maxPlayers: MAX_PLAYERS,
    host, join, leave, kick, sendCommand, update,
  };
}
