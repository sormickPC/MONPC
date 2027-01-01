'use strict';
/* vault.js — comptes locaux, chiffrement et persistance.

   Modèle de sécurité
   - Un profil chiffré par utilisateur, dans localStorage ('vd2.u.<id>').
   - Clé AES-GCM 256 bits dérivée du mot de passe (PBKDF2-SHA256, 600 000 itérations, sel aléatoire de 16 octets).
     La clé n'est pas exportable et n'existe qu'en mémoire pendant la session.
   - Tout ce qui est personnel (connexions WebDAV et leurs mots de passe, bureau, playlists, documents,
     fond d'écran) est dans le profil chiffré. Le mot de passe de l'utilisateur n'est jamais stocké.
   - En clair : le catalogue d'applications partagé (noms, URL, descriptions) et la liste des utilisateurs
     (nom, sel, nombre d'itérations). Rien de secret. */

const TE = new TextEncoder(), TD = new TextDecoder();
const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const uid = () => crypto.randomUUID();
const httpUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : null; } catch { return null; } };
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const ITER = 600000, ID_RE = /^[0-9a-f-]{36}$/;
const GKEY = 'vd2.g', UKEY = id => 'vd2.u.' + id;
let onSaveError = () => {};
let onDirty = () => {};   // appelé à chaque modification de la session (sauvegarde automatique dans le cloud)

/* Avatar (visible sur l'écran de connexion : donc NON chiffré, et sans rien de secret) : un des emojis proposés, ou une petite photo JPEG 96×96. */
const AV_PRESETS = ['🦊', '🐼', '🐱', '🐶', '🦁', '🐙', '🚀', '🎧', '🎮', '🌈', '⚡', '🌿'];
const normAv = v => typeof v === 'string' && ((v.startsWith('e:') && AV_PRESETS.includes(v.slice(2))) || (v.length < 40000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v))) ? v : '';

/* ---------- Données globales (liste des utilisateurs) + catalogue de l'App Store de l'utilisateur connecté ----------
   Le catalogue (raccourcis web) est PROPRE À CHAQUE UTILISATEUR (clé AKEY) et enregistré NON chiffré ; G.apps est celui de la session ouverte. */
const AKEY = id => 'vd2.a.' + id;
const SKEY = id => 'vd2.s.' + id;   // catalogue de l'App Store (applications proposées, PAS encore installées) : propre à chaque utilisateur, non chiffré comme AKEY
/* Profil « léger » importé : raccourcis, miniatures et PDF restent à récupérer dans le cloud (marqueur local, sans donnée sensible) */
const PKEY = id => 'vd2.p.' + id;
const pendingPull = id => { try { return localStorage.getItem(PKEY(id)) === '1'; } catch { return false; } };
const setPending = (id, on) => { try { if (on) localStorage.setItem(PKEY(id), '1'); else localStorage.removeItem(PKEY(id)); } catch { /* facultatif */ } if (!on) setTimeout(() => { try { if (typeof seedStore === 'function' && SESSION && SESSION.user.id === id) seedStore(); } catch { /* facultatif */ } }, 0); };   // profil récupéré / sauvegardes reprises : le catalogue web (catalogue-web.js) est (re)vérifié
/* Raccourcis vers un programme local : lien de protocole (steam://…, ms-settings:…, spotify:…) ouvert par le système. Liste noire : schémas web/scripts/fichiers et protocoles Windows connus pour être dangereux. */
const BAD_SCHEMES = new Set(['javascript', 'data', 'vbscript', 'blob', 'file', 'about', 'http', 'https', 'ws', 'wss', 'ftp', 'ftps', 'chrome', 'chrome-extension', 'edge', 'view-source', 'filesystem', 'ms-msdt', 'msdt', 'search-ms', 'search', 'ms-appinstaller', 'ms-officecmd', 'ie', 'shell', 'mhtml', 'jar', 'cmd', 'powershell', 'wsl', 'ms-cxh', 'ms-cxh-full']);
const localUrl = u => { const m = /^([a-z][a-z0-9+.-]{1,30}):[^\s"'<>\\`]{0,300}$/i.exec(String(u || '').trim()); return m && !BAD_SCHEMES.has(m[1].toLowerCase()) ? m[1].toLowerCase() + String(u).trim().slice(m[1].length) : null; };
const EXE_RE = /^[A-Za-z]:\\[^"<>|*?%\r\n/]{1,250}\.exe$/i, BAD_EXE = /^(cmd|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|reg|regedit|msiexec|bash|wsl|certutil|bitsadmin|schtasks|sc|net|net1|taskkill|forfiles|msbuild|installutil|cscript|powershell_ise|conhost|explorer)\.exe$/i;
/* AppID Windows (Get-StartApps) : accepte l'AppID seul ou la ligne « explorer.exe shell:AppsFolder\<AppID> ». Aucun guillemet, % ni caractère de commande n'est admis. */
const appId = t => { let s = String(t || '').trim().replace(/^explorer(\.exe)?\s+/i, '').replace(/^["']|["']$/g, '').replace(/^shell:AppsFolder\\/i, '').trim(); return /^[^\x00-\x1f"'<>|*?%/:;`]{3,200}$/.test(s) && !s.includes('..') && !/^\\|\\$/.test(s) ? s : ''; };
const exePath = p => { const s = String(p || '').trim(); return EXE_RE.test(s) && !s.includes('..') && !BAD_EXE.test(s.split('\\').pop()) ? s : ''; };
const cleanApps = arr => (Array.isArray(arr) ? arr : []).filter(a => a && typeof a.id === 'string' && typeof a.name === 'string' && (httpUrl(a.url) || localUrl(a.lc))).slice(0, 10000)
  .map(a => ({ id: a.id.slice(0, 60), name: str(a.name, 40), url: httpUrl(a.url) || '', lc: httpUrl(a.url) ? '' : localUrl(a.lc), ex: exePath(a.ex), ap: appId(a.ap), cat: str(a.cat, 30), desc: str(a.desc, 240), mode: a.mode === 'tab' ? 'tab' : a.mode === 'win' ? 'win' : 'auto', img: str(a.img, 80000), ai: a.ai === true }));
const loadApps = id => { try { return cleanApps(JSON.parse(localStorage.getItem(AKEY(id)) || '[]')); } catch { return []; } };
/* Catalogue de la boutique. Première ouverture (aucune clé) : les applications déjà installées y sont reprises, pour pouvoir les modifier depuis la boutique. */
const loadStore = (id, installed) => { const raw = localStorage.getItem(SKEY(id)); if (raw === null) return cleanApps(installed); try { return cleanApps(JSON.parse(raw)); } catch { return []; } };
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
/* clés d'accès (passkey.js) : liste de 12 au maximum (une par appareil) ; l'ancien format (une seule clé, sans nom) est lu tel quel. null si aucune. */
const normPk = p => { const out = [];
  for (const x of (Array.isArray(p) ? p : p && typeof p === 'object' ? [p] : []).slice(0, 12))
    if (x && typeof x === 'object' && [x.cid, x.salt, x.w].every(v => typeof v === 'string' && v.length >= 8 && v.length <= 600 && B64_RE.test(v)) && !out.some(y => y.cid === x.cid))
      out.push({ cid: x.cid, salt: x.salt, w: x.w, ...(typeof x.n === 'string' && x.n.trim() ? { n: x.n.trim().slice(0, 30) } : {}), ...(Number.isFinite(x.t) ? { t: Math.round(x.t) } : {}) });
  return out.length ? out : null; };
const normPin = p => {   // code PIN de cette TV (jamais exporté) : v2 = bloc chiffré par la clé de l'appareil ; ancien format (v1) toujours lu
  if (!p || typeof p !== 'object') return null;
  if (p.v === 2) return typeof p.d === 'string' && p.d.length >= 40 && p.d.length <= 2000 && B64_RE.test(p.d) ? { v: 2, d: p.d } : null;
  return [p.salt, p.w].every(x => typeof x === 'string' && x.length >= 8 && x.length <= 600 && B64_RE.test(x)) && Number.isInteger(p.iter) && p.iter >= 1e5 && p.iter <= 5e6
    ? { salt: p.salt, w: p.w, iter: p.iter, max: Number.isInteger(p.max) && p.max >= 3 && p.max <= 5 ? p.max : 3, fails: Number.isInteger(p.fails) && p.fails >= 0 && p.fails <= 5 ? p.fails : 0 } : null;
};
const G = (() => {
  const g = { apps: [], store: [], users: [], last: '' };
  try {
    const o = JSON.parse(localStorage.getItem(GKEY) || 'null') || {};
    if (Array.isArray(o.users)) g.users = o.users.filter(u => u && ID_RE.test(u.id) && typeof u.name === 'string' && typeof u.salt === 'string' && Number.isInteger(u.iter) && u.iter >= 1e5 && u.iter <= 5e6)
      .map(u => ({ id: u.id, name: str(u.name, 24), salt: u.salt, iter: u.iter, av: normAv(u.av), ...(normPk(u.pk) ? { pk: normPk(u.pk) } : {}), ...(normPin(u.pin) ? { pin: normPin(u.pin) } : {}), ...(u.pb === true ? { pb: true } : {}) }));
    g.last = str(o.last, 40);
    if (Array.isArray(o.apps) && o.apps.length) {   // anciennes versions : catalogue partagé → copié chez chaque utilisateur existant, puis retiré de la liste commune
      const old = JSON.stringify(cleanApps(o.apps)); let all = true;
      for (const u of g.users) if (localStorage.getItem(AKEY(u.id)) === null) { try { localStorage.setItem(AKEY(u.id), old); } catch { all = false; } }
      if (all) try { localStorage.setItem(GKEY, JSON.stringify({ users: g.users, last: g.last })); } catch { /* sera retiré à la prochaine sauvegarde */ }
    }
  } catch { /* données illisibles : démarrage à vide */ }
  return g;
})();
function saveG() {
  try {
    localStorage.setItem(GKEY, JSON.stringify({ users: G.users, last: G.last }));
    if (SESSION) { localStorage.setItem(AKEY(SESSION.user.id), JSON.stringify(G.apps)); localStorage.setItem(SKEY(SESSION.user.id), JSON.stringify(G.store)); onDirty(); }
    return true;
  } catch { onSaveError(); return false; }
}

/* ---------- Données d'un utilisateur ---------- */
const BUILTIN_IDS = ['b:music', 'b:video', 'b:docs', 'b:images'];
/* Sormick Radio, Sormick TV, enregistreurs : listes personnelles et destinations WebDAV (chaque application a son propre dossier d'enregistrement). */
const defRec = () => ({ radio: { cid: '', path: '/', seg: 30 }, tv: { cid: '', path: '/', seg: 10, q: 'mid' }, screen: { cid: '', path: '/', seg: 0 }, draw: { cid: '', path: '/' }, chat: { cid: '', path: '/', seg: 0 }, soc: { cid: '', path: '/', seg: 0 } });
const idOk = (v, n = 60) => typeof v === 'string' && /^[\w:.-]{1,60}$/.test(v) ? v.slice(0, n) : '';
const normStations = a => { const seen = new Set(); return (Array.isArray(a) ? a : []).filter(x => x && idOk(x.id) && !seen.has(x.id) && seen.add(x.id) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url)).slice(0, 3000)
  .map(x => ({ id: x.id, name: str(x.name, 120) || 'Sans nom', url: httpUrl(x.url), lang: str(x.lang, 40), genre: str(x.genre, 40), group: str(x.group, 60), tvg: str(x.tvg, 80), epg: /^https:\/\/[^\s<>"']{4,490}$/i.test(String(x.epg || '')) ? (httpUrl(x.epg) || '').slice(0, 500) : '', cc: /^[A-Za-z]{2}$/.test(x.cc || '') ? x.cc.toUpperCase() : '', logo: /^https:\/\//i.test(String(x.logo || '')) ? (httpUrl(x.logo) || '').slice(0, 300) : '',
    orig: /^https:\/\/[^\s<>"']{4,590}$/i.test(String(x.orig || '')) ? String(x.orig) : '', rb: /^[0-9a-f-]{36}$/i.test(String(x.rb || '')) ? String(x.rb) : '', src: /^https:\/\/[^\s<>"']{4,590}$/i.test(String(x.src || '')) ? String(x.src) : '' })); };   // orig : adresse de la radio/chaîne d'origine quand celle-ci est une version modifiée
function normMedia(o, d) {
  if (o.radio && typeof o.radio === 'object') {
    d.radio.mine = normStations(o.radio.mine); d.radio.fav = normStations(o.radio.fav);
    d.radio.api = (Array.isArray(o.radio.api) ? o.radio.api : []).map(u => /^https:\/\/[^\s<>"']{4,290}$/i.test(String(u || '')) ? (httpUrl(u) || '').replace(/\/+$/, '') : '').filter(Boolean).slice(0, 8);
    { const su = new Set(); d.radio.usrc = (Array.isArray(o.radio.usrc) ? o.radio.usrc : []).filter(x => x && idOk(x.id) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url) && !su.has(x.url) && su.add(x.url)).slice(0, 40).map(x => ({ id: x.id, name: String(x.name || '').slice(0, 120), url: httpUrl(x.url) })); }
    { const sn = {}; if (o.radio.seen && typeof o.radio.seen === 'object') for (const k of Object.keys(o.radio.seen).slice(0, 40)) if (/^https:\/\/[^\s<>"']{4,590}$/i.test(k) && Array.isArray(o.radio.seen[k])) sn[k] = o.radio.seen[k].filter(h => typeof h === 'string' && /^[0-9a-z]{1,8}$/.test(h)).slice(0, 6000); d.radio.seen = sn; }
    const l = o.radio.last || {}; d.radio.last = { lang: str(l.lang, 40), genre: str(l.genre, 40), cc: /^[A-Za-z]{2}$/.test(l.cc || '') ? l.cc.toUpperCase() : '' };
  }
  if (o.tv && typeof o.tv === 'object') {
    const seen = new Set();
    d.tv.lists = (Array.isArray(o.tv.lists) ? o.tv.lists : []).filter(x => x && idOk(x.id) && !seen.has(x.id) && seen.add(x.id) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url)).slice(0, 500)
      .map(x => ({ id: x.id, name: str(x.name, 120) || 'Sans nom', url: httpUrl(x.url), lang: str(x.lang, 40) }));
    d.tv.fav = normStations(o.tv.fav);
    { const sn = {}; if (o.tv.seen && typeof o.tv.seen === 'object') for (const k of Object.keys(o.tv.seen).slice(0, 40)) if (/^https:\/\/[^\s<>"']{4,590}$/i.test(k) && Array.isArray(o.tv.seen[k])) sn[k] = o.tv.seen[k].filter(h => typeof h === 'string' && /^[0-9a-z]{1,8}$/.test(h)).slice(0, 6000); d.tv.seen = sn; }
    d.tv.base = /^https:\/\/[^\s<>"']{4,290}\/$/i.test(String(o.tv.base || '')) && httpUrl(o.tv.base) ? o.tv.base : '';
    { const su = new Set(); d.tv.usrc = (Array.isArray(o.tv.usrc) ? o.tv.usrc : []).filter(x => x && idOk(x.id) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url) && !su.has(x.url) && su.add(x.url)).slice(0, 40).map(x => ({ id: x.id, name: String(x.name || '').slice(0, 120), url: httpUrl(x.url) })); }
    d.tv.epg = /^https:\/\//i.test(String(o.tv.epg || '')) ? (httpUrl(o.tv.epg) || '').slice(0, 500) : '';
    const sid = new Set();   // guides EPG : vos ajouts / modifications du catalogue, et les guides du catalogue que vous avez retirés
    d.tv.epgs = (Array.isArray(o.tv.epgs) ? o.tv.epgs : []).filter(x => x && typeof x.id === 'string' && /^[\w:.-]{1,60}$/.test(x.id) && !sid.has(x.id) && sid.add(x.id) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url)).slice(0, 400)
      .map(x => ({ id: x.id, name: str(x.name, 100) || 'Guide', cc: /^[a-z]{2}$/.test(x.cc || '') ? x.cc : '', url: httpUrl(x.url).slice(0, 500), orig: /^[\w:.-]{1,60}$/.test(x.orig || '') ? x.orig : '' }));
    d.tv.epgHide = (Array.isArray(o.tv.epgHide) ? o.tv.epgHide : []).filter(x => typeof x === 'string' && /^[\w:.-]{1,60}$/.test(x)).slice(0, 400);
    d.tv.epgAuto = o.tv.epgAuto !== false;
    d.tv.epgCat = /^https:\/\//i.test(String(o.tv.epgCat || '')) ? (httpUrl(o.tv.epgCat) || '').slice(0, 500) : '';
    const l = o.tv.last || {}; d.tv.last = { k: ['languages', 'categories', 'countries'].includes(l.k) ? l.k : 'languages', v: /^[a-z]{2,9}$/.test(l.v || '') ? l.v : 'fra' };
  }
  if (o.rec && typeof o.rec === 'object') for (const k of Object.keys(d.rec)) {
    const r = o.rec[k]; if (!r || typeof r !== 'object') continue;
    d.rec[k].cid = str(r.cid, 60); d.rec[k].path = typeof r.path === 'string' && r.path.startsWith('/') ? r.path.slice(0, 500) : '/';
    if ('seg' in d.rec[k]) d.rec[k].seg = [0, 5, 10, 15, 30, 60].includes(r.seg) ? r.seg : d.rec[k].seg;
    if ('q' in d.rec[k]) d.rec[k].q = ['low', 'mid', 'high'].includes(r.q) ? r.q : 'mid';
  }
}
const defUser = () => ({ fsort: 'n', desk: BUILTIN_IDS.slice(), wp: { t: 'd', v: 0, fit: 'cover' }, conns: [], startPins: [], pl: Object.create(null), docs: Object.create(null), vp: [], vfav: [], vk: '', tuto: null, sync: { cid: '', cid2: '', auto: false, last: 0 }, proxy: '', ptoken: '', relay: { url: '', tok: '' }, lock: 30, ddg: true, welcomed: false, notes: [], tabHosts: [], os: { key: '', user: '', pass: '', lang: 'fr' },
  covers: Object.create(null), radio: { mine: [], fav: [], api: [], usrc: [], seen: {}, last: { lang: '', genre: '', cc: '' } }, tv: { lists: [], fav: [], seen: {}, base: '', usrc: [], epg: '', epgs: [], epgHide: [], epgAuto: true, epgCat: '', last: { k: 'languages', v: 'fra' } }, fx: { on: false, bg: 'none', frame: 'none', mode: 'auto', tol: 60, soft: 50 }, rec: defRec(), chat: { id: '', name: '', rooms: [], recent: [], gk: '', turn: { u: '', n: '', c: '' } }, soc: { rooms: [], recent: [] },
  games: [], books: { dirs: [], pos: {}, fsize: 1, bm: {}, imgOff: false }, docview: { bm: {} } });
/* « Client LLM » (llm.js) : clés API, réglages et historique texte des conversations — dans le profil chiffré, comme les mots de passe WebDAV */
function normLlm(l) {
  const d = { keys: {}, ext: {}, mod: {}, sel: 'gemini', sys: '', ctx: 100000, max: 4096, keep: true, hist: [], pcid: '' }, idr = /^[a-z0-9]{2,20}$/, ids = o => o && typeof o === 'object' ? Object.keys(o).filter(k => idr.test(k)).slice(0, 40) : [];
  for (const k of ids(l.keys)) if (typeof l.keys[k] === 'string') d.keys[k] = l.keys[k].slice(0, 500);
  for (const k of ids(l.mod)) if (typeof l.mod[k] === 'string') d.mod[k] = l.mod[k].slice(0, 200);
  for (const k of ids(l.ext)) { const x = l.ext[k] || {}, u = String(x.url || ''); d.ext[k] = { url: /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))[^\s<>"']{0,290}$/i.test(u) ? u : '', acct: /^[A-Za-z0-9_-]{0,80}$/.test(String(x.acct || '')) ? String(x.acct || '') : '' }; }
  if (idr.test(String(l.sel || ''))) d.sel = l.sel; d.sys = str(l.sys, 2000);
  if ([30000, 100000, 300000, 800000].includes(l.ctx)) d.ctx = l.ctx; if ([1024, 4096, 8192, 16384].includes(l.max)) d.max = l.max; d.keep = l.keep !== false; if (l.lk && typeof l.lk === 'object' && /^[A-Za-z0-9+\/=]{16,40}$/.test(String(l.lk.s || '')) && /^[A-Za-z0-9+\/=]{40,60}$/.test(String(l.lk.h || ''))) d.lk = { s: l.lk.s, h: l.lk.h }; d.pcid = /^[A-Za-z0-9_-]{0,60}$/.test(String(l.pcid || '')) ? String(l.pcid || '') : '';
  d.hist = (Array.isArray(l.hist) ? l.hist : []).filter(c => c && typeof c.id === 'string' && Array.isArray(c.msgs)).slice(0, 30).map(c => ({ id: c.id.slice(0, 60), t: Number.isFinite(c.t) ? c.t : 0, title: str(c.title, 80), p: idr.test(String(c.p || '')) ? c.p : 'gemini', m: str(c.m, 200),
    msgs: c.msgs.filter(m => m && (m.r === 'u' || m.r === 'a') && typeof m.t === 'string').slice(0, 300).map(m => m.r === 'u' ? { r: 'u', t: m.t.slice(0, 20000), docs: (Array.isArray(m.docs) ? m.docs : []).slice(0, 12).map(x => str(x, 200)), ni: Number.isInteger(m.ni) ? Math.max(0, Math.min(6, m.ni)) : 0 } : { r: 'a', t: m.t.slice(0, 40000), pn: str(m.pn, 60), mm: str(m.mm, 200) }) }));
  return d;
}
/* Normalise la liste des marque-pages d'un livre/fichier (D.books.bm[clef] ou D.docview.bm[clef]) : un tableau d'entrées
   {id,a,b,t,lbl}, au maximum 50 par livre. Compatibilité : les versions antérieures (avant plusieurs marque-pages par
   livre) stockaient directement un objet unique (sans tableau ni id) — repris ici tel quel comme seule entrée. */
function normBmList(v) {
  const arr = Array.isArray(v) ? v : [v], out = [];
  for (const e of arr) {
    if (!e || typeof e !== 'object' || out.length >= 50) continue;
    out.push({ id: typeof e.id === 'string' && /^[\w-]{1,40}$/.test(e.id) ? e.id : uid(), a: Number.isFinite(e.a) ? Math.max(0, Math.round(e.a)) : 0, b: Number.isFinite(e.b) ? Math.max(0, Math.min(1, e.b)) : 0, t: Number.isFinite(e.t) ? e.t : 0, lbl: str(e.lbl, 200) });
  }
  return out;
}
function normUser(o) {
  const d = defUser();
  if (!o || typeof o !== 'object') return d;
  if (['n', 'nd', 'd', 'da', 's', 'sa'].includes(o.fsort)) d.fsort = o.fsort;   // tri de l'explorateur WebDAV (nom, date, taille)
  if (Array.isArray(o.desk)) d.desk = o.desk.filter(x => typeof x === 'string' && x.length <= 80).slice(0, 300);
  if (Array.isArray(o.startPins)) d.startPins = [...new Set(o.startPins.filter(x => typeof x === 'string' && x.length <= 80))].slice(0, 200);   // applications épinglées dans le menu Démarrer
  if (o.wp && typeof o.wp === 'object') d.wp = { t: ['d', 'p', 'u'].includes(o.wp.t) ? o.wp.t : 'd', v: o.wp.t === 'u' ? str(o.wp.v, 3e6) : (Number.isInteger(o.wp.v) ? o.wp.v : 0), fit: ['cover', 'contain', '100% 100%'].includes(o.wp.fit) ? o.wp.fit : 'cover' };
  if (Array.isArray(o.conns)) d.conns = o.conns.filter(c => c && typeof c.id === 'string' && (c.type === 'dav' || c.type === undefined) && httpUrl(c.url)).slice(0, 50)   // anciennes connexions SFTP : supprimées
    .map(c => ({ id: c.id.slice(0, 60), type: 'dav', name: str(c.name, 60), url: httpUrl(c.url), user: str(c.user, 200), pass: str(c.pass, 500), base: str(c.base, 300), site: /^https:\/\//i.test(String(c.site || '')) ? (httpUrl(c.site) || '') : '', img: str(c.img, 80000), ...(c.relay === true ? { relay: true } : {}) }));
  if (o.pl && typeof o.pl === 'object') for (const k of Object.keys(o.pl)) {
    if (RESERVED.has(k) || !Array.isArray(o.pl[k])) continue;
    d.pl[k.slice(0, 40)] = o.pl[k].filter(t => t && typeof t.cid === 'string' && typeof t.path === 'string').slice(0, 2000).map(t => ({ name: str(t.name, 200), cid: t.cid.slice(0, 60), path: t.path.slice(0, 1000) }));
  }
  /* vidéos favorites (fichiers du cloud) : retrouvées dans l'onglet « Favoris » du lecteur vidéo */
  { const seen = new Set(); d.vfav = (Array.isArray(o.vfav) ? o.vfav : []).filter(t => t && typeof t.cid === 'string' && typeof t.path === 'string' && t.path && !seen.has(t.cid + '|' + t.path) && seen.add(t.cid + '|' + t.path)).slice(0, 2000).map(t => ({ id: idOk(t.id) || uid(), name: str(t.name, 200), cid: t.cid.slice(0, 60), path: t.path.slice(0, 1000) })); }
  if (o.docs && typeof o.docs === 'object') for (const k of Object.keys(o.docs)) if (!RESERVED.has(k) && typeof o.docs[k] === 'string') d.docs[k.slice(0, 80)] = o.docs[k].slice(0, 2e6);
  d.proxy = str(o.proxy, 500); d.ptoken = str(o.ptoken, 300);
  if (Array.isArray(o.vp)) {   // « Playlist vidéos » : liens + catégories (les miniatures sont à part, dans IndexedDB, chiffrées avec vk)
    const seen = new Set();
    d.vp = o.vp.filter(x => x && typeof x.id === 'string' && x.id.length <= 60 && !seen.has(x.id) && seen.add(x.id) && httpUrl(x.url)).slice(0, 5000)
      .map(x => ({ id: x.id, title: str(x.title, 200) || 'Sans titre', url: httpUrl(x.url), cat: str(x.cat, 40), t: Number.isFinite(x.t) ? x.t : 0, p: x.p === true, k: x.k === 'm' ? 'm' : 'v' }));   // k : « v » vidéo, « m » musique (onglets de la playlist)
  }
  if (Array.isArray(o.games)) {   // « Jeux en ligne » : liens + catégories (comme D.vp, miniatures à part dans IndexedDB)
    const seen = new Set();
    d.games = o.games.filter(x => x && typeof x.id === 'string' && x.id.length <= 60 && !seen.has(x.id) && seen.add(x.id) && httpUrl(x.url)).slice(0, 3000)
      .map(x => ({ id: x.id, title: str(x.title, 200) || 'Sans titre', url: httpUrl(x.url), cat: str(x.cat, 40), t: Number.isFinite(x.t) ? x.t : 0, p: x.p === true }));
  }
  if (o.books && typeof o.books === 'object') {   // « eBooks » : dossiers WebDAV choisis (le contenu lui-même n'est jamais copié ici) + position de lecture par livre
    const seen = new Set();
    d.books.dirs = (Array.isArray(o.books.dirs) ? o.books.dirs : []).filter(x => x && typeof x.id === 'string' && x.id.length <= 60 && !seen.has(x.id) && seen.add(x.id) && typeof x.cid === 'string' && typeof x.path === 'string' && x.path.startsWith('/')).slice(0, 40)
      .map(x => ({ id: x.id, cid: x.cid.slice(0, 60), path: x.path.slice(0, 1000) }));
    const posSrc = o.books.pos && typeof o.books.pos === 'object' ? o.books.pos : {};
    let n = 0; for (const k of Object.keys(posSrc)) {
      if (n >= 3000 || k.length > 120) continue; const v = posSrc[k]; if (!v || typeof v !== 'object') continue;
      d.books.pos[k] = { a: Number.isFinite(v.a) ? Math.max(0, Math.round(v.a)) : 0, b: Number.isFinite(v.b) ? Math.max(0, Math.min(1, v.b)) : 0, t: Number.isFinite(v.t) ? v.t : 0 }; n++;
    }
    if ([0, 1, 2, 3].includes(o.books.fsize)) d.books.fsize = o.books.fsize;   // taille de texte préférée du lecteur EPUB/FB2
    const bmSrc = o.books.bm && typeof o.books.bm === 'object' ? o.books.bm : {};
    let nb = 0; for (const k of Object.keys(bmSrc)) {
      if (nb >= 3000 || k.length > 120) continue; const v = bmSrc[k]; if (!v) continue;
      const list = normBmList(v); if (list.length) { d.books.bm[k] = list; nb++; }
    }
    d.books.imgOff = o.books.imgOff === true;   // désactiver le chargement des images du livre (gain de vitesse sur les très gros fichiers illustrés)
  }
  if (o.docview && typeof o.docview === 'object') {   // « Lecteur de documents » : marque-pages par fichier cloud (PDF : numéro de page ; autres formats : position de défilement)
    const dvSrc = o.docview.bm && typeof o.docview.bm === 'object' ? o.docview.bm : {};
    let ndv = 0; for (const k of Object.keys(dvSrc)) {
      if (ndv >= 3000 || k.length > 120) continue; const v = dvSrc[k]; if (!v) continue;
      const list = normBmList(v); if (list.length) { d.docview.bm[k] = list; ndv++; }
    }
  }
  d.sync = o.sync && typeof o.sync === 'object' ? { cid: str(o.sync.cid, 60), cid2: str(o.sync.cid2, 60), auto: o.sync.auto === true, last: Number.isFinite(o.sync.last) ? o.sync.last : 0 } : { cid: '', auto: false, last: 0 };
  d.mt = Number.isFinite(o.mt) && o.mt > 0 ? Math.round(o.mt) : 0;   // date de la dernière modification faite sur un appareil (départage deux appareils qui ont modifié en même temps : le plus récent gagne)
  d.vk = /^[A-Za-z0-9_-]{43}$/.test(String(o.vk || '')) ? o.vk : '';
  if (o.llm && typeof o.llm === 'object') d.llm = normLlm(o.llm);
  d.tuto = o.tuto && typeof o.tuto === 'object' && typeof o.tuto.name === 'string' && o.tuto.name ? { name: str(o.tuto.name, 200) } : null;   // nom du PDF « Tutoriel » (le fichier est dans IndexedDB, chiffré)
  if (o.relay && typeof o.relay === 'object') d.relay = { url: (/^https:\/\//i.test(String(o.relay.url || '')) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(String(o.relay.url || ''))) ? (httpUrl(o.relay.url) || '') : '', tok: /^[\w.~+\/=-]{0,200}$/.test(String(o.relay.tok || '')) ? String(o.relay.tok || '') : '' };
  { const f = o.fx && typeof o.fx === 'object' ? o.fx : {}, idf = x => /^[a-z0-9]{2,12}$/.test(String(x || '')) ? x : 'none'; d.fx = { on: f.on === true, bg: ['img'].includes(f.bg) ? 'none' : idf(f.bg), frame: ['mine'].includes(f.frame) ? 'none' : idf(f.frame), mode: ['auto', 'key', 'cap'].includes(f.mode) ? f.mode : 'auto', tol: Math.min(150, Math.max(10, Math.round(+f.tol || 60))), soft: Math.min(100, Math.max(0, Math.round(f.soft >= 0 ? +f.soft : 50))) }; }   // réglages des effets vidéo (fonds, cadres, détection) ; les images perso ne sont jamais enregistrées
  if (o.chat && typeof o.chat === 'object') {   // « Messagerie » (chat.js) : identifiant, nom affiché et conversations (clé de chiffrement comprise : tout reste dans le profil chiffré)
    const rooms = (Array.isArray(o.chat.rooms) ? o.chat.rooms : []).filter(r => r && /^[a-f0-9]{16}$/.test(r.id) && /^[A-Za-z0-9_-]{43}$/.test(r.k)).slice(0, 30)
      .map(r => ({ id: r.id, k: r.k, n: str(r.n, 60), cid: str(r.cid, 60), p: /^[A-Za-z0-9._-]{1,60}$/.test(r.p || '') ? r.p : 'sormick-chat', seen: Number.isFinite(r.seen) ? Math.max(0, Math.round(r.seen)) : 0 }));
    d.chat = { id: /^[a-f0-9]{32}$/.test(o.chat.id || '') ? o.chat.id : '', name: str(o.chat.name, 40), rooms: rooms.filter((r, i) => rooms.findIndex(x => x.id === r.id) === i), recent: (Array.isArray(o.chat.recent) ? o.chat.recent : []).filter(x => typeof x === 'string' && x.length <= 16).slice(0, 24) };
    d.chat.gk = /^[A-Za-z0-9]{16,80}$/.test(String(o.chat.gk || '')) ? o.chat.gk : '';   // clé GIPHY personnelle (recherche de GIF)
    const tu = o.chat.turn && typeof o.chat.turn === 'object' ? o.chat.turn : {}, tus = String(tu.u || '').split(/[\s,]+/).filter(u => /^turns?:[\w.\-\[\]:]+(\?transport=(udp|tcp))?$/i.test(u)).slice(0, 4);
    d.chat.turn = { u: tus.join(' '), n: tus.length ? str(tu.n, 200) : '', c: tus.length ? str(tu.c, 200) : '' };   // serveur TURN manuel (appels Konekt en 4G/5G)
  }
  if (o.soc && typeof o.soc === 'object') {   // « Konekt » (konekt.js) : communautés (même forme que les conversations ; l'identité vient de d.chat)
    const rs = (Array.isArray(o.soc.rooms) ? o.soc.rooms : []).filter(r => r && /^[a-f0-9]{16}$/.test(r.id) && /^[A-Za-z0-9_-]{43}$/.test(r.k)).slice(0, 30)
      .map(r => ({ id: r.id, k: r.k, n: str(r.n, 60), cid: str(r.cid, 60), p: /^[A-Za-z0-9._-]{1,60}$/.test(r.p || '') ? r.p : 'sormick-konekt', seen: Number.isFinite(r.seen) ? Math.max(0, Math.round(r.seen)) : 0 }));
    d.soc = { rooms: rs.filter((r, i) => rs.findIndex(x => x.id === r.id) === i), recent: [] };
  }
  /* verrouillage (masquage) des dossiers du bureau : sel + empreinte du mot de passe + liste des dossiers ; reste dans le profil chiffré, donc suit l'export .SPR, la sauvegarde cloud et un changement de PC */
  if (o.dlk && typeof o.dlk === 'object' && /^[A-Za-z0-9+\/=_-]{8,60}$/.test(String(o.dlk.s || '')) && /^[A-Za-z0-9+\/=_-]{20,200}$/.test(String(o.dlk.h || ''))) {
    const seenL = new Set();
    d.dlk = { s: o.dlk.s, h: o.dlk.h, items: (Array.isArray(o.dlk.items) ? o.dlk.items : []).filter(l => l && typeof l.c === 'string' && l.c.length <= 60 && typeof l.p === 'string' && l.p.startsWith('/') && l.p.length <= 1000 && !seenL.has(l.c + '|' + l.p) && seenL.add(l.c + '|' + l.p)).slice(0, 300).map(l => ({ c: l.c, p: l.p })) };
  }
  d.lock = Number.isFinite(o.lock) ? Math.min(240, Math.max(0, Math.round(o.lock))) : 30;
  d.ddg = o.ddg !== false; d.mlink = o.mlink !== false;
  d.prov = {}; d.provx = {};
  for (const k of ['lyr', 'mcov', 'fcov', 'fsum']) {
    if (o.provx && Array.isArray(o.provx[k])) d.provx[k] = o.provx[k].filter(x => x && typeof x === 'object' && /^[a-z0-9]{4,10}$/.test(String(x.id)) && /^https:\/\//i.test(String(x.url || '')) && httpUrl(x.url) && str(x.name, 40)).slice(0, 5).map(x => ({ id: String(x.id), name: str(x.name, 40), url: str(x.url, 400), path: str(x.path, 120) }));
    if (o.prov && Array.isArray(o.prov[k])) d.prov[k] = [...new Set(o.prov[k].filter(x => typeof x === 'string' && /^(?:[a-z]{2,10}|x:[a-z0-9]{4,10})$/.test(x)))].slice(0, 14);
  }   // fournisseurs de covers / résumés / paroles (Réglages) d.welcomed = o.welcomed === true; d.seed = typeof o.seed === 'string' ? o.seed.slice(0, 24) : ''; d.seedN = Number.isInteger(o.seedN) && o.seedN >= 0 && o.seedN <= 100000 ? o.seedN : undefined; d.pk = normPk(o.pk) || undefined;   // copie de la clé d'accès : retrouvée après un effacement des données du navigateur
  if (Array.isArray(o.notes)) {   // post-it : au plus 5 épinglés sur le bureau
    let pins = 0;
    d.notes = o.notes.filter(n => n && typeof n.id === 'string').slice(0, 300).map(n => {
      const pin = n.pin === true && pins < 5; if (pin) pins++;
      return { id: n.id.slice(0, 60), text: str(n.text, 2000), color: ['y', 'p', 'g', 'b', 'o'].includes(n.color) ? n.color : 'y', pin,
        x: Number.isFinite(n.x) ? Math.min(5000, Math.max(0, Math.round(n.x))) : 40, y: Number.isFinite(n.y) ? Math.min(5000, Math.max(0, Math.round(n.y))) : 40, t: Number.isFinite(n.t) ? n.t : 0,
        ...(Number.isFinite(n.w) && Number.isFinite(n.h) ? { w: Math.min(640, Math.max(120, Math.round(n.w))), h: Math.min(640, Math.max(110, Math.round(n.h))) } : {}) };
    });
  }
  if (o.os && typeof o.os === 'object') d.os = { key: str(o.os.key, 100), user: str(o.os.user, 100), pass: str(o.os.pass, 200), lang: /^[a-z]{2}(-[A-Za-z]{2})?$/.test(o.os.lang) ? o.os.lang : 'fr' };
  normMedia(o, d);
  if (o.covers && typeof o.covers === 'object') { let n = 0; for (const k of Object.keys(o.covers)) { const c = o.covers[k]; if (RESERVED.has(k) || !c || typeof c !== 'object' || k.length > 700 || n >= 3000) continue;
    d.covers[k] = { u: /^https:\/\//i.test(String(c.u || '')) ? (httpUrl(c.u) || '').slice(0, 400) : '', t: str(c.t, 140), ...(/^tt\d{6,10}$/.test(String(c.i || '')) ? { i: c.i } : {}),
      ...(typeof c.d === 'string' ? { d: str(c.d, 720), ds: str(c.ds, 40), dl: str(c.dl, 8), dw: str(c.dw, 8) } : {}) }; n++; } }   // résumé du film (facultatif)
  if (Array.isArray(o.tabHosts)) d.tabHosts = [...new Set(o.tabHosts.filter(h => typeof h === 'string' && /^[a-z0-9.-]{1,253}$/.test(h)))].slice(0, 200);
  return d;
}

/* ---------- Cryptographie ---------- */
async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', TE.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, obj, id) {   // IV aléatoire neuf à chaque écriture ; l'id de l'utilisateur est authentifié (AAD)
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(id) }, key, TE.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64e(out);
}
async function unseal(key, b64, id) {
  const raw = b64d(b64);
  return JSON.parse(TD.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: TE.encode(id) }, key, raw.slice(12))));
}

/* ---------- Session ---------- */
let SESSION = null;          // { user, key, data }
let failN = 0, until = 0;    // ralentissement après des échecs de connexion
const BAD_PW = 'Mot de passe incorrect.';

async function unlockBlob(u, pw) {
  const key = await deriveKey(pw, b64d(u.salt), u.iter);
  const blob = localStorage.getItem(UKEY(u.id));
  if (!blob) throw new Error('Profil introuvable sur cet appareil.');
  try { return { key, data: normUser(await unseal(key, blob, u.id)) }; } catch { throw new Error(BAD_PW); }
}
async function login(id, pw) {
  const u = G.users.find(x => x.id === id);
  if (!u) throw new Error('Utilisateur inconnu.');
  const wait = until - Date.now();
  if (wait > 0) throw new Error('Trop d’essais : patientez ' + Math.ceil(wait / 1000) + ' s.');
  try {
    const r = await unlockBlob(u, String(pw));
    failN = 0; SESSION = { user: u, key: r.key, data: r.data }; G.last = id;
    const stale = window.PK_STALE || [], lp = (normPk(u.pk) || []).filter(x => !stale.includes(x.cid)), dp = (normPk(r.data && r.data.pk) || []).filter(x => !stale.includes(x.cid));   // clés d'accès de cet appareil + celles du profil (restauré, sauvegarde, ancienne version) : on garde la réunion
    const all = normPk([...lp, ...dp.filter(x => !lp.some(y => y.cid === x.cid))]);
    if (JSON.stringify(all) !== JSON.stringify(normPk(u.pk))) { if (all) u.pk = all; else delete u.pk; }
    if (r.data && JSON.stringify(all) !== JSON.stringify(normPk(r.data.pk))) { if (all) r.data.pk = all; else delete r.data.pk; }
    const mine = loadApps(id); G.apps = [...mine, ...G.apps.filter(a => !mine.some(m => m.url === a.url && m.name === a.name))];   // + éventuelles apps reprises d'une ancienne version
    G.store = loadStore(id, G.apps);
    saveG();
    return SESSION.data;
  } catch (e) {
    if (e.message === BAD_PW) { failN++; until = Date.now() + Math.min(30000, 1000 * 2 ** failN); }
    throw e;
  }
}
async function createUser(name, pw, seed, av) {
  name = String(name).trim(); pw = String(pw);
  if (name.length < 2 || name.length > 24 || /[\u0000-\u001f<>]/.test(name)) throw new Error('Nom : 2 à 24 caractères, sans < ni >.');
  if (G.users.some(u => u.name.toLowerCase() === name.toLowerCase())) throw new Error('Ce nom d’utilisateur existe déjà.');
  if (pw.length < 8) throw new Error('Mot de passe : 8 caractères minimum.');
  const id = uid(), salt = crypto.getRandomValues(new Uint8Array(16)), key = await deriveKey(pw, salt, ITER);
  const blob = await seal(key, normUser(seed), id);
  try { localStorage.setItem(UKEY(id), blob); } catch { throw new Error('Stockage local plein.'); }
  G.users.push({ id, name, salt: b64e(salt), iter: ITER, av: normAv(av) });
  if (!saveG()) { G.users.pop(); localStorage.removeItem(UKEY(id)); throw new Error('Stockage local plein.'); }
  return id;
}

/* Sauvegarde : regroupée (300 ms) puis chiffrée ; les écritures sont sérialisées. */
let timer = null, chain = Promise.resolve();
function save() { if (!SESSION) return; clearTimeout(timer); timer = setTimeout(flush, 300); onDirty(); }
function flushPending() { return timer ? flush() : chain; }   // n'écrit que s'il y a une modification en attente (flush() re-chiffre toujours, avec un nouvel IV : la signature de sauvegarde changerait pour rien)
function flush() {
  clearTimeout(timer); timer = null;
  const s = SESSION; if (!s) return chain;
  chain = chain.then(async () => { try { localStorage.setItem(UKEY(s.user.id), await seal(s.key, s.data, s.user.id)); } catch { onSaveError(); } });
  return chain;
}
function lock() { clearTimeout(timer); try { if (typeof kpLock === 'function') kpLock(); } catch { /* facultatif */ } SESSION = null; G.apps = []; G.store = []; }

async function changePassword(oldPw, newPw) {
  if (!SESSION) throw new Error('Session fermée.');
  if (String(newPw).length < 8) throw new Error('Mot de passe : 8 caractères minimum.');
  const u = SESSION.user, k = UKEY(u.id);
  await unlockBlob(u, String(oldPw));                      // vérifie l'ancien mot de passe
  try { if (typeof kpLoadNow === 'function') await kpLoadNow(); } catch { /* facultatif : mots du clavier lus avec l'ancienne clé */ }
  await flush();
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await deriveKey(String(newPw), salt, ITER);
  const blob = await seal(key, SESSION.data, u.id), oldBlob = localStorage.getItem(k), oldSalt = u.salt, oldIter = u.iter;
  try { localStorage.setItem(k, blob); u.salt = b64e(salt); u.iter = ITER; if (!saveG()) throw 0; }
  catch { localStorage.setItem(k, oldBlob); u.salt = oldSalt; u.iter = oldIter; throw new Error('Stockage local indisponible : mot de passe inchangé.'); }
  SESSION.key = key;
  try { if (typeof kpRekey === 'function') kpRekey(); } catch { /* facultatif */ }
}
function setAvatar(av) {   // change l'avatar de l'utilisateur connecté
  if (!SESSION) return false; const u = SESSION.user, old = u.av; u.av = normAv(av);
  if (!saveG()) { u.av = old; return false; } return true;
}
async function deleteUser(id, pw) {
  const u = G.users.find(x => x.id === id);
  if (!u) return;
  await unlockBlob(u, String(pw));
  localStorage.removeItem(UKEY(id)); localStorage.removeItem(AKEY(id)); localStorage.removeItem(SKEY(id)); localStorage.removeItem('vd2.kw.' + id); setPending(id, false);
  G.users = G.users.filter(x => x.id !== id);
  if (G.last === id) G.last = '';
  saveG();
  if (SESSION && SESSION.user.id === id) lock();
}

/* Export / import : le PROFIL reste chiffré (inutilisable sans le mot de passe) ; le catalogue de l'App Store, les miniatures de la playlist et le PDF du tutoriel sont ajoutés NON chiffrés (v2). */
async function exportProfile(withMedia = true, extra = null) {
  if (!SESSION) throw new Error('Session fermée.');
  await flush();
  const u = SESSION.user;
  const media = withMedia && typeof exportMedia === 'function' ? await exportMedia() : null;
  return JSON.stringify({ format: 'sormick-profile', v: 2, id: u.id, name: u.name, av: u.av || '', salt: u.salt, iter: u.iter, ...(normPk(u.pk) ? { pk: normPk(u.pk) } : {}), blob: localStorage.getItem(UKEY(u.id)), apps: G.apps, store: G.store, media, ...(extra || {}) });
}

/* Export vers l'ordinateur : TOUS les profils de cet appareil. Chaque profil reste chiffré par son propre mot de passe (il contient ses clouds, mots de passe
   WebDAV, relais et jetons) ET l'ensemble est chiffré une seconde fois par un « mot de passe d'export » choisi à l'export et redemandé à l'import
   (PBKDF2 + AES-GCM). Raccourcis, playlist, miniatures et PDF ne sont pas dans ce fichier : ils voyagent par le cloud. */
const EXPORT_AAD = 'sormick-profils';
async function exportAllProfiles(pass) {
  if (String(pass).length < 8) throw new Error('Mot de passe d’export : 8 caractères minimum.');
  if (SESSION) await flush();
  const profiles = G.users.map(u => ({ id: u.id, name: u.name, av: u.av || '', salt: u.salt, iter: u.iter, ...(normPk(u.pk) ? { pk: normPk(u.pk) } : {}), blob: localStorage.getItem(UKEY(u.id)) })).filter(p => p.blob);
  if (!profiles.length) throw new Error('Aucun profil à exporter.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await deriveKey(String(pass), salt, ITER);
  return JSON.stringify({ format: 'sormick-profiles', v: 2, enc: true, salt: b64e(salt), iter: ITER, blob: await seal(key, { profiles }, EXPORT_AAD) });
}
/* Fichier de profils .SPR et code « PR1.… » : même principe que le fichier de liaison .PB de Pense-Bête.
   Conteneur binaire (illisible dans un bloc-notes) autour de l'export ci-dessus (déjà chiffré par le mot de passe d'export), rechiffré en AES-GCM ;
   mot de passe de fichier facultatif. Sans mot de passe de fichier, la clé est celle de l'application : illisible à l'œil mais pas secret → à traiter comme une clé. */
const SPR_KEY = 'sormick-profils-fichier-v1', SPR_MAG = [0x53, 0x50, 0x52, 0x46], SPR_AAD = 'sormick-profils-fichier';
async function profilesPack(exportText, filePw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), key = await deriveKey(filePw || SPR_KEY, salt, ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(SPR_AAD) }, key, TE.encode(exportText))), o = new Uint8Array(34 + ct.length);
  o.set(SPR_MAG); o[4] = 1; o[5] = filePw ? 1 : 0; o.set(salt, 6); o.set(iv, 22); o.set(ct, 34); return o;
}
const profilesPackInfo = b => { b = new Uint8Array(b); return b.length > 50 && SPR_MAG.every((x, i) => b[i] === x) ? { pw: !!(b[5] & 1) } : null; };
async function profilesUnpack(b, filePw) {
  b = new Uint8Array(b); const inf = profilesPackInfo(b); if (!inf) throw new Error('Ce fichier n’est pas un fichier de profils (.SPR).');
  if (inf.pw && !filePw) throw new Error('Mot de passe du fichier requis.');
  try { return TD.decode(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(22, 34), additionalData: TE.encode(SPR_AAD) }, await deriveKey(inf.pw ? filePw : SPR_KEY, b.slice(6, 22), ITER), b.slice(34)))); } catch { throw new Error('Mot de passe du fichier incorrect ou fichier abîmé.'); }
}
const profilesCode = bytes => 'PR1.' + b64e(bytes);
const profilesCodeBytes = code => { const m = /^PR1\.([A-Za-z0-9+/=]+)$/.exec(String(code).replace(/\s+/g, '')); if (!m) throw new Error('Code de profils invalide.'); try { return b64d(m[1]); } catch { throw new Error('Code de profils invalide.'); } };
const profilesFileEncrypted = text => { try { const o = JSON.parse(text); return !!(o && o.format === 'sormick-profiles' && o.enc === true); } catch { return false; } };
/* Import d'un fichier de profils : lot « sormick-profiles » (mot de passe d'export requis) ou ancien fichier d'un seul profil */
async function importProfiles(text, pass) {
  if (String(text).length > 260e6) throw new Error('Fichier trop volumineux.');
  let o; try { o = JSON.parse(text); } catch { throw new Error('Fichier invalide.'); }
  if (!o || o.format !== 'sormick-profiles') return { ids: [await importProfile(text)], skipped: 0, bad: 0 };
  let list;
  if (o.enc === true) {
    if (typeof o.salt !== 'string' || typeof o.blob !== 'string' || !Number.isInteger(o.iter) || o.iter < 1e5 || o.iter > 5e6) throw new Error('Fichier invalide.');
    try { list = (await unseal(await deriveKey(String(pass || ''), b64d(o.salt), o.iter), o.blob, EXPORT_AAD)).profiles; } catch { throw new Error('Mot de passe d’export incorrect (ou fichier abîmé).'); }
  } else list = o.profiles;
  if (!Array.isArray(list)) throw new Error('Fichier invalide.');
  const ids = []; let skipped = 0, bad = 0;
  for (const p of list.slice(0, 50)) {
    try { ids.push(await importProfile(JSON.stringify({ ...p, format: 'sormick-profile', v: 2, light: true }))); } catch (e) { if (/existe déjà/.test(e.message)) skipped++; else bad++; }
  }
  if (!ids.length) throw new Error(skipped ? 'Ces profils existent déjà sur cet appareil : connectez-vous avec leur mot de passe.' : 'Aucun profil valide dans ce fichier.');
  return { ids, skipped, bad };
}
async function importProfile(text) {
  if (String(text).length > 260e6) throw new Error('Fichier trop volumineux.');
  let o; try { o = JSON.parse(text); } catch { throw new Error('Fichier invalide.'); }
  if (!o || o.format !== 'sormick-profile' || !ID_RE.test(o.id) || typeof o.blob !== 'string' || typeof o.salt !== 'string' || !Number.isInteger(o.iter) || o.iter < 1e5 || o.iter > 5e6) throw new Error('Profil invalide.');
  if (G.users.some(u => u.id === o.id)) throw new Error('Ce profil existe déjà sur cet appareil.');
  try { if (b64d(o.salt).length !== 16 || b64d(o.blob).length < 29) throw 0; } catch { throw new Error('Profil invalide.'); }
  const base = str(o.name, 24) || 'Profil'; let name = base, k = 2;
  while (G.users.some(u => u.name.toLowerCase() === name.toLowerCase())) name = base.slice(0, 20) + ' ' + k++;
  try { localStorage.setItem(UKEY(o.id), o.blob); } catch { throw new Error('Stockage local plein.'); }
  try { if (Array.isArray(o.apps)) localStorage.setItem(AKEY(o.id), JSON.stringify(cleanApps(o.apps))); if (Array.isArray(o.store)) localStorage.setItem(SKEY(o.id), JSON.stringify(cleanApps(o.store))); } catch { localStorage.removeItem(UKEY(o.id)); throw new Error('Stockage local plein.'); }
  G.users.push({ id: o.id, name, salt: o.salt, iter: o.iter, av: normAv(o.av), ...(normPk(o.pk) ? { pk: normPk(o.pk) } : {}) }); saveG();   // la clé d'accès (copie chiffrée du mot de passe, illisible sans l'appareil) suit le profil : le bouton est visible dès l'écran de connexion
  if (o.light === true && !Array.isArray(o.apps) && !o.media) setPending(o.id, true);
  if (o.media && typeof importMedia === 'function') { try { await importMedia(o.id, o.media); } catch { /* miniatures / PDF non restaurés : le profil reste importé */ } }
  return o.id;
}
