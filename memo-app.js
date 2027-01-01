'use strict';
/* memo-app.js — l'application « Pense-Bête » : calendrier, notes en dossiers, tâches, recherche, éditeur.
   memoApp({ container, mode: 'page' | 'desk', importDrives, importRelay, langPicker, pwaBtn }) l'affiche dans container.
   Elle fonctionne seule (page /Pense-Bete/) ou dans une fenêtre du bureau, avec le même code et les mêmes données. */

const PB_ICONS = { calendar: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18', tasks: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11', notes: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8M8 9h2', newf: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2zM12 11v6M9 14h6', alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', sync: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16M16 16h5v5', dots: 'M12 5h.01M12 12h.01M12 19h.01', pinned: 'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z' };
const pbIcons = () => { if (typeof IC === 'object') for (const k in PB_ICONS) if (!IC[k]) IC[k] = PB_ICONS[k]; };
const PB_PRIO = [['0', 'Aucune'], ['1', 'Basse'], ['2', 'Moyenne'], ['3', 'Haute']];

function memoApp(o) {
  pbIcons();
  const root = el('div', { className: 'pb pb-' + (o.mode || 'page') }); o.container.append(root);
  const S = { view: 'cal', folder: '', day: isoToday(), tf: 'open', q: '', sort: 'mod', cur: null, open: new Set(), pane: 'list', prev: 'cal', limit: 100, tags: '', msel: new Set(), lastMsel: '' };
  const app = { root, gate, opened, lockNow, armIdle, importDrives: o.importDrives, importRelay: o.importRelay, openOutside: o.openOutside, startCode: o.startCode || '', langPicker: o.langPicker ? () => o.langPicker(() => render()) : null, pwaBtn: o.pwaBtn };
  let remT = 0, dayKey = isoToday();
  let stats = null, idleT = 0, statusT = 0, statTimer = 0, downToast = null, unsub = [], ro = null;
  const T = s => tr(s);
  const rc = (n, ...k) => n.replaceChildren(...k.filter(x => x != null && x !== false));
  const fill = (s, ...v) => v.reduce((a, x, i) => a.replace('{' + i + '}', x), tr(s));

  /* ===================== Écrans ===================== */
  function gate() { teardown(); root.className = 'pb pb-' + (o.mode || 'page') + ' pb-gated'; memoGate(app); }
  function render() { MEMO.status() === 'open' ? build() : gate(); }
  function opened() { root.classList.remove('pb-gated'); build(); }
  function newDay() { const t = isoToday(); if (t === dayKey) return; dayKey = t; stats = null; if (S.view === 'cal' && !S.day) S.day = t; draw(true); }   // minuit passé, application restée ouverte : « aujourd’hui », compteurs et listes se mettent à jour
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') newDay(); });
  function teardown() { for (const u of unsub) u(); unsub = []; if (ro) ro.disconnect(); ro = null; clearTimeout(idleT); clearInterval(remT); if (S.cur && S.cur.ed) S.cur.ed.destroy(); S.cur = null; }
  async function lockNow() {
    try { await saveCur(true); } catch { /* au mieux */ }
    await MEMO.lock(); teardown(); S.view = 'cal'; gate();
  }
  /* verrouillage automatique : uniquement après une vraie inactivité (délai des Réglages).
     Toute activité compte : clavier, souris, doigt, défilement, saisie (y compris clavier IME), dictée, dessin, et aussi
     dans les fenêtres de dialogue (réglages, formules, diagrammes, export…) qui sont hors de la zone principale. */
  let lastAct = Date.now(), idleI = 0, lastTouch = 0;
  const idleMin = () => MEMO.cfg ? (MEMO.cfg.al == null ? 10 : MEMO.cfg.al) : 0;
  const idleCheck = () => {
    const m = idleMin(); if (!m || MEMO.status() !== 'open') { clearInterval(idleI); idleI = 0; return; }
    if (S.cur && S.cur.busyDict) { lastAct = Date.now(); return; }          // dictée en cours = activité
    if (Date.now() - lastAct >= m * 60000) { clearInterval(idleI); idleI = 0; toast('Pense-Bête s’est verrouillé (inactivité).', 6000); lockNow(); }
  };
  function armIdle() { lastAct = Date.now(); if (!idleI && idleMin() && MEMO.status() === 'open') idleI = setInterval(idleCheck, Math.max(500, Math.min(10000, idleMin() * 15000))); }
  const mine = e => { const t = e.target; if (!(t instanceof Node)) return true; if (!root.closest('.win')) return true; return root.contains(t) || !!(t.closest && t.closest('.ov, .dlg, .pb-menu-pop, .pb-pk')); };   // dans le bureau : seulement cette fenêtre et ses dialogues
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'keyup', 'wheel', 'touchstart', 'touchmove', 'scroll', 'input', 'compositionstart', 'compositionupdate', 'focusin', 'click', 'dragover'])
    document.addEventListener(ev, e => { if (MEMO.status() === 'open' && mine(e)) { const n = Date.now(); if (n - lastTouch > 30000) { lastTouch = n; try { MEMO.folderLock.touch(); } catch { /* verrous */ } } lastAct = n; } }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') idleCheck(); });
  window.addEventListener('pagehide', e => { if (!e.persisted) { try { MEMO.quickWipe(); } catch { /* fermeture */ } } });

  /* ===================== Statistiques, arbre de dossiers ===================== */
  const isTodayNote = (m, today) => m.day ? m.day === today : !!m.cr && iso(new Date(m.cr)) === today;   // note datée du jour, ou écrite aujourd’hui sans date
  const curStats = () => stats || (stats = computeStats());   // « stats » est remis à zéro à chaque enregistrement : toujours passer par ici
  function computeStats() {
    const st = { folders: new Map(), kids: new Map(), notes: new Map(), open: 0, today: 0, late: 0, done: 0, trash: 0, days: new Map(), all: 0, tags: new Map(), dated: 0, deep: new Map() }, today = isoToday();
    for (const m of MEMO.cat.values()) {
      if (m.del) continue;
      if (m.t === 'f') { if (m.trash) st.trash++; else { st.folders.set(m.id, m); const a = st.kids.get(m.folder || '') || []; a.push(m); st.kids.set(m.folder || '', a); } continue; }
      if (m.t === 'm') continue;
      if (m.trash) { st.trash++; continue; }
      if (m.t === 'n') { st.all++; st.notes.set(m.folder || '', (st.notes.get(m.folder || '') || 0) + 1); if (isTodayNote(m, today)) st.today++; }
      else { if (m.done) st.done++; else { st.open++; const d = (m.due || '').slice(0, 10); if (d === today) st.today++; else if (d && d < today) st.late++; } }
      const dd = m.t === 'n' ? m.day : (m.due || '').slice(0, 10);
      if (dd) { st.dated++; const x = st.days.get(dd) || { n: 0, nn: 0, kk: 0 }; x.n++; if (m.t === 'n') x.nn++; else if (!m.done) x.kk++; st.days.set(dd, x); }
      for (const g of m.tags || []) st.tags.set(g, (st.tags.get(g) || 0) + 1);
    }
    const deep = id => { if (st.deep.has(id)) return st.deep.get(id); let n = st.notes.get(id) || 0; for (const k of st.kids.get(id) || []) n += deep(k.id); st.deep.set(id, n); return n; };
    for (const f of st.folders.values()) deep(f.id);
    for (const a of st.kids.values()) a.sort((x, y) => (x.ord || 0) - (y.ord || 0) || cmpU(x.title, y.title));
    return st;
  }
  const folderPath = id => { const out = []; let g = 0; while (id && g++ < 40) { const f = MEMO.cat.get(id); if (!f || f.del) break; out.unshift(f.title); id = f.folder; } return out; };
  const subtree = id => { const s = new Set([id]); const walk = x => { for (const k of (curStats().kids.get(x) || [])) if (!s.has(k.id)) { s.add(k.id); walk(k.id); } }; walk(id); return s; };
  const flatFolders = () => { const out = []; const walk = (p, d) => { for (const f of curStats().kids.get(p) || []) { out.push([f.id, '  '.repeat(d) + (d ? '↳ ' : '') + f.title]); walk(f.id, d + 1); } }; walk('', 0); return out; };

  /* ===================== Construction ===================== */
  let el_ = {};
  function build() {
    teardown(); root.replaceChildren(); root.className = 'pb pb-' + (o.mode || 'page');
    const q = el('input', { type: 'search', className: 'pb-q', placeholder: 'Rechercher dans toutes les notes et tâches…', 'aria-label': 'Rechercher dans toutes les notes et tâches', maxLength: 200, autocomplete: 'off', value: S.q });
    q.oninput = () => { clearTimeout(q._t); q._t = setTimeout(() => { S.q = q.value; if (S.q.trim()) { if (S.view !== 'search') S.prev = S.view; S.view = 'search'; S.limit = 100; S.pane = 'list'; } else if (S.view === 'search' && !(S.pf && S.pf.p)) S.view = S.prev || 'cal'; draw(); }, 130); };
    q.onkeydown = e => { if (e.key === 'Escape') { q.value = ''; q.oninput(); } else if (e.key === 'Enter') { const r = el_.list.querySelector('.pb-row'); if (r) r.click(); } };
    const chip = el('button', { type: 'button', className: 'pb-chip', onclick: () => memoSettings(app), title: tr('Lecteurs WebDAV'), 'aria-label': tr('Lecteurs WebDAV') });
    const menu = btn('', 'menu', () => { S.pane = S.pane === 'side' ? 'list' : 'side'; paneUpd(); }, 'pb-menu', 'Menu');
    const add = btn('', 'plus', e => addMenu(e.currentTarget), 'pb-add pri', 'Nouveau');
    const relB = btn('Refermer', 'lock', () => relock(''), 'pb-relock', 'Masquer de nouveau les dossiers verrouillés maintenant (le mot de passe sera redemandé)'); relB.hidden = true;
    const shB = btn('Afficher les dossiers masqués', 'key', () => showHidden(), 'pb-relock pb-show', 'Entrer le mot de passe pour voir les dossiers verrouillés (masqués) pendant 10 minutes'); shB.hidden = true;
    const top = el('header', { className: 'pb-top' }, menu, el('b', { className: 'pb-title', textContent: 'Pense-Bête' }), q, btn('', 'calendar', () => { if (S.view !== 'search') S.prev = S.view; S.view = 'search'; S.limit = 100; S.pane = 'list'; if (!(S.pf && S.pf.p)) S.pf = { b: 'mod', p: 'month', a: '', z: '' }; draw(); }, 'pb-ib pb-fdate', 'Filtrer par date (jour, semaine, mois, année)'), chip, add, btn('', 'sliders', () => memoSettings(app), 'pb-ib', 'Réglages'), shB, relB, btn('', 'lock', () => lockNow(), 'pb-ib', 'Verrouiller'));
    const side = el('aside', { className: 'pb-side', 'aria-label': tr('Navigation') }), list = el('section', { className: 'pb-list', 'aria-label': tr('Liste') }), edit = el('section', { className: 'pb-edit', 'aria-label': tr('Éditeur') });
    el_ = { q, chip, side, list, edit, add, relB, shB };
    const body = el('div', { className: 'pb-body' }, side, list, edit); root.append(top, body);
    ro = new ResizeObserver(() => { const w = root.clientWidth; root.dataset.w = w < 720 ? 's' : w < 1120 ? 'm' : 'l'; root.dataset.n = w < 960 || root.clientHeight < 800 ? '1' : '0'; }); ro.observe(root); root.dataset.w = root.clientWidth < 720 ? 's' : root.clientWidth < 1120 ? 'm' : 'l'; root.dataset.n = root.clientWidth < 960 || root.clientHeight < 800 ? '1' : '0';
    let rt = 0; const refreshSoon = () => { clearTimeout(rt); rt = setTimeout(() => { stats = null; draw(true); }, 250); };
    unsub.push(MEMO.on('items', e => { refreshSoon(); const c = S.cur; if (c && e && e.id === c.it.id) return; if (c && !c.dirty && !c.fresh) { const m = MEMO.cat.get(c.it.id); if (m && m.rev !== c.it.rev) openItem(c.it.id, true); } }));
    unsub.push(MEMO.on('status', statusDraw)); unsub.push(MEMO.on('drive', driveEvt)); unsub.push(MEMO.on('conflict', () => toast('Une note a été modifiée des deux côtés : les deux versions sont gardées (copie « en conflit »).', 8000)));
    unsub.push(MEMO.on('sync', e => { if (e && e.copy) { if (downToast) { downToast.close(); downToast = null; } if (el_.recov) { el_.recov = false; toast('Copie terminée : les deux lecteurs sont de nouveau identiques.', 6000); } } }));
    draw(); statusDraw(); armIdle(); editEmpty();
    lateAlert(); clearInterval(remT); remT = setInterval(() => { fireRem(); newDay(); }, 30000); setTimeout(fireRem, 2500);
    el_.side.addEventListener('contextmenu', sideCtx); el_.list.addEventListener('contextmenu', listCtx);
    if (o.start) { const st = o.start; o.start = ''; setTimeout(() => st === 'task' ? newTask({}) : newNote({}), 60); }
    document.removeEventListener('keydown', keys); document.addEventListener('keydown', keys);
  }
  /* à chaque ouverture (ou déverrouillage) : prévient des tâches en retard */
  function lateAlert() {
    const n = (stats || (stats = computeStats())).late; if (!n) return;
    toastAct(fill(n === 1 ? 'Vous avez {0} tâche en retard.' : 'Vous avez {0} tâches en retard.', pbNum(n)), tr('Voir'), () => go('tasks', { tf: 'late' }), 15000);
  }
  function keys(e) {
    if (MEMO.status() !== 'open' || !root.isConnected) return;
    const tg = e.target, typing = tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName));
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); el_.q.focus(); el_.q.select(); }
    else if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newNote({}); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.cur) { e.preventDefault(); saveCur(true).then(() => toast('Enregistré.', 1200)); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing && ['notes', 'tasks', 'trash', 'search', 'today', 'cal'].includes(S.view)) { e.preventDefault(); mselAll(); }
    else if (e.key === 'Escape' && !typing && S.msel.size) { e.preventDefault(); mselClear(); }
  }
  const paneUpd = () => { root.dataset.pane = S.pane; };

  /* ----- état des lecteurs ----- */
  let stT = 0;
  function statusDraw() { if (stT) return; stT = setTimeout(() => { stT = 0; statusDraw0(); }, 60); }
  function statusDraw0() {
    if (!el_.chip) return; const dr = MEMO.drives(), typing = !!(S.cur && S.cur.dirty);
    const sts = dr.map(d => { let k = MEMO.driveStat(d); if (typing && k === 'ok') k = 'sy'; return k; });
    const txt = (d, k) => k === 'bad' ? fill('{0} : problème — {1}', d.name, d.err || '') : k === 'sy' ? fill('{0} : enregistrement / synchronisation en cours…', d.name) : k === 'ok' ? fill('{0} : tout est enregistré', d.name) : fill('{0} : connexion…', d.name);
    const nbBad = sts.filter(k => k === 'bad').length;
    el_.chip.className = 'pb-chip ' + (nbBad ? (nbBad === sts.length ? 'bad' : 'warn') : sts.includes('sy') ? 'sy' : sts.length && sts.every(k => k === 'ok') ? 'ok' : 'wait');
    const lab = dr.map((d, i) => { const w = String(d.name || '').trim().split(/\s+/).pop() || String.fromCharCode(65 + i); return w.slice(0, 2).toUpperCase(); }), dup = new Set(lab).size < lab.length;
    const tip = dr.length ? dr.map((d, i) => txt(d, sts[i])).join('\n') : tr('Aucun lecteur WebDAV connecté');
    el_.chip.title = tip; el_.chip.setAttribute('aria-label', tip.replace(/\n/g, ' ; '));
    el_.chip.replaceChildren(...(dr.length ? dr.map((d, i) => el('span', { className: 'pb-cl i' + (i % 2) + ' ' + sts[i], nt: 1 }, ico(sts[i] === 'bad' ? 'cloudx' : sts[i] === 'sy' ? 'refresh' : 'cloud', 15), el('b', { nt: 1, textContent: dup ? String.fromCharCode(65 + i) : lab[i] }))) : [el('span', { className: 'pb-cl wait' }, ico('cloud', 15))]));
  }
  function driveEvt({ drive, was, now }) {
    if (now === 'down' && was !== 'down') {
      const others = MEMO.drives().filter(d => d !== drive && d.state !== 'down').length;
      if (downToast) downToast.close();
      downToast = toast(fill(others ? 'Le lecteur WebDAV « {0} » est inactif : vos données sont enregistrées dans l’autre lecteur.' : 'Le lecteur WebDAV « {0} » est inactif. Aucun autre lecteur disponible : vos données restent chiffrées sur cet appareil et seront envoyées dès son retour.', drive.name), 0);
      downToast.e.append(' ', el('button', { type: 'button', className: 'ta tax', title: tr('Fermer'), 'aria-label': tr('Fermer'), textContent: '×', onclick: () => { downToast && downToast.close(); downToast = null; } }));
    } else if (now === 'ok' && was === 'down') {
      if (downToast) { downToast.close(); downToast = null; }
      el_.recov = true; toast(fill('Le lecteur WebDAV « {0} » fonctionne de nouveau : il récupère les dernières mises à jour…', drive.name), 6000);
    }
  }

  /* ===================== Dessin général ===================== */
  function draw(soft) {
    if (!stats) stats = computeStats();
    drawSide(); drawList(); paneUpd(); if (el_.relB) el_.relB.hidden = !anyOpen(); if (el_.shB) el_.shB.hidden = !hiddenN(); if (!soft && S.view !== 'search') el_.q.value = S.q;
  }
  function navBtn(label, icon, on, f, count, color) { return el('button', { type: 'button', className: 'pb-nv' + (on ? ' on' : '') + (color ? ' c-' + color : ''), 'aria-current': on ? 'true' : 'false', onclick: f, title: label }, ico(icon, 16), el('span', { className: 'grow', textContent: label }), count != null ? el('small', { className: 'pb-n' + (count ? '' : ' z'), nt: 1, textContent: pbNum(count) }) : null); }
  /* dossiers verrouillés : demande du mot de passe puis ouverture (10 min sans activité) */
  async function askUnlock(root) {
    const m = MEMO.cat.get(root) || { title: '' }; const v = await dialog('Dossier verrouillé', [{ k: 'p', label: tr('Mot de passe du dossier') + ' « ' + m.title + ' »', type: 'password', req: true, max: 300 }], 'Ouvrir', { note: 'Ce dossier est masqué : entrez son mot de passe pour le voir.' });
    if (!v) return false; try { await MEMO.folderLock.open(root, v.p); toast('Dossier ouvert (il se referme après 10 minutes sans activité).', 3500); return true; } catch (e) { toast(e.message, 5000); return false; }
  }
  const lockPwDlg = (title, note, two) => dialog(title, [{ k: 'p', label: 'Mot de passe du dossier (6 caractères minimum)', type: 'password', req: true, max: 300 }, ...(two ? [{ k: 'p2', label: 'Confirmer le mot de passe', type: 'password', req: true, max: 300 }] : [])], 'Valider', { note, check: x => two && x.p !== x.p2 ? 'Les deux mots de passe sont différents.' : '' });
  function folderLockItems(id) {
    const inf = MEMO.folderLock.info(id), f = MEMO.cat.get(id); if (!f) return [];
    if (!inf.own) return [{ t: 'Verrouiller ce dossier (mot de passe)…', i: 'lock', f: async () => { if (!await ensureFolder(id)) return; const v = await lockPwDlg('Verrouiller ce dossier', 'Le dossier (avec ses notes, tâches et sous-dossiers) sera masqué : il disparaît de la liste, de la recherche et du calendrier. Pense-Bête et le bureau continuent de l’utiliser normalement. Pour le revoir, il faudra ce mot de passe. Notez-le : il ne peut pas être récupéré.', true); if (!v) return; try { await MEMO.folderLock.set(id, v.p); toast('Dossier verrouillé et masqué. Pour le revoir : « Afficher les dossiers masqués » (mot de passe).', 6000); go('notes', { folder: '' }); } catch (e) { toast(e.message, 5000); } } }];
    return [{ t: 'Refermer le verrou maintenant', i: 'lock', f: () => { MEMO.folderLock.close(id); if (S.view === 'notes' && S.folder && MEMO.folderLock.root(S.folder)) go('notes', { folder: '' }); } },
      { t: 'Changer le mot de passe du dossier…', i: 'key', f: async () => { const o = await dialog('Changer le mot de passe du dossier', [{ k: 'o', label: 'Mot de passe actuel', type: 'password', req: true, max: 300 }, { k: 'n', label: 'Nouveau mot de passe (6 caractères minimum)', type: 'password', req: true, max: 300 }, { k: 'n2', label: 'Confirmer', type: 'password', req: true, max: 300 }], 'Changer', { check: x => x.n !== x.n2 ? 'Les deux mots de passe sont différents.' : '' }); if (!o) return; try { await MEMO.folderLock.change(id, o.o, o.n); toast('Mot de passe du dossier changé.', 3000); } catch (e) { toast(e.message, 5000); } } },
      { t: 'Retirer le verrou…', i: 'x', f: async () => { const o = await dialog('Retirer le verrou', [{ k: 'p', label: 'Mot de passe du dossier', type: 'password', req: true, max: 300 }], 'Retirer le verrou', { danger: true }); if (!o) return; try { await MEMO.folderLock.remove(id, o.p); toast('Verrou retiré.', 3000); } catch (e) { toast(e.message, 5000); } } }];
  }
  const ensureFolder = async id => { const r = MEMO.folderLock.root(id); return r ? askUnlock(r) : true; };
  /* re-verrouillage en un clic : un dossier (id) ou tous les dossiers ouverts */
  function relock(id) { MEMO.folderLock.close(id || ''); if (S.view === 'notes' && S.folder && MEMO.folderLock.root(S.folder)) go('notes', { folder: '' }); else draw(true); toast(id ? 'Dossier verrouillé.' : 'Dossiers refermés.', 2500); }
  const hiddenN = () => { try { return MEMO.folderLock.hidden(); } catch { return 0; } };
  async function showHidden() {   // un seul mot de passe : affiche les dossiers masqués qui l’utilisent
    const v = await dialog('Afficher les dossiers masqués', [{ k: 'p', label: 'Mot de passe du dossier', type: 'password', req: true, max: 300 }], 'Afficher', { note: 'Les dossiers verrouillés sont masqués : ils n’apparaissent ni dans la liste, ni dans la recherche, ni dans le calendrier. Pense-Bête et le bureau continuent pourtant de les utiliser normalement (synchronisation, sauvegardes, rappels). Entrez leur mot de passe pour les voir ; ils se masquent de nouveau après 10 minutes sans activité.' });
    if (!v) return false; try { const n = await MEMO.folderLock.openAny(v.p); toast(n > 1 ? tr('{0} dossiers affichés (ils se masquent de nouveau après 10 minutes sans activité).').replace('{0}', n) : 'Dossier affiché (il se masque de nouveau après 10 minutes sans activité).', 3500); return true; } catch (e) { toast(e.message, 5000); return false; }
  }
  app.showHidden = showHidden;
  const anyOpen = () => { try { return MEMO.folderLock.list().some(x => x.open); } catch { return false; } };
  function go(view, extra) { if (view === 'notes' && extra && extra.folder && extra.folder !== '*') { const r = MEMO.folderLock.root(extra.folder); if (r) { askUnlock(r).then(ok => { if (ok) go(view, extra); }); return; } } Object.assign(S, extra || {}, { view }); S.limit = 100; if (view !== 'search') { S.q = ''; el_.q.value = ''; S.pf = null; } S.pane = 'list'; draw(); }
  let ff0 = 0;
  function drawSide() {
    const st = stats, f = S.folder;
    const tree = []; const walk = (p, d) => { for (const x of st.kids.get(p) || []) { const kids = st.kids.get(x.id) || [], open = S.open.has(x.id), on = S.view === 'notes' && S.folder === x.id;
      tree.push(el('div', { className: 'pb-fn' + (on ? ' on' : ''), style: '--d:' + d, 'data-id': x.id, ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('dr'); }, ondragleave: e => e.currentTarget.classList.remove('dr'), ondrop: e => { e.preventDefault(); e.currentTarget.classList.remove('dr'); const id = e.dataTransfer.getData('text/pb'); if (id) moveTo(id, x.id); } },
        el('button', { type: 'button', className: 'pb-tg', 'aria-label': tr(open ? 'Replier' : 'Déplier'), 'aria-expanded': String(open), disabled: !kids.length, onclick: () => { open ? S.open.delete(x.id) : S.open.add(x.id); drawSide(); } }, kids.length ? el('span', { textContent: open ? '▾' : '▸', nt: 1 }) : el('span', { textContent: ' ', nt: 1 })),
        el('button', { type: 'button', className: 'pb-fb', onclick: () => { S.open.add(x.id); go('notes', { folder: x.id }); }, title: x.title }, ico('folder', 15), el('span', { className: 'grow', nt: 1, textContent: x.title }), MEMO.folderLock.info(x.id).own ? (() => { const lk = !!MEMO.folderLock.info(x.id).root, t = tr(lk ? 'Ouvrir le dossier (mot de passe)' : 'Refermer le verrou maintenant'); return el('span', { className: 'pb-flk' + (lk ? '' : ' op'), role: 'button', title: t, 'aria-label': t, nt: 1, textContent: lk ? '🔒' : '🔓', onclick: e => { e.stopPropagation(); e.preventDefault(); if (lk) askUnlock(x.id).then(ok => { if (ok) go('notes', { folder: x.id }); }); else relock(x.id); } }); })() : null, el('small', { className: 'pb-n' + (st.deep.get(x.id) ? '' : ' z'), nt: 1, textContent: pbNum(st.deep.get(x.id) || 0) }))));
      if (open) walk(x.id, d + 1); } };
    const ffq = (S.ff || '').trim();
    if (ffq) { const k = MEMO.strip(ffq); tree.length = 0; const hit = [...st.folders.values()].filter(x => MEMO.strip(x.title).includes(k)).sort((a, b) => cmpU(a.title, b.title));
      for (const x of hit) tree.push(el('div', { className: 'pb-fn' + (S.view === 'notes' && S.folder === x.id ? ' on' : ''), style: '--d:0', 'data-id': x.id }, el('span', { className: 'pb-tg' }), el('button', { type: 'button', className: 'pb-fb', title: folderPath(x.id).join(' / '), onclick: () => go('notes', { folder: x.id }) }, ico('folder', 15), el('span', { className: 'grow', nt: 1, textContent: folderPath(x.id).join(' / ') }), el('small', { className: 'pb-n' + (st.deep.get(x.id) ? '' : ' z'), nt: 1, textContent: pbNum(st.deep.get(x.id) || 0) }))));
      if (!hit.length) tree.push(el('p', { className: 'mut pb-empty', textContent: 'Aucun dossier ne correspond.' })); }
    else walk('', 0);
    const ff = st.folders.size > 7 || ffq ? el('div', { className: 'pb-ff row tight' }, el('input', { type: 'search', placeholder: 'Filtrer les dossiers…', 'aria-label': 'Filtrer les dossiers', maxLength: 60, value: S.ff || '', oninput: e => { S.ff = e.target.value; clearTimeout(ff0); ff0 = setTimeout(() => { drawSide(); const i = el_.side.querySelector('.pb-ff input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 150); } }), S.open.size ? btn('', 'up', () => { S.open.clear(); drawSide(); }, 'sm pb-ib', 'Tout replier') : null) : null;
    el_.side.replaceChildren(
      navBtn(tr('Calendrier'), 'calendar', S.view === 'cal', () => go('cal'), st.dated),
      el('div', { className: 'pb-sh', textContent: tr('Tâches') }),
      navBtn(tr('À faire'), 'tasks', S.view === 'tasks' && S.tf === 'open', () => go('tasks', { tf: 'open' }), st.open, 'green'),
      navBtn(tr('Aujourd’hui'), 'calendar', S.view === 'today', () => go('today'), st.today, 'green'),
      navBtn(tr('En retard'), 'alert', S.view === 'tasks' && S.tf === 'late', () => go('tasks', { tf: 'late' }), st.late, 'red'),
      navBtn(tr('Terminées'), 'check', S.view === 'tasks' && S.tf === 'done', () => go('tasks', { tf: 'done' }), st.done, 'blue'),
      el('div', { className: 'pb-sh row tight' }, el('span', { className: 'grow', textContent: tr('Notes') }), btn('', 'newf', () => newFolder(S.view === 'notes' ? S.folder : ''), 'sm pb-ib', 'Nouveau dossier')),
      navBtn(tr('Toutes les notes'), 'notes', S.view === 'notes' && S.folder === '*', () => go('notes', { folder: '*' }), st.all),
      navBtn(tr('Sans dossier'), 'file', S.view === 'notes' && S.folder === '', () => go('notes', { folder: '' }), st.notes.get('') || 0),
      ...(ff ? [ff] : []), el('div', { className: 'pb-tree', role: 'tree', tabIndex: -1 }, ...tree),
      el('div', { className: 'pb-sbot' }, navBtn(tr('Corbeille'), 'trash', S.view === 'trash', () => go('trash'), st.trash)));
    void f;
  }

  /* ===================== Liste ===================== */
  const ttl = m => m.title || m.pv || tr('Sans titre');
  const prioCls = p => ['', 'p1', 'p2', 'p3'][p | 0] || '';
  function dueBadge(m) { const d = (m.due || '').slice(0, 10); if (!d) return null; const t = isoToday(); return el('span', { className: 'pb-due' + (m.done ? ' done' : d < t ? ' late' : d === t ? ' today' : ''), nt: 1, textContent: (d === t ? tr('Aujourd’hui') : pbDateShort(d)) + (m.due.length > 10 ? ' ' + m.due.slice(11, 16) : '') }); }
  function row(m, o2 = {}) {
    const isT = m.t === 'k', sel = S.cur && S.cur.it.id === m.id, ms = S.msel.has(m.id);
    const st0 = isT ? (m.done ? ' s-blue' : (m.due || '').slice(0, 10) && (m.due || '').slice(0, 10) < isoToday() ? ' s-red' : ' s-green') : '';
    const click = e => { if (e.shiftKey) { e.preventDefault(); mselRange(m.id); } else if (e.ctrlKey || e.metaKey) { e.preventDefault(); mselToggle(m.id); } else { if (S.msel.size) mselClear(); openItem(m.id); } };
    const r = el('div', { className: 'pb-row' + (sel ? ' sel' : '') + (ms ? ' msel' : '') + (m.done ? ' done' : '') + (isT ? ' task' : '') + st0, role: 'button', tabIndex: 0, 'data-id': m.id, draggable: !isT && !m.trash, ondragstart: e => { e.dataTransfer.setData('text/pb', m.id); e.dataTransfer.effectAllowed = 'move'; }, onclick: click, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (e.ctrlKey || e.metaKey) mselToggle(m.id); else { if (S.msel.size) mselClear(); openItem(m.id); } } } });
    if (isT && !m.trash) r.append(el('input', { type: 'checkbox', className: 'pb-ck ' + prioCls(m.prio), checked: !!m.done, 'aria-label': tr('Terminée') + ' : ' + ttl(m), onclick: e => e.stopPropagation(), onchange: e => toggleDone(m.id, e.target.checked) }));
    const body = el('div', { className: 'pb-rb' }, el('div', { className: 'pb-rt row tight' }, m.pin ? el('span', { className: 'pb-pn', 'aria-label': tr('Épinglée') }, ico('pinned', 12)) : null, m.t === 'f' ? ico('folder', 14) : null, el('b', { className: 'grow', nt: 1, textContent: ttl(m) }), isT ? dueBadge(m) : null),
      el('div', { className: 'pb-rp', nt: 1, textContent: o2.snip ? '' : m.pv || '' }),
      el('div', { className: 'pb-rm row tight' }, !isT && m.day ? el('span', { className: 'pb-day', nt: 1, textContent: '📅 ' + pbDateShort(m.day) }) : null, o2.path !== false && m.t === 'n' && m.folder ? el('span', { className: 'mut', nt: 1, textContent: '📁 ' + folderPath(m.folder).join(' / ') }) : null, (m.at && m.at.length) ? el('span', { className: 'mut', nt: 1, textContent: '📎 ' + m.at.length }) : null, ...(m.tags || []).slice(0, 4).map(g => el('span', { className: 'pb-tag', nt: 1, textContent: '#' + g })), el('span', { className: 'grow' }), el('small', { className: 'mut', nt: 1, textContent: pbAgo(m.mod) })));
    r.append(body); return r;
  }
  const sorted = arr => arr.sort((a, b) => (b.pin | 0) - (a.pin | 0) || (S.sort === 'title' ? cmpU(ttl(a), ttl(b)) : S.sort === 'new' ? b.cr - a.cr : b.mod - a.mod));
  function sortSel() { const s = el('select', { 'aria-label': tr('Trier par'), onchange: () => { S.sort = s.value; draw(); } }); opts(s, [['mod', tr('Modifiées récemment')], ['new', tr('Créées récemment')], ['title', tr('Titre A → Z')]]); s.value = S.sort; return s; }
  function drawList() {
    const L = el_.list, st = stats; let head, items = [], more = null;
    L.classList.remove('fix');
    if (S.view === 'cal') return drawCal();
    if (S.view === 'search') return drawSearch();
    if (S.view === 'today') return drawToday();
    if (S.view === 'notes') {
      const scope = S.folder === '*' ? null : new Set([S.folder]);
      const arr = []; for (const m of MEMO.cat.values()) if (!m.del && !m.trash && m.t === 'n' && (!scope || scope.has(m.folder || ''))) arr.push(m);
      const name = S.folder === '*' ? tr('Toutes les notes') : S.folder === '' ? tr('Sans dossier') : folderPath(S.folder).join(' / ');
      head = el('div', { className: 'pb-lh' }, el('h2', { nt: 1, textContent: name }), el('div', { className: 'row tight' }, btn('Nouvelle note', 'plus', () => newNote({ folder: S.folder === '*' ? '' : S.folder }), 'pri sm'), S.folder && S.folder !== '*' ? btn('', 'newf', () => newFolder(S.folder), 'sm', 'Nouveau sous-dossier') : null, S.folder && S.folder !== '*' ? btn('', 'edit', () => renameFolder(S.folder), 'sm', 'Renommer le dossier') : null, S.folder && S.folder !== '*' ? btn('', 'trash', () => deleteFolder(S.folder), 'sm dng', 'Supprimer le dossier') : null, el('span', { className: 'grow' }), sortSel()));
      items = sorted(arr); void st;
      if (S.folder && S.folder !== '*') { const subs = (curStats().kids.get(S.folder) || []).map(f => el('button', { type: 'button', className: 'pb-sub', onclick: () => { S.open.add(S.folder); go('notes', { folder: f.id }); } }, ico('folder', 15), el('span', { nt: 1, textContent: f.title }))); if (subs.length) head.append(el('div', { className: 'pb-subs' }, ...subs)); }
    } else if (S.view === 'tasks') {
      const t = isoToday(), arr = []; for (const m of MEMO.cat.values()) { if (m.del || m.trash || m.t !== 'k') continue; const d = (m.due || '').slice(0, 10); if (S.tf === 'done' ? m.done : (!m.done && (S.tf === 'open' || (S.tf === 'today' && d === t) || (S.tf === 'late' && d && d < t)))) arr.push(m); }
      arr.sort((a, b) => (a.done - b.done) || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0) || (b.prio - a.prio) || b.mod - a.mod);
      head = el('div', { className: 'pb-lh' }, el('h2', { className: 'h-' + ({ open: 'green', today: 'green', late: 'red', done: 'blue' }[S.tf]), textContent: { open: 'Tâches à faire', today: 'Tâches du jour', late: 'Tâches en retard', done: 'Tâches terminées' }[S.tf] }), el('div', { className: 'row tight' }, btn('Nouvelle tâche', 'plus', () => newTask({ due: S.tf === 'today' ? t : '' }), 'pri sm'), S.tf === 'done' && arr.length ? btn('Effacer les terminées', 'trash', clearDone, 'sm dng') : null));
      items = arr;
    } else if (S.view === 'trash') {
      const arr = []; for (const m of MEMO.cat.values()) if (!m.del && m.trash && m.t !== 'm') arr.push(m); arr.sort((a, b) => b.mod - a.mod);
      head = el('div', { className: 'pb-lh' }, el('h2', { textContent: 'Corbeille' }), el('div', { className: 'row tight' }, arr.length ? btn('Vider la corbeille', 'trash', emptyTrash, 'sm dng') : null));
      items = arr;
    }
    const shown = items.slice(0, S.limit);
    if (items.length > S.limit) more = btn(fill('Afficher la suite ({0} restants)', pbNum(items.length - S.limit)), 'down', () => { S.limit += 200; drawList(); }, 'wide');
    L.classList.add('fix');
    rc(L, head, selBar(), el('div', { className: 'pb-rows pb-scroll' }, ...(shown.length ? shown.map(m => row(m)) : [el('p', { className: 'mut pb-empty', textContent: S.view === 'trash' ? 'La corbeille est vide.' : S.view === 'tasks' ? 'Aucune tâche ici.' : 'Aucune note ici. Créez-en une avec « Nouvelle note ».' })]), more));
  }
  /* ----- aujourd’hui : toutes les notes et tâches du jour, défilement, clic = ouverture ----- */
  function drawToday() {
    const t = isoToday(), notes = [], open = [], dn = [];
    for (const m of MEMO.cat.values()) { if (m.del || m.trash) continue; if (m.t === 'n') { if (isTodayNote(m, t)) notes.push(m); } else if (m.t === 'k' && (m.due || '').slice(0, 10) === t) (m.done ? dn : open).push(m); }
    sorted(notes); const byDue = (a, b) => ((a.due || '') < (b.due || '') ? -1 : (a.due || '') > (b.due || '') ? 1 : 0) || (b.prio - a.prio) || b.mod - a.mod; open.sort(byDue); dn.sort(byDue);
    const tasks = [...open, ...dn], sec = (label, n) => el('h3', { className: 'pb-sec' }, el('span', { textContent: label }), el('span', { className: 'pb-n', nt: 1, textContent: pbNum(n) }));
    const head = el('div', { className: 'pb-lh' }, el('h2', { className: 'h-green', textContent: 'Aujourd’hui' }), el('p', { className: 'mut pb-dh', nt: 1, textContent: pbDateLong(t) }), el('div', { className: 'row tight' }, btn('Nouvelle note', 'plus', () => newNote({ day: t }), 'pri sm'), btn('Nouvelle tâche', 'tasks', () => newTask({ due: t }), 'sm')));
    const lim = S.limit; let left = lim; const part = a => { const x = a.slice(0, Math.max(0, left)); left -= x.length; return x; };
    const nn = part(notes), tt = part(tasks), hid = notes.length + tasks.length - nn.length - tt.length;
    const body = el('div', { className: 'pb-rows pb-scroll' }, ...(notes.length || tasks.length ? [
      notes.length ? sec(tr('Notes du jour'), notes.length) : null, ...nn.map(m => row(m, { path: false })),
      tasks.length ? sec(tr('Tâches du jour'), tasks.length) : null, ...tt.map(m => row(m)),
      hid > 0 ? btn(fill('Afficher la suite ({0} restants)', pbNum(hid)), 'down', () => { S.limit += 200; drawToday(); }, 'wide') : null] : [el('p', { className: 'mut pb-empty', textContent: 'Rien aujourd’hui. Écrivez une note ou ajoutez une tâche.' })]));
    el_.list.classList.add('fix'); rc(el_.list, head, selBar(), body);
  }
  /* ----- calendrier ----- */
  let cal = null;
  function drawCal() {
    const marks = () => { const m = new Map(); for (const [k, v] of curStats().days) m.set(k, { n: v.n, k: (v.nn ? v.nn + ' ' + tr('note(s)') : '') + (v.kk ? (v.nn ? ' · ' : '') + v.kk + ' ' + tr('tâche(s)') : '') }); return m; };
    cal = memoCal({ sel: S.day, marks, onpick: k => { S.day = k; drawDay(); } });
    el_.list.replaceChildren(el('div', { className: 'pb-lh' }, el('h2', { textContent: 'Calendrier' })), cal, el('div', { className: 'pb-day-pn' }));
    drawDay();
  }
  function drawDay() {
    const pn = el_.list.querySelector('.pb-day-pn'); if (!pn) return;
    const notes = [], tasks = []; for (const m of MEMO.cat.values()) { if (m.del || m.trash) continue; if (m.t === 'n' && m.day === S.day) notes.push(m); else if (m.t === 'k' && (m.due || '').slice(0, 10) === S.day) tasks.push(m); }
    sorted(notes); tasks.sort((a, b) => a.done - b.done || (a.due < b.due ? -1 : 1));
    rc(pn, el('h3', { className: 'pb-dh', nt: 1, textContent: pbDateLong(S.day) }), el('div', { className: 'row tight' }, btn('Note de ce jour', 'plus', () => newNote({ day: S.day }), 'pri sm'), btn('Tâche pour ce jour', 'tasks', () => newTask({ due: S.day }), 'sm')), selBar(),
      el('div', { className: 'pb-rows' }, ...(notes.length || tasks.length ? [...notes.map(m => row(m, { path: false })), ...tasks.map(m => row(m))] : [el('p', { className: 'mut pb-empty', textContent: 'Rien ce jour-là. Écrivez une note ou ajoutez une tâche.' })])));
  }
  /* ----- recherche ----- */
  let sTok = 0;
  /* période → [du, au] en AAAA-MM-JJ (inclus) ; null = pas de filtre (ou période incomplète) */
  function pbPeriod(pf) {
    const p = pf.p; if (!p) return null; const t = new Date(); t.setHours(12, 0, 0, 0); const D = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; }, I = d => iso(d), last = (y, m) => new Date(y, m + 1, 0), fd = pbFirstDay();
    const wk = d => { const s = D(d, -((d.getDay() - fd + 7) % 7)); return [I(s), I(D(s, 6))]; };
    switch (p) {
      case 'today': return [I(t), I(t)]; case 'yest': return [I(D(t, -1)), I(D(t, -1))]; case 'd7': return [I(D(t, -6)), I(t)]; case 'd30': return [I(D(t, -29)), I(t)];
      case 'week': return wk(t); case 'lweek': return wk(D(t, -7));
      case 'month': return [I(new Date(t.getFullYear(), t.getMonth(), 1)), I(last(t.getFullYear(), t.getMonth()))];
      case 'lmonth': { const d = new Date(t.getFullYear(), t.getMonth() - 1, 1); return [I(d), I(last(d.getFullYear(), d.getMonth()))]; }
      case 'year': return [t.getFullYear() + '-01-01', t.getFullYear() + '-12-31']; case 'lyear': return [(t.getFullYear() - 1) + '-01-01', (t.getFullYear() - 1) + '-12-31'];
      case 'day': return isoParse(pf.a) ? [pf.a, pf.a] : null; case 'wk': { const d = isoParse(pf.a); return d ? wk(d) : null; }
      case 'mo': { const m = /^(\d{4})-(\d{2})$/.exec(pf.a || ''); if (!m || +m[2] < 1 || +m[2] > 12) return null; return [pf.a + '-01', I(last(+m[1], +m[2] - 1))]; }
      case 'yr': { const y = +pf.a; return y >= 1000 && y <= 9999 ? [y + '-01-01', y + '-12-31'] : null; }
      case 'rg': { if (!isoParse(pf.a) && !isoParse(pf.z)) return null; let a = isoParse(pf.a) ? pf.a : '0000-01-01', z = isoParse(pf.z) ? pf.z : '9999-12-31'; if (a > z) [a, z] = [z, a]; return [a, z]; }
    }
    return null;
  }
  const pbItemDay = (m, b) => b === 'day' ? (m.day || m.due || '') : (m[b] ? iso(new Date(m[b])) : '');
  async function drawSearch() {
    const tok = ++sTok, L = el_.list; let q = S.q.trim(); S.type = S.type || ''; let sf = S.sf || 'all';
    /* saisie rapide : date:2026-11-30  date:2026-11  date:2026 */
    const pf = { b: 'mod', p: '', a: '', z: '', ...(S.pf || {}) }, td = /(^|\s)(?:date|jour):(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?=\s|$)/i.exec(q);
    if (td) { q = q.replace(td[0], ' ').trim(); pf.b = 'any'; Object.assign(pf, td[4] ? { p: 'day', a: td[2] + '-' + td[3] + '-' + td[4] } : td[3] ? { p: 'mo', a: td[2] + '-' + td[3] } : { p: 'yr', a: td[2] }); }
    const rg = pbPeriod(pf), res = MEMO.search(q, { type: sf === 'n' ? 'n' : sf === 'k' ? 'k' : '', trash: sf === 't', att: sf === 'a' }), terms = res.terms;
    if (rg) res.rows = res.rows.filter(r => { return (pf.b === 'any' ? ['day', 'mod', 'cr'] : [pf.b]).some(b => { const d = pbItemDay(r.m, b); return d && d >= rg[0] && d <= rg[1]; }); });
    const fb = el('div', { className: 'pb-filters row tight', role: 'tablist' }, ...[['all', 'Tout'], ['n', 'Notes'], ['k', 'Tâches'], ['a', 'Avec pièces jointes'], ['t', 'Corbeille']].map(([k, t]) => el('button', { type: 'button', role: 'tab', className: 'pb-fl2' + (sf === k ? ' on' : ''), 'aria-selected': String(sf === k), onclick: () => { S.sf = k; drawSearch(); } }, el('span', { textContent: t }))));
    const upd = (k, v) => { S.pf = { ...pf, [k]: v }; if (k === 'p') { S.pf.a = ''; S.pf.z = ''; } drawSearch(); };
    const sel = (k, opts, label) => { const x = el('select', { 'aria-label': tr(label), onchange: () => upd(k, x.value) }, ...opts.map(([v, t]) => el('option', { value: v, textContent: t, selected: pf[k] === v }))); return x; };
    const inp = (k, type, label, ph) => { const x = el('input', { type, 'aria-label': tr(label), placeholder: ph || '', value: pf[k] || '', onchange: () => { if (x.value !== pf[k]) upd(k, x.value); } }); if (type === 'number') { x.min = '1900'; x.max = '2200'; x.style.width = '6em'; } return x; };
    const P = pf.p, pr = el('div', { className: 'pb-pfl row tight', style: 'flex-wrap:wrap;align-items:center' },
      sel('p', [['', tr('Toutes les dates')], ['today', tr('Aujourd’hui')], ['yest', tr('Hier')], ['d7', tr('7 derniers jours')], ['d30', tr('30 derniers jours')], ['week', tr('Cette semaine')], ['lweek', tr('La semaine dernière')], ['month', tr('Ce mois-ci')], ['lmonth', tr('Le mois dernier')], ['year', tr('Cette année')], ['lyear', tr('L’année dernière')], ['day', tr('Un jour précis…')], ['wk', tr('Une semaine précise…')], ['mo', tr('Un mois précis…')], ['yr', tr('Une année précise…')], ['rg', tr('Entre deux dates…')]], 'Période'),
      ...(P ? [sel('b', [...(pf.b === 'any' ? [['any', tr('Toute date de l’élément')]] : []), ['mod', tr('Modifiée le')], ['cr', tr('Créée le')], ['day', tr('Jour de la note / échéance de la tâche')]], 'Date prise en compte')] : []),
      ...(P === 'day' || P === 'wk' ? [inp('a', 'date', 'Jour')] : []), ...(P === 'mo' ? [inp('a', 'month', 'Mois', 'AAAA-MM')] : []), ...(P === 'yr' ? [inp('a', 'number', 'Année', '2026')] : []),
      ...(P === 'rg' ? [el('span', { className: 'mut', textContent: 'Du' }), inp('a', 'date', 'Du'), el('span', { className: 'mut', textContent: 'Au' }), inp('z', 'date', 'Au')] : []),
      ...(rg ? [el('span', { className: 'mut', nt: 1, textContent: rg[0] === rg[1] ? pbDateLong(rg[0]) : pbDateLong(rg[0]) + ' → ' + pbDateLong(rg[1]) })] : []),
      ...(P ? [btn('Effacer', 'x', () => { S.pf = null; if (!S.q.trim()) { S.view = S.prev || 'cal'; } draw(); })] : []));
    const head = el('div', { className: 'pb-lh' }, el('h2', { textContent: 'Recherche' }), el('span', { className: 'mut', nt: 1, textContent: '…' }), fb, pr);
    rc(L, head, selBar(), el('div', { className: 'pb-rows' })); const box = L.querySelector('.pb-rows'), cnt = head.querySelector('span.mut');
    const rows = await MEMO.refine(res); if (tok !== sTok) return;
    cnt.textContent = fill(rows.length === 1 ? '{0} résultat' : '{0} résultats', pbNum(rows.length));
    if (!rows.length) { box.append(el('p', { className: 'mut pb-empty', textContent: 'Aucun résultat. Essayez un début de mot, sans accent, ou moins de mots.' })); return; }
    const show = rows.slice(0, S.limit), obs = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { obs.unobserve(e.target); enh(e.target); } }, { root: null, rootMargin: '200px' }) : null;
    const enh = async r => { const id = r.dataset.id; try { const it = await MEMO.get(id); if (tok !== sTok || !it) return; const sn = MEMO.snippet(it, terms, res.phrases), p = r.querySelector('.pb-rp'); p.replaceChildren(...sn.map(([t, h]) => h ? el('mark', { nt: 1, textContent: t }) : document.createTextNode(t))); const ti = r.querySelector('.pb-rt b'); const hl = (t) => { const x = MEMO.strip(t); const fr = []; let p0 = 0; const ks = [...terms, ...res.phrases].filter(Boolean); const marks = []; for (const k of ks) { let i = 0; while ((i = x.indexOf(k, i)) >= 0) { marks.push([i, i + k.length]); i += k.length; } } marks.sort((a, b) => a[0] - b[0]); for (const [a, b] of marks) { if (b <= p0) continue; const s = Math.max(a, p0); if (s > p0) fr.push(document.createTextNode(t.slice(p0, s))); fr.push(el('mark', { nt: 1, textContent: t.slice(s, b) })); p0 = b; } if (p0 < t.length) fr.push(document.createTextNode(t.slice(p0))); return fr; }; if (ti && it.title) ti.replaceChildren(...hl(it.title)); } catch { /* sans extrait */ } };
    for (const r of show) { const x = row(r.m, { snip: 1 }); box.append(x); if (obs) obs.observe(x); }
    if (rows.length > S.limit) box.append(btn(fill('Afficher la suite ({0} restants)', pbNum(rows.length - S.limit)), 'down', () => { S.limit += 200; drawSearch(); }, 'wide'));
    if (!obs) for (const x of [...box.querySelectorAll('.pb-row')].slice(0, 20)) enh(x);
  }

  /* ===================== Création, dossiers, actions ===================== */
  function addMenu(anchor) {
    const items = [['Nouvelle note', 'notes', () => newNote(S.view === 'notes' && S.folder && S.folder !== '*' ? { folder: S.folder } : S.view === 'cal' ? { day: S.day } : S.view === 'today' ? { day: isoToday() } : {})], ['Nouvelle tâche', 'tasks', () => newTask(S.view === 'cal' ? { due: S.day } : S.view === 'today' ? { due: isoToday() } : {})], ['Depuis un modèle…', 'copy', fromTpl], ['Nouveau dossier', 'newf', () => newFolder(S.view === 'notes' ? S.folder : '')], ['Exporter…', 'download', () => memoExportDlg(app)]];
    const m = el('div', { className: 'pb-menu-pop', role: 'menu' }, ...items.map(([t, i, f]) => el('button', { type: 'button', role: 'menuitem', onclick: () => { m.remove(); f(); } }, ico(i, 16), el('span', { textContent: t }))));
    const r = anchor.getBoundingClientRect(), rr = root.getBoundingClientRect(); m.style.top = (r.bottom - rr.top + 4) + 'px'; m.style.right = Math.max(4, rr.right - r.right) + 'px'; root.append(m);
    const off = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } }; setTimeout(() => document.addEventListener('pointerdown', off, true), 0); m.querySelector('button').focus();
  }
  async function newFolder(parent) {
    const v = await dialog('Nouveau dossier', [{ k: 'n', label: 'Nom du dossier', max: 80, req: true }], 'Créer', { note: parent && parent !== '*' ? tr('Dans : {0}').replace('{0}', folderPath(parent).join(' / ')) : '' }); if (!v) return;
    const f = MEMO.newItem('f', { title: v.n.trim(), folder: parent && parent !== '*' ? parent : '' }); await MEMO.put(f); if (parent && parent !== '*') S.open.add(parent); stats = null; go('notes', { folder: f.id });
  }
  async function renameFolder(id) { if (!await ensureFolder(id)) return; const m = MEMO.cat.get(id); const v = await dialog('Renommer le dossier', [{ k: 'n', label: 'Nom du dossier', value: m.title, max: 80, req: true }], 'Renommer'); if (!v) return; const f = await MEMO.get(id); f.title = v.n.trim(); await MEMO.put(f); }
  /* Le dossier id, plus tout ce qu'il contient à n'importe quelle profondeur (sous-dossiers, notes, tâches) — calculé en
     suivant directement les références « folder », donc valable aussi bien pour un dossier encore actif que pour un
     dossier déjà dans la corbeille (contrairement à curStats().kids, qui exclut les dossiers mis à la corbeille). */
  const folderAndKids = id => { const s = new Set([id]); for (const x of s) for (const m of MEMO.cat.values()) if (!m.del && m.folder === x && !s.has(m.id)) s.add(m.id); return s; };
  async function deleteFolder(id) {
    if (!await ensureFolder(id)) return;
    if (!await confirmBox('Mettre ce dossier à la corbeille, avec tout son contenu (notes, tâches et sous-dossiers) ? Vous pourrez tout restaurer ensemble depuis la Corbeille.', 'Mettre à la corbeille', true)) return;
    const f = await MEMO.get(id), parent = f.folder || '';
    for (const fid of folderAndKids(id)) { const x = await MEMO.get(fid); if (x && !x.trash) { x.trash = 1; await MEMO.put(x); } }
    stats = null; go('notes', { folder: parent });
  }
  /* Restaure un élément de la corbeille ; pour un dossier, restaure aussi tout ce qu'il contenait (sous-dossiers, notes, tâches) encore dans la corbeille. */
  async function restoreItem(id) {
    if (S.cur && S.cur.it.id === id) await saveCur(true);
    const it = await MEMO.get(id); if (!it) return;
    it.trash = 0; await MEMO.put(it);
    let n = 0;
    if (it.t === 'f') for (const fid of folderAndKids(id)) { if (fid === id) continue; const x = await MEMO.get(fid); if (x && x.trash) { x.trash = 0; await MEMO.put(x); n++; } }
    toast(n ? fill('Dossier restauré, avec {0} élément(s) qu’il contenait.', n) : 'Restauré.', 3000);
    if (S.cur && S.cur.it.id === id) { const y = await MEMO.get(id); if (y) mount(y, false); }
  }
  /* Supprime définitivement un élément de la corbeille ; pour un dossier, supprime aussi tout ce qu'il contenait encore dans la corbeille. */
  async function purgeItem(id) {
    const it = MEMO.cat.get(id), ids = it && it.t === 'f' ? folderAndKids(id) : [id];
    for (const fid of ids) await MEMO.remove(fid);
  }
  const moveTo = async (id, folder) => { try { if (folder && !await ensureFolder(folder)) return; const x = await MEMO.get(id); if (!x || x.t === 'f') return; x.folder = folder; await MEMO.put(x); toast(fill('Déplacée dans « {0} ».', folderPath(folder).join(' / ') || tr('Sans dossier')), 2500); if (S.cur && S.cur.it.id === id) S.cur.it.folder = folder; } catch (e) { toast(e.message, 5000); } };

  /* ===================== Sélection multiple (Ctrl/Cmd+clic, Maj+clic, Ctrl/Cmd+A) ===================== */
  function redrawCurrent() { if (S.view === 'cal') drawDay(); else if (S.view === 'search') drawSearch(); else if (S.view === 'today') drawToday(); else drawList(); }
  function mselToggle(id) { S.msel.has(id) ? S.msel.delete(id) : S.msel.add(id); S.lastMsel = id; redrawCurrent(); }
  function mselRange(id) {
    const ids = [...el_.list.querySelectorAll('.pb-row')].map(r => r.dataset.id), a = ids.indexOf(S.lastMsel), b = ids.indexOf(id);
    if (a < 0 || b < 0) { mselToggle(id); return; }
    const [lo, hi] = a < b ? [a, b] : [b, a]; for (const rid of ids.slice(lo, hi + 1)) S.msel.add(rid);
    S.lastMsel = id; redrawCurrent();
  }
  function mselClear() { if (S.msel.size) { S.msel.clear(); redrawCurrent(); } }
  function mselAll() { const ids = [...el_.list.querySelectorAll('.pb-row')].map(r => r.dataset.id); if (!ids.length) return; S.msel = new Set(ids); redrawCurrent(); }
  /* Barre d'actions groupées, affichée au-dessus de la liste dès qu'au moins un élément est sélectionné (Ctrl/Cmd+clic, Maj+clic pour une plage, Ctrl/Cmd+A pour tout sélectionner parmi les lignes affichées). */
  function selBar() {
    const n = S.msel.size; if (!n) return null;
    const ids = [...S.msel], inTrash = S.view === 'trash';
    const doTrash = async () => { S.msel.clear(); redrawCurrent(); for (const id of ids) { const x = await MEMO.get(id); if (x && !x.trash) { x.trash = 1; await MEMO.put(x); } } toast(fill(n === 1 ? '{0} élément mis à la corbeille.' : '{0} éléments mis à la corbeille.', pbNum(n)), 2500); };
    const doRestore = async () => { S.msel.clear(); redrawCurrent(); for (const id of ids) await restoreItem(id); };
    const doPurge = async () => { if (!await confirmBox(fill(n === 1 ? 'Supprimer définitivement cet élément ? Cette action est irréversible.' : 'Supprimer définitivement ces {0} éléments ? Cette action est irréversible.', pbNum(n)), 'Supprimer', true)) return; S.msel.clear(); redrawCurrent(); for (const id of ids) await purgeItem(id); toast('Supprimé définitivement.', 2500); };
    return el('div', { className: 'pb-selbar row tight' }, el('b', { className: 'grow', nt: 1, textContent: fill(n === 1 ? '{0} élément sélectionné' : '{0} éléments sélectionnés', pbNum(n)) }),
      inTrash ? btn('Restaurer', 'refresh', doRestore, 'sm') : btn('Mettre à la corbeille', 'trash', doTrash, 'sm dng'),
      inTrash ? btn('Supprimer définitivement', 'trash', doPurge, 'sm dng') : null,
      btn('', 'x', mselClear, 'sm', 'Désélectionner tout'));
  }
  async function toggleDone(id, v) { try { const x = await MEMO.get(id); if (v && recur(x)) toast(fill('Tâche récurrente : prochaine échéance le {0}.', pbDateLong(x.due.slice(0, 10))), 5000); else { x.done = v ? 1 : 0; x.doneAt = v ? Date.now() : 0; } await MEMO.put(x); if (S.cur && S.cur.it.id === id) { S.cur.it.done = x.done; S.cur.it.due = x.due; S.cur.it.rem = x.rem; if (S.cur.remSet) S.cur.remSet(); if (S.cur.dueSet) S.cur.dueSet(); const cb = el_.edit.querySelector('.pb-done'); if (cb) cb.checked = !!x.done; } } catch (e) { toast(e.message, 5000); } }
  async function clearDone() { if (!await confirmBox('Mettre toutes les tâches terminées à la corbeille ?', 'Mettre à la corbeille', true)) return; for (const m of [...MEMO.cat.values()]) if (!m.del && !m.trash && m.t === 'k' && m.done) { const x = await MEMO.get(m.id); x.trash = 1; await MEMO.put(x); } }
  async function emptyTrash() { if (!await confirmBox('Supprimer définitivement tout ce que contient la corbeille ?', 'Tout supprimer', true)) return; if (S.cur && stats && MEMO.cat.get(S.cur.it.id) && MEMO.cat.get(S.cur.it.id).trash) closeItem(); for (const m of [...MEMO.cat.values()]) if (!m.del && m.trash) await MEMO.remove(m.id); }
  function newNote(x) { saveCur().then(() => { openFresh(MEMO.newItem('n', { ...x })); }); }
  function newTask(x) { saveCur().then(() => { openFresh(MEMO.newItem('k', { ...x })); }); }

  /* ===================== Éditeur d'un élément ===================== */
  const hasText = it => !!(it.title.trim() || MEMO.htmlText(it.body).trim() || (it.att || []).length);
  async function openItem(id, quiet) {
    if (!quiet) await saveCur(); let it; try { it = await MEMO.get(id); } catch (e) { if (e.locked && await askUnlock(e.root)) return openItem(id, quiet); return toast(e.message, 6000); }
    if (!it || it.del) return; mount(it, false); if (!quiet) { S.pane = 'edit'; paneUpd(); }
  }
  function openFresh(it) { mount(it, true); S.pane = 'edit'; paneUpd(); const t = el_.edit.querySelector('.pb-ti'); if (t) t.focus(); }
  function closeItem() { if (S.cur && S.cur.ed) S.cur.ed.destroy(); S.cur = null; editEmpty(); S.pane = 'list'; paneUpd(); el_.list.querySelectorAll('.pb-row.sel').forEach(r => r.classList.remove('sel')); }
  function editEmpty() { if (!el_.edit) return; el_.edit.replaceChildren(el('div', { className: 'pb-noedit' }, el('span', { className: 'pb-lg', textContent: '📝' }), el('p', { className: 'mut', textContent: 'Choisissez une note ou une tâche, ou créez-en une.' }))); }
  const markSel = id => el_.list.querySelectorAll('.pb-row').forEach(r => r.classList.toggle('sel', r.dataset.id === id));
  function mount(it, fresh) {
    if (S.cur && S.cur.ed) S.cur.ed.destroy();
    it.att = it.att || []; it.tags = it.tags || [];
    const c = S.cur = { it, fresh, dirty: false, t: 0, ed: null, saved: el('small', { className: 'mut pb-sv', nt: 1, textContent: '' }) };
    const touch = () => { c.dirty = true; clearTimeout(c.t); c.t = setTimeout(() => saveCur(), 900); c.saved.textContent = '…'; statusDraw(); };
    const isT = it.t === 'k', ro_ = it.trash;
    const title = el('input', { className: 'pb-ti', dir: 'auto', value: it.title, maxLength: 300, placeholder: isT ? 'Titre de la tâche' : 'Titre de la note', 'aria-label': isT ? 'Titre de la tâche' : 'Titre de la note', oninput: () => { it.title = title.value; touch(); }, readOnly: !!ro_ });
    const fsel = el('select', { 'aria-label': tr('Dossier') }); opts(fsel, [['', tr('Sans dossier')], ...flatFolders()]); fsel.value = it.folder || ''; fsel.onchange = () => { it.folder = fsel.value; touch(); };
    const dayB = el('button', { type: 'button', className: 'pb-dt', onclick: async () => { const v = await memoPickDate(isT ? it.due.slice(0, 10) : it.day, isT ? 'Échéance' : 'Jour du calendrier'); if (v === null) return; if (isT) it.due = v ? v + (timeI.value ? 'T' + timeI.value : '') : ''; else it.day = v; setDay(); touch(); } });
    const timeI = el('input', { type: 'time', 'aria-label': tr('Heure'), value: (it.due || '').length > 10 ? it.due.slice(11, 16) : '', onchange: () => { if (it.due) { it.due = it.due.slice(0, 10) + (timeI.value ? 'T' + timeI.value : ''); touch(); } } });
    const setDay = () => { const v = isT ? it.due.slice(0, 10) : it.day; dayB.replaceChildren(ico('calendar', 15), el('span', { nt: 1, textContent: v ? pbDateLong(v) : tr(isT ? 'Sans échéance' : 'Aucun jour') })); if (isT) timeI.hidden = !it.due; };
    const remI = el('input', { type: 'datetime-local', 'aria-label': tr('Rappel'), value: it.rem ? toLocalInput(it.rem) : '', onchange: () => { it.rem = remI.value ? new Date(remI.value).getTime() : 0; if (it.rem) askNotif(); touch(); } });
    const repS = el('select', { 'aria-label': tr('Répéter') }); opts(repS, REP.map(([v, t]) => [v, tr(t)])); repS.value = it.rep || ''; repS.onchange = () => { it.rep = repS.value; touch(); };
    c.remSet = () => { remI.value = it.rem ? toLocalInput(it.rem) : ''; }; c.dueSet = () => { setDay(); };
    c.last = it.body || '';
    const prio = el('select', { 'aria-label': tr('Priorité') }); opts(prio, PB_PRIO.map(([v, t]) => [v, tr(t)])); prio.value = String(it.prio | 0); prio.onchange = () => { it.prio = +prio.value; touch(); };
    const done = el('input', { type: 'checkbox', className: 'pb-done', checked: !!it.done, 'aria-label': tr('Terminée'), onchange: () => { if (done.checked && recur(it)) { done.checked = false; setDay(); c.remSet(); toast(fill('Tâche récurrente : prochaine échéance le {0}.', pbDateLong(it.due.slice(0, 10))), 5000); touch(); return; } it.done = done.checked ? 1 : 0; touch(); } });
    const tags = el('div', { className: 'pb-tags' }), tin = el('input', { placeholder: 'Ajouter une étiquette…', 'aria-label': 'Étiquette', maxLength: 30, list: 'pb-tl' });
    const drawTags = () => tags.replaceChildren(...it.tags.map(g => el('span', { className: 'pb-tag x' }, el('span', { nt: 1, textContent: '#' + g }), el('button', { type: 'button', 'aria-label': tr('Retirer') + ' ' + g, onclick: () => { it.tags = it.tags.filter(x => x !== g); drawTags(); touch(); } }, '×'))), tin);
    const addTag = () => { const g = tin.value.trim().replace(/^#/, '').replace(/[,;]/g, '').slice(0, 30); if (g && !it.tags.includes(g) && it.tags.length < 30) { it.tags.push(g); touch(); } tin.value = ''; drawTags(); tin.focus(); };
    tin.onkeydown = e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } else if (e.key === 'Backspace' && !tin.value && it.tags.length) { it.tags.pop(); drawTags(); touch(); } }; tin.onblur = () => { if (tin.value.trim()) addTag(); };
    const dl = el('datalist', { id: 'pb-tl' }, ...[...(stats ? curStats().tags.keys() : [])].slice(0, 200).map(g => el('option', { value: g })));
    /* éditeur riche */
    const host = {
      att: { add: async (file, name, onprog, inline) => { const a = await MEMO.attAdd(file, name, onprog); a.inl = inline ? 1 : 0; it.att.push(a); touch(); drawAtt(); return a; }, url: async id => { const a = it.att.find(x => x.id === id); if (!a) throw new Error('introuvable'); return URL.createObjectURL(await MEMO.attBlob(a)); }, open: id => { const a = it.att.find(x => x.id === id); if (a) openAtt(a); } },
      print: async () => { await saveCur(true); memoPrintOne(it); }, exportDlg: async () => { await saveCur(true); memoExportOne(it); }, open: id => openItem(id), curId: () => it.id, templates: tplDlg, getBody: () => (c.ed ? c.ed.getHtml() : it.body),
      pick: { files: memoPickFiles, drive: memoDrivePick }, onchange: (h, blur) => { if (S.cur !== c) return; if (h !== it.body) { it.body = h; touch(); } if (blur) saveCur(); }
    };
    const ed = c.ed = memoEditor(host, it.body); if (ro_) ed.readOnly(true);
    const bl = [...MEMO.cat.values()].filter(m => !m.del && !m.trash && m.lk && m.lk.includes(it.id)).sort((a, b) => b.mod - a.mod);
    const blBox = bl.length ? el('div', { className: 'pb-bl' }, el('b', { textContent: fill('Notes qui pointent ici ({0})', bl.length) }), el('div', { className: 'pb-blr' }, ...bl.slice(0, 30).map(m => el('button', { type: 'button', className: 'lnk', nt: 1, textContent: ttl(m), onclick: () => openItem(m.id) })))) : null;
    /* pièces jointes */
    const attBox = el('div', { className: 'pb-att' });
    const drawAtt = () => {
      const list = it.att.filter(a => !a.inl);
      attBox.replaceChildren(el('div', { className: 'row tight' }, el('b', { textContent: list.length ? fill('Pièces jointes ({0})', list.length) : 'Pièces jointes' }), el('span', { className: 'grow' }), ro_ ? null : btn('Joindre un fichier', 'paperclip', attachDlg, 'sm')),
        ...list.map(a => el('div', { className: 'pb-ar' }, ico('file', 16), el('button', { type: 'button', className: 'lnk grow', title: a.name, nt: 1, onclick: () => openAtt(a) }, a.name), el('small', { className: 'mut', nt: 1, textContent: fmtSize(a.size) }), btn('', 'download', async () => { try { download(await MEMO.attBlob(a), a.name); } catch (e) { toast(e.message, 6000); } }, 'sm', 'Télécharger'),
          ro_ ? null : btn('', 'trash', async () => { if (!await confirmBox('Retirer cette pièce jointe ? Le fichier chiffré est supprimé des lecteurs.', 'Retirer', true)) return; it.att = it.att.filter(x => x.id !== a.id); ed.el.querySelectorAll('a.atc[data-att="' + a.id + '"]').forEach(x => x.remove()); MEMO.attForget(a.id, a.n, it.id); touch(); drawAtt(); }, 'sm dng', 'Retirer'))));
    };
    const attachDlg = async () => {
      const r = await new Promise(res => { const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { ov.remove(); res(null); } } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Joindre un fichier') }, el('h3', { textContent: 'Joindre un fichier' }), el('p', { className: 'mut', textContent: 'Document, vidéo, musique… tous les formats. Le fichier est chiffré puis copié dans vos lecteurs WebDAV.' }), btn('Depuis cet appareil', 'upload', () => { ov.remove(); res('dev'); }, 'wide pri'), btn('Depuis un lecteur WebDAV', 'cloud', () => { ov.remove(); res('dav'); }, 'wide'), el('div', { className: 'row end' }, btn('Annuler', '', () => { ov.remove(); res(null); })))); document.body.append(ov); ov.querySelector('button').focus(); });
      try { const files = r === 'dev' ? await memoPickFiles('', true) : r === 'dav' ? [await memoDrivePick('any')].filter(Boolean) : []; for (const f of files) { const t = toast('Chiffrement et envoi…', 0); try { const a = await MEMO.attAdd(f, f.name, p => t.set(tr('Chiffrement et envoi : {0} %').replace('{0}', Math.round(p * 100)))); a.inl = 0; it.att.push(a); touch(); drawAtt(); await memoArchivePicked(f); } finally { t.close(); } } } catch (e) { toast(e.message, 7000); }
    };
    drawAtt(); drawTags(); setDay();
    const more = btn('', 'dots', e => itemMenu(e.currentTarget, c), 'pb-ib', 'Actions');
    /* petits écrans : rappel, jour, dossier, étiquettes repliés sous un seul bandeau ; le choix est mémorisé */
    const mtgl = el('button', { type: 'button', className: 'pb-mtgl', title: 'Afficher ou masquer rappel, jour, dossier et étiquettes' });
    const mtglLabel = () => { const o = meta.classList.contains('open'); mtgl.textContent = tr('Rappel, jour, dossier') + (o ? '  ▴' : '  ▾'); mtgl.setAttribute('aria-expanded', o ? 'true' : 'false'); };
    const meta = el('div', { className: 'pb-meta' }, mtgl,
      isT ? el('label', { className: 'row tight pb-ck2' }, done, el('span', { textContent: 'Terminée' })) : null,
      el('div', { className: 'pb-mf' }, el('span', { className: 'mut', textContent: 'Rappel' }), remI, repS),
      el('div', { className: 'pb-mf' }, el('span', { className: 'mut', textContent: isT ? 'Échéance' : 'Jour' }), dayB, isT ? timeI : null),
      isT ? el('label', { className: 'pb-mf' }, el('span', { className: 'mut', textContent: 'Priorité' }), prio) : el('label', { className: 'pb-mf' }, el('span', { className: 'mut', textContent: 'Dossier' }), fsel), tags, dl);
    try { if (localStorage.getItem('pb.meta') === '1') meta.classList.add('open'); } catch { /* sans mémoire */ }
    mtglLabel();
    mtgl.onclick = () => { meta.classList.toggle('open'); mtglLabel(); try { localStorage.setItem('pb.meta', meta.classList.contains('open') ? '1' : '0'); } catch { /* ok */ } };
    rc(el_.edit, el('div', { className: 'pb-eh row tight' }, btn('', 'back', () => { saveCur().then(() => { S.pane = 'list'; paneUpd(); }); }, 'pb-ib pb-bk', 'Retour à la liste'), title, c.saved, more),
      ro_ ? el('div', { className: 'pb-trashbar row tight' }, el('span', { className: 'grow', textContent: it.t === 'f' ? 'Ce dossier (et tout son contenu) est dans la corbeille.' : 'Cet élément est dans la corbeille.' }), btn('Restaurer', 'refresh', () => restoreItem(it.id), 'pri sm'), btn('Supprimer définitivement', 'trash', async () => { if (await confirmBox(it.t === 'f' ? 'Supprimer définitivement ce dossier et tout son contenu ? Cette action est irréversible.' : 'Supprimer définitivement ? Cette action est irréversible.', 'Supprimer', true)) { await purgeItem(it.id); closeItem(); } }, 'dng sm')) : null,
      meta, el('div', { className: 'pb-ew' }, ed.root), attBox, blBox);
    markSel(it.id); c.saved.textContent = fresh ? '' : '✓ ' + pbAgo(it.mod);
    el_.edit.querySelector('.pb-ew').addEventListener('click', e => { if (e.target.classList.contains('pb-ew')) ed.focus(); });
  }
  async function saveCur(final) {
    const c = S.cur; if (!c || !c.dirty) return; clearTimeout(c.t); c.dirty = false; const it = c.it;
    it.body = c.ed.flush(); if (c.fresh && !hasText(it)) { return; }
    if (c.last != null && c.last !== it.body) { const h = it.hist || []; if ((!h.length || Date.now() - h[0].t > 600000) && c.last.trim() && c.last.length < 400000) { h.unshift({ t: Date.now(), ti: it.title, b: c.last }); let sz = 0; it.hist = h.slice(0, 12).filter(v => (sz += v.b.length) < 1500000); } c.last = it.body; }
    { const lk = [...new DOMParser().parseFromString('<body>' + it.body + '</body>', 'text/html').querySelectorAll('a.nl')].map(a => a.getAttribute('data-id')).filter((x, i, a) => x && x !== it.id && a.indexOf(x) === i); it.lk = lk; }
    try { await MEMO.put(it); c.fresh = false; c.saved.textContent = '✓ ' + tr('Enregistré'); if (final) await prune(it); stats = null; } catch (e) { c.dirty = true; toast(e.message, 6000); } statusDraw();
  }
  async function prune(it) {   // images et miniatures insérées puis supprimées du texte : leurs fichiers chiffrés sont retirés
    const used = memoUsed(it.body), drop = it.att.filter(a => a.inl && !used.has(a.id)); if (!drop.length) return;
    it.att = it.att.filter(a => !drop.includes(a)); for (const a of drop) MEMO.attForget(a.id, a.n, it.id); await MEMO.put(it);
  }
  /* ===================== Rappels, tâches récurrentes ===================== */
  const REP = [['', 'Ne pas répéter'], ['d', 'Chaque jour'], ['w', 'Chaque semaine'], ['m', 'Chaque mois'], ['y', 'Chaque année']];
  const addRep = (d, rep) => { const x = new Date(d); if (rep === 'd') x.setDate(x.getDate() + 1); else if (rep === 'w') x.setDate(x.getDate() + 7); else if (rep === 'm') x.setMonth(x.getMonth() + 1); else if (rep === 'y') x.setFullYear(x.getFullYear() + 1); return x; };
  const toLocalInput = ts => { const d = new Date(ts); return iso(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  function askNotif() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(p => toast(p === 'granted' ? 'Notifications activées : elles apparaissent tant que Pense-Bête est ouvert.' : 'Notifications refusées : le rappel s’affichera dans Pense-Bête.', 6000)).catch(() => {}); }
  async function fireRem() {
    if (MEMO.status() !== 'open') return; const now = Date.now(), due = [];
    for (const m of MEMO.cat.values()) if (m.rem && m.rem <= now && !m.del && !m.trash && (m.t === 'n' || (m.t === 'k' && !m.done))) due.push(m);
    const fired = [];
    for (const m of due.slice(0, 20)) {
      try {
        const x = S.cur && S.cur.it.id === m.id ? S.cur.it : await MEMO.get(m.id); if (!x || !x.rem || x.rem > now) continue;
        if (x.rep) { let t = new Date(x.rem), g = 0; while (t.getTime() <= now && g++ < 4000) t = addRep(t, x.rep); x.rem = t.getTime(); } else x.rem = 0;
        await MEMO.put(x); if (S.cur && S.cur.it.id === x.id && S.cur.remSet) S.cur.remSet(); fired.push(x);
      } catch { /* au prochain passage */ }
    }
    if (!fired.length) return;
    for (const x of fired.slice(0, 3)) {
      toastAct('⏰ ' + (x.title || tr('Sans titre')), tr('Ouvrir'), () => openItem(x.id), 30000);
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('⏰ ' + (x.title || 'Pense-Bête'), { body: tr(x.t === 'k' ? 'Rappel de tâche' : 'Rappel de note'), tag: x.id }); } catch { /* non supporté */ }
    }
    if (fired.length > 3) toastAct(fill('{0} autres rappels sont arrivés à échéance.', pbNum(fired.length - 3)), tr('Voir'), () => go('today'), 30000);
  }
  function recur(x) {   // tâche récurrente terminée : reportée à la prochaine date au lieu d'être fermée
    if (x.t !== 'k' || !x.rep || !x.due) return false;
    const today = isoToday(), d0 = new Date(x.due.slice(0, 10) + 'T12:00:00'); let d = addRep(d0, x.rep), g = 0; while (iso(d) < today && g++ < 4000) d = addRep(d, x.rep);
    if (x.rem) x.rem += d.getTime() - d0.getTime(); x.due = iso(d) + x.due.slice(10); x.done = 0; x.doneAt = 0; return true;
  }
  /* ===================== Modèles ===================== */
  function tplDlg(cb) {
    const mine = [...MEMO.cat.values()].filter(m => m.t === 'm' && !m.del).sort((a, b) => cmpU(ttl(a), ttl(b)));
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') ov.remove(); } }), box = el('div', { className: 'dlg pb-tpl', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Modèles') }); ov.append(box);
    const pick = (h, kind) => { ov.remove(); cb(h, kind); };
    box.append(el('h3', { textContent: 'Choisir un modèle' }), el('div', { className: 'pb-tl2' }, ...MEMO_TPL.map(t => el('button', { type: 'button', className: 'pb-tpi', onclick: () => pick(t.h, t.t) }, ico(t.t === 'k' ? 'tasks' : 'note', 16), el('span', { textContent: t.n })))),
      mine.length ? el('div', { className: 'pb-sh', textContent: tr('Mes modèles') }) : null,
      mine.length ? el('div', { className: 'pb-tl2' }, ...mine.map(m => el('div', { className: 'row tight' }, el('button', { type: 'button', className: 'pb-tpi grow', onclick: async () => { const x = await MEMO.get(m.id); pick(x.body, x.tt || 'n'); } }, ico('note', 16), el('span', { nt: 1, textContent: ttl(m) })), btn('', 'trash', async () => { if (await confirmBox('Supprimer ce modèle ?', 'Supprimer', true)) { await MEMO.remove(m.id); ov.remove(); tplDlg(cb); } }, 'sm dng', 'Supprimer ce modèle')))) : null,
      el('div', { className: 'row end' }, btn('Annuler', '', () => ov.remove())));
    document.body.append(ov); box.querySelector('button').focus();
  }
  async function saveTpl(it) {
    const v = await dialog('Enregistrer comme modèle', [{ k: 'n', label: 'Nom du modèle', value: it.title || '', max: 80, req: true }], 'Enregistrer', { note: 'Le texte et la mise en forme sont gardés ; les images, vidéos et pièces jointes ne le sont pas.' }); if (!v) return;
    const d = new DOMParser().parseFromString('<body>' + (it.body || '') + '</body>', 'text/html'); d.querySelectorAll('img,a.atc,a.mvc,.pbx').forEach(n => n.remove());
    await MEMO.put(MEMO.newItem('m', { title: v.n.trim(), body: memoClean(d.body.innerHTML), tt: it.t, folder: '' })); toast('Modèle enregistré.', 2500);
  }
  function fromTpl() { tplDlg((h, kind) => { const x = kind === 'k' ? { due: S.view === 'today' ? isoToday() : '' } : S.view === 'notes' && S.folder && S.folder !== '*' ? { folder: S.folder } : S.view === 'today' ? { day: isoToday() } : {}; saveCur().then(() => openFresh(MEMO.newItem(kind === 'k' ? 'k' : 'n', { ...x, body: memoClean(memoTplFill(h)) }))); }); }
  /* ===================== Historique des versions ===================== */
  function histDlg(it) {
    const h = it.hist || []; if (!h.length) return toast('Pas encore de version antérieure : elles sont enregistrées au fil de vos modifications.', 5000);
    const txt = b => { const d = new DOMParser().parseFromString('<body>' + b + '</body>', 'text/html'); return (d.body.innerText || d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') ov.remove(); } }), prev = el('pre', { className: 'pb-hp', nt: 1 }); let sel = 0;
    const rows = h.map((v, i) => el('button', { type: 'button', className: 'pb-hr' + (i === 0 ? ' on' : ''), onclick: () => { sel = i; rows.forEach((r, j) => r.classList.toggle('on', j === i)); prev.textContent = txt(v.b).slice(0, 3000) || '—'; } }, el('b', { nt: 1, textContent: new Date(v.t).toLocaleString(typeof LANG !== 'undefined' && LANG !== 'tet' ? LANG : 'pt') }), el('small', { className: 'mut', nt: 1, textContent: txt(v.b).slice(0, 70) })));
    prev.textContent = txt(h[0].b).slice(0, 3000) || '—';
    ov.append(el('div', { className: 'dlg pb-hd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Historique des versions') }, el('h3', { textContent: 'Historique des versions' }), el('p', { className: 'mut', textContent: 'Versions antérieures de cette note, chiffrées avec elle (une toutes les 10 minutes de travail, 12 au plus). Les images et pièces jointes ne sont pas dupliquées.' }),
      el('div', { className: 'pb-hl' }, el('div', { className: 'pb-hrs' }, ...rows), prev),
      el('div', { className: 'row end' }, btn('Fermer', '', () => ov.remove()), btn('Copier le texte', 'copy', () => memoCopyText(txt(h[sel].b))), btn('Restaurer cette version', 'refresh', async () => {
        if (!await confirmBox('Remplacer le contenu actuel par cette version ? Le contenu actuel est gardé dans l’historique.', 'Restaurer')) return; ov.remove(); const c = S.cur; if (!c || c.it !== it) return;
        await saveCur(true); const v = h[sel]; it.hist = [{ t: Date.now(), ti: it.title, b: it.body }, ...(it.hist || [])].slice(0, 12); it.body = v.b; if (v.ti) it.title = v.ti; await MEMO.put(it); mount(it, false); toast('Version restaurée.', 3000);
      }, 'pri'))));
    document.body.append(ov); ov.querySelector('.pb-hr').focus();
  }
  /* ===================== Menus clic droit : notes, tâches, dossiers, liste ===================== */
  async function withItem(id, fn) { if (S.cur && S.cur.it.id === id) await saveCur(true); const x = await MEMO.get(id); if (!x) return; await fn(x); await MEMO.put(x); if (S.cur && S.cur.it.id === id) { const y = await MEMO.get(id); if (y) mount(y, false); } }
  function listCtx(e) {
    if (e.shiftKey) return; const r = e.target.closest('.pb-row'); e.preventDefault(); const kb = !e.pointerType && !e.clientX && !e.clientY, b = e.target.getBoundingClientRect(), x = kb ? b.left : e.clientX, y = kb ? b.bottom : e.clientY;
    if (!r) { if (S.view === 'trash') return; return memoPop(x, y, [{ t: 'Nouvelle note', i: 'notes', f: () => newNote(S.view === 'notes' && S.folder && S.folder !== '*' ? { folder: S.folder } : S.view === 'today' ? { day: isoToday() } : S.view === 'cal' ? { day: S.day } : {}) }, { t: 'Nouvelle tâche', i: 'tasks', f: () => newTask(S.view === 'today' ? { due: isoToday() } : S.view === 'cal' ? { due: S.day } : {}) }, { t: 'Nouvelle note ou tâche depuis un modèle…', i: 'copy', f: fromTpl }, { t: 'Nouveau dossier', i: 'newf', f: () => newFolder(S.view === 'notes' ? S.folder : '') }, null, { t: 'Exporter…', i: 'download', f: () => memoExportDlg(app) }], { kb }); }
    const id = r.dataset.id, m = MEMO.cat.get(id); if (!m) return;
    const isT = m.t === 'k', isF = m.t === 'f';
    memoPop(x, y, m.trash ? [isF ? false : { t: 'Ouvrir', i: 'ext', f: () => openItem(id) }, { t: 'Restaurer', i: 'refresh', f: () => restoreItem(id) }, null, { t: 'Supprimer définitivement', i: 'trash', f: async () => { if (await confirmBox(isF ? 'Supprimer définitivement ce dossier et tout son contenu ? Cette action est irréversible.' : 'Supprimer définitivement ? Cette action est irréversible.', 'Supprimer', true)) { if (S.cur && S.cur.it.id === id) closeItem(); await purgeItem(id); } } }] : [
      { t: 'Ouvrir', i: 'ext', f: () => openItem(id) },
      isT ? { t: m.done ? 'Marquer comme à faire' : 'Marquer comme terminée', i: 'check', f: () => toggleDone(id, !m.done) } : false,
      { t: m.pin ? 'Désépingler' : 'Épingler', i: 'pinned', f: () => withItem(id, it => { it.pin = it.pin ? 0 : 1; }) },
      !isT ? { t: 'Déplacer vers un dossier…', i: 'move', f: async () => { const v = await dialog('Déplacer vers un dossier', [{ k: 'f', type: 'select', label: 'Dossier', options: [['', tr('Sans dossier')], ...flatFolders()], value: m.folder || '' }], 'Déplacer'); if (v) await moveTo(id, v.f); } } : false,
      null, { t: 'Dupliquer', i: 'copy', f: async () => { if (S.cur && S.cur.it.id === id) await saveCur(true); const it = await MEMO.get(id), d = { ...it, id: uid(), title: it.title + ' ' + tr('(copie)'), att: [], hist: [] }; delete d.rev; delete d.anc; delete d.base; delete d.cr; await MEMO.put(d); toast('Copie créée (sans les pièces jointes).', 3000); openItem(d.id); } },
      { t: 'Copier pour une autre application', i: 'copy', f: async () => { if (S.cur && S.cur.it.id === id) await saveCur(true); memoCopyItem(await MEMO.get(id)); } },
      { t: 'Imprimer…', i: 'print', f: async () => { if (S.cur && S.cur.it.id === id) await saveCur(true); memoPrintOne(await MEMO.get(id)); } },
      { t: 'Exporter (PDF, Word, TXT…)…', i: 'download', f: async () => { if (S.cur && S.cur.it.id === id) await saveCur(true); memoExportOne(await MEMO.get(id)); } },
      null, { t: 'Mettre à la corbeille', i: 'trash', f: () => { if (S.cur && S.cur.it.id === id) { S.cur.dirty = false; closeItem(); } return withItem(id, it => { it.trash = 1; }).then(() => toast('Placée dans la corbeille.', 2500)); } }], { kb });
  }
  function sideCtx(e) {
    if (e.shiftKey) return; const f = e.target.closest('.pb-fn'); if (!f || !f.dataset.id) return; e.preventDefault(); const id = f.dataset.id, kb = !e.pointerType && !e.clientX && !e.clientY, b = f.getBoundingClientRect();
    memoPop(kb ? b.left : e.clientX, kb ? b.bottom : e.clientY, [{ t: 'Ouvrir le dossier', i: 'folder', f: () => { S.open.add(id); go('notes', { folder: id }); } }, { t: 'Nouvelle note dans ce dossier', i: 'notes', f: () => newNote({ folder: id }) }, { t: 'Nouveau sous-dossier', i: 'newf', f: () => newFolder(id) }, null, { t: 'Renommer…', i: 'edit', f: () => renameFolder(id) }, { t: 'Supprimer le dossier…', i: 'trash', f: () => deleteFolder(id) }, null, ...folderLockItems(id)], { kb });
  }
  /* ----- menu ⋯ d'un élément ----- */
  function itemMenu(anchor, c) {
    const it = c.it, items = [
      [it.pin ? 'Désépingler' : 'Épingler', 'pinned', () => { it.pin = it.pin ? 0 : 1; c.dirty = true; saveCur(); }],
      ['Dupliquer', 'copy', async () => { await saveCur(true); const d = { ...it, id: uid(), title: it.title + ' ' + tr('(copie)'), att: [] }; delete d.rev; delete d.anc; delete d.base; delete d.cr; await MEMO.put(d); toast('Copie créée (sans les pièces jointes).', 3000); openItem(d.id); }],
      ['Copier pour une autre application', 'copy', async () => { await saveCur(true); memoCopyItem(it); }],
      ['Exporter cet élément…', 'download', async () => { await saveCur(true); memoExportOne(it); }],
      ['Imprimer / PDF', 'print', async () => { await saveCur(true); memoPrintOne(it); }],
      ['Historique des versions…', 'refresh', async () => { await saveCur(true); histDlg(it); }],
      ['Enregistrer comme modèle…', 'copy', async () => { await saveCur(true); saveTpl(it); }],
      it.trash ? null : ['Mettre à la corbeille', 'trash', async () => { await saveCur(true); it.trash = 1; await MEMO.put(it); closeItem(); toast('Placée dans la corbeille.', 2500); }]].filter(Boolean);
    const m = el('div', { className: 'pb-menu-pop', role: 'menu' }, ...items.map(([t, i, f]) => el('button', { type: 'button', role: 'menuitem', onclick: () => { m.remove(); f(); } }, ico(i, 16), el('span', { textContent: t }))));
    const r = anchor.getBoundingClientRect(), rr = root.getBoundingClientRect(); m.style.top = (r.bottom - rr.top + 4) + 'px'; m.style.right = Math.max(4, rr.right - r.right) + 'px'; root.append(m);
    const off = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } }; setTimeout(() => document.addEventListener('pointerdown', off, true), 0); m.querySelector('button').focus();
  }
  /* ----- ouvrir une pièce jointe ----- */
  async function openAtt(a) {
    const t = toast('Ouverture du fichier…', 0); let blob;
    try { blob = await MEMO.attBlob(a, p => t.set(tr('Chargement : {0} %').replace('{0}', Math.round(p * 100)))); } catch (e) { t.close(); return toast(e.message, 7000); } t.close();
    const ty = a.type || blob.type || '', e0 = ext(a.name), u = URL.createObjectURL(blob); let view = null;
    if (/^image\//.test(ty)) view = el('img', { src: u, alt: a.name, className: 'pb-pv' });
    else if (/^video\//.test(ty) || /^(mp4|webm|ogv|mov|m4v)$/.test(e0)) view = el('video', { src: u, controls: true, className: 'pb-pv' });
    else if (/^audio\//.test(ty) || /^(mp3|ogg|oga|wav|flac|m4a|aac|opus)$/.test(e0)) view = el('audio', { src: u, controls: true, className: 'pb-pa' });
    else if (/pdf/.test(ty) || e0 === 'pdf') view = el('iframe', { src: u, className: 'pb-pf', title: a.name });
    else if (/^text\//.test(ty) || /^(txt|md|csv|json|log|xml|html?|css|js)$/.test(e0)) { view = el('pre', { className: 'pb-pt', nt: 1 }); view.textContent = (await blob.text()).slice(0, 200000); }
    if (!view) { download(blob, a.name); URL.revokeObjectURL(u); return; }
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') close(); } }, el('div', { className: 'dlg pb-pvd', role: 'dialog', 'aria-modal': 'true', 'aria-label': a.name }, el('h3', { nt: 1, textContent: a.name }), view, el('div', { className: 'row end' }, btn('Télécharger', 'download', () => download(blob, a.name)), btn('Fermer', 'x', () => close(), 'pri'))));
    const close = () => { ov.remove(); URL.revokeObjectURL(u); }; document.body.append(ov); ov.querySelector('button.pri').focus();
  }

  /* au démarrage (nouvel onglet, rechargement, page autonome) : relire les coffres déjà présents sur cet appareil, pour proposer directement mot de passe / clé d’accès au lieu de « Créer » ou « Retrouver » */
  if (MEMO.status() === 'new') MEMO.init().catch(() => { /* stockage indisponible : écran d’accueil */ }).then(() => gate()); else gate();
  return app;
}
