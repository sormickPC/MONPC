'use strict';
/* Anciens navigateurs (télévisions, vieux Android…) : AbortSignal.timeout n'existe pas → sans ceci, toute requête WebDAV d'écriture/liste échouait. */
if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') AbortSignal.timeout = ms => {
  if (typeof AbortController === 'undefined') return undefined;
  const c = new AbortController(); setTimeout(() => { try { c.abort(); } catch { /* rien */ } }, ms); return c.signal;
};
/* sormick Cloud — interface du bureau virtuel (dépend de vault.js : comptes, chiffrement, sauvegarde).
   Règle d'or : aucune donnée utilisateur ou distante n'entre dans la page via innerHTML,
   sauf du HTML passé par clean() (liste blanche, voir l'éditeur). */

/* ===================== Utilitaires DOM ===================== */
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag), nt = props.nt;   // nt : noms et descriptions d'apps, jamais traduits
  for (let [k, v] of Object.entries(props)) {
    if (k === 'nt') continue;
    if (!nt && (k === 'textContent' || k === 'placeholder' || k === 'title' || k === 'aria-label')) v = tr(v);   // langue de l'interface (i18n.js)
    if (k === 'style') e.style.cssText = v;
    else if (k === 'list' || k.includes('-') || !(k in e)) e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...kids.flat().filter(x => x != null && x !== false && x !== '').map(x => typeof x === 'string' ? tr(x) : x));
  return e;
};
/* tri alphabétique sur le texte AFFICHÉ (traduit), selon la langue de l'interface, sans tenir compte des accents ni de la casse */
const cmpT = (x, y) => tr(String(x)).localeCompare(tr(String(y)), (typeof LANG !== 'undefined' && LANG) || 'fr', { sensitivity: 'base', numeric: true });
/* deux entrées de liste qui afficheraient le même texte : on ajoute leur code entre parenthèses pour les distinguer */
const dedupLabels = items => { const c = new Map(), key = t => String(t).trim().toLowerCase(); for (const it of items) c.set(key(it[1]), (c.get(key(it[1])) || 0) + 1); return items.map(it => c.get(key(it[1])) > 1 ? [it[0], it[1] + ' (' + it[0] + ')'] : it); };
/* Anti-doublons radios / chaînes : adresse normalisée (http = https, majuscules, « / » final, www., port par défaut, #…) et nom simplifié
   (accents, casse, « (720p) », « [Geo-blocked] », « HD », « mp3 »… ignorés). Deux stations de même nom mais de pays différents ne sont pas des doublons. */
const dupUrl = u => { try { const x = new URL(String(u || '').trim()); return x.hostname.toLowerCase().replace(/^www\./, '') + (x.port && x.port !== '80' && x.port !== '443' ? ':' + x.port : '') + x.pathname.replace(/\/+$/, '') + x.search; } catch { return String(u || '').trim().toLowerCase(); } };
const dupName = n => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[\[(]\s*(?:(?:hd|fhd|uhd|sd|4k|hq|lq|mp3|aac|ogg|flac|geo-?blocked|not 24\/7|\d{3,4}p|\d{2,3}\s?k(?:bps)?)\s*[,\/ -]*)+[\])]/g, ' ')
  .replace(/\b(?:hd|fhd|uhd|sd|4k|hq|lq|mp3|aac|ogg|flac|\d{3,4}p)\b/g, ' ')
  .replace(/[^a-z0-9Ѐ-ӿ؀-ۿऀ-ॿ぀-ヿ一-鿿]+/g, '');
const dupIndex = (items, useCc) => {
  const us = new Set(), ns = new Map();
  const ccOf = x => useCc && /^[A-Za-z]{2}$/.test((x && x.cc) || '') ? x.cc.toUpperCase() : '';
  const has = x => { if (!x) return false; for (const u of [x.url, x.orig]) if (u && us.has(dupUrl(u))) return true; const k = dupName(x.name); if (k.length < 2 || !ns.has(k)) return false; const c = ccOf(x), set = ns.get(k); return !c || set.has('') || set.has(c); };
  const add = x => { for (const u of [x.url, x.orig]) if (u) us.add(dupUrl(u)); const k = dupName(x.name); if (k.length >= 2) { if (!ns.has(k)) ns.set(k, new Set()); ns.get(k).add(ccOf(x)); } };
  for (const x of items || []) add(x);
  return { has, add };
};
const opts = (sel, items) => sel.replaceChildren(...items.map(([v, t]) => el('option', { value: v, textContent: t })));
const byName = (a, b) => cmpT(a.name, b.name);
/* Noms et descriptions : traduits seulement pour les apps intégrées (id « b: »), jamais pour celles de l’utilisateur ou du catalogue. */
const isBi = a => !!a && typeof a.id === 'string' && a.id.startsWith('b:');
const an = a => isBi(a) ? tr(a.name) : a.name;
const ad = a => isBi(a) ? tr(a.desc || '') : (a.desc || '');
const cmpU = (x, y) => String(x).localeCompare(String(y), (typeof LANG !== 'undefined' && LANG) || 'fr', { sensitivity: 'base', numeric: true });   // tri de textes déjà affichés (traduits)
const byAn = (x, y) => cmpU(an(x), an(y));
/* « Trier A → Z » pour les listes que l'on compose soi-même : ordre alphabétique du texte affiché, enregistré tel quel */
const sortDesk = () => { D.desk = D.desk.filter(id => appById(id)).sort((x, y) => cmpU(an(appById(x)), an(appById(y)))); save(); renderDesk(); toast('Icônes du bureau rangées de A à Z.', 3000); };
const hue = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
const openTab = u => { const h = httpUrl(u); if (h) window.open(h, '_blank', 'noopener,noreferrer'); };
const fmtSize = s => (s < 1024 ? s + ' o' : s < 1048576 ? Math.round(s / 1024) + ' Ko' : (s / 1048576).toFixed(1) + ' Mo');
const ext = n => String(n).split('.').pop().toLowerCase();

/* ===================== Icônes SVG (tracés Feather, licence MIT) ===================== */
const NS = 'http://www.w3.org/2000/svg';
const IC = {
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
  gamepad: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 6H6.7a4 4 0 0 0-4 3.6c-.1.9-.7 5.9-.7 7.4a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4a2 2 0 0 1 1.5-.6h4.3a2 2 0 0 1 1.4.6L17 20c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.5-.6-6.5-.7-7.4a4 4 0 0 0-4-3.6z',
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
  bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  brush: 'M18.4 2.6a2 2 0 0 1 2.8 2.8L10 16.6l-4 1 1-4zM5.5 18C4 18 3 19.5 2 22c3 0 6-.5 6-3',
  eraser: 'M20 20H9L3.6 14.6a2 2 0 0 1 0-2.8l8.2-8.2a2 2 0 0 1 2.8 0l5.8 5.8a2 2 0 0 1 0 2.8L12 20M7 11l6 6',
  square: 'M3 3h18v18H3z', circle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13', redo: 'M21 7v6h-6M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13',
  drop: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z', text: 'M4 7V4h16v3M9 20h6M12 4v16',
  phone: 'M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01'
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

/* ===================== Messages, dialogues ===================== */
function toast(msg, ms = 3500) {
  const t = el('div', { className: 'ts', textContent: msg }); $('#toast').append(t);
  const h = ms && setTimeout(() => t.remove(), ms);
  return { e: t, set: m => { t.textContent = m; }, close: () => { clearTimeout(h); t.remove(); } };
}
/* dialog(titre, champs, libellé OK, options) → Promise<valeurs | null> */
/* petits écrans : bloc d'actions replié sous un seul bandeau (bouton .edtg), déplié d'un appui ; choix mémorisé (localStorage[clé]).
   Sur grand écran le bloc est transparent (display:contents) et le bouton masqué : aucun changement.  g.upd() recalcule le libellé. */
/* Lecture complète d'un texte (résumé d'un film…) dans une fenêtre qui défile : fonctionne sur tous les écrans, sans changer la mise en page. */
function textFull(title, text, src) {
  const prev = document.activeElement, close = () => { ov.remove(); if (prev && prev.focus && prev.isConnected) prev.focus(); };
  const x = btn('', 'x', e => { e.stopPropagation(); close(); }, 'chat-lbx', 'Fermer');
  const ov = el('div', { className: 'ov chat-lb sum-lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Résumé'), onclick: e => { if (e.target === ov) close(); }, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } },
    el('div', { className: 'sum-pn' }, el('b', { className: 'sum-h', nt: 1, textContent: title }), el('div', { className: 'sum-tx', nt: 1, textContent: text }), src ? el('small', { className: 'mut', nt: 1, textContent: src }) : null), x);
  document.body.append(ov); x.focus();
}
/* Pochette cliquable : un clic (ou Entrée) l'affiche en plein écran (croix, Échap ou clic pour fermer). Rien n'est agrandi tout seul. */
function zoomCover(src, cap) {
  if (!src) return;
  const prev = document.activeElement, close = () => { ov.remove(); if (prev && prev.focus && prev.isConnected) prev.focus(); };
  const x = btn('', 'x', e => { e.stopPropagation(); close(); }, 'chat-lbx', 'Fermer');
  const ov = el('div', { className: 'ov chat-lb cov-lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Pochette'), onclick: close, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } },
    el('img', { src, alt: '', referrerPolicy: 'no-referrer' }), cap ? el('div', { className: 'cov-cap', nt: 1, textContent: cap }) : null, x);
  document.body.append(ov); x.focus();
}
function coverZoomable(img, cap) {
  img.classList.add('zoomable'); img.tabIndex = 0; img.setAttribute('role', 'button'); img.title = tr('Afficher en plein écran'); img.setAttribute('aria-label', tr('Afficher en plein écran'));
  const go = e => { e.stopPropagation(); zoomCover(img.currentSrc || img.src, typeof cap === 'function' ? cap() : cap); };
  img.addEventListener('click', go); img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
  return img;
}
/* Paroles en plein écran, à la demande : le bloc de paroles est déplacé dans un plein écran (le suivi ligne par ligne continue), puis remis à sa place. */
/* Réglage du décalage des paroles synchronisées (comme les sous-titres) : − / valeur / + par pas de 0,5 s, croix = remettre à zéro. Valeur positive = paroles plus tard, négative = plus tôt. */
function lyOffCtl(get, set) {
  const lab = el('small', { className: 'mut lyoff-l', nt: 1 }), upd = () => { const o = get(); lab.textContent = (o > 0 ? '+' : '') + o.toFixed(1).replace('.', ',') + ' s'; };
  const step = d => { set(Math.round((get() + d) * 10) / 10); upd(); };
  const box = el('div', { className: 'row tight lyoff' }, btn('', 'minus', () => step(-0.5), '', 'Paroles plus tôt (−0,5 s)'), lab, btn('', 'plus', () => step(0.5), '', 'Paroles plus tard (+0,5 s)'), btn('', 'x', () => { set(0); upd(); }, '', 'Remettre le décalage à zéro'));
  box.upd = upd; upd(); return box;
}
function lyricsFull(node, title, extra) {
  if (!node || document.querySelector('.lyfs')) return;
  const home = node.parentNode, nxt = node.nextSibling, prev = document.activeElement, xHome = extra && extra.parentNode, xNxt = extra && extra.nextSibling;
  const close = () => { node.classList.remove('lyfs-on'); if (home) home.insertBefore(node, nxt && nxt.parentNode === home ? nxt : null); if (extra && xHome) xHome.insertBefore(extra, xNxt && xNxt.parentNode === xHome ? xNxt : null); ov.remove(); if (prev && prev.focus && prev.isConnected) prev.focus(); const c1 = node.querySelector('.cur'); if (c1) setTimeout(() => lyFollow(c1), 120); };
  const x = btn('', 'x', close, 'chat-lbx', 'Fermer');
  const sizes = [0.75, 1, 1.35, 1.8], st = { i: +(localStorage.getItem('lyfs.size') || 1) || 1 };
  const apply = () => { const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1; const base = Math.max(20, Math.min(innerWidth * 0.062, 30 * u)); body.style.fontSize = Math.round(Math.max(16, Math.min(base * sizes[st.i], innerWidth * 0.1))) + 'px';   // taille de base selon l'écran (téléphone → 4K), A−/A+ la modifient   // jamais trop grand pour un petit écran, jamais illisible   // × échelle de l'interface (TV, grands écrans)
    try { localStorage.setItem('lyfs.size', String(st.i)); } catch { /* ok */ } };
  const body = el('div', { className: 'lyfs-body' }), hd = el('div', { className: 'lyfs-hd' }, el('b', { className: 'grow', textContent: title || tr('Paroles'), nt: 1 }), ...(extra ? [extra] : []),
    btn('A−', '', () => { st.i = Math.max(0, st.i - 1); apply(); }, '', 'Texte plus petit'), btn('A+', '', () => { st.i = Math.min(sizes.length - 1, st.i + 1); apply(); }, '', 'Texte plus grand'), x);
  const ov = el('div', { className: 'lyfs', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Paroles'), onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } }, hd, body);
  node.classList.add('lyfs-on'); body.append(node); apply(); document.body.append(ov); x.focus(); const c0 = node.querySelector('.cur'); if (c0) setTimeout(() => lyFollow(c0), 120);   // recentre la ligne chantée
}
/* Paroles synchronisées : lecture du format LRC ([mm:ss.xx] ou [h:mm:ss.xx] devant chaque ligne) → [{ t: secondes, s: texte }] ; null s'il y a moins de 3 lignes horodatées. */
const fmtT = t => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function parseLrcT(text) {
  const out = [], re = /\[(?:(\d+):)?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const ts = [...raw.matchAll(re)]; if (!ts.length) continue;
    const s = raw.replace(re, '').replace(/<\d+:\d{2}(?:[.:]\d+)?>/g, '').trim();
    for (const m of ts) out.push({ t: (m[1] ? +m[1] * 3600 : 0) + (+m[2]) * 60 + (+m[3]) + (m[4] ? +('0.' + m[4]) : 0), s });
  }
  if (out.length < 3) return null; return out.sort((x, y) => x.t - y.t);
}
/* Suit la ligne chantée : fait défiler doucement la zone qui contient les paroles (fenêtre normale OU plein écran) pour garder la ligne au milieu. Si vous faites défiler à la main, le suivi se met en pause 3 secondes. */
function lyFollow(e) {
  let sc = e.parentElement; while (sc && sc !== document.body && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight + 2)) sc = sc.parentElement;
  if (!sc || sc === document.body) return;
  if (!sc._lyU) { sc._lyU = 0; const u = () => { sc._lyU = Date.now(); }; sc.addEventListener('wheel', u, { passive: true }); sc.addEventListener('touchmove', u, { passive: true }); }
  if (Date.now() - sc._lyU < 3000) return;
  const r = e.getBoundingClientRect(), b = sc.getBoundingClientRect();
  sc.scrollBy({ top: r.top - b.top - sc.clientHeight / 2 + r.height / 2, behavior: 'smooth' });
}
function mobFold(key, label, ...kids) {
  const g = el('div', { className: 'edfold' }), t = el('button', { type: 'button', className: 'edtg', 'aria-expanded': 'false' });
  const tl = el('span', { className: 'edtl', nt: 1 }), ta = el('span', { className: 'eda', nt: 1, 'aria-hidden': 'true' }); t.append(tl, ta);
  const upd = () => { const o = g.classList.contains('open'); tl.textContent = typeof label === 'function' ? label() : tr(label); ta.textContent = o ? '▴' : '▾'; t.setAttribute('aria-expanded', o ? 'true' : 'false'); };
  try { if (localStorage.getItem(key) === '1') g.classList.add('open'); } catch { /* sans mémoire */ }
  t.onclick = () => { g.classList.toggle('open'); upd(); try { localStorage.setItem(key, g.classList.contains('open') ? '1' : '0'); } catch { /* ok */ } };
  g.append(t, ...kids); g.upd = upd; upd(); return g;
}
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
function toastAct(msg, label, fn, ms = 9000) {   // message avec un bouton d'action
  const t = toast(msg, ms); t.e.append(' ', el('button', { type: 'button', className: 'ta', textContent: label, onclick: () => { t.close(); fn(); } }), el('button', { type: 'button', className: 'ta tax', title: tr('Fermer'), 'aria-label': tr('Fermer'), textContent: '×', onclick: () => t.close() })); return t;
}
const confirmBox = async (note, ok = 'Confirmer', danger = false) => !!(await dialog('Confirmation', [], ok, { note, danger }));
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = el('a', { href: u, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* ===================== Fenêtres ===================== */
let Z = 10; const WINS = new Set(), VIEWS = new Set();
const refresh = () => VIEWS.forEach(f => f());
const closeAll = () => [...WINS].forEach(r => r.close());
/* Barres d'outils figées : les éléments marqués par pin() restent visibles en haut quand on fait défiler la liste (empilés dans l'ordre, ceux qui sont masqués sont ignorés). */
const pin = e => { e.classList.add('pinbar'); return e; };
function pinStack(bd) {
  let raf = 0; const ro = new ResizeObserver(() => sched()), seen = new WeakSet();
  const run = () => {
    raf = 0; const gap = parseFloat(getComputedStyle(bd).rowGap) || 8; let top = 0;
    for (const e of bd.querySelectorAll('.pinbar')) {
      if (!seen.has(e)) { seen.add(e); ro.observe(e); }
      if (!e.offsetParent) continue;
      e.style.top = top + 'px'; top += e.offsetHeight + gap;
    }
    bd.style.scrollPaddingTop = top ? top + 'px' : '';   // un champ ou un bouton mis en vue (clavier, télécommande, défilement automatique) ne reste pas caché sous les barres fixes
  };
  const sched = () => { if (!raf) raf = requestAnimationFrame(run); };
  ro.observe(bd); new MutationObserver(sched).observe(bd, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] }); sched();
}
/* petits écrans : les longues barres de boutons des lecteurs (musique, vidéo, documents, images…) sont repliées sous un bandeau « Boutons et options (n) » */
function foldBars(bd, title) {
  let i = 0;
  for (const row of [...bd.querySelectorAll('.vwbar, .pinbar')]) {
    if (row.closest('.edfold')) continue;
    const n = [...row.children].filter(x => x.matches('button,select,input,label,a')).length;
    if (n < 6 || row.querySelector('input[type=range],video,audio,canvas,textarea')) continue;
    const names = [...row.children].filter(x => x.matches('button,a')).map(x => (x.textContent || x.title || '').trim()).filter(Boolean).slice(0, 3).join(' · ');
    const g = mobFold('mf.' + title + '.' + (i++), () => (names || tr('Boutons et options')) + ' (' + n + ')'); row.replaceWith(g); g.append(row);
    if (row.classList.contains('pinbar')) g.classList.add('pinbar');
  }
}
function win(title, icon, body, o = {}) {
  const w = el('div', { className: 'win', role: 'dialog', 'aria-label': title });
  const front = () => { w.style.zIndex = ++Z; };
  const task = el('button', { type: 'button', className: 'tk', onclick: () => { w.hidden = false; front(); } }, ico(icon, 16), el('span', { textContent: title }));
  const rec = { w, close() {
    if (!WINS.has(rec)) return;
    WINS.delete(rec);
    try { o.onclose && o.onclose(); } catch (e) { console.error(e); }
    w.remove(); task.remove();
  } };
  const tb = el('div', { className: 'tb' }, ico(icon, 16), el('span', { className: 'tt', textContent: title }));
  const wc = (name, label, f, cls = '') => tb.append(el('button', { type: 'button', className: 'wc ' + cls, title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); f(); } }, ico(name, 16)));
  const ask = async () => { if (o.ask && o.ask() && !(await confirmBox('Fermer sans enregistrer ? Les modifications non enregistrées seront perdues.', 'Fermer', true))) return; rec.close(); };
  wc('min', 'Réduire', () => { w.hidden = true; }); wc('max', 'Agrandir', () => w.classList.toggle('max')); wc('x', 'Fermer', ask, 'cl');
  tb.onpointerdown = e => {
    if (e.target.closest('button') || w.classList.contains('max')) return;
    front(); tb.setPointerCapture(e.pointerId);
    const dx = e.clientX - w.offsetLeft, dy = e.clientY - w.offsetTop;
    tb.onpointermove = m => { w.style.left = Math.max(-200, m.clientX - dx) + 'px'; w.style.top = Math.max(0, m.clientY - dy) + 'px'; };
    tb.onpointerup = () => { tb.onpointermove = null; };
  };
  // Toujours centrée dans le bureau ; décalée en cascade seulement si une autre fenêtre occupe exactement la même place.
  const dk = $('#desk'), dw = dk.clientWidth || innerWidth, dh = dk.clientHeight || innerHeight - 70;
  const W = Math.min(o.w || 560, dw - 12), H = Math.min(o.h || 420, dh - 12);
  let L = Math.round((dw - W) / 2), T = Math.round((dh - H) / 2);
  for (let k = 0; k < 8 && [...WINS].some(r => !r.w.hidden && Math.abs(r.w.offsetLeft - L) < 6 && Math.abs(r.w.offsetTop - T) < 6); k++) { L += 30; T += 30; }
  L = Math.max(0, Math.min(L, dw - W)); T = Math.max(0, Math.min(T, dh - H));
  w.style.cssText = `left:${L}px;top:${T}px;width:${W}px;height:${H}px`;
  w.onpointerdown = front;
  if (o.cls) w.classList.add(o.cls);
  if (o.split) {   // fenêtre en 2 colonnes : lecteur / pochette figés à gauche, liste qui défile à droite (une seule colonne si la fenêtre est étroite)
    body = [el('div', { className: 'ws-side' }, ...body.slice(0, o.split)), el('div', { className: 'ws-main' }, ...body.slice(o.split))];
    w.classList.add('split'); new ResizeObserver(() => w.classList.toggle('narrow', w.clientWidth < 820)).observe(w);
  }
  const bdEl = el('div', { className: 'bd' }, ...body); w.append(tb, bdEl); foldBars(bdEl, title); pinStack(bdEl);
  if (o.max || innerWidth < 700) w.classList.add('max');
  front(); $('#desk').append(w); $('#tasks').append(task); WINS.add(rec);
  w.close = rec.close;
  return w;
}

/* ===================== Fond d'écran (par utilisateur) ===================== */
const FALLBACK = 'linear-gradient(135deg,#0f1b2d,#2b3a67 60%,#f2b134 160%)';
const PRESETS = [FALLBACK, 'linear-gradient(160deg,#1d3b2f,#0b1d2a)', 'linear-gradient(200deg,#4a1d3d,#14213d)', 'linear-gradient(#101418,#101418)'];
const safeImg = v => {
  if (typeof v !== 'string') return '';
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return (/^https:\/\//i.test(v) && httpUrl(v)) || '';
};
function wpLayers(wp) {
  if (wp.t === 'p') return { img: PRESETS[wp.v] || FALLBACK, size: 'cover' };
  if (wp.t === 'u') {
    const s = safeImg(wp.v);
    if (s) return { img: `url("${s.replace(/["\\\n\r]/g, c => encodeURIComponent(c))}"), ${FALLBACK}`, size: `${wp.fit}, cover` };
  }
  // Fond par défaut : le fichier wallpaper.jpg à la racine du dépôt (dégradé si le fichier est absent)
  return { img: `url("wallpaper.jpg"), ${FALLBACK}`, size: 'cover, cover' };
}
function applyWp() {
  const l = wpLayers(D ? D.wp : { t: 'd' });
  for (const e of [$('#desk'), $('#login')]) {
    e.style.backgroundImage = l.img; e.style.backgroundSize = l.size;
    e.style.backgroundPosition = 'center'; e.style.backgroundRepeat = 'no-repeat';
  }
}
function wpWin() {
  const fit = el('select'); opts(fit, [['cover', 'Remplir'], ['contain', 'Contenir'], ['100% 100%', 'Étirer']]); fit.value = D.wp.fit;
  const set = (t, v) => { D.wp = { t, v, fit: fit.value }; save(); applyWp(); };
  fit.onchange = () => { D.wp.fit = fit.value; save(); applyWp(); };
  const url = el('input', { placeholder: 'https://… adresse d’une image' });
  const pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true });
  pick.onchange = () => {
    const f = pick.files[0]; pick.value = '';
    if (!f) return;
    if (f.size > 1.5e6) return toast('Image de 1,5 Mo maximum (sinon, utilisez une adresse https).', 5000);
    const r = new FileReader(); r.onload = () => set('u', r.result); r.readAsDataURL(f);
  };
  win('Fond d’écran', 'image', [
    el('div', { className: 'row' }, btn('Par défaut', 'image', () => set('d', 0), 'pri'), ...PRESETS.map((_, i) => btn('Thème ' + (i + 1), '', () => set('p', i)))),
    el('div', { className: 'row' }, url, btn('Appliquer', 'check', () => { const h = /^https:\/\//i.test(url.value.trim()) && httpUrl(url.value.trim()); h ? set('u', h) : toast('Adresse https invalide.'); })),
    el('div', { className: 'row' }, btn('Importer une image…', 'upload', () => pick.click()), pick), el('div', { className: 'row' }, el('span', { className: 'mut', textContent: 'Ajustement :' }), fit),
    el('small', { className: 'mut', textContent: 'Le fond est enregistré dans votre profil chiffré.' })], { w: 440, h: 280 });
}

/* ===================== Applications (catalogue de l'App Store : propre à chaque utilisateur, non chiffré) ===================== */
/* Applications intégrées : toujours présentes dans « Mes apps » (pas dans l'App Store), impossibles à supprimer ou à modifier (elles ne sont pas dans le catalogue). */
const BUILTIN_CAT = 'Applications intégrées';
const BUILTIN = [
  { id: 'b:music', name: 'Lecteur de musique', icon: 'music', c: ['#ff77a4', '#c13fd8'], cat: BUILTIN_CAT, desc: 'Écoutez vos musiques depuis cet appareil ou votre WebDAV : playlists, boucle, aléatoire, liste modifiable.', run: () => openPlayer() },
  { id: 'b:video', name: 'Lecteur vidéo', icon: 'video', c: ['#ff9966', '#e8452c'], cat: BUILTIN_CAT, desc: 'Regardez vos vidéos (appareil ou WebDAV, lecture en continu) avec sous-titres : vos fichiers .srt/.vtt ou recherche OpenSubtitles. Onglet Favoris avec barre de recherche.', run: () => videoWin() },
  { id: 'b:docs', name: 'Lecteur de documents', icon: 'file', c: ['#4cd08a', '#1f9d6a'], cat: BUILTIN_CAT, desc: 'Lisez PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), OpenDocument, RTF et fichiers texte, depuis cet appareil ou votre WebDAV. Imprimez ou enregistrez en PDF.', run: () => docWin() },
  { id: 'b:images', name: 'Visionneuse d’images', icon: 'image', c: ['#35c8ea', '#3a7bd5'], cat: BUILTIN_CAT, desc: 'Parcourez vos images (appareil ou WebDAV) : zoom, rotation, diaporama, plein écran.', run: () => imageWin() },
  { id: 'b:cloud', name: 'Stockage cloud', icon: 'cloud', c: ['#35c8ea', '#3a7bd5'], cat: BUILTIN_CAT, desc: 'Connectez vos stockages WebDAV (adresse, utilisateur, mot de passe), parcourez-les, créez des dossiers, supprimez des fichiers.', run: () => connWin() },
  { id: 'b:editor', name: 'Éditeur de texte', icon: 'file', c: ['#4cd08a', '#1f9d6a'], cat: BUILTIN_CAT, desc: 'Écrivez et modifiez des textes enrichis (puces, numéros, listes à niveaux, listes à cocher) ; ouvrez et enregistrez en TXT, Markdown, HTML, RTF, Word, OpenDocument ou PDF, sur votre appareil ou votre WebDAV ; imprimez.', run: () => editor('sans-titre.txt', { text: '' }, null) },
  { id: 'b:web', name: 'Navigateur', icon: 'globe', c: ['#5b9bff', '#2b6fe0'], cat: BUILTIN_CAT, desc: 'Mini navigateur : affiche les sites qui l’autorisent, onglets, précédent / suivant, actualiser, zoom ; les sites qui refusent s’ouvrent dans un nouvel onglet du navigateur.', run: () => browserWin() },
  { id: 'b:vplay', name: 'Playlist Medias', icon: 'list', c: ['#ff6b6b', '#c0392b'], cat: BUILTIN_CAT, desc: 'Gardez les liens de vos vidéos (YouTube, Dailymotion, Rutube, Youku, Vimeo… ou n’importe quel site) et de vos musiques (Spotify, SoundCloud, Deezer…) dans deux onglets séparés, avec miniature et catégorie. Un clic ouvre le lien dans un nouvel onglet. Sauvegarde dans votre cloud.', run: () => videoPlaylistWin() },
  { id: 'b:games', name: 'Jeux en ligne', icon: 'gamepad', c: ['#8b5cf6', '#4c1d95'], cat: BUILTIN_CAT, desc: 'Gardez les liens de vos jeux jouables dans le navigateur (n’importe quel site), avec miniature (détectée automatiquement, capturée ou choisie) et catégorie. Un clic ouvre le jeu dans un nouvel onglet. Sauvegarde dans votre cloud.', run: () => gamesWin() },
  { id: 'b:books', name: 'Bibliothèque eBooks', icon: 'book', c: ['#d97706', '#78350f'], cat: BUILTIN_CAT, desc: 'Choisissez un ou plusieurs dossiers sur vos lecteurs WebDAV : l’app y trouve vos ebooks et affiche une bibliothèque avec couverture. Lit l’EPUB, le FB2, le HTML/HTMLZ (texte, images, table des matières), le CBZ (bandes dessinées) ainsi que le PDF, le RTF et le texte. Dossiers et reprise de lecture sauvegardés dans votre cloud ; les formats Kindle (MOBI/AZW) et le CBR ne sont pas pris en charge.', run: () => booksWin() },
  { id: 'b:keyboard', name: 'Clavier virtuel', icon: 'keyboard', c: ['#6c8cff', '#3b4fd8'], cat: BUILTIN_CAT, desc: 'Clavier à l’écran dans les 16 langues du profil : écrit dans le champ sélectionné de n’importe quelle app interne ; pour un site intégré, écrivez dans la zone du clavier puis copiez.', run: () => kbOpen() },
  { id: 'b:memo', name: 'Pense-Bête', icon: 'note', c: ['#ffcf4a', '#e8742c'], cat: BUILTIN_CAT, desc: 'Tâches, notes en dossiers et sous-dossiers, calendrier, recherche rapide. Texte enrichi, images, vidéos, pièces jointes. Données chiffrées copiées dans 2 lecteurs WebDAV. Protégé par son propre mot de passe ou passkey ; s’ouvre aussi seul sur /Pense-Bete/ (installable).', run: () => memoWin() },
  { id: 'b:notes', name: 'Post-it', icon: 'note', c: ['#ffd84d', '#f0a21a'], cat: BUILTIN_CAT, desc: 'Notes rapides, redimensionnables, épinglables sur le bureau (5 au maximum).', run: () => notesWin() },
  { id: 'b:radio', name: 'Sormick Radio', icon: 'radio', c: ['#f59e0b', '#0d9488'], cat: BUILTIN_CAT, desc: 'Radios du monde classées par langue, genre et pays (annuaire Radio Browser), vos propres adresses de flux modifiables, onglet Favoris avec recherche, choix du débit, mise à jour automatique et bouton d’enregistrement vers votre WebDAV.', run: () => radioWin() },
  { id: 'b:tv', name: 'Sormick TV', icon: 'tv', c: ['#6366f1', '#ec4899'], cat: BUILTIN_CAT, desc: 'Lecteur IPTV / M3U : listes publiques iptv-org par langue, catégorie ou pays, vos propres listes M3U modifiables, chaînes favorites avec recherche, mise à jour automatique et enregistrement vers votre WebDAV.', run: () => tvWin() },
  { id: 'b:screen', name: 'Enregistreur d’écran', icon: 'monitor', c: ['#ef4444', '#7f1d1d'], cat: BUILTIN_CAT, desc: 'Enregistrez tout l’écran, une fenêtre ou un onglet précis avec le son (et le micro), puis envoyez la vidéo sur votre WebDAV.', run: () => screenWin() },
  { id: 'b:chat', name: 'Sormick Tchat', icon: 'chat', c: ['#38d9a9', '#1c7ed6'], cat: BUILTIN_CAT, desc: 'Discutez avec d’autres utilisateurs (profils et appareils différents) : messages, photos, fichiers, emojis et GIF, chiffrés et stockés dans le cloud WebDAV de votre choix.', run: () => chatWin() },
  { id: 'b:konekt', name: 'Konekt', icon: 'users', c: ['#f06595','#7048e8'], cat: BUILTIN_CAT, desc: 'Votre petit réseau social privé : publications, photos, vidéos, GIF, commentaires, j’aime, appels vidéo et vocaux. Chiffré et stocké dans le cloud WebDAV de votre choix.', run: () => koWin() },
  { id: 'b:tools', name: 'Boîte à outils', icon: 'tools', c: ['#22c3a6', '#2b7be4'], cat: BUILTIN_CAT, desc: 'Calculatrice, convertisseur d’unités (poids, mesures, m²…), surfaces, peinture et carrelage, pourcentages et TVA, dates, prêt, minuteur, couleurs, mot de passe et plus. Tout fonctionne hors ligne.', run: () => toolsWin() },
  { id: 'b:llm', name: 'Client LLM', icon: 'spark', c: ['#c07bff', '#6a4cff'], cat: BUILTIN_CAT, ai: true, desc: 'Discutez avec l’IA de votre choix (Gemini, Groq, OpenRouter, Ollama… gratuits d’abord ; OpenAI, Claude… payants) avec votre propre clé, sans quitter le bureau. Joignez des documents (PDF, Word, Excel, PowerPoint, texte) depuis cet ordinateur ou votre WebDAV, ou capturez une zone d’un onglet.', run: () => llmWin() },
  { id: 'b:draw', name: 'Kaléido', icon: 'kaleido', c: ['#d946ef', '#f97316'], cat: BUILTIN_CAT, desc: 'Atelier photo et dessin : pinceaux, calques, sélections, tampon, correcteur, réglages et filtres. Enregistrez en PNG, JPEG, WebP, GIF, BMP, ICO, PDF ou projet à calques, ou imprimez.', run: () => kaleidoWin() }
];
const connApp = id => {   // raccourci de bureau vers un stockage WebDAV (identifiant « c:<id de la connexion> »)
  if (!D || !id.startsWith('c:')) return null; const c = D.conns.find(x => 'c:' + x.id === id);
  return c ? { id, name: c.name, ...(c.img ? { img: c.img } : { icon: 'cloud', c: ['#35c8ea', '#3a7bd5'] }), cat: 'Stockage', desc: 'Ouvre le stockage WebDAV « ' + c.name + ' ».', run: () => explorer(c) } : null;
};
const connIcon = (c, s) => appIcon(c.img ? { name: c.name, img: c.img } : { name: c.name, icon: 'cloud', c: ['#35c8ea', '#3a7bd5'] }, s);
const appById = id => BUILTIN.find(a => a.id === id) || G.apps.find(a => a.id === id) || connApp(id);
const BLOCKERS = ['google.com', 'google.fr', 'youtube.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com', 'github.com', 'linkedin.com', 'netflix.com', 'amazon.com', 'amazon.fr', 'microsoft.com', 'live.com', 'office.com', 'outlook.com', 'reddit.com', 'wikipedia.org', 'whatsapp.com', 'spotify.com', 'paypal.com', 'apple.com', 'dropbox.com'];
const MODE_LBL = { auto: 'Auto', win: 'Fenêtre', tab: 'Onglet' };
const blocksFraming = u => { try { const h = new URL(u).hostname; return BLOCKERS.some(d => h === d || h.endsWith('.' + d)); } catch { return false; } };

function appIcon(a, size = 48) {
  if (a.icon) return el('span', { className: 'aic', style: `width:${size}px;height:${size}px;background:linear-gradient(145deg,${a.c[0]},${a.c[1]});color:#fff` }, ico(a.icon, Math.round(size * 0.52)));
  const box = el('span', { className: 'aic', style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px` });
  const letter = () => { box.replaceChildren((a.name || '?').trim().charAt(0).toUpperCase()); box.style.background = `hsl(${hue(a.name || '')} 55% 42%)`; };
  const src = safeImg(a.img);
  if (src) { const im = el('img', { alt: '', referrerPolicy: 'no-referrer', loading: 'lazy', onerror: letter }); im.src = src; box.append(im); } else letter();
  return box;
}
const avatar = (u, s) => {
  const av = u.av || '', base = `width:${s}px;height:${s}px;font-size:${Math.round(s * 0.42)}px;`;
  if (av.startsWith('data:image/')) return el('span', { className: 'av', style: base }, el('img', { src: av, alt: '' }));
  if (av.startsWith('e:')) return el('span', { className: 'av', style: base + `font-size:${Math.round(s * 0.55)}px;background:hsl(${hue(av)} 60% 38%)`, textContent: av.slice(2) });
  return el('span', { className: 'av', style: base + `background:hsl(${hue(u.name)} 55% 42%)`, textContent: u.name.charAt(0).toUpperCase() });
};
/* Choix d'avatar : emojis proposés, initiale, ou photo importée (recadrée au centre, réduite à 96×96 en JPEG). */
function avatarPicker(cur, getName) {
  let val = normAv(cur); const prev = el('div', { className: 'row center' }), grid = el('div', { className: 'grid', role: 'radiogroup', 'aria-label': 'Avatar' });
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  const draw = () => {
    prev.replaceChildren(avatar({ name: getName() || '?', av: val }, 72));
    [...grid.children].forEach(b => b.classList.toggle('on', b.dataset.v === val)); grid.setAttribute('data-v', val ? '1' : '');
  };
  const set = v => { val = v; draw(); };
  grid.append(el('button', { type: 'button', 'data-v': '', title: 'Initiale du nom', 'aria-label': 'Initiale du nom', onclick: () => set('') }, avatar({ name: getName() || '?', av: '' }, 40)),
    ...AV_PRESETS.map(e => el('button', { type: 'button', 'data-v': 'e:' + e, title: e, 'aria-label': 'Avatar ' + e, onclick: () => set('e:' + e) }, avatar({ name: '', av: 'e:' + e }, 40))));
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    try {
      if (!/^image\//.test(f.type) || f.size > 12e6) throw new Error('Choisissez une image (12 Mo maximum).');
      const bm = await createImageBitmap(f), c = el('canvas', { width: 96, height: 96 }), g = c.getContext('2d'), s = Math.min(bm.width, bm.height);
      g.fillStyle = '#fff'; g.fillRect(0, 0, 96, 96); g.drawImage(bm, (bm.width - s) / 2, (bm.height - s) / 2, s, s, 0, 0, 96, 96); bm.close && bm.close();
      let q = 0.85, url = c.toDataURL('image/jpeg', q); while (url.length > 30000 && q > 0.3) { q -= 0.15; url = c.toDataURL('image/jpeg', q); }
      if (!normAv(url)) throw new Error('Image non utilisable.'); set(url);
    } catch (e) { toast(e.message || 'Image non utilisable.', 4000); }
  };
  const node = el('div', { className: 'avp' }, prev, grid, el('div', { className: 'row center' }, btn('Importer une photo…', 'image', () => file.click()), file));
  draw(); return { node, get: () => val, refresh: draw };
}

/* Détection de l'icône du site : /favicon.ico du site, puis (si autorisé) le service d'icônes DuckDuckGo. */
const probe = src => new Promise(res => {
  const i = new Image(), t = setTimeout(() => res(false), 5000);
  i.referrerPolicy = 'no-referrer';
  i.onload = () => { clearTimeout(t); res(i.naturalWidth > 1); };
  i.onerror = () => { clearTimeout(t); res(false); };
  i.src = src;
});
async function detectIcon(url) {
  const x = new URL(url), c = [];
  if (x.protocol === 'https:') c.push(x.origin + '/favicon.ico');
  if (D.ddg) c.push('https://icons.duckduckgo.com/ip3/' + x.hostname + '.ico');
  for (const s of c) if (await probe(s)) return s;
  return '';
}
/* Description (nom, logo) d'un site, en 4 étapes, la première qui répond gagne :
   1. la page lue directement, ou via le relais du site si le site refuse la lecture (CORS) : balises description / Open Graph / Twitter / JSON-LD ;
   2. la page d'accueil du domaine (et du domaine parent : my.exemple.com → exemple.com), si l'adresse saisie est une sous-page ou un sous-domaine « application » ;
   3. le service en ligne Microlink (sans clé ; il lit la page côté serveur, comme les gestionnaires de favoris) ;
   4. le service en ligne Jina Reader (sans clé, 20 requêtes/min ; il exécute le JavaScript de la page côté serveur).
   Les étapes 3 et 4 sont désactivables dans Réglages. Les pages de protection anti-robot, d'erreur ou de cookies renvoient un code 200 avec un faux texte
   (« Protected with… », « Just a moment… ») : tout texte de ce genre est rejeté (isJunk), jamais proposé comme description ni comme nom.
   DOMParser n'exécute aucun script et ne charge rien. Renvoie { desc, name, logo, via, why }. */
const cutTxt = (t, max) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t; };
const JUNK_STRONG = /protected (with|by)|just a moment|attention required|checking (your|if your) browser|verify(ing)? (that )?you are|are you (a )?(human|robot)|enable (javascript|cookies)|javascript (is )?(required|disabled)|access denied|request (blocked|rejected)|pardon (the|our) interruption|403 forbidden|404 not found|page (introuvable|not found)|accès (refusé|interdit)|veuillez (patienter|activer)|vérification (de sécurité|anti-?robot)|security check|too many requests|service unavailable|bad gateway|we use cookies|nous utilisons des cookies|cookie (policy|settings|consent)/i;
// mots qui ne trahissent une page de protection que dans un texte court (« DDoS protection by Cloudflare ») : une vraie description d'un produit de sécurité peut les contenir
const JUNK_VENDOR = /captcha|turnstile|ddos|cloudflare|akamai|imperva|incapsula|sucuri|perimeterx|datadome|bot (detection|protection)|security/i;
const JUNK_SHORT = /^(loading|redirecting|please wait|un instant|chargement|redirection|error|erreur|forbidden|not found|403|404|500|503|home|accueil|untitled|sans titre|index|welcome|bienvenue|login|log in|sign in|connexion|se connecter)\b/i;
// true si le texte n'est pas une vraie description / un vrai nom (page de protection, d'erreur, trop court…)
function isJunk(t, isName) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t) return true;
  if (JUNK_STRONG.test(t) || t.length < 70 && JUNK_VENDOR.test(t)) return true;
  if (isName) return t.length < 2 || JUNK_SHORT.test(t) && t.length < 25 && t.split(' ').length <= 2;
  const cjk = /[぀-ヿ㐀-鿿가-힯]/.test(t);
  if (t.length < 12 || (!cjk && t.split(' ').length < 4)) return true;       // « Protected with », « Just a moment »…
  return JUNK_SHORT.test(t) && t.length < 40;
}
function parseMeta(txt) {
  const doc = new DOMParser().parseFromString(txt, 'text/html'), m = k => { const e = doc.querySelector('meta[name="' + k + '" i],meta[property="' + k + '" i],meta[itemprop="' + k + '" i]'); return e ? (e.getAttribute('content') || '').replace(/\s+/g, ' ').trim() : ''; };
  let ld = {};
  for (const sc of doc.querySelectorAll('script[type="application/ld+json" i]')) {
    try { const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (typeof o.description === 'string' && !ld.desc) ld.desc = o.description; if (typeof o.name === 'string' && !ld.name && /WebSite|WebApplication|SoftwareApplication|Organization/.test(String(o['@type'] || ''))) ld.name = o.name; Object.values(o).forEach(walk); }; walk(JSON.parse(sc.textContent)); } catch { /* JSON-LD invalide : ignoré */ }
  }
  const title = (doc.title || '').replace(/\s+/g, ' ').trim();
  // page de protection / d'erreur : on n'en garde rien (ni texte, ni icône de l'hébergeur de la protection)
  if (JUNK_STRONG.test(title) || JUNK_STRONG.test(m('og:title')) || /captcha|cloudflare|ddos/i.test(title) && title.length < 60 || /^(403|404|500|503)\b|forbidden|not found|access denied/i.test(title)) return { desc: '', name: '', icon: '', blocked: true };
  const desc = [m('description'), m('og:description'), m('twitter:description'), ld.desc].map(x => cutTxt(x, 240)).find(x => !isJunk(x)) || '';
  const first = x => x.split(/\s[|–—:·-]\s/)[0];
  const name = cutTxt([m('og:site_name'), m('application-name'), m('apple-mobile-web-app-title'), ld.name, first(m('og:title')), first(title)].find(x => !isJunk(x, true)) || '', 40);
  const ic = doc.querySelector('link[rel~="apple-touch-icon" i][href],link[rel~="icon" i][href]');
  return { desc, name, icon: ic ? ic.getAttribute('href') : '' };
}
async function readPage(url) {
  const r = await fetchAny(url, { signal: AbortSignal.timeout(9000), headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': LANG + ',' + (navigator.language || LANG) + ';q=0.8' } });
  if (!r.ok) throw new Error('Le site répond « ' + r.status + ' » (accès refusé aux programmes).');
  let txt = ''; const rd = r.body.getReader(), dec = new TextDecoder(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; txt += dec.decode(value, { stream: true }); n += value.length; if (n > 500000 || /<\/head>/i.test(txt)) { try { await rd.cancel(); } catch { /* fini */ } break; } }
  const p = parseMeta(txt); if (p.blocked) throw new Error('le site affiche une vérification anti-robot à la place de sa page');
  let logo = ''; try { logo = p.icon ? new URL(p.icon, r.url || url).href : ''; } catch { /* adresse d'icône invalide */ }
  return { desc: p.desc, name: p.name, logo: /^https:\/\//i.test(logo) ? logo : '' };
}
// Domaine parent d'un sous-domaine « application » (my.exemple.com → exemple.com), sans liste publique des suffixes : on évite les cas ambigus (.co.uk…).
function parentHost(h) {
  const p = h.split('.'); if (p.length < 3) return '';
  if (p[p.length - 1].length === 2 && p[p.length - 2].length <= 3) return '';
  return p.slice(1).join('.');
}
async function detectMeta0(url) {
  const why = [], u0 = new URL(url), seen = new Set();
  const note = t => { if (!why.includes(t)) why.push(t); };
  const tryPage = async u => {
    if (seen.has(u)) return null; seen.add(u);
    try { const r = await readPage(u); if (r.desc || r.name) return r; note('la page ne contient pas de description'); } catch (e) { note(String(e && e.message || e).replace(/\.$/, '')); } return null;
  };
  const merge = (a, b) => b ? { desc: (a && a.desc) || b.desc, name: (a && a.name) || b.name, logo: (a && a.logo) || b.logo, via: (a && a.via) || b.via } : a;
  let r = await tryPage(url);
  const roots = [u0.origin + '/']; const ph = parentHost(u0.hostname); if (ph) roots.push('https://' + ph + '/');
  for (const root of roots) { if (r && r.desc) break; if (root !== url && root !== url.replace(/\/+$/, '') + '/') r = merge(r, await tryPage(root)); }
  const good = d => { d = cutTxt(d, 240); return isJunk(d) ? '' : d; };
  if (!r || !r.desc) {
    if (D.mlink === false) note('services en ligne désactivés dans Réglages');
    else {
      try {
        const x = await fetch('https://api.microlink.io/?url=' + encodeURIComponent(url), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
        if (x.status === 429) note('Microlink a atteint sa limite du jour');
        else if (x.ok) {
          const j = await x.json(), d = j && j.status === 'success' && j.data || {}, desc = good(d.description), nm = [d.publisher, d.title && d.title.split(/\s[|–—:·-]\s/)[0]].map(t => cutTxt(t, 40)).find(t => !isJunk(t, true)) || '';
          const lg = d.logo && /^https:\/\//i.test(d.logo.url || '') ? d.logo.url : '';
          if (desc) return { ...merge(r, { desc, name: nm, logo: lg }), desc, why: '', via: 'le service en ligne Microlink' };
          r = merge(r, { desc: '', name: nm, logo: lg }); note('Microlink n’a pas trouvé de description exploitable');
        } else note('Microlink ne répond pas (' + x.status + ')');
      } catch { note('Microlink est injoignable'); }
      try {
        const x = await fetch('https://r.jina.ai/' + url, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
        if (x.status === 429) note('Jina Reader a atteint sa limite (20 par minute)');
        else if (x.ok) {
          const j = await x.json(), d = j && j.data || {}, desc = good(d.description), nm = [d.title && d.title.split(/\s[|–—:·-]\s/)[0]].map(t => cutTxt(t, 40)).find(t => !isJunk(t, true)) || '';
          if (desc) return { ...merge(r, { desc, name: nm }), desc, why: '', via: 'le service en ligne Jina Reader' };
          r = merge(r, { desc: '', name: nm }); note('Jina Reader n’a pas trouvé de description exploitable');
        } else note('Jina Reader ne répond pas (' + x.status + ')');
      } catch { note('Jina Reader est injoignable'); }
    }
  }
  return { ...(r || {}), why: why.slice(0, 4).join(' ; '), via: (r && r.desc) ? (r.via || 'la page du site') : '' };
}
// Traduction de la description dans la langue de l'interface (LANG : le français par défaut).
// 1. langue du texte : détecteur intégré au navigateur (hors ligne), sinon repérage simple anglais/français ;
// 2. traduction : traducteur intégré au navigateur (Chrome/Edge récents, hors ligne, rien n'est envoyé) ;
// 3. à défaut, le service en ligne MyMemory (sans clé ; reçoit uniquement le texte de la description, pas l'adresse du site), désactivable dans Réglages.
const guessLang = t => {
  const w = ' ' + t.toLowerCase().replace(/[^a-zà-ÿ' ]/g, ' ') + ' ', c = ws => ws.filter(x => w.includes(' ' + x + ' ')).length;
  const en = c(['the', 'and', 'for', 'your', 'with', 'to', 'of', 'is', 'you', 'our', 'on', 'in']), fr = c(['le', 'la', 'les', 'des', 'et', 'pour', 'vos', 'votre', 'avec', 'une', 'du', 'est', 'sur', 'de']);
  return en >= 2 && en > fr ? 'en' : fr >= 2 && fr >= en ? 'fr' : LANG === 'fr' && fr >= 1 && !en ? 'fr' : '';
};
const within = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), ms))]);
async function toUiLang(text) {
  const tgt = LANG; let src = '';
  try { if ('LanguageDetector' in self && await LanguageDetector.availability() === 'available') { const d = await (await LanguageDetector.create()).detect(text); if (d[0] && d[0].confidence > 0.5) src = String(d[0].detectedLanguage).split('-')[0]; } } catch { /* détecteur indisponible */ }
  if (!src) src = guessLang(text);
  if (src === tgt) return { text };
  if (src && 'Translator' in self) {
    try {
      const o = { sourceLanguage: src, targetLanguage: tgt }, av = await Translator.availability(o);
      if (av === 'available' || av === 'downloadable') { const t = await within(Translator.create(o), av === 'available' ? 8000 : 4000), out = String(await within(t.translate(text), 8000)).trim(); if (out) return { text: out, how: 'le navigateur' }; }
    } catch { /* paire de langues non gérée, modèle à télécharger ou geste de l'utilisateur requis : service en ligne */ }
  }
  if (D.mlink !== false && new TextEncoder().encode(text).length <= 480) {
    try {
      const x = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + encodeURIComponent((src || 'Autodetect') + '|' + tgt), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) });
      if (x.ok) { const j = await x.json(), out = j && +j.responseStatus === 200 && j.responseData && String(j.responseData.translatedText || '').trim(); if (out && !/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(out) && out !== text) return { text: out, how: 'le service en ligne MyMemory' }; }
    } catch { /* service injoignable : on garde le texte d'origine */ }
  }
  return { text };
}
async function detectMeta(url) {
  const r = await detectMeta0(url);
  if (r.desc) { try { const t = await toUiLang(r.desc); if (t.text) { r.desc = cutTxt(t.text, 240); if (t.how) r.tr = t.how; } } catch { /* description gardée dans sa langue */ } }
  return r;
}
/* Icône par capture d'un onglet (même outil que la miniature de « Playlist Medias ») : choix de l'onglet, cadre carré tracé sur l'image fixe → PNG réduit ; '' si annulé */
const capIcon = async () => {
  if (typeof vpGrabScreen !== 'function') return '';
  let c; try { c = await vpGrabScreen(); } catch (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') toast(tr('Capture impossible : {0}').replace('{0}', e.message || e.name), 6000); return ''; }
  const b = await vpCropper(c, 1); if (!b) return '';
  try { return await shrink(b, 80); } catch { toast('Image illisible.'); return ''; }
};
const capBtn = (onGot) => typeof vpCanCapture === 'function' && vpCanCapture() ? [btn('Capturer une zone d’un onglet…', 'camera', async () => { const d = await capIcon(); if (d) onGot(d); })] : [];
const shrink = (f, s) => new Promise((ok, ko) => {   // image importée → PNG carré réduit
  const u = URL.createObjectURL(f), i = new Image();
  i.onload = () => {
    const c = el('canvas', { width: s, height: s }), k = Math.min(s / i.width, s / i.height), w = i.width * k, h = i.height * k;
    c.getContext('2d').drawImage(i, (s - w) / 2, (s - h) / 2, w, h); URL.revokeObjectURL(u); ok(c.toDataURL('image/png'));
  };
  i.onerror = () => { URL.revokeObjectURL(u); ko(new Error('illisible')); };
  i.src = u;
});

function renderDesk() {
  const box = $('#icons'); box.replaceChildren();
  for (const id of D.desk) {
    const a = appById(id); if (!a) continue;
    box.append(el('div', { className: 'ic', nt: 1, title: an(a) + (a.desc ? ' — ' + ad(a) : '') },
      el('button', { type: 'button', className: 'o', 'aria-label': tr('Ouvrir') + ' ' + an(a), onclick: e => { if (e.detail === 0 || matchMedia('(pointer:coarse)').matches) launch(a); }, ondblclick: () => launch(a) }, appIcon(a, 56), el('span', { nt: 1, textContent: an(a) })),
      el('button', { type: 'button', className: 'x', title: 'Retirer du bureau (reste dans l’App Store)', 'aria-label': tr('Retirer du bureau (reste dans l’App Store)'), onclick: () => toggleDesk(a) }, ico('x', 12))));
  }
}
function toggleDesk(a) {
  D.desk = D.desk.includes(a.id) ? D.desk.filter(x => x !== a.id) : [...D.desk, a.id];
  save(); renderDesk(); refresh();
}
/* Ouverture d'une app. Mode « auto » : un navigateur ne peut pas lire les en-têtes X-Frame-Options / CSP d'un autre site,
   donc la détection repose sur (1) une liste de sites connus pour refuser l'intégration, (2) les sites que vous avez
   déjà basculés en onglet, (3) le protocole http. Dans tous les cas, les deux choix restent proposés. */
const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
/* Programmes locaux : un navigateur ne peut pas lancer un .exe. Seuls les liens de protocole enregistrés sur le PC (steam://, ms-settings:, spotify:…) s'ouvrent, avec l'accord du navigateur.
   Pour un .exe, on fabrique un fichier .reg (à double-cliquer une fois par PC) qui relie un protocole « sormick-nom:// » à ce programme, sans aucun argument transmis. */
const regBlob = txt => { const u = new Uint16Array(txt.length + 1); u[0] = 0xFEFF; for (let i = 0; i < txt.length; i++) u[i + 1] = txt.charCodeAt(i); return new Blob([u], { type: 'application/octet-stream' }); };
const regKey = lc => 'HKEY_CURRENT_USER\\Software\\Classes\\' + lc.split(':')[0];
const regCmd = a => a.ap ? 'explorer.exe "shell:AppsFolder\\' + a.ap + '"' : '"' + a.ex + '"';   // commande fixe, sans argument transmis par le lien
const hasReg = a => !!(a && (a.ex || a.ap));
const regInstall = a => regBlob('Windows Registry Editor Version 5.00\r\n\r\n[' + regKey(a.lc) + ']\r\n@="URL:Sormick Cloud"\r\n"URL Protocol"=""\r\n\r\n[' + regKey(a.lc) + '\\shell\\open\\command]\r\n@="' + regCmd(a).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"\r\n');
const regRemove = a => regBlob('Windows Registry Editor Version 5.00\r\n\r\n[-' + regKey(a.lc) + ']\r\n');
const offerRemoval = (a, verb = 'supprimée') => { if (hasReg(a)) toastAct(tr('« {0} » est {1}, mais le lien reste enregistré dans Windows sur ce PC (un site ne peut pas l’effacer).').replace('{0}', a.name).replace('{1}', tr(verb)) + ' ', 'Fichier de retrait (.reg)', () => { download(regRemove(a), 'retirer-' + regSlug(a) + '.reg'); toast('Double-cliquez sur le fichier téléchargé pour retirer le lien de ce PC.', 6000); }, 20000); };
const regSlug = a => (a.lc || '').split(':')[0] || 'programme';
function openLocal(a) {
  const x = el('a', { href: a.lc, rel: 'noopener noreferrer' }); document.body.append(x); x.click(); x.remove();
  if (hasReg(a)) toastAct(tr('Ouverture de « {0} » demandée. Si rien ne se passe, ce PC n’est pas encore relié au programme.').replace('{0}', a.name), 'Fichier d’installation', () => download(regInstall(a), 'installer-' + regSlug(a) + '.reg'), 9000);
  else toast(tr('Ouverture de « {0} » demandée. Si rien ne se passe, le programme n’est pas installé sur ce PC ou le navigateur a refusé.').replace('{0}', a.name), 6000);
}
/* Raccourci Windows (.lnk) : le fichier contient le chemin du programme visé (format MS-SHLLINK). Lu ici, dans le navigateur, sans rien envoyer. Un .exe glissé, lui, ne donne que son nom : un navigateur ne révèle jamais le chemin complet. */
function lnkTarget(buf) {
  try {
    const d = new DataView(buf), u8 = new Uint8Array(buf); if (buf.byteLength < 100 || d.getUint32(0, true) !== 0x4C) return '';
    const fl = d.getUint32(0x14, true); let p = 76; if (fl & 1) p += 2 + d.getUint16(p, true);
    if (!(fl & 2)) return ''; const hs = d.getUint32(p + 4, true), lf = d.getUint32(p + 8, true); if (!(lf & 1)) return '';
    const cs = o => { let e = o; while (e < u8.length && u8[e]) e++; return new TextDecoder('windows-1252').decode(u8.subarray(o, e)); };
    const us = o => { let e = o; while (e + 1 < u8.length && (u8[e] || u8[e + 1])) e += 2; return new TextDecoder('utf-16le').decode(u8.subarray(o, e)); };
    if (hs >= 0x24) return us(p + d.getUint32(p + 0x1C, true)) + us(p + d.getUint32(p + 0x20, true));
    return cs(p + d.getUint32(p + 0x10, true)) + cs(p + d.getUint32(p + 0x18, true));
  } catch { return ''; }
}
function dropZone(inputs) {
  const msg = el('div', { className: 'mut dz-m', textContent: 'Astuce : un raccourci Windows (.lnk) donne le chemin complet automatiquement.' });
  const pick = el('input', { type: 'file', accept: '.lnk,.exe', hidden: true });
  const base = f => f.name.replace(/\.(lnk|exe)$/i, '');
  const take = async f => {
    if (!f) return; const ext = (f.name.match(/\.(\w+)$/) || [])[1] || ''; inputs.t.value = 'e'; inputs.t.dispatchEvent(new Event('change'));
    if (!inputs.n.value.trim()) inputs.n.value = base(f).slice(0, 40);
    if (/^lnk$/i.test(ext)) {
      const p = f.size < 262144 ? lnkTarget(await f.arrayBuffer()) : '';
      if (exePath(p)) { inputs.v.value = p; msg.textContent = '✓ Chemin trouvé : ' + p; inputs.v.focus(); }
      else msg.textContent = p ? 'Ce raccourci ne vise pas un programme .exe autorisé (' + p + ').' : 'Ce raccourci ne contient pas de chemin (application du Microsoft Store ?). Choisissez le type « Application Windows ou du Store (AppID) », ou un lien d’application.';
    } else if (/^exe$/i.test(ext)) {
      msg.textContent = 'Le navigateur ne donne pas le chemin d’un .exe. Faites plutôt glisser son raccourci (.lnk), ou collez le chemin : Maj + clic droit sur le fichier → « Copier en tant que chemin ».'; inputs.v.focus();
    } else msg.textContent = 'Déposez un raccourci (.lnk) ou un programme (.exe).';
  };
  const z = el('div', { className: 'dz', tabIndex: 0, role: 'button', 'aria-label': 'Glisser un raccourci Windows ou un programme ici, ou cliquer pour le choisir',
    onclick: () => pick.click(), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick.click(); } },
    ondragover: e => { e.preventDefault(); z.classList.add('over'); }, ondragleave: () => z.classList.remove('over'),
    ondrop: e => { e.preventDefault(); z.classList.remove('over'); take(e.dataTransfer.files[0]); } }, el('b', { textContent: 'Glissez ici un raccourci (.lnk) ou un programme (.exe)' }), el('span', { className: 'mut', textContent: ' ' + tr('— ou cliquez pour choisir') }));
  pick.onchange = () => { const f = pick.files[0]; pick.value = ''; take(f); };
  const zoneBox = el('div', { className: 'col' }, z, msg, pick);
  inputs.t.addEventListener('change', () => { zoneBox.style.display = inputs.t.value === 'a' ? 'none' : ''; });
  return zoneBox;
}
function appIdHelp(inputs) {
  /* Aide AppID : un bouton copie la commande PowerShell (avec « nom-app » à remplacer) pour ne pas avoir à la retenir. */
  const help = el('div', { className: 'col dz-ps', style: 'display:none' },
    el('div', { className: 'mut', textContent: 'Bouton « Copier : trouver l’AppID » : collez le code copié dans le Bloc-notes et remplacez « nom-app » par le nom de l’application (gardez les deux étoiles : elles permettent de ne taper qu’une partie du nom). Copiez ensuite la ligne et collez-la dans PowerShell. Récupérez l’AppID affiché et collez-le dans « Lien ou chemin complet ».' }),
    el('div', { className: 'row' }, btn('Copier : trouver l’AppID', 'copy', () => copyText('(Get-StartApps | Where-Object Name -like "*nom-app*").AppID'), '', 'Copier la commande PowerShell qui affiche l’AppID d’une application (remplacez nom-app par son nom)')));
  const sync = () => { help.style.display = inputs.t.value === 'a' ? '' : 'none'; };
  inputs.t.addEventListener('change', sync); sync();
  return { k: 'v', el: help };
}
async function localAppDlg() {
  const r = await dialog('Raccourci vers un programme local', [
    { k: 'n', label: 'Nom', req: true, max: 40, ph: 'Ex. Bloc-notes++' },
    { k: 't', label: 'Type', type: 'select', options: [['p', 'Lien d’application (steam://, ms-settings:, spotify:…)'], ['e', 'Programme Windows (.exe) : fichier .reg à installer une fois par PC'], ['a', 'Application Windows ou du Store (AppID de PowerShell) : fichier .reg à installer une fois par PC']], value: 'p' },
    { k: 'v', label: 'Lien ou chemin complet', req: true, max: 300, ph: 'steam://…   ou   C:\\Program Files\\…\\programme.exe   ou   l’AppID (Get-StartApps)' },
    { k: 'c', label: 'Catégorie (facultatif)', max: 30 },
    { k: 'd', label: 'Description (facultatif)', max: 240, ph: 'Ex. Éditeur de texte pour le code' }],
  'Ajouter', { extra: dropZone, after: appIdHelp, note: 'Le navigateur ne peut pas lancer un programme directement : il demande à Windows d’ouvrir un lien. Il est ajouté à l’App Store (puis « Installer »), et enregistré dans le cloud comme les autres applications.',
    check: v => { const x = v.v.trim(); if (v.t === 'a') return appId(x) ? '' : 'AppID invalide. Dans PowerShell : (Get-StartApps | Where-Object Name -like "*Nom*").AppID — collez le résultat (guillemets, « % » et « : » interdits).'; if (v.t === 'e') return exePath(x) ? '' : 'Chemin .exe invalide (ex. C:\\Program Files\\App\\app.exe). Les programmes système (cmd, powershell…) sont refusés.'; return localUrl(x) ? '' : 'Lien refusé : utilisez un lien de protocole comme steam://… ou ms-settings:… (pas http, javascript, file…).'; } });
  if (!r) return;
  if (G.store.length >= 10000) return toast('Catalogue plein (10000 applications maximum).');
  const id = uid(), name = str(r.n.trim(), 40), cat = str(r.c.trim(), 30);
  let lc, ex = '', ap = '';
  if (r.t === 'a') ap = appId(r.v);
  if (r.t === 'e' || r.t === 'a') { if (r.t === 'e') ex = exePath(r.v); lc = 'sormick-' + (name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 14) || 'app') + '-' + id.replace(/[^a-z0-9]/gi, '').slice(0, 5).toLowerCase() + '://run'; } else lc = localUrl(r.v);
  const a = { id, name, url: '', lc, ex, ap, cat, desc: str(r.d.trim(), 240) || (r.t === 'p' ? 'Lien d’application' : 'Programme local'), mode: 'auto', img: '', ai: false };
  G.store.push({ ...a });
  if (!saveG()) { G.store.pop(); return; }
  refresh();
  if (hasReg(a)) { download(regInstall(a), 'installer-' + regSlug(a) + '.reg'); await dialog('Dernière étape', [], 'Compris', { note: 'Un fichier « installer-' + regSlug(a) + '.reg » vient d’être téléchargé. Double-cliquez dessus une fois sur ce PC et acceptez : Windows saura alors ouvrir ce programme. Sur un autre PC, utilisez le bouton « Fichier .reg » de l’application dans Mes apps (une fois installée). N’exécutez jamais un .reg dont vous n’êtes pas sûr de l’origine.' }); }
  else toast('Programme ajouté à la boutique : cliquez sur « Installer » pour l’avoir dans « Mes apps ».', 6000);
  return a;
}
function launch(a) {
  if (a.run) return a.run();
  if (a.lc) return openLocal(a);
  if (a.mode === 'tab') return openTab(a.url);
  if (new URL(a.url).protocol === 'http:' && location.protocol === 'https:') { toastAct('Site en http : ouvert dans un nouvel onglet (non intégrable).', 'Essayer dans le bureau', () => openInWindow(a)); return openTab(a.url); }
  if (a.mode !== 'win' && !D.proxy && (blocksFraming(a.url) || D.tabHosts.includes(hostOf(a.url)))) {
    toastAct(a.name + ' n’autorise pas l’affichage intégré : ouvert dans un nouvel onglet.', 'Essayer dans le bureau', () => openInWindow(a)); return openTab(a.url);
  }
  return openInWindow(a);
}
async function openInWindow(a) {
  let src = a.url, sandbox = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-downloads', proxied = false;
  if (D.proxy) {   // passerelle facultative : détecte le blocage et relaie la page si besoin
    try {
      const r = await (await api('/api/open', { url: a.url })).json();
      if (!r.proxiable) return openTab(a.url);
      if (!r.embeddable) { src = D.proxy + r.path; sandbox = 'allow-scripts allow-forms allow-popups'; proxied = true; }
    } catch { /* passerelle injoignable : tentative directe */ }
  }
  const f = el('iframe', { sandbox, referrerPolicy: 'no-referrer', title: a.name }); f.src = src;
  const onMsg = async e => {
    if (!proxied || e.source !== f.contentWindow) return;
    const h = httpUrl(e.data && e.data.vdNav); if (!h) return;
    try { const r = await (await api('/api/open', { url: h })).json(); r.proxiable ? (f.src = r.embeddable ? h : D.proxy + r.path) : openTab(h); } catch { openTab(h); }
  };
  addEventListener('message', onMsg);
  const host = hostOf(a.url);
  const w = win(a.name, 'globe', [
    el('div', { className: 'row' }, btn('Ouvrir dans un onglet', 'ext', () => openTab(a.url)), btn('Recharger', 'refresh', () => { f.src = src; }),
      btn('Toujours dans un onglet', 'pin', () => { if (!D.tabHosts.includes(host)) D.tabHosts.push(host); save(); w.close(); openTab(a.url); toast(host + ' s’ouvrira désormais dans un nouvel onglet.', 5000); }, '', 'Ouvrir ce site dans un onglet à chaque fois'),
      el('small', { className: 'mut', textContent: 'Page vide ou refusée ? Ce site interdit l’affichage intégré : choisissez l’onglet.' })), f],
    { w: 760, h: 520, max: true, onclose: () => removeEventListener('message', onMsg) });
}

/* Deux onglets bien visibles qui séparent les applications cloud (sites web) des applications locales (programmes de ce PC) : elles ne se mélangent jamais. */
const isLocal = a => !!a.lc;
function kindTabs(onPick) {
  const mk = (k, icon, label) => el('button', { type: 'button', role: 'tab', className: 'ktab', 'data-k': k, onclick: () => onPick(k) }, ico(icon, 22), el('span', { className: 'kt-l', textContent: label }), el('span', { className: 'kt-n' }));
  const c = mk('cloud', 'cloud', 'Apps cloud'), l = mk('local', 'pc', 'Apps locales');
  return { bar: el('div', { className: 'ktabs', role: 'tablist', 'aria-label': 'Type d’applications' }, c, l),
    paint(kind, nc, nl) { for (const [b, k, n] of [[c, 'cloud', nc], [l, 'local', nl]]) { b.classList.toggle('on', kind === k); b.setAttribute('aria-selected', String(kind === k)); b.querySelector('.kt-n').textContent = String(n); } } };
}
/* Filtre par catégorie : panneau latéral (liste verticale avec le nombre d'applications, qui défile). Un champ de recherche permet de retrouver une catégorie. En fenêtre étroite, la liste devient une bande horizontale. */
function catNav(onChange) {
  let cur = '', items = [], q = '';
  const find = el('input', { type: 'search', placeholder: 'Chercher une catégorie…', 'aria-label': 'Chercher une catégorie', className: 'cn-q', oninput: () => { q = find.value.trim().toLowerCase(); paint(); } }), list = el('div', { className: 'cn-list', role: 'listbox', 'aria-label': 'Catégories' });
  const nav = el('nav', { className: 'catnav', 'aria-label': 'Catégories' }, el('h4', { textContent: 'Catégories' }), find, list);
  const paint = () => {
    const show = items.filter(([v, t]) => !q || v === cur || t.toLowerCase().includes(q));
    list.replaceChildren(...(show.length ? show : [el('p', { className: 'mut', textContent: 'Aucune catégorie.' })]).map(x => Array.isArray(x) ? el('button', { type: 'button', role: 'option', 'aria-selected': String(x[0] === cur), className: 'cn' + (x[0] === cur ? ' on' : ''), title: tr(x[1]) + ' (' + x[2] + ')', onclick: () => { cur = x[0]; paint(); onChange(cur); } }, el('span', { className: 'cn-t', textContent: x[1] }), el('span', { className: 'cn-n', textContent: String(x[2]) })) : x));
  };
  return { nav, fill(its, c) { items = its; cur = c; paint(); } };
}
/* App Store. Comme une vraie boutique : vous y listez à la main des applications cloud (adresse web) ; elles ne sont visibles que dans la boutique (G.store).
   « Installer » les copie dans « Mes apps » / « IA » (G.apps) — c'est cette liste, inchangée, que le bureau et le lanceur (launch / openInWindow) utilisent. « Désinstaller » les en retire (le catalogue les garde). */
function storeWin() {
  let edit = null, ic = { img: '', custom: false }, tab = 'all', catSel = '', kd = 'cloud';
  let page = 0, pkey = '';   // pagination de la boutique : 500 applications par page (la recherche et les catégories portent sur tout le catalogue)
  const n = el('input', { placeholder: 'Nom de l’application', maxLength: 40 });
  const u = el('input', { placeholder: 'https://exemple.com', maxLength: 500 });
  const lid = 'cats' + uid().slice(0, 6), cat = el('input', { placeholder: 'Catégorie (ex. Bureautique)', maxLength: 30, list: lid }), dl = el('datalist', { id: lid });
  const desc = el('textarea', { placeholder: 'Description (facultatif)', maxLength: 240, rows: 2 });
  const mode = el('select', { 'aria-label': 'Mode d’ouverture' }); opts(mode, [['auto', 'Ouverture : automatique (recommandé)'], ['win', 'Ouverture : toujours dans le bureau'], ['tab', 'Ouverture : toujours dans un onglet']]); mode.value = 'auto';
  const kind = el('select', { 'aria-label': 'Type d’application' }); opts(kind, [['app', 'Type : application (Mes apps)'], ['ai', 'Type : application IA (bouton IA)']]); kind.value = 'app';
  const prev = el('div', { className: 'pv' }), hint = el('small', { className: 'mut' }), fhint = el('small', { className: 'mut' });
  const pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  const q = el('input', { type: 'search', placeholder: 'Rechercher une application…', className: 'grow', 'aria-label': 'Rechercher dans la boutique' }), list = el('div', { className: 'col' }), cf = catNav(v => { catSel = v; draw(); }), kt = kindTabs(k => { kd = k; catSel = ''; draw(); });
  const installed = a => G.apps.some(x => x.id === a.id);
  const drawPrev = () => prev.replaceChildren(appIcon({ name: n.value || '?', img: ic.img }, 56), el('small', { className: 'mut', textContent: ic.img ? (ic.custom ? 'Icône personnalisée' : 'Icône du site') : 'Aucune icône : une lettre sera utilisée' }));
  const detect = async () => {
    if (localUrl(u.value.trim()) && !httpUrl(u.value.trim())) { hint.textContent = 'Programme local : importez votre icône (« Mon icône… ») et saisissez la description.'; return; }
    const h = httpUrl(u.value.trim()); if (!h) return toast('Saisissez d’abord une adresse valide.');
    hint.textContent = 'Recherche de l’icône et de la description…'; const metaP = detectMeta(h);
    if (!ic.custom) { ic = { img: await detectIcon(h), custom: false }; drawPrev(); }
    const m = await metaP, got = [];
    if (!ic.custom && !ic.img && m.logo && await probe(m.logo)) { ic = { img: m.logo, custom: false }; drawPrev(); }
    if (m.desc && (!desc.value.trim() || desc.dataset.auto === '1')) { desc.value = m.desc; desc.dataset.auto = '1'; got.push('description'); }
    if (m.name && !n.value.trim()) { n.value = m.name; drawPrev(); got.push('nom'); }
    hint.textContent = (ic.img ? '' : 'Aucune icône trouvée : importez la vôtre. ') + (got.length ? 'Trouvé automatiquement : ' + got.join(' et ') + (m.via ? ' (via ' + m.via + ')' : '') + (m.tr && m.desc ? ', traduite par ' + m.tr : '') + '.' + (!m.desc && !desc.value.trim() ? ' Aucune description publiée par ce site (' + (m.why || 'raison inconnue') + ') : saisissez-la à la main.' : '') : desc.value.trim() ? '' : 'Description non trouvée (' + (m.why || 'raison inconnue') + ') : saisissez-la à la main.');
  };
  u.onchange = async () => {
    const h = httpUrl(u.value.trim()); if (!h) return;
    fhint.textContent = blocksFraming(h) ? 'Ce site interdit en général l’affichage dans une fenêtre : en mode automatique, il s’ouvrira dans un nouvel onglet.' : '';
    await detect();
  };
  desc.addEventListener('input', () => { desc.dataset.auto = ''; });
  n.oninput = drawPrev;
  pick.onchange = async () => {
    const f = pick.files[0]; pick.value = ''; if (!f) return;
    if (f.size > 3e6) return toast('Image trop lourde (3 Mo maximum).');
    try { ic = { img: await shrink(f, 80), custom: true }; drawPrev(); } catch { toast('Image illisible.'); }
  };
  const reset = () => { edit = null; ic = { img: '', custom: false }; n.value = u.value = cat.value = desc.value = ''; mode.value = 'auto'; kind.value = 'app'; hint.textContent = fhint.textContent = ''; drawPrev(); formBox.open = false; };
  const fill = a => {
    edit = a; kd = isLocal(a) ? 'local' : 'cloud'; draw(); n.value = a.name; u.value = a.url || a.lc || ''; cat.value = a.cat; desc.value = a.desc; mode.value = a.mode; kind.value = a.ai ? 'ai' : 'app';
    ic = { img: a.img, custom: a.img.startsWith('data:') }; drawPrev(); formBox.open = true; n.focus();
  };
  const saveApp = () => {
    const h = httpUrl(u.value.trim()), lc = !h && localUrl(u.value.trim()), name = n.value.trim();
    if (!name || !(h || lc)) return toast('Nom et adresse valides requis (http(s)://… ou lien de programme comme steam://…).');
    const d = { name, url: h || '', lc: lc || '', ex: lc && edit && edit.lc === lc ? edit.ex || '' : '', ap: lc && edit && edit.lc === lc ? edit.ap || '' : '', cat: cat.value.trim(), desc: desc.value.trim(), mode: ['win', 'tab'].includes(mode.value) ? mode.value : 'auto', img: ic.img, ai: kind.value === 'ai' };
    if (edit) { for (const l of [G.store, G.apps]) { const t = l.find(x => x.id === edit.id); if (t) Object.assign(t, d); } }   // une modification met aussi à jour la version installée
    else { if (G.store.length >= 10000) return toast('Catalogue plein (10000 applications maximum).'); G.store.push({ id: uid(), ...d }); }
    if (!saveG()) return;
    kd = lc ? 'local' : 'cloud'; reset(); renderDesk(); refresh(); toast(edit ? 'Application mise à jour.' : 'Application ajoutée à la boutique : cliquez sur « Installer » pour l’avoir dans « Mes apps ».', 5000);
  };
  const install = a => {
    if (installed(a)) return; if (G.apps.length >= 10000) return toast('Trop d’applications installées (10000 maximum).');
    G.apps.push({ id: a.id, name: a.name, url: a.url, lc: a.lc || '', ex: a.ex || '', ap: a.ap || '', cat: a.cat, desc: a.desc, mode: a.mode, img: a.img, ai: a.ai });
    if (!saveG()) { G.apps.pop(); return; }
    renderDesk(); refresh(); toastAct(tr('« {0} » est installée : elle est maintenant dans « {1} ».').replace('{0}', a.name).replace('{1}', tr(a.ai ? 'IA' : 'Mes apps')), 'Lancer', () => launch(G.apps.find(x => x.id === a.id) || a), 7000);
  };
  const uninstall = async a => {
    if (!(await confirmBox(tr('Désinstaller « {0} » ? Elle disparaîtra de « Mes apps » et du bureau, mais restera dans la boutique.').replace('{0}', a.name), 'Désinstaller', true))) return;
    G.apps = G.apps.filter(x => x.id !== a.id); D.desk = D.desk.filter(x => x !== a.id); saveG(); save(); renderDesk(); refresh(); offerRemoval(a, 'désinstallée');
  };
  const delStore = async a => {
    if (!(await confirmBox(tr('Supprimer « {0} » de la boutique ?').replace('{0}', a.name) + (installed(a) ? ' ' + tr('Elle sera aussi désinstallée : elle disparaîtra de « Mes apps » et du bureau.') : ''), 'Supprimer', true))) return;
    G.store = G.store.filter(x => x.id !== a.id); G.apps = G.apps.filter(x => x.id !== a.id); D.desk = D.desk.filter(x => x !== a.id);
    saveG(); save(); renderDesk(); refresh(); offerRemoval(a);
  };
  const card = a => {
    const ins = installed(a), real = ins ? G.apps.find(x => x.id === a.id) : a, onD = D.desk.includes(a.id);
    const host = !a.lc && hostOf(a.url), forced = host && D.tabHosts.includes(host);
    return el('div', { className: 'card st-card' }, appIcon(a, 52), el('div', { className: 'grow' },
      el('div', { className: 'row tight' }, el('b', { nt: 1, textContent: an(a) }), el('span', { className: 'chip', textContent: a.cat || 'Sans catégorie' }), a.ai ? el('span', { className: 'chip', textContent: 'IA' }) : null, ins ? el('span', { className: 'chip st-on', textContent: '✓ Installée' }) : null, forced ? el('span', { className: 'chip', textContent: 'Toujours en onglet' }) : null),
      a.desc && el('div', { className: 'mut', nt: 1, textContent: ad(a) }), el('div', { className: 'mut st-url', textContent: a.lc ? 'Programme local (' + a.lc.split(':')[0] + ')' : hostOf(a.url) }),
      el('div', { className: 'row tight' },
        ...(ins ? [btn('Ouvrir', 'play', () => launch(real), 'pri'), btn(onD ? 'Retirer du bureau' : 'Mettre sur le bureau', onD ? 'x' : 'plus', () => toggleDesk(real)), btn('Désinstaller', 'trash', () => uninstall(a), 'dng unins')] : [btn('Installer', 'download', () => install(a), 'pri ins')]),
        ...(forced ? [btn('Reprendre l’affichage automatique', 'refresh', () => { D.tabHosts = D.tabHosts.filter(h => h !== host); save(); draw(); toast(tr('« {0} » peut de nouveau s’afficher automatiquement dans le bureau.').replace('{0}', a.name), 5000); }, '', 'Annule le choix « Toujours dans un onglet » fait pour ce site : il redeviendra automatique')] : []),
        btn('Modifier', 'edit', () => fill(a)), ...(tab === 'all' && G.store.includes(a) ? [btn('Supprimer de la boutique', 'trash', () => delStore(a), 'dng unins')] : []))));
  };
  const draw = () => {
    const base = tab === 'inst' ? [...G.apps] : [...G.store], src = base.filter(a => isLocal(a) === (kd === 'local')), all = [...new Set([...G.store, ...G.apps].map(a => a.cat).filter(Boolean))].sort(cmpT);
    dl.replaceChildren(...all.map(c => el('option', { value: c })));
    kt.paint(kd, base.filter(a => !isLocal(a)).length, base.filter(isLocal).length); addWeb.style.display = kd === 'local' ? 'none' : ''; addLoc.style.display = kd === 'local' ? '' : 'none'; addFav.style.display = kd === 'local' ? 'none' : '';
    const cats = [...new Set(src.map(a => a.cat || '').filter(Boolean))].sort(cmpT), nNone = src.filter(a => !a.cat).length;
    if (catSel && catSel !== '__none' && !cats.includes(catSel) || catSel === '__none' && !nNone) catSel = '';
    cf.fill([['', 'Toutes', src.length], ...cats.map(c => [c, c, src.filter(a => a.cat === c).length]), ...(nNone && cats.length ? [['__none', 'Sans catégorie', nNone]] : [])], catSel);
    const s = q.value.toLowerCase(), items = src.filter(a => (!catSel || (catSel === '__none' ? !a.cat : a.cat === catSel)) && (!s || (a.name + ' ' + a.cat + ' ' + a.desc + ' ' + a.url).toLowerCase().includes(s))).sort(byName);
    tabs.forEach(([b, k]) => { b.classList.toggle('on', tab === k); b.setAttribute('aria-selected', String(tab === k)); });
    const PG = 500, key = tab + '|' + kd + '|' + catSel + '|' + s; if (key !== pkey) { pkey = key; page = 0; }
    const pages = Math.max(1, Math.ceil(items.length / PG)); page = Math.min(page, pages - 1);
    const go = d => () => { page += d; draw(); try { list.scrollIntoView({ block: 'start' }); } catch { /* facultatif */ } };
    const pager = () => { const p = el('div', { className: 'row tight st-pager' }, btn('Précédent', '', go(-1), '', 'Page précédente'), el('span', { className: 'mut', textContent: tr('Page {0} sur {1} — applications {2} à {3} sur {4}').replace('{0}', page + 1).replace('{1}', pages).replace('{2}', page * PG + 1).replace('{3}', Math.min(items.length, page * PG + PG)).replace('{4}', items.length) }), btn('Suivant', '', go(1), 'pri', 'Page suivante')); p.children[0].disabled = page === 0; p.children[2].disabled = page >= pages - 1; return p; };
    list.replaceChildren(...(items.length ? [...(pages > 1 ? [pager()] : []), ...items.slice(page * PG, page * PG + PG).map(card), ...(pages > 1 ? [pager()] : [])] : [el('p', { className: 'mut', textContent: src.length ? 'Aucun résultat.' : kd === 'local' ? (tab === 'inst' ? 'Aucun programme local installé : installez-en depuis l’onglet « Boutique ».' : 'Aucun programme local. Cliquez sur « Programme local » pour en ajouter un (lien d’application ou .exe), puis sur « Installer ».') : tab === 'inst' ? 'Aucune application installée : installez-en depuis l’onglet « Boutique ».' : 'La boutique est vide. Cliquez sur « Ajouter à la boutique » pour y lister une application (son adresse web), puis sur « Installer ».' })]));
  };
  const tabs = [['Boutique', 'all'], ['Installées', 'inst']].map(([t, k]) => [el('button', { type: 'button', role: 'tab', className: 'chipb st-tab', textContent: t, onclick: () => { tab = k; draw(); } }), k]);
  const addWeb = btn('Ajouter à la boutique', 'plus', () => { formBox.open = true; n.focus(); }, 'pri'), addFav = btn('Importer mes favoris…', 'upload', () => importFavoris(() => { kd = 'cloud'; catSel = ''; draw(); }), '', 'Ajoute à la boutique les liens d’un fichier de favoris exporté (HTML) ; tout reste dans votre navigateur'), addLoc = btn('Programme local', 'plus', async () => { const a = await localAppDlg(); if (a) { kd = 'local'; catSel = ''; draw(); } }, 'pri', 'Ajouter à la boutique un programme de ce PC (lien d’application ou .exe)');
  q.oninput = draw; VIEWS.add(draw);
  const formBox = el('details', { className: 'frm', open: true }, el('summary', { textContent: 'Ajouter ou modifier une application de la boutique' }), el('div', { className: 'col' },
    el('div', { className: 'fgrid' }, n, u), el('div', { className: 'fgrid' }, cat, mode), kind, dl, desc,
    el('div', { className: 'row' }, prev, btn('Détecter icône et description', 'search', detect), btn('Mon icône…', 'upload', () => pick.click()), ...capBtn(d => { ic = { img: d, custom: true }; drawPrev(); }), btn('Effacer', 'x', () => { ic = { img: '', custom: false }; drawPrev(); }), pick), hint, fhint,
    el('div', { className: 'row end' }, btn('Annuler', '', reset), btn('Enregistrer', 'save', saveApp, 'pri'))));
  drawPrev(); formBox.open = false;
  const logo = el('div', { className: 'slogo', role: 'img', 'aria-label': 'App Store Sormick' }, el('span', { className: 'sli' }, ico('store', 34)),
    el('span', { className: 'slt' }, el('b', { textContent: 'App Store' }), el('span', { textContent: 'Sormick' })), el('span', { className: 'sls', textContent: 'Installez des applications dans « Mes apps »' }));
  win('App Store', 'store', [logo, cf.nav, pin(kt.bar), pin(el('div', { className: 'row', role: 'tablist' }, ...tabs.map(t => t[0]), addWeb, addLoc, addFav)), pin(el('div', { className: 'row' }, q)), formBox, list], { w: 980, h: 640, max: true, cls: 'store', split: 2, onclose: () => VIEWS.delete(draw) });
  draw();
}

/* Fenêtre de raccourcis web : « Mes apps » (hors IA) et « IA » (applications IA seulement) — mêmes modes d'ouverture (bureau / onglet). */
function listWin(title, icon, pred, empty, builtin) {
  const BI = builtin ? BUILTIN.filter(a => builtin === 'ai' ? a.ai : !a.ai) : [], q = el('input', { type: 'search', placeholder: 'Rechercher…', className: 'grow' }), box = el('div', { className: 'col' }), cf = catNav(v => { catSel = v; draw(); }), kt = builtin ? kindTabs(k => { kd = k; catSel = ''; draw(); }) : null;
  let catSel = '', kd = 'cloud';   // '' = toutes ; '__bi' = applications intégrées ; sinon nom de la catégorie
  const row = a => el('div', { className: 'card click', tabIndex: 0, role: 'button', onclick: () => launch(a), onkeydown: e => { if (e.key === 'Enter') launch(a); } },
    appIcon(a, 44), el('div', { className: 'grow' },
      el('div', { className: 'row tight' }, el('b', { nt: 1, textContent: an(a) }), el('span', { className: 'chip', textContent: a.lc ? 'Local' : MODE_LBL[a.mode] || 'Auto' })),
      el('div', { className: 'mut', nt: a.desc ? 1 : 0, textContent: a.desc ? ad(a) : 'Aucune description.' }),
      el('div', { className: 'row tight' }, btn('Lancer', 'play', e => { e.stopPropagation(); launch(a); }, 'pri'), pinBtn(a), ...(hasReg(a) ? [btn('Fichier .reg', 'download', e => { e.stopPropagation(); download(regInstall(a), 'installer-' + regSlug(a) + '.reg'); toast('Double-cliquez sur le fichier téléchargé pour relier ce PC au programme.', 6000); }, '', 'Télécharger le fichier d’installation (.reg) pour ce PC'), btn('Retrait .reg', 'x', e => { e.stopPropagation(); download(regRemove(a), 'retirer-' + regSlug(a) + '.reg'); toast('Double-cliquez sur le fichier téléchargé pour retirer le lien de ce PC.', 6000); }, '', 'Télécharger le fichier de retrait (.reg) : enlève le lien de ce PC')] : []), btn('', 'trash', async e => { e.stopPropagation(); if (!(await confirmBox('Désinstaller « ' + a.name + ' » ? Elle disparaît de cette liste et du bureau, mais reste dans l’App Store.', 'Désinstaller', true))) return; G.apps = G.apps.filter(x => x.id !== a.id); D.desk = D.desk.filter(x => x !== a.id); saveG(); save(); renderDesk(); refresh(); offerRemoval(a, 'désinstallée'); }, 'dng unins', 'Désinstaller (reste dans l’App Store)'))));
  const draw = () => {
    const s = q.value.toLowerCase(), groups = new Map(), all0 = G.apps.filter(pred), mine = builtin ? all0.filter(a => isLocal(a) === (kd === 'local')) : all0, showBi = builtin && kd === 'cloud';
    if (kt) kt.paint(kd, all0.filter(a => !isLocal(a)).length, all0.filter(isLocal).length);
    const cats = [...new Set(mine.map(a => a.cat || 'Sans catégorie'))].sort((a, b) => (a === 'Sans catégorie') - (b === 'Sans catégorie') || cmpT(a, b));
    if (catSel && catSel !== '__bi' && !cats.includes(catSel) || catSel === '__bi' && !showBi) catSel = '';
    cf.fill([['', 'Toutes', mine.length + (showBi ? BI.length : 0)], ...cats.map(c => [c, c, mine.filter(a => (a.cat || 'Sans catégorie') === c).length]), ...(showBi ? [['__bi', 'Applications intégrées', BI.length]] : [])], catSel);
    for (const a of mine) {
      if (s && !(a.name + ' ' + a.cat + ' ' + a.desc).toLowerCase().includes(s)) continue;
      const k = a.cat || 'Sans catégorie'; if (catSel === '__bi' || catSel && catSel !== k) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a);
    }
    const emptyTxt = kd === 'local' ? 'Aucun programme local installé : ajoutez-en depuis l’App Store (bouton « Programme local »), puis « Installer ».' : empty;
    const bi = showBi && (!catSel || catSel === '__bi') ? BI.filter(a => !s || (a.name + ' ' + a.desc).toLowerCase().includes(s)).sort(byAn) : [];
    const rank = k => k === 'Sans catégorie' ? 1 : 0, keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || cmpT(a, b));
    const brow = a => { const on = D.desk.includes(a.id); return el('div', { className: 'card click', tabIndex: 0, role: 'button', onclick: () => launch(a), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) launch(a); } },
      appIcon(a, 44), el('div', { className: 'grow' }, el('div', { className: 'row tight' }, el('b', { nt: 1, textContent: an(a) }), el('span', { className: 'chip', textContent: 'Non supprimable' })), el('div', { className: 'mut', nt: 1, textContent: ad(a) }),
        el('div', { className: 'row tight' }, btn('Lancer', 'play', e => { e.stopPropagation(); launch(a); }, 'pri'), btn(on ? 'Retirer du bureau' : 'Raccourci sur le bureau', on ? 'x' : 'plus', e => { e.stopPropagation(); toggleDesk(a); }), pinBtn(a)))); };
    box.replaceChildren(...(keys.length ? keys.map(k => el('details', { className: 'grp', open: true },
      el('summary', {}, el('span', { textContent: k }), el('span', { className: 'chip', textContent: groups.get(k).length })), ...groups.get(k).sort(byName).map(row)))
      : bi.length && !mine.length && !s ? [el('p', { className: 'mut', textContent: emptyTxt })] : bi.length ? [] : [el('p', { className: 'mut', textContent: mine.length ? 'Aucun résultat.' : emptyTxt })]),
      ...(bi.length ? [el('details', { className: 'grp', open: true }, el('summary', {}, el('span', { textContent: 'Applications intégrées' }), el('span', { className: 'chip', textContent: bi.length })), ...bi.map(brow))] : []));   // raccourcis web en haut, applications intégrées en bas
  };
  q.oninput = draw; VIEWS.add(draw);
  win(title, icon, [cf.nav, ...(kt ? [pin(kt.bar)] : []), pin(q), box], { w: 900, h: 560, max: true, cls: 'cats', split: 1, onclose: () => VIEWS.delete(draw) });
  draw();
}
const myApps = () => listWin('Mes apps', 'grid', a => !a.ai, 'Aucune application installée : installez-en depuis l’App Store.', true);
const aiApps = () => listWin('Applications IA', 'spark', a => a.ai, 'Aucune application IA installée : ajoutez-en à l’App Store (type « application IA »), puis installez-la.', 'ai');

/* Lecteurs WebDAV : accès rapide à vos stockages connectés + ajout d'un nouveau lecteur. */
function drivesWin() {
  const box = el('div', { className: 'col' });
  const draw = () => box.replaceChildren(...(D.conns.length ? D.conns.map(c => { const a = connApp('c:' + c.id), on = D.desk.includes(a.id);
    return el('div', { className: 'card click', tabIndex: 0, role: 'button', onclick: () => explorer(c), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) explorer(c); } }, connIcon(c, 44),
      el('div', { className: 'grow' }, el('b', { textContent: c.name }), el('div', { className: 'mut', textContent: c.url + ' · ' + c.user }),
        el('div', { className: 'row tight' }, btn('Ouvrir', 'folder', e => { e.stopPropagation(); explorer(c); }, 'pri'),
          btn(on ? 'Retirer du bureau' : 'Raccourci sur le bureau', on ? 'x' : 'plus', e => { e.stopPropagation(); toggleDesk(a); }),
          btn('Diagnostic', 'search', e => { e.stopPropagation(); davDiag(c); }, '', 'Voir ce que le serveur répond réellement (sans afficher le mot de passe)'),
          btn('Site du fournisseur', 'ext', e => { e.stopPropagation(); openProvider(c); }, '', 'Ouvrir le site officiel de ce fournisseur dans un nouvel onglet')))); })
    : [el('p', { className: 'mut', textContent: 'Aucun lecteur WebDAV connecté : ajoutez-en un avec le bouton ci-dessus.' })]));
  VIEWS.add(draw);
  win('Lecteurs WebDAV', 'cloud', [pin(el('div', { className: 'row' }, btn('Ajouter un lecteur WebDAV', 'plus', () => connWin(true), 'pri', 'Connecter un nouveau lecteur WebDAV (adresse, utilisateur, mot de passe)'), btn('Trier A → Z', 'list', () => { D.conns.sort((x, y) => cmpU(x.name, y.name)); save(); draw(); toast('Lecteurs classés de A à Z.', 3000); }, '', 'Classer les lecteurs WebDAV par ordre alphabétique'), btn('Gérer / Relais', 'sliders', () => connWin()))), box], { w: 600, h: 500, onclose: () => VIEWS.delete(draw) });
  draw();
}

/* Menu contextuel du bureau (clic droit) */
function ctxMenu(x, y, items) {
  document.querySelectorAll('.ctx').forEach(m => m.remove());
  const m = el('div', { className: 'ctx', role: 'menu' }, ...items.map(it => it === '-' ? el('hr') : el('button', { type: 'button', role: 'menuitem', onclick: () => { close(); it[2](); } }, ico(it[1], 16), el('span', { textContent: it[0] }))));
  const away = e => { if (!m.contains(e.target)) close(); }, key = e => { if (e.key === 'Escape') close(); };
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  document.body.append(m);
  m.style.left = Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 70)) + 'px';
  addEventListener('pointerdown', away, true); addEventListener('keydown', key, true); m.querySelector('button').focus();
}
function deskMenu(e) {
  if (!D || e.target.closest('.win,.pn,.ic,.ctx')) return;
  e.preventDefault();
  ctxMenu(e.clientX, e.clientY, [['Mes apps', 'grid', myApps], ['Applications IA', 'spark', aiApps], ['Lecteurs WebDAV', 'cloud', drivesWin], ['Post-it', 'note', () => notesWin()], ['Tutoriel (PDF)', 'book', () => tutoOpen()], ...(pwaStandalone() ? [] : [['Installer comme application (PWA)', 'download', pwaInstall]]), '-',
    ['Ajouter une application (App Store)…', 'store', storeWin], ['Ajouter un lecteur WebDAV…', 'plus', () => connWin(true)], ['Relais…', 'key', relayWin], '-', ['Ranger les icônes de A à Z', 'list', sortDesk], ['Fond d’écran…', 'image', wpWin], ['Réglages', 'sliders', settings]]);
}

/* ===================== Passerelle facultative (sites bloquant les iframes, WebDAV sans CORS) ===================== */
async function api(path, body) {
  if (!D.proxy) throw new Error('Passerelle non configurée (Réglages).');
  const r = await fetch(D.proxy + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': D.ptoken || '' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' })
    .catch(() => { throw new Error('Passerelle injoignable.'); });
  if (!r.ok) throw new Error('Passerelle : erreur ' + r.status + '.');
  return r;
}

/* ===================== Stockage : WebDAV (direct depuis le navigateur, sans proxy) ===================== */
const KINDS = { audio: 'mp3 ogg oga wav flac m4a aac opus weba', video: 'mp4 webm ogv mov m4v', image: 'png jpg jpeg gif webp bmp avif svg', pdf: 'pdf', doc: 'docx xlsx pptx odt ods odp', legacy: 'doc xls ppt rtf', text: 'txt md csv tsv json log xml ini yml yaml html htm css js srt vtt ass ssa' };
const KMAP = {}; for (const [k, l] of Object.entries(KINDS)) for (const e of l.split(' ')) KMAP[e] = k;
const kindOf = n => KMAP[ext(n)] || 'other';
const MIME = { mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', weba: 'audio/webm', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml', pdf: 'application/pdf' };
const mimeOf = n => MIME[ext(n)] || 'application/octet-stream';
const netErr = () => Object.assign(new Error('Connexion impossible : serveur injoignable ou accès direct refusé par le serveur.'), { code: 'net' });

const blobB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });
const authHeader = c => 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(c.user + ':' + (c.pass || ''))));
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const basePath = c => ('/' + (c.base || '')).replace(/\/+/g, '/').replace(/\/$/, '');
const joinP = (a, b) => (a === '/' ? '' : a.replace(/\/$/, '')) + '/' + b;
const parentP = p => p.replace(/\/[^/]+\/?$/, '') || '/';
const trimSlash = s => s.replace(/\/+$/, '');
const decodeSafe = s => { try { return decodeURIComponent(s); } catch { return s; } };
const davUrl = (c, p) => { const base = httpUrl(c.url); if (!base) throw new Error('Adresse WebDAV invalide.'); return base.replace(/\/$/, '') + basePath(c) + encPath(p); };

async function readBlob(r, mime, onprog) {   // lecture avec progression
  if (!r.body || !onprog) return new Blob([await r.arrayBuffer()], { type: mime });
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onprog(total ? got / total : null); }
  return new Blob(parts, { type: mime });
}
/* Requête WebDAV directe depuis le navigateur. En-têtes volontairement minimaux (Authorization, et Depth pour PROPFIND) :
   chaque en-tête supplémentaire doit être autorisé par le serveur lors du contrôle CORS (OPTIONS) et fait échouer la connexion.
   Pas de cache:'no-store' (il ajoute Cache-Control/Pragma), pas de Content-Type sur PUT (Blob sans type). */
const relayCfg = () => ({ url: String((D && D.relay && D.relay.url) || RELAY_URL || '').replace(/\/+$/, ''), tok: (D && D.relay && D.relay.tok) || '' });
const okRelayUrl = u => /^https:\/\/[^/]+/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u);
const relayOn = () => okRelayUrl(relayCfg().url);
const viaRelay = u => relayCfg().url + '/?u=' + encodeURIComponent(u);
const relayErr = r => { const k = r.headers.get('X-Relay-Error');
  return Object.assign(new Error(k === 'unreachable' ? 'Le relais n’a pas pu joindre ce serveur : vérifiez l’adresse (https://, adresse publique) et que le serveur est en ligne.'
    : k === 'origin' ? 'Le relais refuse ce site : l’adresse du site doit être indiquée dans worker.js (voir README).'
    : k === 'token' ? 'Le relais refuse le jeton : vérifiez-le dans Stockages → Relais (il doit être identique au secret RELAY_TOKEN de Cloudflare).'
    : 'Le relais a refusé cette adresse (seules les adresses https:// publiques sont relayées).'), { code: 'relay' }); };
async function dav0(c, method, p, body, headers = {}, tolerate = []) {
  /* En-tête fictif « x-bust » : lecture qui contourne le cache du navigateur (adresse + ?_=…), SANS en-tête de requête supplémentaire (Cache-Control/Pragma feraient échouer le contrôle CORS de nombreux serveurs).
     Indispensable pour les petits fichiers de synchronisation : sans cela, un serveur qui n'envoie aucune consigne de cache peut faire relire une copie périmée pendant des heures. */
  const bust = headers && headers['x-bust']; if (bust) { headers = { ...headers }; delete headers['x-bust']; }
  let url = davUrl(c, p); let r;
  if (bust && method === 'GET') url += (url.includes('?') ? '&' : '?') + '_=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const slow = Object.assign(new Error('Le cloud ne répond pas (délai dépassé).'), { code: 'timeout' });   // sans délai, une requête figée bloquerait la sauvegarde automatique indéfiniment
  const go = (u, rel) => fetch(u, { method, headers: { ...headers, Authorization: authHeader(c), ...(rel && relayCfg().tok ? { 'X-Relay-Token': relayCfg().tok } : {}) }, body: body ? new Blob([body]) : undefined, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', signal: method === 'GET' ? undefined : AbortSignal.timeout(120000 + (body && body.size || 0) / 20) });
  const relayed = async () => { let x; try { x = await go(viaRelay(url), true); } catch (e) { if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw slow; throw Object.assign(new Error('Connexion impossible : le serveur refuse l’accès direct et le relais du site est injoignable.'), { code: 'relay' }); } if (x.headers.get('X-Relay-Error')) throw relayErr(x); return x; };
  if (D.proxy) r = await api('/api/dav', { url, method, headers, auth: authHeader(c), b64: body && await blobB64(body) });
  else if (c.rm === 'relay') { if (!relayOn()) throw Object.assign(new Error('Ce lecteur est réglé « Toujours via le relais » mais aucun relais n’est indiqué dans les réglages.'), { code: 'relay' }); r = await relayed(); }
  else if (relayOn() && c.relay === true && c.rm !== 'direct') r = await relayed();
  else {
    try { r = await go(url); }
    catch (e) {   // accès direct refusé par le serveur : bascule automatique par le relais du site (retenue pour cette connexion)
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw slow;
      if (c.rm === 'direct') throw Object.assign(new Error('Connexion directe impossible : serveur injoignable ou accès refusé (CORS). Ce lecteur est réglé « Direct, sans relais ».'), { code: 'cors' });
      if (!relayOn()) throw netErr();
      r = await relayed(); c.relay = true; if (D.conns.includes(c)) save();
    }
  }
  if (tolerate.includes(r.status)) return r;
  const fail = (m, code) => Object.assign(new Error(m), { code });
  if (r.status === 401) throw fail('Identifiants refusés par le serveur (401) : vérifiez l’utilisateur et le mot de passe (avec Nextcloud, utilisez un « mot de passe d’application »).', 'auth');
  if (r.status === 403) throw fail('Accès refusé (403) : ce compte n’a pas le droit d’utiliser WebDAV ici.', 'auth');
  if (r.status === 404) throw fail('Dossier introuvable (404) : l’adresse WebDAV est incomplète ou incorrecte (Nextcloud : …/remote.php/dav/files/VOTRE-NOM/).', 'path');
  if (r.status === 405 || r.status === 501) throw fail('Ce serveur ne répond pas au protocole WebDAV à cette adresse (' + r.status + ').', 'path');
  if (!r.ok && r.status !== 207) throw fail('Erreur du serveur : ' + r.status + '.', 'http');
  return r;
}
/* ----- état en temps réel de chaque lecteur WebDAV (nuages de la barre des tâches) : orange = échange en cours, vert = tout va bien, rouge = problème ----- */
const DST = new Map(), dstId = c => c.id || c.url;
const dstGet = c => { const k = dstId(c); let s = DST.get(k); if (!s) { s = { busy: 0, ok: null, err: '', code: '', t: 0, n: 0, ops: 0 }; DST.set(k, s); } return s; };
const dstState = c => { const s = dstGet(c); return s.busy > 0 ? 'sy' : s.ok === false ? 'bad' : s.ok ? 'ok' : 'wait'; };
let dstTimer = 0; const dstDraw = () => { if (dstTimer) return; dstTimer = setTimeout(() => { dstTimer = 0; try { dstPaint(); } catch { /* barre pas encore prête */ } }, 120); };
async function dav(c, method, p, body, headers, tolerate) {
  const s = dstGet(c); s.busy++; s.ops++; dstDraw();
  try { const r = await dav0(c, method, p, body, headers, tolerate); s.ok = true; s.err = ''; s.code = ''; s.t = Date.now(); return r; }
  catch (e) { if (e && e.code === 'path') { s.ok = true; s.err = ''; } else { s.ok = false; s.err = String((e && e.message) || e); s.code = (e && e.code) || ''; } s.t = Date.now(); throw e; }
  finally { s.busy--; dstDraw(); }
}
const dstConns = () => (typeof D !== 'undefined' && D && D.conns ? D.conns : []).filter(c => c && (c.type === 'dav' || c.url));
const dstLabel = s => ({ sy: 'échange en cours', ok: 'connecté, tout va bien', bad: 'problème', wait: 'pas encore vérifié' })[s];
function dstPaint() {
  const box = document.getElementById('dst'); if (!box) return;
  const L = dstConns(), lk = typeof dlkIsOpen === 'function' && dlkIsOpen() && dlkItems().length > 0, on = L.length > 0 || lk;
  const hadTop = document.documentElement.classList.contains('hastop');
  box.hidden = !on; document.documentElement.classList.toggle('hastop', on);
  if (hadTop !== on && typeof window.fitAll === 'function') window.fitAll();   // la place disponible en haut (bandeau #dst) vient de changer : refaire tenir le contenu de chaque fenêtre (surtout en mode TV, où rien ne peut défiler à la télécommande)
  if (!on) return;
  const st = L.map(dstState), worst = st.includes('bad') ? 'bad' : st.includes('sy') ? 'sy' : st.every(x => x === 'ok') ? 'ok' : 'wait';
  box.className = 'dst ' + worst; box.setAttribute('aria-label', tr('État des lecteurs WebDAV'));
  box.replaceChildren(...L.map((c, i) => { const t = c.name + ' — ' + tr(dstLabel(st[i])); return el('button', { type: 'button', className: 'dcl i' + (i % 2) + ' ' + st[i], title: t, 'aria-label': t, onclick: () => dstWin() },
      ico(st[i] === 'bad' ? 'cloudx' : st[i] === 'sy' ? 'refresh' : 'cloud', 15), el('b', { nt: 1, textContent: ([...(c.name || '?')][0] || '?').toUpperCase() }), el('span', { className: 'dn', nt: 1, textContent: c.name })); }),
    ...(lk ? [btn('Refermer les dossiers', 'lock', () => { dlkClose(); toast('Dossiers refermés.', 2500); }, 'dlk-re', 'Refermer les dossiers verrouillés maintenant (le mot de passe sera redemandé)')] : []));
  if (DSTWIN && DSTWIN.isConnected) DSTWIN.draw();
}
let DSTWIN = null;
async function dstProbe(c) { try { await dav(c, 'PROPFIND', '/', null, { Depth: '0' }); } catch { /* l’état est déjà enregistré */ } }
function dstWin() {
  if (DSTWIN && DSTWIN.isConnected) { DSTWIN.closest('.win').hidden = false; return; }
  const box = el('div', { className: 'col dst-l' }); DSTWIN = box;
  box.draw = () => {
    const L = dstConns(), ago = t => { if (!t) return tr('jamais'); const d = Math.round((Date.now() - t) / 1000); return d < 5 ? tr('à l’instant') : d < 90 ? tr('il y a {0} s').replace('{0}', d) : tr('il y a {0} min').replace('{0}', Math.round(d / 60)); };
    box.replaceChildren(...(L.length ? L.map((c, i) => { const s = dstGet(c), t = dstState(c), host = (() => { try { return new URL(c.url).hostname; } catch { return ''; } })(), via = c.rm === 'relay' || (c.relay === true && c.rm !== 'direct') ? 'via le relais' : c.rm === 'direct' ? 'direct (sans relais)' : 'accès automatique';
      return el('div', { className: 'dst-r ' + t }, el('span', { className: 'dcl i' + (i % 2) + ' ' + t, nt: 1 }, ico(t === 'bad' ? 'cloudx' : t === 'sy' ? 'refresh' : 'cloud', 18)), el('div', { className: 'col grow tight' }, el('b', { nt: 1, textContent: c.name }), el('small', { className: 'mut' }, el('span', { nt: 1, textContent: host + ' · ' }), el('span', { textContent: via })),
        el('span', { className: 'dst-s' }, tr(dstLabel(t)), ' · ', tr('dernier échange') + ' ' + ago(s.t) + (s.ops ? ' · ' + s.ops + ' ' + tr('requête(s)') : '')), s.err ? el('small', { className: 'warn', nt: 1, textContent: s.err }) : null), btn('Tester maintenant', 'refresh', () => dstProbe(c), 'sm')); })
      : [el('p', { className: 'mut', textContent: 'Aucun lecteur WebDAV connecté.' })]));
  };
  box.draw();
  const w = win('État des lecteurs WebDAV', 'cloud', [el('p', { className: 'mut', textContent: 'Vert : le lecteur répond. Orange : un échange est en cours. Rouge : problème (réseau, identifiants, relais…). Mise à jour en temps réel ; vérification automatique toutes les minutes.' }), box], { w: 560, h: 420, onclose: () => { DSTWIN = null; } });
  const iv = setInterval(() => { if (!box.isConnected) clearInterval(iv); else box.draw(); }, 5000);
}
setInterval(() => { try { dstDraw(); } catch { /* facultatif */ } }, 15000);   // expiration de l’ouverture des dossiers verrouillés
setInterval(() => { if (document.hidden || typeof D === 'undefined' || !D) return; for (const c of dstConns()) if (!dstGet(c).busy && Date.now() - dstGet(c).t > 55000) dstProbe(c); }, 20000);
/* Test + diagnostic. « injoignable » / « CORS » se distinguent avec une requête no-cors (réponse opaque, n'échoue que si le serveur est
   inatteignable). Une requête simple SANS en-tête personnalisé réussit seulement si le serveur envoie Access-Control-Allow-Origin :
   cela sépare « aucun CORS » de « CORS présent mais requête préliminaire OPTIONS refusée ». */
const isPrivateHost = h => /^(localhost|.*\.local|.*\.lan|.*\.home)$/i.test(h) || /^(10\.|192\.168\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h);
async function testConn(c) {
  try { await dav(c, 'PROPFIND', '/', null, { Depth: '0' }); return { ok: true }; }
  catch (e) {
    if (e.code !== 'net') return { ok: false, code: e.code || 'http', msg: e.message };
    const url = davUrl(c, '/'), lan = isPrivateHost(new URL(url).hostname);
    let reach = true;
    try { await fetch(url, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch { reach = false; }
    const lanNote = lan ? ' Adresse du réseau local : Chrome peut demander d’autoriser l’accès au réseau local (acceptez), et la réponse OPTIONS doit contenir « Access-Control-Allow-Private-Network: true ».' : '';
    if (!reach) return { ok: false, code: 'unreach', msg: 'Serveur injoignable : vérifiez l’adresse, que le serveur est allumé et que son certificat HTTPS est valide (un certificat auto-signé est refusé par le navigateur).' + lanNote };
    let plain = true; try { await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch { plain = false; }
    return plain
      ? { ok: false, code: 'cors', stage: 'preflight', msg: 'Le serveur refuse l’accès direct depuis un site web. Le relais n’est pas configuré : saisissez son adresse dans Stockages → Relais.' + lanNote }
      : { ok: false, code: 'cors', stage: 'none', msg: 'Le serveur répond mais n’envoie pas d’en-tête CORS autorisant ce site (' + location.origin + ') : configurez le relais dans Stockages → Relais.' + lanNote };
  }
}
/* Corps de PROPFIND explicite : certains serveurs répondent « 204 » ou rien à une requête sans corps (la norme l'autorise, mais ils exigent ce que font les clients usuels). */
const PF_BODY = '<?xml version="1.0" ?><D:propfind xmlns:D=\'DAV:\'><D:prop><D:displayname/><D:getlastmodified/><D:creationdate/><D:getcontentlength/><D:resourcetype/><D:getcontenttype/></D:prop></D:propfind>';   // mêmes propriétés que rclone
const PF_HDR = { 'Content-Type': 'application/xml; charset=utf-8' };
const ALL_STATUS = Array.from({ length: 400 }, (_, i) => i + 200);
/* Diagnostic d'un lecteur : ce que le serveur répond vraiment à la liste d'un dossier (jamais le mot de passe ni le jeton). */
async function davDiag(c, p = '/') {
  const pp = p.endsWith('/') ? p : p + '/', L = [];
  L.push('Lecteur : ' + (c.name || hostOf(c.url)) + ' · utilisateur : ' + (c.user ? c.user.length + ' caractères' : 'vide') + ' · mot de passe / jeton : ' + (c.pass ? c.pass.length + ' caractères' : 'vide'));
  L.push('Version de la page : ' + ((document.querySelector('script[src*="app.js"]') || {}).src || '?').replace(/^.*\?v=/, '') + ' (attendue : 20261206y)');
  try { L.push('Adresse demandée : ' + davUrl(c, pp)); } catch (e) { L.push(e.message); }
  L.push('Chemin : ' + pp + ' · accès : ' + (D.proxy ? 'passerelle' : c.rm === 'relay' ? 'toujours par le relais' : c.rm === 'direct' ? 'direct, sans relais' : c.relay === true ? 'par le relais' : 'direct (puis relais si refusé)'));
  const probe = async (label, method, body, hdrs, cc = c) => {
    try {
      const r = await dav(cc, method, pp, body, hdrs, ALL_STATUS), txt = await r.text(), ct = r.headers.get('content-type') || '?';
      const x = new DOMParser().parseFromString(txt, 'text/xml'), rs = x.getElementsByTagName('parsererror').length ? [] : [...x.getElementsByTagNameNS('*', 'response')];
      const ru = r.headers.get('x-relay-up');
      L.push('— ' + label + ' : HTTP ' + r.status + ' · type ' + ct + ' · ' + txt.length + ' caractères' + (rs.length ? ' · ' + rs.length + ' entrée(s)' : '') + (ru ? ' · relais : ' + ru : ''));
      return { r, txt, rs };
    } catch (e) { L.push('— ' + label + ' : échec (' + e.message + ')'); return null; }
  };
  const a = await probe('PROPFIND sans corps (par défaut)', 'PROPFIND', null, { Depth: '1' });
  const b = await probe('PROPFIND avec corps XML (comme rclone)', 'PROPFIND', PF_BODY, { Depth: '1', ...PF_HDR });
  const d0 = await probe('PROPFIND profondeur 0 (le dossier seul)', 'PROPFIND', PF_BODY, { Depth: '0', ...PF_HDR });
  const best = [b, a].find(z => z && z.rs.length);
  if (best) {
    const me = trimSlash(decodeSafe(new URL(davUrl(c, pp)).pathname)); let shown = 0;
    L.push('Entrées reçues (la 1re est en général le dossier lui-même) :');
    for (const e of best.rs) {
      const href = (e.getElementsByTagNameNS('*', 'href')[0] || {}).textContent || '', hp = trimSlash(decodeSafe(new URL(href || '/', davUrl(c, pp)).pathname)), dir = e.getElementsByTagNameNS('*', 'collection').length > 0;
      if (shown++ < 15) L.push('  ' + (hp === me ? '[dossier lui-même, ignoré] ' : dir ? '[dossier] ' : '[fichier] ') + hp);
    }
    if (best.rs.length > 15) L.push('  … et ' + (best.rs.length - 15) + ' autre(s)');
    L.push(best.rs.length <= 1 ? 'Le serveur ne renvoie aucun fichier pour ce dossier avec ces identifiants : vérifiez que le jeton donne accès à ce dossier (côté fournisseur) et le « dossier de départ » du lecteur.' : 'Le serveur renvoie bien des éléments' + (best === b && !(a && a.rs.length) ? ' (seulement avec le corps XML : l’application le réessaie automatiquement).' : '.'));
  } else {
    if (c.relay === true) for (const m of ['ref', 'ref,noct', 'ua', 'ref,noct,ua', 'ae'])   // le relais imite d'autres clients : on voit lequel obtient une vraie réponse
      await probe('essai relais « ' + m + ' »', 'PROPFIND', PF_BODY, { Depth: '1', ...PF_HDR, 'X-Relay-Mode': m });
    if (c.relay === true) await probe('TEST avec un faux mot de passe (volontaire)', 'PROPFIND', PF_BODY, { Depth: '1', ...PF_HDR }, { ...c, pass: 'faux-mot-de-passe-test' });
    const g = await probe('GET (lecture simple du dossier)', 'GET', null, {});
    if (g && g.txt) L.push('  début : ' + g.txt.slice(0, 300).replace(/\s+/g, ' '));
    const st = x => x && x.r ? x.r.status : 0;
    if (d0 && st(d0) >= 200 && st(d0) < 300 && (st(a) >= 500 || st(b) >= 500)) L.push(tr('Interprétation : l’identifiant est accepté (la profondeur 0 répond bien), mais le serveur coupe la connexion quand on lui demande la LISTE des éléments du dossier (Cloudflare, côté relais, l’affiche « 520 »). Ce n’est donc ni le mot de passe ni le relais : c’est la réponse du serveur à cette liste, souvent à cause d’un dossier trop gros. Essayez un sous-dossier plus petit comme « dossier de départ » du lecteur (par exemple /Documents), puis relancez ce diagnostic.'));
    L.push('Aucune liste WebDAV reconnue. Si tous les essais répondent 204 ou vide, le serveur accepte le jeton mais ne donne rien : vérifiez le jeton et l’espace qu’il couvre (côté fournisseur).');
  }
  const out = L.join('\n');
  win('Diagnostic WebDAV', 'cloud', [el('pre', { className: 'diag', textContent: out }), el('div', { className: 'row' }, btn('Copier', 'copy', () => copyText(out)))], { w: 640, h: 460 });
}
/* ===================== Dossiers verrouillés (bureau) =====================
   Un mot de passe protège des dossiers de vos lecteurs WebDAV (ex. dossiers de sauvegarde du bureau et de Pense-Bête) : tant qu’il n’est pas saisi, le bureau refuse de les ouvrir, d’y lire ou écrire,
   et de les supprimer, déplacer ou renommer (ni eux, ni un dossier parent). Protection de l’application : un autre logiciel WebDAV, lui, n’est pas concerné ; les données restent chiffrées là où elles le sont déjà.
   Réouverture automatique : 10 minutes après la dernière autorisation. */
const DLK = { open: 0, TTL: 10 * 60000, pend: null };
const dlkItems = () => (D && D.dlk && D.dlk.items) || [];
const dlkNorm = p => '/' + String(p || '').split('/').filter(Boolean).join('/');
const dlkUnder = (p, root) => p === root || p.startsWith(root === '/' ? '/' : root + '/');
const dlkHash = async (pw, saltB64) => { const salt = Uint8Array.from(atob(saltB64), ch => ch.charCodeAt(0)); const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']); return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, 256)))); };
const dlkIsOpen = () => !!DLK.open && Date.now() - DLK.open < DLK.TTL;
const dlkHit = (c, p, anc) => { if (!dlkItems().length || dlkIsOpen()) return null; const q = dlkNorm(p); return dlkItems().find(l => l.c === c.id && (dlkUnder(q, l.p) || (anc && dlkUnder(l.p, q)))) || null; };
const dlkIs = (c, p) => dlkItems().some(l => l.c === c.id && l.p === dlkNorm(p));
async function dlkAsk(note) {
  if (DLK.pend) return DLK.pend;
  DLK.pend = (async () => {
    const v = await dialog('Dossier verrouillé', [{ k: 'p', label: 'Mot de passe des dossiers verrouillés', type: 'password', req: true, max: 300 }], 'Ouvrir', { note: note || 'Ces dossiers sont masqués : ils n’apparaissent pas dans l’explorateur ni dans les sélecteurs de dossier. Entrez le mot de passe pour les afficher à nouveau (ils se masquent de nouveau après 10 minutes). Le bureau et ses applications continuent de les utiliser normalement.' });
    if (!v) return false;
    if (await dlkHash(v.p, D.dlk.s) !== D.dlk.h) { toast('Mot de passe incorrect.', 4000); return false; }
    DLK.open = Date.now(); dstDraw(); dlkNotify(); toast('Dossiers masqués affichés (ils se masquent de nouveau après 10 minutes).', 3500); return true;
  })().finally(() => { DLK.pend = null; });
  return DLK.pend;
}
async function dlkGate(c, p, anc, quiet) {
  const h = dlkHit(c, p, anc); if (!h) { if (DLK.open) DLK.open = Date.now(); return; }
  if (quiet || !(await dlkAsk())) throw Object.assign(new Error('Dossier verrouillé : mot de passe requis.'), { dlk: true });
}
const dlkClose = () => { DLK.open = 0; dstDraw(); dlkNotify(); };
const DLKCB = new Set();   // fenêtres qui doivent se redessiner quand les dossiers masqués sont affichés ou masqués de nouveau
const dlkNotify = () => { for (const f of [...DLKCB]) { try { if (f() === false) DLKCB.delete(f); } catch { DLKCB.delete(f); } } };
const dlkHidden = (c, path) => !dlkIsOpen() && dlkIs(c, path);   // dossier masqué en ce moment
window.memoDeskHidden = (cid, path) => !dlkIsOpen() && dlkItems().some(l => l.c === cid && dlkUnder(dlkNorm(path), l.p));   // masqué = ce dossier OU un dossier qui le contient est verrouillé   // utilisé par le sélecteur de fichiers de Pense-Bête (fenêtre du bureau)
async function dlkNewPw() {
  const v = await dialog('Mot de passe des dossiers verrouillés', [{ k: 'p', label: 'Nouveau mot de passe (6 caractères minimum)', type: 'password', req: true, max: 300 }, { k: 'p2', label: 'Confirmer', type: 'password', req: true, max: 300 }], 'Créer', { note: 'Un seul mot de passe pour tous les dossiers verrouillés du bureau. Notez-le : il ne peut pas être récupéré.', check: x => x.p.length < 6 ? 'Mot de passe : 6 caractères minimum.' : x.p !== x.p2 ? 'Les deux mots de passe sont différents.' : '' });
  if (!v) return false; const sb = crypto.getRandomValues(new Uint8Array(16)), s = btoa(String.fromCharCode(...sb)); D.dlk = { s, h: await dlkHash(v.p, s), items: dlkItems() }; save(); return true;
}
async function dlkToggle(c, path) {   // verrouille ou déverrouille (mot de passe) un dossier de ce lecteur
  const p = dlkNorm(path); if (p === '/') return toast('Choisissez un dossier : la racine du lecteur ne peut pas être verrouillée.', 5000);
  if (dlkIs(c, p)) {
    const v = await dialog('Retirer le verrou', [{ k: 'p', label: 'Mot de passe des dossiers verrouillés', type: 'password', req: true, max: 300 }], 'Retirer le verrou', { danger: true, note: c.name + ' · ' + p }); if (!v) return false;
    if (await dlkHash(v.p, D.dlk.s) !== D.dlk.h) { toast('Mot de passe incorrect.', 4000); return false; }
    D.dlk.items = dlkItems().filter(l => !(l.c === c.id && l.p === p)); save(); toast('Verrou retiré.', 3000); return true;
  }
  if (dlkItems().length && !dlkIsOpen() && !(await dlkAsk('Entrez le mot de passe des dossiers verrouillés pour en verrouiller un autre.'))) return false;
  if (!D.dlk || !D.dlk.h) { if (!await dlkNewPw()) return false; }
  D.dlk.items = [...dlkItems(), { c: c.id, p }]; save(); DLK.open = 0; dstDraw(); dlkNotify(); toast(tr('Dossier verrouillé et masqué : {0}. Pour le revoir : « Afficher les dossiers masqués » (mot de passe).').replace('{0}', p), 6000); return true;
}
async function dlkChangePw() {
  const o = await dialog('Changer le mot de passe des dossiers', [{ k: 'o', label: 'Mot de passe actuel', type: 'password', req: true, max: 300 }, { k: 'n', label: 'Nouveau mot de passe (6 caractères minimum)', type: 'password', req: true, max: 300 }, { k: 'n2', label: 'Confirmer', type: 'password', req: true, max: 300 }], 'Changer', { check: x => x.n.length < 6 ? 'Mot de passe : 6 caractères minimum.' : x.n !== x.n2 ? 'Les deux mots de passe sont différents.' : '' }); if (!o) return;
  if (await dlkHash(o.o, D.dlk.s) !== D.dlk.h) return toast('Mot de passe incorrect.', 4000);
  const sb = crypto.getRandomValues(new Uint8Array(16)), s = btoa(String.fromCharCode(...sb)); D.dlk = { s, h: await dlkHash(o.n, s), items: dlkItems() }; save(); toast('Mot de passe changé.', 3000);
}
/* Fournisseurs de contenus (Réglages) : D.prov[type] = liste ORDONNÉE des fournisseurs activés ; absente = tous, dans l'ordre par défaut. Le premier est essayé en premier. */
const PROV = {
  lyr: { lrclib: ['LRCLIB', 'paroles synchronisées possibles'], lyrovh: ['lyrics.ovh', 'texte seul'] },
  mcov: { itunes: ['iTunes', 'pochette d’album'], mb: ['MusicBrainz + Cover Art Archive', 'pochette d’album'], adb: ['TheAudioDB', 'photo de l’artiste'] },
  fcov: { itunes: ['Apple TV / iTunes', 'affiches françaises'], tvmaze: ['TVmaze', 'séries'], imdb: ['IMDb', 'affiche d’origine'] },
  fsum: { itunes: ['Apple TV', 'films, séries, émissions'], wiki: ['Wikipédia', 'toutes langues'], tvmaze: ['TVmaze', 'séries, en anglais'] }
};
/* Fournisseurs ajoutés à la main : D.provx[type] = [{ id, name, url, path }] ; ils s'utilisent dans les mêmes listes que les autres, sous l'identifiant « x:<id> ». */
const provX = (k, id) => ((D && D.provx && D.provx[k]) || []).find(x => 'x:' + x.id === id);
const provAll = k => [...Object.keys(PROV[k]), ...((D && D.provx && D.provx[k]) || []).map(x => 'x:' + x.id)];
const provList = k => { const all = provAll(k), cur = D && D.prov && Array.isArray(D.prov[k]) ? D.prov[k] : all; return cur.filter((x, i) => all.includes(x) && cur.indexOf(x) === i); };
const provInfo = (k, id) => PROV[k][id] || (provX(k, id) ? [provX(k, id).name, 'fournisseur ajouté'] : [id, '']);
/* Appel d'un fournisseur ajouté : {q} {artist} {title} {year} {lang} sont remplacés (encodés) dans l'adresse ; « path » désigne le résultat dans la réponse JSON (ex. results.0.artworkUrl100, ou lyrics) ; vide = la réponse entière (texte). */
const provUrl = (tpl, v) => String(tpl).replace(/\{(q|artist|title|year|lang)\}/g, (_, n) => encodeURIComponent(v[n] == null ? '' : v[n]));
const provPick = (o, path) => String(path || '').split('.').filter(Boolean).reduce((x, p) => x == null ? x : x[p], o);
async function provCall(x, v, fetcher) {
  const u = provUrl(x.url, v); if (!/^https:\/\//i.test(u)) throw new Error('Adresse https:// requise.');
  const r = await (fetcher || fetch)(u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(x.name + ' a répondu « ' + r.status + ' ».');
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* texte brut */ }
  const val = x.path ? provPick(j, x.path) : (j != null && typeof j !== 'object' ? j : t);
  return val == null ? '' : typeof val === 'string' ? val : typeof val === 'number' ? String(val) : '';
}
function provBox() {   // section des Réglages
  const T = [['lyr', 'Paroles (radio)', 'https://api.lyrics.ovh/v1/{artist}/{title}', 'lyrics'], ['mcov', 'Covers de musique (radio)', 'https://exemple.org/api/pochette?q={q}', 'results.0.image'],
    ['fcov', 'Covers de films et séries', 'https://exemple.org/api/affiche?q={q}&year={year}', 'results.0.poster'], ['fsum', 'Résumés de films et séries', 'https://exemple.org/api/resume?q={q}&year={year}&lang={lang}', 'summary']];
  const box = el('div', { className: 'col provbox' });
  const set = (k, l) => { D.prov = D.prov || {}; D.prov[k] = l; save(); try { COVER_MEM.clear(); } catch { /* rien */ } if (k === 'fsum') for (const c of Object.values(D.covers || {})) if (c) delete c.dw; draw(); };   // résumés : nouvelle recherche à la prochaine ouverture
  const addX = async (k, title, exUrl, exPath) => {
    const cur = (D.provx && D.provx[k]) || []; if (cur.length >= 5) return toast('Cinq fournisseurs ajoutés au maximum par type.', 4000);
    const r = await dialog('Ajouter un fournisseur', [
      { k: 'n', label: 'Nom du fournisseur', req: true, max: 40 },
      { k: 'u', label: 'Adresse de recherche (https://…)', req: true, max: 400, ph: exUrl },
      { k: 'p', label: 'Chemin du résultat dans la réponse JSON (vide = réponse entière)', max: 120, ph: exPath }], 'Ajouter',
      { note: tr(title) + ' — ' + tr('Dans l’adresse, {q} (titre complet), {artist}, {title}, {year} et {lang} sont remplacés par la recherche. Le serveur doit autoriser les appels depuis un navigateur (CORS). Seule la recherche lui est envoyée. Exemple de chemin : results.0.image'),
        check: v => !/^https:\/\//i.test(v.u.trim()) ? 'Adresse : https:// requis.' : !/\{(q|artist|title)\}/.test(v.u) ? 'Adresse : ajoutez au moins {q}, {artist} ou {title}.' : (D.provx && D.provx[k] || []).some(x => x.name.toLowerCase() === v.n.trim().toLowerCase()) ? 'Ce nom existe déjà.' : '' });
    if (!r) return;
    const id = Math.random().toString(36).slice(2, 8); D.provx = D.provx || {}; D.provx[k] = [...cur, { id, name: r.n.trim().slice(0, 40), url: r.u.trim().slice(0, 400), path: r.p.trim().slice(0, 120) }];
    set(k, [...provList(k), 'x:' + id]); toast('Fournisseur ajouté.');
  };
  const delX = (k, id) => { D.provx[k] = D.provx[k].filter(x => 'x:' + x.id !== id); set(k, provList(k).filter(x => x !== id)); };
  const draw = () => {
    box.replaceChildren(...T.map(([k, title, exUrl, exPath]) => {
      const all = provAll(k), on = provList(k), off = all.filter(x => !on.includes(x)), rows = [...on, ...off];
      return el('div', { className: 'provgrp' }, el('b', { textContent: title }), ...rows.map(id => {
        const isOn = on.includes(id), pos = on.indexOf(id), x = !PROV[k][id], inf = provInfo(k, id);
        return el('div', { className: 'row tight provrow' },
          el('label', { className: 'row tight grow' }, el('input', { type: 'checkbox', checked: isOn, onchange: e => set(k, e.target.checked ? [...on, id] : on.filter(y => y !== id)) }),
            el('span', {}, el('b', { nt: 1, textContent: inf[0] }), el('small', { className: 'mut', textContent: ' — ' + tr(inf[1]) }))),
          Object.assign(btn('', 'up', () => { const l = [...on]; [l[pos - 1], l[pos]] = [l[pos], l[pos - 1]]; set(k, l); }, '', 'Monter (essayé plus tôt)'), { disabled: !isOn || pos < 1 }),
          Object.assign(btn('', 'down', () => { const l = [...on]; [l[pos + 1], l[pos]] = [l[pos], l[pos + 1]]; set(k, l); }, '', 'Descendre (essayé plus tard)'), { disabled: !isOn || pos >= on.length - 1 }),
          x ? btn('', 'x', () => delX(k, id), '', 'Supprimer ce fournisseur') : '');
      }), on.length ? '' : el('small', { className: 'mut', textContent: 'Aucun fournisseur activé : cette fonction ne trouvera rien.' }),
      el('div', { className: 'row' }, btn('Ajouter un fournisseur…', 'plus', () => addX(k, title, exUrl, exPath), '', 'Ajouter un service de recherche de votre choix (adresse + chemin du résultat)')));
    }), el('div', { className: 'row' }, btn('Rétablir les fournisseurs par défaut', 'undo', () => { D.prov = {}; save(); try { COVER_MEM.clear(); } catch { /* rien */ } draw(); }, '', 'Remet tous les fournisseurs, dans l’ordre d’origine')));
  };
  draw();
  return el('details', { className: 'frm' }, el('summary', { textContent: 'Fournisseurs de covers, résumés et paroles' }),
    el('small', { className: 'mut', textContent: 'Cochez les services à utiliser et classez-les : le premier est essayé en premier. Seule la recherche (titre, artiste, année) leur est envoyée. Les changements sont enregistrés tout de suite. Vous pouvez aussi ajouter vos propres services.' }), box);
}
function dlkBox() {   // section des Réglages
  const box = el('div', { className: 'col' });
  const draw = () => {
    const conns = (D.conns || []).filter(c => c.type === 'dav' || c.url), L = dlkItems();
    box.replaceChildren(el('b', { textContent: 'Dossiers verrouillés' }),
      el('small', { className: 'mut', textContent: 'Protégez par mot de passe des dossiers de vos lecteurs (par exemple les dossiers de sauvegarde du bureau et de Pense-Bête) : un dossier verrouillé est simplement masqué : il disparaît de l’explorateur et des sélecteurs de dossier tant que le mot de passe n’est pas saisi (bouton « Afficher les dossiers masqués » dans l’explorateur). Le bureau et ses applications (Pense-Bête, sauvegardes, lecteurs, chat…) continuent de l’utiliser normalement. Masquage dans l’application seulement : un autre logiciel WebDAV voit le dossier.' }),
      ...(L.length ? L.map(l => { const c = conns.find(x => x.id === l.c); return el('div', { className: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' }, el('span', { nt: 1, textContent: '🔒' }), el('span', { className: 'grow', nt: 1, textContent: (c ? c.name : '?') + ' · ' + l.p }), c ? btn('Retirer', 'trash', async () => { if (await dlkToggle(c, l.p)) draw(); }, 'dng sm') : null); }) : [el('small', { className: 'mut', textContent: 'Aucun dossier verrouillé.' })]),
      el('div', { className: 'row tight' }, btn('Verrouiller un dossier…', 'lock', async () => {
        if (!conns.length) return toast('Ajoutez d’abord un lecteur WebDAV.', 4000);
        let c = conns[0]; if (conns.length > 1) { const v = await dialog('Verrouiller un dossier', [{ k: 'c', type: 'select', label: 'Lecteur', options: conns.map((x, i) => [String(i), x.name]) }], 'Choisir le dossier…'); if (!v) return; c = conns[+v.c]; }
        const path = await pickFolder(c, '/', 'Dossier à verrouiller'); if (path != null && await dlkToggle(c, path)) draw();
      }), L.length ? btn('Refermer maintenant', 'lock', () => { dlkClose(); toast('Dossiers refermés.', 2500); }) : null, L.length ? btn('Changer le mot de passe…', 'key', () => dlkChangePw()) : null));
  };
  draw(); return box;
}
const FS = {
  async list(c, p, o) {
    const view = !!(o && o.view);   // affichage pour l’utilisateur (explorateur, sélecteurs) : les dossiers verrouillés sont masqués ; les applications lisent et écrivent normalement
    if (view) await dlkGate(c, p, false, o && o.quiet);
    p = p.endsWith('/') ? p : p + '/';   // slash final : évite les redirections 301, interdites après un contrôle CORS
    const url = davUrl(c, p), parse = t => new DOMParser().parseFromString(t, 'text/xml'), isMs = d => d.getElementsByTagNameNS('*', 'multistatus').length > 0;
    let x = parse(await (await dav(c, 'PROPFIND', p, null, { Depth: '1' })).text());
    if (!isMs(x)) x = parse(await (await dav(c, 'PROPFIND', p, PF_BODY, { Depth: '1', ...PF_HDR })).text());   // réponse vide ou « 204 » : nouvel essai avec le corps XML que les clients usuels envoient
    if (!x.getElementsByTagNameNS('*', 'multistatus').length) throw Object.assign(new Error('Le serveur n’a pas répondu en WebDAV (réponse inattendue, ni liste ni erreur) : vérifiez l’adresse du lecteur et le jeton. Le bouton « Diagnostic » montre ce que le serveur répond.'), { code: 'path' });
    const me = trimSlash(decodeSafe(new URL(url).pathname)), out = [];
    for (const r of x.getElementsByTagNameNS('*', 'response')) {
      const g = t => (r.getElementsByTagNameNS('*', t)[0] || {}).textContent || '';
      const hp = trimSlash(decodeSafe(new URL(g('href'), url).pathname)); if (hp === me) continue;
      const dt = t => { const n = Date.parse(g(t)); return Number.isFinite(n) ? n : 0; };   // date de modification (standard) et de création (si le serveur la fournit)
      out.push({ name: hp.split('/').pop(), dir: r.getElementsByTagNameNS('*', 'collection').length > 0, size: +g('getcontentlength') || 0, mod: dt('getlastmodified'), cre: dt('creationdate') });
    }
    return view ? out.filter(x => !(x.dir && dlkHidden(c, joinP(p, String(x.name))))) : out;
  },
  async read(c, p, mime, onprog) { return readBlob(await dav(c, 'GET', p), mime, onprog); },
  async write(c, p, blob) { return dav(c, 'PUT', p, blob); },
  async mkdir(c, p) {
    const r = await dav(c, 'MKCOL', p.endsWith('/') ? p : p + '/', null, {}, [405, 409]);
    if (r.status === 405) throw new Error('Ce dossier existe déjà.');
    if (r.status === 409) throw new Error('Impossible de créer le dossier ici (dossier parent introuvable).');
  },
  async mkdirp(c, p) {   // comme mkdir, mais recrée aussi n'importe quel dossier parent manquant s'il le faut : le dossier de départ (« base »), ou même un dossier faisant partie de l'adresse du lecteur elle-même (ex. adresse « …/pcloud/MON-DOSSIER » saisie telle quelle, sans dossier de départ séparé) — utilisé pour la sauvegarde, pas pour la création manuelle d'un dossier dans l'explorateur
    try { await FS.mkdir(c, p); return; } catch (e) { if (!/dossier parent introuvable/.test(e.message)) throw e; }
    const u = new URL(httpUrl(c.url)), segs = (u.pathname + basePath(c) + p).split('/').filter(Boolean), c0 = { ...c, url: u.origin, base: '' };   // c0 : chemin absolu dès la racine du serveur (adresse comprise), pour recréer n'importe quel niveau manquant
    let cur = '';
    for (const seg of segs) { cur += '/' + seg; try { await FS.mkdir(c0, cur); } catch (e) { if (!/existe déjà/.test(e.message)) throw e; } }
  },
  async remove(c, p, dir) { await dav(c, 'DELETE', dir && !p.endsWith('/') ? p + '/' : p); },
  /* Lecture d'une PLAGE d'octets (Range) : utilisée par la Bibliothèque eBooks pour afficher tout de suite la première page d'un
     gros livre sans le télécharger en entier. Lève une erreur « norange » (jamais propagée telle quelle à l'utilisateur) dès que
     la plage n'est pas honorée (serveur qui l'ignore, ou n'expose pas Content-Range en CORS) : à charge de l'appelant de se
     replier alors sur une lecture complète habituelle (FS.read) — aucun des autres usages de FS n'est concerné par ce repli. */
  async rangeReq(c, p, rangeVal) {
    const r = await dav(c, 'GET', p, null, { Range: rangeVal }, [200, 206, 416]);
    if (r.status !== 206) { try { r.body && r.body.cancel(); } catch { /* rien */ } throw Object.assign(new Error('Plage HTTP non prise en charge par ce serveur.'), { code: 'norange' }); }
    const m = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/.exec(r.headers.get('content-range') || '');
    if (!m) { try { r.body && r.body.cancel(); } catch { /* rien */ } throw Object.assign(new Error('Réponse partielle sans Content-Range exploitable.'), { code: 'norange' }); }
    return { buf: await r.arrayBuffer(), start: +m[1], end: +m[2], total: m[3] === '*' ? 0 : +m[3] };
  },
  async transfer(c, method, from, to, dir) {   // MOVE / COPY WebDAV ; Overwrite: F = ne jamais écraser un élément existant
    const sl = (x) => dir && !x.endsWith('/') ? x + '/' : x;
    const r = await dav(c, method, sl(from), null, { Destination: davUrl(c, sl(to)), Overwrite: 'F' }, [403, 405, 409, 412, 423, 501]);
    const why = { 412: 'un élément du même nom existe déjà à destination.', 409: 'dossier de destination introuvable.', 403: 'refusé par le serveur (droits insuffisants).', 423: 'élément verrouillé par le serveur.', 405: 'ce serveur ne gère pas cette opération.', 501: 'ce serveur ne gère pas cette opération.' }[r.status];
    if (why) throw new Error(why[0].toUpperCase() + why.slice(1));
  }
};
const getBlob = (t, onprog) => t.blob ? Promise.resolve(t.blob) : FS.read(t.c, t.path, mimeOf(t.name), onprog);

const copyText = async t => { try { await navigator.clipboard.writeText(t); toast('Copié.'); } catch (e) { toast('Copie impossible : sélectionnez le texte.'); } };
function connWin(addNew) {
  let edit = null, busy = false, ic = { img: '', custom: false };
  const F = {
    url: el('input', { placeholder: 'Adresse du serveur  (ex. cloud.exemple.com/dav)', maxLength: 500, inputMode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: false }),
    user: el('input', { placeholder: 'Nom d’utilisateur', maxLength: 200, autocomplete: 'off', autocapitalize: 'off', spellcheck: false }),
    pass: el('input', { type: 'password', placeholder: 'Mot de passe', maxLength: 500, autocomplete: 'new-password', onkeydown: e => { if (e.key === 'Enter') go(); } }),
    name: el('input', { placeholder: 'Nom affiché (facultatif)', maxLength: 60 }), site: el('input', { placeholder: 'Site du fournisseur (facultatif, ex. https://mon-cloud.exemple.com)', maxLength: 300, inputMode: 'url', autocapitalize: 'off', spellcheck: false }), base: el('input', { placeholder: 'Dossier de départ (facultatif, ex. /musique)', maxLength: 300 }),
    rm: el('select', { 'aria-label': tr('Accès au serveur') }, ...[['auto', 'Automatique : direct, puis relais si le serveur refuse'], ['direct', 'Direct, sans relais (ex. rclone, Nextcloud…)'], ['relay', 'Toujours via le relais']].map(([v, t]) => el('option', { value: v, textContent: t })))
  };
  F.rm.value = 'auto';
  const msg = el('div', { className: 'warn', hidden: true }), msgAct = el('div', { className: 'row tight' }), list = el('div', { className: 'col' });
  const showMsg = (t, ...acts) => { msg.hidden = !t; msg.textContent = t || ''; msgAct.replaceChildren(...acts); };
  const pv = el('div', { className: 'pv' }), pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  const drawPrev = () => pv.replaceChildren(appIcon(ic.img ? { name: F.name.value || '?', img: ic.img } : { name: F.name.value || '?', icon: 'cloud', c: ['#35c8ea', '#3a7bd5'] }, 44), el('small', { className: 'mut', textContent: ic.img ? (ic.custom ? 'Icône personnalisée' : 'Icône détectée') : 'Aucune icône : un nuage par défaut est utilisé' }));
  const iconSrc = () => { const s = F.site.value.trim() || F.url.value.trim(); if (!s) return ''; return httpUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s) || ''; };
  const detect = async quiet => { const h = iconSrc(); if (!h) return quiet || toast('Saisissez d’abord l’adresse du site du fournisseur (Options) ou du serveur.'); if (!quiet) toast('Recherche de l’icône…', 2000); const g = await detectIcon(h); if (g) { ic = { img: g, custom: false }; drawPrev(); } else if (!quiet) toast('Aucune icône trouvée : importez la vôtre.', 5000); return g; };
  pick.onchange = async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return toast('Format non pris en charge (PNG, JPEG, WebP, GIF).'); try { ic = { img: await shrink(f, 80), custom: true }; drawPrev(); } catch { toast('Image illisible.'); } };
  const reset = () => { edit = null; for (const k in F) F[k].value = ''; F.rm.value = 'auto'; F.pass.placeholder = 'Mot de passe'; ic = { img: '', custom: false }; drawPrev(); showMsg(''); };
  const normUrl = v => { v = v.trim(); if (!v) return ''; if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(v) ? 'http://' : 'https://') + v; return v; };
  const build = () => {
    const c = { id: edit ? edit.id : uid(), type: 'dav', name: F.name.value.trim(), url: '', user: F.user.value.trim(), pass: F.pass.value || (edit ? edit.pass : ''), base: F.base.value.trim(), site: '' };
    if (!c.user) { toast('Nom d’utilisateur requis.'); F.user.focus(); return null; }
    c.url = normUrl(F.url.value); const h = httpUrl(c.url);
    if (!h || !(/^https:\/\//i.test(h) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(h))) { toast('Adresse invalide : une adresse https:// est requise.'); F.url.focus(); return null; }
    const sv = F.site.value.trim() && (/^https?:\/\//i.test(F.site.value.trim()) ? F.site.value.trim() : 'https://' + F.site.value.trim()), sh = sv && /^https:\/\//i.test(sv) && httpUrl(sv);
    if (sv && !sh) { toast('Site du fournisseur : adresse https:// invalide.'); F.site.focus(); return null; }
    c.site = sh || ''; c.img = ic.img || ''; c.url = h; c.name = c.name || new URL(h).hostname; c.rm = F.rm.value === 'direct' || F.rm.value === 'relay' ? F.rm.value : 'auto'; if (c.rm === 'auto' && edit && edit.url === h && edit.relay === true && (edit.rm || 'auto') === 'auto') c.relay = true;
    return c;
  };
  const store = c => { D.conns = edit ? D.conns.map(x => x.id === edit.id ? c : x) : [...D.conns, c]; save(); if (!c.img && !edit) detectIconFor(c); };
  const detectIconFor = async c => { const s = c.site || c.url, g = s && await detectIcon(s).catch(() => ''); if (g && !c.img && D.conns.includes(c)) { c.img = g; save(); renderDesk(); refresh(); } };
  async function go() {
    if (busy) return; const c = build(); if (!c) return;
    busy = true; showMsg('Test de la connexion…');
    const r = await testConn(c); busy = false;
    if (r.ok) { store(c); reset(); draw(); toast('Connecté. Identifiants enregistrés (chiffrés) : plus besoin de les ressaisir.', 4500); return explorer(c); }
    showMsg(r.msg,
      ...(r.code === 'cors' || r.code === 'relay' ? [btn('Configurer le relais', 'key', relayWin)] : []), btn('Enregistrer quand même', 'save', () => { store(c); reset(); draw(); toast('Connexion enregistrée sans test.'); }), btn('Réessayer', 'refresh', go));
  }
  const draw = () => list.replaceChildren(...(D.conns.length ? D.conns.map(c => el('div', { className: 'card' }, connIcon(c, 36),
    el('div', { className: 'grow' }, el('div', { className: 'row tight' }, el('b', { textContent: c.name }), el('span', { className: 'chip', textContent: 'WebDAV' })),
      el('small', { className: 'mut', textContent: c.url + ' · ' + c.user }),
      el('div', { className: 'row tight' }, btn('Ouvrir', 'folder', () => explorer(c), 'pri'),
        btn(D.desk.includes('c:' + c.id) ? 'Retirer du bureau' : 'Raccourci sur le bureau', D.desk.includes('c:' + c.id) ? 'x' : 'plus', () => toggleDesk(connApp('c:' + c.id))),
        btn('Site du fournisseur', 'ext', () => openProvider(c), '', 'Ouvrir le site officiel de ce fournisseur dans un nouvel onglet'),
        btn('Diagnostic', 'search', () => davDiag(c), '', 'Voir ce que le serveur répond réellement (sans afficher le mot de passe)'),
        btn('Modifier', 'edit', () => { edit = c; for (const k in F) F[k].value = c[k] || ''; F.rm.value = c.rm || 'auto'; ic = { img: c.img || '', custom: /^data:/.test(c.img || '') }; drawPrev(); F.pass.value = ''; F.pass.placeholder = 'Mot de passe (vide = inchangé)'; showMsg(''); form.open = true; }),
        btn('Supprimer', 'trash', async () => { if (await confirmBox('Supprimer la connexion « ' + c.name + ' » et son mot de passe enregistré ?', 'Supprimer', true)) { D.conns = D.conns.filter(x => x !== c); D.desk = D.desk.filter(x => x !== 'c:' + c.id); save(); renderDesk(); draw(); } }, 'dng'))))) : [el('p', { className: 'mut', textContent: 'Aucun stockage connecté. Renseignez ci-dessous l’adresse de votre serveur WebDAV, votre nom d’utilisateur et votre mot de passe : la connexion restera enregistrée (chiffrée) dans votre session.' })]));
  const form = el('details', { className: 'frm', open: !D.conns.length || addNew === true }, el('summary', { textContent: 'Ajouter ou modifier une connexion WebDAV' }),
    el('div', { className: 'col' },
      F.url, el('div', { className: 'fgrid' }, F.user, F.pass), el('details', { className: 'opt' }, el('summary', { textContent: 'Options' }), el('div', { className: 'fgrid' }, F.name, F.base), F.site, el('label', { className: 'fld' }, el('span', { className: 'mut', textContent: 'Accès au serveur' }), F.rm),
        el('div', { className: 'row tight' }, pv, btn('Détecter l’icône', 'search', () => detect(false), '', 'Chercher l’icône du site du fournisseur'), btn('Importer une icône…', 'upload', () => pick.click()), ...capBtn(d => { ic = { img: d, custom: true }; drawPrev(); }), btn('Retirer', 'x', () => { ic = { img: '', custom: false }; drawPrev(); }), pick)),
      msg, msgAct, el('div', { className: 'row end' }, btn('Annuler', '', reset), btn('Se connecter', 'check', go, 'pri')),
      el('small', { className: 'mut', textContent: 'Le mot de passe est chiffré (AES-256) dans votre profil. Si le serveur n’accepte pas les connexions directes depuis un site web, le site passe automatiquement par son relais (vos identifiants y transitent sans être enregistrés).' })));
  drawPrev(); VIEWS.add(draw);
  win('Stockages cloud', 'cloud', [pin(el('div', { className: 'row' }, btn('Relais…', 'key', relayWin, '', 'Adresse et jeton du relais Cloudflare'), btn('Lecteurs (accès rapide)', 'cloud', drivesWin, '', 'Fenêtre d’accès rapide à vos lecteurs WebDAV'))), list, form], { w: 660, h: 540, onclose: () => VIEWS.delete(draw) });
  draw();
}

/* Relais Cloudflare : adresse + jeton secret, saisis une seule fois ici (jamais dans le dépôt), chiffrés dans le profil. */
async function probeRelay(url, tok) {
  const call = t => fetch(url + '/?ping=1', { headers: t ? { 'X-Relay-Token': t } : {}, credentials: 'omit', referrerPolicy: 'no-referrer' });
  let r; try { r = await call(tok); } catch { return { ok: false, msg: 'Relais injoignable : vérifiez l’adresse du Worker (https://…workers.dev) et qu’il est déployé.' }; }
  const k = r.headers.get('X-Relay-Error');
  if (k === 'origin') return { ok: false, msg: 'Le relais refuse ce site (' + location.origin + ') : corrigez « const SITE » dans le code du Worker.' };
  if (k === 'token') return { ok: false, msg: tok ? 'Jeton refusé : il doit être identique au secret RELAY_TOKEN défini dans Cloudflare.' : 'Ce relais exige un jeton : saisissez-le ci-dessous.' };
  if (!r.headers.get('X-Relay-Ok')) return { ok: false, msg: 'Ce Worker répond mais n’est pas à jour : collez la dernière version de worker.js dans Cloudflare puis « Deploy ».' };
  let open = false; if (tok) { try { open = !!(await call('')).headers.get('X-Relay-Ok'); } catch { /* ignoré */ } } else open = true;
  return { ok: true, open, msg: open ? 'Relais joignable, mais OUVERT : il n’exige pas de jeton. Ajoutez le secret RELAY_TOKEN dans Cloudflare (voir tutoriel) pour que personne d’autre ne puisse l’utiliser.' : 'Relais joignable et verrouillé : le jeton est accepté.' };
}
function relayWin() {
  const cur = relayCfg();
  const url = el('input', { placeholder: 'Adresse du relais (ex. https://sormick-relais.moncompte.workers.dev)', maxLength: 300, inputMode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, value: cur.url });
  const tok = el('input', { type: 'password', placeholder: cur.tok ? 'Jeton secret (déjà enregistré ; vide = inchangé)' : 'Jeton secret (facultatif mais recommandé)', maxLength: 200, autocomplete: 'new-password', autocapitalize: 'off', spellcheck: false });
  const msg = el('div', { className: 'warn', hidden: true });
  const show = (t, ok) => { msg.hidden = !t; msg.textContent = t || ''; msg.className = ok ? 'okmsg' : 'warn'; };
  const norm = () => {
    let v = url.value.trim(); if (v && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = 'https://' + v; v = v.replace(/\/+$/, '');
    if (v && !(okRelayUrl(v) && httpUrl(v))) { toast('Adresse du relais invalide : https:// requis.'); url.focus(); return null; }
    const t = tok.value.trim() || cur.tok;
    if (t && !/^[\w.~+/=-]{8,200}$/.test(t)) { toast('Jeton : 8 à 200 caractères (lettres, chiffres, - _ . ~ + / =).'); tok.focus(); return null; }
    return { url: v, tok: v ? t : '' };
  };
  const gen = () => { const b = crypto.getRandomValues(new Uint8Array(24)); tok.value = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); tok.type = 'text'; tok.focus(); tok.select(); show('Jeton généré. Copiez-le (bouton ci-dessous), collez-le dans Cloudflare comme secret RELAY_TOKEN, puis cliquez « Enregistrer ».', true); };
  const test = async () => { const n = norm(); if (!n) return; if (!n.url) return show('Saisissez d’abord l’adresse du relais.'); show('Test en cours…', true); const r = await probeRelay(n.url, n.tok); show(r.msg, r.ok && !r.open); };
  const saveIt = () => { const n = norm(); if (!n) return; D.relay = n; for (const c of D.conns) if (!n.url) delete c.relay; save(); tok.value = ''; tok.type = 'password'; cur.tok = n.tok; tok.placeholder = n.tok ? 'Jeton secret (déjà enregistré ; vide = inchangé)' : 'Jeton secret'; show(n.url ? 'Relais enregistré (chiffré dans votre profil).' : 'Relais supprimé.', true); toast(n.url ? 'Relais enregistré.' : 'Relais supprimé.'); };
  win('Relais', 'key', [
    el('p', { className: 'mut', textContent: 'Le relais est un petit service à vous (Cloudflare) qui permet de joindre un WebDAV sans réglage sur son serveur. L’application l’utilise toute seule quand la connexion directe est refusée. Son adresse et son jeton ne sont jamais dans le dépôt public : ils sont enregistrés ici, chiffrés avec votre mot de passe.' }),
    url, tok,
    el('div', { className: 'row tight' }, btn('Générer un jeton', 'key', gen), btn('Copier le jeton', 'copy', () => tok.value ? copyText(tok.value) : toast('Générez ou saisissez d’abord un jeton.'))),
    msg,
    el('div', { className: 'row end' }, btn('Effacer', 'trash', () => { url.value = ''; tok.value = ''; cur.tok = ''; saveIt(); }, 'dng'), btn('Tester', 'refresh', test), btn('Enregistrer', 'save', saveIt, 'pri')),
    el('small', { className: 'mut', textContent: 'Le jeton fonctionne comme un mot de passe du relais : sans lui, même quelqu’un qui connaît l’adresse ne peut pas l’utiliser. Il est transmis au relais (en HTTPS) avec chaque requête.' })
  ], { w: 560, h: 470 });
}

/* Site officiel du fournisseur cloud (adresse enregistrée dans les réglages de la connexion), ouvert dans un nouvel onglet. */
function openProvider(pref) {
  const go = c => { const h = c.site && httpUrl(c.site); h ? openTab(h) : toast('Aucune adresse de site enregistrée pour « ' + c.name + ' » : ajoutez-la dans Stockage cloud (Modifier → Options).', 6500); };
  if (pref) return go(pref);
  const withSite = D.conns.filter(c => c.site);
  if (!withSite.length) return toast('Enregistrez l’adresse du site de votre fournisseur dans Stockage cloud (Modifier → Options).', 6500);
  if (withSite.length === 1) return go(withSite[0]);
  dialog('Ouvrir le site du fournisseur', [{ k: 'c', label: 'Stockage', type: 'select', options: withSite.map(c => [c.id, c.name + ' — ' + hostOf(c.site)]) }], 'Ouvrir').then(r => { const c = r && withSite.find(x => x.id === r.c); if (c) go(c); });
}
/* Rappel « Caster » : un site web ne peut pas ouvrir la fenêtre de diffusion du navigateur ; on affiche le chemin et un lien de recherche (au cas où le menu change). */
function castHelp() {
  const ua = navigator.userAgent, edge = /Edg\//.test(ua), chrome = /Chrome\//.test(ua) && !edge;
  const how = edge ? 'Menu « … » du navigateur → « Enregistrer et partager » → « Caster le média sur l’appareil » → choisissez votre appareil.'
    : chrome ? 'Menu ⋮ du navigateur → « Caster… » → choisissez votre Chromecast ou téléviseur → « Caster l’onglet ».'
    : 'La diffusion d’un onglet existe dans Chrome et Edge : ouvrez ce site dans l’un d’eux, puis menu du navigateur → « Caster… » → « Caster l’onglet ».';
  const query = edge ? 'Microsoft Edge caster un onglet sur Chromecast comment faire' : 'Chrome caster un onglet sur Chromecast comment faire';
  dialog('Caster sur une télévision', [], 'Chercher le tutoriel', { note: tr(how) + ' ' + tr('Les menus changent selon la version : si vous ne trouvez pas, cliquez sur « Chercher le tutoriel ». Astuce : le bouton « Plein écran » de la barre des tâches donne une image plus grande.') + ' ' + tr('Si votre Chromecast n’apparaît pas non plus dans ce menu, le problème vient du réseau et non du site : même Wi-Fi que l’ordinateur, sans VPN, sans réseau « invité » ni « isolation » du Wi-Fi, et réseau Windows réglé sur « Privé ».') })
    .then(r => { if (r) openTab('https://www.google.com/search?q=' + encodeURIComponent(query)); });
}
const provBtn = getC => btn('Mon cloud (site officiel)', 'ext', () => openProvider(getC && getC()), '', 'Ouvrir le site officiel de mon fournisseur cloud dans un nouvel onglet');

/* Choix d'un dossier de destination (déplacer / copier) : navigation dans les sous-dossiers du même stockage. */
function pickFolder(c, start, title) {
  return new Promise(res => {
    let p = start, tk = 0; const prev = document.activeElement;
    const list = el('div', { className: 'flist pfl' }), crumb = el('b', { className: 'crumb' });
    const done = v => { ov.remove(); setTimeout(() => { if (prev && prev.focus && prev.isConnected && (!document.activeElement || document.activeElement === document.body)) prev.focus(); }, 80); res(v); };   // focus rendu après coup : sinon la touche Entrée qui valide relance le bouton qui avait le focus (ex. sélecteur de fichier)
    const load = async q => {
      const t = ++tk; list.replaceChildren(el('p', { className: 'mut', textContent: 'Chargement…' }));
      try {
        const it = (await FS.list(c, q, { view: true })).filter(x => x.dir && x.name).sort((x, y) => String(x.name).localeCompare(String(y.name), uiLang(), { numeric: true, sensitivity: 'base' })); if (t !== tk) return;
        p = q; crumb.textContent = c.name + ' · ' + p;
        list.replaceChildren(...(it.length ? it.map(x => el('div', { className: 'li', tabIndex: 0, role: 'button', onclick: () => load(joinP(p, String(x.name))), onkeydown: e => { if (e.key === 'Enter') load(joinP(p, String(x.name))); } }, ico('folder', 18), el('span', { textContent: String(x.name) }))) : [el('p', { className: 'mut', textContent: 'Aucun sous-dossier ici.' })]));
      } catch (e) { if (t === tk) list.replaceChildren(el('div', { className: 'warn', textContent: e.message })); }
    };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: 'width:min(520px,94vw)' },
      el('h3', { textContent: title }), el('div', { className: 'row' }, btn('', 'up', () => load(parentP(p)), '', 'Dossier parent'), crumb), list,
      el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), btn('Choisir ce dossier', 'check', () => done(p), 'pri'))));
    document.body.append(ov); load(p); ov.querySelector('.pri').focus();
  });
}

/* dates et tri des fichiers (explorateur WebDAV) */
const fmtDate = ms => { try { return ms ? new Intl.DateTimeFormat(uiLang(), { dateStyle: 'medium', timeStyle: 'short' }).format(ms) : ''; } catch { return ''; } };
const dateTitle = x => [x.mod ? tr('Modifié le') + ' ' + fmtDate(x.mod) : '', x.cre ? tr('Créé le') + ' ' + fmtDate(x.cre) : ''].filter(Boolean).join(' · ');
const FSORTS = [['n', 'Nom A → Z'], ['nd', 'Nom Z → A'], ['d', 'Date : récents d’abord'], ['da', 'Date : anciens d’abord'], ['s', 'Taille : grands d’abord'], ['sa', 'Taille : petits d’abord']];
const sortFiles = arr => {   // dossiers d'abord, puis l'ordre choisi (D.fsort)
  const m = FSORTS.some(s => s[0] === D.fsort) ? D.fsort : 'n', nm = (x, y) => String(x.name).localeCompare(String(y.name), uiLang(), { numeric: true, sensitivity: 'base' }), dd = x => x.mod || x.cre || 0;
  const f = m === 'n' ? nm : m === 'nd' ? (x, y) => nm(y, x) : m === 'd' ? (x, y) => dd(y) - dd(x) || nm(x, y) : m === 'da' ? (x, y) => (dd(x) || Infinity) - (dd(y) || Infinity) || nm(x, y) : m === 's' ? (x, y) => y.size - x.size || nm(x, y) : (x, y) => x.size - y.size || nm(x, y);
  return arr.sort((x, y) => (y.dir - x.dir) || f(x, y));
};
const ZIP_MIN = 5, ZIP_MAX = 600e6, ZIP_RAW = /\.(zip|7z|rar|gz|bz2|xz|jpe?g|png|gif|webp|avif|heic|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mkv|webm|mov|avi|pdf|docx|xlsx|pptx|odt|ods|odp)$/i;   // ZIP_MIN : à partir de ce nombre de fichiers cochés, « Télécharger » produit un seul ZIP
function explorer(c) {
  let p = '/', items = [], files = []; const sel = new Set();
  const list = el('div', { className: 'flist' }), crumb = el('b', { className: 'crumb' });
  const up = el('input', { type: 'file', multiple: true, hidden: true });
  up.onchange = async () => {
    const fl = [...up.files]; up.value = '';
    for (const f of fl) { try { await FS.write(c, joinP(p, f.name), f); toast('Envoyé : ' + f.name); } catch (e) { toast(e.message, 6000); break; } }
    load(p);
  };
  const all = el('input', { type: 'checkbox', 'aria-label': 'Tout sélectionner', onchange: () => { sel.clear(); if (all.checked) [...list.querySelectorAll('.li[data-n]')].filter(r => !r.hidden).forEach(r => sel.add(r.dataset.n)); mark(); } });
  const delB = btn('Supprimer', 'trash', () => delSel(), 'dng', 'Supprimer les éléments cochés'); delB.disabled = true;
  const dlB = btn('Télécharger', 'download', () => dlSel(), '', 'Télécharger les fichiers cochés sur votre ordinateur (les dossiers ne sont pas inclus). À partir de 5 fichiers : on vous propose un ZIP ou un par un'); dlB.disabled = true;
  const zpB = btn('Télécharger en ZIP', 'download', () => dlSel(true), '', 'Regrouper les fichiers cochés dans un seul fichier ZIP et le télécharger (même pour un petit nombre de fichiers ; les dossiers ne sont pas inclus)'); zpB.disabled = true;
  const cmB = btn('Compresser…', 'download', () => compressSel(), '', 'Compresser les éléments cochés (fichiers et dossiers) en ZIP, TAR.GZ, TAR ou GZ : enregistré ici sur le cloud, ou téléchargé'); cmB.disabled = true;
  const exB = btn('Extraire…', 'upload', () => extractSel(), '', 'Extraire l’archive cochée (ZIP, TAR, TAR.GZ, GZ, ISO) dans un nouveau dossier'); exB.disabled = true;
  const rnB = btn('Renommer', 'edit', () => renameSel(), '', 'Renommer l’élément coché (un seul)'); rnB.disabled = true;
  const mvB = btn('Déplacer…', 'move', () => transferSel('MOVE'), '', 'Déplacer les éléments cochés vers un autre dossier'), cpB = btn('Copier…', 'copy', () => transferSel('COPY'), '', 'Copier les éléments cochés vers un autre dossier'); mvB.disabled = cpB.disabled = true;
  const lkRoot = tg => dlkItems().find(l => l.c === c.id && dlkUnder(dlkNorm(tg), l.p)) || null;
  const lkTarget = () => { const t = items.filter(x => sel.has(x.name)); return t.length === 1 && t[0].dir ? joinP(p, t[0].name) : (t.length ? null : p); };
  const lkB = btn('Verrouiller', 'lock', async () => {
    const t = items.filter(x => sel.has(x.name)); if (t.length > 1 || (t.length === 1 && !t[0].dir)) return toast('Cochez un seul dossier (ou aucun pour verrouiller le dossier actuel).', 5000);
    const target = t.length ? joinP(p, t[0].name) : p, root = lkRoot(target);
    if (root) { dlkClose(); return toast('Dossier masqué. Pour le revoir : « Afficher les dossiers masqués ».', 4500); }   // déjà verrouillé et affiché : un clic le masque de nouveau (le mot de passe sera redemandé)
    await dlkToggle(c, target);   // le dossier verrouillé disparaît aussitôt de la liste (dlkNotify)
  }, '', 'Verrouiller le dossier coché (ou le dossier actuel) : il est masqué et ne réapparaît qu’avec le mot de passe. Les applications du bureau continuent de l’utiliser normalement. S’il est déjà verrouillé et affiché : le masquer de nouveau');
  const shB = btn('Afficher les dossiers masqués', 'key', () => dlkAsk(), 'pri', 'Entrer le mot de passe pour voir les dossiers verrouillés (masqués) pendant 10 minutes'); shB.hidden = true;
  const ulB = btn('Retirer le verrou', 'x', async () => { const tg = lkTarget(); if (tg != null && await dlkToggle(c, tg)) { dlkIs(c, p) ? paint() : load(parentP(p)); lkSync(); } }, '', 'Retirer définitivement le verrou de ce dossier (mot de passe demandé)'); ulB.hidden = true;
  const lkSync = () => { const tg = lkTarget(), root = tg != null ? lkRoot(tg) : null; lkB.lastChild.textContent = tr(root ? 'Refermer le verrou' : 'Verrouiller'); ulB.hidden = !(root && dlkNorm(tg) === root.p); shB.hidden = !(!dlkIsOpen() && dlkItems().some(l => l.c === c.id)); };
  const mark = () => {
    for (const r of list.querySelectorAll('.li[data-n]')) { const on = sel.has(r.dataset.n); r.classList.toggle('on', on); r.querySelector('input').checked = on; }
    dlB.disabled = zpB.disabled = !items.some(x => !x.dir && sel.has(x.name)); cmB.disabled = !sel.size; actG.upd(); exB.disabled = !items.some(x => !x.dir && sel.has(x.name) && ARC.kind(x.name)); rnB.disabled = sel.size !== 1; delB.disabled = mvB.disabled = cpB.disabled = !sel.size; delB.lastChild.textContent = sel.size ? 'Supprimer (' + sel.size + ')' : 'Supprimer'; lkSync(); { const vs = [...list.querySelectorAll('.li[data-n]')].filter(r => !r.hidden); all.checked = vs.length > 0 && vs.every(r => sel.has(r.dataset.n)); }
  };
  /* Recherche : « Dossier actuel » = filtre instantané ; « Tout le lecteur » = parcours des dossiers (PROPFIND, un dossier à la fois, 3 en parallèle). */
  const qIn = el('input', { type: 'search', placeholder: 'Rechercher un fichier ou un dossier…', maxLength: 100, 'aria-label': 'Rechercher', className: 'grow', onkeydown: e => { if (e.key === 'Enter') runSearch(); } });
  const scope = el('select', { 'aria-label': 'Où chercher' }); opts(scope, [['dir', 'Dossier actuel'], ['all', 'Tout le lecteur']]);
  const goB = btn('Rechercher', 'search', () => runSearch(), '', 'Lancer la recherche'), stopB = btn('Arrêter', 'x', () => cancelSearch(), 'dng', 'Arrêter la recherche'); stopB.hidden = true;
  const stat = el('small', { className: 'mut' }); let sTok = 0, resMode = false, resRender = null;
  const sortSel = el('select', { 'aria-label': 'Trier par', title: 'Trier par : nom, date de modification ou taille (les dossiers restent en premier)' }); opts(sortSel, FSORTS); sortSel.value = FSORTS.some(s => s[0] === D.fsort) ? D.fsort : 'n';
  sortSel.onchange = () => { D.fsort = sortSel.value; save(); if (resMode && resRender) resRender(); else { items = sortFiles(items); paint(); } };
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), words = () => norm(qIn.value).split(/\s+/).filter(Boolean), hit = (name, w) => { const n = norm(name); return w.every(x => n.includes(x)); };
  const applyFilter = () => {
    if (resMode) return; const w = scope.value === 'dir' ? words() : []; let n = 0;
    for (const r of list.querySelectorAll('.li[data-n]')) { const v = hit(r.dataset.n, w); r.hidden = !v; if (v) n++; }
    stat.textContent = w.length ? n + ' résultat(s) dans ce dossier.' : '';
  };
  const cancelSearch = () => { sTok++; stopB.hidden = true; goB.disabled = false; };
  const goTo = path => { resMode = false; all.disabled = false; cancelSearch(); stat.textContent = ''; load(path); };
  qIn.oninput = () => { if (scope.value === 'dir') { if (resMode) goTo(p); else applyFilter(); } };
  scope.onchange = () => { if (resMode) goTo(p); else applyFilter(); };
  async function runSearch() {
    const w = words(); if (!w.length) return toast('Saisissez un nom (ou une partie de nom) à chercher.');
    if (scope.value === 'dir') { if (resMode) await goTo(p); return applyFilter(); }
    const t = ++sTok; resMode = true; all.disabled = true; sel.clear(); mark(); stopB.hidden = false; goB.disabled = true;
    const found = [], queue = ['/'], MAXM = 500, MAXD = 3000, nap = ms => new Promise(r => setTimeout(r, ms)); let dirs = 0, skipped = 0, active = 0, dirty = true, capped = false;
    const icon = { folder: 'folder', audio: 'music', video: 'video', image: 'image', pdf: 'file', text: 'file', other: 'file' };
    const render = () => {
      const shown = sortFiles(found.slice()), fl = shown.filter(f => !f.dir).map(f => ({ name: f.name, c, path: f.path }));
      list.replaceChildren(...(found.length ? shown.map(x => {
        const open = () => x.dir ? goTo(x.path) : openFile(fl, fl.findIndex(f => f.path === x.path));
        const row = el('div', { className: 'li', tabIndex: 0, role: 'button', onclick: open, onkeydown: e => { if (e.key === 'Enter' && e.target === row) open(); } },
          ico(icon[x.dir ? 'folder' : kindOf(x.name)], 18), el('span', { textContent: x.name }), el('small', { className: 'mut', textContent: x.parent }), el('small', { className: 'mut', textContent: x.dir ? '' : fmtSize(x.size) }), el('small', { className: 'mut fdt', title: dateTitle(x), textContent: fmtDate(x.mod || x.cre) }),
          btn('Dossier', 'folder', e => { e.stopPropagation(); goTo(x.dir ? x.path : x.parent); }, '', 'Ouvrir le dossier qui contient cet élément'));
        return row;
      }) : [el('p', { className: 'mut', textContent: 'Recherche en cours…' })]));
    };
    resRender = render;
    const timer = setInterval(() => { if (t !== sTok) return clearInterval(timer); stat.textContent = 'Recherche… ' + found.length + ' résultat(s), ' + dirs + ' dossier(s) parcouru(s).'; if (dirty) { dirty = false; render(); } }, 400);
    const work = async () => {
      while (t === sTok) {
        if (found.length >= MAXM || dirs >= MAXD) { capped = true; break; }
        const d = queue.shift(); if (d === undefined) { if (!active) break; await nap(60); continue; }
        active++;
        try { for (const x of await FS.list(c, d, { quiet: true, view: true })) { if (!x.name) continue; const name = String(x.name), path = joinP(d, name); if (x.dir) queue.push(path); if (hit(name, w) && found.length < MAXM) { found.push({ name, dir: x.dir, size: x.size, mod: x.mod, cre: x.cre, path, parent: d }); dirty = true; } } dirs++; }
        catch { skipped++; }
        active--;
      }
    };
    await Promise.all([work(), work(), work()]); clearInterval(timer);
    if (t !== sTok) return;
    stopB.hidden = true; goB.disabled = false; render(); if (!found.length) list.replaceChildren(el('p', { className: 'mut', textContent: 'Aucun résultat pour « ' + qIn.value.trim() + ' ».' }));
    stat.textContent = found.length + ' résultat(s), ' + dirs + ' dossier(s) parcouru(s).' + (capped ? ' Limite atteinte : précisez votre recherche.' : '') + (skipped ? ' ' + skipped + ' dossier(s) illisible(s).' : '');
  }
  const paint = () => {   // affiche la liste du dossier (dans l'ordre choisi) ; appelée au chargement et quand on change le tri
    try { lkSync(); } catch { /* boutons de verrou */ }
    files = items.filter(x => !x.dir).map(x => ({ name: x.name, c, path: joinP(p, x.name) }));
    const icon = { folder: 'folder', audio: 'music', video: 'video', image: 'image', pdf: 'file', text: 'file', other: 'file' };
    list.replaceChildren(...(items.length ? items.map(x => {
      const open = () => x.dir ? load(joinP(p, x.name)) : openFile(files, files.findIndex(f => f.name === x.name));
      const cb = el('input', { type: 'checkbox', 'aria-label': 'Sélectionner ' + x.name, onclick: e => e.stopPropagation(), onchange: () => { cb.checked ? sel.add(x.name) : sel.delete(x.name); mark(); } });
      const row = el('div', { className: 'li', tabIndex: 0, role: 'button', onclick: open, onkeydown: e => { if (e.key === 'Enter' && e.target === row) open(); } },
        cb, ico(icon[x.dir ? 'folder' : kindOf(x.name)], 18), el('span', { textContent: x.name }), x.dir && dlkIs(c, joinP(p, x.name)) ? el('span', { className: 'pb-flk', title: tr('Dossier verrouillé'), 'aria-label': tr('Dossier verrouillé'), nt: 1, textContent: '🔒' }) : null, el('small', { className: 'mut', textContent: x.dir ? '' : fmtSize(x.size) }), el('small', { className: 'mut fdt', title: dateTitle(x), textContent: fmtDate(x.mod || x.cre) }));
      row.dataset.n = x.name; return row;
    }) : [el('p', { className: 'mut', textContent: 'Dossier vide.' }), btn('Diagnostic', 'search', () => davDiag(c, p), '', 'Voir ce que le serveur répond réellement pour ce dossier')]));
    applyFilter();
  };
  const load = async q => {
    resMode = false; all.disabled = false; cancelSearch();
    list.replaceChildren(el('p', { className: 'mut', textContent: 'Chargement…' })); sel.clear(); mark();
    try {
      items = sortFiles((await FS.list(c, q, { view: true })).filter(x => x.name).map(x => ({ ...x, name: String(x.name) })));
      p = q; crumb.textContent = c.name + ' · ' + p;
      files = items.filter(x => !x.dir).map(x => ({ name: x.name, c, path: joinP(p, x.name) }));
      paint();
      applyFilter();
    } catch (e) { list.replaceChildren(el('div', { className: 'warn', textContent: e.code === 'net' ? (await testConn(c)).msg : e.message }), el('div', { className: 'row tight' }, btn('Réessayer', 'refresh', () => load(q)), btn('Diagnostic', 'search', () => davDiag(c, q), '', 'Voir ce que le serveur répond réellement pour ce dossier'))); }
  };
  const delSel = async () => {
    const t = items.filter(x => sel.has(x.name)); if (!t.length) return;
    const nd = t.filter(x => x.dir).length;
    const txt = t.length === 1 ? 'Supprimer « ' + t[0].name + ' »' + (t[0].dir ? ' (dossier et tout son contenu)' : '') + ' du serveur ? Cette action est définitive.'
      : 'Supprimer ' + t.length + ' éléments du serveur' + (nd ? ' (dont ' + nd + ' dossier' + (nd > 1 ? 's' : '') + ' avec tout leur contenu)' : '') + ' ? Cette action est définitive.';
    if (!(await confirmBox(txt, 'Supprimer', true))) return;
    let ok = 0, bad = '';
    for (const x of t) { try { await dlkGate(c, joinP(p, x.name), true); await FS.remove(c, joinP(p, x.name), x.dir); ok++; } catch (e) { bad = x.name + ' : ' + e.message; } }
    toast(ok + ' élément(s) supprimé(s).' + (bad ? ' Échec : ' + bad : ''), bad ? 7000 : 3500); load(p);
  };
  const transferSel = async kind => {
    const t = items.filter(x => sel.has(x.name)); if (!t.length) return;
    const mv = kind === 'MOVE', dest = await pickFolder(c, p, (mv ? 'Déplacer ' : 'Copier ') + (t.length === 1 ? '« ' + t[0].name + ' »' : t.length + ' éléments') + ' vers…');
    if (dest == null) return;
    if (dest === p) return toast('Choisissez un autre dossier que le dossier actuel.', 5000);
    let ok = 0; const bad = [];
    for (const x of t) {
      const from = joinP(p, x.name), to = joinP(dest, x.name);
      if (x.dir && (dest === from || dest.startsWith(from + '/'))) { bad.push(x.name + ' : un dossier ne peut pas être placé dans lui-même.'); continue; }
      try { await dlkGate(c, from, mv); await dlkGate(c, to, true); await FS.transfer(c, kind, from, to, x.dir); ok++; } catch (e) { bad.push(x.name + ' : ' + e.message); }
    }
    toast((ok ? ok + (mv ? ' élément(s) déplacé(s)' : ' élément(s) copié(s)') + ' vers ' + dest + '.' : 'Rien n’a été ' + (mv ? 'déplacé.' : 'copié.')) + (bad.length ? ' Échec : ' + bad.join(' ') : ''), bad.length ? 9000 : 4000); load(p);
  };
  const dlSel = async zipOnly => {
    const t = items.filter(x => !x.dir && sel.has(x.name)); if (!t.length) return toast(tr('Cochez au moins un fichier (les dossiers ne se téléchargent pas).'), 4500);
    const skipped = sel.size - t.length; let ok = 0; const bad = [];
    let useZip = !!zipOnly;
    if (!zipOnly && t.length >= ZIP_MIN && typeof JSZip !== 'undefined') {   // beaucoup de fichiers : on PROPOSE le ZIP (jamais imposé) ; les navigateurs bloquent parfois les téléchargements en rafale
      const r = await dialog('Comment télécharger ?', [{ k: 'm', label: 'Mode de téléchargement', type: 'select', options: [['zip', 'Un seul fichier ZIP (recommandé)'], ['one', 'Un par un']], value: 'zip' }], 'Télécharger', { note: tr('{0} fichiers cochés. Les navigateurs bloquent parfois les téléchargements en rafale : le ZIP évite cela.').replace('{0}', t.length) });
      if (!r) return; useZip = r.m === 'zip';
    }
    if (useZip && typeof JSZip !== 'undefined') {
      const tot = t.reduce((n, x) => n + (x.size || 0), 0);
      if (tot > ZIP_MAX) toast(tr('Sélection trop volumineuse pour un ZIP ({0} Mo maximum) : les fichiers sont téléchargés un par un.').replace('{0}', Math.round(ZIP_MAX / 1e6)), 6000);
      else {
        const base = (p === '/' ? (c.name || 'cloud') : p.split('/').filter(Boolean).pop()).replace(/[\\/:*?"<>|]+/g, '_') || 'cloud', zn = base + '.zip', z = new JSZip(), w = toast(tr('Création du ZIP « {0} »…').replace('{0}', zn), 0);
        try {
          let i = 0;
          for (const x of t) {
            i++; const lab = tr('Création du ZIP « {0} »…').replace('{0}', zn) + ' (' + i + ' / ' + t.length + ')';
            if (w.set) w.set(lab);
            try { const bl = await getBlob({ name: x.name, c, path: joinP(p, x.name) }, f => { if (f != null && w.set) w.set(lab + ' ' + Math.round(f * 100) + ' %'); }); z.file(x.name, bl, ZIP_RAW.test(x.name) ? { compression: 'STORE' } : { compression: 'DEFLATE', compressionOptions: { level: 3 } }); ok++; } catch (e) { bad.push(x.name + ' : ' + e.message); }
          }
          if (ok) { const out = await z.generateAsync({ type: 'blob' }, m => { if (w.set) w.set(tr('Compression du ZIP…') + ' ' + Math.round(m.percent) + ' %'); }); download(out, zn); }
        } catch (e) { bad.push(e.message); ok = 0; } finally { w.close(); }
        toast(bad.length ? tr('Téléchargement impossible : {0}').replace('{0}', bad.join(' ')) : tr('ZIP téléchargé : {0} ({1} fichier(s)).').replace('{0}', zn).replace('{1}', ok) + (skipped ? ' ' + tr('{0} dossier(s) ignoré(s).').replace('{0}', skipped) : ''), bad.length ? 8000 : 4500);
        return;
      }
    }
    for (const x of t) {
      const w = toast(tr('Téléchargement de « {0} »…').replace('{0}', x.name), 0);
      try { download(await getBlob({ name: x.name, c, path: joinP(p, x.name) }, f => { if (f != null) w.set(tr('Téléchargement de « {0} »…').replace('{0}', x.name) + ' ' + Math.round(f * 100) + ' %'); }), x.name); ok++; } catch (e) { bad.push(x.name + ' : ' + e.message); }
      w.close();
    }
    toast(bad.length ? tr('Téléchargement impossible : {0}').replace('{0}', bad.join(' ')) : tr('{0} fichier(s) téléchargé(s).').replace('{0}', ok) + (skipped ? ' ' + tr('{0} dossier(s) ignoré(s).').replace('{0}', skipped) : ''), bad.length ? 8000 : 4000);
  };
  /* ---- compresser / extraire ---- */
  const gather = async (targets, w) => {   // fichiers + dossiers (récursif) → [{ path, blob }] ; blob absent = dossier vide
    const out = []; let total = 0;
    const one = async (dirPath, rel, x) => {
      if (out.length > 5000) throw new Error(tr('Plus de 5 000 éléments : compressez en plusieurs fois.'));
      if (x.dir) {
        const sub = await FS.list(c, joinP(dirPath, x.name), { view: true }), before = out.length;
        for (const y of sub) await one(joinP(dirPath, x.name), rel + x.name + '/', y);
        if (out.length === before) out.push({ path: rel + x.name });
      } else {
        total += x.size || 0; if (total > ZIP_MAX) throw new Error(tr('Sélection trop volumineuse ({0} Mo maximum pour une compression dans le navigateur).').replace('{0}', Math.round(ZIP_MAX / 1e6)));
        if (w.set) w.set(tr('Lecture de « {0} »…').replace('{0}', x.name));
        out.push({ path: rel + x.name, blob: await getBlob({ name: x.name, c, path: joinP(dirPath, x.name) }) });
      }
    };
    for (const x of targets) await one(p, '', x);
    return out;
  };
  const compressSel = async () => {
    const t = items.filter(x => sel.has(x.name)); if (!t.length) return toast(tr('Cochez au moins un élément.'), 4000);
    const one = t.length === 1 ? t[0] : null, base = one ? (one.dir ? one.name : one.name.replace(/\.[^.]*$/, '') || one.name) : ((p === '/' ? c.name : p.split('/').filter(Boolean).pop()) || 'archive');
    const fm = [['zip', 'ZIP (.zip) — le plus répandu'], ['tgz', 'TAR.GZ (.tar.gz) — Linux, macOS'], ['tar', 'TAR (.tar) — sans compression']]; if (one && !one.dir) fm.push(['gz', 'GZ (.gz) — un seul fichier']);
    const r = await dialog('Compresser la sélection', [
      { k: 'n', label: 'Nom de l’archive (sans extension)', value: base, req: true, max: 120 },
      { k: 'f', label: 'Format', type: 'select', options: fm, value: 'zip' },
      { k: 'w', label: 'Destination', type: 'select', options: [['cloud', 'Enregistrer ici, sur le cloud'], ['dl', 'Télécharger sur cet appareil']], value: 'cloud' }], 'Compresser',
      { note: one ? one.name : tr('{0} éléments cochés').replace('{0}', t.length), check: v => { const n = v.n.trim(); if (/[\\/]/.test(n) || ['.', '..'].includes(n)) return tr('Nom invalide (pas de / ni de \\).'); const fn = n + '.' + ({ tgz: 'tar.gz' }[v.f] || v.f); return v.w === 'cloud' && items.some(y => y.name === fn) ? tr('Un élément porte déjà ce nom dans ce dossier.') : ''; } });
    if (!r) return;
    const w = toast(tr('Préparation de l’archive…'), 0);
    try {
      const files = await gather(t, w); if (w.set) w.set(tr('Compression…'));
      const o = await ARC.build(files, r.f, f => { if (w.set) w.set(tr('Compression…') + ' ' + Math.round(f * 100) + ' %'); }), fn = r.n.trim() + '.' + o.ext;
      if (r.w === 'dl') { download(o.blob, fn); toast(tr('Archive téléchargée : {0}').replace('{0}', fn), 4500); }
      else { if (w.set) w.set(tr('Envoi de « {0} »…').replace('{0}', fn)); await FS.write(c, joinP(p, fn), o.blob); toast(tr('Archive créée : {0}').replace('{0}', fn), 4500); load(p); }
    } catch (e) { toast(e.message, 8000); } finally { w.close(); }
  };
  const extractSel = async () => {
    const t = items.filter(x => !x.dir && sel.has(x.name) && ARC.kind(x.name)); if (!t.length) return toast(tr('Cochez une archive (ZIP, TAR, TAR.GZ, GZ, ISO). RAR et 7z ne sont pas pris en charge.'), 6000);
    const stem = n => n.replace(/\.(tar\.gz|tgz|tar|zip|jar|apk|cbz|epub|gz|iso|img)$/i, '') || n;
    for (const x of t) {
      const w = toast(tr('Lecture de l’archive « {0} »…').replace('{0}', x.name), 0); let a;
      try { a = await ARC.open(await getBlob({ name: x.name, c, path: joinP(p, x.name) }), x.name); } catch (e) { w.close(); toast(x.name + ' : ' + e.message, 8000); continue; } w.close();
      const nf = a.entries.filter(e => !e.dir).length; if (!a.entries.length) { toast(x.name + ' : ' + tr('archive vide.'), 4500); continue; }
      let dest = stem(x.name);
      if (t.length === 1) {
        const r = await dialog('Extraire une archive', [{ k: 'd', label: 'Dossier de destination (nouveau)', value: dest, req: true, max: 150 }], 'Extraire', {
          note: x.name + ' — ' + tr('{0} fichier(s), {1} Mo{2}.').replace('{0}', nf).replace('{1}', (a.total / 1e6).toFixed(a.total < 1e7 ? 1 : 0)).replace('{2}', a.skipped ? ' · ' + tr('{0} élément(s) ignoré(s) (chemin dangereux ou trop gros)').replace('{0}', a.skipped) : ''),
          check: v => { const n = v.d.trim(); return /[\\/]/.test(n) || ['.', '..'].includes(n) ? tr('Nom invalide (pas de / ni de \\).') : items.some(y => y.name === n) ? tr('Un élément porte déjà ce nom dans ce dossier.') : ''; } });
        if (!r) return; dest = r.d.trim();
      } else if (items.some(y => y.name === dest)) { toast(tr('« {0} » existe déjà : archive ignorée.').replace('{0}', dest), 5000); continue; }
      const w2 = toast(tr('Extraction de « {0} »…').replace('{0}', x.name), 0), made = new Set(), bad = []; let ok = 0, i = 0;
      const mk = async path => { if (made.has(path)) return; const up = path.split('/').slice(0, -1).join('/'); if (up) await mk(up); try { await FS.mkdir(c, joinP(p, path)); } catch (e) { if (!/existe déjà/.test(e.message)) throw e; } made.add(path); };
      try {
        await mk(dest);
        for (const e of a.entries) {
          i++; if (w2.set) w2.set(tr('Extraction de « {0} »…').replace('{0}', x.name) + ' (' + i + ' / ' + a.entries.length + ')');
          try { if (e.dir) await mk(dest + '/' + e.path); else { const parent = (dest + '/' + e.path).split('/').slice(0, -1).join('/'); await mk(parent); await FS.write(c, joinP(p, dest + '/' + e.path), await e.read()); ok++; } }
          catch (er) { bad.push(e.path + ' : ' + er.message); if (bad.length > 5) break; }
        }
      } catch (er) { bad.push(er.message); } finally { w2.close(); }
      toast(bad.length ? tr('Extraction partielle : {0} fichier(s) ; échec : {1}').replace('{0}', ok).replace('{1}', bad.slice(0, 3).join(' ')) : tr('{0} fichier(s) extrait(s) dans « {1} ».').replace('{0}', ok).replace('{1}', dest), bad.length ? 9000 : 4500);
    }
    load(p);
  };
  const renameSel = async () => {
    const t = items.filter(x => sel.has(x.name)); if (t.length !== 1) return toast('Cochez un seul élément à renommer.', 4000);
    const x = t[0];
    const r = await dialog('Renommer ' + (x.dir ? 'le dossier' : 'le fichier'), [{ k: 'n', label: 'Nouveau nom', value: x.name, req: true, max: 150 }], 'Renommer', { check: v => { const n = v.n.trim(); return /[\\/]/.test(n) || ['.', '..'].includes(n) ? 'Nom invalide (pas de / ni de \\).' : items.some(y => y !== x && y.name === n) ? 'Un élément porte déjà ce nom dans ce dossier.' : ''; } });
    if (!r) return;
    const n = r.n.trim(); if (!n || n === x.name) return;
    try { await dlkGate(c, joinP(p, x.name), true); await FS.transfer(c, 'MOVE', joinP(p, x.name), joinP(p, n), x.dir); toast(tr('Renommé : {0}').replace('{0}', n)); sel.clear(); load(p); } catch (e) { toast(tr('Renommage impossible : {0}').replace('{0}', e.message), 8000); }
  };
  const newDir = async () => {
    const r = await dialog('Nouveau dossier', [{ k: 'n', label: 'Nom du dossier', req: true, max: 100 }], 'Créer', { check: v => /[\\/]/.test(v.n) || ['.', '..'].includes(v.n.trim()) ? 'Nom invalide (pas de / ni de \\).' : '' });
    if (!r) return;
    try { await FS.mkdir(c, joinP(p, r.n.trim())); toast('Dossier créé.'); load(p); } catch (e) { toast(e.message, 6000); }
  };
  const newText = async () => {
    const r = await dialog('Nouveau fichier texte', [{ k: 'n', label: 'Nom du fichier', value: 'sans-titre.txt', req: true, max: 100 }], 'Créer', { check: v => /[\\/]/.test(v.n) ? 'Le nom ne peut pas contenir / ou \\.' : '' });
    if (r) editor(r.n, { text: '' }, { cid: c.id, path: joinP(p, r.n.trim()) });
  };
  const actG = mobFold('mf.explorer', () => tr('Actions') + (sel.size ? ' · ' + sel.size + ' ✓' : ''), el('div', { className: 'row tight' },
      btn('Nouveau dossier', 'folder', newDir, 'pri'), btn('Nouveau texte', 'file', newText), btn('Téléverser ici', 'upload', () => up.click()), up, dlB, zpB, cmB, exB, rnB, mvB, cpB, shB, lkB, ulB, delB,
      provBtn(() => c), btn('Raccourci bureau', 'plus', () => { const a = connApp('c:' + c.id); toggleDesk(a); toast(D.desk.includes(a.id) ? 'Raccourci ajouté au bureau.' : 'Raccourci retiré du bureau.'); }, '', 'Ajouter ou retirer un raccourci de ce stockage sur le bureau')));
  win('Explorateur — ' + c.name, 'folder', [
    pin(el('div', { className: 'row' }, btn('', 'up', () => load(parentP(p)), '', 'Dossier parent'), btn('', 'refresh', () => load(p), '', 'Actualiser'), crumb)),
    pin(el('div', { className: 'row tight' }, el('label', { className: 'row tight' }, all, el('small', { className: 'mut', textContent: 'Tout' })), actG)),
    pin(el('div', { className: 'row tight' }, qIn, scope, goB, stopB, sortSel)), stat, list], { w: 680, h: 500, max: true, onclose: () => { cancelSearch(); } });
  DLKCB.add(() => { if (!list.isConnected) return false; if (resMode) { lkSync(); return; } const r = dlkItems().find(l => l.c === c.id && dlkUnder(dlkNorm(p), l.p)); load(r && !dlkIsOpen() ? parentP(r.p) : p); });   // afficher / masquer les dossiers verrouillés met la liste à jour
  load(p);
}

/* Ouvre un fichier avec l'application intégrée qui convient (les autres fichiers du dossier forment la liste de lecture / de navigation). */
function openFile(files, i) {
  const t = files[i], k = kindOf(t.name), same = kk => files.filter(f => kindOf(f.name) === kk);
  if (k === 'audio') { const a = same('audio'); return openPlayer(a, a.indexOf(t)); }
  if (k === 'video') { const v = same('video'); return videoWin(v, v.indexOf(t), files); }
  if (k === 'image') { const m = same('image'); return imageWin(m, m.indexOf(t)); }
  if (['pdf', 'doc', 'text', 'legacy'].includes(k)) { const d = files.filter(f => ['pdf', 'doc', 'text', 'legacy'].includes(kindOf(f.name))); return docWin(d, d.indexOf(t)); }
  return confirmBox('« ' + t.name + ' » n’est pas pris en charge par vos lecteurs (musique, vidéo, documents, images). Voulez-vous le télécharger ?', 'Télécharger').then(ok => ok && getBlob(t).then(b => { download(b, t.name); toast('Fichier téléchargé.'); })).catch(e => toast(e.message, 6000));
}

/* ===================== Lecteur de musique + playlists ===================== */
const P = { q: [], i: 0, a: new Audio(), loop: 0, shuf: false, w: null, url: null, rel: null, streamed: false, mode: 'folder', plName: '', tok: 0 };
function resetTags() { if (P.coverUrl) { URL.revokeObjectURL(P.coverUrl); P.coverUrl = null; } if (P.cover) { P.cover.hidden = true; P.cover.removeAttribute('src'); P.meta.textContent = ''; } P.tags = null; P.lyrFill && P.lyrFill(); }
async function loadTags(t, tok) {
  resetTags(); let g = null; try { g = await readTags(t); } catch { /* étiquettes illisibles : ignorées */ }
  if (tok !== P.tok || !P.cover) return; P.tags = g || { lyrics: '' }; P.tagsDone = true;
  if (g) {
    if (g.title) P.title.textContent = g.title;
    P.meta.textContent = [g.artist, g.album].filter(Boolean).join(' — ');
    if (g.pic) { P.coverUrl = URL.createObjectURL(new Blob([g.pic.data], { type: g.pic.type })); P.cover.src = P.coverUrl; P.cover.hidden = false; }
  }
  P.lyrFill && P.lyrFill();
}
function lyricsWin() {
  if (P.lw && P.lw.isConnected) { P.lw.hidden = false; P.lw.style.zIndex = ++Z; return; }
  const h = el('b', { className: 'grow' }), body = el('div', { className: 'lyr' }), fsB = btn('Plein écran', 'full', () => lyricsFull(body, h.textContent, offCtl), '', 'Afficher les paroles en plein écran (facultatif)');
  let lines = [], cur = -1;
  const offKey = () => { const t = P.q[P.i]; return t ? (t.c ? t.c.id : 'local') + '|' + (t.path || t.name) : ''; };
  P.lyOffs = P.lyOffs || {}; const getOff = () => P.lyOffs[offKey()] || 0;
  const offCtl = lyOffCtl(getOff, v => { P.lyOffs[offKey()] = v; cur = -1; if (P.lyrTick) P.lyrTick(); }); offCtl.hidden = true;
  P.lyrTick = () => {   // paroles synchronisées : met en valeur la ligne chantée et la garde visible (fenêtre normale ou plein écran)
    if (!lines.length || !P.a) return; const pos = P.a.currentTime - getOff() + 0.15; let k = -1; for (let n = 0; n < lines.length && lines[n].t <= pos; n++) k = n;
    if (k === cur) return; body.querySelectorAll('.cur').forEach(x => x.classList.remove('cur')); cur = k; if (k < 0) return;
    lines[k].e.classList.add('cur'); lyFollow(lines[k].e);
  };
  P.lyrFill = () => {
    const t = P.q[P.i]; h.textContent = (P.tags && P.tags.title) || (t ? t.name : 'Aucun titre'); lines = []; cur = -1; body.classList.remove('timed'); offCtl.hidden = true; offCtl.upd();
    const tl = P.tags && ((P.tags.sync && P.tags.sync.length >= 3 && P.tags.sync) || parseLrcT(P.tags.lyrics));
    if (t && tl) {
      body.classList.add('timed'); body.replaceChildren(...tl.map(l => { const sp = el('span', { className: 'lyl', nt: 1, onclick: () => { if (P.a) { P.a.currentTime = l.t; P.lyrTick(); } }, title: fmtT(l.t) }); sp.textContent = l.s || ' '; lines.push({ t: l.t, e: sp }); return sp; }));
      offCtl.hidden = false; P.lyrTick(); return;
    }
    body.textContent = !t ? 'Aucun titre en lecture.' : !P.tagsDone && !P.tags ? 'Chargement…' : P.tags && P.tags.lyrics ? P.tags.lyrics : 'Aucune parole n’est intégrée à ce fichier (seuls les MP3 avec paroles ID3 sont lus).';
  };
  P.lw = win('Paroles', 'note', [el('div', { className: 'row tight' }, h, fsB), offCtl, body], { w: 420, h: 520, onclose: () => { P.lw = null; P.lyrFill = null; P.lyrTick = null; } });
  const m = P.w;   // à côté du lecteur (à droite, sinon à gauche) pour ne pas le recouvrir
  if (m && m.isConnected) { const dw = $('#desk').clientWidth || innerWidth, ww = P.lw.offsetWidth || 420; let L = m.offsetLeft + m.offsetWidth + 10; if (L + ww > dw) L = m.offsetLeft - ww - 10 >= 0 ? m.offsetLeft - ww - 10 : Math.max(0, dw - ww); P.lw.style.left = L + 'px'; P.lw.style.top = m.offsetTop + 'px'; }
  P.lyrFill();
}
const freeAudio = () => { if (P.url) { URL.revokeObjectURL(P.url); P.url = null; } if (P.rel) { P.rel(); P.rel = null; } P.streamed = false; };
function openPlayer(q, i = 0) {
  if (q) { P.q = q; P.mode = 'folder'; }
  if (!P.w || !P.w.isConnected) buildPlayer();
  P.w.hidden = false; P.draw();
  if (q) play(i);
}
async function play(i) {
  const t = P.q[i]; if (!t) return;
  P.i = i; const tok = ++P.tok; P.title.textContent = t.name; P.stat.textContent = 'Chargement…'; P.tagsDone = false; P.draw(); loadTags(t, tok);
  try {
    freeAudio();
    const s = t.blob ? null : await streamUrl(t);   // WebDAV : lecture en continu via sw.js (sans téléchargement complet) quand c'est possible
    if (tok !== P.tok) { if (s) s.release(); return; }
    if (s) { P.rel = s.release; P.streamed = true; P.a.src = s.url; }
    else {
      const b = await getBlob(t, f => { if (tok === P.tok && f != null) P.stat.textContent = 'Chargement ' + Math.round(f * 100) + ' %'; });
      if (tok !== P.tok) return;
      P.url = URL.createObjectURL(b.type ? b : new Blob([b], { type: mimeOf(t.name) })); P.a.src = P.url;
    }
    await P.a.play(); if (tok === P.tok) P.stat.textContent = '';
  } catch (e) { if (tok === P.tok) P.stat.textContent = e.name === 'NotAllowedError' ? 'Appuyez sur lecture.' : e.name === 'AbortError' ? '' : (e.message || 'Lecture impossible.'); }
}
async function audioFallback() {   // la lecture en continu a échoué (ex. le serveur n'expose pas Content-Range) : téléchargement complet
  const t = P.q[P.i], tok = P.tok; if (!t) return;
  P.streamed = false; P.stat.textContent = 'Chargement complet…';
  try {
    const b = await getBlob(t, f => { if (tok === P.tok && f != null) P.stat.textContent = 'Chargement ' + Math.round(f * 100) + ' %'; });
    if (tok !== P.tok) return; freeAudio(); P.url = URL.createObjectURL(b.type ? b : new Blob([b], { type: mimeOf(t.name) })); P.a.src = P.url; await P.a.play(); P.stat.textContent = '';
  } catch (e) { if (tok === P.tok) P.stat.textContent = e.message || 'Lecture impossible.'; }
}
/* Lecture aléatoire : explore le dossier choisi et TOUS ses sous-dossiers (dossiers verrouillés/masqués ignorés), tire au hasard ~100 titres (échantillonnage uniforme) et les met dans une liste TEMPORAIRE (jamais enregistrée) */
const RND = { want: 100, maxDirs: 4000, maxMs: 90000, depth: 12, conc: 6, trust: 10 * 60 * 1000 };
/* Mémoire de l'exploration (par profil, lecteur et dossier) : chiffrée avec la clé du profil, gardée dans IndexedDB de CET appareil (jamais envoyée ailleurs).
   Pour chaque dossier : date de modification, sous-dossiers, titres audio. À la fois suivante : un dossier SANS sous-dossier dont la date n'a pas changé n'est pas relu
   (ajouter/retirer un fichier change la date de son dossier) ; les dossiers qui contiennent des sous-dossiers sont relus (1 requête chacun) pour voir les dates de leurs enfants.
   Si l'exploration complète date de moins de 10 min, rien n'est relu (sauf le dossier racine). Le bouton « Réexplorer » ignore la mémoire. */
const RNDMEM = new Map();
const rndKey = (c, root) => 'rnd1|' + (SESSION ? SESSION.user.id : '') + '|' + c.id + '|' + root;
const rndIdb = () => new Promise((ok, ko) => { const r = indexedDB.open('sormick-rnd', 1); r.onupgradeneeded = () => r.result.createObjectStore('idx'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
/* Copie dans VOTRE cloud de sauvegarde (le lecteur choisi dans « Mon compte », dossier « sormick-cloud ») : un seul fichier par dossier de musique, compressé puis chiffré avec la clé du profil ;
   elle sert à reprendre l'exploration sur un autre appareil (ou après un effacement du navigateur) sans tout reparcourir. Rien dans le fichier du profil. */
const rndGz = async (u8, dir) => { const s = new Response(new Blob([u8]).stream().pipeThrough(new (dir ? CompressionStream : DecompressionStream)('gzip'))); return new Uint8Array(await s.arrayBuffer()); };
async function rndPack(idx) {
  if (typeof CompressionStream === 'function') { try { return await seal(SESSION.key, { v: 1, z: b64e(await rndGz(new TextEncoder().encode(JSON.stringify(idx)), true)) }, SESSION.user.id); } catch { /* sans compression */ } }
  return seal(SESSION.key, { v: 1, j: idx }, SESSION.user.id);
}
async function rndUnpack(v) {
  const o = await unseal(SESSION.key, v, SESSION.user.id);
  return o && o.z ? JSON.parse(new TextDecoder().decode(await rndGz(b64d(o.z), false))) : o && o.j;
}
async function rndCloudName(key) { const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join(''); return BK_DIR + '/sormick-' + SESSION.user.id + '.musique-' + h + '.json'; }
async function rndLoad(key) {
  if (RNDMEM.has(key)) return RNDMEM.get(key);
  let idx = null;
  try {
    if (SESSION) {
      const db = await rndIdb(), v = await new Promise((ok, ko) => { const q = db.transaction('idx').objectStore('idx').get(key); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); }); db.close();
      if (v) idx = await rndUnpack(v);
    }
  } catch { idx = null; }
  if (!idx || idx.v !== 1 || !idx.dirs) {   // rien sur cet appareil : on cherche la copie de votre cloud de sauvegarde (jamais jugée « à jour » : les dossiers sont revérifiés)
    idx = null;
    try { const bc = SESSION && typeof bkConn === 'function' ? bkConn() : null; if (bc) { const t = await (await FS.read(bc, await rndCloudName(key))).text(); const o = await rndUnpack(t.trim()); if (o && o.v === 1 && o.dirs) { idx = o; idx.t = 0; idx.cloud = 1; } } } catch { idx = null; }
  }
  if (!idx || idx.v !== 1 || !idx.dirs) idx = { v: 1, t: 0, dirs: {} };
  RNDMEM.set(key, idx); return idx;
}
async function rndSave(key, idx, toCloud) {
  RNDMEM.set(key, idx);
  try {
    if (!SESSION) return;
    const v = await rndPack(idx), db = await rndIdb();
    await new Promise((ok, ko) => { const tx = db.transaction('idx', 'readwrite'); tx.objectStore('idx').put(v, key); tx.oncomplete = ok; tx.onerror = () => ko(tx.error); }); db.close();
    const bc = toCloud && typeof bkConn === 'function' ? bkConn() : null;
    if (bc) { try { await FS.mkdir(bc, BK_DIR); } catch { /* existe déjà */ } await FS.write(bc, await rndCloudName(key), new Blob([v], { type: 'text/plain' })); }
  } catch { /* facultatif : la mémoire n'est qu'une accélération */ }
}
async function randomScan(c, root, stat, stop, force) {
  const key = rndKey(c, root), idx = await rndLoad(key), old = idx.dirs, fresh = {}, all = [];
  const trust = !force && idx.t && Date.now() - idx.t < RND.trust;
  let seen = 0, dirs = 0, fail = 0, fresh_n = 0, reused = 0, changed = false, newN = 0, active = 0, over = false;
  const q = [[root, 0, 0]], t0 = Date.now();
  const upd = () => stat(dirs, seen);
  const take = (path, e) => { fresh[path] = e; for (const n of e.f) { seen++; all.push([path, n]); } };
  await new Promise(done => {
    const finish = () => { active--; upd(); if (stop() || dirs > RND.maxDirs || Date.now() - t0 > RND.maxMs) over = true; if ((over || !q.length) && active === 0) done(); else pump(); };
    const pump = () => {
      while (!over && active < RND.conc && q.length) {
        const [path, dp, mod] = q.shift(), o = old[path], isRoot = path === root;
        if (o && !force && !isRoot && (trust || (!o.d.length && mod && o.m === mod))) {   // connu et inchangé : aucune requête
          reused++; take(path, o);
          for (const n of o.d) { const sp = joinP(path, n); if (dp < RND.depth && !dlkHidden(c, sp)) q.push([sp, dp + 1, 0]); }
          if (stop()) over = true;
          continue;
        }
        active++;
        FS.list(c, path, { view: true }).then(items => {
          dirs++; fresh_n++;
          const e = { m: mod && Math.abs(Date.now() - mod) > 3000 ? mod : 0, d: [], f: [] };   // dossier modifié il y a moins de 3 s : date trop récente pour être sûre (précision d'une seconde), il sera relu
          for (const x of items) {
            const n = String(x.name || ''); if (!n || n.startsWith('.')) continue;
            if (x.dir) { e.d.push(n); if (dp < RND.depth) q.push([joinP(path, n), dp + 1, x.mod || 0]); }
            else if (kindOf(n) === 'audio') e.f.push(n);
          }
          if (!o) { changed = true; newN += e.f.length; }
          else { if ((o.m || 0) !== (e.m || 0) || o.f.length !== e.f.length || o.d.length !== e.d.length || o.f.some((n, i) => n !== e.f[i]) || o.d.some((n, i) => n !== e.d[i])) changed = true; const was = new Set(o.f); for (const n of e.f) if (!was.has(n)) newN++; }
          take(path, e);
        }).catch(() => { fail++; if (o) take(path, o); }).finally(finish);
      }
      if (!active && (over || !q.length)) done();
    };
    pump();
  });
  const partial = q.length > 0;
  if (!partial && !fail) { if (Object.keys(old).length !== Object.keys(fresh).length) changed = true; idx.dirs = fresh; idx.t = Date.now(); }
  else { Object.assign(idx.dirs, fresh); idx.t = 0; changed = changed || fresh_n > 0; }   // exploration incomplète : on garde ce qui est connu, sans la considérer comme à jour
  if (changed || idx.cloud) { const up = !partial && !fail && changed; delete idx.cloud; await rndSave(key, idx, up); } else RNDMEM.set(key, idx);
  const n = Math.min(RND.want, all.length);
  for (let i = 0; i < n; i++) { const j = i + Math.floor(Math.random() * (all.length - i)); [all[i], all[j]] = [all[j], all[i]]; }   // tirage uniforme sans doublon
  const pick = all.slice(0, n).map(([d, nm]) => ({ name: nm, c, path: joinP(d, nm) }));
  return { tracks: pick, seen, dirs, fail, partial, fresh: newN, known: !!Object.keys(old).length, reused };
}
async function randomDo(choose, force) {
  if (P.rndBusy) { P.rndStop = true; return; }
  let src = !choose && P.rnd && D.conns.find(x => x.id === P.rnd.cid) ? { c: D.conns.find(x => x.id === P.rnd.cid), path: P.rnd.path } : null;
  if (!src) { const r = await pickCloud(['audio'], 'random'); if (!r || !r.random) return; src = r.random; P.rnd = { cid: src.c.id, path: src.path }; }
  P.rndBusy = true; P.rndStop = false; if (P.rndB) P.rndB.textContent = tr('Arrêter et lire');
  try {
    const res = await randomScan(src.c, src.path, (d, n) => { P.stat.textContent = tr('Exploration… {0} dossiers, {1} titres trouvés').replace('{0}', d).replace('{1}', n); }, () => P.rndStop, force);
    if (!res.tracks.length) { P.stat.textContent = ''; return toast('Aucun titre audio trouvé dans ce dossier et ses sous-dossiers.', 5000); }
    P.q = res.tracks; P.mode = 'folder'; P.plName = ''; P.shuf = false; if (P.shB) P.shB.classList.remove('on');
    P.stat.textContent = ''; openPlayer(P.q, 0);
    toast(tr('Liste temporaire : {0} titres tirés au hasard parmi {1} (non enregistrée).').replace('{0}', res.tracks.length).replace('{1}', res.seen + (res.partial ? '+' : '')) + (res.known && res.fresh ? ' ' + tr('Nouveaux depuis la dernière fois : {0}.').replace('{0}', res.fresh) : ''), 6000);
  } catch (e) { P.stat.textContent = ''; toast(e.message || 'Exploration impossible.', 6000); }
  finally { P.rndBusy = false; if (P.rndB) P.rndB.textContent = tr('Aléatoire (≈100)'); }
}
function nextTrack(d) {
  if (!P.q.length) return;
  let n = P.shuf && P.q.length > 1 ? (P.i + 1 + Math.floor(Math.random() * (P.q.length - 1))) % P.q.length : P.i + d;
  if (n >= P.q.length) { if (!P.loop) return; n = 0; }
  if (n < 0) n = P.q.length - 1;
  play(n);
}
function buildPlayer() {
  P.title = el('div', { className: 'ptitle', textContent: 'Aucun titre' }); P.stat = el('small', { className: 'mut' });
  P.cover = coverZoomable(el('img', { className: 'pcover', alt: 'Pochette', hidden: true }), () => (P.tags && P.tags.title) || ''); P.meta = el('div', { className: 'pmeta' });
  const pr = el('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Progression', oninput: () => { if (P.a.duration) P.a.currentTime = P.a.duration * pr.value / 1000; } });
  const tm = el('small', { className: 'mut', textContent: '0:00 / 0:00' });
  const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: P.a.volume, 'aria-label': 'Volume', oninput: () => { P.a.volume = vol.value; } });
  const ql = el('div', { className: 'flist' }), sel = el('select'), pick = el('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
  const playB = btn('', 'play', () => { P.a.paused ? P.a.play() : P.a.pause(); }, 'big', 'Lecture / pause');
  const loopB = btn('', 'repeat', () => { P.loop = (P.loop + 1) % 3; loopB.classList.toggle('on', !!P.loop); loopB.title = ['Boucle désactivée', 'Boucle sur tout', 'Boucle sur le titre'][P.loop]; }, '', 'Boucle');
  const shB = btn('', 'shuffle', () => { P.shuf = !P.shuf; shB.classList.toggle('on', P.shuf); }, '', 'Lecture aléatoire'); P.shB = shB;
  const fmt = s => isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00';
  const pls = () => opts(sel, [['', 'Mes playlists…'], ...Object.keys(D.pl).sort(cmpU).map(k => [k, k])]);
  const setIcon = () => playB.replaceChildren(ico(P.a.paused ? 'play' : 'pause', 24));
  const npSync = () => { if (window.VD_NOWPLAY) window.VD_NOWPLAY.set({ tag: 'music', toggle: () => P.a.paused ? P.a.play() : P.a.pause(), prev: () => nextTrack(-1), next: () => nextTrack(1), paused: () => P.a.paused }); };
  P.a.onplay = () => { setIcon(); npSync(); }; P.a.onpause = () => { setIcon(); if (window.VD_NOWPLAY) window.VD_NOWPLAY.update(); }; setIcon();
  P.a.ontimeupdate = () => { if (P.lyrTick) P.lyrTick(); pr.value = P.a.duration ? P.a.currentTime / P.a.duration * 1000 : 0; tm.textContent = fmt(P.a.currentTime) + ' / ' + fmt(P.a.duration); };
  P.a.onended = () => P.loop === 2 ? play(P.i) : nextTrack(1);
  P.a.onerror = () => { if (typeof castHeld === 'function' && castHeld(P.a)) return; if (P.streamed) audioFallback(); else P.stat.textContent = 'Ce fichier audio ne peut pas être lu.'; };
  const addTo = (t, quiet) => {
    const k = sel.value; if (!k || !D.pl[k]) { if (!quiet) toast('Choisissez d’abord une playlist.'); return false; }
    if (!t.c) { if (!quiet) toast('Seuls les titres d’un stockage connecté peuvent être ajoutés.'); return false; }
    if (D.pl[k].some(x => x.cid === t.c.id && x.path === t.path)) return false;
    D.pl[k].push({ name: t.name, cid: t.c.id, path: t.path }); save(); return true;
  };
  const removeAt = k => {   // retire un titre de la liste en cours (sans toucher aux fichiers)
    if (k === P.i) { P.tok++; P.a.pause(); freeAudio(); P.a.removeAttribute('src'); P.title.textContent = 'Aucun titre'; P.stat.textContent = ''; resetTags(); }
    P.q.splice(k, 1); if (k < P.i) P.i--; if (P.i >= P.q.length) P.i = Math.max(0, P.q.length - 1); P.draw();
  };
  const sortQ = () => { if (P.q.length < 2) return; const cur = P.q[P.i]; P.q.sort((x, y) => cmpU(x.name, y.name)); P.i = Math.max(0, P.q.indexOf(cur)); if (P.mode === 'pl' && D.pl[P.plName]) { D.pl[P.plName].sort((x, y) => cmpU(x.name, y.name)); save(); } P.draw(); toast('Liste classée de A à Z.', 2500); };
  const clearQ = () => { P.tok++; P.a.pause(); freeAudio(); P.a.removeAttribute('src'); P.q = []; P.i = 0; P.mode = 'folder'; P.title.textContent = 'Aucun titre'; P.stat.textContent = ''; resetTags(); P.draw(); };
  P.draw = () => ql.replaceChildren(...(P.q.length ? P.q.map((t, k) => el('div', { className: 'li' + (k === P.i ? ' on' : ''), onclick: () => play(k) }, ico('music', 16), el('span', { textContent: t.name }),
    P.mode === 'pl'
      ? btn('', 'x', e => { e.stopPropagation(); const l = D.pl[P.plName]; if (l) { const j = l.findIndex(x => t.c && x.cid === t.c.id && x.path === t.path); if (j >= 0) l.splice(j, 1); save(); } removeAt(k); }, '', 'Retirer de la playlist')
      : el('span', { className: 'row tight' }, btn('', 'plus', e => { e.stopPropagation(); if (addTo(t)) toast('Ajouté à « ' + sel.value + ' ».'); }, '', 'Ajouter à la playlist'),
        btn('', 'x', e => { e.stopPropagation(); removeAt(k); }, '', 'Retirer de la liste')))) : [el('p', { className: 'mut', textContent: 'La liste est vide. Ajoutez des titres depuis le cloud ou cet appareil.' })]));
  pick.onchange = () => { const l = [...pick.files].map(f => ({ name: f.name, blob: f })); pick.value = ''; if (!l.length) return; P.q = P.q.concat(l); P.mode = 'folder'; P.draw(); if (P.a.paused && !P.a.src) play(P.q.length - l.length); };
  P.w = win('Lecteur de musique', 'music', [
    el('div', { className: 'pcard' }, P.cover, P.title, P.meta, pr, el('div', { className: 'row' }, tm, el('span', { style: 'flex:1' }), P.stat),
      el('div', { className: 'ctl' }, shB, btn('', 'prev', () => nextTrack(-1), '', 'Précédent'), playB, btn('', 'next', () => nextTrack(1), '', 'Suivant'), loopB),
      el('div', { className: 'row' }, btn('Paroles', 'note', lyricsWin, '', 'Afficher les paroles dans une nouvelle fenêtre'), castBtn(() => P.a, () => P.q[P.i]), provBtn(() => (P.q[P.i] || {}).c), el('span', { className: 'grow' }), el('div', { className: 'vol' }, ico('vol', 18), vol))),
    pin(el('div', { className: 'row' }, sel, btn('Charger', 'play', () => {
      const l = D.pl[sel.value]; if (!l) return toast('Choisissez une playlist.');
      P.q = l.map(t => ({ name: t.name, path: t.path, c: D.conns.find(c => c.id === t.cid) })).filter(t => t.c); P.mode = 'pl'; P.plName = sel.value;
      if (!P.q.length) { P.draw(); return toast('Playlist vide (ou stockage supprimé).'); } play(0);
    }),
    btn('Nouvelle', 'plus', async () => {
      const r = await dialog('Nouvelle playlist', [{ k: 'n', label: 'Nom de la playlist', req: true, max: 40 }], 'Créer', { check: v => RESERVED.has(v.n.trim()) || v.n.trim() in D.pl ? 'Ce nom est déjà utilisé ou interdit.' : '' });
      if (r) { D.pl[r.n.trim()] = []; save(); pls(); sel.value = r.n.trim(); }
    }),
    btn('Tout ajouter', 'plus', () => { let n = 0; for (const t of P.q) if (addTo(t, true)) n++; toast(sel.value ? n + ' titre(s) ajouté(s).' : 'Choisissez d’abord une playlist.'); }),
    btn('', 'trash', async () => { if (sel.value && await confirmBox('Supprimer la playlist « ' + sel.value + ' » ?', 'Supprimer', true)) { delete D.pl[sel.value]; save(); pls(); } }, 'dng', 'Supprimer la playlist'),
    btn('Fichiers locaux…', 'upload', () => pick.click()), pick,
    (P.rndB = btn('Aléatoire (≈100)', 'shuffle', () => randomDo(false), 'pri', 'Tire au hasard une centaine de titres dans le dossier choisi et ses sous-dossiers : liste temporaire, non enregistrée')),
    btn('', 'folder', () => randomDo(true), '', 'Choisir un autre dossier de musique pour la lecture aléatoire'),
    btn('', 'refresh', () => randomDo(false, true), '', 'Réexplorer entièrement le dossier de musique (ignore la mémoire des dossiers déjà parcourus)'),
    btn('Depuis le cloud…', 'cloud', async () => { const r = await pickCloud(['audio'], 'add'); if (r && r.files.length) { const was = P.q.length; P.q = P.q.concat(r.files); P.mode = 'folder'; P.draw(); if (P.a.paused && !P.a.src) play(was); } }),
    btn('Trier A → Z', 'list', () => sortQ(), '', 'Classer la liste de lecture (et la playlist chargée) par ordre alphabétique'),
    btn('Vider la liste', 'trash', clearQ, 'dng', 'Vider la liste de lecture (les fichiers ne sont pas supprimés)'))), ql], { w: 900, h: 700, split: 1, onclose: () => { P.a.pause(); P.tok++; freeAudio(); P.a.removeAttribute('src'); if (window.VD_NOWPLAY) window.VD_NOWPLAY.clear('music'); } });
  pls(); P.draw();
}

/* ===================== Éditeur de texte enrichi ===================== */
const OK_TAGS = new Set('B I U S STRIKE STRONG EM P BR DIV SPAN H1 H2 H3 UL OL LI A FONT BLOCKQUOTE'.split(' '));
const DROP_TAGS = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT)$/;
const CSS_OK = /^(color|background-color|font-size|text-align|font-weight|font-style|text-decoration(-line)?)$/, VAL_OK = /^[#\w\s%.,()-]+$/;
function clean(html) {   // assainisseur à liste blanche : tout le HTML affiché dans l'éditeur passe ici
  const d = new DOMParser().parseFromString(String(html), 'text/html'), root = document.createElement('div');
  (function walk(n, to) {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) to.append(c.textContent);
      else if (c.nodeType === 1) {
        if (!OK_TAGS.has(c.tagName)) { if (!DROP_TAGS.test(c.tagName)) walk(c, to); continue; }
        const e = document.createElement(c.tagName);
        if (c.tagName === 'A') { const h = httpUrl(c.getAttribute('href')); if (h) { e.href = h; e.rel = 'noopener noreferrer'; e.target = '_blank'; } }
        if (c.tagName === 'FONT') { const col = c.getAttribute('color'), sz = c.getAttribute('size'); if (/^#[0-9a-f]{3,8}$/i.test(col)) e.setAttribute('color', col); if (/^[1-7]$/.test(sz)) e.setAttribute('size', sz); }
        for (const r of (c.getAttribute('style') || '').split(';')) { const [k, v] = r.split(':').map(x => x && x.trim()); if (k && v && CSS_OK.test(k) && VAL_OK.test(v)) e.style.setProperty(k, v); }
        if (c.tagName === 'UL' && c.classList.contains('chk')) e.className = 'chk';   // liste à cocher
        if (c.tagName === 'OL' && c.classList.contains('ml')) e.className = 'ml';   // liste à plusieurs niveaux (1. / 1.1. / 1.1.1.)
        if (c.tagName === 'LI' && c.classList.contains('on') && c.parentElement && c.parentElement.classList.contains('chk')) e.className = 'on';   // ligne cochée
        walk(c, e); to.append(e);
      }
    }
  })(d.body, root);
  markWrappers(root);
  return root.innerHTML;
}
/* ligne d'imbrication : un <li> qui ne contient que des sous-listes (pas de texte) reçoit la classe « nw » (ni puce ni numéro) */
function markWrappers(r) {
  r.querySelectorAll('li').forEach(li => {
    const wr = !!li.querySelector(':scope > ul, :scope > ol') && [...li.childNodes].every(n => n.nodeType === 1 ? /^[UO]L$/.test(n.tagName) : !n.textContent.trim());
    if (li.classList.contains('nw') !== wr) { li.classList.toggle('nw', wr); if (!li.getAttribute('class')) li.removeAttribute('class'); }
  });
}
function edTextNodes(text) {   // texte brut → nœuds : les lignes « - », « 1. », « ☐ », « ☑ » (retrait de 2 espaces par niveau) redeviennent des listes
  const out = [], stack = [], hasMl = /^ *\d{1,3}\.\d{1,3}\.? /m.test(text);   // pile de { kind, list, li } ; « 1.1. » : liste à plusieurs niveaux
  for (const line of String(text).split('\n')) {
    const m = /^( *)(?:([-*•] )|(\d{1,3}(?:\.\d{1,3})*[.)] )|([☐☑] ?))(.*)$/.exec(line.replace(/\r$/, ''));
    if (!m) { stack.length = 0; out.push(el('div', {}, line.replace(/\r$/, '') || el('br'))); continue; }
    const kind = m[2] ? 'ul' : m[3] ? (hasMl ? 'ml' : 'ol') : 'chk', d = Math.min(Math.floor(m[1].length / 2), stack.length);
    stack.length = Math.min(stack.length, d + 1);
    if (stack[d] && stack[d].kind !== kind) stack.length = d;
    if (!stack[d]) { const l = el(kind === 'ol' || kind === 'ml' ? 'ol' : 'ul', kind === 'chk' ? { className: 'chk' } : kind === 'ml' ? { className: 'ml' } : {}); if (d) stack[d - 1].li.append(l); else out.push(l); stack[d] = { kind, list: l, li: null }; }
    const li = el('li', { className: m[4] && m[4][0] === '☑' ? 'on' : '', nt: 1 }, m[5] || el('br')); stack[d].list.append(li); stack[d].li = li;
  }
  return out;
}
function editor(name, src, dest) {
  const ed = el('div', { className: 'ed', contentEditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Zone de texte' });
  if ('html' in src) ed.innerHTML = clean(src.html); else ed.append(...edTextNodes(src.text));
  const nm = el('input', { value: name, maxLength: 80, 'aria-label': 'Nom du document' }), docs = el('select');
  let range = null, origin = null;   // origin : fichier ouvert { cid, path, fmt } (pour réenregistrer au même endroit)
  ed.onblur = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
  const restore = () => { if (document.activeElement !== ed) { ed.focus(); if (range) { const sl = getSelection(); sl.removeAllRanges(); sl.addRange(range); } } };
  const fixLists = () => { markWrappers(ed); ed.querySelectorAll('ul.chk ul:not(.chk)').forEach(u => u.classList.add('chk')); ed.querySelectorAll('ol.ml ol:not(.ml)').forEach(o => o.classList.add('ml')); };
  const cmd = (c, v) => { restore(); document.execCommand(c, false, v); fixLists(); };
  const curLi = () => { const sl = getSelection(); let n = sl.rangeCount ? sl.anchorNode : null; n = n && (n.nodeType === 1 ? n : n.parentNode); return n && ed.contains(n) ? n.closest('li') : null; };
  const checkList = () => {   // liste à cocher : transforme la ligne (ou la liste à puces) courante, ou en crée une
    restore(); let li = curLi(); if (!li) { document.execCommand('insertUnorderedList'); li = curLi(); }
    const ul = li && li.parentElement; if (ul && ul.tagName === 'UL') { const on = !ul.classList.contains('chk'); [ul, ...ul.querySelectorAll('ul')].forEach(u => u.classList.toggle('chk', on)); } else toast('Placez le curseur dans une liste à puces (ou une ligne vide).');
  };
  const multiList = () => {   // liste à plusieurs niveaux : 1. / 1.1. / 1.1.1. (Tab = niveau suivant, Maj+Tab = niveau précédent)
    restore(); let li = curLi(); if (!li) { document.execCommand('insertOrderedList'); li = curLi(); }
    let top = li && li.closest('ol'); if (!top) return toast('Placez le curseur dans une liste numérotée (ou une ligne vide).');
    while (top.parentElement && top.parentElement.closest('ol')) top = top.parentElement.closest('ol');
    const on = !top.classList.contains('ml'); [top, ...top.querySelectorAll('ol')].forEach(o => o.classList.toggle('ml', on));
  };
  const indentLi = dir => { restore(); if (!curLi()) return toast('Placez le curseur dans une liste (puces, numéros, cases à cocher).'); document.execCommand(dir > 0 ? 'indent' : 'outdent'); fixLists(); };
  const toggleLi = li => { if (li && li.parentElement && li.parentElement.classList.contains('chk')) li.classList.toggle('on'); };
  const eachChk = fn => ed.querySelectorAll('ul.chk > li').forEach(fn);
  const clearDone = () => { const n = ed.querySelectorAll('ul.chk > li.on').length; if (!n) return toast('Aucune ligne cochée.'); eachChk(li => { if (li.classList.contains('on')) li.remove(); }); ed.querySelectorAll('ul.chk:empty').forEach(u => u.remove()); toast(n + ' ligne(s) cochée(s) retirée(s).'); };
  const uncheckAll = () => eachChk(li => li.classList.remove('on'));
  const zone = e => { const li = e.target.closest && e.target.closest('ul.chk > li'); return li && e.target === li && e.clientX - li.getBoundingClientRect().left < 30 ? li : null; };
  ed.onmousedown = e => { if (zone(e)) e.preventDefault(); };
  ed.onclick = e => { const li = zone(e); if (li) toggleLi(li); };
  ed.onkeydown = e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { const li = curLi(); if (li) { e.preventDefault(); toggleLi(li); } }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && curLi()) { e.preventDefault(); indentLi(e.shiftKey ? -1 : 1); }
  };
  ed.oninput = e => { if (e.inputType === 'insertParagraph') { const li = curLi(); if (li && li.classList.contains('on')) li.classList.remove('on'); } };
  const tool = (t, title, c, v) => el('button', { type: 'button', title, 'aria-label': title, textContent: t, onmousedown: e => { e.preventDefault(); cmd(c, v); } });
  const tb = (t, title, fn) => el('button', { type: 'button', title, 'aria-label': title, textContent: t, onmousedown: e => { e.preventDefault(); fn(); } });
  const size = el('select', { title: 'Taille de police', onchange: () => cmd('fontSize', size.value) }); opts(size, [1, 2, 3, 4, 5, 6, 7].map(n => [n, 'Taille ' + n])); size.value = 3;
  const fill = () => opts(docs, [['', 'Mes documents…'], ...Object.keys(D.docs).sort(cmpU).map(k => [k, k])]);
  docs.onchange = () => { if (docs.value in D.docs) { nm.value = docs.value; ed.innerHTML = clean(D.docs[docs.value]); origin = null; } };
  const dst = el('select', { 'aria-label': 'Stockage' }), pth = el('input', { placeholder: '/dossier/fichier.txt', maxLength: 500, 'aria-label': 'Chemin' });
  opts(dst, [['', 'Cet appareil (téléchargement)'], ...D.conns.map(c => [c.id, c.name])]);
  if (dest) { dst.value = dest.cid; pth.value = dest.path; origin = { cid: dest.cid, path: dest.path, fmt: ext(dest.path) }; } else pth.value = '/' + name;
  const stem = () => nm.value.replace(/\.\w+$/, '') || 'document';
  const fmtOf = p => { const e = ((/\.(\w+)$/.exec(p) || [])[1] || 'txt').toLowerCase(); return EX_FORMATS.some(x => x[0] === e) || e === 'htm' ? e : (e === 'markdown' ? 'md' : 'txt'); };   // le format suit l'extension ; le reste = texte brut
  const make = async (fm, label) => {
    const t = toast(fm === 'pdf' ? 'Création du PDF…' : 'Préparation du fichier…', 0);
    try { return await exConvert(fm, clean(ed.innerHTML), (p, n) => t.set && t.set(tr('Création du PDF : page {0} / {1}…').replace('{0}', p).replace('{1}', n))); } finally { t.close(); }
  };
  const saveRemote = async () => {
    const c = D.conns.find(x => x.id === dst.value);
    let path = pth.value.trim(); if (c && !path.startsWith('/')) path = '/' + path; if (!c) path = (path.split('/').pop() || '').trim() || nm.value || 'document.txt';
    if (c && (path.split('/').includes('..') || path.endsWith('/'))) return toast('Chemin invalide.');
    const fm = fmtOf(path);
    if (c && origin && origin.cid === c.id && origin.path === path && /^(docx|odt|rtf)$/.test(origin.fmt) && !await confirmBox('Vous allez remplacer le document d’origine. L’éditeur ne gère ni les images, ni les tableaux, ni la mise en page avancée : ils seront perdus. Continuer ?', 'Remplacer', true)) return;
    try {
      const data = await make(fm);
      if (c) { await FS.write(c, path, data); toast('Enregistré : ' + path); } else { download(data, /\.\w+$/.test(path) ? path : path + '.' + fm); toast('Fichier téléchargé.'); } dirty = false;
    } catch (e) { toast(e.message, 6000); }
  };
  const xfmt = el('select', { 'aria-label': 'Format d’export' }); opts(xfmt, [...EX_FORMATS].sort((p, q) => cmpT(p[1], q[1]))); xfmt.value = 'txt';
  const exportNow = async () => {
    const fm = xfmt.value; if (fm === 'pdf') return ptSaveDialog(stem(), cb => ptHtmlPdf(clean(ed.innerHTML), '', cb));
    try { download(await make(fm), stem() + '.' + fm); } catch (e) { toast(e.message, 6000); }
  };
  let edQ = [], edI = 0, dirty = false; ed.addEventListener('input', () => { dirty = true; });   // edQ : fichiers du dossier d'où vient le fichier ouvert (précédent / suivant)
  async function openT(t, fq, fi) {   // t : { name, blob | (c, path) } ; fq / fi : liste de fichiers du dossier et position
    const prog = toast('Ouverture de ' + t.name + '…', 0);
    try {
      const b = await getBlob(t), r = await edImport(b, t.name);
      if (r.html != null) ed.innerHTML = clean(r.html); else ed.replaceChildren(...edTextNodes(r.text));
      const base = t.name.replace(/\.\w+$/, '');
      if (r.extracted) { nm.value = base + '.txt'; dst.value = ''; pth.value = '/' + base + '.txt'; origin = null; }
      else { nm.value = t.name; if (t.c) { dst.value = t.c.id; pth.value = t.path; } else { dst.value = ''; pth.value = '/' + t.name; } origin = t.c ? { cid: t.c.id, path: t.path, fmt: r.fmt } : null; }
      fixLists(); dirty = false; edQ = fq || []; edI = fi || 0; if (r.note) toast(r.note, 7000);
    } catch (e) { toast((e && e.message) || 'Ouverture impossible.', 7000); } finally { prog.close(); }
  }
  const openLocal = () => chooseLocal(ED_OPEN_EXT.split(' ').map(x => '.' + x).join(','), l => openT(l[0]));
  const openCloud = async () => { const r = await pickCloud(['text', 'doc', 'pdf', 'legacy']); if (r && r.files[r.i || 0]) openT(r.files[r.i || 0], r.files, r.i || 0); };
  const edStep = async d => {   // fichier précédent / suivant du même dossier (cloud) ; boucle aux extrémités
    if (!edQ.length && origin && origin.cid) {   // fichier ouvert depuis le Stockage cloud : on lit son dossier
      const c = D.conns.find(x => x.id === origin.cid), dir = parentP(origin.path); if (!c) return toast('Le stockage de ce fichier n’est plus connecté.');
      try { const l = sortFiles((await FS.list(c, dir, { view: true })).filter(x => x.name && !x.dir).map(x => ({ ...x, name: String(x.name) }))).filter(f => ['text', 'doc', 'pdf', 'legacy'].includes(kindOf(f.name))).map(f => ({ name: f.name, c, path: joinP(dir, f.name) })); edQ = l; edI = Math.max(0, l.findIndex(f => f.path === origin.path)); } catch (e) { return toast((e && e.message) || 'Dossier illisible.', 6000); }
    }
    if (edQ.length < 2) return toast('Pas d’autre fichier : ouvrez un fichier avec « Ouvrir (cloud)… » pour passer au précédent ou au suivant du dossier.', 6000);
    if (dirty && !(await confirmBox('Les modifications non enregistrées seront perdues. Continuer ?', 'Continuer', true))) return;
    const n = (edI + d + edQ.length) % edQ.length; openT(edQ[n], edQ, n);
  };
  /* petits écrans : trois blocs repliables (fichier, mise en forme, enregistrer/exporter) pour laisser la place d'écrire */
  const fold = (key, label, ...kids) => { const g = mobFold('ed.' + key, label, ...kids); if (typeof label === 'function') nm.addEventListener('input', g.upd); return g; };
  win('Éditeur — ' + name, 'file', [
    fold('Fichier', () => tr('Fichier') + ' : ' + (nm.value.trim() || 'sans-titre'),
    el('div', { className: 'row' }, nm, docs),
    el('div', { className: 'row tight' }, btn('Ouvrir (cet appareil)…', 'upload', openLocal, '', 'Ouvrir un fichier : TXT, Markdown, HTML, RTF, Word (.docx), OpenDocument (.odt) ou texte d’un PDF'), btn('Ouvrir (cloud)…', 'cloud', openCloud), btn('', 'prev', () => edStep(-1), '', 'Fichier précédent du dossier'), btn('', 'next', () => edStep(1), '', 'Fichier suivant du dossier')),
    ),
    fold('Mise en forme', 'Mise en forme',
    el('div', { className: 'tools' }, tool('G', 'Gras', 'bold'), tool('I', 'Italique', 'italic'), tool('S', 'Souligné', 'underline'), tool('B', 'Barré', 'strikeThrough'),
      tool('T', 'Titre', 'formatBlock', 'h2'), tool('¶', 'Paragraphe', 'formatBlock', 'p'), tool('•', 'Liste à puces', 'insertUnorderedList'), tool('1.', 'Liste numérotée', 'insertOrderedList'),
      tb('1.1', 'Liste à plusieurs niveaux : 1. / 1.1. / 1.1.1. (Tab = niveau suivant, Maj+Tab = niveau précédent)', multiList),
      tb('»', 'Niveau suivant (Tab) : décale la ligne de liste vers la droite', () => indentLi(1)), tb('«', 'Niveau précédent (Maj+Tab)', () => indentLi(-1)),
      tb('☑', 'Liste à cocher (courses…) : cliquez la case pour cocher, ou Ctrl+Entrée', checkList), tb('☑✕', 'Retirer les lignes cochées', clearDone), tb('☐↺', 'Tout décocher', uncheckAll),
      tool('⇤', 'Aligner à gauche', 'justifyLeft'), tool('↔', 'Centrer', 'justifyCenter'), tool('⇥', 'Aligner à droite', 'justifyRight'), size,
      el('input', { type: 'color', title: 'Couleur du texte', value: '#000000', oninput: e => cmd('foreColor', e.target.value) }),
      el('input', { type: 'color', title: 'Surlignage', value: '#ffff00', oninput: e => cmd('hiliteColor', e.target.value) }),
      el('button', { type: 'button', title: 'Insérer un lien', 'aria-label': 'Insérer un lien', onmousedown: async e => { e.preventDefault(); const r = await dialog('Insérer un lien', [{ k: 'u', label: 'Adresse du lien', value: 'https://', req: true, max: 500 }], 'Insérer', { check: v => httpUrl(v.u.trim()) ? '' : 'Adresse http(s) invalide.' }); if (r) cmd('createLink', httpUrl(r.u.trim())); } }, ico('link', 16))),
    ),
    ed,
    fold('Enregistrer, imprimer, exporter', 'Enregistrer, imprimer, exporter',
    el('div', { className: 'row' }, dst, pth, btn('Enregistrer', 'save', saveRemote, 'pri')),
    el('small', { className: 'mut', textContent: 'Le format suit l’extension : .docx (Word), .odt, .rtf, .md, .html, .pdf conservent la mise en forme ; .txt garde le texte et les listes (- , 1. , ☐ / ☑) mais pas le gras ni les couleurs. Sans cloud choisi, le fichier est téléchargé.' }),
    el('div', { className: 'row tight' }, btn('Garder dans mes documents', 'save', () => { D.docs[nm.value.trim() || 'sans-titre'] = clean(ed.innerHTML); save(); fill(); toast('Document gardé dans votre profil chiffré.'); }),
      btn('Imprimer', 'print', () => ptPrint(clean(ed.innerHTML)), '', 'Imprimer le document (ou « Enregistrer au format PDF » dans la fenêtre d’impression)'),
      xfmt, btn('Exporter', 'download', exportNow, '', 'Télécharger dans le format choisi (le PDF peut aussi aller sur votre cloud WebDAV)')))], { w: 720, h: 600 });
  fill();
  return { open: openT };
}

/* ===================== Post-it ===================== */
/* Tous les post-it vivent dans une fenêtre défilante ; jusqu'à 5 peuvent être épinglés sur le bureau (données chiffrées avec le profil). */
const MAX_PINS = 5, NOTE_COLORS = ['y', 'p', 'g', 'b', 'o'], NOTE_TA = new Map();
const pinned = () => D.notes.filter(n => n.pin);
function linkTA(n, ta) {   // garde les deux zones de saisie d'un même post-it (liste / bureau) synchronisées sans les re-créer
  ta.value = n.text; ta.maxLength = 2000;
  const set = NOTE_TA.get(n.id) || new Set(); NOTE_TA.set(n.id, set); set.add(ta);
  ta.oninput = () => { n.text = ta.value; n.t = Date.now(); for (const o of set) { if (!o.isConnected) set.delete(o); else if (o !== ta) o.value = ta.value; } save(); };
}
function noteFn(n, again) {
  const colors = el('div', { className: 'row tight sw' }, ...NOTE_COLORS.map(k => el('button', { type: 'button', className: 'swc n-' + k + (n.color === k ? ' on' : ''), title: 'Couleur', 'aria-label': 'Couleur ' + k, onclick: () => { n.color = k; save(); again(); } })));
  return colors;
}
function renderPinned() {
  const layer = $('#notes'); if (!layer) return; layer.replaceChildren();
  if (!D) return;
  for (const n of pinned()) {
    const maxX = Math.max(0, innerWidth - (n.w || 180) - 10), maxY = Math.max(0, innerHeight - (n.h || 190) - 50);
    n.x = Math.min(n.x, maxX); n.y = Math.min(n.y, maxY);
    const ta = el('textarea', { 'aria-label': 'Post-it épinglé', placeholder: 'Écrivez ici…' }); linkTA(n, ta);
    const hd = el('div', { className: 'ph', tabIndex: 0, title: 'Glisser pour déplacer (ou flèches du clavier)' }, ico('pin', 14), el('span', { className: 'grow' }),
      el('button', { type: 'button', title: 'Détacher du bureau (reste dans la liste)', 'aria-label': 'Détacher du bureau', onclick: () => { n.pin = false; save(); renderPinned(); NOTES_DRAW(); } }, ico('x', 13)));
    const grip = el('div', { className: 'pr', tabIndex: 0, role: 'separator', title: 'Glisser pour redimensionner (ou flèches du clavier)', 'aria-label': 'Redimensionner le post-it' });
    const box = el('div', { className: 'pn n-' + n.color, style: `left:${n.x}px;top:${n.y}px` }, hd, ta, grip);
    const sz = (w, h) => {   // taille limitée : 120–640 × 110–640, et jamais plus grande que l'écran restant
      n.w = Math.round(Math.min(640, innerWidth - n.x - 4, Math.max(120, w))); n.h = Math.round(Math.min(640, innerHeight - n.y - 50, Math.max(110, h)));
      box.style.width = n.w + 'px'; box.style.height = n.h + 'px';
    };
    if (n.w) sz(n.w, n.h || 160);
    grip.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY, w0 = box.offsetWidth, h0 = box.offsetHeight;
      grip.onpointermove = m => sz(w0 + m.clientX - x0, h0 + m.clientY - y0);
      grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; save(); };
    };
    grip.onkeydown = e => { const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key]; if (d) { e.preventDefault(); sz(box.offsetWidth + d[0], box.offsetHeight + d[1]); save(); } };
    const move = (x, y) => { const mx = Math.max(0, innerWidth - box.offsetWidth - 10), my = Math.max(0, innerHeight - box.offsetHeight - 50); n.x = Math.min(mx, Math.max(0, x)); n.y = Math.min(my, Math.max(0, y)); box.style.left = n.x + 'px'; box.style.top = n.y + 'px'; };
    hd.onpointerdown = e => {
      if (e.target.closest('button')) return; e.preventDefault(); hd.setPointerCapture(e.pointerId);
      const dx = e.clientX - n.x, dy = e.clientY - n.y;
      hd.onpointermove = m => move(m.clientX - dx, m.clientY - dy);
      hd.onpointerup = () => { hd.onpointermove = hd.onpointerup = null; save(); };
    };
    hd.onkeydown = e => { const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key]; if (d) { e.preventDefault(); move(n.x + d[0], n.y + d[1]); save(); } };
    layer.append(box);
  }
}
let NOTES_DRAW = () => {};
/* ----- Pense-Bête dans une fenêtre du bureau : même code et mêmes données que la page /Pense-Bete/ ; protégé par son propre mot de passe ou passkey ----- */
let MEMO_WIN = null;
function memoWin() {
  if (typeof memoApp !== 'function') return toast('Pense-Bête : fichiers manquants (memo-core.js, memo-ed.js, memo-ui.js, memo-app.js, memo-export.js).', 7000);
  if (MEMO_WIN && MEMO_WIN.w.isConnected) { MEMO_WIN.w.hidden = false; MEMO_WIN.w.style.zIndex = ++Z; return; }
  const host = el('div', { className: 'pb-host' });
  const w = win('Pense-Bête', 'note', [host], { w: 1100, h: 720, max: innerWidth < 1000, cls: 'pbwin', onclose: () => { try { MEMO.status() === 'open' && MEMO.lock(); } catch { /* fermeture */ } MEMO_WIN = null; } });
  const app = memoApp({ container: host, mode: 'desk', importDrives: () => (D.conns || []).filter(c => c.type === 'dav' || c.url).map(c => ({ ...c })), importRelay: () => (D.relay && D.relay.url ? { ...D.relay } : null), openOutside: () => { const u = new URL('Pense-Bete/', location.href).href; if (!window.open(u, '_blank', 'noopener')) toast('Le navigateur a bloqué l’ouverture : autorisez les fenêtres pour ce site ou ouvrez ' + u, 9000); } });
  MEMO_WIN = { w, app };
}

function notesWin() {
  if (UI.notes && UI.notes.isConnected) { UI.notes.hidden = false; UI.notes.style.zIndex = ++Z; return; }
  const list = el('div', { className: 'col notes' }), count = el('small', { className: 'mut' });
  const pinBtn = n => btn(n.pin ? 'Détacher' : 'Épingler', 'pin', () => {
    if (!n.pin && pinned().length >= MAX_PINS) return toast('Maximum ' + MAX_PINS + ' post-it épinglés : détachez-en un d’abord.', 4500);
    n.pin = !n.pin; if (n.pin) { const k = pinned().length - 1; n.x = 130 + k * 196; n.y = 30; } save(); renderPinned(); draw();
  }, n.pin ? 'on' : '', n.pin ? 'Retirer du bureau' : 'Épingler sur le bureau');
  const draw = () => {
    count.textContent = 'Épinglés sur le bureau : ' + pinned().length + ' / ' + MAX_PINS;
    list.replaceChildren(...(D.notes.length ? D.notes.map(n => {
      const ta = el('textarea', { 'aria-label': 'Post-it', placeholder: 'Écrivez ici…' }); linkTA(n, ta);
      return el('div', { className: 'note n-' + n.color }, ta,
        el('div', { className: 'row tight' }, noteFn(n, () => { renderPinned(); draw(); }), el('span', { className: 'grow' }), pinBtn(n),
          btn('', 'trash', async () => { if (!n.text.trim() || await confirmBox('Supprimer ce post-it ?', 'Supprimer', true)) { D.notes = D.notes.filter(x => x !== n); NOTE_TA.delete(n.id); save(); renderPinned(); draw(); } }, 'dng', 'Supprimer le post-it')));
    }) : [el('p', { className: 'mut', textContent: 'Aucun post-it. Cliquez sur « Nouveau post-it ».' })]));
  };
  NOTES_DRAW = draw;
  const add = () => {
    if (D.notes.length >= 300) return toast('Limite de 300 post-it atteinte.');
    const n = { id: uid(), text: '', color: NOTE_COLORS[D.notes.length % NOTE_COLORS.length], pin: false, x: 40, y: 40, t: Date.now() };
    D.notes.unshift(n); save(); draw(); const f = list.querySelector('textarea'); f && f.focus();
  };
  UI.notes = win('Post-it', 'note', [pin(el('div', { className: 'row' }, btn('Nouveau post-it', 'plus', add, 'pri'), el('span', { className: 'grow' }), count)), list], { w: 380, h: 520, onclose: () => { NOTES_DRAW = () => {}; UI.notes = null; } });
  draw();
}

/* ===================== Réglages, compte, à propos ===================== */
const ABOUT = 'Bienvenue dans mon PC virtuel sormick Cloud ! Il s’agit d’un mini Windows virtuel ! Vos apps (sur le cloud), vos lecteurs cloud WebDAV accessibles, votre App Store et votre bureau, et tout ceci sans mises à jour contraignantes ! Profitez !';
/* Contact : aucun service ni serveur. Le message est placé dans un nouvel e-mail ouvert par votre messagerie (lien mailto:) ;
   l'adresse du destinataire n'est jamais affichée dans l'interface (elle est seulement encodée dans config.js). */
const hasContact = () => { try { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typeof CONTACT === 'object' && CONTACT && CONTACT.to ? CONTACT.to() : ''); } catch { return false; } };   // pas d'adresse configurée (config.js) : le lien n'est pas affiché
async function contact() {
  const to = typeof CONTACT === 'object' && CONTACT && CONTACT.to ? CONTACT.to() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return toast('Contact non configuré (config.js).');
  const r = await dialog('Contactez-moi', [
    { k: 'n', label: 'Votre nom (facultatif)', max: 80 },
    { k: 'm', label: 'Votre message', type: 'textarea', req: true, max: 1500 }],
    'Ouvrir mon e-mail', { note: 'Un nouvel e-mail s’ouvrira dans votre messagerie, adressé à moi et déjà rempli : il vous restera à l’envoyer.' });
  if (!r) return;
  const body = (r.n.trim() ? 'De la part de ' + r.n.trim() + '\n\n' : '') + r.m.trim();
  const link = el('a', { href: 'mailto:' + to + '?subject=' + encodeURIComponent('Message depuis sormick Cloud') + '&body=' + encodeURIComponent(body) });
  document.body.append(link); link.click(); link.remove();
  toastAct('Votre messagerie devrait s’ouvrir. Rien ne s’est ouvert ?', 'Copier le message', () => copyText('À : ' + to + '\nObjet : Message depuis sormick Cloud\n\n' + body), 14000);
}
/* Fenêtre « À propos » de bienvenue : seulement quand AUCUN profil n'est enregistré sur cet appareil au démarrage (première utilisation, ou après effacement des données). Dès qu'un profil existe, elle ne s'ouvre plus seule. */
const NO_PROFILE_AT_BOOT = !G.users.length;
let ABOUT_DONE = false;
function aboutWin() {
  win('À propos', 'info', [el('div', { className: 'about' }, el('img', { className: 'alogo', src: 'logo.png', alt: 'sormick Cloud', draggable: false }),
    el('p', {}, ABOUT, ' ', ...(hasContact() ? [el('button', { type: 'button', className: 'lnk', onclick: () => contact() }, 'Contactez-moi.')] : [])))], { w: 460, h: 480 });
}
function tutoBox() {
  const nm = el('b', { className: 'grow' });
  const upd = () => { nm.textContent = D.tuto ? D.tuto.name : 'Aucun PDF choisi'; op.disabled = rm.disabled = !D.tuto; };
  const op = btn('Ouvrir', 'book', () => tutoOpen()), rm = btn('Retirer', 'trash', async () => { await tutoRemove(); upd(); }, 'dng'),
    ch = btn('Choisir / remplacer le PDF…', 'upload', async () => { if (await tutoChoose(false)) { upd(); } });
  upd();
  return el('div', { className: 'fld' }, el('span', { textContent: 'Tutoriel (PDF) — bouton « Tutoriel » de la barre des tâches' }), el('div', { className: 'row tight' }, nm), el('div', { className: 'row tight' }, op, ch, rm),
    el('small', { className: 'mut', textContent: 'Le PDF est choisi sur cet appareil et enregistré dans ce navigateur pour votre compte (non chiffré ; il ne quitte cet appareil que vers VOTRE cloud, si vous activez la sauvegarde : « Sauvegarder maintenant »). Pour le mettre à jour, choisissez simplement le nouveau fichier.' }));
}
function settings() {
  const proxy = el('input', { placeholder: 'https://passerelle.exemple.org (facultatif)', value: D.proxy, maxLength: 500 });
  const tok = el('input', { type: 'password', placeholder: D.ptoken ? '•••••••• (inchangé)' : 'Jeton de la passerelle', autocomplete: 'new-password', maxLength: 300 });
  const lockM = el('input', { type: 'number', min: 0, max: 240, value: D.lock });
  const ddg = el('input', { type: 'checkbox', checked: D.ddg }), mlk = el('input', { type: 'checkbox', checked: D.mlink !== false });
  const submit = () => {
    const v = proxy.value.trim().replace(/\/$/, '');
    if (v && !(/^https:\/\//i.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(v)) || (v && !httpUrl(v))) return toast('Passerelle : adresse https:// requise (http seulement en localhost).', 5000);
    D.proxy = v; if (tok.value) D.ptoken = tok.value; if (!v) D.ptoken = '';
    D.lock = Math.min(240, Math.max(0, Math.round(+lockM.value || 0))); D.ddg = ddg.checked; D.mlink = mlk.checked;
    save(); armIdle(); tok.value = ''; toast('Réglages enregistrés.');
  };
  win('Réglages', 'sliders', [
    el('label', { className: 'fld' }, el('span', { textContent: 'Langue de l’interface' }), langSelect()),
    el('label', { className: 'fld' }, el('span', { textContent: 'Type d’écran' }), screenSelect()),
    el('label', { className: 'fld' }, el('span', { textContent: 'Marge de sécurité de l’écran (TV), % (vide = automatique)' }), ovSelect()),
    screenInfoBox(),
    el('div', { className: 'row' }, btn('Ranger les icônes du bureau de A à Z', 'list', sortDesk, '', 'Classe par ordre alphabétique les raccourcis posés sur le bureau')),
    el('label', { className: 'fld' }, el('span', { textContent: 'Verrouillage automatique après inactivité (minutes, 0 = jamais)' }), lockM),
    el('label', { className: 'row tight' }, ddg, el('span', { textContent: 'Chercher l’icône d’un site via DuckDuckGo si le site n’en fournit pas (révèle le nom du site à ce service)' })),
    el('label', { className: 'row tight' }, mlk, el('span', { textContent: 'Chercher la description d’un site via les services en ligne Microlink puis Jina Reader si le site refuse la lecture (révèle l’adresse du site à ces services), et la traduire avec MyMemory si le navigateur ne sait pas le faire (reçoit seulement le texte de la description)' })),
    tutoBox(),
    provBox(),
    dlkBox(),
    el('details', { className: 'frm' }, el('summary', { textContent: 'Passerelle auto-hébergée (facultatif)' }), el('div', { className: 'col' },
      el('small', { className: 'mut', textContent: 'Inutile pour WebDAV et pour la plupart des apps. Inutile pour WebDAV. Sert uniquement à afficher dans le bureau les sites qui interdisent l’intégration, ou à relayer un WebDAV sans CORS. Adresse et jeton sont chiffrés dans votre profil.' }), proxy, tok)),
    el('div', { className: 'row end' }, btn('Enregistrer', 'save', submit, 'pri'))], { w: 560, h: 520 });
}
function accountWin() {
  const u = SESSION.user;
  const chg = async () => {
    const r = await dialog('Changer le mot de passe', [
      { k: 'o', label: 'Mot de passe actuel', type: 'password', req: true, max: 200 }, { k: 'n', label: 'Nouveau mot de passe (8 caractères minimum)', type: 'password', req: true, max: 200 }, { k: 'c', label: 'Confirmer le nouveau mot de passe', type: 'password', req: true, max: 200 }],
      'Changer', { check: v => v.n !== v.c ? 'Les mots de passe diffèrent.' : v.n.length < 8 ? 'Mot de passe : 8 caractères minimum.' : '' });
    if (!r) return;
    const t = toast('Re-chiffrement du profil…', 0);
    try { await changePassword(r.o, r.n); t.close(); toast('Mot de passe modifié.'); if (u.pin) { pinDisable(); renderPin(); toast('Le code PIN de cette TV a été supprimé car le mot de passe a changé : recréez-le ci-dessous.', 8000); } if (pkList(u).length) { const t2 = toast('Confirmez avec votre clé d’accès pour la mettre à jour…', 0); try { const gone = await pkRewrap(r.n); t2.close(); toast('Clé d’accès mise à jour.', 4000); if (gone > 0) toast(tr('{0} clé(s) d’accès d’autres appareils retirée(s) : elles contenaient l’ancien mot de passe. Réactivez-les sur ces appareils.').replace('{0}', gone), 9000); } catch (e) { t2.close(); toast(e.message, 8000); } renderPk(); } } catch (e) { t.close(); toast(e.message, 5000); }
  };
  const expAll = async () => {
    const n = G.users.length;
    const r = await dialog('Exporter tous mes profils', [
      { k: 'p', label: 'Mot de passe de l’export (8 caractères minimum)', type: 'password', req: true, max: 200 }, { k: 'q', label: 'Confirmer le mot de passe de l’export', type: 'password', req: true, max: 200 },
      { k: 'f', label: 'Mot de passe du fichier de profils (facultatif, recommandé)', type: 'password', max: 200 }, { k: 'f2', label: 'Confirmer le mot de passe du fichier de profils', type: 'password', max: 200 }], 'Exporter',
      { note: 'Le fichier contient ' + (n > 1 ? 'les ' + n + ' profils' : 'le profil') + ' de cet appareil avec leurs connexions cloud (mots de passe WebDAV), relais et jetons. Chaque profil reste chiffré par son mot de passe, et l’ensemble est chiffré une seconde fois par le mot de passe de l’export, qui sera demandé à l’import. Choisissez-le différent de vos mots de passe de profil ; il ne peut pas être récupéré. Raccourcis, playlist, miniatures et PDF ne sont pas inclus : ils se récupèrent dans votre cloud.',
        check: v => v.p !== v.q ? 'Les mots de passe de l’export diffèrent.' : v.p.length < 8 ? 'Mot de passe de l’export : 8 caractères minimum.' : v.f !== v.f2 ? 'Les deux mots de passe du fichier sont différents.' : '' });
    if (!r) return;
    const t = toast('Chiffrement de l’export…', 0);
    try {
      const bytes = await profilesPack(await exportAllProfiles(r.p), r.f || ''), save = () => { download(new Blob([bytes], { type: 'application/octet-stream' }), 'sormick-profils.SPR'); toast('Fichier de profils enregistré.', 4000); };
      t.close(); save();
      const code = bytes.length < 4e6 ? profilesCode(bytes) : '';
      await dialog('Export des profils', code ? [{ k: 'c', label: 'Code de profils (à coller sur l’autre appareil)', type: 'textarea', value: code, rows: 3, max: 6e6, copy: true }] : [], 'Fermer', {
        note: 'Le fichier .SPR (illisible dans un bloc-notes) se charge sans rien copier : le contenu reste caché. Le fichier et le code contiennent vos profils chiffrés (connexions cloud, relais, jetons). Gardez les mots de passe pour vous. Sans mot de passe de fichier, le .SPR est illisible à l’œil mais pas secret : traitez-le comme une clé et supprimez-le après usage.',
        extra: () => btn('Enregistrer le fichier de profils (.SPR)', 'download', save, 'wide') });
    } catch (e) { t.close(); toast(e.message); }
  };
  const del = async () => {
    const r = await dialog('Supprimer mon compte', [{ k: 'p', label: 'Mot de passe', type: 'password', req: true, max: 200 }], 'Supprimer définitivement', { danger: true, note: 'Votre bureau, vos connexions, playlists et documents seront effacés de cet appareil. Votre catalogue de raccourcis (App Store), vos miniatures et votre PDF de tutoriel seront aussi effacés. Les autres utilisateurs ne sont pas touchés.' });
    if (!r) return;
    const t = toast('Suppression…', 0);
    try { await deleteUser(u.id, r.p); thumbPurge(u.id).catch(() => {}); t.close(); showLogin(); toast('Compte supprimé.'); } catch (e) { t.close(); toast(e.message, 5000); }
  };
  const apk = avatarPicker(u.av, () => u.name), head = el('div', { className: 'row' });
  const showHead = () => head.replaceChildren(avatar(u, 56), el('div', {}, el('b', { textContent: u.name }), el('div', { className: 'mut', textContent: 'Données chiffrées sur cet appareil' })));
  showHead();
  const avBox = el('details', { className: 'frm' }, el('summary', { textContent: 'Changer mon avatar' }), el('div', { className: 'col' }, apk.node,
    el('small', { className: 'mut', textContent: 'L’avatar est visible sur l’écran de connexion de cet appareil (il n’est donc pas chiffré).' }),
    btn('Enregistrer l’avatar', 'save', () => { if (setAvatar(apk.get())) { UI.me.replaceChildren(avatar(u, 34), el('span', { textContent: u.name })); showHead(); toast('Avatar enregistré.'); } else toast('Stockage local indisponible.'); }, 'pri')));
  const pkBox = el('div', { className: 'col' });
  const pinBox = el('div', { className: 'col' });
  const renderPin = () => {   // visible sur les écrans de TV seulement
    if (typeof pinOk !== 'function' || !pinOk()) { pinBox.hidden = true; return; }
    pinBox.hidden = false;
    pinBox.replaceChildren(u.pin
      ? btn('Désactiver le code PIN', 'lock', () => { pinDisable(); toast('Code PIN désactivé sur cette TV.'); renderPin(); }, '', 'Désactiver le code PIN : ne plus déverrouiller cette TV avec lui (le mot de passe reste valable)')
      : btn('Activer le code PIN (TV)', 'lock', async () => { await pinSetupDlg(); renderPin(); }, '', 'Activer le code PIN (TV) : déverrouiller le profil avec 6 chiffres sur cette TV'));
  };
  renderPin();
  const renderPk = () => {
    if (typeof pkSupported !== 'function' || !pkSupported()) { pkBox.replaceChildren(el('small', { className: 'mut', textContent: 'Clé d’accès : non disponible dans ce navigateur.' })); return; }
    const list = pkList(u);
    const add = async () => {
      const r = await dialog(list.length ? 'Ajouter une clé d’accès' : 'Activer la clé d’accès', [
        { k: 'n', label: 'Nom de cette clé d’accès (par exemple : Smartphone)', value: pkDefaultName(list), max: 30 },
        { k: 'p', label: 'Votre mot de passe actuel', type: 'password', req: true, max: 200 }], 'Continuer',
        { note: 'Vous pourrez ensuite vous connecter avec Windows Hello, Touch ID / Face ID, votre téléphone ou une clé de sécurité. Chaque appareil a sa propre clé : celles déjà enregistrées restent valables. Le mot de passe reste valable.' });
      if (!r) return;
      const t = toast('Suivez les instructions de votre appareil…', 0);
      try { await pkEnable(r.p, r.n); t.close(); toast('Clé d’accès activée : elle apparaît sur l’écran de connexion.', 6000); } catch (e) { t.close(); toast(e.message, 8000); }
      renderPk();
    };
    pkBox.replaceChildren(
      ...(list.length ? [el('small', { className: 'mut', textContent: list.length > 1 ? 'Vos clés d’accès :' : 'Votre clé d’accès :' })] : []),
      ...list.map(e => el('div', { className: 'row', style: 'align-items:center;gap:8px;flex-wrap:wrap' },
        el('span', { textContent: (e.n || tr('Clé d’accès')) + (e.t ? ' · ' + new Date(e.t).toLocaleDateString() : '') }),
        btn('Retirer', 'trash', async () => {
          if (!await confirmBox(tr('Retirer la clé d’accès « {0} » ? Vous pourrez toujours vous connecter avec le mot de passe. (Supprimez-la aussi dans les réglages de votre navigateur ou de votre téléphone si vous le souhaitez.)').replace('{0}', e.n || tr('Clé d’accès')), 'Retirer', true)) return;
          pkRemove(e.cid); toast('Clé d’accès retirée.', 4000); renderPk();
        }, 'dng', tr('Retirer') + ' : ' + (e.n || '')))),
      list.length < PK_MAX ? btn(list.length ? 'Ajouter une autre clé d’accès' : 'Activer la clé d’accès', 'key', add, '', list.length ? 'Ajouter une clé d’accès pour un autre appareil (smartphone, ordinateur…) : les clés déjà enregistrées restent valables' : 'Activer la clé d’accès : se connecter avec Windows Hello, Touch ID / Face ID, un téléphone ou une clé de sécurité') : el('small', { className: 'mut', textContent: '8 clés d’accès au maximum : retirez-en une avant d’en ajouter.' }));
  };
  renderPk();
  win('Mon compte', 'user', [
    head, avBox, syncBox(),
    btn('Sauvegarder maintenant dans mon cloud', 'upload', saveNowBtn, 'pri', 'Sauvegarder immédiatement mes données (profil, raccourcis, playlist, miniatures, PDF) dans le cloud choisi'), btn('Verrouiller / changer d’utilisateur', 'logout', askLock, 'pri', 'Verrouiller la session (raccourci clavier : Alt + L)'), btn('Changer le mot de passe', 'lock', chg), pkBox, pinBox,
    btn('Exporter tous mes profils (chiffrés)', 'download', expAll, '', 'Seul export vers l’ordinateur : tous les profils de cet appareil avec leurs clouds, relais et jetons, protégés par un mot de passe d’export que vous choisissez ; raccourcis, playlist, miniatures et PDF se récupèrent dans le cloud'), btn('Supprimer mon compte', 'trash', del, 'dng')], { w: 460, h: 720 });
}

/* ===================== Session : connexion, verrouillage ===================== */
let D = null;                       // données déchiffrées de l'utilisateur connecté
const UI = { idle: null, me: null, notes: null, mailAt: 0 };
function armIdle() {
  clearTimeout(UI.idle);
  if (!D || !D.lock) return;
  UI.idle = setTimeout(() => { if (!P.a.paused) return armIdle(); lockNow(); }, D.lock * 60000);
}
{ let lastIdleArm = 0;   // toute activité (souris, doigt, défilement, saisie, clavier IME) repousse le verrouillage ; limité à 1 fois par seconde
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove', 'scroll', 'input', 'compositionupdate', 'focusin']) addEventListener(ev, () => { if (!D) return; const t = Date.now(); if (t - lastIdleArm < 1000 && ev !== 'pointerdown' && ev !== 'keydown') return; lastIdleArm = t; armIdle(); }, { capture: true, passive: true }); }
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
/* Raccourci clavier : Alt + L verrouille tout de suite (sans question), si une session est ouverte */
addEventListener('keydown', e => {
  if (e.code !== 'KeyL' || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
  if (!D || !SESSION || !SESSION.user) return;
  e.preventDefault(); lockNow();
}, true);
/* Verrouillage demandé par l'utilisateur : propose d'abord de sauvegarder dans le cloud (le verrouillage automatique par inactivité, lui, ne pose pas de question) */
async function askLock() {
  const c = bkConn();
  if (c && D.sync && !D.sync.auto && !pendingPull(SESSION.user.id) && (BK.dirty || !D.sync.last)) {
    const r = await dialog('Sauvegarder avant de verrouiller ?', [], 'Sauvegarder et verrouiller', { alt: 'Verrouiller sans sauvegarder',
      note: (D.sync.last ? 'Vos données ont changé depuis la dernière sauvegarde' : 'Ce profil n’a pas encore été sauvegardé') + ' dans votre cloud « ' + (c.name || hostOf(c.url)) + ' ». Voulez-vous la faire maintenant ?' });
    if (!r) return;
    if (!r.alt && !(await backupNow(false)) && !(await confirmBox('La sauvegarde a échoué. Verrouiller quand même ?', 'Verrouiller'))) return;
  }
  return lockNow();
}
async function lockNow() { if (typeof LLMOK !== 'undefined') LLMOK.s = null; if (typeof prFlush === 'function' && PR.dirty) { try { await prFlush(); } catch { /* repris à la prochaine connexion */ } } if (typeof PR !== 'undefined') { PR.items = []; PR.del = {}; PR.cloudOk = false; PR.t = 0; PR.st = 'idle'; } RNDMEM.clear(); dlkClose(); if (BK.dirty && D && D.sync && D.sync.auto && bkConn()) await backupNow(true); await flushPending(); P.a.pause(); streamClear(); lock(); showLogin(); }

function legacySeed() {   // reprise des anciennes données en clair (version précédente), puis chiffrement
  let o; try { o = JSON.parse(localStorage.getItem('vd') || 'null'); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  if (Array.isArray(o.apps)) for (const a of o.apps) {
    const h = a && typeof a.name === 'string' && httpUrl(a.url);
    if (h && !G.apps.some(x => x.url === h && x.name === a.name)) G.apps.push({ id: str(a.id, 60) || uid(), name: str(a.name, 40), url: h, cat: str(a.cat, 30), desc: '', mode: a.mode === 'tab' ? 'tab' : 'auto', img: '' });
  }
  saveG();
  return { desk: o.desk, wp: o.wp && o.wp.t === 'u' ? o.wp : undefined, conns: Array.isArray(o.conns) ? o.conns.map(c => ({ ...c, pass: '' })) : [], pl: o.pl, docs: o.docs, proxy: o.proxy };
}
/* Langue de l'interface (16 langues, i18n.js) : liste déroulante sur l'écran de connexion et dans Réglages. */
function relocalize() {
  if (D) {
    closeAll(); buildBar(); UI.me.replaceChildren(avatar(SESSION.user, 34), el('span', { textContent: SESSION.user.name })); renderDesk(); renderPinned(); tick(); settings();
  } else { buildBar(); showLogin(G.last); }
}
function langSelect() {
  const s = el('select', { 'aria-label': 'Langue de l’interface', title: 'Langue de l’interface', className: 'langsel' }); s.replaceChildren(...i18nLangsSorted().map(([c, n]) => el('option', { value: c, textContent: n, nt: 1 }))); s.value = LANG;   // noms de langues dans leur propre langue : jamais traduits
  s.onchange = () => { i18nSet(s.value); relocalize(); }; return s;
}
function screenSelect() {   // type d'écran : automatique, ou forcé (une TV non reconnue : le code PIN et le curseur de télécommande en dépendent)
  const s = el('select', { 'aria-label': 'Type d’écran', title: 'Type d’écran : à régler sur TV si votre télévision n’est pas reconnue (le code PIN et le curseur de télécommande sont réservés aux TV)', className: 'langsel' });
  opts(s, [['', 'Écran : automatique'], ['tv', 'Écran : TV'], ['desktop', 'Écran : ordinateur'], ['tablet', 'Écran : tablette'], ['phone', 'Écran : smartphone']]);
  s.value = devInfo().forced; s.onchange = () => { devForce(s.value); relocalize(); }; return s;
}
function ovSelect() {   // marge de sécurité d'écran (overscan TV) : automatique (vide), ou un pourcentage choisi à la main si des boutons restent inatteignables
  const inp = el('input', { type: 'number', min: 0, max: 10, step: 1, placeholder: 'auto', value: ovInfo(), style: 'width:76px', 'aria-label': tr('Marge de sécurité de l’écran (TV), % (vide = automatique)') });
  inp.onchange = () => { ovForce(inp.value.trim()); inp.value = ovInfo(); relocalize(); };
  return inp;
}
function screenInfoBox() {   // pour comprendre pourquoi un écran n'est pas reconnu comme TV
  const i = devInfo(), txt = 'affichage=' + i.dev + ' · automatique=' + i.auto + ' · forcé=' + (i.forced || '-') + '\ntaille=' + i.w + '×' + i.h + ' · densité=' + i.dpr + ' · points tactiles=' + i.touch + ' · pointeur=' + i.ptr + ' · survol=' + i.hover + '\n' + i.ua;
  return el('details', { className: 'frm' }, el('summary', { textContent: 'Informations sur cet écran' }), el('div', { className: 'col' }, el('pre', { className: 'diag', textContent: txt }), btn('Copier', 'copy', () => copyText(txt), '', 'Copier ces informations')));
}
const head = () => [el('div', { className: 'brand' }, ico('cloud', 30), el('h1', { textContent: 'sormick Cloud' })), el('p', { className: 'mut', textContent: 'Votre PC virtuel dans le navigateur' }), el('div', { className: 'row center' }, ico('globe', 16), langSelect(), ico('tv', 16), screenSelect())];
async function importProfilesBytes(buf, text) {   // octets d'un fichier .SPR / d'un code, ou texte d'un ancien fichier .json ; demande les mots de passe ; null si annulé
  if (buf) {
    const inf = profilesPackInfo(buf); if (!inf) throw new Error('Ce fichier n’est pas un fichier de profils (.SPR).');
    let fpw = ''; if (inf.pw) { const r = await dialog('Fichier de profils protégé', [{ k: 'p', label: 'Mot de passe du fichier de profils', type: 'password', req: true, max: 300 }], 'Ouvrir'); if (!r) return null; fpw = r.p; }
    const t = toast('Déchiffrement…', 0); try { text = await profilesUnpack(buf, fpw); } finally { t.close(); }
  }
  let pass = '';
  if (profilesFileEncrypted(text)) {
    const r = await dialog('Mot de passe de l’export', [{ k: 'p', label: 'Mot de passe choisi lors de l’export des profils', type: 'password', req: true, max: 200 }], 'Importer', { note: 'Ce mot de passe protège les connexions cloud, relais et jetons contenus dans le fichier. Il a été créé au moment de l’export.' });
    if (!r) return null; pass = r.p;
  }
  const t = toast('Déchiffrement…', 0);
  try { return await importProfiles(text, pass); } finally { t.close(); }
}
async function importProfilesFile(file) {   // lit le fichier .SPR (binaire, contenu jamais affiché) ou un ancien .json
  if (file.size > 260e6) throw new Error('Fichier trop volumineux.');
  const buf = new Uint8Array(await file.arrayBuffer());
  return profilesPackInfo(buf) ? importProfilesBytes(buf) : importProfilesBytes(null, new TextDecoder().decode(buf));
}
async function importProfilesCode() {   // code « PR1.… » collé
  const v = await dialog('Code de profils', [{ k: 'c', label: 'Collez le code de profils (PR1.…)', type: 'textarea', rows: 4, max: 6e6, req: true }], 'Importer');
  if (!v) return null; return importProfilesBytes(profilesCodeBytes(v.c));
}
const profilesImported = r => { toast(r.ids.length + ' profil(s) importé(s)' + (r.skipped ? ', ' + r.skipped + ' déjà présent(s)' : '') + ' : saisissez le mot de passe de chacun.', 6000); showLogin(r.ids[0]); };
async function profileCodePick() { try { const r = await importProfilesCode(); if (r) profilesImported(r); } catch (e) { toast(e.message, 5000); } }
function profileImportPick() {   // « Importer un profil » depuis le premier écran (aucun utilisateur encore)
  const f = el('input', { type: 'file', accept: '.SPR,.spr,.json,application/json,application/octet-stream', hidden: true });
  f.onchange = async () => {
    const file = f.files[0]; f.remove(); if (!file) return;
    try { const r = await importProfilesFile(file); if (r) profilesImported(r); } catch (e) { toast(e.message, 5000); }
  };
  document.body.append(f); f.click();
}

/* ===================== Jumelage téléphone/TV par code QR (4e option, additive : ne touche pas aux 3 boutons ci-dessus) =====================
   La logique commune (QR, code à 6 chiffres, chiffrement, relais) est dans pairshare.js, partagée avec Pense-Bête (memo-ui.js → memoPairDlg).
   Ici : seule l'interprétation de la donnée reçue, EXACTEMENT comme les 3 boutons existants (aucune de leurs fonctions n'est modifiée). */
function restorePhoneDlg() {
  return pairStartDlg({ onPayload: async p => {
    if (p && p.kind === 'webdav') return restoreFrom(p.cd, p.ru || '', p.rt || '');
    if (p && p.kind === 'code') { const r = await importProfilesBytes(profilesCodeBytes(p.code)); if (r) profilesImported(r); return; }
    if (p && p.kind === 'file') { const r = await importProfilesBytes(b64d(p.data)); if (r) profilesImported(r); return; }
    toast('Donnée reçue du téléphone non reconnue.', 5000);
  } });
}
/* Un seul bouton qui ouvre un petit menu (ctxMenu) avec les options d'import/restauration, pour éviter d'aligner trop de boutons à la suite */
function importMenuBtn(items) {
  return btn('Importer ou restaurer un profil', 'more', e => { const r = e.currentTarget.getBoundingClientRect(); ctxMenu(r.left, r.bottom + 4, items); }, '');
}
function createForm(card, first) {
  const nm = el('input', { placeholder: 'Nom d’utilisateur', maxLength: 24, autocomplete: 'username' });
  const p1 = el('input', { type: 'password', placeholder: 'Mot de passe (8 caractères minimum)', autocomplete: 'new-password' });
  const p2 = el('input', { type: 'password', placeholder: 'Confirmer le mot de passe', autocomplete: 'new-password', onkeydown: e => { if (e.key === 'Enter') go(); } });
  const ap = avatarPicker('', () => nm.value.trim().charAt(0).toUpperCase()); nm.addEventListener('input', () => ap.refresh());
  const go = async () => {
    if (p1.value !== p2.value) return toast('Les mots de passe diffèrent.');
    const t = toast('Création du profil chiffré…', 0);
    try {
      const seed = first ? legacySeed() : null, id = await createUser(nm.value, p1.value, seed, ap.get());
      if (seed) { localStorage.removeItem('vd'); toast('Anciennes données reprises et chiffrées.', 5000); }
      await login(id, p1.value); t.close(); enter();
    } catch (e) { t.close(); toast(e.message, 5000); }
  };
  card.replaceChildren(...head(), el('h2', { textContent: first ? 'Créez votre premier utilisateur' : 'Nouvel utilisateur' }), el('small', { className: 'mut', textContent: 'Choisissez votre avatar (visible sur l’écran de connexion) :' }), ap.node, nm, p1, p2,
    el('small', { className: 'mut', textContent: 'Votre mot de passe chiffre vos données sur cet appareil. Il ne peut pas être récupéré : conservez-le (12 caractères ou plus recommandés).' }),
    btn('Créer et se connecter', 'user', go, 'pri wide'), first ? el('div', { className: 'row center' }, importMenuBtn([
      ['Importer un profil', 'upload', profileImportPick],
      ['Importer un code de profils', 'copy', profileCodePick],
      ['Restaurer depuis mon cloud', 'cloud', restoreDlg],
      ['Restaurer avec mon téléphone (QR)', 'phone', restorePhoneDlg]])) : btn('Retour', 'up', () => showLogin()));
  nm.focus();
}
async function pinSetupDlg() {   // code PIN : écrans de TV uniquement
  if (typeof pinOk !== 'function' || !pinOk()) { toast('Le code PIN est réservé aux écrans de TV.'); return false; }
  const r = await dialog('Activer le code PIN (TV)', [
    { k: 'p', label: 'Votre mot de passe actuel', type: 'password', req: true, max: 200 },
    { k: 'n', label: 'Code PIN (6 chiffres)', type: 'password', req: true, max: 6 },
    { k: 'c', label: 'Confirmer le code PIN', type: 'password', req: true, max: 6 },
    { k: 'm', label: 'Erreurs avant blocage du code PIN', type: 'select', options: [['3', '3 erreurs (recommandé)'], ['4', '4 erreurs'], ['5', '5 erreurs']], value: '3' }], 'Activer',
    { note: 'Sur cette TV, vous déverrouillerez le profil avec ce code à 6 chiffres, sans saisir le mot de passe. Il n’existe que sur cet appareil, chiffré avec une clé qui ne le quitte pas. Après le nombre d’erreurs choisi, le code PIN est bloqué et supprimé : le mot de passe reste toujours valable et permet de recréer le code PIN. Un code à 6 chiffres est moins solide qu’un mot de passe : réservez-le à une TV que vous maîtrisez.',
      extra: i => { i.n.inputMode = 'numeric'; i.c.inputMode = 'numeric'; return null; },
      check: v => !/^\d{6}$/.test(v.n) ? 'Le code PIN doit comporter 6 chiffres.' : v.n !== v.c ? 'Les codes PIN diffèrent.' : '' });
  if (!r) return false;
  const t = toast('Création du code PIN…', 0);
  try { await pinEnable(r.p, r.n, +r.m); t.close(); toast('Code PIN activé : il apparaît sur l’écran de connexion de cette TV.', 6000); return true; } catch (e) { t.close(); toast(e.message, 6000); return false; }
}
function pinPad(pick, card, pw) {   // clavier numérique à l'écran (flèches + OK de la télécommande) ; les chiffres de la télécommande fonctionnent aussi
  let v = '', busy = false;
  const dots = el('div', { className: 'pindots', role: 'status', 'aria-label': 'Code PIN saisi' });
  const draw = () => { dots.textContent = '●'.repeat(v.length) + '○'.repeat(6 - v.length); };
  const send = async () => {
    if (busy) return; busy = true;
    const t = toast('Déverrouillage…', 0);
    try { await pinLogin(pick.id, v); t.close(); enter(); } catch (e) { t.close(); toast(e.message, 6000); v = ''; draw(); busy = false; const u = G.users.find(x => x.id === pick.id); if (!u || !u.pin) showLogin(pick.id); }
  };
  const add = d => { if (busy || v.length >= 6) return; v += d; draw(); if (v.length === 6) send(); };
  const back = () => { if (!busy) { v = v.slice(0, -1); draw(); } };
  const key = (label, fn, aria) => el('button', { type: 'button', className: 'pk', textContent: label, onclick: fn, ...(aria ? { 'aria-label': aria } : {}) });
  draw();
  card.addEventListener('keydown', e => { if (document.activeElement === pw || e.ctrlKey || e.altKey || e.metaKey) return; if (/^[0-9]$/.test(e.key)) { e.preventDefault(); add(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); back(); } });
  const pad = el('div', { className: 'pinpad' }, ...'123456789'.split('').map(d => key(d, () => add(d))), key('⌫', back, 'Effacer le dernier chiffre'), key('0', () => add('0')), key('C', () => { if (!busy) { v = ''; draw(); } }, 'Tout effacer'));
  return el('div', { className: 'pinbox' }, el('small', { className: 'mut', textContent: 'Code PIN (6 chiffres)' }), dots, pad);
}
function showLogin(sel) {
  closeAll(); D = null; NOTE_TA.clear(); clearTimeout(UI.idle); $('#icons').replaceChildren(); $('#notes').replaceChildren(); $('#bar').hidden = true; applyWp();
  const L = $('#login'), card = el('div', { className: 'lg' }); L.hidden = false; L.replaceChildren(card);
  if (!G.users.length) return createForm(card, true);
  const pick = G.users.find(u => u.id === sel) || G.users.find(u => u.id === G.last) || G.users[0];
  const pw = el('input', { type: 'password', placeholder: 'Mot de passe de ' + pick.name, autocomplete: 'current-password', onkeydown: e => { if (e.key === 'Enter') go(); } });
  const go = async () => {
    if (!pw.value) return pw.focus();
    const t = toast('Déverrouillage…', 0);
    try { await login(pick.id, pw.value); t.close(); enter(); if (pick.pb && typeof pinOk === 'function' && pinOk()) toastAct('Le code PIN était bloqué. Le recréer maintenant ?', 'Recréer', pinSetupDlg, 20000); } catch (e) { t.close(); toast(e.message, 5000); pw.value = ''; pw.focus(); }
  };
  const imp = el('input', { type: 'file', accept: '.SPR,.spr,.json,application/json,application/octet-stream', hidden: true });
  imp.onchange = async () => {
    const f = imp.files[0]; imp.value = ''; if (!f) return;
    try { const r = await importProfilesFile(f); if (r) profilesImported(r); } catch (e) { toast(e.message, 5000); }
  };
  card.append(...head(), el('div', { className: 'utiles' }, ...G.users.map(u => el('button', { type: 'button', className: 'ut' + (u.id === pick.id ? ' on' : ''), onclick: () => showLogin(u.id) }, avatar(u, 64), el('span', { textContent: u.name })))),
    ...(typeof pinOk === 'function' && pinOk() ? (pick.pin ? [pinPad(pick, card, pw)] : pick.pb ? [el('small', { className: 'mut', textContent: 'Code PIN bloqué (trop d’erreurs) : saisissez le mot de passe. Vous pourrez recréer le code PIN ensuite.' })] : []) : []),
    pw, btn('Se connecter', 'lock', go, 'pri wide'),
    ...(pick.pk && typeof pkSupported === 'function' && pkSupported() ? [btn('Se connecter avec une clé d’accès', 'key', async () => { const t = toast('En attente de votre clé d’accès…', 0); try { await pkLogin(pick.id); t.close(); enter(); } catch (e) { t.close(); toast(e.message, 7000); pw.focus(); } }, 'wide', 'Se connecter avec une clé d’accès : Windows Hello, Touch ID / Face ID, téléphone ou clé de sécurité')] : []),
    el('div', { className: 'row center' }, btn('Nouvel utilisateur', 'plus', () => createForm(card, false)), importMenuBtn([
      ['Importer un profil', 'upload', () => imp.click()],
      ['Importer un code de profils', 'copy', profileCodePick],
      ['Restaurer depuis mon cloud', 'cloud', restoreDlg],
      ['Restaurer avec mon téléphone (QR)', 'phone', restorePhoneDlg]]), imp));
  if (typeof pinOk === 'function' && pinOk() && pick.pin) { const first = card.querySelector('.pk'); if (first) first.focus(); }   // code PIN actif : focus sur le pavé (clavier et télécommande en dépendent, sinon rien n'est focalisé au départ)
  else pw.focus();
}
function enter() {
  D = SESSION.data; $('#login').hidden = true; $('#bar').hidden = false;
  bkLoad();
  BK.skip = true;   // les enregistrements d'ouverture de session (clés d'accès, catalogue, « bienvenue ») ne sont pas des modifications de l'utilisateur : ni nouvelle version, ni date de modification
  try {
  { const l = normPk(SESSION.user.pk); if (JSON.stringify(l || null) !== JSON.stringify(normPk(D.pk) || null)) { if (l) D.pk = l; else delete D.pk; save(); } }   // clés d'accès : le profil et cet appareil disent la même chose
  seedStore();   // catalogue d'applications Web (catalogue-web.js), ajouté une seule fois à la boutique
  if (!pendingPull(SESSION.user.id)) D.desk = D.desk.filter(id => appById(id));   // profil léger : le catalogue n'est pas encore là
  UI.me.replaceChildren(avatar(SESSION.user, 34), el('span', { textContent: SESSION.user.name }));
  startClose(); startMe();
  applyWp(); renderDesk(); renderPinned(); armIdle();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* facultatif : demande au navigateur de ne pas effacer ces données */ }
  D.welcomed = true; save();
  } finally { BK.skip = false; }
  setTimeout(() => { if (typeof syncDown === 'function') syncDown(); }, 0);   // dès la connexion : récupère tout de suite ce que les autres appareils ont modifié
  if (NO_PROFILE_AT_BOOT && !ABOUT_DONE) { ABOUT_DONE = true; aboutWin(); }   // une seule fois par chargement de la page
  if (pendingPull(SESSION.user.id)) setTimeout(offerPull, 400);
}

/* ===================== Barre des tâches et démarrage ===================== */
const toggleFull = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { toast('Le navigateur a refusé le plein écran.'); } };
/* Barre des tâches : 4 raccourcis fixes ; tout le reste est dans le menu Démarrer (applications épinglées + outils du bureau). */
const TILES = [
  ['App Store', 'store', ['#f6b73c', '#e8742c'], storeWin], ['Mes apps', 'grid', ['#5b9bff', '#6a5cff'], myApps], ['IA', 'spark', ['#c07bff', '#6a4cff'], aiApps], ['Lecteurs WebDAV', 'cloud', ['#35c8ea', '#3a7bd5'], drivesWin], ['Pense-Bête', 'note', ['#ffcf4a', '#e8742c'], () => memoWin()]
];
const START_SYS = [
  ['Navigateur', 'globe', ['#5b9bff', '#2b6fe0'], () => browserWin()], ['Tutoriel', 'book', ['#ff8a65', '#e0523a'], () => tutoOpen()], ['Post-it', 'note', ['#ffd84d', '#f0a21a'], () => notesWin()],
  ['Fond d’écran', 'image', ['#b78bff', '#6c4cd1'], wpWin], ['Réglages', 'sliders', ['#8fa0b8', '#566277'], settings], ['À propos', 'info', ['#5ad1c4', '#2b9b94'], aboutWin], ['Plein écran', 'full', ['#7a8ba8', '#46546e'], toggleFull]
];
/* ----- applications épinglées dans le menu Démarrer (D.startPins, sauvegardées dans le cloud avec le profil) ----- */
const isPinned = a => (D.startPins || []).includes(a.id);
function togglePin(a) {
  D.startPins = D.startPins || [];
  if (isPinned(a)) D.startPins = D.startPins.filter(x => x !== a.id);
  else if (D.startPins.length >= 200) return toast('200 applications épinglées au maximum.');
  else D.startPins.push(a.id);
  save(); refresh(); if (START.el && !START.el.hidden) startDraw();
  toast(tr(isPinned(a) ? '« {0} » est épinglée dans le menu Démarrer.' : '« {0} » n’est plus épinglée.').replace('{0}', an(a)), 2500);
}
const pinBtn = a => btn(isPinned(a) ? 'Désépingler' : 'Épingler', 'pin', e => { e.stopPropagation(); togglePin(a); }, isPinned(a) ? 'pinned' : '', tr(isPinned(a) ? 'Désépingler' : 'Épingler') + ' : ' + an(a));
const START = { el: null, btn: null, body: null, q: null };
function startClose(back) { if (!START.el || START.el.hidden) return; START.el.hidden = true; START.btn.setAttribute('aria-expanded', 'false'); if (back) START.btn.focus(); }
function startToggle() { if (START.el.hidden) { START.q.value = ''; startDraw(); START.el.hidden = false; START.btn.setAttribute('aria-expanded', 'true'); START.q.focus(); } else startClose(true); }
function startDraw() {
  const run = f => () => { startClose(); f(); };
  const tile = (label, icon, c, f, extra) => el('button', { type: 'button', className: 'si', title: label, 'aria-label': label, onclick: run(f) }, el('span', { className: 'ti', style: `--c1:${c[0]};--c2:${c[1]}` }, ico(icon, 22)), el('span', { className: 'sl', textContent: label }), extra || null);
  const sys = START_SYS.map(([l, i, c, f]) => { const t = tile(l, i, c, f); if (l === 'Plein écran') { t.dataset.fs = '1'; if (document.fullscreenElement) { t.title = 'Quitter le plein écran (Échap)'; t.setAttribute('aria-label', t.title); } } return t; });
  const s = START.q.value.trim().toLowerCase();
  if (s) {   // recherche : toutes les applications (intégrées, installées, lecteurs) + outils du bureau
    const all = [...BUILTIN, ...G.apps, ...D.conns.map(c => connApp('c:' + c.id)).filter(Boolean)].filter(a => (a.name + ' ' + (a.cat || '') + ' ' + (a.desc || '')).toLowerCase().includes(s));
    const hit = [...all.map(a => el('button', { type: 'button', className: 'sr', nt: 1, title: an(a), onclick: run(() => launch(a)) }, appIcon(a, 34), el('span', { className: 'grow' }, el('b', { nt: 1, textContent: an(a) }), el('small', { className: 'mut', textContent: a.cat || '' })))),
      ...START_SYS.filter(([l]) => l.toLowerCase().includes(s)).map(([l, i, c, f]) => el('button', { type: 'button', className: 'sr', title: l, onclick: run(f) }, el('span', { className: 'ti', style: `--c1:${c[0]};--c2:${c[1]}` }, ico(i, 18)), el('span', { className: 'grow' }, el('b', { textContent: l }))))];
    START.body.className = 'sbody';
    hit.sort((p, q) => cmpU((p.querySelector('b') || p).textContent, (q.querySelector('b') || q).textContent));   // résultats par ordre alphabétique
    START.body.replaceChildren(...(hit.length ? hit : [el('p', { className: 'mut', textContent: 'Aucune application ne correspond.' })])); return;
  }
  const pins = (D.startPins || []).map(id => appById(id)).filter(Boolean);
  START.body.className = 'sbody two';   // deux colonnes : outils du bureau à gauche, applications épinglées à droite
  START.body.replaceChildren(el('div', { className: 'scols' },
    el('section', { className: 'scol' }, el('h4', { textContent: 'Bureau et outils' }), el('div', { className: 'sgrid' }, ...sys, ...BUILTIN.filter(b => b.id !== 'b:web' && b.id !== 'b:notes').map(b => el('button', { type: 'button', className: 'si', nt: 1, title: an(b) + (b.desc ? ' — ' + ad(b) : ''), 'aria-label': an(b), onclick: run(() => launch(b)) }, appIcon(b, 42), el('span', { className: 'sl', nt: 1, textContent: an(b) }))))),
    el('section', { className: 'scol r' }, el('div', { className: 'row tight' }, el('h4', { className: 'grow', textContent: 'Épinglées' }), pins.length > 1 ? btn('Trier A → Z', 'list', () => { D.startPins = (D.startPins || []).filter(id => appById(id)).sort((x, y) => cmpU(an(appById(x)), an(appById(y)))); save(); startDraw(); }, 'sm', 'Classer les applications épinglées par ordre alphabétique') : null),
      pins.length ? el('div', { className: 'sgrid' }, ...pins.map(a => el('div', { className: 'sp' },
        el('button', { type: 'button', className: 'si', nt: 1, title: an(a) + (a.desc ? ' — ' + ad(a) : ''), 'aria-label': an(a), onclick: run(() => launch(a)) }, appIcon(a, 42), el('span', { className: 'sl', nt: 1, textContent: an(a) })),
        el('button', { type: 'button', className: 'sx', title: tr('Désépingler') + ' : ' + an(a), 'aria-label': tr('Désépingler') + ' ' + an(a), onclick: () => togglePin(a) }, ico('x', 12)))))
        : el('p', { className: 'mut', textContent: 'Aucune application épinglée. Ouvrez « Mes apps » et cliquez sur « Épingler » pour en ajouter ici.' }))));
  const g0 = START.body.querySelector('.scol .sgrid'); if (g0) [...g0.children].sort((p, q) => cmpU((p.querySelector('.sl') || p).textContent, (q.querySelector('.sl') || q).textContent)).forEach(x => g0.append(x));   // « Bureau et outils » par ordre alphabétique
}
function buildStart() {
  START.q = el('input', { type: 'search', placeholder: 'Rechercher une application…', 'aria-label': 'Rechercher une application', maxLength: 60, oninput: () => startDraw(), onkeydown: e => { if (e.key === 'Enter') { const f = START.body.querySelector('.sr'); if (f) f.click(); } } });
  START.body = el('div', { className: 'sbody' });
  START.el = el('div', { id: 'start', role: 'dialog', 'aria-label': 'Menu Démarrer', hidden: true }, el('div', { className: 'shead' }, START.q, el('button', { type: 'button', className: 'sclose', title: tr('Fermer'), 'aria-label': tr('Fermer'), onclick: () => startClose(true) }, ico('x', 18))), START.body,
    el('div', { className: 'sfoot' }, el('button', { type: 'button', className: 'sme', title: 'Mon compte', onclick: () => { startClose(); accountWin(); } }, el('span', { id: 'sme-av' }), el('span', { id: 'sme-nm' })),
      btn('Toutes les applications', 'grid', () => { startClose(); myApps(); }, '', 'Ouvrir « Mes apps »'),
      pwaStandalone() ? null : btn('Installer comme application (PWA)', 'download', () => { startClose(); pwaInstall(); }, '', 'Installer sormick Cloud comme une application')));
  document.body.append(START.el);
  addEventListener('pointerdown', e => { if (!START.el.hidden && !START.el.contains(e.target) && !START.btn.contains(e.target)) startClose(); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !START.el.hidden && !document.querySelector('.ov')) startClose(true); }, true);
}
function startMe() { const a = $('#sme-av'), n = $('#sme-nm'); if (!a || !SESSION) return; a.replaceChildren(avatar(SESSION.user, 30)); n.textContent = SESSION.user.name; }
/* PWA : installer sormick Cloud comme une application (fenêtre sans barre d’adresse, icône sur le bureau/l’écran d’accueil) */
const PWA = { ev: null }, pwaStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); PWA.ev = e; });
addEventListener('appinstalled', () => { PWA.ev = null; const b = document.getElementById('bk-pwa'); if (b) b.hidden = true; toast('sormick Cloud est installé comme application.', 5000); });
async function pwaInstall() {
  if (pwaStandalone()) return toast('sormick Cloud est déjà ouvert en mode application.', 4000);
  if (PWA.ev) { const e = PWA.ev; PWA.ev = null; try { await e.prompt(); await e.userChoice; } catch { /* annulé */ } return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  toast(ios ? 'Pour installer : touchez « Partager » puis « Sur l’écran d’accueil ».' : 'Pour installer : menu du navigateur (⋮) puis « Installer sormick Cloud » (ou « Ajouter à l’écran d’accueil »). Le site doit être en HTTPS.', 9000);
}
function buildBar() {
  UI.me = el('button', { type: 'button', id: 'me', title: 'Mon compte', onclick: accountWin });
  START.btn = el('button', { type: 'button', id: 'startb', title: 'Démarrer', 'aria-label': 'Menu Démarrer', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: startToggle }, el('img', { src: 'favicon.png', alt: '', width: 26, height: 26, draggable: false }), el('span', { textContent: 'Démarrer' }));
  buildStart();
  $('#bar').replaceChildren(START.btn, el('span', { className: 'sep' }),
    ...TILES.map(([label, icon, [c1, c2], f]) => el('button', { type: 'button', className: 'tile', title: label, 'aria-label': label, onclick: f },
      el('span', { className: 'ti', style: `--c1:${c1};--c2:${c2}` }, ico(icon, 22)), el('span', { className: 'tl', textContent: label }))),
    el('span', { className: 'sep' }), el('div', { id: 'tasks' }), UI.me,
    el('button', { type: 'button', id: 'bk-ptr', className: 'bar-ic', title: 'Curseur de télécommande', 'aria-label': 'Curseur de télécommande', onclick: () => ptrToggle() }, ico('pointer', 20)),
    el('button', { type: 'button', id: 'bk-kb', className: 'bar-ic', title: 'Clavier virtuel', 'aria-label': 'Clavier virtuel', onclick: kbToggle }, ico('keyboard', 20)),
    el('button', { type: 'button', id: 'bk-fs', className: 'bar-ic', title: 'Plein écran', 'aria-label': 'Plein écran', hidden: !document.documentElement.requestFullscreen, onclick: toggleFull }, ico('full', 20)),
    el('button', { type: 'button', id: 'bk-pwa', className: 'bar-ic', title: 'Installer comme application (PWA)', 'aria-label': 'Installer comme application (PWA)', hidden: pwaStandalone(), onclick: pwaInstall }, ico('download', 20)),
    el('button', { type: 'button', id: 'bk-save', className: 'bar-ic', title: 'Synchroniser maintenant', 'aria-label': 'Synchroniser maintenant', onclick: saveNowBtn }, ico('refresh', 20)),
    el('button', { type: 'button', id: 'bk-lock', className: 'bar-ic', title: 'Mise en veille de l’écran', 'aria-label': 'Mise en veille de l’écran', onclick: askLock }, ico('lock', 20)),
    el('div', { id: 'clock' }));
  if (!document.getElementById('dst')) document.body.appendChild(el('div', { id: 'dst', className: 'dst wait', hidden: true, role: 'group', 'aria-label': 'État des lecteurs WebDAV' }));
  dstDraw();
}
document.addEventListener('fullscreenchange', () => { const t = tr(document.fullscreenElement ? 'Quitter le plein écran (Échap)' : 'Plein écran'); for (const b of document.querySelectorAll('#start [data-fs], #bk-fs')) { b.title = t; b.setAttribute('aria-label', t); b.classList.toggle('on', !!document.fullscreenElement); } });
function tick() {
  const d = new Date();
  $('#clock').replaceChildren(el('b', { textContent: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }), d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
}
try {
  if (!window.isSecureContext || !crypto.subtle) throw new Error('Contexte non sécurisé : ouvrez le site en HTTPS (GitHub Pages) ou sur localhost.');
  onSaveError = () => toast('Enregistrement impossible : espace de stockage du navigateur plein. Supprimez des documents ou un fond d’écran volumineux.', 9000);
  buildBar(); tick(); setInterval(tick, 20000); $('#desk').addEventListener('contextmenu', deskMenu); showLogin();
  $('#boot').remove();
} catch (e) { $('#boot').textContent = 'Erreur de démarrage : ' + e.message; }
