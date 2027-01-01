'use strict';
/* Adaptation du bureau à tous les écrans : smartphone, tablette, PC, grands écrans, TV et Smart TV.
   - html[data-dev] = phone | tablet | desktop | tv ; html[data-orient] = portrait | landscape ; html[data-input] = touch | mouse
   - --ui : facteur d'échelle de l'interface (1 sur PC ; plus grand sur TV et très grands écrans, vue de loin) ; le CSS (style.css, fin du fichier) l'utilise
   - les fenêtres ouvertes restent dans l'écran quand on le tourne ou le redimensionne ; les nouvelles fenêtres s'ouvrent à la taille de l'écran
   - TV : navigation à la télécommande (flèches + OK, touche Retour pour fermer la fenêtre au premier plan)
   Aucun réglage nécessaire. Type d'écran forcé possible (une TV non reconnue) : Réglages ou écran de connexion, ou localStorage « vd2.dev » = tv | desktop | tablet | phone. Taille forcée possible : localStorage « vd2.ui » = nombre entre 0.8 et 2.5 (vider pour revenir en automatique).
   - --ovp : marge de sécurité d'écran (0 à 0.1, soit 0 à 10 %), pour les TV qui rognent légèrement l'image (« overscan ») et cachent le bord des fenêtres/boutons ;
     automatique (3 % sur TV, 0 ailleurs), réglable dans Réglages ou via localStorage « vd2.ov » = nombre entre 0 et 10 (vider pour revenir en automatique). */
(() => {
  const root = document.documentElement;
  const UA = navigator.userAgent;
  const TV_UA = /smart-?tv|smarttv|hbbtv|tizen|web0s|webos|netcast|googletv|google tv|android tv|bravia|viera|aft[a-z]{1,3}\b|crkey|appletv|roku|vidaa|philipstv|opera tv|large screen|tv safari|sonydtv|ce-html/i.test(UA);
  const TV_UA2 = !/\bmobile\b/i.test(UA) && /mibox|mi box|mitv|amlogic|rockchip|tvbox|tv box|freebox|netgem|dune hd|maple|hisense|aquos|toshiba|vestel|\bstb\b|set-?top|\btv\b/i.test(UA);   // boîtiers et TV moins courants (jamais un téléphone : « Mobile »)
  let forced = 0; try { forced = parseFloat(localStorage.getItem('vd2.ui')) || 0; } catch { /* facultatif */ }
  const DEVS = ['tv', 'desktop', 'tablet', 'phone'];
  let forcedDev = ''; try { const f = localStorage.getItem('vd2.dev'); if (DEVS.includes(f)) forcedDev = f; } catch { /* facultatif */ }
  let ovForced = NaN; try { const v = parseFloat(localStorage.getItem('vd2.ov')); if (v >= 0 && v <= 10) ovForced = v; } catch { /* facultatif */ }
  let auto = { dev: 'desktop', why: '' };

  /* Type d'écran trouvé automatiquement + la raison (affichée dans Réglages → « Informations sur cet écran ») */
  function detect(w, h, coarse) {
    const small = Math.min(w, h), hoverNone = matchMedia('(hover:none)').matches;
    if (TV_UA) return { dev: 'tv', why: 'le navigateur se déclare TV (user-agent)' };
    if (TV_UA2) return { dev: 'tv', why: 'user-agent de boîtier ou TV' };
    if (/android/i.test(UA) && !/mobile/i.test(UA) && navigator.maxTouchPoints === 0 && w >= 900) return { dev: 'tv', why: 'Android sans écran tactile (boîtier / Android TV)' };
    if (matchMedia('(pointer:none)').matches && w >= 900) return { dev: 'tv', why: 'aucun pointeur (souris, doigt) détecté' };
    if (!coarse && w >= 3000) return { dev: 'tv', why: 'très grand écran sans tactile' };
    if (coarse && w >= 1700 && hoverNone && !/mobile|android|iphone|ipad/i.test(UA)) return { dev: 'tv', why: 'grand écran sans survol' };
    if (small < 600 && coarse) return { dev: 'phone', why: 'petit écran tactile' };
    if (w < 700) return { dev: 'phone', why: 'écran étroit' };
    if (coarse && w < 1200) return { dev: 'tablet', why: 'écran tactile moyen' };
    return { dev: 'desktop', why: 'écran d’ordinateur' };
  }
  function measure() {
    const w = innerWidth, h = innerHeight, coarse = matchMedia('(pointer:coarse)').matches || matchMedia('(hover:none)').matches;
    auto = detect(w, h, coarse);
    const dev = forcedDev || auto.dev;
    let ui = 1;
    if (dev === 'tv') { ui = Math.min(2.6, Math.max(1.5, w / 1280)); ui = Math.max(0.7, Math.min(ui, w / 820, h / 460)); }   // TV : grand, mais jamais au point que la barre des tâches ou les fenêtres ne tiennent plus (petite TV, fenêtre étroite, TV forcée sur un PC)
    else if (w >= 3000) ui = Math.min(2, w / 2000);
    else if (w >= 2400) ui = 1.2;
    if (forced >= 0.8 && forced <= 2.5) ui = forced;
    ui = Math.round(ui * 100) / 100;
    let ov = dev === 'tv' ? 3 : 0; if (!isNaN(ovForced)) ov = ovForced;   // marge de sécurité (overscan TV), en % de chaque côté
    root.dataset.dev = dev; root.dataset.orient = h >= w ? 'portrait' : 'landscape'; root.dataset.input = coarse ? 'touch' : 'mouse';
    root.style.setProperty('--ui', String(ui)); root.style.setProperty('--vh', h + 'px');
    root.style.setProperty('--ua', String(Math.round(appUi(ui) * 100) / 100));   // zoom des applications et du menu Démarrer (un peu moins que --ui)
    root.style.setProperty('--ovp', String(ov / 100));
    if (ui > 1.05) root.dataset.scale = '1'; else delete root.dataset.scale;
    schedBar(true);
    return ui;
  }
  /* Pour les Réglages et l'écran de connexion : informations sur l'écran, et choix manuel du type d'écran (TV, ordinateur, tablette, smartphone ; '' = automatique) */
  /* Barre des tâches : si ses boutons ne tiennent pas dans la largeur (petite TV, fenêtre étroite, nom d'utilisateur long, langue aux mots longs…),
     on la compacte par paliers (data-bar 1 à 4 : sans nom d'utilisateur, sans libellés, sans texte « Démarrer », sans horloge) au lieu de la faire défiler. */
  let barObs = null, barT = 0;
  function fitBar(reset) {
    const bar = document.getElementById('bar'), tk = document.getElementById('tasks'); root.classList.toggle('has-tasks', !!(tk && tk.children.length)); if (!bar || bar.hidden) return;
    if (!barObs) { barObs = new MutationObserver(() => schedBar(true)); barObs.observe(bar, { childList: true, subtree: true }); }
    const over = () => bar.scrollWidth > bar.clientWidth + 1;
    /* Fenêtres ouvertes : en ligne entre les icônes tant qu'il y a la place ; sinon (PC avec beaucoup de fenêtres, tablette, pliable, TV…) rangée à part au-dessus de la barre, comme sur smartphone. Mesuré barre « complète » (palier 0), à chaque changement de fenêtres ou de taille. */
    if (reset || !root.classList.contains('tk-row')) {
      const n = tk ? tk.children.length : 0, u = parseFloat(root.style.getPropertyValue('--ui')) || 1;
      root.classList.remove('tk-row'); delete root.dataset.bar;
      if (n && (tk.scrollWidth > tk.clientWidth + 1 || tk.clientWidth < Math.min(n, 3) * 112 * u)) root.classList.add('tk-row');
    }
    if (!reset && !over()) return;
    let l = reset ? 0 : +(root.dataset.bar || 0);
    for (; l <= 5; l++) { if (l) root.dataset.bar = String(l); else delete root.dataset.bar; if (!over()) break; }
  }
  const schedBar = reset => { clearTimeout(barT); barT = setTimeout(() => fitBar(reset), 60); };
  setInterval(() => fitBar(false), 1500);
  window.devInfo = () => ({ dev: root.dataset.dev, auto: auto.dev, why: auto.why, forced: forcedDev, w: innerWidth, h: innerHeight, dpr: Math.round(devicePixelRatio * 100) / 100, touch: navigator.maxTouchPoints, ptr: matchMedia('(pointer:fine)').matches ? 'fine' : matchMedia('(pointer:coarse)').matches ? 'coarse' : matchMedia('(pointer:none)').matches ? 'none' : '?', hover: matchMedia('(hover:hover)').matches, ua: UA });
  window.devForce = v => { forcedDev = DEVS.includes(v) ? v : ''; try { if (forcedDev) localStorage.setItem('vd2.dev', forcedDev); else localStorage.removeItem('vd2.dev'); } catch { /* facultatif */ } measure(); fitAll(); };
  window.ovInfo = () => (isNaN(ovForced) ? '' : String(ovForced));   // '' = automatique
  window.ovForce = v => { const n = parseFloat(v); ovForced = (n >= 0 && n <= 10) ? n : NaN; try { if (isNaN(ovForced)) localStorage.removeItem('vd2.ov'); else localStorage.setItem('vd2.ov', String(ovForced)); } catch { /* facultatif */ } measure(); fitAll(); };

  /* Les fenêtres libres (non agrandies) restent entièrement atteignables : dans le bureau, jamais plus grandes que lui */
  function fit(w) {
    if (!w || w.classList.contains('max') || w.hidden || root.dataset.dev === 'phone') return;
    const dk = document.getElementById('desk'); if (!dk) return;
    const dw = dk.clientWidth, dh = dk.clientHeight; if (!dw || !dh) return;
    const W = Math.min(w.offsetWidth, dw - 8), H = Math.min(w.offsetHeight, dh - 8);
    const L = Math.max(0, Math.min(w.offsetLeft, dw - W)), T = Math.max(0, Math.min(w.offsetTop, dh - H));
    if (W !== w.offsetWidth) w.style.width = W + 'px';
    if (H !== w.offsetHeight) w.style.height = H + 'px';
    if (L !== w.offsetLeft) w.style.left = L + 'px';
    if (T !== w.offsetTop) w.style.top = T + 'px';
  }
  /* Zoom propre à chaque fenêtre : l'application garde au moins ~700 × 400 px « logiques » (sinon, sur une TV dont l'écran logique est petit, tout paraît énorme) */
  const MINW = 740, MINH = 430;
  const appUi = ui => ui > 1.3 ? 1 + (ui - 1) * 0.5 : ui;   // les applications grossissent un peu moins que la barre et les icônes : plus de place utile dans la fenêtre
  function setWz(w) {
    if (!w || !w.classList || !w.classList.contains('win')) return;
    const bd = [...w.children].find(c => c.classList && c.classList.contains('bd')); if (!bd) return;
    let z = 1;
    if (!root.dataset.scale) { w.style.removeProperty('--wz'); w.style.removeProperty('--wh'); }
    else {
      const ui = parseFloat(root.style.getPropertyValue('--ui')) || 1, r = bd.getBoundingClientRect(), bar = document.getElementById('bar');
      if (!r.width || !r.height) return;
      const hpx = r.height - (w.classList.contains('max') ? (bar ? bar.offsetHeight : 0) + 12 : 0);
      z = Math.round(Math.max(0.8, Math.min(appUi(ui), r.width / MINW, hpx / MINH)) * 100) / 100;
      if (String(z) !== w.style.getPropertyValue('--wz')) w.style.setProperty('--wz', String(z));
      /* Clavier virtuel (de longue date) : toutes les touches doivent rester visibles, sans défilement.
         TV, toutes les fenêtres (nouveau) : sans souris ni clavier pour faire défiler, un bouton qui déborde du bas ou du haut
         devient inatteignable à la télécommande, quels que soient la taille et la forme de l'écran — on réduit donc le zoom
         jusqu'à ce que tout le contenu tienne sans défilement, comme pour le clavier (une liste interne qui défile, elle,
         reste atteignable via la navigation aux flèches, qui sait y entrer et en sortir : voir plus bas « scroller »). */
      if (w.classList.contains('kbw') || root.dataset.dev === 'tv') {
        for (let i = 0; i < 4; i++) {
          const ch = bd.clientHeight, sh = bd.scrollHeight; if (!(sh > ch + 2)) break;
          z = Math.max(0.5, Math.floor(z * ch / sh * 100) / 100 - 0.01); w.style.setProperty('--wz', String(z));
        }
      }
      w.style.setProperty('--wh', Math.max(120, Math.round(hpx / z)) + 'px');
    }
    if (w.classList.contains('split')) w.classList.toggle('narrow', w.clientWidth / z < 820);
  }
  const fitAll = () => document.querySelectorAll('#desk .win').forEach(w => { fit(w); setWz(w); });
  window.fitAll = fitAll;   // appelé par app.js (dstPaint) quand le bandeau #dst apparaît/disparaît : la place disponible en haut change, il faut réévaluer le zoom de chaque fenêtre (bouton du bas qui pourrait déborder sinon)

  /* Nouvelle fenêtre : taille adaptée à l'échelle de l'écran (TV, grand écran), puis recentrée */
  const seen = new WeakSet();
  function adopt(w) {
    if (seen.has(w) || !w.classList || !w.classList.contains('win')) return; seen.add(w);
    if (window.ResizeObserver) new ResizeObserver(() => setWz(w)).observe(w);
    const ui = parseFloat(root.style.getPropertyValue('--ui')) || 1;
    if (ui > 1.05 && !w.classList.contains('max')) {
      const dk = document.getElementById('desk'), dw = dk.clientWidth, dh = dk.clientHeight;
      const ap = appUi(ui), W = Math.min(Math.round(w.offsetWidth * ap), dw - 16), H = Math.min(Math.round(w.offsetHeight * ap), dh - 16);
      w.style.width = W + 'px'; w.style.height = H + 'px'; w.style.left = Math.max(0, Math.round((dw - W) / 2)) + 'px'; w.style.top = Math.max(0, Math.round((dh - H) / 2)) + 'px';
    }
    setWz(w);
  }
  function watchDesk() {
    const dk = document.getElementById('desk'); if (!dk) return false;
    new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => { if (n.nodeType === 1) adopt(n); }); }).observe(dk, { childList: true });
    return true;
  }

  /* Écran de connexion (mot de passe, code PIN) : la carte tient TOUJOURS en entier dans l'écran, sans avoir à faire défiler (TV à petit écran logique, fenêtre basse) */
  function fitLogin() {
    const L = document.getElementById('login'), c = L && !L.hidden && L.querySelector('.lg'); if (!c) return;
    c.classList.toggle('haspin', !!c.querySelector('.pinbox'));   // avec le pavé PIN et un écran bas : deux colonnes (voir style.css)
    c.style.zoom = '';
    const ov = parseFloat(root.style.getPropertyValue('--ovp')) || 0, h = c.offsetHeight, avail = innerHeight * (1 - 2 * ov) - 20;
    if (h > avail && h > 0) c.style.zoom = String(Math.max(0.4, Math.floor(avail / h * 100) / 100));
  }
  let ft = 0; const schedLogin = () => { cancelAnimationFrame(ft); ft = requestAnimationFrame(fitLogin); };
  function watchLogin() {
    const L = document.getElementById('login'); if (!L) return false;
    new MutationObserver(schedLogin).observe(L, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    addEventListener('resize', schedLogin); setTimeout(schedLogin, 400); return true;
  }
  if (!watchLogin()) document.addEventListener('DOMContentLoaded', watchLogin);

  let t = 0;
  const onSize = () => { clearTimeout(t); t = setTimeout(() => { measure(); fitAll(); }, 120); };
  measure();
  addEventListener('resize', onSize); addEventListener('orientationchange', onSize);
  if (window.visualViewport) visualViewport.addEventListener('resize', onSize);
  if (!watchDesk()) document.addEventListener('DOMContentLoaded', watchDesk);

  /* ---------- Masquage automatique de la barre des tâches (#bar, en bas) ----------
     Gagne de la place sur le bureau. Deux façons de la faire réapparaître, qui ne se gênent pas :
     - une souris détectée (root.dataset.input === 'mouse', posé par measure() — y compris un « curseur virtuel » de
       certaines télécommandes/TV, qui se comporte comme une vraie souris aux yeux du navigateur) : se masque dès que
       la souris s'en éloigne (moins d'une seconde), réapparaît dès qu'elle s'en approche de nouveau (par anticipation,
       pas besoin d'atteindre le bord exact) ou si un de ses éléments reçoit le focus (clavier, Tab) ;
     - une télécommande TV sans souris ni curseur (seulement les flèches) : masquée par défaut, elle réapparaît dès
       qu'une flèche Bas est pressée alors qu'il n'y a plus rien en dessous dans la fenêtre (on est déjà tout en bas),
       et se remasque dès que le focus en ressort (voir plus bas, section « Télécommande de TV »).
     Jamais sur tactile (mobile/tablette) : ni souris ni télécommande, aucun moyen fiable de la faire revenir, donc on
     n'y touche pas. #dst (bandeau de statut des lecteurs WebDAV, en haut) n'est volontairement pas concerné dans tous
     les cas : il reste toujours visible. */
  const bar = document.getElementById('bar');
  let barIn = true, barHT = 0, barH = 68;
  // Hauteur « normale » de la barre, mesurée tant qu'elle est visible : sert à déterminer la zone de survol qui la
  // refait apparaître (souris), sans dépendre de --bar qui, elle, est ramenée à 0 pendant le masquage (style.css)
  // pour que le fond d'écran et les fenêtres récupèrent vraiment tout l'espace libéré.
  const barMeasure = () => { const v = parseFloat(getComputedStyle(root).getPropertyValue('--bar')); if (v) barH = v; };
  function showBar() { if (!bar) return; barIn = true; clearTimeout(barHT); bar.classList.remove('ah'); root.classList.remove('bar-ah'); }
  function hideBarNow() { if (!bar) return; barIn = false; clearTimeout(barHT); bar.classList.add('ah'); root.classList.add('bar-ah'); }
  function hideBarSoon(delay) { if (!bar) return; barIn = false; clearTimeout(barHT); barHT = setTimeout(() => { bar.classList.add('ah'); root.classList.add('bar-ah'); }, delay); }
  if (bar) {
    function tick(e) {
      if (root.dataset.input !== 'mouse') {
        // Pas de souris : sur TV, la télécommande gère elle-même l'affichage (navigation aux flèches, plus bas) ;
        // ailleurs (tactile), jamais de moyen de la faire revenir, donc on la force visible, sans y toucher.
        if (root.dataset.dev !== 'tv' && !barIn) showBar();
        return;
      }
      if (barIn) barMeasure();
      const wantBar = e.clientY >= innerHeight - barH - 26 || bar.contains(document.activeElement);
      if (wantBar !== barIn) { if (wantBar) showBar(); else hideBarSoon(500); }
    }
    barMeasure();
    addEventListener('mousemove', tick, { passive: true });
    // Télécommande TV sans souris : masquée par défaut (laisse le temps à l'écran de s'installer).
    if (root.dataset.dev === 'tv' && root.dataset.input !== 'mouse') hideBarSoon(900);
  }

  /* ---------- Télécommande de TV : navigation spatiale aux flèches ---------- */
  const FOCUSABLE = 'button:not([disabled]),a[href],input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  const scroller = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 2) return p; } return null; };
  const usable = e => {
    if (e.closest('[hidden]')) return false;
    const sc = scroller(e);
    if (sc) {   // élément d'une liste qui défile (menu Démarrer…) : atteignable même hors de la partie visible, tant que la liste elle-même est visible au premier plan
      const sr = sc.getBoundingClientRect(), r0 = e.getBoundingClientRect();
      if (r0.width >= 6 && r0.height >= 6 && (r0.bottom < sr.top || r0.top > sr.bottom)) {
        if (sr.width < 6 || sr.height < 6 || sr.bottom < 0 || sr.top > innerHeight) return false;
        const t2 = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, sr.left + sr.width / 2)), Math.min(innerHeight - 1, Math.max(0, sr.top + sr.height / 2)));
        return !!t2 && (sc.contains(t2) || t2.contains(sc));
      }
      if (r0.width >= 6 && r0.height >= 6 && (r0.bottom > sr.bottom || r0.top < sr.top)) {   // à moitié masqué par le bord de la liste : on teste la partie visible
        const top0 = Math.max(r0.top, sr.top, 0), bot0 = Math.min(r0.bottom, sr.bottom, innerHeight);
        if (bot0 - top0 >= 4) {
          const t3 = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r0.left + r0.width / 2)), (top0 + bot0) / 2);
          return !!t3 && (t3 === e || e.contains(t3) || t3.contains(e));
        }
      }
    }
    const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
    if (e.closest('[hidden]')) return false;
    const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)), top = document.elementFromPoint(cx, cy);
    return !!top && (top === e || e.contains(top) || top.contains(e));   // pas masqué par une autre fenêtre
  };
  function nav(dir) {
    const a = document.activeElement, from = a && a !== document.body ? a.getBoundingClientRect() : null;
    const ov = [...document.querySelectorAll('.ov')].pop(), scope = ov || document;
    const list = [...scope.querySelectorAll(FOCUSABLE)].filter(e => e !== a && usable(e));
    if (!list.length) return false;
    if (!from) { const s = document.getElementById('startb'); (s && usable(s) ? s : list[0]).focus(); return true; }
    const cx = from.left + from.width / 2, cy = from.top + from.height / 2; let best = null, bs = Infinity;
    /* Dans une liste qui défile (verticalement, voir scroller()), on la parcourt d'abord en entier avant d'en sortir —
       seulement de haut en bas : Gauche/Droite ne restreignent jamais aux éléments de ce même défilement, sinon
       impossible de ressortir vers une colonne voisine qui défile elle aussi séparément (mise en page à 2 colonnes :
       App Store, Mes apps, Applications IA, Lecteur de musique…) — un bouton à gauche/droite dans la même ligne
       (ex. « + »/« x » à côté d'un titre de playlist) serait sans cela toujours préféré à la vraie colonne voisine. */
    const sc0 = a && scroller(a), same = (sc0 && /^Arrow(Up|Down)$/.test(dir)) ? list.filter(e => sc0.contains(e)) : [];
    const pick = L => { best = null; bs = Infinity; for (const e of L) {
      const r = e.getBoundingClientRect(), dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const along = dir === 'ArrowRight' ? dx : dir === 'ArrowLeft' ? -dx : dir === 'ArrowDown' ? dy : -dy, across = dir === 'ArrowRight' || dir === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
      if (along <= 2) continue;
      const sco = along + across * 2.2; if (sco < bs) { bs = sco; best = e; }
    } return best; };
    if (same.length && pick(same)) { best.focus({ preventScroll: false }); try { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ancien navigateur */ } return true; }
    for (const e of list) {
      const r = e.getBoundingClientRect(), dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const along = dir === 'ArrowRight' ? dx : dir === 'ArrowLeft' ? -dx : dir === 'ArrowDown' ? dy : -dy, across = dir === 'ArrowRight' || dir === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
      if (along <= 2) continue;
      const s = along + across * 2.2; if (s < bs) { bs = s; best = e; }
    }
    if (!best) return false;
    best.focus({ preventScroll: false }); try { best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ancien navigateur */ }
    return true;
  }
  /* Télécommande TV sans souris (voir plus haut) : #bar est masquée par défaut. Si la flèche Bas ne trouve plus rien
     en dessous (on est déjà tout en bas de la fenêtre), c'est qu'il ne reste que la barre des tâches à atteindre :
     on la réaffiche et on y pose directement le focus, plutôt que de laisser la flèche Bas ne plus rien faire. */
  function navTV(key) {
    if (nav(key)) return true;
    if (key === 'ArrowDown' && bar && bar.classList.contains('ah')) {
      showBar();
      const f = bar.querySelector(FOCUSABLE);
      if (f) { f.focus({ preventScroll: false }); return true; }
    }
    return false;
  }
  if (bar) bar.addEventListener('focusout', () => {
    if (root.dataset.dev === 'tv' && root.dataset.input !== 'mouse') setTimeout(() => { if (!bar.contains(document.activeElement)) hideBarNow(); }, 0);
  });

  /* ---------- Pavé de navigation TV (4 flèches + bouton central) ----------
     Pour naviguer/faire défiler une fenêtre dont le contenu déborde (avec un curseur virtuel ou à la télécommande),
     et comme filet de secours pour réafficher #bar à la demande si le mécanisme automatique (flèche Bas) ne suffit
     pas. TV uniquement (masqué ailleurs par le CSS). Masqué par défaut : apparaît dès qu'on « touche à quelque
     chose » (flèche de la télécommande ou mouvement de souris/curseur virtuel), disparaît après quelques secondes
     d'inactivité — comme #bar, mais indépendamment d'elle (utile même quand #bar est déjà affichée). */
  {   // Le pavé est toujours créé (le CSS, html[data-dev=tv] #tvpad, décide seul de l'afficher ou non) : pas besoin de #bar.
    const tvpad = document.createElement('div'); tvpad.id = 'tvpad';
    const mk = (cls, label, glyph) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.textContent = glyph; return b; };
    const bU = mk('tvp-u', 'Haut', '▲'), bL = mk('tvp-l', 'Gauche', '◀'), bC = mk('tvp-c', 'Afficher les barres', '≡'), bR = mk('tvp-r', 'Droite', '▶'), bD = mk('tvp-d', 'Bas', '▼');
    tvpad.append(bU, bL, bC, bR, bD);
    document.body.appendChild(tvpad);
    let padT = 0;
    function showPad() { if (root.dataset.dev !== 'tv') return; tvpad.classList.add('show'); clearTimeout(padT); padT = setTimeout(() => tvpad.classList.remove('show'), 3500); }
    function padScroll(dir) {   // repli : rien à focaliser dans cette direction (contenu non interactif qui déborde) -> on fait défiler directement
      const a = document.activeElement; let sc = (a && a !== document.body) ? scroller(a) : null;
      if (!sc) {
        const wins = [...document.querySelectorAll('#desk .win')].filter(w => !w.hidden);
        wins.sort((x, y) => (parseInt(y.style.zIndex, 10) || 0) - (parseInt(x.style.zIndex, 10) || 0));
        const top = wins[0], bd = top && [...top.children].find(c => c.classList.contains('bd'));
        if (bd && bd.scrollHeight > bd.clientHeight + 2) sc = bd;
      }
      if (!sc) return;
      const d = 120;
      sc.scrollBy({ left: dir === 'ArrowRight' ? d : dir === 'ArrowLeft' ? -d : 0, top: dir === 'ArrowDown' ? d : dir === 'ArrowUp' ? -d : 0, behavior: 'smooth' });
    }
    for (const [b, dir] of [[bU, 'ArrowUp'], [bD, 'ArrowDown'], [bL, 'ArrowLeft'], [bR, 'ArrowRight']]) {
      b.addEventListener('click', () => { showPad(); if (!navTV(dir)) padScroll(dir); });
    }
    bC.addEventListener('click', () => { showPad(); showBar(); });
    tvpad.addEventListener('pointerdown', showPad);
    window.showTvPad = showPad;   // utilisé par la navigation aux flèches (plus bas)
    addEventListener('mousemove', showPad, { passive: true });   // curseur virtuel (TV) ou vraie souris : la montrer aussi au survol
  }

  /* ---------- Mini-contrôleur « en cours de lecture » (TV uniquement) ----------
     Popup flottant avec les boutons principaux du lecteur actif (musique ou vidéo) : précédent, lecture/pause,
     pause (« stop » ne ferme rien, demande explicite), suivant, plein écran — pour ne pas avoir à retourner naviguer
     dans la fenêtre du lecteur. Le lecteur concerné (app.js pour la musique, readers.js pour la vidéo) appelle
     window.VD_NOWPLAY.set({tag,toggle,prev,next,paused,fullscreen}) au démarrage de la lecture et .clear(tag) à la
     fermeture de sa fenêtre ; ce fichier n'a besoin de rien connaître de leur fonctionnement interne (fullscreen est
     optionnel : le bouton ne fait rien si le lecteur actif n'en fournit pas).
     Comme le pavé de navigation : masqué par défaut, apparaît sur interaction (flèche/souris) — mais seulement s'il
     y a réellement une lecture en cours — et se remasque après quelques secondes d'inactivité. */
  window.VD_NOWPLAY = (() => {
    const box = document.createElement('div'); box.id = 'nowplay';
    const mk = (cls, label, glyph) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.textContent = glyph; return b; };
    const bP = mk('np-prev', 'Précédent', '◀◀'), bT = mk('np-tog', 'Lecture / pause', '▶'), bS = mk('np-stop', 'Stop', '■'), bN = mk('np-next', 'Suivant', '▶▶'), bF = mk('np-full', 'Plein écran', '⛶');
    box.append(bP, bT, bS, bN, bF);
    document.body.appendChild(box);
    let cur = null, npT = 0;
    const refresh = () => { if (cur) bT.textContent = cur.paused() ? '▶' : '❚❚'; };
    function showNP() { if (root.dataset.dev !== 'tv' || !cur) return; refresh(); box.classList.add('show'); clearTimeout(npT); npT = setTimeout(() => box.classList.remove('show'), 3500); }
    bP.addEventListener('click', () => { showNP(); if (cur) { cur.prev(); refresh(); } });
    bN.addEventListener('click', () => { showNP(); if (cur) { cur.next(); refresh(); } });
    bT.addEventListener('click', () => { showNP(); if (cur) { cur.toggle(); refresh(); } });
    bS.addEventListener('click', () => { showNP(); if (cur && !cur.paused()) cur.toggle(); refresh(); });   // « stop » du popup : met en pause, ne ferme rien (demande explicite)
    bF.addEventListener('click', () => { showNP(); if (cur && cur.fullscreen) cur.fullscreen(); });
    box.addEventListener('pointerdown', showNP);
    addEventListener('mousemove', showNP, { passive: true });
    window.showNowPlaying = showNP;   // utilisé par la navigation aux flèches (plus bas)
    return {
      set(info) { cur = info; box.classList.add('active'); showNP(); },   // info: {tag:'music'|'video', toggle(), prev(), next(), paused():bool}
      update() { refresh(); },
      clear(tag) { if (cur && cur.tag === tag) { cur = null; box.classList.remove('active', 'show'); } }
    };
  })();

  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (root.dataset.dev === 'tv' && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
      if (typeof window.showTvPad === 'function') window.showTvPad();
      if (typeof window.showNowPlaying === 'function') window.showNowPlaying();
      const a = document.activeElement, tag = a ? a.tagName : '';
      const inField = tag === 'INPUT' && !/^(button|checkbox|radio|submit|reset|file|image)$/.test(a.type), oneLine = inField && /^(text|search|password|email|url|tel)$/.test(a.type);
      /* Piège à télécommande (sans souris/clavier, seulement les flèches) : une fois le focus posé sur un <select> ou un <textarea>,
         haut/bas gardent leur rôle natif (choisir une valeur / se déplacer entre les lignes) tant qu'il reste de la marge, mais
         une fois arrivé au bout (première/dernière option, tout début/toute fin du texte), la même touche continue vers l'élément
         suivant au lieu de ne plus rien faire ; gauche/droite (sans effet natif sur un <select> fermé) permettent aussi de sortir
         à tout moment. Sinon, un <select> ou un <textarea> dans une colonne (fréquent dans Réglages, les formulaires…) devient un
         cul-de-sac impossible à quitter à la télécommande (plus aucun bouton accessible ensuite, quelle que soit la taille de la
         fenêtre) — gauche/droite ne trouveraient rien non plus dans une mise en page à une seule colonne. */
      if (tag === 'SELECT') {
        const atFirst = a.selectedIndex <= 0, atLast = a.selectedIndex >= a.options.length - 1;
        if ((e.key === 'ArrowUp' && atFirst) || (e.key === 'ArrowDown' && atLast) || /^Arrow(Left|Right)$/.test(e.key)) { if (navTV(e.key)) e.preventDefault(); }
        return;
      }
      if (tag === 'TEXTAREA') {
        const atStart = a.selectionStart === 0 && a.selectionEnd === 0, atEnd = a.selectionStart === a.value.length && a.selectionEnd === a.value.length;
        if ((e.key === 'ArrowLeft' && atStart) || (e.key === 'ArrowRight' && atEnd) || (e.key === 'ArrowUp' && atStart) || (e.key === 'ArrowDown' && atEnd)) { if (navTV(e.key)) e.preventDefault(); }
        return;
      }
      if (/^(VIDEO|AUDIO)$/.test(tag) || (inField && !(oneLine && /^Arrow(Up|Down)$/.test(e.key))) || (a && a.isContentEditable)) return;   // champ d'une ligne : haut / bas servent à en sortir (gauche / droite déplacent le curseur)
      if (navTV(e.key)) e.preventDefault();
    } else if (e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 10009 || e.keyCode === 461) {   // touche Retour des télécommandes (Tizen, webOS, Android TV)
      if (typeof WINS === 'undefined') return;
      const open = [...WINS].filter(r => r.w && !r.w.hidden); if (!open.length) return;
      open.sort((x, y) => (parseInt(y.w.style.zIndex, 10) || 0) - (parseInt(x.w.style.zIndex, 10) || 0));
      e.preventDefault(); open[0].close();
    }
  });
})();
