'use strict';
/* memo-lite.js — petit socle pour la page autonome « Pense-Bête » (/Pense-Bete/). Le bureau virtuel n'est PAS chargé dans cette page :
   ce fichier fournit les mêmes outils que app.js (el, btn, ico, toast, dialog…) et ceux de vault.js / media.js dont Pense-Bête a besoin.
   Il n'est jamais chargé dans le bureau (où app.js les définit déjà). */
if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') AbortSignal.timeout = ms => { if (typeof AbortController === 'undefined') return undefined; const c = new AbortController(); setTimeout(() => { try { c.abort(); } catch { /* rien */ } }, ms); return c.signal; };
const TE = new TextEncoder(), TD = new TextDecoder();
const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const uid = () => crypto.randomUUID();
const httpUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : null; } catch { return null; } };
const hue = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
const $ = (s, r = document) => r.querySelector(s);
const ext = n => String(n).split('.').pop().toLowerCase();
const fmtSize = s => (s < 1024 ? s + ' o' : s < 1048576 ? Math.round(s / 1024) + ' Ko' : (s / 1048576).toFixed(1) + ' Mo');
const cmpU = (x, y) => String(x).localeCompare(String(y), (typeof LANG !== 'undefined' && LANG) || 'fr', { sensitivity: 'base', numeric: true });
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag), nt = props.nt;
  for (let [k, v] of Object.entries(props)) {
    if (k === 'nt') continue;
    if (!nt && (k === 'textContent' || k === 'placeholder' || k === 'title' || k === 'aria-label')) v = tr(v);
    if (k === 'style') e.style.cssText = v;
    else if (k === 'list' || k.includes('-') || !(k in e)) e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...kids.flat().filter(x => x != null && x !== false && x !== '').map(x => typeof x === 'string' ? tr(x) : x));
  return e;
};
const opts = (sel, items) => sel.replaceChildren(...items.map(([v, t]) => el('option', { value: v, textContent: t })));
const NS = 'http://www.w3.org/2000/svg';
const IC = {
  phone: 'M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01',
  hearton: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8',
  micoff: 'M1 1l22 22M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V4a3 3 0 0 0-5.9-.6M17 16.9A7 7 0 0 1 5 12v-2M19 10v2a7 7 0 0 1-.1 1.2M12 19v4M8 23h8',
  videooff: 'M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.7 0H14a2 2 0 0 1 2 2v3.3l1 1L23 7v10M1 1l22 22',
  phoneoff: 'M10.7 13.3a16 16 0 0 0 3.5 2.6l1.8-1.8a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3 5.2 2 2 0 0 1 5 3h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1M23 1 1 23',
  chat: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z',
  smile: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  paperclip: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', more: 'M12 12h.01M19 12h.01M5 12h.01', menu: 'M3 6h18M3 12h18M3 18h18',
  tools: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  kaleido: 'M12 2l9 5v10l-9 5-9-5V7zM12 2v20M3 7l18 10M21 7L3 17',
  store: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  cloud: 'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z',
  pc: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 21h8M12 17v4',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  frame: 'M3 3h18v18H3zM7 7h10v10H7z',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  video: 'M23 7l-7 5 7 5zM1 5h15v14H1z',
  play: 'M6 3l14 9-14 9z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  prev: 'M19 20 9 12l10-8zM5 19V5', next: 'M5 4l10 8-10 8zM19 5v14',
  repeat: 'M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  vol: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  x: 'M18 6 6 18M6 6l12 12', min: 'M5 12h14', max: 'M4 4h16v16H4z', plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  edit: 'M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  cloudx: 'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10zM12 11v4M12 17.4v.2',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  up: 'M12 19V5M5 12l7-7 7 7',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.8-3.4L23 10M1 14l4.7 4.4A9 9 0 0 0 20.5 15',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  check: 'M20 6 9 17l-5-5',
  pin: 'M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z',
  pointer: 'M5 3l14 8.5-6.2 1.6L10.5 20z',
  keyboard: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
  note: 'M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9zM15 3v6h6M8 13h8M8 17h5',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  paste: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6v4H9z',
  selall: 'M3 3h18v18H3zM8 12l3 3 5-6',
  minus: 'M5 12h14',
  rotl: 'M1 4v6h6M3.51 15a9 9 0 1 0 2.13-9.36L1 10',
  rotr: 'M23 4v6h-6M20.49 15a9 9 0 1 1-2.12-9.36L23 10',
  full: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3',
  apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  key: 'M21 2l-2 2M11.4 11.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zM11.4 11.6 15.5 7.5M15.5 7.5l3 3L22 7l-3-3',
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  cast: 'M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6M2 12a9 9 0 0 1 8 8M2 16a5 5 0 0 1 4 4M2 20h.01',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  down: 'M6 9l6 6 6-6',
  back: 'M19 12H5M12 19l-7-7 7-7', fwd: 'M5 12h14M12 5l7 7-7 7', home: 'M3 11l9-8 9 8M5 10v10h14V10',
  zin: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M11 8v6M8 11h6', zout: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M8 11h6',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  radio: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14',
  tv: 'M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM17 2l-5 5-5-5',
  monitor: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 21h8M12 17v4',
  recdot: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', stop: 'M6 6h12v12H6z',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3-6.2 3.3 1.2-6.8-5-4.9 6.9-1z',
  brush: 'M18.4 2.6a2 2 0 0 1 2.8 2.8L10 16.6l-4 1 1-4zM5.5 18C4 18 3 19.5 2 22c3 0 6-.5 6-3',
  eraser: 'M20 20H9L3.6 14.6a2 2 0 0 1 0-2.8l8.2-8.2a2 2 0 0 1 2.8 0l5.8 5.8a2 2 0 0 1 0 2.8L12 20M7 11l6 6',
  square: 'M3 3h18v18H3z', circle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13', redo: 'M21 7v6h-6M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13',
  drop: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z', text: 'M4 7V4h16v3M9 20h6M12 4v16'
};

const FILLED = new Set(['hearton', 'play', 'pause', 'prev', 'next', 'recdot', 'stop']);
const ico = (name, size = 20) => {
  const v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  const at = { viewBox: '0 0 24 24', width: size, height: size, fill: FILLED.has(name) ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const k in at) v.setAttribute(k, at[k]);
  p.setAttribute('d', IC[name] || ''); v.append(p);
  return v;
};
const btn = (label, icon, onclick, cls = '', title) =>
  el('button', { type: 'button', className: cls, onclick, title: title || label, 'aria-label': title || label }, icon && ico(icon, 16), label && el('span', { textContent: label }));
function toast(msg, ms = 3500) {
  const t = el('div', { className: 'ts', textContent: msg }); $('#toast').append(t);
  const h = ms && setTimeout(() => t.remove(), ms);
  return { e: t, set: m => { t.textContent = m; }, close: () => { clearTimeout(h); t.remove(); } };
}
function toastAct(msg, label, fn, ms = 9000) {
  const t = toast(msg, ms); t.e.append(' ', el('button', { type: 'button', className: 'ta', textContent: label, onclick: () => { t.close(); fn(); } }), el('button', { type: 'button', className: 'ta tax', title: tr('Fermer'), 'aria-label': tr('Fermer'), textContent: '×', onclick: () => t.close() })); return t;
}
/* dialog(titre, champs, libellé OK, options) → Promise<valeurs | null> */
function dialog(title, fields = [], ok = 'OK', o = {}) {
  return new Promise(res => {
    const prev = document.activeElement, inputs = {};
    const done = v => { ov.remove(); setTimeout(() => { if (prev && prev.focus && prev.isConnected && (!document.activeElement || document.activeElement === document.body)) prev.focus(); }, 80); res(v); };   // focus rendu après coup : sinon la touche Entrée qui valide relance le bouton qui avait le focus (ex. sélecteur de fichier)
    const submit = () => {
      const v = {};
      for (const f of fields) {
        v[f.k] = inputs[f.k].value;
        if (f.req && !String(v[f.k]).trim()) { toast(f.label + ' requis.'); inputs[f.k].focus(); return; }
      }
      const m = o.check && o.check(v); if (m) return toast(m);
      done(v);
    };
    const rows = fields.map(f => {
      const i = f.type === 'select' ? el('select') : f.type === 'textarea' ? el('textarea', { rows: f.rows || 6, maxLength: f.max || 2000, placeholder: f.ph || '', className: f.cls || '' }) : el('input', { type: f.type || 'text', placeholder: f.ph || '', maxLength: f.max || 200, autocomplete: f.type === 'password' ? 'new-password' : 'off' });
      if (f.type === 'select') opts(i, f.options);
      if (f.value != null) i.value = f.value;
      i.onkeydown = e => { if (e.key === 'Enter' && f.type !== 'textarea') submit(); };
      inputs[f.k] = i;
      if (f.copy) {   // bouton « Copier » (codes de liaison, de transfert…)
        const cp = btn('Copier', 'copy', async () => { try { await navigator.clipboard.writeText(i.value); } catch { i.focus(); i.select(); try { document.execCommand('copy'); } catch { return toast('Copie impossible : sélectionnez le texte et copiez-le.', 5000); } } toast('Copié.', 1500); }, 'sm');
        return el('div', { className: 'fld pb-cpf' }, el('label', { className: 'fld' }, el('span', { textContent: f.label }), i), el('div', { className: 'row' }, cp));
      }
      return el('label', { className: 'fld' }, el('span', { textContent: f.label }), i);
    });
    const extra = typeof o.extra === 'function' ? o.extra(inputs) : null, after = typeof o.after === 'function' ? o.after(inputs) : null;
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } },
      el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        el('h3', { textContent: title }), o.note && el('p', { className: 'mut', textContent: o.note }), extra, ...(after ? rows.flatMap((r, i) => fields[i].k === after.k ? [r, after.el] : [r]) : rows),
        el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), ...(o.alt ? [btn(o.alt, '', () => done({ alt: true }))] : []), btn(ok, '', submit, o.danger ? 'dng pri' : 'pri'))));
    document.body.append(ov);
    (Object.values(inputs)[0] || ov.querySelector('.pri')).focus();
  });
}
const confirmBox = async (note, ok = 'Confirmer', danger = false) => !!(await dialog('Confirmation', [], ok, { note, danger }));
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = el('a', { href: u, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}


/* ----- relais et lecture d'adresses externes (même principe que app.js / media.js ; réglage propre à Pense-Bête : MEMO_RELAY) ----- */
const MEMO_RELAY = { url: '', tok: '' };
const relayCfg = () => ({ url: String(MEMO_RELAY.url || '').replace(/\/+$/, ''), tok: MEMO_RELAY.tok || '' });
const okRelayUrl = u => /^https:\/\/[^/]+/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u);
const relayOn = () => okRelayUrl(relayCfg().url);
const viaRelay = u => relayCfg().url + '/?u=' + encodeURIComponent(u);
const relayErr = r => { const k = r.headers.get('X-Relay-Error');
  return Object.assign(new Error(k === 'unreachable' ? 'Le relais n’a pas pu joindre ce serveur : vérifiez l’adresse (https://, adresse publique) et que le serveur est en ligne.'
    : k === 'origin' ? 'Le relais refuse ce site : l’adresse du site doit être indiquée dans worker.js (voir README).'
    : k === 'token' ? 'Le relais refuse le jeton : vérifiez-le dans les réglages de Pense-Bête.'
    : 'Le relais a refusé cette adresse (seules les adresses https:// publiques sont relayées).'), { code: 'relay' }); };
const NEEDS_RELAY = new Set();
async function fetchAny(url, init = {}) {
  if (!/^https:\/\//i.test(url)) throw new Error('Adresse non sécurisée (http) : le navigateur bloque ces flux sur un site https. Utilisez une adresse https://.');
  const host = new URL(url).host, base = { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', ...init };
  const viaRel = async () => {
    const cfg = relayCfg(); let r;
    try { r = await fetch(viaRelay(url), { ...base, headers: { ...(init.headers || {}), ...(cfg.tok ? { 'X-Relay-Token': cfg.tok } : {}) } }); }
    catch (e) { if (e && e.name === 'AbortError') throw e; throw new Error('Ce serveur refuse l’accès direct depuis un site web (CORS) et le relais du site est injoignable.'); }
    if (r.headers.get('X-Relay-Error')) throw relayErr(r);
    return r;
  };
  if (NEEDS_RELAY.has(host) && relayOn()) return viaRel();
  try { return await fetch(url, base); }
  catch (e) {
    if (e && e.name === 'AbortError') throw e;
    if (!relayOn()) throw new Error('Ce serveur n’autorise pas la lecture depuis un site web (CORS). Configurez le relais dans les réglages de Pense-Bête pour pouvoir l’utiliser.');
    NEEDS_RELAY.add(host); return viaRel();
  }
}
/* fenêtres : la page autonome n'a pas de bureau ; Pense-Bête s'y affiche en plein écran */
const refresh = () => {};
