// Hand-drawn inline SVG icons (24x24, stroke = currentColor).
const P = {
  select: '<path d="M5 3l14 7.5-6.2 1.6L10 18.5z"/><path d="M13 12.5l5 5"/>',
  floor: '<path d="M3 9l9-5 9 5-9 5z"/><path d="M3 9v6l9 5 9-5V9"/><path d="M7.5 11.5l9-5M7.5 6.5l9 5"/>',
  wall: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19"/>',
  zone: '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.4"/><path d="M8 16l8-8M8 11l3-3M13 16l3-3"/>',
  object: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
  demolish: '<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7L3.5 14.5a2 2 0 000 2.8l3.2 3.2a2 2 0 002.8 0L17 13"/><path d="M15 18h6M18 15v6" transform="rotate(45 18 18)"/>',
  land: '<path d="M3 20l5-9 4 5 3-4 6 8z"/><path d="M14 4v6"/><path d="M14 4h5l-1.5 1.5L19 7h-5"/>',
  flights: '<path d="M21 15.5v-1.8l-7.5-4.7V4a1.5 1.5 0 00-3 0v5L3 13.7v1.8l7.5-2.3v4.5l-2 1.5V21l3.5-1 3.5 1v-1.8l-2-1.5v-4.5z"/>',
  contracts: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 14.5h7M9 18h4"/>',
  staff: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c3 0 5 2 5 5"/>',
  finance: '<path d="M4 20V10M10 20V5M16 20v-7M22 20H2"/>',
  upgrades: '<path d="M12 3l3 3h-2v5h-2V6H9z"/><path d="M5 21v-6l7-4 7 4v6"/><path d="M9 21v-4h6v4"/>',
  status: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  objectives: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 9l1.6 1.6L12.5 7.7M8 15l1.6 1.6 2.9-2.9M14.5 9.5H17M14.5 15.5H17"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 015 .9c0 1.8-2.5 2.2-2.5 4"/><circle cx="12" cy="17.3" r=".6" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0014.5 4h-9A1.5 1.5 0 004 5.5v9A1.5 1.5 0 005.5 16H8"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><path d="M15.5 4.8a3.2 3.2 0 010 6.4M18 14.4c1.8.8 3 2.8 3 5.6"/>',
  star: '<path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="currentColor" stroke="none"/>',
  plane: '<path d="M21 15.5v-1.8l-7.5-4.7V4a1.5 1.5 0 00-3 0v5L3 13.7v1.8l7.5-2.3v4.5l-2 1.5V21l3.5-1 3.5 1v-1.8l-2-1.5v-4.5z" fill="currentColor" stroke="none"/>',
  arrival: '<path d="M3 20h18"/><path d="M4.5 9.5l2-.8 2.3 2.2 4-1.6L9 4l2.2-.9 6.3 4.5 3.2-1.3a1.6 1.6 0 011.2 3L6.8 15.3 3 11z"/>',
  departure: '<path d="M3 20h18"/><path d="M3.5 13.5l1.8-1 2.6 1.4 3.6-2.2L7 8l2-1.1 6.8 2.8 2.9-1.8a1.6 1.6 0 011.7 2.7L7 17.6 2.8 15z"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  rotate: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 3.5L22 20H2z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.4" r=".6" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>',
  good: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.3l2.8 2.8 5.6-5.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  load: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 16v-6M9 13l3 3 3-3"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5.5 9.5V20h13V9.5"/>',
  exit: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  paint: '<path d="M4 15.5l7.5-7.5 4.5 4.5L8.5 20H4z"/><path d="M13 6.5l2.2-2.2a1.5 1.5 0 012.1 0l2.4 2.4a1.5 1.5 0 010 2.1l-2.2 2.2"/>',
  eraser: '<path d="M8 20l-4.5-4.5a1.5 1.5 0 010-2.1L13 4l7 7-9 9z"/><path d="M8.5 8.5l7 7M8 20h12"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  person: '<circle cx="12" cy="6.5" r="3"/><path d="M7.5 21v-6.5a4.5 4.5 0 019 0V21"/>',
  bag: '<rect x="5" y="7" width="14" height="13" rx="2"/><path d="M9 7V4.5h6V7M9 20v1.5M15 20v1.5"/>',
  signal: '<path d="M4 20v-3M9 20v-7M14 20V9M19 20V4"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5V5M12 19v3.5M1.5 12H5M19 12h3.5"/>',
  tower: '<path d="M9 21l1-10h4l1 10"/><path d="M7 7h10l-1.5 4h-7z"/><path d="M12 3v4M8 21h8"/>',
  gamepad: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9" fill="currentColor"/><circle cx="17.8" cy="13.7" r=".9" fill="currentColor"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h1M9.5 10h1M13 10h1M16.5 10h1M6 14h12"/>',
  wifi: '<path d="M2.5 9a14 14 0 0119 0M5.5 12.3a9.5 9.5 0 0113 0M8.6 15.5a5 5 0 016.8 0"/><circle cx="12" cy="18.6" r="1" fill="currentColor"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  gift: '<rect x="3.5" y="9" width="17" height="11" rx="1"/><path d="M2.5 9h19M12 9v11M12 9c-1.5-4-6-4.5-6-2s4 2 6 2c2 0 6 .5 6-2s-4.5-2-6 2"/>',
};

// Filled pictograms in the style of airport wayfinding signs (solid shapes, currentColor).
const PICTO = {
  plane: '<path d="M21 15.5v-1.8l-7.5-4.7V4a1.5 1.5 0 00-3 0v5L3 13.7v1.8l7.5-2.3v4.5l-2 1.5V21l3.5-1 3.5 1v-1.8l-2-1.5v-4.5z"/>',
  suitcase: '<path fill-rule="evenodd" d="M9 6.5V4.4C9 3.6 9.6 3 10.4 3h3.2c.8 0 1.4.6 1.4 1.4v2.1h3.5c1.1 0 2 .9 2 2V18c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2V8.5c0-1.1.9-2 2-2zm1.6 0h2.8V4.6h-2.8zM7.5 8.5v11h1.6v-11zm7.4 0v11h1.6v-11z"/><rect x="6" y="20" width="2.4" height="1.6" rx=".6"/><rect x="15.6" y="20" width="2.4" height="1.6" rx=".6"/>',
  toilet: '<circle cx="7" cy="4.2" r="2"/><path d="M4.6 7.2h4.8c.5 0 .9.4.9.9V14H9v7H7.6v-6.2h-1.2V21H5v-7H3.7V8.1c0-.5.4-.9.9-.9z"/><rect x="11.5" y="3" width="1" height="18"/><circle cx="17" cy="4.2" r="2"/><path d="M15.6 7.2h2.8c.4 0 .8.3.9.7l1.9 7.1h-2.3V21h-1.4v-5.8h-1V21h-1.4v-6h-2.3l1.9-7.1c.1-.4.5-.7.9-.7z"/>',
  shield: '<path fill-rule="evenodd" d="M12 2l8 3v6.2c0 5-3.4 9-8 10.8-4.6-1.8-8-5.8-8-10.8V5zm-1 13.6l5.8-5.8-1.3-1.3-4.5 4.5-2.2-2.2-1.3 1.3z"/>',
  coffee: '<path d="M4 8.5h12.5V14a5 5 0 01-5 5H9a5 5 0 01-5-5z"/><path d="M16.5 9.8H18a3 3 0 010 6h-1.6v-1.7H18a1.3 1.3 0 000-2.6h-1.5z"/><rect x="3" y="19.6" width="15" height="1.8" rx=".9"/><path d="M8 2.5c1 1 1 2 0 3s-1 2 0 2.5h-1.4c-1-.8-1-1.9 0-2.9s1-1.8 0-2.6zm4 0c1 1 1 2 0 3s-1 2 0 2.5h-1.4c-1-.8-1-1.9 0-2.9s1-1.8 0-2.6z"/>',
  wrench: '<path d="M21.2 6.6a5.2 5.2 0 01-6.9 4.9l-8 8a2.1 2.1 0 01-3-3l8-8A5.2 5.2 0 0117.4 2.8l-3.2 3.2.7 2.9 2.9.7z"/>',
  gate: '<path fill-rule="evenodd" d="M3 3h10v18H3zm1.8 1.8v14.4h6.4V4.8z"/><circle cx="9.2" cy="12" r=".9"/><path d="M14 11h4.6V8.2L22.4 12l-3.8 3.8V13H14z"/>',
  runway: '<path fill-rule="evenodd" d="M9 2h6l3.2 20H5.8zM11.3 4.2v3h1.4v-3zm-.1 5.3v3.6h1.6V9.5zM11 15.4v4.4h2v-4.4z"/>',
  build: '<path fill-rule="evenodd" d="M2 4.5h20v15H2zm1.6 1.6v3h7.2v-3zm8.8 0v3h8V6.1zM3.6 10.7v2.6h3.2v-2.6zm4.8 0v2.6h7.2v-2.6zm8.8 0v2.6h3.2v-2.6zM3.6 14.9v3h7.2v-3zm8.8 0v3h8v-3z"/>',
  rooms: '<path fill-rule="evenodd" d="M3 3h18v18H3zm1.7 1.7v6.4h6.4V4.7zm8.1 0v4.1h6.5V4.7zm0 5.8v8.8h6.5v-8.8zm-8.1 2.3v6.5h6.4v-6.5z"/>',
  seat: '<path d="M6.5 3h3.2c.6 0 1 .4 1 1v8h6.4c1.1 0 1.9.9 1.9 1.9V17H17v4h-1.8v-4H8.6v4H6.8v-4H5.5V4.2c0-.7.5-1.2 1-1.2z"/>',
  demolish: '<rect x="2" y="19.6" width="20" height="1.8"/><path d="M4 18.4V9.2l9.4-5.6 1 1.6-8.6 5.1v8.1z"/><circle cx="15.5" cy="13.4" r="4.2"/><rect x="14.4" y="4.4" width="1.5" height="5.2"/>',
  land: '<path d="M1.5 21.5l6.5-8.3 4 5 3.2-3.4 7.3 6.7z"/><rect x="11" y="2.5" width="1.6" height="11"/><path d="M12.6 3h7.2l-2.2 2.5 2.2 2.6h-7.2z"/>',
  staff: '<path d="M7.6 6.6h8.8l-.9-3.4c-.1-.4-.5-.7-.9-.7H9.4c-.4 0-.8.3-.9.7z"/><circle cx="12" cy="9.4" r="3.4"/><path d="M4.4 21.5c0-4.3 3.4-7.5 7.6-7.5s7.6 3.2 7.6 7.5z"/>',
  finance: '<rect x="3" y="19.6" width="18" height="1.8"/><rect x="4.5" y="12" width="3.4" height="6.6"/><rect x="10.3" y="7" width="3.4" height="11.6"/><rect x="16.1" y="3" width="3.4" height="15.6"/>',
  tower: '<path d="M8.4 22l1.1-9.6h5l1.1 9.6z"/><path d="M5.5 6.5h13l-2.3 4.7H7.8z"/><rect x="11.2" y="2" width="1.6" height="4"/><rect x="4.5" y="5.2" width="15" height="1.6" rx=".5"/>',
  alert: '<path fill-rule="evenodd" d="M12 2.5l10.5 18.5h-21zm-1 6.5v6h2V9zm0 7.6v2h2v-2z"/>',
  select: '<path d="M5 2.5l14 8.2-6.1 1.5 3.7 6.6-2.6 1.5-3.7-6.6L6 18z"/>',
  people: '<circle cx="8" cy="6" r="2.8"/><path d="M3 20.5c0-3.4 2.2-6.2 5-6.2s5 2.8 5 6.2z"/><circle cx="16.5" cy="7.2" r="2.4"/><path d="M14 13.6c.8-.4 1.6-.6 2.5-.6 2.6 0 4.5 2.4 4.5 5.5h-6.3a8 8 0 00-.7-4.9z"/>',
  info: '<path fill-rule="evenodd" d="M12 2a10 10 0 110 20 10 10 0 010-20zm-1.2 8v8h2.4v-8zm0-4v2.4h2.4V6z"/>',
  flag: '<rect x="5" y="2.5" width="1.8" height="19"/><path d="M6.8 3.5h12.4l-2.8 4 2.8 4H6.8z"/>',
  menu: '<rect x="3" y="5" width="18" height="2.2" rx="1"/><rect x="3" y="10.9" width="18" height="2.2" rx="1"/><rect x="3" y="16.8" width="18" height="2.2" rx="1"/>',
  bag: '<path fill-rule="evenodd" d="M9 6.5V4.4C9 3.6 9.6 3 10.4 3h3.2c.8 0 1.4.6 1.4 1.4v2.1h3.5c1.1 0 2 .9 2 2V18c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2V8.5c0-1.1.9-2 2-2zm1.6 0h2.8V4.6h-2.8z"/>',
};

export function picto(name, size = 22, cls = '') {
  return `<svg class="ico picto ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${PICTO[name] || PICTO.info}</svg>`;
}

export function icon(name, size = 18, cls = '') {
  const body = P[name] || P.cube;
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** Returns an element instead of a string. */
export function iconEl(name, size = 18, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = icon(name, size, cls);
  return t.content.firstChild;
}

/** Star rating HTML (0..5, fractional) */
export function starsHTML(stars, size = 14) {
  const s = Math.max(0, Math.min(5, Number(stars) || 0));
  const one = `<svg width="${size}" height="${size}" viewBox="0 0 24 24">${P.star.replace('fill="currentColor" stroke="none"', 'fill="currentColor"')}</svg>`;
  const row = one.repeat(5);
  return `<span class="stars" style="--sz:${size}px" title="${s.toFixed(1)} / 5 stars"><span class="stars-bg">${row}</span><span class="stars-fg" style="width:${(s / 5) * 100}%">${row}</span></span>`;
}

/** Floor tile swatch (iso diamond). */
export function floorSwatch(color, cls, size = 40) {
  const c = color || '#5b7f3a';
  let marks = '';
  if (cls === 'runway') marks = '<path d="M13 22.5l14-7" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 2.5"/>';
  else if (cls === 'taxiway') marks = '<path d="M13 22.5l14-7" stroke="#e8c33a" stroke-width="1.4"/>';
  else if (cls === 'road') marks = '<path d="M13 22.5l14-7" stroke="#e8e8e8" stroke-width="1.1" stroke-dasharray="2.5 2.5"/>';
  else if (cls === 'parking') marks = '<path d="M12 18l8 4M16 16l8 4M20 14l8 4" stroke="#ddd" stroke-width=".9"/>';
  else if (cls === 'interior') marks = '<path d="M13 15l14 7M27 15l-14 7" stroke="rgba(0,0,0,.12)" stroke-width=".8"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40">
    <path d="M20 9l16 8v3l-16 8-16-8v-3z" fill="${c}" style="filter:brightness(.6)"/>
    <path d="M20 9l16 8-16 8-16-8z" fill="${c}" stroke="rgba(255,255,255,.18)" stroke-width=".6"/>${marks}</svg>`;
}

/** Wall swatch (iso wall segment). */
export function wallSwatch(color, kind, size = 40) {
  const c = color || '#999';
  if (kind === 'fence') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" stroke="${c}" stroke-width="1.3">
      <path d="M7 30V12M20 36V18M33 30V12M7 12l13 6 13-6M7 30l13 6 13-6"/><path d="M7 16l13 14M20 22l13-6M7 24l13-6M20 30l13-14" stroke-width=".7"/></svg>`;
  }
  const glass = kind === 'glass' || kind === 'door';
  const door = kind === 'door' ? `<path d="M15 33.5V21.5l10-5v12z" fill="#111a22" opacity=".55"/><path d="M20 31V19" stroke="${c}" stroke-width=".8"/>` : '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40">
    <path d="M6 12l20-10 8 4-20 10z" fill="${c}" style="filter:brightness(1.2)"/>
    <path d="M6 12l8 4v20l-8-4z" fill="${c}" style="filter:brightness(.6)" opacity="${glass ? 0.8 : 1}"/>
    <path d="M14 16l20-10v20l-20 10z" fill="${c}" style="filter:brightness(.88)" opacity="${glass ? 0.6 : 1}"/>${door}
    ${kind === 'solid' && c.toLowerCase().startsWith('#9a') ? '<path d="M14 21l20-10M14 26l20-10M14 31l20-10" stroke="rgba(0,0,0,.22)" stroke-width=".7"/>' : ''}</svg>`;
}

/** Zone swatch (hatched square). */
export function zoneSwatch(color, size = 40) {
  const c = color || '#888';
  const id = 'zh' + c.replace('#', '');
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40">
    <defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="${c}" opacity=".55"/></pattern></defs>
    <path d="M20 8l16 8-16 8-16-8z" fill="${c}" fill-opacity=".22" stroke="${c}" stroke-width="1.4"/>
    <path d="M20 8l16 8-16 8-16-8z" fill="url(#${id})"/></svg>`;
}
