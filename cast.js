'use strict';
/* cast.js — bouton « Caster » : envoie ce qui joue sur une télévision, un Chromecast ou AirPlay (lecteur Vidéo, Musique, Sormick TV, Sormick Radio).
   Principe : l'API « Remote Playback » du navigateur (Chrome, Edge, Safari ; pas Firefox). La télévision va chercher elle-même le flux, puis les commandes du lecteur
   (lecture, pause, position, volume) la pilotent. Trois cas :
   - chaîne TV, radio : adresse internet directe, envoyée telle quelle (certains flux protégés ou sans autorisation CORS peuvent être refusés par la télévision) ;
   - fichier de votre CLOUD : la télévision ne peut pas envoyer de mot de passe. Le relais Cloudflare fabrique un LIEN TEMPORAIRE chiffré pour CE fichier
     (voir worker.js : « DIFFUSION »). Il faut un relais à jour avec son secret RELAY_TOKEN. Le lecteur utilise ce lien le temps de la diffusion, puis reprend sa source d'origine ;
   - fichier de CET APPAREIL : impossible (la télévision ne peut pas lire votre disque). On propose de diffuser l'onglet, ou de mettre le fichier dans le cloud.
   Sans API de diffusion (Firefox, navigateur de TV), on affiche l'aide « diffuser l'onglet ». */
const CAST = { link: new Map(), sup: { at: 0, ok: false, old: false } };
const castApi = m => !!m && ((m.remote && typeof m.remote.prompt === 'function') || typeof m.webkitShowPlaybackTargetPicker === 'function');
const castErr = code => Object.assign(new Error(code), { cast: code });
const CAST_MSG = {
  norelay: 'Pour diffuser un fichier du cloud sur une télévision, le relais Cloudflare est nécessaire (Stockages → Relais).',
  notoken: 'Pour diffuser un fichier du cloud, le relais doit avoir un jeton : définissez le secret RELAY_TOKEN dans Cloudflare puis saisissez-le dans Stockages → Relais.',
  castkey: 'Pour diffuser un fichier du cloud, le relais doit avoir un jeton : définissez le secret RELAY_TOKEN dans Cloudflare.',
  oldworker: 'Votre relais Cloudflare n’est pas à jour : collez la dernière version de worker.js dans Cloudflare puis « Deploy » (README, section Relais).',
  net: 'Le relais Cloudflare ne répond pas : impossible de préparer la diffusion.',
  local: 'Ce fichier est sur cet appareil : une télévision ne peut pas le lire. Mettez-le dans votre cloud, ou diffusez l’onglet entier.',
  direct: 'Cette adresse ne peut pas être diffusée sur une télévision.'
};
async function castSupport(rc) {   // le relais déployé sait-il fabriquer des liens ? (un ancien relais renverrait le fichier entier : on vérifie d'abord)
  if (Date.now() - CAST.sup.at < 300000) return CAST.sup;
  let r; try { r = await fetch(rc.url + '/?ping=1', { headers: { 'X-Relay-Token': rc.tok }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) }); } catch { throw castErr('net'); }
  CAST.sup = { at: Date.now(), ok: !!r.headers.get('X-Relay-Cast'), old: !!r.headers.get('X-Relay-Ok') && !r.headers.get('X-Relay-Cast') };
  return CAST.sup;
}
const castHas = t => { const h = CAST.link.get(t.c.id + '|' + t.path); return !!(h && h.exp > Date.now() + 600000); };
async function castLink(t) {   // lien temporaire (chiffré) pour un fichier du cloud
  const key = t.c.id + '|' + t.path, hit = CAST.link.get(key);
  if (hit && hit.exp > Date.now() + 600000) return hit.url;
  const rc = relayCfg(); if (!relayOn()) throw castErr('norelay'); if (!rc.tok) throw castErr('notoken');
  const sp = await castSupport(rc); if (!sp.ok) throw castErr(sp.old ? 'castkey' : 'oldworker');
  let r; try { r = await fetch(rc.url + '/?cast=1&n=' + encodeURIComponent(t.name || 'media') + '&u=' + encodeURIComponent(davUrl(t.c, t.path)), { headers: { Authorization: authHeader(t.c), 'X-Relay-Token': rc.tok }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); } catch { throw castErr('net'); }
  if (r.status === 501) throw castErr('castkey');
  if (!r.ok) throw castErr('net');
  let j; try { j = await r.json(); } catch { throw castErr('net'); }
  const u = String(j && j.url || ''); if (!u.startsWith(rc.url + '/cast/')) throw castErr('net');
  CAST.link.set(key, { url: u, exp: Date.now() + (+j.ttl || 21600) * 1000 });
  return u;
}
/* ---- Kit officiel Google Cast (Chrome / Edge sur ordinateur ET Chrome sur Android : « supporté sur Mac, Windows, Linux, ChromeOS et Android », docs Google Cast) ----
   L'API « Remote Playback » du navigateur ne voit pas toujours les Chromecast que le menu « Caster… » de Chrome affiche. Le kit officiel les trouve comme ce menu.
   Il est chargé SEULEMENT au premier clic sur « Caster » (script de www.gstatic.com, autorisé dans la CSP d'index.html) ; en cas d'échec, on retombe sur l'API du navigateur.
   Récepteur : application standard de Google (Default Media Receiver) : rien à installer sur la télévision. */
const CASTSDK = { st: 0, p: null, ctx: null, mirror: null };
const castSdkOk = () => /Chrome\/|Edg\//.test(navigator.userAgent) && !/OPR\/|SamsungBrowser|Tizen|Web0S|SMART-TV|CrKey/i.test(navigator.userAgent) && typeof document !== 'undefined';   // Android TV : le kit se déclare indisponible et on retombe sur l'API du navigateur
function castSdkLoad() {
  if (CASTSDK.st === 1) return Promise.resolve(true);
  if (CASTSDK.p) return CASTSDK.p;
  CASTSDK.p = new Promise(res => {
    let done = false, sc = null;
    const fin = ok => { if (done) return; done = true; CASTSDK.st = ok ? 1 : 0; if (!ok) { CASTSDK.p = null; try { sc && sc.remove(); } catch { /* rien */ } } res(ok); };
    window.__onGCastApiAvailable = ok => {
      if (!ok) return fin(false);
      try {
        const c = cast.framework.CastContext.getInstance();
        c.setOptions({ receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID, autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED, resumeSavedSession: false });
        CASTSDK.ctx = c; fin(true);
      } catch { fin(false); }
    };
    sc = document.createElement('script'); sc.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'; sc.async = true; sc.onerror = () => fin(false);
    document.head.appendChild(sc); setTimeout(() => fin(false), 9000);
  });
  return CASTSDK.p;
}
const castMime = (url, m, live, t) => {
  const e = (String(url).split(/[?#]/)[0].match(/\.([A-Za-z0-9]{2,5})$/) || [])[1] || (String((t && t.name) || '').match(/\.([A-Za-z0-9]{2,5})$/) || [])[1];   // lien du relais sans extension : on prend celle du nom du fichier
  const T = { m3u8: 'application/x-mpegURL', m3u: 'application/x-mpegURL', mp3: 'audio/mpeg', aac: 'audio/aac', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', ts: 'video/mp2t' };
  return (e && T[e.toLowerCase()]) || (m && m.tagName === 'AUDIO' ? 'audio/mpeg' : live ? 'application/x-mpegURL' : 'video/mp4');
};
function castSdkEnd() { const x = CASTSDK.mirror; CASTSDK.mirror = null; if (x) x.off(); }
/* Le lecteur local continue (SANS SON) pendant la diffusion : ses boutons, sa barre de position et son volume restent exacts et pilotent la télévision ;
   la télévision (ou le téléphone qui la commande) remet aussi le lecteur à jour. Fin de session : le son revient sur l'ordinateur à l'endroit où la télévision en était. */
function castSdkMirror(m, src, live, getT) {
  const player = new cast.framework.RemotePlayer(), ctl = new cast.framework.RemotePlayerController(player), T = cast.framework.RemotePlayerEventType;
  let local = m.currentSrc; const prevMuted = m.muted;
  let g = 0; const guard = f => { g++; try { f(); } catch { /* rien */ } setTimeout(() => { g--; }, 450); };   // nos propres gestes ne repartent pas vers la télévision
  guard(() => { m.muted = true; });
  const L = {
    play: () => { if (!g && player.isPaused) ctl.playOrPause(); },
    pause: () => { if (!g && !m.ended && !player.isPaused) ctl.playOrPause(); },
    volumechange: () => { if (g) return; if (!m.muted) { player.volumeLevel = m.volume; ctl.setVolumeLevel(); guard(() => { m.muted = true; }); } else if (m.volume !== player.volumeLevel && m.volume > 0) { player.volumeLevel = m.volume; ctl.setVolumeLevel(); } },
    seeked: () => { if (g || live || !isFinite(m.duration)) return; player.currentTime = m.currentTime; ctl.seek(); },
    loadstart: () => {   // le lecteur passe à un autre titre / une autre vidéo : on envoie le nouveau à la télévision (sinon la diffusion s'arrêterait à chaque titre)
      if (m.currentSrc === local || CASTSDK.ending) return;
      const stop = () => { try { CASTSDK.ctx.endCurrentSession(true); } catch { /* rien */ } };
      const t2 = getT && getT(); if (!t2 || !(t2.url || (t2.c && t2.path))) return stop();
      local = m.currentSrc;
      castSdkNext(m, t2).then(ok => { if (!ok) stop(); }, stop);
    }
  };
  const onTime = () => { if (!live && isFinite(m.duration) && Math.abs(m.currentTime - player.currentTime) > 2) guard(() => { m.currentTime = player.currentTime; }); };
  const onPause = () => { if (m.paused !== player.isPaused && player.mediaInfo) guard(() => { if (player.isPaused) m.pause(); else m.play().catch(() => {}); }); };
  const onConn = () => { if (!player.isConnected) { castSdkEnd(); toast('Diffusion terminée.'); } };
  for (const k in L) m.addEventListener(k, L[k]);
  ctl.addEventListener(T.CURRENT_TIME_CHANGED, onTime); ctl.addEventListener(T.IS_PAUSED_CHANGED, onPause); ctl.addEventListener(T.IS_CONNECTED_CHANGED, onConn);
  CASTSDK.mirror = { m, src, off() {
    for (const k in L) m.removeEventListener(k, L[k]);
    try { ctl.removeEventListener(T.CURRENT_TIME_CHANGED, onTime); ctl.removeEventListener(T.IS_PAUSED_CHANGED, onPause); ctl.removeEventListener(T.IS_CONNECTED_CHANGED, onConn); } catch { /* rien */ }
    try { m.muted = prevMuted; } catch { /* rien */ }
  } };
}
const castLive = (m, src, t) => !(isFinite(m.duration) && m.duration > 0) || /\.m3u8?(\?|#|$)/i.test(src) || !!(t && t.url);
async function castSdkLoadMedia(sess, m, src, t, live, was) {   // envoie un média à la session Google Cast ; renvoie '' si tout va bien, sinon le message d'erreur
  const mi = new chrome.cast.media.MediaInfo(src, castMime(src, m, live, t));
  mi.streamType = live ? chrome.cast.media.StreamType.LIVE : chrome.cast.media.StreamType.BUFFERED;
  if (live) mi.duration = -1;   // flux continu (comme dans l'exemple officiel Google CastVideos)
  mi.metadata = new chrome.cast.media.GenericMediaMetadata(); mi.metadata.title = String((t && t.name) || document.title || 'sormick Cloud').slice(0, 120);
  const rq = new chrome.cast.media.LoadRequest(mi); rq.autoplay = true; if (!live && was > 1) rq.currentTime = was;
  try { const r = await sess.loadMedia(rq); if (typeof r === 'string' && r) return r; } catch (e) { return String(e && e.message || e || 'erreur'); }
  return '';
}
/* Titre suivant pendant une diffusion : le lecteur local a changé de média ; on envoie le nouveau à la même télévision (lien du relais pour un fichier du cloud). */
async function castSdkNext(m, t) {
  const sess = CASTSDK.ctx && CASTSDK.ctx.getCurrentSession(); if (!sess) return false;
  let src = '';
  if (t.url) { src = String(t.url); if (!/^https?:\/\//i.test(src) || /^https?:\/\/(localhost|127\.|\[)/i.test(src)) return false; }
  else { try { src = await castLink(t); } catch { return false; } }
  if (!isFinite(m.duration) || !(m.duration > 0)) await new Promise(r => { m.addEventListener('loadedmetadata', r, { once: true }); setTimeout(r, 4000); });
  if (!CASTSDK.mirror || CASTSDK.mirror.m !== m) return false;
  const live = castLive(m, src, t);
  if (await castSdkLoadMedia(sess, m, src, t, live, 0)) return false;
  CASTSDK.mirror.src = src; return true;
}
/* Retourne true si le kit a pris la demande en charge (réussite ou message affiché), false s'il est indisponible : on essaie alors l'API du navigateur. */
async function castSdkStart(m, src, t, getT) {
  const cur = CASTSDK.mirror;
  if (cur && cur.m === m && cur.src === src && CASTSDK.ctx && CASTSDK.ctx.getCurrentSession()) {   // 2e clic sur la même diffusion : on l'arrête
    CASTSDK.ending = true; try { CASTSDK.ctx.endCurrentSession(true); } catch { /* rien */ } CASTSDK.ending = false; castSdkEnd(); toast('Diffusion terminée.'); return true;
  }
  if (!(await castSdkLoad())) return false;
  const ctx = CASTSDK.ctx, bad = () => toastAct('Ce média ne peut pas être diffusé de cette façon (format, flux protégé ou adresse refusée).', 'Caster l’onglet', castHelp, 10000);
  let sess = ctx.getCurrentSession();
  if (!sess) {
    try { const r = await ctx.requestSession(); if (typeof r === 'string' && r) throw r; }
    catch (e) {
      const c = String(e && e.message || e || '');
      if (c === 'cancel' || c === 'receiver_unavailable' || c === 'timeout') {
        const st = ctx.getCastState && ctx.getCastState();
        if (c !== 'cancel' || /NO_DEVICES/i.test(String(st))) toastAct('Aucune télévision trouvée sur votre réseau Wi-Fi : vérifiez qu’elle est allumée et sur le même réseau que cet appareil.', 'Caster l’onglet', castHelp, 12000);
        return true;
      }
      if (/NotAllowed|user.?gesture|activation/i.test(c)) { toast('Le lien est prêt : cliquez une seconde fois sur Caster.', 6000); return true; }
      return false;
    }
    sess = ctx.getCurrentSession();
  }
  if (!sess) return true;
  const live = castLive(m, src, t), err = await castSdkLoadMedia(sess, m, src, t, live, m.currentTime || 0);
  if (err) { bad(); return true; }
  castSdkEnd(); castSdkMirror(m, src, live, getT);
  try { if (m.paused) m.play().catch(() => {}); } catch { /* rien */ }   // le lecteur continue sans son (voir castSdkMirror) : le son sort de la télévision
  toast('Diffusion sur la télévision : les commandes du lecteur la pilotent.', 5000);
  return true;
}
function castShow(m) {   // rend l'élément « présent » sans rien montrer ; castHide() remet l'état d'avant à la fin de la diffusion
  if (m.__castRestore) return;
  const inDom = m.isConnected; if (!inDom) document.body.appendChild(m);
  if (getComputedStyle(m).display !== 'none') { if (!inDom) m.__castRestore = () => { try { m.remove(); } catch { /* rien */ } }; return; }
  const css = m.style.cssText, ctl = m.controls, hid = m.hidden;   // la radio masque son lecteur avec l'attribut « hidden »
  m.hidden = false; m.controls = true; m.style.cssText = css + ';position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1;display:block';
  m.__castRestore = () => { m.controls = ctl; m.hidden = hid; m.style.cssText = css; if (!inDom) { try { m.remove(); } catch { /* rien */ } } };
}
const castHide = m => { const f = m.__castRestore; m.__castRestore = null; if (f) f(); };
/* ---- Diffusion d'un lecteur AUDIO (Musique, Radio) avec l'API « Remote Playback » (Android, tablettes, TV) ----
   Chrome Android ne diffuse correctement que les éléments VIDÉO : la lecture est donc confiée à un élément <video> invisible qui reçoit le lien (relais ou flux) ;
   le lecteur audio de l'application reste en place et ses boutons, sa position, son volume pilotent cet élément (propriétés et événements relayés).
   Titre suivant : le nouveau lien est envoyé au même appareil. Fin de diffusion : le lecteur audio reprend où la télévision en était. */
const CASTV = new WeakMap();
const CAST_HID = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
async function castViaVideo(m, t, getT, src, fresh) {
  let st = CASTV.get(m), v = st && st.v;
  const diag = e => (e && e.name ? ' [' + e.name + ']' : '');
  if (!st) {
    v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.disableRemotePlayback = false; v.style.cssText = CAST_HID; v.src = src;
    try { v.volume = m.volume; v.muted = m.muted; } catch { /* rien */ }
    const pos = m.currentTime || 0; v.addEventListener('loadedmetadata', () => { try { if (pos > 1) v.currentTime = pos; } catch { /* flux sans position */ } }, { once: true });
    document.body.appendChild(v); v.load();
    await new Promise(r => { v.addEventListener('loadstart', r, { once: true }); setTimeout(r, 600); });   // le navigateur diffuse la source COURANTE de l'élément
  }
  const tp = performance.now(); let avail = null, wid;
  try { v.remote.watchAvailability(a => { avail = a; }).then(i => { wid = i; }, () => {}); } catch { /* surveillance indisponible */ }
  try { await v.remote.prompt(); }
  catch (e) {
    try { if (wid != null) v.remote.cancelWatchAvailability(wid); } catch { /* rien */ }
    if (!st) { try { v.remove(); } catch { /* rien */ } }
    const n = e && e.name;
    if (n === 'NotFoundError') return toast(tr('Aucune télévision trouvée sur votre réseau Wi-Fi : vérifiez qu’elle est allumée et sur le même réseau que cet appareil.') + diag(e), 8000);
    if (n === 'NotSupportedError' || n === 'InvalidStateError') return toastAct(tr('Ce média ne peut pas être diffusé de cette façon (format, flux protégé ou adresse refusée).') + diag(e), 'Caster l’onglet', castHelp, 10000);
    if (n === 'NotAllowedError' && performance.now() - tp < 300) {
      if (fresh) return toast(tr('Le lien est prêt : cliquez une seconde fois sur Caster.'), 6000);
      return toastAct(tr('Le navigateur n’a pas ouvert la liste des appareils de diffusion.') + diag(e), 'Caster l’onglet', castHelp, 10000);
    }
    if (n === 'NotAllowedError' && avail !== true) return toastAct(tr('Aucune télévision trouvée sur votre réseau Wi-Fi : vérifiez qu’elle est allumée et sur le même réseau que cet appareil.') + diag(e), 'Caster l’onglet', castHelp, 12000);
    return;   // fenêtre fermée par l'utilisateur
  }
  if (st) return toast('Diffusion sur la télévision : les commandes du lecteur la pilotent.', 5000);
  // --- le lecteur audio délègue à la vidéo ---
  const proto = HTMLMediaElement.prototype, wasPlaying = !m.paused;
  let local = m.getAttribute('src') || '', ended = false;
  try { proto.pause.call(m); } catch { /* rien */ }
  const P = {
    currentTime: { get: () => v.currentTime, set: x => { try { v.currentTime = x; } catch { /* flux sans position */ } } },
    duration: { get: () => v.duration }, paused: { get: () => v.paused }, ended: { get: () => v.ended },
    volume: { get: () => v.volume, set: x => { v.volume = x; } }, muted: { get: () => v.muted, set: x => { v.muted = x; } }
  };
  for (const k in P) Object.defineProperty(m, k, { configurable: true, ...P[k] });
  m.play = () => (m.getAttribute('src') || '') !== local ? Promise.resolve() : v.play();   // un nouveau titre n'est lancé qu'une fois son lien envoyé (voir « loadstart »)
  m.pause = () => { v.pause(); };
  const EV = ['play', 'pause', 'playing', 'waiting', 'timeupdate', 'durationchange', 'loadedmetadata', 'ended', 'volumechange'], fw = {};
  for (const ev of EV) { fw[ev] = () => m.dispatchEvent(new Event(ev)); v.addEventListener(ev, fw[ev]); }
  let gone = false;
  const end = (msg) => {
    if (gone) return; gone = true;
    const pos = v.currentTime || 0, go = !v.paused && !v.ended; try { v.pause(); } catch { /* rien */ }
    for (const ev of EV) v.removeEventListener(ev, fw[ev]); m.removeEventListener('loadstart', follow);
    for (const k in P) delete m[k]; delete m.play; delete m.pause; CASTV.delete(m);
    try { v.remove(); } catch { /* rien */ }
    if (msg !== false) toast('Diffusion terminée.');
    const back = () => { try { m.currentTime = pos; } catch { /* flux sans position */ } if (go) m.play().catch(() => {}); };
    if (m.readyState >= 1) back(); else { m.addEventListener('loadedmetadata', back, { once: true }); try { m.load(); } catch { /* rien */ } }
  };
  const follow = () => {   // le lecteur est passé à un autre titre / une autre station : on envoie le nouveau à l'appareil
    const cur = m.getAttribute('src') || ''; if (cur === local) return; local = cur;
    const t2 = getT && getT();
    if (t2 && t2.url && /^https:\/\//i.test(String(t2.url)) && !/^https?:\/\/(localhost|127\.|\[)/i.test(String(t2.url))) { v.src = String(t2.url); v.play().catch(() => {}); return; }
    if (t2 && t2.c && t2.path) { castLink(t2).then(u => { if (gone) return; v.src = u; v.play().catch(() => {}); }, () => end()); return; }
    end();
  };
  m.addEventListener('loadstart', follow);
  v.remote.addEventListener('disconnect', () => end(), { once: true });
  CASTV.set(m, { v, end });
  toast('Diffusion sur la télévision : les commandes du lecteur la pilotent.', 5000);
  if (wasPlaying) v.play().catch(() => {});
}
async function castStart(m, t, getT) {
  if (!m || !t) return toast('Lancez d’abord la lecture, puis cliquez sur Caster.');
  if (!castApi(m)) return castHelp();
  let src = '', swap = false, fresh = false;
  if (t.url) { src = String(t.url); if (!/^https?:\/\//i.test(src) || /^https?:\/\/(localhost|127\.|\[)/i.test(src)) return toast(CAST_MSG.direct, 6000); }
  else if (t.c && t.path) { try { fresh = !castHas(t); src = await castLink(t); swap = true; } catch (e) { return toast(CAST_MSG[e.cast] || tr('Diffusion impossible :') + ' ' + (e.message || e), 9000); } }
  else return toastAct(CAST_MSG.local, 'Caster l’onglet', castHelp, 12000);
  if (castSdkOk()) { let h = false; try { h = await castSdkStart(m, src, t, getT); } catch (e) { console.error(e); } if (h) return; }   // kit Google Cast (Chrome / Edge) ; sinon API du navigateur ci-dessous
  if (m.tagName === 'AUDIO' && m.remote && typeof m.remote.prompt === 'function') return castViaVideo(m, t, getT, src, fresh);   // Chrome Android, tablettes, TV : diffusion via un élément vidéo invisible
  castShow(m);   // lecteur audio seul (Musique, Radio) : il doit être dans la page ET rendu pour que le navigateur accepte d'ouvrir la liste des appareils (« display:none » est refusé sur Android)
  const was = { src: (m.__castSet && m.currentSrc === m.__castSet && m.__castOrig) || m.currentSrc || m.src || '', t: m.currentTime || 0, play: !m.paused };   // 2e clic pendant la diffusion : l'origine reste la vraie source, pas le lien du relais
  const back = () => {   // reprend la source d'origine à l'endroit où la télévision en était
    stopFollow(); castHide(m); const orig = m.__castOrig || was.src; m.__castOrig = null; if (!swap || !orig) return; const pos = m.currentTime || was.t, go = !m.paused; m.pause(); m.src = orig;
    m.addEventListener('loadedmetadata', () => { try { m.currentTime = pos; } catch { /* flux sans position */ } if (go) m.play().catch(() => {}); }, { once: true }); m.load();
  };
  const stopFollow = () => { m.__castSet = null; if (m.__castOff) { m.__castOff(); m.__castOff = null; } };
  const setSrc = u => { m.__castSet = new URL(u, location.href).href; m.src = u; };
  if (swap && !(m.__castSet && m.currentSrc === m.__castSet && m.__castSet === new URL(src, location.href).href)) { m.__castOrig = was.src; m.pause(); setSrc(src); m.addEventListener('loadedmetadata', () => { try { m.currentTime = was.t; } catch { /* flux sans position */ } }, { once: true }); m.load(); }
  if (swap && !(m.currentSrc && m.currentSrc === m.__castSet)) await new Promise(r => { m.addEventListener('loadstart', r, { once: true }); setTimeout(r, 600); });   // le navigateur diffuse la source COURANTE de l'élément : on attend qu'il ait pris le lien du relais
  m.disableRemotePlayback = false;
  let tp = 0, avail = null, wid;   // avail : le navigateur voit-il au moins un appareil de diffusion ? (true / false ; null = inconnu)
  try {
    if (m.remote && typeof m.remote.prompt === 'function') {
      const rp = m.remote;
      if (!m.__castDisc) { m.__castDisc = true; rp.addEventListener('disconnect', () => { m.__castDisc = false; toast('Diffusion terminée.'); back(); }, { once: true }); }   // un seul écouteur par lecteur (un 2e clic pendant la diffusion n'en ajoute pas)
      try { rp.watchAvailability(a => { avail = a; }).then(i => { wid = i; }, () => {}); } catch { /* surveillance indisponible : on se contentera de la fenêtre du navigateur */ }
      tp = performance.now(); await rp.prompt();
      if (getT && !m.__castOff) {   // titre suivant pendant la diffusion : un fichier du cloud est renvoyé par le relais (sinon la télévision recevrait une adresse locale qu'elle ne peut pas lire)
        const f = () => {
          if (!m.remote || m.remote.state !== 'connected' || m.currentSrc === m.__castSet) return;
          const t2 = getT(); if (!t2 || !(t2.c && t2.path)) return; const orig = m.currentSrc;
          castLink(t2).then(u => { if (m.remote.state !== 'connected') return; was.src = orig; m.__castOrig = orig; swap = true; setSrc(u); m.load(); m.play().catch(() => {}); }, () => { /* resté en lecture locale */ });
        };
        m.addEventListener('loadstart', f); m.__castOff = () => m.removeEventListener('loadstart', f);
      }
      toast('Diffusion sur la télévision : les commandes du lecteur la pilotent.', 5000);
      if (swap && was.play) m.play().catch(() => {});
    } else { m.webkitShowPlaybackTargetPicker(); if (swap && was.play) m.play().catch(() => {}); }
  } catch (e) {
    if (!(m.remote && m.remote.state === 'connected')) back();   // fenêtre fermée pendant qu'une diffusion est déjà en cours : on ne la casse pas
    try { if (wid != null) m.remote.cancelWatchAvailability(wid); } catch { /* rien */ }
    const n = e && e.name;
    if (n === 'NotFoundError') return toast('Aucune télévision trouvée sur votre réseau Wi-Fi : vérifiez qu’elle est allumée et sur le même réseau que cet appareil.', 8000);
    if (n === 'NotSupportedError' || n === 'InvalidStateError') return toastAct('Ce média ne peut pas être diffusé de cette façon (format, flux protégé ou adresse refusée).', 'Caster l’onglet', castHelp, 10000);
    if (n === 'NotAllowedError' && avail !== true && !(swap && tp && performance.now() - tp < 300))   // fenêtre fermée alors que le navigateur ne voyait aucun appareil : on l'explique au lieu de rester muet
      return toastAct('Aucune télévision trouvée sur votre réseau Wi-Fi : vérifiez qu’elle est allumée et sur le même réseau que cet appareil.', 'Caster l’onglet', castHelp, 12000);
    if (n === 'NotAllowedError' && swap && tp && performance.now() - tp < 300) {
      if (fresh) toast('Le lien est prêt : cliquez une seconde fois sur Caster.', 6000);
      else toastAct('Le navigateur n’a pas ouvert la liste des appareils de diffusion.', 'Caster l’onglet', castHelp, 10000);   // 2e essai avec un lien déjà prêt : inutile de redemander un clic
    }   // le navigateur exige un clic récent ; sinon : fenêtre de choix simplement fermée
  }
}
/* true pendant qu'un fichier est diffusé par le relais : le lecteur local ne doit pas réagir à ses erreurs (repli en téléchargement, message « format non pris en charge »…) */
const castHeld = m => !!(m && m.__castSet && m.currentSrc === m.__castSet);
const castBtn = (getEl, getTrack) => {
  const b = btn('Caster', 'cast', () => castStart(getEl && getEl(), getTrack && getTrack(), getTrack), '', 'Caster : envoyer la lecture sur une télévision, un Chromecast ou AirPlay');
  b.addEventListener('pointerdown', () => { try { if (castSdkOk() && CASTSDK.st !== 1) castSdkLoad(); } catch { /* rien */ } try { const t = getTrack && getTrack(); if (t && t.c && t.path && relayOn() && !castHas(t)) castLink(t).catch(() => { /* l'erreur sera affichée au clic */ }); } catch { /* rien */ } });   // le lien est préparé dès l'appui : le clic peut alors ouvrir la liste des appareils sans attente
  return b;
};
