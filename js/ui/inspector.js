// Inspector card (bottom-left) for the current selection ({kind, id} from the `select` event).
import { h, esc, num, arr, fmtMoney, fmtMoneyShort, fmtClock, setHTML, clamp, pretty, safe } from './dom.js';
import { icon, picto } from './icons.js';
import { armButton, barHTML, airlineChip, classBadge } from './widgets.js';
import { OBJECTS, OBJECT_CATEGORIES, STAFF_ROLES, ZONES } from '../core/catalog.js';
import { DEMOLISH_REFUND } from '../core/constants.js';
import { footprint } from '../core/geometry.js';

const KIND_PICTO = { object: 'seat', passenger: 'people', staff: 'staff', aircraft: 'plane', flight: 'plane' };
const ZONE_BY_KEY = Object.fromEntries(ZONES.filter(Boolean).map((z) => [z.key, z]));
const clone = (o) => { try { return structuredClone(o); } catch { return JSON.parse(JSON.stringify(o)); } };

export function createInspector(game, ui, root) {
  const ico = h('span.ins-ico');
  const title = h('div.ins-title');
  const subtitle = h('div.ins-sub');
  const closeBtn = h('button.icon-btn', { title: 'Close (Esc)', html: icon('close', 15), onclick: () => close(true) });
  const focusBtn = h('button.icon-btn', { title: 'Focus camera', html: icon('target', 15), onclick: () => focus() });
  const desc = h('p.ins-desc');
  const stats = h('div.kv.ins-stats');
  const bars = h('div.ins-bars');
  const extra = h('div.ins-extra');
  const actions = h('div.ins-actions');
  const el = h('div.inspector.glass',
    h('div.ins-head', ico, h('div.grow', title, subtitle), focusBtn, closeBtn),
    desc, stats, bars, extra, actions);
  root.appendChild(el);

  let sel = null, acc = 0, extraKey = '', actSig = '';

  function open(p) {
    sel = p;
    extraKey = ''; actSig = '';
    extra.innerHTML = ''; actions.innerHTML = '';
    el.classList.add('on');
    render();
  }
  function close(emit = false) {
    if (!sel) return;
    sel = null;
    el.classList.remove('on');
    if (emit) game.events.emit('select', null);
  }

  function objInfo(obj) {
    const def = OBJECTS[obj.type];
    if (!def) return null;
    const cat = OBJECT_CATEGORIES.find((c) => c.id === def.cat);
    const st = [];
    if (def.staffRole) st.push(['Staff', STAFF_ROLES[def.staffRole]?.name || def.staffRole]);
    if (def.zone) st.push(['Zone', ZONE_BY_KEY[def.zone]?.name || def.zone]);
    if (def.upkeep) st.push(['Upkeep', fmtMoney(def.upkeep) + '/day']);
    st.push(['Size', `${def.size[0]} × ${def.size[1]}`]);
    return { title: def.name, subtitle: cat?.name, stats: st, def };
  }

  function genericFlight(id) {
    const f = arr(game.state?.sim?.flights).find((x) => x && x.id === id);
    if (!f) return null;
    const al = arr(game.state.sim.airlines).find((a) => a && a.id === f.airlineId);
    return {
      title: `Flight ${f.code || f.id}`, subtitle: al?.name || '',
      stats: [['Status', pretty(f.status)], ['Arrival', f.arr != null ? fmtClock(f.arr) : '—'], ['Departure', f.dep != null ? fmtClock(f.dep) : '—'],
        ['Delay', num(f.delay) ? `+${Math.round(f.delay)} min` : 'On time'], ['Passengers', `${num(f.paxBoarded)}/${num(f.paxDep)} boarded`], ['Bags', `${num(f.bagsLoaded)}/${num(f.bagsTotal)} loaded`]],
      bars: f.paxDep ? [['Checked in', num(f.paxCheckedIn) / num(f.paxDep)], ['Boarded', num(f.paxBoarded) / num(f.paxDep)]] : [],
      flight: f,
    };
  }
  function genericStaff(id) {
    const s = arr(game.state?.sim?.staff).find((x) => x && x.id === id);
    if (!s) return null;
    return {
      title: s.name || 'Staff', subtitle: STAFF_ROLES[s.role]?.name || s.role,
      stats: [['State', pretty(s.state || 'idle')], ['Wage', fmtMoney(s.wage ?? STAFF_ROLES[s.role]?.wage) + '/day']],
      bars: [['Energy', num(s.energy, 100) / 100]],
      actions: [{ label: 'Fire', cmd: { type: 'fireStaff', id: s.id }, danger: true }],
    };
  }

  function getInfo() {
    if (!sel || !game.state) return null;
    let info = null;
    try { info = game.sim?.inspect?.(sel) || null; } catch (e) { console.warn('[ui] inspect failed', e); info = null; }
    if (sel.kind === 'object') {
      const obj = game.state.world.objects.get(sel.id);
      if (!obj) return null;
      const base = objInfo(obj);
      if (!base) return info;
      info = info ? { ...base, ...info, stats: [...arr(info.stats), ...(info.stats?.length ? [] : base.stats)], def: base.def, obj } : { ...base, obj };
    } else if (!info) {
      if (sel.kind === 'flight') info = genericFlight(sel.id);
      else if (sel.kind === 'staff') info = genericStaff(sel.id);
    }
    return info;
  }

  function render() {
    const info = getInfo();
    if (!info) {
      if (sel?.kind === 'object' || !game.state) { close(); return; }
      // Agents may vanish (passenger left): show a muted placeholder briefly, then close.
      setHTML(title, 'Nothing selected'); setHTML(stats, ''); setHTML(bars, '');
      if (!sel._gone) sel._gone = performance.now();
      if (performance.now() - sel._gone > 1500) close();
      return;
    }
    ico.innerHTML = picto(KIND_PICTO[sel.kind] || 'info', 18);
    el.dataset.kind = sel.kind;
    title.textContent = info.title || pretty(sel.kind);
    subtitle.textContent = info.subtitle || '';
    const d = info.def?.desc || '';
    desc.textContent = d; desc.style.display = d ? '' : 'none';
    setHTML(stats, arr(info.stats).slice(0, 6).map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join(''));
    setHTML(bars, arr(info.bars).slice(0, 2).map(([k, v]) => barHTML(k, clamp(num(v), 0, 1) * 100, { small: true })).join(''));
    renderExtra(info);
    renderActions(info);
  }

  // Extra controls built once per selection (so selects/inputs keep focus while refreshing).
  function renderExtra(info) {
    const def = info.def, obj = info.obj;
    const key = `${sel.kind}:${sel.id}`;
    if (extraKey === key) { syncExtra(info); return; }
    extraKey = key;
    extra.innerHTML = '';
    if (obj && def?.fn === 'stand') {
      const inp = h('input.input.sm', { type: 'text', maxLength: 12, placeholder: 'e.g. A1', value: obj.data?.name || '' });
      inp.addEventListener('change', () => game.dispatch({ type: 'setObjectData', id: obj.id, key: 'name', value: inp.value.trim() || null }));
      extra.appendChild(h('label.ins-field', h('span', 'Stand name'), inp));
      extra._name = inp;
    }
    if (obj && (def?.fn === 'gate' || def?.fn === 'jetbridge')) {
      const sel_ = h('select.input.sm');
      sel_.addEventListener('change', () => game.dispatch({ type: 'setObjectData', id: obj.id, key: 'standId', value: sel_.value ? Number(sel_.value) : null }));
      extra.appendChild(h('label.ins-field', h('span', 'Linked stand'), sel_));
      extra._stand = sel_;
      fillStands(sel_, obj.data?.standId);
    }
    if (sel.kind === 'flight') {
      const f = info.flight || arr(game.state?.sim?.flights).find((x) => x && x.id === sel.id);
      const hasAssign = arr(info.actions).some((a) => a?.cmd?.type === 'assignStand');
      if (f && !hasAssign && !['departed', 'cancelled', 'pushback', 'taxiOut', 'takeoff'].includes(f.status)) {
        const sel_ = h('select.input.sm');
        sel_.addEventListener('change', () => { if (sel_.value) game.dispatch({ type: 'assignStand', flightId: f.id, standId: Number(sel_.value) }); });
        extra.appendChild(h('label.ins-field', h('span', 'Stand'), sel_));
        extra._fstand = sel_;
        fillStands(sel_, f.standId, f.aircraftClass);
      }
      if (f) {
        const al = arr(game.state.sim.airlines).find((a) => a && a.id === f.airlineId);
        extra.insertBefore(h('div.ins-chips', { html: airlineChip(al) + classBadge(f.aircraftClass, true) }), extra.firstChild);
      }
    }
    syncExtra(info);
  }
  function syncExtra(info) {
    const obj = info.obj;
    if (extra._name && document.activeElement !== extra._name && obj) extra._name.value = obj.data?.name || '';
    if (extra._stand && document.activeElement !== extra._stand && obj) fillStands(extra._stand, obj.data?.standId);
    if (extra._fstand && document.activeElement !== extra._fstand) {
      const f = info.flight || arr(game.state?.sim?.flights).find((x) => x && x.id === sel.id);
      if (f) fillStands(extra._fstand, f.standId, f.aircraftClass);
    }
  }
  function fillStands(select, current, cls = null) {
    const order = { S: 0, M: 1, L: 2 };
    const stands = [...(game.state?.world?.objects?.values?.() || [])].filter((o) => OBJECTS[o.type]?.fn === 'stand');
    const opts = [['', current == null ? '— none —' : '— unlink —']].concat(stands.map((s) => {
      const d = OBJECTS[s.type];
      const fits = !cls || order[d.aircraftClass] >= order[cls];
      return [String(s.id), `${s.data?.name || 'Stand ' + s.id} · ${d.aircraftClass}${fits ? '' : ' (too small)'}`];
    }));
    const sig = JSON.stringify(opts) + '|' + current;
    if (select._sig === sig) return;
    select._sig = sig;
    select.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    select.value = current != null ? String(current) : '';
  }

  function renderActions(info) {
    const list = arr(info.actions).filter((a) => a && a.cmd);
    const obj = info.obj;
    const sig = JSON.stringify(list.map((a) => [a.label, a.cmd, a.danger])) + (obj ? '|o' + obj.id : '');
    if (sig === actSig) return;
    actSig = sig;
    actions.innerHTML = '';
    for (const a of list) {
      const run = () => { game.dispatch(clone(a.cmd)); acc = 0.4; };
      actions.appendChild(a.danger ? armButton(a.label, 'Confirm?', run, 'btn.danger.sm') : h('button.btn.sm', { onclick: run }, a.label));
    }
    if (obj && !list.some((a) => a.cmd?.type === 'removeObject')) {
      const refund = Math.round((OBJECTS[obj.type]?.cost || 0) * DEMOLISH_REFUND);
      actions.appendChild(h('div.grow'));
      actions.appendChild(armButton(`Demolish · +${fmtMoneyShort(refund)}`, 'Click to confirm', () => { game.dispatch({ type: 'removeObject', id: obj.id }); }, 'btn.danger.sm'));
    }
    actions.style.display = actions.childElementCount ? '' : 'none';
  }

  function focus() {
    if (!sel || !game.state) return;
    let x = null, z = null;
    if (sel.kind === 'object') {
      const o = game.state.world.objects.get(sel.id);
      if (o && OBJECTS[o.type]) { const [fw, fh] = footprint(OBJECTS[o.type], o.rot); x = o.x + fw / 2; z = o.y + fh / 2; }
    } else if (sel.kind === 'flight') {
      const f = arr(game.state.sim?.flights).find((q) => q && q.id === sel.id);
      const st = f?.standId != null ? game.state.world.objects.get(f.standId) : null;
      if (st && OBJECTS[st.type]) { const [fw, fh] = footprint(OBJECTS[st.type], st.rot); x = st.x + fw / 2; z = st.y + fh / 2; }
    }
    const info = safe(() => game.sim?.inspect?.(sel), null);
    if (x == null && info && typeof info.x === 'number') { x = info.x; z = info.z ?? info.y; }
    if (x != null) { try { game.renderer?.focusOn?.(x, z); } catch (e) { console.warn(e); } }
    else ui.toast('Location unknown', 'info');
  }

  game.events.on('select', (p) => { if (p && p.kind != null && p.id != null) open(p); else close(); });
  game.events.on('object:removed', (o) => { if (sel?.kind === 'object' && o && o.id === sel.id) close(); });
  game.events.on('state:loaded', () => close());

  return {
    el,
    update(dt) { if (!sel) return; acc += dt; if (acc < 0.5) return; acc = 0; render(); },
    isOpen: () => !!sel,
    close: (emit = true) => close(emit),
  };
}
