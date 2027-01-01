'use strict';
/* sormick Cloud — sauvegarde et restauration du compte dans VOTRE cloud WebDAV (aucun serveur de ce site).
   Dossier « sormick-cloud » du lecteur choisi, deux fichiers par utilisateur :
   - sormick-<id>.profil.json : profil CHIFFRÉ (mot de passe de l'utilisateur) + catalogue de l'App Store (en clair) + avatar + nom ;
   - sormick-<id>.media.json  : miniatures de la playlist + PDF du tutoriel (en clair).
   Le fond d'écran personnalisé, la playlist (liens), les connexions, les Post-it… sont dans le profil chiffré.
   Dernière sauvegarde = la bonne : pas de fusion entre deux ordinateurs. */
const BK_DIR = '/sormick-cloud';
const BK = { running: false, since: 0, timer: 0, due: 0, skip: false, dirty: false, again: false, err: '', err2: '', safe: false, shown: '', dismissed: '', media: true };
const BK_DIR2 = '/sormick-cloud-secours';   // copie de secours dans le même cloud, quand aucun autre cloud n'est connecté
const bkFile = (id, media, dir = BK_DIR) => dir + '/sormick-' + id + (media ? '.media.json' : '.profil.json');
/* Copie de secours : après chaque sauvegarde (même si le cloud principal échoue), les mêmes fichiers sont aussi envoyés ailleurs.
   Réglage D.sync.cid2 : '' = automatique (un AUTRE cloud connecté s'il y en a un, sinon le dossier « sormick-cloud-secours » du même cloud), 'none' = aucune, ou l'identifiant d'un cloud. */
function bkCopyTarget(c) {
  const pick = D.sync.cid2 || '';
  if (!c || pick === 'none') return null;
  const other = pick ? D.conns.find(x => x.id === pick && x.id !== c.id) : D.conns.find(x => x.id !== c.id);
  return other ? { c: other, dir: BK_DIR, same: false } : { c, dir: BK_DIR2, same: true };
}
const bkWhere = tg => tg.same ? 'dossier « sormick-cloud-secours » du même cloud' : 'cloud « ' + (tg.c.name || hostOf(tg.c.url)) + ' »';
async function bkPut(tg, id, blob, media) {   // écrit un fichier de la copie de secours et vérifie qu'il est bien rangé
  const name = bkFile(id, media, tg.dir).split('/').pop();
  await FS.write(tg.c, bkFile(id, media, tg.dir), blob);
  let ls = null; try { ls = await FS.list(tg.c, tg.dir); } catch { /* pas de contrôle possible */ }
  if (ls && !ls.some(x => x.name === name && !x.dir)) throw new Error('« ' + name + ' » n’apparaît pas dans la copie de secours (' + bkWhere(tg) + ')');
}
async function bkCopy(c, id, profBlob, mediaBlob, metaBlob) {
  const tg = bkCopyTarget(c); if (!tg) return '';
  try {
    try { await FS.mkdirp(tg.c, tg.dir); } catch (e) { if (!/existe déjà/.test(e.message)) throw e; }
    if (mediaBlob) await bkPut(tg, id, mediaBlob, true);
    await bkPut(tg, id, profBlob, false);
    if (metaBlob) await FS.write(tg.c, metaFile(id, tg.dir), metaBlob);   // le fichier de version est écrit EN DERNIER : un autre appareil qui le voit trouve forcément le profil à jour
    return '';
  } catch (e) { return e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'le cloud de secours ne répond pas (délai dépassé)' : String(e && e.message || e).replace(/\.$/, ''); }
}
const bkConn = () => (D && D.sync && D.conns.find(c => c.id === D.sync.cid)) || null;
/* « Modifié depuis la dernière sauvegarde » est mémorisé sur cet appareil : une sauvegarde ratée, ou un onglet fermé avant la fin du délai, est rattrapée à la connexion suivante */
const bkKey = () => 'vd2.bkdirty.' + (SESSION ? SESSION.user.id : '');
const bkSetDirty = v => { BK.dirty = v; try { if (v) localStorage.setItem(bkKey(), '1'); else localStorage.removeItem(bkKey()); } catch { /* facultatif */ } };
/* Empreinte des données locales du profil (profil chiffré + raccourcis) au moment de la dernière sauvegarde réussie : à la connexion, si elle diffère
   (ou n'existe pas encore), des modifications n'ont pas été envoyées : sauvegarde de rattrapage quelques secondes plus tard. */
const bkSigKey = () => 'vd2.bksig.' + (SESSION ? SESSION.user.id : '');
const bkSig = () => { try { const id = SESSION.user.id; let h = 5381; for (const k of [UKEY(id), AKEY(id), SKEY(id)]) { const v = localStorage.getItem(k) || ''; for (let i = 0; i < v.length; i++) h = (h * 33 ^ v.charCodeAt(i)) | 0; h = (h * 33 ^ v.length) | 0; } return String(h); } catch { return ''; } };
const bkLoad = () => {
  BK.dismissed = ''; BK.err2 = ''; BK.safe = false; clearTimeout(BK.timer); BK.due = 0; BK.err = ''; BK.shown = ''; BK.again = false;
  try { BK.dirty = localStorage.getItem(bkKey()) === '1' || localStorage.getItem(bkSigKey()) !== bkSig(); if (BK.dirty) localStorage.setItem(bkKey(), '1'); } catch { BK.dirty = false; }
  if (BK.dirty && D && D.sync && D.sync.auto && bkConn() && !pendingPull(SESSION.user.id)) bkSchedule(3000);
};
const bkSchedule = ms => { clearTimeout(BK.timer); BK.due = Date.now() + ms; BK.timer = setTimeout(() => backupNow(true), ms); };
/* Alerte bien visible : bandeau rouge persistant en haut de l'écran (tant que le problème n'est pas réglé), bouton de la barre qui clignote, ⚠ dans l'onglet du navigateur */
const BK_TITLE = document.title;
function bkAlertText() {
  if (!SESSION || !D || !D.sync || !bkConn()) return null;
  const retry = D.sync.auto && !/suspendues/.test(BK.err || '') ? ' — ' + tr('nouvel essai automatique dès qu’un lecteur répond.') : '';
  const down = ['main', 'copy'].filter(k => SD.tg[k] && SD.tg[k].down && SD.tg[k].n >= 2), c0 = bkConn(), tg0 = bkCopyTarget(c0);   // lecteur(s) de sauvegarde qui ne répondent plus (constaté par la synchronisation)
  if (BK.err && BK.safe && down.length !== 1) return { hard: false, title: 'Sauvegarde principale impossible (copie de secours faite)', msg: BK.err + retry };
  if (BK.err && !BK.safe) return { hard: true, title: 'Vos données ne sont PAS sauvegardées', msg: BK.err + retry };
  if (BK.err2 && down.length !== 1) return { hard: false, title: 'La copie de secours a échoué', msg: BK.err2 + retry };
  if (down.length === 2) return { hard: !!BK.dirty, title: 'Aucun lecteur de sauvegarde ne répond', msg: tr('Vos modifications restent sur cet appareil et seront envoyées dès qu’un lecteur répond.') + ' ' + (SD.tg.main.err || '') };
  if (down.length === 1) { const k = down[0], nm = k === 'main' ? '« ' + (c0.name || hostOf(c0.url)) + ' »' : bkWhere(tg0); return { hard: false, title: 'Un lecteur de sauvegarde ne répond pas : vos données sont à l’abri sur l’autre', msg: tr('{0} : {1}. Il sera remis à jour automatiquement (copie exacte) dès qu’il répond.').replace('{0}', nm).replace('{1}', SD.tg[k].err || '') }; }
  if (!D.sync.auto && BK.dirty && !BK.running && Date.now() - (D.mt || 0) > 20000) return { hard: false, auto: true, title: 'La synchronisation automatique est désactivée sur cet appareil', msg: tr('Vos modifications ne partent pas toutes seules vers vos autres appareils : activez-la, ou utilisez le bouton « Synchroniser maintenant » de la barre des tâches.') };
  const h = (Date.now() - (D.sync.last || 0)) / 36e5;   // sauvegarde automatique activée mais rien d'envoyé depuis longtemps (par exemple un minuteur bloqué)
  if (D.sync.auto && BK.dirty && D.sync.last && h > 6 && !BK.running) return { hard: true, title: 'Aucune sauvegarde depuis ' + Math.floor(h) + ' h', msg: 'La sauvegarde automatique est activée mais n’a rien envoyé : cliquez sur « Réessayer maintenant ».' };
  return null;
}
function bkBanner() {
  let b = document.getElementById('bk-alert'); const a = bkAlertText(), key = a ? a.title + a.msg : '';
  if (!a || BK.dismissed === key) { if (b) b.remove(); document.title = BK_TITLE; return; }
  document.title = '⚠ ' + BK_TITLE;
  if (b && b.dataset.key === key) return;
  if (!b) { b = el('div', { id: 'bk-alert', role: 'alert' }); document.body.append(b); }
  b.dataset.key = key; b.className = a.hard ? '' : 'soft';
  b.replaceChildren(
    el('span', { className: 'bk-ic', textContent: '⚠', 'aria-hidden': 'true' }),
    el('div', { className: 'bk-tx' }, el('b', { textContent: a.title }), el('small', { textContent: a.msg })),
    el('div', { className: 'bk-bt' },
      ...(a.auto ? [btn('Activer la synchronisation automatique', 'refresh', async () => { D.sync.auto = true; save(); await backupNow(false); bkStatus(); }, 'pri', 'Activer l’envoi automatique de vos modifications vers vos autres appareils')] : []),
      btn(a.auto ? 'Envoyer maintenant' : 'Réessayer maintenant', 'upload', async () => { await backupNow(false); bkStatus(); }, a.auto ? '' : 'pri', 'Réessayer la sauvegarde maintenant'),
      btn('Mon compte', 'cloud', () => { const m = document.getElementById('me'); if (m) m.click(); setTimeout(() => { if (BK.open) BK.open(); }, 500); }, '', 'Ouvrir Mon compte : réglages de la sauvegarde'),
      el('button', { type: 'button', className: 'bk-x', title: 'Masquer cette alerte (elle reviendra si le problème change)', 'aria-label': 'Masquer l’alerte de sauvegarde', textContent: '×', onclick: () => { BK.dismissed = key; bkBanner(); } })));
}
const bkStatus = () => { try { if (BK.info) BK.info(); const b = document.getElementById('bk-save'); if (b) b.classList.toggle('warn', !!BK.err || !!bkAlertText()); bkBanner(); } catch { /* fenêtre fermée */ } };
const bkStuck = () => BK.running && Date.now() - BK.since > 600000;   // une sauvegarde figée depuis plus de 10 minutes est abandonnée

/* ===================== Synchronisation entre appareils =====================
   Chaque envoi crée une VERSION : un numéro (rev) qui ne fait qu'augmenter, un jeton (tok) et l'heure, écrits dans « sormick-<id>.meta.json » (tout petit) APRÈS le profil.
   Un autre appareil lit ce petit fichier sur CHAQUE lecteur de sauvegarde (principal et secours) : dès connexion, au retour sur l'onglet, puis toutes les 10 secondes.
   - Version plus récente dans le cloud et rien de neuf ici : le profil est remplacé par celui du cloud (ajouts, modifications ET suppressions, lecteurs WebDAV compris).
   - Les deux ont changé : la modification la plus récente gagne ; si c'est le cloud, un bouton « Annuler » rend les changements de cet appareil.
   - Un lecteur en panne est ignoré : tout vient de l'autre. Dès qu'il répond, il reçoit une copie exacte de la version la plus récente (comme Pense-Bête). */
const SD = { busy: false, last: 0, tg: {}, pwWarned: '' };
const SD_PW = 'Le mot de passe de ce profil a été changé sur un autre appareil : la synchronisation est suspendue ici. Supprimez ce profil de cet appareil, puis utilisez « Restaurer depuis mon cloud ».';
const appVer = () => ((document.querySelector('script[src*="app.js"]') || {}).src || '').replace(/^.*\?v=/, '');
const devId = () => { try { let v = localStorage.getItem('vd2.devid'); if (!/^[a-f0-9]{8}$/.test(v || '')) { v = rnd().slice(0, 8); localStorage.setItem('vd2.devid', v); } return v; } catch { return '?'; } };   // repère propre à cet appareil (diagnostic)
const agoTxt = t => { if (!t) return '—'; const s = Math.round((t - Date.now()) / 1000), a = Math.abs(s); let f; try { f = new Intl.RelativeTimeFormat(document.documentElement.lang || 'fr', { numeric: 'auto' }); } catch { return new Date(t).toLocaleString(); } return a < 90 ? f.format(s, 'second') : a < 5400 ? f.format(Math.round(s / 60), 'minute') : a < 129600 ? f.format(Math.round(s / 3600), 'hour') : f.format(Math.round(s / 86400), 'day'); };
const metaFile = (id, dir = BK_DIR) => dir + '/sormick-' + id + '.meta.json';
const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
const seenKey = () => 'vd2.seen.' + SESSION.user.id, csigKey = () => 'vd2.csig.' + SESSION.user.id;   // propres à cet appareil (ne voyagent pas avec le profil)
function seenGet() { try { const o = JSON.parse(localStorage.getItem(seenKey()) || 'null'); if (o && typeof o === 'object') return { rev: +o.rev || 0, tok: String(o.tok || ''), at: +o.at || 0, med: String(o.med || '') }; } catch { /* aucune version connue */ } return { rev: 0, tok: '', at: 0, med: '' }; }
const seenSet = v => { try { localStorage.setItem(seenKey(), JSON.stringify(v)); } catch { /* facultatif */ } };
const csigGet = () => { try { return localStorage.getItem(csigKey()) || ''; } catch { return ''; } };
const csigSet = v => { try { localStorage.setItem(csigKey(), v); } catch { /* facultatif */ } };
/* Instantané du CONTENU synchronisé (sans l'heure de modification, ni le réglage de sauvegarde de cet appareil, ni ses clés d'accès) : profil normalisé + catalogue + boutique */
const sdStrip = d => { const { mt, sync, pk, ...r } = d; return r; };
const sdSnap = () => ({ d: sdStrip(normUser(JSON.parse(JSON.stringify(D)))), a: cleanApps(JSON.parse(JSON.stringify(G.apps))), s: cleanApps(JSON.parse(JSON.stringify(G.store))) });
let SDM = new WeakMap();
function S(x) {   // représentation canonique (clés triées), mémorisée par objet : deux contenus identiques donnent le même texte
  if (x === undefined) return 'u';
  if (x === null || typeof x !== 'object') return JSON.stringify(x);
  let t = SDM.get(x); if (t !== undefined) return t;
  t = Array.isArray(x) ? '[' + x.map(S).join(',') + ']' : '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + S(x[k])).join(',') + '}';
  SDM.set(x, t); return t;
}
function csigOf(sn) {
  SDM = new WeakMap(); const x = S(sn.d) + '\u0001' + S(sn.a) + '\u0001' + S(sn.s); let h1 = 5381, h2 = 0;
  for (let i = 0; i < x.length; i++) { const c = x.charCodeAt(i); h1 = (h1 * 33 ^ c) | 0; h2 = (Math.imul(h2, 65599) + c) | 0; }
  return h1.toString(36) + '.' + h2.toString(36) + '.' + x.length.toString(36);
}
const csigNow = () => csigOf(sdSnap());
/* Fusion à trois voies, élément par élément : base = dernière version commune, l = cet appareil, c = le cloud.
   Seul le cloud a changé → le cloud (suppressions comprises) ; seul cet appareil → cet appareil ; les deux → on fusionne objet par objet, liste par liste (par identifiant), texte par texte.
   Un même champ modifié des deux côtés : le plus récent (pref) l'emporte. Sans base (première synchronisation), il n'est pas appelé : le cloud est repris tel quel. */
const isPlain = x => x && typeof x === 'object' && !Array.isArray(x);
const idOf = x => isPlain(x) ? (typeof x.id === 'string' || typeof x.id === 'number' ? 'i:' + x.id : typeof x.cid === 'string' && typeof x.path === 'string' ? 'p:' + x.cid + '|' + x.path : undefined) : undefined;
function m3(b, l, c, pref) {
  if (S(l) === S(c)) return l;
  if (S(b) === S(l)) return c;
  if (S(b) === S(c)) return l;
  if (isPlain(l) && isPlain(c)) {
    const bb = isPlain(b) ? b : {}, out = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(c)])) { const v = m3(bb[k], l[k], c[k], pref); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (Array.isArray(l) && Array.isArray(c)) {
    const ba = Array.isArray(b) ? b : [], allId = a => a.every(x => idOf(x) !== undefined) && new Set(a.map(idOf)).size === a.length;
    if (allId(l) && allId(c) && allId(ba)) {
      const mk = a => new Map(a.map(x => [idOf(x), x])), bm = mk(ba), lm = mk(l), cm = mk(c), out = [];
      for (const k of [...cm.keys(), ...[...lm.keys()].filter(k => !cm.has(k))]) { const v = m3(bm.get(k), lm.get(k), cm.get(k), pref); if (v !== undefined) out.push(v); }
      return out;
    }
    if ([...l, ...c, ...ba].every(x => x === null || typeof x !== 'object')) {   // listes de textes ou de nombres (icônes du bureau, épingles…) : comme un ensemble
      const bs = new Set(ba), ls = new Set(l), cs = new Set(c), out = [];
      for (const x of [...c, ...l.filter(y => !cs.has(y))]) { if (bs.has(x) && (!ls.has(x) || !cs.has(x))) continue; if (!out.includes(x)) out.push(x); }
      return out;
    }
  }
  return pref === 'l' ? l : c;
}
/* Base de la fusion : dernière version commune, chiffrée avec la clé du profil, dans IndexedDB (propre à cet appareil) */
const sdDb = () => new Promise((ok, ko) => { const r = indexedDB.open('sormick-sync', 1); r.onupgradeneeded = () => r.result.createObjectStore('base'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function sdBaseGet() {
  try { const db = await sdDb(); const raw = await new Promise((ok, ko) => { const q = db.transaction('base').objectStore('base').get(SESSION.user.id); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); }); db.close(); return raw ? await unseal(SESSION.key, raw, SESSION.user.id) : null; } catch { return null; }
}
async function sdBaseSet(sn) {
  try { const raw = await seal(SESSION.key, sn, SESSION.user.id), db = await sdDb(); await new Promise((ok, ko) => { const tx = db.transaction('base', 'readwrite'); tx.objectStore('base').put(raw, SESSION.user.id); tx.oncomplete = ok; tx.onerror = () => ko(tx.error); }); db.close(); } catch { /* sans base, la prochaine reprise prend le cloud tel quel */ }
}
function bkTargets() {
  const c = bkConn(); if (!c) return [];
  const out = [{ c, dir: BK_DIR, key: 'main' }], tg = bkCopyTarget(c);
  if (tg) out.push({ c: tg.c, dir: tg.dir, key: 'copy' });
  return out;
}
const sdNewer = (a, b) => a.rev !== b.rev ? a.rev > b.rev : (a.at || 0) > (b.at || 0);
const sdErr = e => e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'ne répond pas (délai dépassé)' : String(e && e.message || e).replace(/\.$/, '');
/* Lectures SANS cache du navigateur (paramètre anti-cache, voir dav0) : un serveur qui n'envoie aucune consigne de cache pourrait sinon faire relire un fichier périmé pendant des heures */
async function sdText(t, path) { try { const r = await dav(t.c, 'GET', path, null, { 'x-bust': 1 }, [404]); return r.status === 404 ? null : await r.text(); } catch (e) { if (e && e.code === 'path') return null; throw e; } }
async function sdJson(t, path) { const x = await sdText(t, path); if (x === null) return null; try { return JSON.parse(x); } catch { return null; } }
const sdIdle = async () => { for (let i = 0; i < 300 && SD.busy; i++) await new Promise(r => setTimeout(r, 100)); };
/* Remet l'interface à jour après le remplacement du profil (bureau, fond, épingles, post-it, playlist, fenêtres de liste ouvertes) */
function bkRefreshUi() { try { renderDesk(); applyWp(); renderPinned(); NOTES_DRAW(); if (VP.w && VP.render) VP.render(); armIdle(); refresh(); } catch { /* interface partiellement chargée : sans gravité */ } }
/* Remplace les données de la session par celles du cloud. Restent propres à cet appareil : le réglage de sauvegarde (D.sync) et les clés d'accès (D.pk). */
function bkApplyData(cd, apps, store, cloud) {
  const keepSync = D.sync, keepPk = D.pk;
  if (cloud && cloud.sync && cloud.sync.auto && !keepSync.auto) keepSync.auto = true;   // synchronisation automatique activée sur un autre appareil : elle l'est ici aussi (jamais l'inverse)
  BK.skip = true;
  try {
    for (const k of Object.keys(D)) delete D[k];
    Object.assign(D, cd); D.sync = keepSync; if (keepPk) D.pk = keepPk; else delete D.pk;
    if (apps && store) { G.apps = cleanApps(apps); G.store = cleanApps(store); D.desk = (D.desk || []).filter(x => appById(x)); saveG(); }
    save();
  } finally { BK.skip = false; }
}
async function sdMedia(src, id, med) {   // miniatures de playlist et PDF du tutoriel : en arrière-plan, sans retarder le profil
  try { const mo = await sdJson(src.t, bkFile(id, true, src.t.dir)); if (mo && mo.format === 'sormick-media' && mo.id === id && SESSION && SESSION.user.id === id) { await importMedia(id, mo.media); seenSet({ ...seenGet(), med }); if (VP.w && VP.render) VP.render(); } } catch { /* repris à la prochaine synchronisation */ }
}
/* Le lecteur qui était en panne (ou en retard) reçoit une copie EXACTE des fichiers de la version la plus récente */
async function sdCatchUp(rs, best, id) {
  const lag = rs.filter(x => !x.err && x !== best && (!x.m || (x.m.tok !== best.m.tok && sdNewer(best.m, x.m))));
  if (!lag.length) return;
  let prof = null, meta = null, media = null;
  try { prof = await sdText(best.t, bkFile(id, false, best.t.dir)); meta = await sdText(best.t, metaFile(id, best.t.dir)); } catch { return; }
  if (!prof || !meta) return;
  const blob = x => new Blob([x], { type: 'application/json' });
  for (const x of lag) {
    try {
      try { await FS.mkdirp(x.t.c, x.t.dir); } catch (e) { if (!/existe déjà/.test(e.message)) throw e; }
      if (best.m.med && (!x.m || x.m.med !== best.m.med)) { if (media === null) media = (await sdText(best.t, bkFile(id, true, best.t.dir))) || ''; if (media) await FS.write(x.t.c, bkFile(id, true, x.t.dir), blob(media)); }
      await FS.write(x.t.c, bkFile(id, false, x.t.dir), blob(prof));
      await FS.write(x.t.c, metaFile(id, x.t.dir), blob(meta));   // la version en dernier
      SD.tg[x.t.key] = { down: false, n: 0 };
      if (x.t.key === 'main') { BK.err = ''; BK.safe = false; BK.shown = ''; }   // le lecteur principal a la version la plus récente : l'alerte n'a plus lieu d'être
      if (x.t.key === 'copy') BK.err2 = '';
    } catch (e) { SD.tg[x.t.key] = { down: true, n: 2, err: sdErr(e) }; }
  }
  bkStatus();
}
/* Cœur : lit la version sur chaque lecteur, reprend la plus récente si elle est plus récente que ce que cet appareil connaît, remet à niveau le lecteur en retard.
   Renvoie { r: 'same' | 'applied' | 'merged' | 'local' | 'ahead' | 'empty' | 'down' | 'pw' | 'err' | 'skip', maxRev } */
async function syncCore(o = {}) {
  const SS = SESSION, id = SS.user.id, tgs = bkTargets();
  if (!tgs.length) return { r: 'skip' };
  const rs = await Promise.all(tgs.map(async t => {
    try { const m = await sdJson(t, metaFile(id, t.dir)); return { t, m: m && m.format === 'sormick-meta' && m.id === id && Number.isInteger(m.rev) && /^[a-f0-9]{16}$/.test(m.tok) ? m : null }; } catch (e) { return { t, err: e }; }
  }));
  for (const x of rs) { const p = SD.tg[x.t.key]; SD.tg[x.t.key] = x.err ? { down: true, n: (p && p.down ? p.n : 0) + 1, err: sdErr(x.err) } : { down: false, n: 0 }; }   // n : passages consécutifs sans réponse (l'alerte n'apparaît qu'après deux, pour ne pas alarmer pour une coupure d'une seconde)
  if (SESSION !== SS) return { r: 'skip' };
  const live = rs.filter(x => !x.err), have = live.filter(x => x.m);
  if (!live.length) return { r: 'down' };
  let best = null; for (const x of have) if (!best || sdNewer(x.m, best.m)) best = x;
  if (!best) return { r: 'empty', maxRev: 0 };
  const seen = seenGet(), res = { r: 'same', maxRev: best.m.rev, m: best.m };
  if (best.m.tok !== seen.tok) {
    if (!(best.m.rev > seen.rev || (best.m.rev === seen.rev && (best.m.at || 0) > (seen.at || 0)))) res.r = 'ahead';   // le cloud est plus ancien que ce que cet appareil a déjà envoyé : c'est cet appareil qui fait foi
    else {
      let tt = null; const tm = setTimeout(() => { tt = toast(tr('Récupération depuis votre cloud…'), 0); }, 1200);
      try {
        let po = null, src = null;
        for (const x of [best, ...have.filter(h => h !== best && h.m.tok === best.m.tok)]) {
          try { const j = await sdJson(x.t, bkFile(id, false, x.t.dir)); if (j && j.format === 'sormick-profile' && j.id === id && typeof j.blob === 'string') { po = j; src = x; break; } } catch { /* lecteur suivant */ }
        }
        if (!po) return { r: 'err', maxRev: best.m.rev };   // version annoncée mais profil illisible (écriture en cours ?) : nouvel essai au prochain passage
        if (SESSION !== SS) return { r: 'skip' };
        if (po.salt !== SS.user.salt || po.iter !== SS.user.iter) return { r: 'pw', maxRev: best.m.rev };
        let cd; try { cd = normUser(await unseal(SS.key, po.blob, id)); } catch { return { r: 'pw', maxRev: best.m.rev }; }
        const withApps = Array.isArray(po.apps) && Array.isArray(po.store);
        const pm = { rev: Number.isInteger(po.rev) ? po.rev : best.m.rev, tok: /^[a-f0-9]{16}$/.test(po.tok || '') ? po.tok : best.m.tok, at: +po.at || best.m.at || 0, med: seen.med };
        await flushPending();
        if (SESSION !== SS) return { r: 'skip' };
        const lsn = sdSnap(), csn = { d: sdStrip(cd), a: withApps ? cleanApps(po.apps) : lsn.a, s: withApps ? cleanApps(po.store) : lsn.s };
        const csL = csigOf(lsn), csC = csigOf(csn);
        if (csL === csC) { seenSet(pm); csigSet(csC); await sdBaseSet(csn); }   // même contenu : on retient simplement la version
        else {
          let base = await sdBaseGet();   // dernière version commune ; sans base (première synchronisation de cet appareil) le cloud est repris tel quel
          if (!(base && base.d) && csigGet() && csigGet() !== csL) base = { d: {}, a: [], s: [] };   // base perdue mais cet appareil a des modifications non envoyées : fusion « union » (rien de ce qui a été ajouté ici ne disparaît)
          let md = csn.d, ma = csn.a, ms = csn.s;
          if (base && base.d) { SDM = new WeakMap(); const pref = (D.mt || 0) > (best.m.mt || 0) ? 'l' : 'c'; md = m3(base.d, lsn.d, csn.d, pref); ma = m3(base.a, lsn.a, csn.a, pref); ms = m3(base.s, lsn.s, csn.s, pref); }
          SDM = new WeakMap(); const isCloud = S(md) === S(csn.d) && S(ma) === S(csn.a) && S(ms) === S(csn.s);
          const before = new Set((D.conns || []).map(x => x.id));
          bkApplyData(normUser({ ...md, mt: isCloud ? cd.mt : Date.now() }), withApps ? ma : null, withApps ? ms : null, cd);
          await flush();
          seenSet(pm); csigSet(csC); await sdBaseSet(csn); BK.again = false;
          if (isCloud) { bkSetDirty(false); try { localStorage.setItem(bkSigKey(), bkSig()); } catch { /* facultatif */ } } else bkSetDirty(true);   // contenu fusionné : il repart dans le cloud (les deux appareils auront alors la même chose)
          const add = (D.conns || []).filter(x => !before.has(x.id)).length, del = [...before].filter(x => !(D.conns || []).some(y => y.id === x)).length;
          bkRefreshUi();
          let msg = tr('Synchronisé : votre profil a été mis à jour depuis un autre appareil.');
          if (add || del) msg += ' ' + tr('Lecteurs WebDAV : {0} ajouté(s), {1} retiré(s).').replace('{0}', add).replace('{1}', del);
          toast(msg, 6000);
          if (best.m.med && best.m.med !== seen.med) sdMedia(src, id, best.m.med);
          res.r = isCloud ? 'applied' : 'merged';
        }
      } finally { clearTimeout(tm); if (tt) tt.close(); }
    }
  }
  if (res.r === 'same' || res.r === 'applied') {
    await sdCatchUp(rs, best, id);
    // alerte devenue sans objet : un lecteur qui avait échoué porte maintenant la version de cet appareil (peu importe comment il l'a reçue)
    if (BK.err || BK.err2) { const sv = seenGet(); let same = res.r === 'applied'; if (!same) { try { same = csigNow() === csigGet(); } catch { same = false; } }
      if (same) { const mx = rs.find(x => x.t.key === 'main'), cx = rs.find(x => x.t.key === 'copy'); if (BK.err && !/suspendues/.test(BK.err) && mx && !mx.err && mx.m && mx.m.tok === sv.tok) { BK.err = ''; BK.safe = false; BK.shown = ''; } if (BK.err2 && cx && !cx.err && cx.m && cx.m.tok === sv.tok) BK.err2 = ''; }
    }
  }
  return res;
}
async function syncDown(o = {}) {
  if (!SESSION || !D || !D.sync || !bkConn() || pendingPull(SESSION.user.id)) return 'skip';
  if (SD.busy || BK.running) return 'busy';
  if (!o.manual && Date.now() - SD.last < 2000) return 'busy';
  SD.busy = true; SD.last = Date.now();
  let r = 'err';
  try {
    const x = await syncCore(o); r = x.r;
    if (r === 'pw' && SD.pwWarned !== SESSION.user.id) { SD.pwWarned = SESSION.user.id; toast(tr(SD_PW), 14000); }
    if (BK.err && D.sync.auto && !['down', 'err', 'skip', 'busy'].includes(r)) bkSchedule(500);   // un lecteur répond de nouveau : on renvoie tout de suite les données en attente (sans attendre le nouvel essai programmé)
    if (r === 'local' || r === 'ahead' || r === 'merged') { bkSetDirty(true); if (D.sync.auto) bkSchedule(300); }
    if (r === 'empty' && D.sync.auto) { bkSetDirty(true); bkSchedule(300); }
    if (o.manual) {
      if (r === 'same') toast(tr('Déjà à jour : aucune modification plus récente sur vos autres appareils.') + (x.m ? ' ' + tr('Version n° {0} du cloud, envoyée {1} (appareil {2}).').replace('{0}', x.m.rev).replace('{1}', agoTxt(x.m.at)).replace('{2}', x.m.dev || '?') : ''), 7000);
      else if (r === 'down' || r === 'err') toast(tr('Aucun de vos lecteurs de sauvegarde ne répond pour le moment : la synchronisation reprendra dès qu’un lecteur répondra.'), 6000);
      else if (r === 'local' || r === 'ahead') toast(tr('Vos modifications sur cet appareil sont plus récentes : elles vont être envoyées dans votre cloud.'), 6000);
      else if (r === 'empty') toast(tr('Aucune version synchronisée dans votre cloud pour le moment : la première va être envoyée.'), 6000);
    }
  } catch { r = 'err'; }
  finally { SD.busy = false; bkStatus(); }
  return r;
}
/* Déclencheurs : retour sur l'onglet, retour du réseau, et toutes les 10 secondes (un lecteur en panne est revérifié à chaque passage) ; envoi immédiat quand on quitte l'onglet */
function sdPushNow() { if (SESSION && D && D.sync && D.sync.auto && BK.dirty && bkConn() && !pendingPull(SESSION.user.id) && !BK.running) backupNow(true); }
document.addEventListener('visibilitychange', () => { if (document.hidden) sdPushNow(); else syncDown(); });
addEventListener('pagehide', sdPushNow);
addEventListener('focus', () => syncDown());
addEventListener('online', () => syncDown());
setInterval(() => {
  if (document.visibilityState === 'hidden') return;
  syncDown();
  if (SESSION && D && D.sync && D.sync.auto && Date.now() - (SD.kpAt || 0) > 60000) { SD.kpAt = Date.now(); try { if (typeof kpSync === 'function') kpSync(); } catch { /* facultatif */ } }   // mots appris du clavier prédictif : fusionnés toutes les minutes avec ceux des autres appareils
}, 10000);

/* Mise à jour de l'application : un appareil qui garde une ancienne version en cache ne se synchroniserait pas comme les autres. On compare régulièrement la version chargée à celle du site (lecture sans cache) et on propose de recharger. */
async function appVersionCheck() {
  try {
    const APP_V = appVer();
    if (!SESSION || !APP_V || document.visibilityState === 'hidden') return;
    const r = await fetch('index.html?_=' + Date.now().toString(36), { cache: 'no-store', credentials: 'omit' }), m = /app\.js\?v=([0-9A-Za-z]+)/.exec(await r.text());
    if (m && m[1] !== APP_V && SD.vSeen !== m[1]) { SD.vSeen = m[1]; toastAct(tr('Une nouvelle version de l’application est disponible : rechargez pour la mettre à jour (indispensable pour la synchronisation).'), tr('Mettre à jour'), () => location.reload(), 90000); }
  } catch { /* hors ligne ou site injoignable : sans importance */ }
}
setTimeout(appVersionCheck, 8000); setInterval(appVersionCheck, 300000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) appVersionCheck(); });

onDirty = () => {
  if (BK.skip || !D || !D.sync || !SESSION) return;
  D.mt = Date.now();   // dernière modification faite sur cet appareil (départage deux appareils modifiés en même temps)
  if (BK.running) { BK.again = true; return; }   // modification pendant une sauvegarde : une autre suivra
  bkSetDirty(true);
  if (!D.sync.auto || !bkConn()) { if (bkConn()) { clearTimeout(BK.warnT); BK.warnT = setTimeout(bkStatus, 21000); } return; }   // sans envoi automatique : l'avertissement apparaît 20 s après la dernière modification
  bkSchedule(2500);   // quelques secondes après la dernière modification (les modifications rapprochées sont regroupées)
};

async function backupNow(quiet) {
  const c = bkConn();
  if (!c) { if (!quiet) toast('Choisissez d’abord le lecteur WebDAV de sauvegarde.'); return false; }
  if (pendingPull(SESSION.user.id)) { BK.err = 'sauvegardes suspendues : récupérez d’abord vos données depuis le cloud (Mon compte → Sauvegarde dans mon cloud)'; bkStatus(); if (!quiet) toast('Récupérez d’abord vos données depuis le cloud (ou choisissez de les ignorer) : une sauvegarde maintenant écraserait ceux du cloud.', 8000); return false; }   // protège la sauvegarde existante
  if (BK.running && !bkStuck()) return false;
  BK.running = true; BK.since = Date.now(); BK.again = false; clearTimeout(BK.timer); BK.due = 0;
  const t = quiet ? null : toast('Sauvegarde dans votre cloud…', 0);
  const prevSafe = BK.safe; BK.safe = false;
  try {
    await sdIdle();
    // avant d'écrire : un autre appareil a-t-il envoyé une version plus récente ? Si oui on la prend (sinon cet appareil, en retard, l'écraserait)
    const pre = await syncCore({ push: true }).catch(() => ({ r: 'err' }));
    if (pre.r === 'applied') { bkSetDirty(false); if (t) t.close(); bkStatus(); return true; }   // la version d'un autre appareil a été reprise (message déjà affiché) : rien à envoyer
    if (pre.r === 'pw') throw new Error(tr(SD_PW));
    await flush();
    const id = SESSION.user.id, wantMedia = BK.media || !quiet;
    const snap = sdSnap(), csig = csigOf(snap);
    if (quiet && csig === csigGet() && pre.r !== 'ahead') { BK.safe = prevSafe; bkSetDirty(false); BK.again = false; bkStatus(); return true; }   // rien n'a vraiment changé depuis le dernier envoi : pas de nouvelle version
    const seen = seenGet(), rev = Math.max(seen.rev, pre.maxRev || 0) + 1, tok = rnd(), at = Date.now();
    const mediaBlob = wantMedia ? new Blob([JSON.stringify({ format: 'sormick-media', v: 1, id, media: await exportMedia() })], { type: 'application/json' }) : null;
    const med = mediaBlob ? rnd() : seen.med;
    const profBlob = new Blob([await exportProfile(false, { rev, tok, at })], { type: 'application/json' });
    const metaBlob = new Blob([JSON.stringify({ format: 'sormick-meta', v: 1, id, rev, tok, at, mt: D.mt || 0, med, dev: devId(), ver: appVer() })], { type: 'application/json' });
    const mainP = (async () => {   // cloud principal et copie de secours sont écrits en même temps : l'un qui échoue n'empêche pas l'autre
     try {
      try { await FS.mkdirp(c, BK_DIR); } catch (e) { if (!/existe déjà/.test(e.message)) throw e; }
      if (mediaBlob) { await FS.write(c, bkFile(id, true), mediaBlob); BK.media = false; }
      await FS.write(c, bkFile(id), profBlob);
      await FS.write(c, metaFile(id, BK_DIR), metaBlob);
      // contrôle : le serveur a pu répondre « OK » sans ranger le fichier (mauvais dossier de départ, droits…) ; on vérifie qu'il est bien dans le dossier
      let ls = null; try { ls = await FS.list(c, BK_DIR); } catch { /* serveur qui ne sait pas lister : pas de contrôle possible */ }
      if (ls) {
        const need = [bkFile(id).split('/').pop()], miss = need.filter(n => !ls.some(x => x.name === n && !x.dir));
        if (miss.length) throw new Error('le cloud a répondu « OK » mais le fichier « ' + miss[0] + ' » n’apparaît pas dans le dossier « sormick-cloud » du lecteur « ' + (c.name || hostOf(c.url)) + ' »' + (c.base ? ' (dossier de départ « ' + c.base + ' »)' : ''));
      }
      return null;
     } catch (e) { return e; }
    })();
    const [mainErr, copyErr] = await Promise.all([mainP, bkCopy(c, id, profBlob, mediaBlob, metaBlob)]);   // copie de secours : son échec n'annule pas la sauvegarde principale, mais il est signalé et retenté (et le lecteur en retard est remis à jour automatiquement dès qu'il répond)
    BK.err2 = copyErr;
    if (!mainErr || (!copyErr && bkCopyTarget(c))) { seenSet({ rev, tok, at, med }); csigSet(csig); await sdBaseSet(snap); }   // au moins un lecteur a la nouvelle version
    if (mainErr) { BK.safe = !copyErr && !!bkCopyTarget(c); throw mainErr; }
    BK.safe = false;
    D.sync.last = Date.now(); BK.skip = true; save(); BK.skip = false; BK.err = ''; BK.shown = '';
    if (BK.err2 && !quiet) toast(tr('Sauvegarde faite, mais la copie de secours a échoué : {0}').replace('{0}', BK.err2) + (D.sync.auto ? '. ' + tr('Nouvel essai automatique dans 5 minutes.') : ''), 8000);
    await flush(); try { localStorage.setItem(bkSigKey(), bkSig()); } catch { /* facultatif */ }
    if (BK.again || BK.err2) { bkSetDirty(true); if (D.sync.auto) bkSchedule(BK.err2 ? 300000 : 60000); } else bkSetDirty(false);   // copie de secours en échec : on réessaie dans 5 minutes (et au prochain lancement)
    if (t) t.close(); if (!quiet) toast('Sauvegarde terminée.'); bkStatus();
    return true;
  } catch (e) {
    if (t) t.close(); bkSetDirty(true);
    BK.err = e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'le cloud ne répond pas (délai dépassé)' : String(e && e.message || e).replace(/\.$/, '');
    if (!quiet || BK.shown !== BK.err) toast((BK.safe ? tr('Sauvegarde principale impossible : {0}. Vos données sont à l’abri dans la copie de secours').replace('{0}', BK.err) : tr('Sauvegarde impossible : {0}').replace('{0}', BK.err)) + (quiet && D.sync.auto ? '. ' + tr('Nouvel essai automatique dans 5 minutes.') : ''), 8000);
    BK.shown = BK.err; if (D.sync.auto && bkConn()) bkSchedule(300000);
    bkStatus(); return false;
  }
  finally { BK.running = false; BK.skip = false; }
}
/* Filet de sécurité : si le minuteur a été perdu (veille de l'ordinateur, onglet figé) ou si une sauvegarde est restée bloquée, on reprend ici */
setInterval(() => {
  if (SESSION && D && D.sync) bkStatus();
  if (!SESSION || !D || !D.sync || !D.sync.auto || !bkConn() || !BK.dirty || pendingPull(SESSION.user.id)) return;
  if (BK.running ? bkStuck() : Date.now() > BK.due + 30000) backupNow(true);
}, 60000);

/* Diagnostic : ce que voit CET appareil (dossier lu, version de chaque lecteur, contenu du cloud comparé au contenu local) */
async function syncDiag() {
  const L = [], id = SESSION.user.id, seen = seenGet(), tgs = bkTargets(), cnt = d => 'post-it ' + (d.notes || []).length + ' · icônes ' + (d.desk || []).length + ' · lecteurs ' + (d.conns || []).length;
  L.push('Application : version ' + (appVer() || '?') + ' · cet appareil : ' + devId());
  L.push('Profil : ' + id.slice(0, 8) + '… (le même sur tous vos appareils)');
  L.push('Synchronisation automatique : ' + (D.sync.auto ? 'oui' : 'NON : rien n’est envoyé tout seul (seul « Synchroniser maintenant » envoie)') + ' · modifications en attente d’envoi : ' + (BK.dirty ? 'oui' : 'non') + (BK.err ? ' · dernière erreur : ' + BK.err : ''));
  L.push('Version connue de cet appareil : n° ' + seen.rev + (seen.at ? ' (' + agoTxt(seen.at) + ')' : ''));
  L.push('Contenu ici : ' + cnt(D));
  if (!tgs.length) L.push('Aucun lecteur de sauvegarde choisi.');
  let best = null;
  for (const t of tgs) {
    const nm = (t.key === 'main' ? 'Principal' : 'Secours') + ' « ' + (t.c.name || hostOf(t.c.url)) + ' » dossier ' + (t.c.base || '') + t.dir;
    try {
      const m = await sdJson(t, metaFile(id, t.dir));
      if (!m) { L.push(nm + ' : répond, mais AUCUNE version trouvée pour ce profil'); try { const ls = await FS.list(t.c, t.dir); L.push('   fichiers présents : ' + (ls.map(x => x.name).join(', ') || 'aucun')); } catch { /* liste indisponible */ } continue; }
      L.push(nm + ' : version n° ' + m.rev + ', envoyée ' + agoTxt(m.at) + ' par l’appareil ' + (m.dev || 'inconnu (ancienne version de l’application)') + (m.ver ? ', application ' + m.ver : ''));
      if (!best || sdNewer(m, best.m)) best = { t, m };
    } catch (e) { L.push(nm + ' : NE RÉPOND PAS (' + sdErr(e) + ')'); }
  }
  if (best) {
    try {
      const po = await sdJson(best.t, bkFile(id, false, best.t.dir));
      if (po && po.blob) { const cd = normUser(await unseal(SESSION.key, po.blob, id)); L.push('Contenu du cloud (version n° ' + best.m.rev + ') : ' + cnt(cd)); }
      else L.push('Profil du cloud illisible ou absent.');
    } catch { L.push('Profil du cloud non lisible avec le mot de passe de ce profil.'); }
    L.push(BK.dirty ? 'Conclusion : cet appareil a des modifications PAS ENCORE ENVOYÉES' + (D.sync.auto ? ' (envoi en cours ou en échec, voir l’erreur ci-dessus).' : ' : la synchronisation automatique est désactivée, cochez-la ou utilisez « Forcer l’envoi de cet appareil ».') : best.m.tok === seen.tok ? 'Conclusion : cet appareil a déjà la dernière version du cloud. Si un autre appareil a modifié quelque chose sans que le cloud le montre, c’est cet autre appareil qui n’a rien envoyé (case automatique décochée, ancienne version de l’application, ou lecteur illisible pour lui).' : 'Conclusion : le cloud a une version que cet appareil n’a pas encore reprise.');
  }
  return L.join('\n');
}

/* Réglage dans « Mon compte » */
function syncBox() {
  const sel = el('select', { 'aria-label': 'Lecteur de sauvegarde' }), auto = el('input', { type: 'checkbox', checked: !!D.sync.auto }), st = el('small', { className: 'mut' });
  opts(sel, [['', 'Aucun (pas de sauvegarde)'], ...D.conns.map(c => [c.id, (c.name || hostOf(c.url)) + ' — ' + c.user])]); sel.value = D.sync.cid;
  const info = () => {
    st.textContent = (D.sync.last ? 'Dernière sauvegarde : ' + new Date(D.sync.last).toLocaleString('fr-FR') : 'Aucune sauvegarde pour le moment.') + (BK.err ? ' — dernier essai échoué : ' + BK.err + (D.sync.auto ? ' (nouvel essai automatique dans quelques minutes).' : '.') : D.sync.last ? (BK.dirty ? ' — des modifications ne sont pas encore sauvegardées.' : ' — tout est à jour.') : '') + (BK.err2 ? ' Copie de secours échouée : ' + BK.err2 + '.' : '') + (bkConn() && bkCopyTarget(bkConn()) && !BK.err2 && D.sync.last ? ' Copie de secours : ' + bkWhere(bkCopyTarget(bkConn())) + '.' : '') + (SD.tg.main && SD.tg.main.down ? ' ' + tr('Lecteur principal injoignable en ce moment : il sera remis à jour automatiquement dès qu’il répond.') : '') + (SD.tg.copy && SD.tg.copy.down ? ' ' + tr('Lecteur de secours injoignable en ce moment : il sera remis à jour automatiquement dès qu’il répond.') : '') + (bkConn() ? ' Dossier : « sormick-cloud » ' + (bkConn().base ? 'dans « ' + bkConn().base + ' »' : 'à la racine du lecteur') + '.' : '') + ' (version ' + (((document.querySelector('script[src*="app.js"]') || {}).src || '?').replace(/^.*\?v=/, '')) + ')';
    st.style.color = BK.err ? '#fca5a5' : '';
  };
  const sel2 = el('select', { 'aria-label': 'Copie de secours' });
  const fill2 = () => { opts(sel2, [['', 'Automatique (un autre cloud connecté, sinon un autre dossier du même cloud)'], ['none', 'Aucune copie de secours'], ...D.conns.filter(c => c.id !== D.sync.cid).map(c => [c.id, (c.name || hostOf(c.url)) + ' — ' + c.user])]); sel2.value = [...sel2.options].some(o => o.value === (D.sync.cid2 || '')) ? (D.sync.cid2 || '') : ''; };
  fill2(); sel2.onchange = () => { D.sync.cid2 = sel2.value; save(); info(); };
  sel.onchange = async () => { D.sync.cid = sel.value; fill2(); save(); if (sel.value && pendingPull(SESSION.user.id)) { await startIfEmpty(); info(); } };
  auto.onchange = () => { D.sync.auto = auto.checked; save(); };
  info(); BK.info = info;
  const dg = el('pre', { className: 'mut', hidden: true, style: 'white-space:pre-wrap;user-select:text;font-size:12px;margin:0' });
  const det = el('details', { className: 'frm' }, el('summary', { textContent: 'Sauvegarde dans mon cloud (autres ordinateurs)' }), el('div', { className: 'col' },
    el('small', { className: 'mut', textContent: 'Pour retrouver votre compte sur un autre ordinateur : choisissez un de vos lecteurs WebDAV, puis utilisez le bouton « Sauvegarder maintenant dans mon cloud » (ci-dessous). Un dossier « sormick-cloud » y est créé.' }),
    el('label', { className: 'fld' }, el('span', { textContent: 'Lecteur WebDAV de sauvegarde' }), sel),
    el('label', { className: 'fld' }, el('span', { textContent: 'Copie de secours (envoyée aussi après chaque sauvegarde, au cas où le dossier principal serait vide ou effacé)' }), sel2),
    el('label', { className: 'row tight' }, auto, el('span', { textContent: 'Synchronisation automatique entre mes appareils (envoi quelques secondes après une modification, récupération dès la connexion)' })),
    st,
    btn('Synchroniser maintenant', 'refresh', async () => { await syncDown({ manual: true }); info(); }, '', 'Vérifier tout de suite si un autre appareil a envoyé des modifications plus récentes (les deux lecteurs de sauvegarde sont consultés)'),
    btn('Diagnostic de synchronisation', 'info', async () => { dg.hidden = false; dg.textContent = '…'; try { dg.textContent = await syncDiag(); } catch (e) { dg.textContent = 'Diagnostic impossible : ' + sdErr(e); } }, '', 'Afficher ce que cet appareil voit dans votre cloud : version de chaque lecteur, appareil et version de l’application qui ont envoyé, contenu comparé'),
    dg,
    btn('Forcer l’envoi de cet appareil', 'upload', async () => { await backupNow(false); info(); }, '', 'Envoyer tout de suite le contenu de cet appareil comme nouvelle version dans le cloud'),
    btn('Récupérer mes données depuis le cloud', 'download', async () => { if (await pullFromCloud()) info(); }, '', 'Ajouter à ce profil les données sauvegardées dans le cloud choisi : post-it, playlist, raccourcis, miniatures, PDF du tutoriel, clouds'),
    ...(pendingPull(SESSION.user.id) ? [el('small', { className: 'mut', textContent: 'Profil importé : sauvegardes suspendues tant que vous n’avez pas récupéré vos données (raccourcis, miniatures, PDF, post-it et playlist plus récents…).' }), btn('Ignorer et reprendre les sauvegardes', 'x', async () => { if (await confirmBox('Les prochaines sauvegardes remplaceront les données du cloud (raccourcis, miniatures, et tout ce qui est plus récent) par celles de cet ordinateur (qui n’ont pas été récupérées). Continuer ?', 'Ignorer', true)) { setPending(SESSION.user.id, false); toast('Sauvegardes réactivées.'); } }, 'dng')] : []),
    el('small', { className: 'mut', textContent: 'Votre profil (bureau, connexions, playlist, fond d’écran personnalisé…) reste chiffré avec votre mot de passe. Sont enregistrés EN CLAIR : votre catalogue de raccourcis, votre nom et avatar, les miniatures de la playlist et le PDF du tutoriel. Une sauvegarde remplace la précédente dans le cloud ; « Récupérer mes données » fusionne le cloud dans ce profil sans rien supprimer (post-it, playlists, clouds et raccourcis manquants sont ajoutés).' })));
  BK.open = () => { det.open = true; sel.focus(); };
  return det;
}

/* Écran de connexion : restaurer depuis le cloud */
async function restoreDlg() {
  const r = await dialog('Restaurer depuis mon cloud', [
    { k: 'url', label: 'Adresse du serveur WebDAV', req: true, max: 500, ph: 'cloud.exemple.com/dav' },
    { k: 'user', label: 'Nom d’utilisateur', req: true, max: 200 }, { k: 'pass', label: 'Mot de passe du cloud', type: 'password', req: true, max: 500 },
    { k: 'base', label: 'Dossier de départ du lecteur (facultatif)', max: 300 },
    { k: 'ru', label: 'Adresse du relais (facultatif : seulement si le serveur refuse l’accès direct)', max: 300 }, { k: 'rt', label: 'Jeton du relais (facultatif)', type: 'password', max: 300 }],
    'Chercher mes profils', { note: 'Saisissez les accès du cloud où se trouve votre dossier « sormick-cloud » (créé par « Sauvegarder maintenant »). Ils ne sont utilisés que pour cette restauration.' });
  if (!r) return;
  let u = r.url.trim(); if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u) ? 'http://' : 'https://') + u;
  if (!httpUrl(u)) return toast('Adresse du serveur invalide.');
  return restoreFrom({ url: u, user: r.user.trim(), pass: r.pass, base: r.base.trim() }, r.ru.trim().replace(/\/+$/, ''), r.rt);
}

/* Cherche et restaure les profils sauvegardés (accès saisis à l’écran de connexion) */
async function restoreFrom(cd, ru, rt) {
  const prevD = D, t = toast('Recherche de vos sauvegardes…', 0);
  D = { proxy: '', ptoken: '', conns: [], lock: 0, relay: { url: ru, tok: rt } };   // contexte provisoire (aucun profil n'est ouvert)
  try {
    const c = { id: uid(), type: 'dav', name: '', url: cd.url, user: cd.user, pass: cd.pass, base: cd.base, site: '' };
    let files; try { files = await FS.list(c, BK_DIR); } catch (e) { if (e.code === 'path') files = []; else throw e; }
    files = files.filter(f => !f.dir && /^sormick-[A-Za-z0-9_-]{1,64}\.profil\.json$/.test(f.name));
    const found = [];
    for (const f of files) {
      try { const text = await (await FS.read(c, BK_DIR + '/' + f.name, 'application/json')).text(), o = JSON.parse(text); if (o && o.format === 'sormick-profile' && typeof o.name === 'string') found.push({ o, text }); } catch { /* fichier illisible : ignoré */ }
    }
    if (!found.length) throw new Error('Aucune sauvegarde trouvée dans le dossier « sormick-cloud » de ce cloud.');
    t.close();
    let pick = found[0];
    if (found.length > 1) {
      const s = await dialog('Quel profil restaurer ?', [{ k: 'p', label: 'Profil', type: 'select', options: found.map((x, i) => [String(i), str(x.o.name, 24)]) }], 'Restaurer');
      if (!s) return; pick = found[+s.p];
    }
    const t2 = toast('Restauration…', 0);
    try {
      const id = await importProfile(pick.text);
      try { const mo = JSON.parse(await (await FS.read(c, bkFile(id, true), 'application/json')).text()); if (mo && mo.format === 'sormick-media' && mo.id === id) await importMedia(id, mo.media); } catch { /* pas de miniatures sauvegardées */ }
      t2.close(); toast('Profil restauré : saisissez son mot de passe.', 6000); D = null; showLogin(id);
    } catch (e) { t2.close(); throw e; }
  } catch (e) { t.close(); toast(/existe déjà/.test(e.message) ? 'Ce profil existe déjà sur cet appareil : connectez-vous simplement avec son mot de passe.' : e.message, 7000); }
  finally { D = prevD; }
}

/* Récupérer, depuis le cloud déjà connecté, les raccourcis, miniatures et PDF d'un profil importé (le profil n'est pas touché) */
/* Données du profil sauvegardé dans le cloud (post-it, playlists, clouds, réglages…) : lisibles avec la clé du profil ouvert si le mot de passe n'a pas changé
   depuis la sauvegarde, sinon avec le mot de passe qu'on redemande. Renvoie null si on ne peut pas les lire (rien n'est alors modifié). */
async function cloudProfileData(po) {
  const u = SESSION.user;
  try {
    if (po.salt === u.salt && po.iter === u.iter) return normUser(await unseal(SESSION.key, po.blob, u.id));
    if (typeof po.salt !== 'string' || !Number.isInteger(po.iter) || po.iter < 1e5 || po.iter > 5e6) return null;
    const r = await dialog('Sauvegarde du cloud : mot de passe du profil', [{ k: 'pw', label: 'Mot de passe du profil au moment de la sauvegarde', type: 'password', req: true, max: 500 }], 'Continuer',
      { note: 'La sauvegarde du cloud a été faite avec un autre mot de passe de profil (il a été changé depuis). Saisissez celui-là pour récupérer aussi vos post-it, playlists et réglages ; sinon, annulez : seuls raccourcis, miniatures et PDF seront récupérés.' });
    if (!r) return null;
    return normUser(await unseal(await deriveKey(r.pw, b64d(po.salt), po.iter), po.blob, u.id));
  } catch { toast('Les données du profil sauvegardé dans le cloud n’ont pas pu être lues (mot de passe différent) : post-it et réglages non récupérés.', 8000); return null; }
}
/* Fusionne deux tables de marque-pages (clef « livre/fichier » → tableau d'entrées {id,a,b,t,lbl}, plusieurs marque-pages
   par livre) : union par id, SANS RIEN SUPPRIMER (une entrée présente localement mais pas côté distant — par exemple déjà
   supprimée ici, ou pas encore vue par l'autre appareil — n'est jamais retirée par cette fusion), au maximum 50
   marque-pages par livre (les plus récents conservés au-delà) et maxKeys livres/fichiers au total. Renvoie le nombre de
   marque-pages effectivement ajoutés. */
function mergeBmMap(local, remote, maxKeys) {
  let n = 0; const keys = Object.keys(local);
  for (const k of Object.keys(remote)) {
    const rlist = Array.isArray(remote[k]) ? remote[k] : []; if (!rlist.length) continue;
    let llist = local[k];
    if (!llist) { if (keys.length >= maxKeys) continue; llist = local[k] = []; keys.push(k); }
    const have = new Set(llist.map(e => e.id));
    for (const e of rlist) if (e && e.id && !have.has(e.id) && llist.length < 50) { llist.push(e); have.add(e.id); n++; }
    if (llist.length > 50) { llist.sort((a, b) => (b.t || 0) - (a.t || 0)); llist.length = 50; }
  }
  return n;
}
/* Fusion SANS rien supprimer : on ajoute ce qui manque dans ce profil ; pour un post-it présent des deux côtés, le plus récent l'emporte. Renvoie le nombre d'éléments ajoutés ou mis à jour. */
function mergeCloudData(c) {
  let n = 0; const has = (list, f) => list.some(f);
  const byId = new Map(D.notes.map(x => [x.id, x]));
  for (const x of c.notes || []) { const l = byId.get(x.id); if (!l) { D.notes.push(x); n++; } else if ((x.t || 0) > (l.t || 0)) { Object.assign(l, x); n++; } }
  D.notes.sort((a, b) => (b.t || 0) - (a.t || 0)); D.notes = D.notes.slice(0, 300);
  let pins = 0; for (const x of D.notes) if (x.pin) { if (pins < 5) pins++; else x.pin = false; }
  for (const x of c.vp || []) if (D.vp.length < 5000 && !has(D.vp, y => y.id === x.id)) { D.vp.push(x); n++; }
  for (const x of c.games || []) if (D.games.length < 3000 && !has(D.games, y => y.id === x.id)) { D.games.push(x); n++; }
  for (const x of (c.books && c.books.dirs) || []) if (D.books.dirs.length < 40 && !has(D.books.dirs, y => y.id === x.id || (y.cid === x.cid && y.path === x.path))) { D.books.dirs.push(x); n++; }
  { const cpos = (c.books && c.books.pos) || {}, keys = Object.keys(D.books.pos);
    for (const k of Object.keys(cpos)) { const v = cpos[k], l = D.books.pos[k]; if (!l) { if (keys.length < 3000) { D.books.pos[k] = v; keys.push(k); n++; } } else if ((v.t || 0) > (l.t || 0)) { D.books.pos[k] = v; n++; } } }
  n += mergeBmMap(D.books.bm, (c.books && c.books.bm) || {}, 3000);   // marque-pages eBooks (plusieurs par livre)
  n += mergeBmMap(D.docview.bm, (c.docview && c.docview.bm) || {}, 3000);   // marque-pages Lecteur de documents
  for (const k of Object.keys(c.pl || {})) {
    if (!(k in D.pl)) { D.pl[k] = c.pl[k]; n++; continue; }
    for (const t of c.pl[k]) if (D.pl[k].length < 2000 && !has(D.pl[k], y => y.cid === t.cid && y.path === t.path)) { D.pl[k].push(t); n++; }
  }
  for (const k of Object.keys(c.docs || {})) if (!(k in D.docs)) { D.docs[k] = c.docs[k]; n++; }
  for (const x of c.conns || []) if (D.conns.length < 50 && !has(D.conns, y => y.id === x.id)) { D.conns.push(x); n++; }
  if (!D.sync.cid && c.sync && c.sync.cid && D.conns.some(y => y.id === c.sync.cid)) { D.sync.cid = c.sync.cid; if (c.sync.auto) D.sync.auto = true; n++; }   // lecteur de sauvegarde choisi : retrouvé avec le profil
  for (const x of (c.radio && c.radio.mine) || []) if (D.radio.mine.length < 3000 && !has(D.radio.mine, y => y.id === x.id || y.url === x.url)) { D.radio.mine.push(x); n++; }
  if (!D.radio.api.length && c.radio && Array.isArray(c.radio.api) && c.radio.api.length) { D.radio.api = c.radio.api.slice(); n++; }
  for (const x of (c.radio && c.radio.usrc) || []) if (D.radio.usrc.length < 40 && !has(D.radio.usrc, y => y.id === x.id || y.url === x.url)) { D.radio.usrc.push(x); n++; }
  for (const x of (c.radio && c.radio.fav) || []) if (D.radio.fav.length < 3000 && !has(D.radio.fav, y => y.id === x.id || y.url === x.url)) { D.radio.fav.push(x); n++; }
  for (const x of c.vfav || []) if (D.vfav.length < 2000 && !has(D.vfav, y => y.cid === x.cid && y.path === x.path)) { D.vfav.push(x); n++; }
  for (const x of (c.tv && c.tv.lists) || []) if (D.tv.lists.length < 500 && !has(D.tv.lists, y => y.id === x.id || y.url === x.url)) { D.tv.lists.push(x); n++; }
  if (!D.tv.base && c.tv && c.tv.base) { D.tv.base = c.tv.base; n++; }
  for (const x of (c.tv && c.tv.usrc) || []) if (D.tv.usrc.length < 40 && !has(D.tv.usrc, y => y.id === x.id || y.url === x.url)) { D.tv.usrc.push(x); n++; }
  if (!D.tv.epg && c.tv && c.tv.epg) { D.tv.epg = c.tv.epg; n++; }
  for (const x of (c.tv && c.tv.epgs) || []) if (D.tv.epgs.length < 400 && !has(D.tv.epgs, y => y.id === x.id || y.url === x.url)) { D.tv.epgs.push(x); n++; }
  for (const x of (c.tv && c.tv.epgHide) || []) if (D.tv.epgHide.length < 400 && !D.tv.epgHide.includes(x)) { D.tv.epgHide.push(x); n++; }
  for (const x of (c.tv && c.tv.fav) || []) if (D.tv.fav.length < 3000 && !has(D.tv.fav, y => y.id === x.id || y.url === x.url)) { D.tv.fav.push(x); n++; }
  for (const k of Object.keys(D.rec)) if (!D.rec[k].cid && c.rec && c.rec[k] && c.rec[k].cid && D.conns.some(y => y.id === c.rec[k].cid)) { D.rec[k] = c.rec[k]; n++; }
  for (const k of Object.keys(c.covers || {})) if (!(k in D.covers) && Object.keys(D.covers).length < 3000) { D.covers[k] = c.covers[k]; n++; }
  for (const h of c.tabHosts || []) if (!(D.tabHosts || []).includes(h)) { (D.tabHosts = D.tabHosts || []).push(h); n++; }
  for (const x of c.desk || []) if (!D.desk.includes(x) && D.desk.length < 300) D.desk.push(x);
  if (c.chat && typeof c.chat === 'object') {   // Tchat + Konekt : identité, conversations/communautés (clés comprises), clé GIPHY, serveur TURN
    if (!D.chat.id && c.chat.id) { D.chat.id = c.chat.id; if (!D.chat.name) D.chat.name = c.chat.name || ''; n++; }
    for (const r of c.chat.rooms || []) if (D.chat.rooms.length < 30 && !has(D.chat.rooms, y => y.id === r.id)) { D.chat.rooms.push(r); n++; }
    if (!D.chat.gk && c.chat.gk) { D.chat.gk = c.chat.gk; n++; }
    if (c.fx && D.fx && D.fx.bg === 'none' && D.fx.frame === 'none' && !D.fx.on && (c.fx.bg !== 'none' || c.fx.frame !== 'none' || c.fx.on)) { D.fx = { ...D.fx, ...c.fx }; n++; }
    if (!(D.chat.turn && D.chat.turn.u) && c.chat.turn && c.chat.turn.u) { D.chat.turn = c.chat.turn; n++; }
  }
  if (c.soc && typeof c.soc === 'object') for (const r of c.soc.rooms || []) if (D.soc.rooms.length < 30 && !has(D.soc.rooms, y => y.id === r.id)) { D.soc.rooms.push(r); n++; }
  if (Array.isArray(c.startPins)) { D.startPins = c.startPins.slice(0, 200); n++; }   // menu Démarrer : le cloud fait foi (épinglée = reste épinglée, retirée = reste retirée)
  if (!D.relay.url && c.relay && c.relay.url) { D.relay = c.relay; n++; }
  if ((!D.os || !D.os.key) && c.os && c.os.key) { D.os = c.os; n++; }
  if (D.wp.t === 'd' && c.wp && c.wp.t !== 'd') { D.wp = c.wp; n++; }
  if (!D.tuto && c.tuto) { D.tuto = c.tuto; n++; }
  if (!D.proxy && c.proxy) { D.proxy = c.proxy; D.ptoken = c.ptoken; }
  save(); return n;
}
async function pullFromCloud() {
  const c = bkConn(); if (!c) return toast('Choisissez d’abord le lecteur de sauvegarde dans « Sauvegarde dans mon cloud ».', 6000);
  const id = SESSION.user.id, t = toast('Récupération depuis votre cloud…', 0);
  try {
    let po = null, mo = null, miss = 0, from = '';
    const readBoth = async (cc, dir) => {
      po = null; mo = null; miss = 0;
      try { po = JSON.parse(await (await FS.read(cc, bkFile(id, false, dir), 'application/json')).text()); } catch (e) { if (e.code === 'path') miss++; else throw e; }
      try { mo = JSON.parse(await (await FS.read(cc, bkFile(id, true, dir), 'application/json')).text()); } catch (e) { if (e.code === 'path') miss++; else if (!(e instanceof SyntaxError)) throw e; }
    };
    let mainFail = null;
    try { await readBoth(c, BK_DIR); } catch (e) { mainFail = e; po = null; mo = null; miss = 2; }   // cloud principal injoignable : on regarde la copie de secours
    if (miss === 2) { const tg = bkCopyTarget(c); if (tg) { try { await readBoth(tg.c, tg.dir); if (miss < 2) from = bkWhere(tg); } catch { miss = 2; } } }   // dossier principal vide : on cherche dans la copie de secours
    if (miss === 2 && mainFail) throw mainFail;   // injoignable et rien en secours : on ne démarre surtout pas une sauvegarde par-dessus
    if (miss === 2) {   // rien à récupérer (dossier absent ou vide) et donc rien à protéger : les sauvegardes commencent
      t.close(); setPending(id, false); bkSetDirty(true); toast('Aucune sauvegarde de ce profil dans ce cloud (dossier absent ou vide) : rien à récupérer. La première sauvegarde démarre.', 6000);
      await backupNow(false); return true;
    }
    let n = 0, m = 0;
    if (po && po.format === 'sormick-profile' && po.id === id && typeof po.blob === 'string') {
      const cd = await cloudProfileData(po);
      if (cd) m = mergeCloudData(cd);
    }
    if (po && po.format === 'sormick-profile' && po.id === id && Array.isArray(po.apps)) {
      if (Array.isArray(po.store)) {   // sauvegarde récente : le cloud fait foi (installée = reste installée, désinstallée = reste désinstallée, retirée du catalogue = disparue partout)
        const before = new Set(G.apps.map(x => x.id));
        G.apps = cleanApps(po.apps); G.store = cleanApps(po.store);
        n = G.apps.filter(a => !before.has(a.id)).length;
        D.desk = D.desk.filter(x => appById(x));
      } else {   // anciennes sauvegardes (sans catalogue) : on ajoute seulement ce qui manque
        for (const a of cleanApps(po.apps)) if (!G.apps.some(x => x.id === a.id || (x.url === a.url && x.name === a.name))) { G.apps.push(a); n++; }
        for (const a of cleanApps(po.apps)) if (G.store.length < 10000 && !G.store.some(x => x.id === a.id || (x.url === a.url && x.name === a.name))) G.store.push(a);
      }
      saveG();
    }
    if (mo && mo.format === 'sormick-media' && mo.id === id) await importMedia(id, mo.media);
    if (po && Number.isInteger(po.rev) && /^[a-f0-9]{16}$/.test(po.tok || '')) seenSet({ rev: po.rev, tok: po.tok, at: +po.at || 0, med: seenGet().med });   // version du cloud connue : la synchronisation automatique ne la reprendra pas une seconde fois
    setPending(id, false); renderDesk(); applyWp(); renderPinned(); NOTES_DRAW(); if (VP.w && VP.render) VP.render(); t.close();
    toast((from ? tr(mainFail ? 'Cloud principal injoignable : récupéré depuis la copie de secours ({0}).' : 'Dossier principal vide : récupéré depuis la copie de secours ({0}).').replace('{0}', from) + ' ' : '') + tr('Récupéré : {0} raccourci(s), {1} autre(s) élément(s) (post-it, playlist, clouds, réglages…), miniatures et PDF du tutoriel. Les sauvegardes peuvent reprendre.').replace('{0}', n).replace('{1}', m), 9000); return true;
  } catch (e) { t.close(); toast(tr('Récupération impossible : {0}').replace('{0}', e.message || e), 7000); return false; }
}
/* Profil importé (sauvegardes suspendues) : si le cloud choisi n'a aucune sauvegarde de ce profil (dossier « sormick-cloud » absent ou sans fichier du profil),
   il n'y a rien à récupérer ni à écraser : on lève la suspension et la première sauvegarde démarre. true = c'est fait. */
async function cloudHasBackup(c, id) {   // true / false / null (impossible de savoir : le serveur n'a pas répondu comme prévu)
  try { const ls = await FS.list(c, BK_DIR), names = [bkFile(id).split('/').pop(), bkFile(id, true).split('/').pop()]; return ls.some(x => !x.dir && names.includes(x.name)); }
  catch (e) { return e && e.code === 'path' ? false : null; }
}
async function startIfEmpty() {
  const id = SESSION.user.id, c = bkConn(); if (!c || !pendingPull(id)) return false;
  if ((await cloudHasBackup(c, id)) !== false) return false;
  const tg = bkCopyTarget(c); if (tg) { try { const ls = await FS.list(tg.c, tg.dir); if (ls.some(x => !x.dir && x.name === bkFile(id).split('/').pop())) return false; } catch { /* copie absente : rien à proposer */ } }
  setPending(id, false); bkSetDirty(true);
  toast('Aucune sauvegarde de ce profil dans le cloud « ' + (c.name || hostOf(c.url)) + ' » (dossier absent ou vide) : les sauvegardes commencent.', 7000);
  await backupNow(false); return true;
}
async function offerPull() {
  if (!SESSION || !pendingPull(SESSION.user.id)) return;   // session déjà verrouillée entre-temps
  if (!bkConn()) return;   // aucun lecteur de sauvegarde dans ce profil : récupération manuelle possible plus tard
  if (await startIfEmpty()) return;
  const ok = await confirmBox('Ce profil a été importé depuis un fichier : récupérez aussi ce qui est plus récent dans votre sauvegarde (raccourcis de l’App Store, miniatures de playlist, PDF du tutoriel, et ce qui a été ajouté depuis l’export : post-it, playlist, clouds…). Votre cloud « ' + (bkConn().name || hostOf(bkConn().url)) + ' » est déjà connecté : voulez-vous les récupérer maintenant ?', 'Récupérer');
  if (ok) await pullFromCloud(); else toast('D’accord. Les sauvegardes automatiques sont suspendues tant que vous ne les avez pas récupérés : Mon compte → Sauvegarde dans mon cloud.', 8000);
}

/* Bouton « Synchroniser maintenant » de la barre des tâches : reprend d'abord ce que les autres appareils ont modifié, puis envoie ce qui n'est pas encore parti */
async function saveNowBtn() {
  if (!bkConn()) { if (BK.open) BK.open(); return toast('Choisissez d’abord le lecteur WebDAV de sauvegarde (liste ci-dessus).', 6000); }
  if (BK.running && !bkStuck()) return toast('Une sauvegarde est déjà en cours…');
  if (pendingPull(SESSION.user.id) && await startIfEmpty()) { bkStatus(); return; }
  const r = await syncDown({ manual: true });   // les messages (« déjà à jour », « mis à jour… », lecteur injoignable…) sont affichés par syncDown
  if (['applied', 'down', 'err', 'pw', 'skip'].includes(r)) { bkStatus(); return; }
  if (BK.dirty || BK.err || BK.err2 || !D.sync.last || ['local', 'ahead', 'merged', 'empty', 'busy'].includes(r)) await backupNow(false);
  bkStatus();
}
