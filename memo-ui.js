'use strict';
/* memo-ui.js — éléments d'interface de « Pense-Bête » : calendrier dans la langue choisie, choix de fichiers sur un lecteur WebDAV,
   assistant de création, écran de déverrouillage, réglages. L'application elle-même est dans memo-app.js. */

/* ===================== Langue et calendrier ===================== */
const PB_TETUM = { m: ['Janeiru', 'Fevereiru', 'Marsu', 'Abril', 'Maiu', 'Juñu', 'Jullu', 'Agostu', 'Setembru', 'Outubru', 'Novembru', 'Dezembru'], w: ['Domingu', 'Segunda', 'Tersa', 'Kuarta', 'Kinta', 'Sexta', 'Sábadu'], ws: ['Dom', 'Seg', 'Ter', 'Kua', 'Kin', 'Sex', 'Sab'] };
const pbLang = () => (typeof LANG !== 'undefined' && LANG) || 'fr';
const pbLoc = () => { const l = pbLang(); return l === 'tet' ? 'pt-PT' : l; };
const pbFmt = (o, d) => { try { return new Intl.DateTimeFormat(pbLoc() + '-u-ca-gregory', o).format(d); } catch { return new Intl.DateTimeFormat('en', o).format(d); } };
const pbNum = n => { try { return new Intl.NumberFormat(pbLoc()).format(n); } catch { return String(n); } };
const pbMonth = (y, m) => pbLang() === 'tet' ? PB_TETUM.m[m] : pbFmt({ month: 'long' }, new Date(y, m, 15));
const pbWd = (i, long) => pbLang() === 'tet' ? (long ? PB_TETUM.w : PB_TETUM.ws)[i] : pbFmt({ weekday: long ? 'long' : 'short' }, new Date(2023, 0, 1 + i));   // 1er janv. 2023 = dimanche
const pbFirstDay = () => {   // 0 = dimanche … 6 = samedi, selon la langue (réglage régional du navigateur si connu)
  try { const L = new Intl.Locale(pbLoc()), wi = L.weekInfo || (L.getWeekInfo && L.getWeekInfo()); if (wi && wi.firstDay) return wi.firstDay % 7; } catch { /* repli */ }
  return { en: 0, ja: 0, pt: 0, hi: 0, zh: 0, he: 0, ar: 6, sw: 1, tet: 1 }[pbLang()] ?? 1;
};
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const isoToday = () => iso(new Date());
const isoParse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const pbDateLong = s => { const d = isoParse(s); if (!d) return ''; return pbLang() === 'tet' ? PB_TETUM.w[d.getDay()] + ', ' + d.getDate() + ' ' + PB_TETUM.m[d.getMonth()] + ' ' + d.getFullYear() : pbFmt({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }, d); };
const pbDateShort = s => { const d = isoParse(s); if (!d) return ''; return pbLang() === 'tet' ? d.getDate() + ' ' + PB_TETUM.m[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() : pbFmt({ year: 'numeric', month: 'short', day: 'numeric' }, d); };
const pbDateTime = ts => { const d = new Date(ts); try { return new Intl.DateTimeFormat(pbLoc() + '-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' }).format(d); } catch { return d.toLocaleString(); } };
const pbAgo = ts => { const s = (Date.now() - ts) / 1000; if (s < 60) return tr('à l’instant'); try { const r = new Intl.RelativeTimeFormat(pbLoc(), { numeric: 'auto' }); if (s < 3600) return r.format(-Math.round(s / 60), 'minute'); if (s < 86400) return r.format(-Math.round(s / 3600), 'hour'); if (s < 86400 * 30) return r.format(-Math.round(s / 86400), 'day'); } catch { /* date */ } return pbDateShort(iso(new Date(ts))); };

/* Calendrier : o = { sel, onpick(iso), marks() → Map(iso → {n, k}), compact } ; renvoie un élément avec .show(iso) */
function memoCal(o) {
  let y, m, sel = o.sel || isoToday();
  const d0 = isoParse(sel) || new Date(); y = d0.getFullYear(); m = d0.getMonth();
  const head = el('div', { className: 'pb-ch' }), grid = el('div', { className: 'pb-cg', role: 'grid' }), root = el('div', { className: 'pb-cal' + (o.compact ? ' sm' : '') }, head, grid);
  const go = k => { m += k; if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; } draw(); };
  function draw() {
    const mk = (o.marks && o.marks()) || new Map(), fd = pbFirstDay(), first = new Date(y, m, 1), lead = (first.getDay() - fd + 7) % 7, dim = new Date(y, m + 1, 0).getDate(), today = isoToday();
    const msel = el('select', { 'aria-label': 'Mois', onchange: () => { m = +msel.value; draw(); } }); for (let i = 0; i < 12; i++) msel.append(el('option', { value: i, textContent: pbMonth(y, i), nt: 1, selected: i === m }));
    const ysel = el('input', { type: 'number', min: 1900, max: 2200, value: y, 'aria-label': 'Année', onchange: () => { const v = +ysel.value; if (v > 1899 && v < 2201) { y = v; draw(); } } });
    head.replaceChildren(btn('', 'back', () => go(-1), 'pb-nav', 'Mois précédent'), msel, ysel, btn('', 'fwd', () => go(1), 'pb-nav', 'Mois suivant'), btn('Aujourd’hui', '', () => { const t = new Date(); y = t.getFullYear(); m = t.getMonth(); pick(isoToday()); }, 'sm'));
    const cells = [];
    for (let i = 0; i < 7; i++) cells.push(el('div', { className: 'pb-wd', role: 'columnheader', 'aria-label': pbWd((fd + i) % 7, true), textContent: pbWd((fd + i) % 7), nt: 1 }));
    for (let i = 0; i < lead; i++) cells.push(el('div', { className: 'pb-x' }));
    for (let dd = 1; dd <= dim; dd++) {
      const k = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(dd).padStart(2, '0'), info = mk.get(k);
      cells.push(el('button', { type: 'button', role: 'gridcell', className: 'pb-d' + (k === today ? ' today' : '') + (k === sel ? ' sel' : '') + (info ? ' has' : ''), 'aria-label': pbDateLong(k) + (info ? ' — ' + (info.n || 0) + (info.k ? ' · ' + info.k : '') : ''), 'aria-selected': k === sel ? 'true' : 'false', 'data-d': k, onclick: () => pick(k),
        onkeydown: e => { const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (mv && !e.altKey) { e.preventDefault(); const t = isoParse(k); t.setDate(t.getDate() + mv); pick(iso(t), true); } else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const t = isoParse(k); t.setMonth(t.getMonth() + (e.key === 'PageDown' ? 1 : -1)); pick(iso(t), true); } } },
        el('span', { textContent: pbNum(dd), nt: 1 }), info ? el('i', { className: 'pb-dot', 'aria-hidden': 'true', textContent: info.n > 1 ? '•'.repeat(Math.min(3, info.n)) : '•', nt: 1 }) : null));
    }
    grid.replaceChildren(...cells);
  }
  function pick(k, focus) { sel = k; const t = isoParse(k); if (t.getFullYear() !== y || t.getMonth() !== m) { y = t.getFullYear(); m = t.getMonth(); } draw(); if (focus) { const b = grid.querySelector('[data-d="' + k + '"]'); if (b) b.focus(); } o.onpick && o.onpick(k); }
  draw(); root.show = k => { sel = k; const t = isoParse(k); if (t) { y = t.getFullYear(); m = t.getMonth(); } draw(); }; root.redraw = draw; root.value = () => sel;
  return root;
}
/* choisir une date dans une fenêtre (même calendrier) → 'AAAA-MM-JJ' | '' (effacée) | null (annulé) */
function memoPickDate(cur, title) {
  return new Promise(res => {
    let v = cur || isoToday();
    const cal = memoCal({ sel: v, onpick: k => { v = k; } }), done = x => { ov.remove(); res(x); };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg pb-dd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr(title || 'Choisir une date') }, el('h3', { textContent: title || 'Choisir une date' }), cal,
      el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), cur ? btn('Effacer la date', 'x', () => done('')) : null, btn('Valider', 'check', () => done(v), 'pri'))));
    document.body.append(ov); const b = ov.querySelector('.pb-d.sel') || ov.querySelector('.pb-d'); b && b.focus();
  });
}

/* ===================== Fichiers d'un lecteur WebDAV ===================== */
const PB_KIND = { image: /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i };
const pbJoin = (a, b) => (a === '/' ? '' : a.replace(/\/$/, '')) + '/' + b;
/* → File | null */
function memoDrivePick(kind) {
  return new Promise(res => {
    const conns = (MEMO.cfg && MEMO.cfg.conns) || []; if (!conns.length) { toast('Aucun lecteur WebDAV configuré.'); return res(null); }
    /* dossier de données de Pense-Bête sur le lecteur (ex. /PenseBete) : réservé au programme, jamais proposé ici. Les pièces jointes sont dans un dossier voisin (« /Pieces-jointes »).
       Si le dossier de données est masqué dans le bureau : on ne montre QUE le dossier des pièces jointes et ses fichiers (rien d’autre, impossible de remonter plus haut). */
    const rc = cc => ({ ...cc, base: '' });   // le sélecteur part de la RACINE du lecteur (les pièces jointes y sont, hors du dossier de base)
    const vdir = cc => { const v = MEMO.current && MEMO.current(), d = v && v.dir ? String(v.dir).replace(/^\/+|\/+$/g, '') : '', b = String((cc && cc.base) || '').replace(/^\/+|\/+$/g, ''); return d ? '/' + (b ? b + '/' : '') + d : ''; };
    const adir = () => MEMO.attDir ? MEMO.attDir() : '/Pieces-jointes';
    const deskHid = (cc, p) => { try { return !!(window.memoDeskHidden && memoDeskHidden(cc.id, p)); } catch { return false; } };
    const only = cc => { const vd = vdir(cc); return !!vd && deskHid(cc, vd); };
    const startPath = cc => only(cc) ? adir() : '/';
    const floor = () => startPath(c);
    let c = conns[0], path = startPath(conns[0]), items = [], busy = false;
    const list = el('div', { className: 'pb-fl', role: 'listbox', 'aria-label': tr('Fichiers') }), crumb = el('div', { className: 'mut pb-crumb' }), flt = el('input', { type: 'search', placeholder: 'Filtrer', 'aria-label': 'Filtrer', maxLength: 60 });
    const dr = el('select', { 'aria-label': 'Lecteur WebDAV' }); opts(dr, conns.map(x => [x.id, x.name])); dr.onchange = () => { c = conns.find(x => x.id === dr.value); path = startPath(c); load(); };
    const done = v => { ov.remove(); res(v); };
    async function load() {
      busy = true; list.replaceChildren(el('p', { className: 'mut', textContent: 'Chargement…' })); crumb.textContent = path;
      try { const vd = vdir(c), ad = adir(), atRoot = path.replace(/\/+$/, '') === ad; items = (await MEMO.ls(rc(c), path)).filter(f => !f.name.startsWith('.') && !deskHid(c, pbJoin(path, f.name)) && !(vd && pbJoin(path, f.name) === vd) && !(atRoot && f.dir && /^[0-9a-f]$/.test(f.name)) && !(!f.dir && MEMO.attRe && MEMO.attRe.test(f.name))); } catch (e) { items = []; list.replaceChildren(el('p', { className: 'mut', textContent: e.message })); busy = false; return; }
      busy = false; draw();
    }
    function draw() {
      const q = MEMO.strip(flt.value), re = PB_KIND[kind];
      const rows = items.filter(f => (f.dir || !re || re.test(f.name)) && (!q || MEMO.strip(f.name).includes(q))).sort((a, b) => (b.dir - a.dir) || cmpU(a.name, b.name)).slice(0, 400);
      list.replaceChildren(...(path.replace(/\/+$/, '') !== floor().replace(/\/+$/, '') && path !== '/' ? [el('button', { type: 'button', className: 'pb-fr', onclick: () => { path = path.replace(/\/[^/]+\/?$/, '') || '/'; load(); } }, ico('up', 16), el('span', { textContent: '..' }))] : []),
        ...rows.map(f => el('button', { type: 'button', className: 'pb-fr', role: 'option', onclick: () => f.dir ? (path = pbJoin(path, f.name), load()) : take(f) }, ico(f.dir ? 'folder' : 'file', 16), el('span', { className: 'grow', nt: 1, textContent: f.name }), f.dir ? null : el('small', { className: 'mut', nt: 1, textContent: fmtSize(f.size) }))),
        ...(!rows.length ? [el('p', { className: 'mut', textContent: 'Dossier vide ou aucun résultat.' })] : []));
    }
    async function take(f) {
      if (f.size > 300 * 1048576 && !await confirmBox('Ce fichier est très volumineux (plus de 300 Mo) : il sera chargé en mémoire avant d’être chiffré. Continuer ?', 'Continuer')) return;
      const t = toast('Téléchargement depuis le lecteur…', 0);
      try { const r = await MEMO.dav(rc(c), 'GET', pbJoin(path, f.name), null, {}, [], 600000), b = await r.blob(); t.close(); const file = new File([b], f.name, { type: b.type || '' }); file.pbSrc = { c, path: pbJoin(path, f.name) }; done(file); } catch (e) { t.close(); toast(e.message, 6000); }
    }
    flt.oninput = draw;
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg pb-pk', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Choisir un fichier sur un lecteur WebDAV') },
      el('h3', { textContent: 'Choisir un fichier sur un lecteur WebDAV' }), conns.length > 1 ? el('label', { className: 'fld' }, el('span', { textContent: 'Lecteur' }), dr) : null, crumb, flt, list, el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)))));
    document.body.append(ov); load(); void busy;
  });
}
/* après une jointure réussie : le fichier pris dans la boîte de dépôt du lecteur est déplacé dans le dossier masqué « Pieces-jointes » du dossier de base */
async function memoArchivePicked(f) {
  const s = f && f.pbSrc; if (!s) return; f.pbSrc = null;
  try { const to = await MEMO.archiveSrc(s); if (to) toast(tr('Fichier joint ; l’original a été déplacé dans « {0} ».').replace('{0}', to), 6000); }
  catch (e) { toast(tr('Fichier joint, mais non déplacé : {0}').replace('{0}', e.message), 7000); }
}
function memoPickFiles(accept, multi) {
  return new Promise(res => {
    const i = el('input', { type: 'file', multiple: !!multi, accept: accept || '', hidden: true }); document.body.append(i);
    i.onchange = () => { const f = [...i.files]; i.remove(); res(f); }; i.addEventListener('cancel', () => { i.remove(); res([]); }); i.click();
  });
}

/* ===================== Lecteurs : formulaire ===================== */
async function memoConnDialog(c0) {
  const c = c0 || { id: uid(), name: '', url: 'https://', user: '', pass: '', base: '' }; let res = null;
  const v = await dialog(c0 ? 'Modifier le lecteur' : 'Ajouter un lecteur WebDAV', [
    { k: 'name', label: 'Nom du lecteur', value: c.name, max: 40, req: true }, { k: 'url', label: 'Adresse du serveur (https://…)', value: c.url, max: 500, req: true },
    { k: 'user', label: 'Utilisateur', value: c.user, max: 200 }, { k: 'pass', label: 'Mot de passe (ou jeton)', value: c.pass, max: 500, type: 'password' }, { k: 'base', label: 'Dossier de départ (facultatif, ex. Nextcloud : remote.php/dav/files/NOM)', value: c.base || '', max: 300 },
    { k: 'rm', type: 'select', label: 'Accès au serveur', value: c.rm || 'auto', options: [['auto', tr('Automatique : direct, puis relais si le serveur refuse')], ['direct', tr('Direct, sans relais (ex. rclone, Nextcloud…)')], ['relay', tr('Toujours via le relais')]] }], 'Enregistrer',
    { note: 'Les identifiants restent chiffrés dans Pense-Bête (jamais dans le profil du bureau).', alt: 'Tester', check: x => (httpUrl(x.url.trim()) ? '' : 'Adresse invalide : https://… attendue.') });
  if (!v) return null;
  const out = { ...c, name: v.name.trim() || 'Lecteur', url: httpUrl(v.url.trim()) || c.url, user: v.user.trim(), pass: v.pass, base: v.base.trim().replace(/^\/+|\/+$/g, ''), rm: v.rm === 'direct' || v.rm === 'relay' ? v.rm : 'auto' };
  if (out.rm !== 'auto') delete out.relay; else if (c.rm && c.rm !== 'auto') delete out.relay;
  if (v.alt) { const t = toast('Test du lecteur…', 0), r = await MEMO.testConn(out, (MEMO.cfg && MEMO.cfg.relay) || memoWiz.relay); t.close(); toast(r.ok ? tr('Ce lecteur répond : les identifiants sont acceptés.') : r.msg, 7000); if (r.ok && r.relay) out.relay = true; return memoConnDialogAgain(out, c0); }
  res = out; return res;
}
const memoConnDialogAgain = (out, c0) => memoConnDialog({ ...out, id: out.id, _t: 1 }).then(r => r || (c0 ? null : null));
/* réglage du relais (Cloudflare Worker) : nécessaire quand un serveur WebDAV refuse l’accès depuis un site web (CORS), comme sur le bureau */
async function memoProbeRelay(url, tok) {
  if (!okRelayUrl(url.replace(/\/+$/, ''))) return { ok: false, msg: 'Adresse du relais invalide : elle doit commencer par https://' };
  url = url.replace(/\/+$/, '');
  const call = t => fetch(url + '/?ping=1', { headers: t ? { 'X-Relay-Token': t } : {}, credentials: 'omit', referrerPolicy: 'no-referrer' });
  let r; try { r = await call(tok); } catch { return { ok: false, msg: 'Relais injoignable : vérifiez l’adresse du Worker (https://…workers.dev) et qu’il est déployé.' }; }
  const k = r.headers.get('X-Relay-Error');
  if (k === 'origin') return { ok: false, msg: 'Le relais refuse ce site (' + location.origin + ') : ajoutez-le dans « const SITE » du code du Worker.' };
  if (k === 'token') return { ok: false, msg: tok ? 'Jeton refusé : il doit être identique au secret RELAY_TOKEN défini dans Cloudflare.' : 'Ce relais exige un jeton : saisissez-le.' };
  if (!r.headers.get('X-Relay-Ok')) return { ok: false, msg: 'Ce Worker répond mais n’est pas à jour : collez la dernière version de worker.js dans Cloudflare puis « Deploy ».' };
  return { ok: true, msg: 'Relais joignable : il sera utilisé automatiquement pour les lecteurs qui refusent l’accès direct.' };
}
function memoRelayBox(relay, onchange, open) {
  const u = el('input', { placeholder: 'https://… adresse du relais', 'aria-label': 'Adresse du relais', maxLength: 300, value: relay.url || '', oninput: e => { relay.url = e.target.value.trim(); if (onchange) onchange(relay); }, onchange: () => { if (onchange) onchange(relay); } });
  const t = el('input', { type: 'password', placeholder: 'Jeton du relais (si besoin)', 'aria-label': 'Jeton du relais', maxLength: 300, value: relay.tok || '', oninput: e => { relay.tok = e.target.value; if (onchange) onchange(relay); }, onchange: () => { if (onchange) onchange(relay); } });
  const imp = typeof app !== 'undefined' ? null : null;
  const d = el('details', open ? { className: 'pb-rl', open: true } : { className: 'pb-rl' }, el('summary', { textContent: 'Relais (si un serveur refuse l’accès depuis un site web)' }),
    el('p', { className: 'mut', textContent: 'Certains lecteurs WebDAV n’autorisent pas l’accès direct depuis un site web (CORS). Le relais Cloudflare, le même que pour le bureau, transmet alors les requêtes ; elles restent chiffrées de bout en bout par Pense-Bête.' }), u, t,
    btn('Tester le relais', 'check', async () => { const r = await memoProbeRelay(u.value.trim(), t.value); toast(r.msg, 8000); }, 'sm'));
  d.sync = () => { u.value = relay.url || ''; t.value = relay.tok || ''; };
  return d;
}
/* choix du dossier ou sous-dossier où seront rangées les données chiffrées (même chemin sur les deux lecteurs) → chemin relatif ('' = racine) | null */
function memoFolderPick(c, relay) {
  return new Promise(res => {
    let path = '';
    const crumb = el('div', { className: 'mut pb-crumb', nt: 1 }), list = el('div', { className: 'pb-fl', role: 'listbox', 'aria-label': tr('Dossiers') });
    const done = v => { ov.remove(); res(v); };
    async function load() {
      crumb.textContent = '/' + path; list.replaceChildren(el('p', { className: 'mut', textContent: 'Chargement…' }));
      let dirs = []; try { dirs = await MEMO.browseDirs(c, '/' + path, relay); } catch (e) { list.replaceChildren(el('p', { className: 'mut', textContent: e.message })); return; }
      list.replaceChildren(...(path ? [el('button', { type: 'button', className: 'pb-fr', onclick: () => { path = path.replace(/\/?[^/]+$/, ''); load(); } }, ico('up', 16), el('span', { textContent: '..' }))] : []),
        ...dirs.slice(0, 500).map(n => el('button', { type: 'button', className: 'pb-fr', role: 'option', onclick: () => { path = path ? path + '/' + n : n; load(); } }, ico('folder', 16), el('span', { nt: 1, textContent: n }))),
        ...(!dirs.length ? [el('p', { className: 'mut', textContent: 'Aucun sous-dossier ici. Vous pouvez en créer un ou choisir ce dossier.' })] : []));
    }
    const mk = async () => {
      const v = await dialog('Nouveau dossier', [{ k: 'n', label: 'Nom du dossier', max: 60, req: true }], 'Créer'); if (!v) return;
      const n = v.n.trim(); if (!n || /[\\/:*?"<>|]/.test(n) || n.startsWith('.')) return toast('Nom de dossier invalide.', 4000);
      const t = toast('Création du dossier…', 0); try { await MEMO.makeDir(c, path ? path + '/' + n : n, relay); path = path ? path + '/' + n : n; t.close(); load(); } catch (e) { t.close(); toast(e.message, 6000); }
    };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg pb-pk', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Choisir un dossier') },
      el('h3', { textContent: 'Choisir un dossier sur le lecteur' }), el('p', { className: 'mut', textContent: 'Pense-Bête créera son propre sous-dossier « PenseBete » à l’intérieur, avec le même chemin sur le lecteur de secours.' }), crumb, list,
      el('div', { className: 'row end' }, btn('Garder le dossier par défaut', '', () => done(null)), btn('Nouveau dossier…', 'newf', mk), btn('Choisir ce dossier', 'check', () => done(path), 'pri'))));
    document.body.append(ov); load();
  });
}

/* fichier de liaison .PB : choisi sur l’appareil, lu et déchiffré sans jamais afficher son contenu (ni le code) */
function memoPickFile() {
  return new Promise(res => { const i = el('input', { type: 'file', style: 'display:none' }); let ok = false; i.onchange = () => { ok = true; res(i.files[0] || null); i.remove(); }; addEventListener('focus', () => setTimeout(() => { if (!ok) { res(null); i.remove(); } }, 600), { once: true }); document.body.append(i); i.click(); });
}
async function memoReadLinkFile() {
  const f = await memoPickFile(); if (!f) return null;
  if (f.size > 200000) throw new Error('Ce fichier n’est pas un fichier de liaison Pense-Bête (.PB).');
  const buf = await f.arrayBuffer(), inf = MEMO.linkFileInfo(buf); if (!inf) throw new Error('Ce fichier n’est pas un fichier de liaison Pense-Bête (.PB).');
  let pw = ''; if (inf.pw) { const v = await dialog('Fichier de liaison protégé', [{ k: 'p', label: 'Mot de passe du fichier .PB', type: 'password', req: true, max: 300 }], 'Ouvrir'); if (!v) return null; pw = v.p; }
  return MEMO.parseLinkFile(buf, pw);
}
/* zone rouge : effacer tout le Pense-Bête (lecteurs + cet appareil) — mot de passe + fichier/code de liaison + mot de confirmation */
async function memoEraseDlg(app, keep) {
  let lj = keep || null; const stat = el('p', { className: 'mut', role: 'status' });
  const v = await dialog('Effacer tout mon Pense-Bête', [
    { k: 'p', label: 'Mot de passe de Pense-Bête', type: 'password', req: true, max: 300 },
    { k: 'c', label: 'ou le code de liaison (PB1.…) si vous n’avez pas de fichier .PB', type: 'textarea', rows: 2, max: 20000 },
    { k: 's', label: 'Phrase secrète du code de liaison', type: 'password', max: 300 },
    { k: 'x', label: 'Tapez « EFFACER » pour confirmer', req: true, max: 20 }],
    'Effacer définitivement', { danger: true,
      note: 'Cette action supprime TOUTES vos notes, tâches et pièces jointes sur vos lecteurs WebDAV et sur cet appareil. Elle est irréversible. Il faut votre mot de passe ET le code de liaison de ce Pense-Bête (fichier .PB chargé ou code collé).',
      extra: () => { if (lj) stat.textContent = tr('Fichier de liaison chargé (son contenu reste caché).'); return el('div', { className: 'col' }, btn('Charger le fichier de liaison (.PB)', 'upload', async () => { try { const j = await memoReadLinkFile(); if (j) { lj = j; stat.textContent = tr('Fichier de liaison chargé (son contenu reste caché).'); } } catch (e) { stat.textContent = tr(e.message); } }, 'wide'), stat); },
      check: x => String(x.x).trim().toUpperCase() !== tr('EFFACER').toUpperCase() ? 'Tapez le mot de confirmation pour continuer.' : '' });
  if (!v) return;
  try {
    if (!lj) { if (!String(v.c || '').trim()) throw new Error('Chargez le fichier de liaison (.PB) ou collez le code de liaison.'); lj = await MEMO.parseLink(v.c, v.s || ''); }
    const t = toast('Effacement en cours…', 0), r = await MEMO.eraseEverything(v.p, lj); t.close && t.close();
    app.gate();
    toast(r.fail.length ? 'Effacé sur cet appareil et sur ' + r.ok.length + ' lecteur(s) ; ÉCHEC sur : ' + r.fail.map(f => f.name).join(', ') + ' (données chiffrées encore présentes : supprimez le dossier à la main).' : 'Pense-Bête effacé partout (lecteurs et cet appareil).', 12000);
  } catch (e) { toast(e.message, 7000); setTimeout(() => memoEraseDlg(app, /^Mot de passe/.test(e.message) || /^Pense-Bête est/.test(e.message) ? lj : null), 300); }   // on repose la question : rien n’a été effacé
}
const memoFileBtn = (name, bytes) => btn('Télécharger le fichier .PB', 'download', () => { download(new Blob([bytes], { type: 'application/octet-stream' }), name || 'Pense-Bete-liaison.PB'); toast('Fichier .PB enregistré : chargez-le dans Pense-Bête sur l’autre appareil.', 6000); }, 'wide');
/* Jumelage par code QR (logique commune dans pairshare.js) : le téléphone envoie soit un code de liaison (PB1.…) + sa phrase secrète,
   soit directement un fichier .PB choisi sur le téléphone. « fin » est la même fonction que les autres options de cet écran. */
const pbB64Dec = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function memoPairDlg(fin) {
  return pairStartDlg({ ctx: 'p', onPayload: async p => {
    if (p && p.kind === 'pbcode') {
      const j = await MEMO.parseLink(p.code, p.secret || ''); return fin(j.conns, j.drives.length ? j.drives : j.conns.map(x => x.id), j.relay, j.dir, j.label);
    }
    if (p && p.kind === 'pbfile') {
      const buf = pbB64Dec(p.data), inf = MEMO.linkFileInfo(buf); if (!inf) throw new Error('Ce fichier n’est pas un fichier de liaison Pense-Bête (.PB).');
      let pw = ''; if (inf.pw) { const v = await dialog('Fichier de liaison protégé', [{ k: 'p', label: 'Mot de passe du fichier .PB', type: 'password', req: true, max: 300 }], 'Ouvrir'); if (!v) return; pw = v.p; }
      const j = await MEMO.parseLinkFile(buf, pw); return fin(j.conns, j.drives.length ? j.drives : j.conns.map(x => x.id), j.relay, j.dir, j.label);
    }
    toast('Donnée reçue du téléphone non reconnue.', 5000);
  } });
}
/* bureau → Pense-Bête autonome : un code chiffré (lecteurs + relais + jeton) à ouvrir dans la page autonome ; le profil du bureau n’est ni lu par cette page ni modifié */
async function memoTransferDlg(app) {
  const all = app.importDrives ? app.importDrives() : [], rl = app.importRelay ? app.importRelay() : null;
  if (!all.length && !rl) return toast('Aucun lecteur ni relais dans le profil du bureau.', 5000);
  const v = await dialog('Transférer vers Pense-Bête autonome', [
    ...(all.length ? [{ k: 'd', type: 'select', label: 'Lecteurs à transférer', options: [['*', tr('Tous') + ' (' + all.length + ')'], ...all.map((x, i) => [String(i), x.name])] }] : []),
    ...(rl ? [{ k: 'r', type: 'select', label: 'Relais Cloudflare et son jeton', options: [['1', tr('Transférer') + ' (' + (rl.url || '').replace(/^https:\/\//, '').slice(0, 40) + ')'], ['0', tr('Ne pas transférer')]] }] : []),
    { k: 's', label: 'Phrase secrète du code et du lien (10 caractères minimum ; laissez vide si vous n’utilisez que le fichier .PB)', type: 'password', max: 300 },
    { k: 's2', label: 'Confirmer la phrase secrète (si vous en avez saisi une)', type: 'password', max: 300 },
    { k: 'f', label: 'Mot de passe du fichier .PB (facultatif)', type: 'password', max: 300 },
    { k: 'f2', label: 'Confirmer le mot de passe du fichier .PB', type: 'password', max: 300 }],
    'Créer', { note: 'Le fichier .PB (illisible dans un bloc-notes) se charge dans Pense-Bête sans rien copier : le contenu reste caché. Le code et le lien contiennent vos adresses, identifiants WebDAV, relais et jeton, chiffrés par la phrase secrète. Le profil du bureau n’est pas modifié.',
      check: x => x.s && x.s.length < 10 ? 'Phrase secrète : 10 caractères minimum.' : x.s !== x.s2 ? 'Les deux phrases secrètes sont différentes.' : x.f !== x.f2 ? 'Les deux mots de passe du fichier sont différents.' : '' });
  if (!v) return;
  try {
    const sel = !all.length ? [] : v.d === '*' ? all : [all[+v.d]], conns = sel.map(x => ({ ...x, id: x.id || uid() }));
    const obj = { conns, drives: conns.slice(0, 2).map(c => c.id), relay: rl && v.r !== '0' ? { url: rl.url, tok: rl.tok || '' } : { url: '', tok: '' }, dir: 'PenseBete', label: '' };
    const bytes = await MEMO.packLinkFile(obj, v.f), fl = [];
    if (v.s) { const code = await MEMO.packLink(obj, v.s), link = new URL('Pense-Bete/', location.href).href + '#pb=' + code; fl.push({ k: 'l', label: 'Lien à ouvrir sur l’appareil (puis saisir la phrase secrète)', type: 'textarea', value: link, rows: 3, max: 60000, copy: true }, { k: 'c', label: 'ou le code à coller dans l’assistant', type: 'textarea', value: code, rows: 3, max: 60000, copy: true }); }
    await dialog('Transfert vers Pense-Bête autonome', fl, 'Fermer', { note: 'Gardez le mot de passe et la phrase secrète pour vous. Sans mot de passe de fichier, le .PB est illisible à l’œil mais pas secret : traitez-le comme une clé et supprimez-le après usage.', extra: () => memoFileBtn('Pense-Bete-transfert.PB', bytes) });
  } catch (e) { toast(e.message, 6000); }
}
const memoWiz = { relay: { url: '', tok: '' } };

/* ===================== Écran d'accueil : créer / rejoindre / déverrouiller ===================== */
function memoGate(app) {
  const root = app.root; root.replaceChildren();
  const st = MEMO.status();
  const card = (...k) => { const c = el('div', { className: 'pb-gate' }, el('div', { className: 'pb-logo' }, el('span', { className: 'pb-lg', textContent: '📝' }), el('h1', { textContent: 'Pense-Bête' }), el('p', { className: 'mut', textContent: 'Notes, tâches et calendrier chiffrés dans vos lecteurs WebDAV' })), ...k); root.replaceChildren(c); (c.querySelector('input,button.pri') || c).focus(); return c; };
  const err = el('p', { className: 'pb-err', role: 'alert' }), show = m => { err.textContent = m ? tr(m) : ''; };
  const langSel = app.langPicker ? app.langPicker() : null;
  if (st === 'locked') return unlock();
  if (st === 'choose') return chooser();
  return welcome();

  function chooser() {
    const vs = MEMO.vaults().sort((a, b) => cmpU(a.label, b.label));
    card(el('div', { className: 'col' }, el('h3', { textContent: 'Qui ouvre Pense-Bête ?' }),
      el('div', { className: 'pb-users' }, ...vs.map(v => el('div', { className: 'pb-u' },
        el('button', { type: 'button', className: 'pb-ub', title: v.label, 'aria-label': v.label, onclick: async () => { try { await MEMO.select(v.vid); app.gate(); } catch (e) { show(e.message); } } }, el('span', { className: 'pb-av', style: '--h:' + hue(v.label), nt: 1, textContent: ([...v.label][0] || '?').toUpperCase() }), el('span', { nt: 1, textContent: v.label })),
        el('button', { type: 'button', className: 'pb-ux', title: tr('Retirer de cet appareil') + ' : ' + v.label, 'aria-label': tr('Retirer de cet appareil') + ' ' + v.label, onclick: async () => { if (await confirmBox('Retirer cet utilisateur de cet appareil ? Ses données restent intactes sur les lecteurs WebDAV (« Retrouver mon Pense-Bête » les rouvre).', 'Retirer', true)) { await MEMO.removeVault(v.vid); app.gate(); } } }, ico('x', 12))))),
      err, btn('Ajouter un utilisateur', 'plus', () => welcome(true), 'wide'), app.openOutside ? btn('Ouvrir Pense-Bête autonome (nouvel onglet)', 'external', () => app.openOutside(), 'wide') : null, app.importDrives ? btn('Transférer mes lecteurs et le relais vers Pense-Bête autonome…', 'link', () => memoTransferDlg(app), 'wide') : null, langSel));
  }

  function welcome(back) {
    if (app.startCode) return wizard();   // lien de transfert ouvert depuis le bureau : assistant de création, code déjà prêt
    card(el('div', { className: 'col' }, btn('Créer mon Pense-Bête', 'plus', () => wizard(), 'wide pri'), app.openOutside ? btn('Ouvrir Pense-Bête autonome (nouvel onglet)', 'external', () => app.openOutside(), 'wide', 'Ouvrir la page /Pense-Bete/ : si cet appareil est de confiance, vous y entrez avec votre mot de passe ou votre clé d’accès, sans rien retrouver') : null, btn('Retrouver mon Pense-Bête (autre appareil)', 'cloud', () => join(), 'wide'), app.importDrives ? btn('Transférer mes lecteurs et le relais vers Pense-Bête autonome…', 'link', () => memoTransferDlg(app), 'wide') : null, back ? btn('Retour', 'back', () => app.gate(), 'lnk') : null,
      el('p', { className: 'mut', textContent: 'Rien n’est lisible sur vos lecteurs WebDAV : tout est chiffré ici, dans votre navigateur, avec une clé que vous seul pouvez ouvrir (mot de passe ou clé d’accès).' }), langSel, app.pwaBtn ? app.pwaBtn() : null));
  }
  function unlock() {
    const pw = el('input', { type: 'password', placeholder: 'Mot de passe', 'aria-label': 'Mot de passe', autocomplete: 'off', name: 'pb-' + Math.random().toString(36).slice(2, 8), autocapitalize: 'off', autocorrect: 'off', spellcheck: false, maxLength: 300, onkeydown: e => { if (e.key === 'Enter') go(); } });   // pas de remplissage automatique : le gestionnaire de mots de passe proposerait celui du bureau (même site), qui n'est pas celui de Pense-Bête
    for (const k of ['data-lpignore', 'data-1p-ignore', 'data-bwignore']) pw.setAttribute(k, 'true');
    const eye = btn('Afficher le mot de passe saisi', 'search', () => { const on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; eye.querySelector('span') && (eye.querySelector('span').textContent = tr(on ? 'Masquer le mot de passe' : 'Afficher le mot de passe saisi')); pw.focus(); }, 'lnk sm', 'Pour vérifier ce qui est réellement saisi (utile sur mobile après un copier-coller)');
    const busy = on => { for (const b of c.querySelectorAll('button')) b.disabled = on; }, run = async f => { show(''); busy(true); try { await f(); app.opened(); } catch (e) { show(e.message); if (/^Mot de passe incorrect/.test(e.message)) help.hidden = false; busy(false); pw.focus(); } };
    const go = () => pw.value && run(() => MEMO.unlockPw(pw.value));
    /* mot de passe changé sur un autre appareil : cet appareil garde l'ancien en-tête ; on le met à jour avec les lecteurs d'un fichier ou code de liaison */
    const refresh = j => { if (!j) return; run(async () => {
      if (!(await MEMO.refreshHeader(j))) throw new Error('Rien de plus récent sur ces lecteurs : le mot de passe est vraiment incorrect (ou ce fichier est celui d’un autre Pense-Bête).');
      if (!pw.value) throw new Error('Mise à jour faite : saisissez maintenant votre mot de passe.');
      await MEMO.unlockPw(pw.value);
    }); };
    const help = el('div', { className: 'col', hidden: true },
      el('p', { className: 'mut', textContent: 'Mot de passe changé sur un autre appareil ? Celui-ci garde l’ancien en mémoire : saisissez l’ancien une seule fois (le nouveau fonctionnera ensuite), ou actualisez avec votre fichier ou code de liaison.' }),
      btn('Actualiser avec un fichier de liaison (.PB)', 'upload', async () => { try { refresh(await memoReadLinkFile()); } catch (e) { show(e.message); } }, 'wide'),
      btn('Actualiser avec un code de liaison', 'copy', async () => { const v = await dialog('Code de liaison', [{ k: 'c', label: 'Code (PB1.…)', type: 'textarea', rows: 3, req: true, max: 60000 }, { k: 's', label: 'Phrase secrète du code', type: 'password', max: 300 }], 'Actualiser'); if (!v) return; try { refresh(await MEMO.parseLink(v.c, v.s || '')); } catch (e) { show(e.message); } }, 'wide'));
    const mkPk = () => {   // crée une clé d’accès pour cet appareil : mot de passe saisi, puis l’appareil demande l’empreinte, le visage ou le code
      if (!pw.value) { show('Saisissez d’abord votre mot de passe, puis cliquez de nouveau sur ce bouton : votre appareil créera la clé d’accès.'); pw.focus(); return; }
      run(async () => { await MEMO.unlockPw(pw.value); try { await MEMO.addPasskey(tr('Cet appareil')); toast('Clé d’accès créée : à la prochaine connexion, un seul geste suffira.', 5000); } catch (e) { toast(e.message, 7000); } });
    };
    const hasPk = (MEMO.passkeys() || []).length && MEMO.pkOk();
    const who = MEMO.current();
    const c = card(el('div', { className: 'col' }, MEMO.trace() === 'trust' ? el('p', { className: 'pb-trust', textContent: '✔ Appareil de confiance : votre mot de passe ou votre clé d’accès suffit.' }) : null, who ? el('div', { className: 'pb-who' }, el('span', { className: 'pb-av', style: '--h:' + hue(who.label), nt: 1, textContent: ([...who.label][0] || '?').toUpperCase() }), el('b', { nt: 1, textContent: who.label })) : null, pw, eye, err, help, btn('Déverrouiller', 'lock', go, 'wide pri'), hasPk ? btn('Se connecter avec une clé d’accès (empreinte, visage, code…)', 'key', () => run(() => MEMO.unlockPasskey()), 'wide pri') : null,
      MEMO.pkOk() ? btn(hasPk ? 'Ajouter une clé d’accès pour cet appareil (mot de passe requis)' : 'Créer une clé d’accès pour cet appareil (mot de passe requis)', 'key', mkPk, 'wide', 'Saisissez votre mot de passe puis cliquez ici : la prochaine fois, empreinte, visage ou code suffiront') : el('p', { className: 'mut', textContent: 'Clés d’accès indisponibles ici (il faut un navigateur récent et une adresse https).' }),
      app.openOutside ? btn('Ouvrir Pense-Bête autonome (nouvel onglet)', 'external', () => app.openOutside(), 'wide', 'Ouvrir la page /Pense-Bete/ : si cet appareil est de confiance, vous y entrez avec votre mot de passe ou votre clé d’accès, sans rien retrouver') : null,
      btn('J’ai perdu mon mot de passe : clé de récupération', 'help', async () => { const v = await dialog('Clé de récupération', [{ k: 'k', label: 'Clé de récupération (XXXX-XXXX-…)', max: 80, req: true }], 'Ouvrir'); if (v) run(() => MEMO.unlockRecovery(v.k)); }, 'lnk'),
      btn('Changer d’utilisateur', 'user', () => { MEMO.deselect(); app.gate(); }, 'lnk'), langSel, app.pwaBtn ? app.pwaBtn() : null));
    pw.focus();
  }
  /* ----- rejoindre un coffre existant (autre appareil) ----- */
  function join() {
    let conns = [], code = '';
    const codeIn = el('textarea', { rows: 3, placeholder: 'Collez ici le code de liaison (PB1.…)', 'aria-label': 'Code de liaison', maxLength: 20000 }), sec = el('input', { type: 'password', placeholder: 'Phrase secrète du code', 'aria-label': 'Phrase secrète du code', maxLength: 300 }), list = el('div', { className: 'col' });
    const draw = () => list.replaceChildren(...conns.map(c => el('div', { className: 'pb-conn' }, ico('cloud', 16), el('span', { className: 'grow', nt: 1, textContent: c.name + ' — ' + new URL(c.url).hostname }), btn('', 'edit', async () => { const n = await memoConnDialog(c); if (n) { conns[conns.indexOf(c)] = n; draw(); } }, 'sm', 'Modifier'), btn('', 'trash', () => { conns = conns.filter(x => x !== c); draw(); }, 'sm dng', 'Retirer'))));
    const relay = { url: '', tok: '' }, lab = el('input', { placeholder: 'Nom de cet utilisateur (ex. Anna)', 'aria-label': 'Nom de l’utilisateur', maxLength: 40 }), dir = el('input', { value: 'PenseBete', 'aria-label': 'Dossier de ce Pense-Bête sur les lecteurs', maxLength: 60 });
    const fin = async (cn, dr, rl, d2, l2) => { show(''); try { await MEMO.join({ conns: cn, drives: dr, relay: rl, dir: (d2 || dir.value).trim(), label: (l2 || lab.value).trim() || 'Pense-Bête' }); app.gate(); } catch (e) { show(e.message); } };
    card(el('div', { className: 'col' }, el('h3', { textContent: 'Retrouver mon Pense-Bête' }), el('p', { className: 'mut', textContent: 'Collez le code de liaison créé dans Réglages → Appareils, ou saisissez vous-même l’un de vos lecteurs WebDAV (un seul suffit). Le mot de passe de Pense-Bête sera demandé ensuite.' }),
      btn('Charger un fichier de liaison (.PB)', 'upload', async () => { try { const j = await memoReadLinkFile(); if (j) await fin(j.conns, j.drives.length ? j.drives : j.conns.map(x => x.id), j.relay, j.dir, j.label || lab.value); } catch (e) { show(e.message); } }, 'pri wide'), el('p', { className: 'mut', textContent: 'Le fichier est lu sans afficher son contenu : aucun code à copier.' }),
      btn('Jumeler avec mon téléphone (QR)', 'phone', () => memoPairDlg(fin), 'wide', 'Sur votre téléphone, où est déjà configuré ce Pense-Bête : scannez le code pour envoyer son code de liaison ou son fichier .PB à cet appareil'), el('p', { className: 'mut', textContent: 'Votre téléphone doit déjà avoir accès à ce Pense-Bête (code ou fichier .PB).' }),
      el('b', { textContent: 'Ou un code de liaison' }), codeIn, sec, btn('Utiliser ce code', 'check', async () => { try { const j = await MEMO.parseLink(codeIn.value, sec.value); await fin(j.conns, j.drives.length ? j.drives : j.conns.map(x => x.id), j.relay, j.dir, j.label || lab.value); } catch (e) { show(e.message); } }, 'pri wide'),
      el('hr'), el('b', { textContent: 'Ou saisir un lecteur' }), lab, el('label', { className: 'fld' }, el('span', { textContent: 'Dossier de ce Pense-Bête sur les lecteurs (défaut : PenseBete)' }), dir), list, btn('Ajouter un lecteur WebDAV', 'plus', async () => { const n = await memoConnDialog(null); if (n) { conns.push(n); draw(); } }, 'wide'),
      memoRelayBox(relay, r => { memoWiz.relay = r; }),
      err, btn('Continuer avec ces lecteurs', 'fwd', () => conns.length ? fin(conns, conns.map(x => x.id), relay) : show('Ajoutez un lecteur ou collez un code.'), 'wide pri'), btn('Retour', 'back', () => (MEMO.vaults().length ? app.gate() : welcome()), 'lnk')));
  }
  /* ----- création : lecteurs → mot de passe → clé de récupération ----- */
  function wizard() {
    const W = { conns: [], d1: '', d2: '', relay: { url: '', tok: '' } }; memoWiz.relay = W.relay;
    const list = el('div', { className: 'col' }), s1 = el('select', { 'aria-label': 'Lecteur principal' }), s2 = el('select', { 'aria-label': 'Lecteur de secours' });
    const redraw = () => {
      list.replaceChildren(...W.conns.map(c => el('div', { className: 'pb-conn' }, ico('cloud', 16), el('span', { className: 'grow', nt: 1, textContent: c.name + ' — ' + new URL(c.url).hostname }), btn('', 'edit', async () => { const n = await memoConnDialog(c); if (n) { W.conns[W.conns.indexOf(c)] = n; redraw(); } }, 'sm', 'Modifier'), btn('', 'trash', () => { W.conns = W.conns.filter(x => x !== c); redraw(); }, 'sm dng', 'Retirer'))));
      opts(s1, W.conns.map(c => [c.id, c.name])); opts(s2, [['', 'Aucun (un seul lecteur)'], ...W.conns.map(c => [c.id, c.name])]);
      if (!W.conns.some(c => c.id === W.d1)) W.d1 = (W.conns[0] || {}).id || ''; if (W.d2 === W.d1 || !W.conns.some(c => c.id === W.d2)) W.d2 = (W.conns.find(c => c.id !== W.d1) || {}).id || '';
      s1.value = W.d1; s2.value = W.d2;
    };
    s1.onchange = () => { W.d1 = s1.value; if (W.d2 === W.d1) W.d2 = ''; redraw(); }; s2.onchange = () => { W.d2 = s2.value; };
    const applyLink = j => { for (const x of j.conns) if (!W.conns.some(c => c.url === x.url && c.user === x.user && (c.base || '') === (x.base || ''))) W.conns.push({ ...x, id: x.id || uid() }); if (j.relay && j.relay.url) { Object.assign(W.relay, j.relay); document.querySelectorAll('.pb-rl').forEach(d => d.sync && d.sync()); } const ids = W.conns.map(c => c.id); if (!W.d1 || !ids.includes(W.d1)) W.d1 = ids[0] || ''; if (j.drives && j.drives[1] && ids.includes(j.drives[1]) && !W.d2) W.d2 = j.drives[1]; redraw(); toast('Lecteurs et relais importés.', 4000); };
    const fromCode = async pre => { const v = await dialog('Code de transfert du bureau', [{ k: 'c', label: 'Code (PB1.…)', type: 'textarea', value: pre || '', rows: 3, req: true, max: 60000 }, { k: 's', label: 'Phrase secrète du code', type: 'password', req: true, max: 300 }], 'Utiliser ce code'); if (!v) return; try { applyLink(await MEMO.parseLink(v.c, v.s)); } catch (e) { toast(e.message, 6000); } };
    const imp = app.importDrives ? btn('Importer mes lecteurs du bureau', 'cloud', async () => { const all = app.importDrives(); if (!all.length) return toast('Aucun lecteur dans le profil du bureau.'); const names = all.map(x => x.name); const v = await dialog('Importer des lecteurs', [{ k: 'i', label: 'Lecteurs à copier dans Pense-Bête', type: 'select', options: [['*', 'Tous']].concat(all.map((x, i) => [String(i), names[i]])) }], 'Importer', { note: 'Les adresses et identifiants sont copiés dans Pense-Bête (chiffrés par son mot de passe). Le profil du bureau n’est pas modifié.' }); if (!v) return; for (const x of v.i === '*' ? all : [all[+v.i]]) if (!W.conns.some(c => c.url === x.url && c.user === x.user && (c.base || '') === (x.base || ''))) W.conns.push({ ...x, id: uid() }); const r = app.importRelay && app.importRelay(); if (r && r.url && !W.relay.url) Object.assign(W.relay, r); redraw(); }) : null;
    const step1 = () => {
      redraw();
      card(el('div', { className: 'col' }, el('h3', { textContent: '1 / 3 — Vos lecteurs WebDAV' }), el('p', { className: 'mut', textContent: 'Pense-Bête garde chaque donnée dans deux lecteurs différents (recommandé) : si l’un tombe en panne, l’autre continue ; au retour du premier, il récupère tout. Un seul lecteur fonctionne aussi.' }),
        list, btn('Ajouter un lecteur WebDAV', 'plus', async () => { const n = await memoConnDialog(null); if (n) { W.conns.push(n); redraw(); } }, 'wide'), imp, btn('J’ai un code de transfert (depuis le bureau)', 'link', () => fromCode(''), 'wide'), btn('Charger un fichier de liaison (.PB)', 'upload', async () => { try { const j = await memoReadLinkFile(); if (j) applyLink(j); } catch (e) { toast(e.message, 6000); } }, 'wide'),
        el('label', { className: 'fld' }, el('span', { textContent: 'Lecteur principal' }), s1), el('label', { className: 'fld' }, el('span', { textContent: 'Lecteur de secours (copie automatique)' }), s2),
        memoRelayBox(W.relay, null, true),
        err, btn('Continuer', 'fwd', async () => { if (!W.d1) return show('Ajoutez au moins un lecteur WebDAV.'); const t = toast('Test des lecteurs…', 0); const bad = []; for (const id of [W.d1, W.d2].filter(Boolean)) { const c = W.conns.find(x => x.id === id), r = await MEMO.testConn(c, W.relay); if (!r.ok) bad.push(c.name + ' : ' + r.msg); else if (r.relay) c.relay = true; } t.close(); if (bad.length && !(await confirmBox(bad.join('\n') + '\n\n' + tr('Continuer quand même ? (un lecteur en panne sera rattrapé à son retour)'), 'Continuer'))) return; show(''); step2(); }, 'wide pri'), btn('Retour', 'back', () => (MEMO.vaults().length ? app.gate() : welcome()), 'lnk')));
    };
    const step2 = () => {
      const p1 = el('input', { type: 'password', placeholder: 'Mot de passe (10 caractères minimum)', 'aria-label': 'Mot de passe', autocomplete: 'new-password', maxLength: 300 }), p2 = el('input', { type: 'password', placeholder: 'Confirmer le mot de passe', 'aria-label': 'Confirmer le mot de passe', autocomplete: 'new-password', maxLength: 300 });
      const lab = el('input', { placeholder: 'Nom de l’utilisateur (ex. Anna)', 'aria-label': 'Nom de l’utilisateur', maxLength: 40, value: W.label || '' }), dir = el('input', { 'aria-label': 'Dossier sur les lecteurs', maxLength: 200, value: W.dir || '', placeholder: MEMO.defDir('') });
      lab.oninput = () => { if (!dir.dataset.t) dir.value = MEMO.vaults().length || lab.value ? MEMO.defDir(lab.value) : 'PenseBete'; }; dir.oninput = () => { dir.dataset.t = '1'; };
      if (!dir.value) dir.value = MEMO.defDir(lab.value);
      let chooseDir = null;
      const tr1 = el('select', { 'aria-label': 'Traces sur cet appareil' }); opts(tr1, [['wipe', 'Effacer les données de cet appareil à la fermeture (recommandé)'], ['keep', 'Garder une copie chiffrée (plus rapide, utile hors ligne)'], ['trust', 'Appareil de confiance : copie chiffrée gardée, mot de passe ou clé d’accès seulement (appareil à vous uniquement)'], ['none', 'Ne rien garder : tout effacer, même les réglages']]); tr1.value = MEMO.trace();
      const go = async () => {
        if (!lab.value.trim()) return show('Indiquez le nom de l’utilisateur.'); W.label = lab.value.trim(); W.dir = dir.value.trim();
        if (p1.value.length < 10) return show('Mot de passe : 10 caractères minimum.'); if (p1.value !== p2.value) return show('Les deux mots de passe sont différents.');
        MEMO.setTrace(tr1.value); show(''); const t = toast('Création du coffre chiffré…', 0);
        try { const rk = await MEMO.create({ pw: p1.value, conns: W.conns, drives: [W.d1, W.d2].filter(Boolean), relay: W.relay, label: W.label, dir: W.dir }); t.close(); step3(rk); } catch (e) { t.close(); show(e.message); }
      };
      chooseDir = btn('Choisir un dossier sur le lecteur…', 'folder', async () => { const c = W.conns.find(x => x.id === W.d1); if (!c) return toast('Choisissez d’abord un lecteur.'); const p = await memoFolderPick(c, W.relay); if (p == null) return; dir.value = (p ? p + '/' : '') + 'PenseBete'; dir.dataset.t = '1'; });
      card(el('div', { className: 'col' }, el('h3', { textContent: '2 / 3 — Protéger Pense-Bête' }), el('p', { className: 'mut', textContent: 'Ce mot de passe est propre à Pense-Bête (il n’a aucun lien avec celui de votre profil du bureau). Sans lui, ni vous ni personne ne peut lire vos données. Vous pourrez ajouter des clés d’accès (empreinte, visage, code du téléphone) ensuite.' }),
        lab, p1, p2, el('label', { className: 'fld' }, el('span', { textContent: 'Dossier (ou sous-dossier) où ranger vos données chiffrées, sur les deux lecteurs' }), dir), chooseDir, el('label', { className: 'fld' }, el('span', { textContent: 'Sur cet appareil' }), tr1), err, btn('Créer mon Pense-Bête', 'lock', go, 'wide pri'), btn('Retour', 'back', step1, 'lnk')));
      if (!W.asked && !W.dir) { W.asked = true; setTimeout(() => chooseDir.click(), 150); }   // premier démarrage : on propose tout de suite de choisir le dossier de stockage
    };
    const step3 = rk => {
      const ok = el('input', { type: 'checkbox', 'aria-label': 'J’ai noté ma clé de récupération' }), fin = btn('Ouvrir Pense-Bête', 'check', () => app.opened(), 'wide pri'); fin.disabled = true; ok.onchange = () => { fin.disabled = !ok.checked; };
      card(el('div', { className: 'col' }, el('h3', { textContent: '3 / 3 — Clé de récupération' }), el('p', { className: 'mut', textContent: 'Si vous perdez votre mot de passe, cette clé est le SEUL moyen de rouvrir vos données. Notez-la sur papier ou dans un endroit sûr : elle ne sera plus jamais affichée.' }),
        el('pre', { className: 'pb-rk', nt: 1, textContent: rk }), el('div', { className: 'row' }, btn('Copier', 'copy', async () => { try { await navigator.clipboard.writeText(rk); toast('Copié.'); } catch { toast('Copie impossible : recopiez la clé à la main.'); } }), btn('Télécharger (.txt)', 'download', () => download(new Blob(['Pense-Bête — clé de récupération\n\n' + rk + '\n'], { type: 'text/plain' }), 'pense-bete-cle-de-recuperation.txt'))),
        el('label', { className: 'row tight' }, ok, el('span', { textContent: 'J’ai noté ma clé de récupération' })),
        MEMO.pkOk() ? btn('Ajouter une clé d’accès sur cet appareil (connexion sans mot de passe)', 'key', async function () { const v = await dialog('Nouvelle clé d’accès', [{ k: 'n', label: 'Nom de l’appareil', value: tr('Cet appareil'), max: 30 }], 'Créer', { note: 'Votre appareil va demander l’empreinte, le visage ou le code. Le mot de passe reste valable.' }); if (!v) return; try { await MEMO.addPasskey(v.n); toast('Clé d’accès ajoutée : vous pourrez vous connecter avec.'); } catch (e) { toast(e.message, 7000); } }, 'wide') : null, fin));
    };
    step1(); if (app.startCode) { const pc = app.startCode; app.startCode = ''; setTimeout(() => fromCode(pc), 50); }
  }
}

/* ===================== Réglages ===================== */
function memoSettings(app) {
  const box = el('div', { className: 'col pb-set' }), conns = () => MEMO.cfg.conns, ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') ov.remove(); } }, el('div', { className: 'dlg pb-setd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Réglages de Pense-Bête') }, el('h3', { textContent: 'Réglages de Pense-Bête' }), box, el('div', { className: 'row end' }, btn('Fermer', 'x', () => { ov.remove(); }, 'pri'))));
  const sec = (t, ...k) => el('section', { className: 'pb-sec' }, el('h4', { textContent: t }), ...k);
  const chip = d => el('span', { className: 'chip st-' + (d.state === 'ok' ? 'on' : d.state === 'down' ? 'off' : 'wait'), nt: 1, textContent: tr(d.state === 'ok' ? 'actif' : d.state === 'down' ? 'inactif' : 'à vérifier') });
  const draw = () => {
    const cfg = MEMO.cfg, drv = MEMO.drives();
    box.replaceChildren(
      sec('Utilisateur', el('p', { nt: 1, textContent: (MEMO.current() || { label: '' }).label }), el('div', { className: 'row' }, btn('Changer d’utilisateur', 'user', async () => { ov.remove(); await MEMO.lock({}); MEMO.deselect(); app.gate(); }), btn('Verrouiller', 'lock', async () => { ov.remove(); await app.lockNow(); }))),
      sec('Lecteurs WebDAV', el('p', { className: 'mut', textContent: 'Les données sont copiées sur les lecteurs cochés (deux au maximum).' }),
        ...cfg.conns.map(c => { const on = cfg.drives.includes(c.id), d = drv.find(x => x.id === c.id);
          return el('div', { className: 'pb-conn' }, el('input', { type: 'checkbox', checked: on, 'aria-label': tr('Stocker sur') + ' ' + c.name, onchange: async e => { if (e.target.checked) { if (cfg.drives.length >= 2) { e.target.checked = false; return toast('Deux lecteurs au maximum.'); } cfg.drives.push(c.id); } else { if (cfg.drives.length <= 1) { e.target.checked = true; return toast('Gardez au moins un lecteur.'); } cfg.drives = cfg.drives.filter(x => x !== c.id); } await MEMO.saveCfg(); MEMO.syncAll(); draw(); } }),
            el('span', { className: 'grow', nt: 1, textContent: c.name }), d ? chip(d) : null,
            btn('', 'edit', async () => { const n = await memoConnDialog(c); if (n) { Object.assign(c, n); await MEMO.saveCfg(); draw(); } }, 'sm', 'Modifier'), btn('', 'trash', async () => { if (cfg.drives.includes(c.id)) return toast('Décochez d’abord ce lecteur.'); if (await confirmBox('Retirer ce lecteur de Pense-Bête ? Ses fichiers ne sont pas supprimés.', 'Retirer', true)) { cfg.conns = cfg.conns.filter(x => x !== c); await MEMO.saveCfg(); draw(); } }, 'sm dng', 'Retirer'));
        }),
        el('div', { className: 'row' }, btn('Ajouter un lecteur', 'plus', async () => { const n = await memoConnDialog(null); if (n) { cfg.conns.push(n); await MEMO.saveCfg(); draw(); } }), btn('Vérifier maintenant', 'refresh', () => { MEMO.syncAll(); toast('Vérification et synchronisation lancées.'); }), app.importDrives ? btn('Importer du bureau', 'cloud', () => { const all = app.importDrives(); let n = 0; for (const x of all) if (!cfg.conns.some(c => c.url === x.url && c.user === x.user && (c.base || '') === (x.base || ''))) { cfg.conns.push({ ...x, id: uid() }); n++; } MEMO.saveCfg().then(draw); toast(n + ' lecteur(s) ajouté(s).'); }) : null),
        memoRelayBox(cfg.relay, () => MEMO.saveCfg())),
      sec('Protection', el('div', { className: 'row' }, btn('Changer le mot de passe', 'key', async () => { const v = await dialog('Changer le mot de passe', [{ k: 'o', label: 'Mot de passe actuel', type: 'password', req: true, max: 300 }, { k: 'n', label: 'Nouveau mot de passe (10 caractères minimum)', type: 'password', req: true, max: 300 }, { k: 'n2', label: 'Confirmer', type: 'password', req: true, max: 300 }], 'Changer', { check: x => x.n !== x.n2 ? 'Les deux mots de passe sont différents.' : '' }); if (!v) return; try { await MEMO.changePassword(v.o, v.n); toast('Mot de passe changé (les autres appareils le prendront en compte au prochain déverrouillage).', 6000); } catch (e) { toast(e.message, 6000); } }),
        btn('Nouvelle clé de récupération', 'help', async () => { if (!await confirmBox('L’ancienne clé de récupération ne fonctionnera plus. Continuer ?', 'Continuer')) return; const rk = await MEMO.newRecovery(); await dialog('Nouvelle clé de récupération', [], 'Fermer', { note: tr('Notez-la maintenant, elle ne sera plus affichée :') + '\n\n' + rk }); })),
        el('b', { textContent: 'Clés d’accès (passkeys)' }), ...(MEMO.passkeys().length ? MEMO.passkeys().map(k => el('div', { className: 'pb-conn' }, ico('key', 16), el('span', { className: 'grow', nt: 1, textContent: k.n + ' · ' + pbDateShort(iso(new Date(k.t))) }), btn('', 'trash', async () => { if (await confirmBox('Retirer cette clé d’accès ?', 'Retirer', true)) { await MEMO.removePasskey(k.cid); draw(); } }, 'sm dng', 'Retirer'))) : [el('p', { className: 'mut', textContent: 'Aucune clé d’accès : le mot de passe est utilisé.' })]),
        MEMO.pkOk() ? btn('Ajouter une clé d’accès sur cet appareil', 'plus', async () => { const v = await dialog('Nouvelle clé d’accès', [{ k: 'n', label: 'Nom de l’appareil', value: tr('Cet appareil'), max: 30 }], 'Créer', { note: 'Votre appareil va demander l’empreinte, le visage ou le code.' }); if (!v) return; try { await MEMO.addPasskey(v.n); toast('Clé d’accès ajoutée.'); draw(); } catch (e) { toast(e.message, 7000); } }) : el('p', { className: 'mut', textContent: 'Les clés d’accès ne sont pas disponibles ici (navigateur récent et https nécessaires).' })),
      sec('Autres appareils', el('p', { className: 'mut', textContent: 'Reliez un autre appareil sans rien copier : enregistrez un fichier .PB (illisible dans un bloc-notes) puis, sur l’autre appareil, ouvrez /Pense-Bete/ → « Retrouver mon Pense-Bête » → « Charger un fichier .PB ». Le contenu reste caché. Vous pouvez aussi créer un code à copier.' }),
        el('div', { className: 'col' },
          btn('Enregistrer un fichier de liaison (.PB)', 'download', async () => { const v = await dialog('Fichier de liaison .PB', [{ k: 'f', label: 'Mot de passe du fichier (facultatif, recommandé)', type: 'password', max: 300 }, { k: 'f2', label: 'Confirmer le mot de passe du fichier', type: 'password', max: 300 }], 'Enregistrer', { check: x => x.f !== x.f2 ? 'Les deux mots de passe du fichier sont différents.' : '', note: 'Le fichier contient vos adresses et identifiants WebDAV, chiffrés. Sans mot de passe, il est illisible à l’œil mais n’est pas secret : traitez-le comme une clé et supprimez-le après usage.' }); if (!v) return; try { download(new Blob([await MEMO.linkFile(v.f)], { type: 'application/octet-stream' }), 'Pense-Bete-liaison.PB'); toast('Fichier .PB enregistré.', 4000); } catch (e) { toast(e.message, 6000); } }, 'wide'),
          btn('Créer un code de liaison', 'link', async () => { const v = await dialog('Code de liaison', [{ k: 's', label: 'Phrase secrète du code (10 caractères minimum)', type: 'password', req: true, max: 300 }, { k: 's2', label: 'Confirmer la phrase secrète', type: 'password', req: true, max: 300 }], 'Créer le code', { check: x => x.s !== x.s2 ? 'Les deux phrases secrètes sont différentes.' : '' }); if (!v) return; try { const code = await MEMO.linkCode(v.s); await dialog('Code de liaison', [{ k: 'c', label: 'Copiez ce code', type: 'textarea', value: code, max: 30000, copy: true }], 'Fermer', { note: 'Il contient vos adresses et identifiants WebDAV : seuls ceux qui connaissent la phrase secrète peuvent l’ouvrir.' }); } catch (e) { toast(e.message, 6000); } }, 'wide'),
          app.openOutside ? btn('Ouvrir Pense-Bête hors du bureau', 'external', () => app.openOutside(), 'wide') : null)),
      sec('Traces sur cet appareil', (() => { const s = el('select', { 'aria-label': 'Traces sur cet appareil' }); opts(s, [['wipe', 'Effacer les données de cet appareil à la fermeture et au verrouillage (recommandé)'], ['keep', 'Garder une copie chiffrée (plus rapide, utile hors ligne)'], ['trust', 'Appareil de confiance : copie chiffrée gardée, mot de passe ou clé d’accès seulement (appareil à vous uniquement)'], ['none', 'Tout effacer, même les réglages (il faudra ressaisir un lecteur ou le code de liaison)']]); s.value = MEMO.trace(); s.onchange = async () => { const was = MEMO.trace(), to = s.value; if (to === 'trust' && !await confirmBox('Appareil de confiance : cet appareil garde une copie chiffrée de vos données et de vos lecteurs ; il suffit ensuite de votre mot de passe ou de votre clé d’accès. À réserver à un appareil qui est à vous seul. Si vous changez cette option plus tard, l’appareil ne sera plus de confiance et sa copie locale sera effacée.', 'Faire confiance à cet appareil')) { s.value = was; return; } const left = await MEMO.setTrace(to); toast(left ? 'Cet appareil n’est plus de confiance : sa copie locale a été effacée.' : to === 'trust' ? 'Cet appareil est maintenant de confiance.' : 'Réglage enregistré.', 5000); draw(); }; return s; })(),
        el('p', { className: 'mut', textContent: 'Pense-Bête vide sa copie locale (notes, pièces jointes, index de recherche) mais ne peut pas effacer l’historique de navigation ni le cache des fichiers du site : pour cela, utilisez une fenêtre privée. Rien n’est effacé tant que des modifications n’ont pas été envoyées à un lecteur.' }),
        btn('Effacer maintenant la copie de cet appareil', 'trash', async () => { if (!await confirmBox('Verrouiller et effacer la copie locale ? Vos données restent sur les lecteurs WebDAV.', 'Effacer', true)) return; await MEMO.lock({}); await MEMO.wipeData(true); app.gate(); }, 'dng')),
      (() => { const L = MEMO.folderLock.list(); return sec('Dossiers verrouillés', el('p', { className: 'mut', textContent: 'Clic droit sur un dossier (ou ⋯) → « Verrouiller ce dossier » : le dossier est masqué (liste, recherche, calendrier) mais Pense-Bête et le bureau continuent de l’utiliser normalement. Il réapparaît avec son mot de passe (bouton « Afficher les dossiers masqués »). Masquage dans Pense-Bête seulement ; vos données restent de toute façon chiffrées.' }), ...(L.length ? L.map(x => el('div', { className: 'pb-conn' }, el('span', { nt: 1, textContent: x.open ? '🔓' : '🔒' }), el('span', { className: 'grow', nt: x.open ? 1 : 0, textContent: x.open ? x.title : 'Dossier masqué' }), el('small', { className: 'mut', textContent: x.open ? 'Affiché' : 'Masqué' }))) : [el('p', { className: 'mut', textContent: 'Aucun dossier verrouillé.' })]), L.length && !L.every(x => x.open) ? btn('Afficher les dossiers masqués', 'key', () => app.showHidden && app.showHidden().then(() => draw())) : null, L.length ? btn('Tout masquer maintenant', 'lock', () => { MEMO.folderLock.close(''); draw(); }) : null); })(),
      (() => { const z = sec('Zone rouge', el('p', { className: 'mut', textContent: 'Effacer tout mon Pense-Bête : notes, tâches et pièces jointes sur les lecteurs et sur cet appareil. Demande le mot de passe et le code (ou fichier .PB) de liaison.' }), btn('Effacer tout mon Pense-Bête…', 'trash', () => memoEraseDlg(app), 'dng wide')); z.classList.add('pb-red'); return z; })(),
      sec('Verrouillage automatique', (() => { const s = el('select', { 'aria-label': 'Verrouillage automatique' }); opts(s, [['0', 'Jamais'], ['2', 'Après 2 minutes d’inactivité'], ['5', 'Après 5 minutes'], ['10', 'Après 10 minutes'], ['30', 'Après 30 minutes']]); s.value = String(cfg.al == null ? 10 : cfg.al); s.onchange = async () => { cfg.al = +s.value; await MEMO.saveCfg(); app.armIdle(); }; return s; })()),
      app.langPicker ? sec('Langue', app.langPicker()) : null,
      app.pwaBtn ? sec('Installation', app.pwaBtn()) : null);
  };
  document.body.append(ov); draw();
}
