// Bottom build dock: 6 pictogram groups (Build, Rooms, Objects, Airside, Demolish, Land).
// Clicking a group opens ONE row of items. Costs/descriptions appear on hover only.
import { h, esc, fmtMoney, fmtMoneyShort, num, pretty } from './dom.js';
import { icon, picto, floorSwatch, wallSwatch, zoneSwatch } from './icons.js';
import { FLOORS, WALLS, ZONES, OBJECT_CATEGORIES, OBJECT_LIST, OBJECTS, UPGRADES, STAFF_ROLES } from '../core/catalog.js';
import { plotPrice } from '../core/commands.js';
import { requestThumb, getThumb } from './thumbs.js';

const UPG = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
const ZONE_BY_KEY = Object.fromEntries(ZONES.filter(Boolean).map((z) => [z.key, z]));
const AIRSIDE_FLOORS = new Set(['runway', 'taxiway', 'apron']);
const OBJ_CATS = OBJECT_CATEGORIES.filter((c) => c.id !== 'airside');

const GROUPS = [
  { id: 'build', label: 'Build', picto: 'build', hint: 'Floors & walls' },
  { id: 'rooms', label: 'Rooms', picto: 'rooms', hint: 'Zones' },
  { id: 'objects', label: 'Objects', picto: 'seat', hint: 'Furniture & facilities' },
  { id: 'airside', label: 'Airside', picto: 'runway', hint: 'Runway, stands, tower' },
  { id: 'demolish', label: 'Demolish', picto: 'demolish', hint: 'Remove things' },
  { id: 'land', label: 'Land', picto: 'land', hint: 'Buy plots' },
];
const CAT_PICTO = { terminal: 'suitcase', gates: 'gate', facilities: 'toilet', commerce: 'coffee', baggage: 'bag', landside: 'flag', decor: 'info', airside: 'tower' };
const PLACE_ON = { interior: 'Terminal floor', exterior: 'Pavement', apron: 'Apron', ground: 'Ground', any: 'Anywhere' };
const PASS = { none: 'Blocks everyone', all: 'Everyone passes', staff: 'Staff only' };
const LAYERS = [['objects', 'Objects'], ['walls', 'Walls'], ['floors', 'Floors'], ['zones', 'Zones']];

/** Which group a (tool, arg) belongs to. */
function groupOf(tool, arg) {
  if (tool === 'floor') return AIRSIDE_FLOORS.has(FLOORS[arg]?.cls) ? 'airside' : 'build';
  if (tool === 'wall') return 'build';
  if (tool === 'zone') return 'rooms';
  if (tool === 'object') return OBJECTS[arg]?.cat === 'airside' ? 'airside' : 'objects';
  if (tool === 'demolish') return 'demolish';
  if (tool === 'plot') return 'land';
  return null;
}

export function createBuildBar(game, ui, root) {
  const tools = () => game.tools;
  let group = null; // open group id or null (= select tool)
  let objCat = OBJ_CATS[0].id;
  let current = { tool: 'select', arg: null };
  let demolishLayers = ['objects', 'walls'];
  let hidden = false;

  // ------------------------------------------------------------ DOM
  const dock = h('div.bd-dock');
  for (const g of GROUPS) {
    dock.appendChild(h('button.bd-btn', { dataset: { g: g.id }, title: g.hint, onclick: () => clickGroup(g.id) },
      h('span.bd-ico', { html: picto(g.picto, 26) }), h('span.bd-label', g.label)));
  }
  const sub = h('div.bd-sub');
  const items = h('div.bd-items');
  const scroll = h('div.bd-scroll', items);
  const info = h('div.bd-info');
  const row = h('div.bd-row', sub, scroll, info);
  const el = h('div.buildbar', row, dock);
  const showBtn = h('button.bb-show', { onclick: () => toggle(true) }, h('span', { html: picto('build', 16) }), 'Build', h('kbd', 'B'));
  const card = h('div.hovercard');
  root.append(el, showBtn, card);

  scroll.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroll.scrollWidth > scroll.clientWidth) { scroll.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  // ------------------------------------------------------------ items
  const floorItem = (f) => ({ tool: 'floor', arg: f.id, name: f.name, cost: f.cost, unit: ' / tile', swatch: floorSwatch(f.color, f.cls), def: f, kind: 'floor' });
  const objItem = (o) => ({ tool: 'object', arg: o.id, name: o.name, cost: o.cost, thumb: o.model, def: o, kind: 'object', unlock: o.unlock });
  const eraser = (tool, name, desc) => ({ tool, arg: 0, name, cost: null, swatch: `<span class="sw-ico">${icon('eraser', 26)}</span>`, kind: 'remove', desc });

  function itemsFor(g) {
    const L = [];
    if (g === 'build') {
      L.push({ sep: 'Floors' });
      for (const f of FLOORS) if (f && !AIRSIDE_FLOORS.has(f.cls)) L.push(floorItem(f));
      L.push(eraser('floor', 'Remove Floor', 'Removes floor tiles (50% refund). Objects on top must be removed first.'));
      L.push({ sep: 'Walls' });
      for (const w of WALLS) if (w) L.push({ tool: 'wall', arg: w.id, name: w.name, cost: w.cost, unit: ' / tile', swatch: wallSwatch(w.color, w.kind), def: w, kind: 'wall' });
      L.push(eraser('wall', 'Remove Walls', 'Removes walls, doors and fences (50% refund).'));
    } else if (g === 'rooms') {
      for (const z of ZONES) if (z) L.push({ tool: 'zone', arg: z.id, name: z.name, cost: 0, swatch: zoneSwatch(z.color), def: z, kind: 'zone' });
      L.push(eraser('zone', 'Clear Zone', 'Removes zone paint. Zones are free.'));
    } else if (g === 'objects') {
      for (const o of OBJECT_LIST) if (o.cat === objCat) L.push(objItem(o));
    } else if (g === 'airside') {
      L.push({ sep: 'Paving' });
      for (const f of FLOORS) if (f && AIRSIDE_FLOORS.has(f.cls)) L.push(floorItem(f));
      L.push({ sep: 'Facilities' });
      for (const o of OBJECT_LIST) if (o.cat === 'airside') L.push(objItem(o));
    }
    return L;
  }

  function renderSub() {
    sub.innerHTML = '';
    if (group === 'objects') {
      for (const c of OBJ_CATS) {
        sub.appendChild(h('button.bd-chip' + (c.id === objCat ? '.on' : ''), { dataset: { cat: c.id }, onclick: () => { objCat = c.id; renderRow(); } },
          h('span', { html: picto(CAT_PICTO[c.id] || 'info', 14) }), c.name));
      }
    } else if (group === 'demolish') {
      sub.appendChild(h('span.bd-sub-label', 'Remove:'));
      for (const [k, label] of LAYERS) {
        sub.appendChild(h('button.bd-chip.toggle' + (demolishLayers.includes(k) ? '.on' : ''), { dataset: { layer: k }, onclick: () => toggleLayer(k) },
          h('span.bd-check', { html: icon('check', 12) }), label));
      }
    }
    sub.style.display = sub.childElementCount ? '' : 'none';
  }

  function renderRow() {
    row.dataset.g = group || '';
    renderSub();
    items.innerHTML = '';
    info.innerHTML = '';
    if (group === 'demolish') {
      info.innerHTML = `<div class="bd-info-text"><b>Drag a rectangle to demolish.</b><span>You get 50% of the build cost back.</span></div>`;
    } else if (group === 'land') {
      info.innerHTML = `<span class="bd-info-ico">${picto('land', 22)}</span><div class="bd-info-text"><b>Click a highlighted plot next to your land to buy it.</b>
        <span>Next plot <em class="money">${fmtMoney(safePlotPrice())}</em> · price rises with every purchase · road gateways on new plots connect automatically.</span></div>`;
    }
    const list = itemsFor(group);
    for (const it of list) items.appendChild(it.sep ? h('div.bd-sep', h('span', it.sep)) : itemEl(it));
    scroll.style.display = list.length ? '' : 'none';
    info.style.display = info.innerHTML ? '' : 'none';
    refreshItems();
    if (group === 'objects' || group === 'airside') {
      for (const it of list) if (it.thumb) requestThumb(it.thumb, null, true);
      for (const o of OBJECT_LIST) requestThumb(o.model, null, false);
    }
  }
  function safePlotPrice() { try { return game.state ? plotPrice(game.state.world) : 0; } catch { return 0; } }

  function itemEl(it) {
    const vis = h('div.bd-vis');
    if (it.thumb) {
      const url = getThumb(it.thumb);
      if (url) vis.appendChild(h('img', { src: url, alt: '', draggable: false }));
      else {
        vis.classList.add('loading');
        vis.innerHTML = `<span class="sw-ico">${picto(CAT_PICTO[it.def.cat] || 'info', 24)}</span>`;
        requestThumb(it.thumb, (u) => { vis.classList.remove('loading'); if (u) { vis.innerHTML = ''; vis.appendChild(h('img', { src: u, alt: '', draggable: false })); } });
      }
    } else vis.innerHTML = it.swatch || '';
    const b = h('button.bd-item' + (it.kind === 'remove' ? '.remove' : ''), {}, vis, h('span.bd-name', it.name), h('span.bd-lock', { html: icon('lock', 11) }));
    b._it = it;
    b.addEventListener('click', () => activate(it));
    b.addEventListener('mouseenter', () => showCard(it, b));
    b.addEventListener('mouseleave', hideCard);
    return b;
  }

  const isLocked = (it) => !!(it.unlock && !game.state?.sim?.unlocks?.[it.unlock]);
  const sameArg = (a, b) => a === b || (a != null && b != null && String(a) === String(b));

  function refreshItems() {
    const money = game.money;
    for (const b of items.children) {
      const it = b._it; if (!it) continue;
      const locked = isLocked(it);
      b.classList.toggle('locked', locked);
      b.classList.toggle('poor', !locked && num(it.cost) > money);
      b.classList.toggle('on', current.tool === it.tool && sameArg(current.arg, it.arg));
    }
    for (const t of dock.children) t.classList.toggle('on', t.dataset.g === group);
    el.classList.toggle('open', !!group);
  }

  // ------------------------------------------------------------ actions
  function setTool(tool, arg) {
    try { tools()?.setTool?.(tool, arg); } catch (e) { console.error('[ui] setTool failed', e); }
    current = { tool, arg };
    refreshItems();
  }

  function activate(it) {
    if (!game.state) return;
    if (isLocked(it)) {
      const u = UPG[it.unlock];
      ui.toast(`${it.name} needs the "${u?.name || it.unlock}" upgrade`, 'warn');
      ui.panels.open('upgrades');
      return;
    }
    setTool(it.tool, it.arg);
  }

  function clickGroup(id) {
    if (!game.state) return;
    if (group === id) { closeGroup(); return; }
    openGroup(id);
  }
  function openGroup(id) {
    group = id;
    if (id === 'demolish') setTool('demolish', [...demolishLayers]);
    else if (id === 'land') setTool('plot');
    else if (current.tool !== 'select' && groupOf(current.tool, current.arg) !== id) setTool('select');
    renderRow();
    hideCard();
  }
  function closeGroup() {
    group = null;
    if (current.tool !== 'select') setTool('select');
    renderRow();
    hideCard();
  }

  function toggleLayer(k) {
    const i = demolishLayers.indexOf(k);
    if (i >= 0) { if (demolishLayers.length > 1) demolishLayers.splice(i, 1); } else demolishLayers.push(k);
    for (const c of sub.querySelectorAll('[data-layer]')) c.classList.toggle('on', demolishLayers.includes(c.dataset.layer));
    setTool('demolish', [...demolishLayers]);
  }

  function toggle(v = hidden) {
    hidden = !v;
    el.classList.toggle('hidden', hidden);
    showBtn.classList.toggle('visible', hidden);
    if (hidden) hideCard();
  }

  // ------------------------------------------------------------ hover card
  function showCard(it, anchor) {
    const rows = [];
    let desc = it.desc || it.def?.desc || '';
    let subt = '';
    const d = it.def;
    if (it.kind === 'floor') {
      subt = pretty(d.cls) + ' floor';
      if (d.comfort) rows.push(['Comfort', '+' + d.comfort]);
      rows.push(['Use', 'Drag to paint an area']);
    } else if (it.kind === 'wall') {
      subt = pretty(d.kind);
      rows.push(['Passage', PASS[d.pass] || d.pass]);
      desc = desc || ({ solid: 'Solid wall. Drag to draw a line.', glass: 'Glazed wall that lets light through.', door: 'Doorway in a wall line.', fence: 'Airside perimeter fence.' })[d.kind] || '';
    } else if (it.kind === 'zone') {
      subt = d.staffOnly ? 'Staff only' : 'Public';
      if (d.requires?.length) rows.push(['Needs', d.requires.map((r) => OBJECTS[r]?.name || r).join(', ')]);
    } else if (it.kind === 'object') {
      subt = OBJECT_CATEGORIES.find((c) => c.id === d.cat)?.name || '';
      rows.push(['Size', `${d.size[0]} × ${d.size[1]}`]);
      rows.push(['Place on', PLACE_ON[d.placeOn] || d.placeOn]);
      if (d.zone) rows.push(['Room', ZONE_BY_KEY[d.zone]?.name || d.zone]);
      if (d.staffRole) rows.push(['Staff', STAFF_ROLES[d.staffRole]?.name || d.staffRole]);
      if (d.upkeep) rows.push(['Upkeep', fmtMoney(d.upkeep) + ' / day']);
    }
    const locked = isLocked(it);
    const u = locked ? UPG[it.unlock] : null;
    const poor = !locked && num(it.cost) > game.money;
    const cost = it.cost == null ? '50% refund' : it.cost === 0 ? 'Free' : fmtMoney(it.cost) + (it.unit || '');
    card.innerHTML = `<div class="hc-head"><div class="hc-title">${esc(it.name)}</div>${subt ? `<div class="hc-sub">${esc(subt)}</div>` : ''}</div>
      <div class="hc-cost ${poor ? 'bad' : ''}">${esc(cost)}</div>
      ${desc ? `<p class="hc-desc">${esc(desc)}</p>` : ''}
      ${rows.length ? `<div class="kv">${rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>` : ''}
      ${locked ? `<div class="hc-lock">${icon('lock', 13)}<span>Needs upgrade <b>${esc(u?.name || it.unlock)}</b>${u ? ` · ${fmtMoneyShort(u.cost)}` : ''}</span></div>` : ''}
      ${poor ? `<div class="hc-poor">${icon('warn', 13)}<span>Not enough money</span></div>` : ''}`;
    card.classList.add('on');
    const zoom = ui.settings.uiScale || 1;
    const r = anchor.getBoundingClientRect();
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let x = (r.left + r.width / 2) / zoom - cw / 2;
    x = Math.max(8, Math.min(window.innerWidth / zoom - cw - 8, x));
    card.style.left = x + 'px';
    card.style.top = (row.getBoundingClientRect().top / zoom - ch - 8) + 'px';
  }
  function hideCard() { card.classList.remove('on'); }

  // ------------------------------------------------------------ events
  game.events.on('tool:changed', (p) => {
    if (!p) return;
    const prev = current;
    current = { tool: p.tool, arg: p.arg };
    if (p.tool === 'select') {
      // A build tool was cancelled (Esc / right-click) -> collapse the row.
      if (prev.tool !== 'select' && group) { group = null; renderRow(); }
      else refreshItems();
      ui.markToolCancel?.();
      return;
    }
    if (p.tool === 'demolish' && Array.isArray(p.arg)) demolishLayers = p.arg.filter((l) => LAYERS.some(([k]) => k === l));
    const g = groupOf(p.tool, p.arg);
    if (p.tool === 'object' && g === 'objects' && OBJECTS[p.arg]?.cat !== objCat) { objCat = OBJECTS[p.arg].cat; if (group === 'objects') renderRow(); }
    if (g && g !== group) { group = g; renderRow(); }
    else refreshItems();
  });

  game.events.on('state:loaded', () => { current = { tool: 'select', arg: null }; group = null; renderRow(); });

  let acc = 0;
  function update(dt) {
    acc += dt;
    if (acc < 0.5) return;
    acc = 0;
    if (group && !hidden) {
      refreshItems();
      if (group === 'land') { const em = info.querySelector('em.money'); if (em) em.textContent = fmtMoney(safePlotPrice()); }
    }
  }

  renderRow();

  return {
    el, update, toggle: () => toggle(hidden), isHidden: () => hidden,
    isTrayOpen: () => !!group,
    closeTray: () => closeGroup(),
    openMode: (id) => openGroup(id),
    currentTool: () => current,
  };
}
