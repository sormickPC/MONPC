'use strict';
/* games.js — application intégrée « Jeux en ligne ».
   Vous enregistrez le lien direct d'un jeu jouable dans le navigateur (n'importe quel site), sa miniature et une catégorie ;
   un clic sur la miniature ouvre le jeu dans un nouvel onglet. Recherche par mot, filtre par catégorie, sélection multiple, export / import.
   Repose sur les mêmes briques que « Playlist Medias » (playlist.js), déjà chargé avant ce fichier : thumbPut/thumbGet (miniatures
   dans IndexedDB, non chiffrées), vpMakeThumb, vpFetchImg, vpAutoThumb (détection automatique de l'image d'un lien), vpGrabScreen
   et vpCropper (capture d'une zone d'un onglet), blobDataUrl.

   Stockage (aucun serveur) :
   - liens, titres, catégories : dans le profil chiffré de l'utilisateur (D.games, 3 000 jeux au maximum), donc synchronisés
     avec vos sauvegardes cloud comme le reste du profil (accessibles depuis n'importe quel appareil) ;
   - miniatures : dans IndexedDB (comme pour la playlist), incluses dans la sauvegarde « média » du cloud (voir exportMedia
     / importMedia, étendues dans playlist.js pour couvrir aussi D.games). */

const GM_MAX = 3000, GM_PAGE = 48;
const GM = { w: null, urls: [] };

/* ---------- formulaire d'ajout / modification ---------- */
function gmForm(item, cats) {
  return new Promise(res => {
    const prev = document.activeElement; let blob = null, removed = false, shownUrl = null, tk = 0;
    const t = el('input', { placeholder: 'Titre', maxLength: 200, value: item ? item.title : '' });
    const u = el('input', { placeholder: 'Lien du jeu : https://…', maxLength: 2000, inputMode: 'url', autocapitalize: 'off', spellcheck: false, value: item ? item.url : '' });
    const lid = 'gmc' + uid().slice(0, 6), cat = el('input', { placeholder: 'Catégorie (ex. Puzzle, Course, Arcade)', maxLength: 40, list: lid, value: item ? item.cat : '' });
    const dl = el('datalist', { id: lid }, ...cats.map(c => el('option', { value: c })));
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', hidden: true });
    const pv = el('div', { className: 'vpimg vpprev' }), hint = el('small', { className: 'mut', textContent: 'Astuce : glissez une image ici ou collez-la (Ctrl+V).' });
    const done = v => { if (shownUrl) URL.revokeObjectURL(shownUrl); ov.remove(); if (prev && prev.focus) prev.focus(); res(v); };
    const showPrev = async () => {
      const my = ++tk; if (shownUrl) { URL.revokeObjectURL(shownUrl); shownUrl = null; }
      let b = blob; if (!b && item && item.p && !removed) b = await thumbGet(item.id).catch(() => null);
      if (my !== tk) return;
      if (!b) return pv.replaceChildren(el('span', { className: 'mut', textContent: 'Aucune image' }));
      shownUrl = URL.createObjectURL(b); pv.replaceChildren(el('img', { src: shownUrl, alt: 'Miniature' }));
    };
    const setImg = async f => { try { blob = await vpMakeThumb(f); removed = false; hint.textContent = tr('Image prête.'); showPrev(); } catch (e) { toast(e.message, 5000); } };
    const fromUrl = async (addr, quiet) => { try { blob = await vpFetchImg(addr); removed = false; hint.textContent = tr('Image récupérée.'); showPrev(); return true; } catch { if (!quiet) toast('Le site refuse le téléchargement de cette image : enregistrez-la sur votre appareil puis choisissez-la ici.', 7000); return false; } };
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) setImg(f); };
    /* image automatique : à la saisie / au collage du lien (sans écraser une image déjà choisie) ; le bouton « Détecter l'image du lien » force la recherche */
    let last = item ? item.url : '', pend = null, dk = 0;
    const detect = async manual => {
      let raw = u.value.trim(); if (!raw) { if (manual) toast('Collez d’abord le lien du jeu.'); return false; }
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
      if (!manual && raw === last) return false; last = raw;
      if (!httpUrl(raw)) return false;
      if (!manual && (blob || (item && item.p && !removed))) return false;
      const my = ++dk; hint.textContent = tr('Recherche de l’image…');
      const b = await vpAutoThumb(raw, null); if (my !== dk) return false;
      if (b && (manual || !blob)) { blob = b; removed = false; hint.textContent = tr('Miniature ajoutée automatiquement.'); showPrev(); return true; }
      hint.textContent = b ? '' : tr('Aucune image trouvée automatiquement : utilisez « Capturer une zone d’un onglet… » ou « Choisir une image… ».'); if (manual && !b) toast('Aucune image trouvée automatiquement pour ce lien.', 6000); return false;
    };
    u.onchange = () => { pend = detect(false); return pend; };
    u.onpaste = () => setTimeout(() => { if (u.value.trim()) u.onchange(); }, 30);
    const capture = async () => {
      let c; try { c = await vpGrabScreen(); } catch (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') toast(tr('Capture impossible : {0}').replace('{0}', e.message || e.name), 6000); return; }
      const b = await vpCropper(c); if (!b) return;
      try { blob = await vpMakeThumb(b); removed = false; hint.textContent = tr('Image prête.'); showPrev(); } catch (e) { toast(e.message, 5000); }
    };
    const submit = async () => {
      { const p = pend || detect(false); try { await p; } catch { /* sans image */ } }   // la miniature automatique en cours de recherche est attendue
      let raw = u.value.trim(); if (raw && !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
      const url = httpUrl(raw); if (!url) { toast('Lien invalide : une adresse http(s):// est requise.'); return u.focus(); }
      done({ title: (t.value.trim() || new URL(url).hostname).slice(0, 200), url, cat: cat.value.trim().slice(0, 40), blob, removed });
    };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'file') submit(); },
      ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) setImg(f); },
      onpaste: e => { const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => x.type.startsWith('image/')); if (it) { e.preventDefault(); setImg(it.getAsFile()); } } },
      el('div', { className: 'dlg vpform', role: 'dialog', 'aria-modal': 'true', 'aria-label': item ? 'Modifier' : 'Ajouter', style: 'width:min(520px,94vw)' },
        el('h3', { textContent: item ? 'Modifier' : 'Ajouter un jeu' }),
        el('label', { className: 'fld' }, el('span', { textContent: 'Lien du jeu' }), u), el('label', { className: 'fld' }, el('span', { textContent: 'Titre' }), t),
        el('label', { className: 'fld' }, el('span', { textContent: 'Catégorie' }), cat), dl,
        el('div', { className: 'row' }, pv, el('div', { className: 'col' },
          btn('Choisir une image…', 'image', () => file.click()),
          btn('Image depuis une adresse…', 'link', async () => { const r = await dialog('Image depuis une adresse', [{ k: 'a', label: 'Adresse de l’image (https://…)', req: true, max: 2000 }], 'Récupérer'); if (r) fromUrl(r.a.trim()); }),
          btn('Détecter l’image du lien', 'search', () => detect(true)),
          ...(vpCanCapture() ? [btn('Capturer une zone d’un onglet…', 'camera', capture)] : []),
          btn('Retirer l’image', 'trash', () => { blob = null; removed = true; hint.textContent = tr('Image retirée.'); showPrev(); }), file)),
        hint,
        el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), btn(item ? 'Enregistrer' : 'Ajouter', 'save', submit, 'pri'))));
    document.body.append(ov); showPrev(); u.focus();
  });
}

/* ---------- fenêtre « Jeux en ligne » ---------- */
function gamesWin() {
  if (GM.w && GM.w.isConnected) { GM.w.hidden = false; GM.w.style.zIndex = ++Z; return; }
  let shown = GM_PAGE, view = [], selMode = false, rtok = 0; const sel = new Set(), kc = new WeakMap();
  const key = it => { let k = kc.get(it); if (!k) { k = vpNorm(it.title + ' ' + it.cat + ' ' + hostOf(it.url) + ' ' + it.url); kc.set(it, k); } return k; };
  const cats = () => [...new Set(D.games.map(x => x.cat).filter(Boolean))].sort(cmpT);
  const q = el('input', { type: 'search', placeholder: 'Rechercher un jeu (titre, catégorie, site)…', maxLength: 100, className: 'grow', 'aria-label': 'Rechercher un jeu' });
  const catSel = el('select', { 'aria-label': 'Catégorie' }), sortSel = el('select', { 'aria-label': 'Tri' }); opts(sortSel, [['new', 'Plus récents'], ['old', 'Plus anciens'], ['az', 'Titre A → Z']]);
  const stat = el('small', { className: 'mut' }), grid = el('div', { className: 'vpgrid' }), moreB = btn('Afficher plus', 'down', () => more(), ''); moreB.hidden = true;
  const selB = btn('Sélectionner', 'check', () => { selMode = !selMode; if (!selMode) sel.clear(); render(); }, '', 'Cocher plusieurs jeux pour les supprimer ou les classer');
  const delB = btn('Supprimer', 'trash', () => del(D.games.filter(x => sel.has(x.id))), 'dng'), catB = btn('Catégorie…', 'edit', () => bulkCat()); delB.hidden = catB.hidden = true;
  const fillCats = () => { const cur = catSel.value; opts(catSel, [['', 'Toutes les catégories'], ...cats().map(c => ['c:' + c, c + ' (' + D.games.filter(x => x.cat === c).length + ')']), ['none', 'Sans catégorie']]); catSel.value = [...catSel.options].some(o => o.value === cur) ? cur : ''; };
  const compute = () => {
    const w = vpNorm(q.value).split(/\s+/).filter(Boolean), c = catSel.value;
    view = D.games.filter(x => (!c || (c === 'none' ? !x.cat : x.cat === c.slice(2))) && w.every(s => key(x).includes(s)));
    const s = sortSel.value; view.sort(s === 'az' ? (a, b) => a.title.localeCompare(b.title, uiLang(), { numeric: true, sensitivity: 'base' }) : s === 'old' ? (a, b) => a.t - b.t : (a, b) => b.t - a.t);
  };
  const revoke = () => { GM.urls.forEach(u => URL.revokeObjectURL(u)); GM.urls = []; };
  const card = it => {
    const box = el('div', { className: 'vpimg' }), my = rtok;
    const ph = () => box.replaceChildren(el('span', { className: 'vpph', style: 'background:linear-gradient(145deg,hsl(' + hue(it.title) + ' 55% 38%),hsl(' + ((hue(it.title) + 50) % 360) + ' 55% 24%))' }, ico('play', 34)));
    if (it.p) thumbGet(it.id).then(b => { if (my !== rtok) return; if (!b) return ph(); const u = URL.createObjectURL(b); GM.urls.push(u); box.replaceChildren(el('img', { src: u, alt: '', loading: 'lazy' })); }).catch(ph); else ph();
    const cb = selMode ? el('input', { type: 'checkbox', 'aria-label': 'Sélectionner ' + it.title, checked: sel.has(it.id), onclick: e => e.stopPropagation(), onchange: () => toggle(it, cb.checked) }) : null;
    const open = () => { if (selMode) { cb.checked = !cb.checked; toggle(it, cb.checked); } else openTab(it.url); };
    const c = el('div', { className: 'vpcard' + (sel.has(it.id) ? ' on' : ''), 'data-id': it.id },
      el('button', { type: 'button', className: 'vpopen', title: selMode ? 'Sélectionner' : 'Jouer dans un nouvel onglet', 'aria-label': (selMode ? 'Sélectionner « ' : 'Jouer à « ') + it.title + (selMode ? ' »' : ' » dans un nouvel onglet'), onclick: open }, box),
      cb && el('label', { className: 'vpsel' }, cb),
      el('div', { className: 'vpbody' }, el('b', { className: 'vpt', title: it.title, textContent: it.title }),
        el('div', { className: 'row tight' }, it.cat ? el('span', { className: 'chip', textContent: it.cat }) : null, el('small', { className: 'mut', nt: 1, textContent: hostOf(it.url) })),
        el('div', { className: 'row tight' }, btn('', 'edit', () => edit(it), '', 'Modifier'), btn('', 'trash', () => del([it]), 'dng', 'Supprimer'))));
    return c;
  };
  const toggle = (it, on) => { on ? sel.add(it.id) : sel.delete(it.id); const c = grid.querySelector('[data-id="' + CSS.escape(it.id) + '"]'); if (c) c.classList.toggle('on', on); upd(); };
  const upd = () => { delB.hidden = catB.hidden = !selMode; delB.lastChild.textContent = sel.size ? tr('Supprimer') + ' (' + sel.size + ')' : tr('Supprimer'); delB.disabled = catB.disabled = !sel.size; selB.lastChild.textContent = tr(selMode ? 'Terminer' : 'Sélectionner'); };
  const more = () => { const a = Math.min(shown, view.length), b = Math.min(shown + GM_PAGE, view.length); shown = b; grid.append(...view.slice(a, b).map(card)); moreB.hidden = shown >= view.length; moreB.lastChild.textContent = tr('Afficher plus') + ' (' + (view.length - shown) + ')'; };
  const render = () => {
    rtok++; revoke(); fillCats(); compute(); shown = Math.min(GM_PAGE, view.length); upd();
    stat.textContent = tr('{0} jeu(x)').replace('{0}', D.games.length) + (view.length !== D.games.length ? ' · ' + tr('{0} trouvé(s)').replace('{0}', view.length) : '') + (D.games.length >= GM_MAX ? ' · ' + tr('limite de {0} atteinte').replace('{0}', GM_MAX) : '');
    grid.replaceChildren(...(view.length ? view.slice(0, shown).map(card) : [el('p', { className: 'mut vpempty', textContent: D.games.length ? 'Aucun jeu ne correspond à cette recherche.' : 'Aucun jeu pour le moment. Cliquez sur « Ajouter » : collez le lien d’un jeu jouable dans le navigateur, ajoutez sa miniature (détectée automatiquement, capturée ou choisie) et une catégorie.' })]));
    moreB.hidden = shown >= view.length; moreB.lastChild.textContent = tr('Afficher plus') + ' (' + (view.length - shown) + ')';
  };
  const saveImg = async (it, r) => {
    try { if (r.blob) { await thumbPut(it.id, r.blob); it.p = true; } else if (r.removed && it.p) { await thumbDel([it.id]); it.p = false; } }
    catch { toast('Image non enregistrée : le stockage du navigateur est indisponible.', 6000); }
  };
  const add = async () => {
    if (D.games.length >= GM_MAX) return toast('Limite de ' + GM_MAX + ' jeux atteinte : supprimez-en avant d’en ajouter.', 6000);
    const r = await gmForm(null, [...new Set(D.games.map(x => x.cat).filter(Boolean))].sort(cmpT)); if (!r) return;
    const dup = D.games.find(x => x.url === r.url);
    if (dup && !(await confirmBox('Ce lien est déjà dans vos jeux (« ' + dup.title + ' »). L’ajouter quand même ?', 'Ajouter'))) return;
    const it = { id: uid(), title: r.title, url: r.url, cat: r.cat, t: Date.now(), p: false }; await saveImg(it, r);
    D.games.push(it); save(); render(); toast('Jeu ajouté.');
  };
  const edit = async it => {
    const r = await gmForm(it, [...new Set(D.games.map(x => x.cat).filter(Boolean))].sort(cmpT)); if (!r) return;
    it.title = r.title; it.url = r.url; it.cat = r.cat; kc.delete(it); await saveImg(it, r); save(); sel.delete(it.id); render();
  };
  const del = async items => {
    if (!items.length) return;
    if (!(await confirmBox(items.length === 1 ? 'Supprimer « ' + items[0].title + ' » (le lien et la miniature) ?' : 'Supprimer ces ' + items.length + ' jeux (liens et miniatures) ?', 'Supprimer', true))) return;
    const ids = new Set(items.map(x => x.id)); D.games = D.games.filter(x => !ids.has(x.id)); ids.forEach(i => sel.delete(i));
    thumbDel([...ids]).catch(() => {}); save(); render(); toast(items.length + ' jeu(x) supprimé(s).');
  };
  const bulkCat = async () => {
    const r = await dialog('Changer de catégorie', [{ k: 'c', label: 'Nouvelle catégorie (vide = aucune)', max: 40 }], 'Appliquer', { note: sel.size + ' jeu(x) sélectionné(s).' }); if (!r) return;
    for (const x of D.games) if (sel.has(x.id)) { x.cat = r.c.trim().slice(0, 40); kc.delete(x); } save(); render();
  };
  let qt = 0; q.oninput = () => { clearTimeout(qt); qt = setTimeout(render, 120); }; catSel.onchange = sortSel.onchange = render;
  GM.w = win('Jeux en ligne', 'play', [
    pin(el('div', { className: 'row' }, q, btn('Ajouter', 'plus', add, 'pri', 'Ajouter un jeu (lien, miniature, catégorie)'))),
    pin(el('div', { className: 'row tight' }, catSel, sortSel, selB, catB, delB, el('span', { className: 'grow' }))),
    stat, grid, el('div', { className: 'row center' }, moreB)
  ], { w: 880, h: 640, onclose: () => { rtok++; revoke(); GM.w = null; } });
  render();
}
