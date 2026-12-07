'use strict';
/* memo-core.js — cœur de « Pense-Bête » : chiffrement, stockage sur DEUX lecteurs WebDAV, resynchronisation, recherche.
   Indépendant du profil du bureau : le coffre a sa propre clé, protégée par un mot de passe et/ou des clés d'accès (passkeys).

   CLÉS. Une clé aléatoire de 256 bits (DEK) chiffre tout. Elle n'est jamais écrite en clair : elle est « emballée » dans un en-tête par
   (1) le mot de passe (PBKDF2-SHA256 600 000 tours → AES-GCM), (2) chaque clé d'accès (extension WebAuthn PRF → HKDF → AES-GCM),
   (3) une clé de récupération donnée une seule fois. De la DEK dérivent par HKDF : la clé de chiffrement et la clé des noms de fichiers.
   Changer de mot de passe ne ré-écrit donc aucune donnée : seul l'en-tête change.

   DISQUE WEBDAV (identique sur les deux lecteurs). Dossier « PenseBete » :
     h                       en-tête (clés emballées, JSON) — seul fichier lisible, il ne contient aucune donnée
     x                       instantané chiffré (catalogue + index de recherche) pour démarrer vite
     i/<0-f>/<nom>.<rév>     un fichier chiffré par note / tâche / dossier (« .d » = supprimé). <nom> = HMAC de l'identifiant : rien de lisible
     a/<0-f>/<nom>.<n>       pièces jointes chiffrées, par morceaux de 4 Mo
   La révision (<rév>) est dans le nom du fichier : une simple liste de dossier suffit pour savoir ce qui a changé, sans rien télécharger.
   Règle de fusion : la révision la plus récente gagne, pour chaque élément. Un lecteur qui revient reçoit tout ce qui lui manque. */
const MEMO = (() => {
  const ITER = 600000, SH = '0123456789abcdef', CHUNK = 4 * 1024 * 1024, REV_RE = /^([0-9a-f]{32})\.([0-9a-z]{12})(\.d)?$/, ATT_RE = /^([0-9a-f]{32})\.(\d{1,6})$/;
  const CACHE_MAX = 400 * 1024 * 1024;   // cache local des pièces jointes (chiffré) : au-delà, les plus anciennes sont retirées de cet appareil (elles restent sur les lecteurs)
  const RS = typeof MEMO_RELAY !== 'undefined' ? MEMO_RELAY : { url: '', tok: '' };   // page autonome : relais lu par fetchAny (memo-lite.js) ; bureau : réglage du profil, non touché
  const ADIR = 'Pieces-jointes', alegacy = k => 'a/' + k[0] + '/' + k;
  /* Pièces jointes :
     - dossier « boîte de dépôt » VISIBLE à la racine du lecteur (« /Pieces-jointes ») : on y dépose les fichiers à joindre ; une fois joints (chiffrés dans Pense-Bête), l'original est DÉPLACÉ
       dans « <base du lecteur>/Pieces-jointes/ » (archiveSrc), donc masqué avec le dossier de base verrouillé ;
     - morceaux chiffrés des pièces jointes : dans ce même dossier masqué, sous-dossiers 0-f (à côté du dossier de données, jamais dans la boîte de dépôt).
     Préfixes de chemin : « ~/ » = racine du lecteur ; « / » = relatif à la base du lecteur ; sinon relatif au dossier de données.
     Anciens emplacements, toujours lus : « ~/Pieces-jointes/<0-f>/ » (essai intermédiaire), « <dossier de données>/Pieces-jointes/ », puis « <dossier de données>/a/ ». */
  const anearD = () => { const i = DIR.lastIndexOf('/'); return (i >= 0 ? DIR.slice(0, i + 1) : '') + ADIR; };
  const apath = k => '/' + anearD() + '/' + k[0] + '/' + k, aroot = k => '~/' + ADIR + '/' + k[0] + '/' + k, aold = k => ADIR + '/' + k[0] + '/' + k;
  let DIR = 'PenseBete', DATA = 'pb-data-0', VID = '', VLIST = [];   // coffre choisi : dossier sur les lecteurs, base locale
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
  const ev = {}; const on = (e, f) => { (ev[e] = ev[e] || []).push(f); return () => { ev[e] = (ev[e] || []).filter(x => x !== f); }; };
  const emit = (e, a) => { for (const f of ev[e] || []) { try { f(a); } catch (x) { console.error(x); } } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* facultatif */ } };

  /* ===================== Stockage local (IndexedDB) ===================== */
  /* « pb-boot » : en-tête + réglages chiffrés (de quoi rouvrir avec le seul mot de passe). « pb-data » : copie de travail chiffrée (effaçable). */
  const STORES = { 'pb-boot': ['kv'], 'pb-data': ['kv', 'items', 'rv', 'att'] };
  const DBS = {};
  const dbOpen = name => DBS[name] || (DBS[name] = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('Stockage du navigateur indisponible.'));
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { for (const s of STORES[name.startsWith('pb-data') ? 'pb-data' : name]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); delete DBS[name]; }; res(r.result); };
    r.onerror = () => { delete DBS[name]; rej(r.error || new Error('Stockage du navigateur refusé.')); };
    r.onblocked = () => { delete DBS[name]; rej(new Error('Stockage du navigateur bloqué par un autre onglet.')); };
  }));
  const idb = {
    async get(db, st, k) { const d = await dbOpen(db); return new Promise((res, rej) => { const q = d.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async ops(db, list) {   // [[magasin, clé, valeur | undefined (= supprimer)]] dans UNE transaction
      const d = await dbOpen(db), st = [...new Set(list.map(o => o[0]))];
      return new Promise((res, rej) => { const t = d.transaction(st, 'readwrite'); for (const [s, k, v] of list) { if (v === undefined) t.objectStore(s).delete(k); else t.objectStore(s).put(v, k); } t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error || new Error('Écriture locale impossible (espace plein ?).')); });
    },
    put: (db, st, k, v) => idb.ops(db, [[st, k, v]]),
    del: (db, st, k) => idb.ops(db, [[st, k, undefined]]),
    async all(db, st) { const d = await dbOpen(db); return new Promise((res, rej) => { const out = []; const q = d.transaction(st).objectStore(st).openCursor(); q.onsuccess = () => { const c = q.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); }; q.onerror = () => rej(q.error); }); },
    async drop(name) { try { const d = DBS[name] && await DBS[name].catch(() => null); if (d) d.close(); } catch { /* rien */ } delete DBS[name]; return new Promise(r => { try { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch { r(); } }); }
  };

  /* ===================== Chiffrement ===================== */
  const gz = async (u8, dir) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(dir ? new CompressionStream('gzip') : new DecompressionStream('gzip'))).arrayBuffer());
  let K = null;   // { dek, enc, nm } : en mémoire seulement, jamais écrit
  const hkdfKey = async (raw, info, usage = ['encrypt', 'decrypt']) => {
    const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: TE.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, usage);
  };
  async function subKeys(dek) {
    const base = await crypto.subtle.importKey('raw', dek, 'HKDF', false, ['deriveKey', 'deriveBits']);
    const enc = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: TE.encode('pb-enc-v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: TE.encode('pb-name-v1') }, base, 256);
    return { dek, enc, nm: await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
  }
  const nameOf = async (s) => hex(new Uint8Array(await crypto.subtle.sign('HMAC', K.nm, TE.encode(s)))).slice(0, 32);
  async function seal(obj, aad, raw) {   // octets : [format][IV 12][AES-GCM]. format 1 = brut, 2 = compressé
    let u = raw || TE.encode(JSON.stringify(obj)), f = 1;
    if (!raw && u.length > 700 && typeof CompressionStream !== 'undefined') { try { u = await gz(u, true); f = 2; } catch { f = 1; u = TE.encode(JSON.stringify(obj)); } }
    const iv = rnd(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(aad) }, K.enc, u));
    const out = new Uint8Array(13 + ct.length); out[0] = f; out.set(iv, 1); out.set(ct, 13); return out;
  }
  async function unseal(b, aad, raw) {
    b = b instanceof Uint8Array ? b : new Uint8Array(b);
    if (b.length < 30 || (b[0] !== 1 && b[0] !== 2)) throw new Error('Données illisibles.');
    let u = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(1, 13), additionalData: TE.encode(aad) }, K.enc, b.subarray(13)));
    if (b[0] === 2) u = await gz(u, false);
    return raw ? u : JSON.parse(TD.decode(u));
  }
  const wrap = async (key, dek, aad) => { const iv = rnd(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode(aad) }, key, dek)); const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64e(o); };
  const unwrap = async (key, w, aad) => { const r = b64d(w); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.slice(0, 12), additionalData: TE.encode(aad) }, key, r.slice(12))); };
  const pwKey = async (pw, salt, iter) => {
    const base = await crypto.subtle.importKey('raw', TE.encode(String(pw).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  };
  /* clé de récupération : 160 bits en base32 (Crockford), affichée UNE fois */
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const b32 = u8 => { let bits = 0, v = 0, o = ''; for (const b of u8) { v = (v << 8) | b; bits += 8; while (bits >= 5) { o += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } return o; };
  const unb32 = s => { s = String(s).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); const out = []; let bits = 0, v = 0; for (const c of s) { const i = B32.indexOf(c); if (i < 0) throw new Error('Clé de récupération invalide.'); v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(out); };

  /* ----- clés d'accès (WebAuthn + PRF) : même principe que le bureau, avec leurs propres fonctions ----- */
  const pkOk = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create && window.isSecureContext);
  const b64u = b => String(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function pkGet(list) {
    const same = new Set(list.map(e => e.salt)).size === 1;
    const prf = same ? { eval: { first: b64d(list[0].salt) } } : { evalByCredential: Object.fromEntries(list.map(e => [b64u(e.cid), { first: b64d(e.salt) }])) };
    let a;
    try { a = await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: list.map(e => ({ type: 'public-key', id: b64d(e.cid) })), userVerification: 'required', timeout: 120000, extensions: { prf } } }); }
    catch (e) { throw new Error(e && e.name === 'NotAllowedError' ? 'Clé d’accès annulée ou refusée.' : 'Clé d’accès indisponible sur cet appareil : utilisez le mot de passe.'); }
    const r = a && a.getClientExtensionResults && a.getClientExtensionResults().prf;
    if (!r || !r.results || !r.results.first) throw new Error('Cet appareil ou ce navigateur ne permet pas d’utiliser la clé d’accès pour déverrouiller (extension « PRF » absente). Utilisez le mot de passe.');
    const i = list.findIndex(e => e.cid === b64e(new Uint8Array(a.rawId)));
    if (i < 0) throw new Error('Cette clé d’accès ne correspond pas à ce coffre : utilisez le mot de passe.');
    return { i, prf: new Uint8Array(r.results.first) };
  }

  /* ===================== Client WebDAV propre à Pense-Bête ===================== */
  let CFG = null;   // { conns:[{id,name,url,user,pass,base,relay}], drives:[id,id], relay:{url,tok}, trace }
  let TRY = null;   // relais d'essai (assistant de création, avant que le coffre existe)
  const relayCfg2 = () => { const r = (CFG && CFG.relay) || TRY || {}; return { url: String(r.url || '').replace(/\/+$/, ''), tok: r.tok || '' }; };
  const relayOn2 = () => okRelayUrl(relayCfg2().url);
  const encP = p => p.split('/').map(encodeURIComponent).join('/');
  const dUrl = (c, p) => { const b = httpUrl(c.url); if (!b) throw new Error('Adresse WebDAV invalide.'); return b.replace(/\/$/, '') + ('/' + (c.base || '')).replace(/\/+/g, '/').replace(/\/$/, '') + encP(p); };
  const auth = c => 'Basic ' + btoa(String.fromCharCode(...TE.encode(c.user + ':' + (c.pass || ''))));
  const fail = (m, code) => Object.assign(new Error(m), { code });
  async function dav(c, method, p, body, headers = {}, tolerate = [], tmo) {
    const bust = headers && headers['x-bust']; if (bust) { headers = { ...headers }; delete headers['x-bust']; }   // lecture qui contourne le cache du navigateur (voir app.js)
    let url = dUrl(c, p); const size = body && body.size || (body && body.length) || 0;
    if (bust && method === 'GET') url += (url.includes('?') ? '&' : '?') + '_=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const go = (u, rel) => fetch(u, { method, headers: { ...headers, Authorization: auth(c), ...(rel && relayCfg2().tok ? { 'X-Relay-Token': relayCfg2().tok } : {}) }, body: body ? (body instanceof Blob ? body : new Blob([body])) : undefined, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', signal: AbortSignal.timeout(tmo || (45000 + size / 20)) });
    const viaR = async () => { let x; try { x = await go(relayCfg2().url + '/?u=' + encodeURIComponent(url), true); } catch (e) { throw fail(e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'Le lecteur ne répond pas (délai dépassé).' : 'Connexion impossible : le serveur refuse l’accès direct et le relais est injoignable.', 'net'); } if (x.headers.get('X-Relay-Error')) throw relayErr(x); return x; };
    let r;
    if (c.rm === 'relay') { if (!relayOn2()) throw fail('Ce lecteur est réglé « Toujours via le relais » mais aucun relais n’est indiqué dans les réglages.', 'net'); r = await viaR(); }
    else if (relayOn2() && c.relay === true && c.rm !== 'direct') r = await viaR();
    else {
      try { r = await go(url); }
      catch (e) {
        if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw fail('Le lecteur ne répond pas (délai dépassé).', 'net');
        if (c.rm === 'direct') throw fail('Connexion directe impossible : serveur injoignable ou accès refusé (CORS). Ce lecteur est réglé « Direct, sans relais ».', 'net');
        if (!relayOn2()) throw fail('Connexion impossible : serveur injoignable ou accès direct refusé (CORS). Un relais peut être indiqué dans les réglages.', 'net');
        r = await viaR(); c.relay = true;
      }
    }
    if (tolerate.includes(r.status)) return r;
    if (r.status === 401 || r.status === 403) throw fail('Identifiants refusés par le lecteur (' + r.status + ').', 'auth');
    if (r.status === 507) throw fail('Lecteur plein (507).', 'full');
    if (!r.ok && r.status !== 207) throw fail('Erreur du lecteur : ' + r.status + '.', 'http' + r.status);
    return r;
  }
  const PF = '<?xml version="1.0" ?><D:propfind xmlns:D=\'DAV:\'><D:prop><D:getcontentlength/><D:resourcetype/></D:prop></D:propfind>';
  async function ls(c, path) {   // → [{name, dir, size}] ; dossier absent → []
    const p = path.endsWith('/') ? path : path + '/', isMs = t => /multistatus/i.test(t.slice(0, 400));
    let r = await dav(c, 'PROPFIND', p, null, { Depth: '1' }, [404]);
    if (r.status === 404) return [];
    let txt = await r.text();
    if (!isMs(txt)) { r = await dav(c, 'PROPFIND', p, PF, { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }, [404]); if (r.status === 404) return []; txt = await r.text(); }
    if (!isMs(txt)) throw fail('Le serveur n’a pas répondu en WebDAV : vérifiez l’adresse du lecteur.', 'path');
    const x = new DOMParser().parseFromString(txt, 'text/xml'), me = decodeURIComponent(new URL(dUrl(c, p)).pathname).replace(/\/+$/, ''), out = [];
    for (const e of x.getElementsByTagNameNS('*', 'response')) {
      const g = t => (e.getElementsByTagNameNS('*', t)[0] || {}).textContent || '';
      let hp; try { hp = decodeURIComponent(new URL(g('href'), dUrl(c, p)).pathname).replace(/\/+$/, ''); } catch { continue; }
      if (hp === me) continue;
      out.push({ name: hp.split('/').pop(), dir: e.getElementsByTagNameNS('*', 'collection').length > 0, size: +g('getcontentlength') || 0 });
    }
    return out;
  }
  async function mkdirs(c, dirs, path) {   // crée chaque niveau (déjà existant : sans erreur)
    let cur = ''; for (const s of path.split('/').filter(Boolean)) { cur += '/' + s; if (dirs.has(cur)) continue; await dav(c, 'MKCOL', cur + '/', null, {}, [405, 409, 301, 302]); dirs.add(cur); }
  }

  /* ===================== Lecteurs ===================== */
  const DR = [];   // { id, name, c, state: 'unknown'|'ok'|'down', err, revs: Map<nom,{rev,file,del}>, att: Set, dirs: Set, listed }
  const driveOf = id => DR.find(d => d.id === id);
  /* état d'un lecteur pour l'affichage : 'ok' (tout est enregistré) | 'sy' (envoi / synchronisation en cours) | 'bad' (problème) | 'wait' (connexion) */
  function driveStat(d) {
    if (d.state === 'down') return 'bad'; if (d.state !== 'ok') return 'wait';
    if (d.busy > 0 || d.sync || PQ.size) return 'sy';
    if (d.listed) for (const m of CAT.values()) { const r = d.revs.get(m.nm); if (!r || r.rev < m.rev) return 'sy'; }
    return 'ok';
  }
  function setState(d, st, err) {
    const was = d.state; d.state = st; d.err = err ? String(err.message || err) : '';
    if (was !== st) emit('drive', { drive: d, was, now: st });
    emit('status');
  }
  const loc = (d, rel) => rel.startsWith('~/') ? { c: { ...d.c, base: '' }, dirs: (d.rd || (d.rd = new Set())), path: rel.slice(1) } : rel[0] === '/' ? { c: d.c, dirs: d.dirs, path: rel } : { c: d.c, dirs: d.dirs, path: '/' + DIR + '/' + rel };
  async function putFile(d, rel, bytes) {   // PUT ; dossier parent absent (409) → création puis nouvel essai
    const L = loc(d, rel), path = L.path;
    try { await dav(L.c, 'PUT', path, bytes); }
    catch (e) { if (e.code !== 'http409' && e.code !== 'http404') throw e; await mkdirs(L.c, L.dirs, path.slice(1).split('/').slice(0, -1).join('/')); await dav(L.c, 'PUT', path, bytes); }
  }
  const getFile = async (d, rel, tolerate) => { const L = loc(d, rel), r = await dav(L.c, 'GET', L.path, null, rel === 'h' ? { 'x-bust': 1 } : {}, tolerate || [], 120000); return r.status === 404 ? null : new Uint8Array(await r.arrayBuffer()); };
  const delFile = async (d, rel) => { try { const L = loc(d, rel); await dav(L.c, 'DELETE', L.path, null, {}, [404]); } catch { /* sera nettoyé à la prochaine fusion */ } };
  async function pool(list, n, fn) { let i = 0; const run = async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }; await Promise.all(Array.from({ length: Math.min(n, list.length) }, run)); }
  async function listItems(d) {   // une liste par dossier de rangement (16) : jamais plus de 1/16 du total à la fois
    const revs = new Map(), extra = [];
    await pool([...SH], 4, async s => {
      for (const f of await ls(d.c, '/' + DIR + '/i/' + s)) {
        if (f.dir) continue; const m = REV_RE.exec(f.name); if (!m) continue;
        const cur = revs.get(m[1]), e = { rev: m[2], file: s + '/' + f.name, del: !!m[3] };
        if (!cur) revs.set(m[1], e); else if (e.rev > cur.rev) { extra.push(cur.file); revs.set(m[1], e); } else extra.push(e.file);
      }
    });
    d.revs = revs; d.extra = extra; d.listed = true;
  }
  const getAtt = async (d, k) => (await getFile(d, apath(k), [404])) || (await getFile(d, aroot(k), [404])) || (await getFile(d, aold(k), [404])) || (await getFile(d, alegacy(k), [404]));
  async function listAtt(d) {
    const set = new Set();
    try { const L = loc(d, '~/' + ADIR + '/x'); await mkdirs(L.c, L.dirs, ADIR); } catch { /* boîte de dépôt visible à la racine : créée si absente */ }
    try { await mkdirs(d.c, d.dirs, anearD()); } catch { /* dossier masqué des pièces jointes : créé à la première pièce jointe */ }
    await pool([...SH], 4, async s => { for (const [cc, base] of [[d.c, '/' + anearD()], [loc(d, '~/x').c, '/' + ADIR], [d.c, '/' + DIR + '/' + ADIR], [d.c, '/' + DIR + '/a']]) for (const f of await ls(cc, base + '/' + s)) if (!f.dir && ATT_RE.test(f.name)) set.add(f.name); });
    d.att = set;
  }
  const probe = async d => { await dav(d.c, 'PROPFIND', '/', null, { Depth: '0' }, [], 15000); };

  /* ===================== Éléments, catalogue, index ===================== */
  /* Un élément : { id, t: 'n' note | 'k' tâche | 'f' dossier, rev, title, body (HTML assaini), folder, day, due, done, prio, tags[], att[], pin, trash, cr, mod, del }
     CAT : id → métadonnées (sans le corps) ; IDX : mot → Map(numéro → score). Un élément modifié reçoit un NOUVEAU numéro : l'ancien devient « mort »
     et n'est retiré des listes qu'en une passe groupée (balayage). */
  const CAT = new Map(), BYNAME = new Map(); let IDS = [], DEAD = 0, IDX = new Map(), SORTED = null;
  let LASTREV = 0, DEV = '', UNPUSHED = new Set();
  const revT = r => parseInt(r.slice(0, 9), 36) || 0;
  const nextRev = old => { const t = Math.max(Date.now(), LASTREV + 1, old ? revT(old) + 1 : 0); LASTREV = t; return t.toString(36).padStart(9, '0') + DEV; };
  const strip = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '').toLowerCase();   // sans accents ni voyelles brèves arabes, chiffres et lettres pleine chasse unifiés
  const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
  function tokens(text, max) {
    const out = []; let t = strip(text); if (max && t.length > max) t = t.slice(0, max);
    for (const m of t.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      const w = m[0];
      if (!CJK.test(w)) { if (w.length >= 2 && w.length <= 40) out.push(w); continue; }
      let run = ''; const chars = [...w];
      for (let i = 0; i < chars.length; i++) {
        if (CJK.test(chars[i])) { if (run.length > 1) out.push(run); run = ''; out.push(chars[i]); if (i + 1 < chars.length && CJK.test(chars[i + 1])) out.push(chars[i] + chars[i + 1]); }
        else run += chars[i];
      }
      if (run.length > 1) out.push(run);
    }
    return out;
  }
  const htmlText = html => {
    if (!html) return '';
    const d = new DOMParser().parseFromString(String(html), 'text/html');
    d.body.querySelectorAll('br,p,div,li,h1,h2,h3,tr,blockquote').forEach(n => n.append('\n'));
    return d.body.textContent.replace(/[ \t ]+/g, ' ').replace(/\n[ \n]*/g, '\n').trim();
  };
  function indexItem(it, num) {
    const sc = new Map(), add = (text, w, max) => { for (const k of tokens(text, max)) sc.set(k, Math.min(255, (sc.get(k) || 0) + w)); };
    add(it.title || '', 16, 400); add((it.tags || []).join(' '), 12); add((it.att || []).map(a => a.name).join(' '), 6); add(it.day || '', 2); add(it.due || '', 2);
    const txt = htmlText(it.body);
    add(txt, 1, 300000);
    for (const [k, s] of sc) { let m = IDX.get(k); if (!m) { m = new Map(); IDX.set(k, m); SORTED = null; } m.set(num, s); }
    return txt;
  }
  function applyMeta(it, nm, txt) {   // met à jour catalogue + index d'un élément (it déjà déchiffré)
    const old = CAT.get(it.id);
    if (old && old.n >= 0 && IDS[old.n] === it.id) { IDS[old.n] = null; DEAD++; }
    const meta = { id: it.id, t: it.t, rev: it.rev, nm, n: -1, mod: it.mod || 0, cr: it.cr || 0 };
    if (it.del) meta.del = 1;
    else {
      meta.title = String(it.title || '').slice(0, 300); meta.folder = it.folder || ''; meta.day = it.day || ''; meta.due = it.due || ''; meta.done = it.done ? 1 : 0; meta.prio = it.prio | 0; meta.pin = it.pin ? 1 : 0; meta.trash = it.trash ? 1 : 0;
      meta.tags = (it.tags || []).slice(0, 30); meta.at = (it.att || []).map(a => [a.id, a.n || 1]); meta.col = it.col || ''; meta.ord = it.ord || 0; meta.rem = it.rem | 0; meta.rep = it.rep || ''; if (it.lk && it.lk.length) meta.lk = it.lk.slice(0, 200); if (it.fl) meta.fl = 1;
      meta.n = IDS.length; IDS.push(it.id); const tx = indexItem(it, meta.n); meta.pv = (txt != null ? txt : tx).replace(/\s+/g, ' ').slice(0, 140);
    }
    CAT.set(it.id, meta); BYNAME.set(nm, it.id); LKV++;
    if (DEAD > 2000 && DEAD > IDS.length * 0.25) sweep();
    return meta;
  }
  function sweep() {   // retire des listes de recherche les numéros morts, puis renumérote
    const map = new Map(); let k = 0; const ids = [];
    IDS.forEach((id, i) => { if (id != null) { map.set(i, k++); ids.push(id); } });
    const nx = new Map();
    for (const [w, m] of IDX) { const n2 = new Map(); for (const [i, s] of m) { const j = map.get(i); if (j != null) n2.set(j, s); } if (n2.size) nx.set(w, n2); }
    IDX = nx; IDS = ids; DEAD = 0; SORTED = null;
    for (const m of CAT.values()) m.n = m.n >= 0 && map.has(m.n) ? map.get(m.n) : -1;
  }
  const sortedTok = () => SORTED || (SORTED = [...IDX.keys()].sort());
  function prefixTokens(p) {
    const a = sortedTok(); let lo = 0, hi = a.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < p) lo = mid + 1; else hi = mid; }
    const out = []; for (let i = lo; i < a.length && a[i].startsWith(p) && out.length < 400; i++) out.push(a[i]);
    return out;
  }
  /* Recherche : tous les mots doivent être présents (début de mot ou milieu de mot), « expression exacte », -exclu ; classée par pertinence puis récence. */
  function search(q, o = {}) {
    q = String(q || '').trim(); const phrases = [], neg = [];
    q = q.replace(/"([^"]{1,200})"/g, (_, s) => { phrases.push(strip(s).trim()); return ' ' + s + ' '; });
    q = q.replace(/(^|\s)-(\S+)/g, (_, a, s) => { neg.push(...tokens(s)); return ' '; });
    const terms = [...new Set(tokens(q))].slice(0, 12);
    const LM = lockMap(), ok = m => !m.del && !(LM && LM.has(m.folder || '')) && (o.type ? m.t === o.type : m.t !== 'f' && m.t !== 'm') && (o.trash ? m.trash : !m.trash) && (!o.scope || o.scope.has(m.folder)) && (o.done == null || (m.t !== 'k' || !!m.done === o.done)) && (!o.att || (m.at && m.at.length)) && (!o.day || m.day === o.day);
    let cand = null;
    if (terms.length) {
      for (const t of terms) {
        const hit = new Map();
        const toks = new Set(prefixTokens(t));
        if (t.length >= 3 && toks.size < 40) { let c = 0; for (const k of sortedTok()) if (k.length > t.length && k.includes(t) && c++ < 300) toks.add(k); }
        for (const k of toks) { const m = IDX.get(k); if (!m) continue; const bonus = k === t ? 1.5 : k.startsWith(t) ? 1 : 0.6; for (const [n, s] of m) { if (cand && !cand.has(n)) continue; const v = s * bonus; if (!hit.has(n) || hit.get(n) < v) hit.set(n, v); } }
        if (cand) { const nc = new Map(); for (const [n, v] of hit) nc.set(n, cand.get(n) + v); cand = nc; } else cand = hit;
        if (!cand.size) break;
      }
    }
    const rows = [];
    const consider = (id, score) => { const m = CAT.get(id); if (m && ok(m)) rows.push({ id, score, m }); };
    if (cand) for (const [n, v] of cand) { const id = IDS[n]; if (id != null) consider(id, v); }
    else if (!terms.length && !phrases.length && !neg.length) for (const m of CAT.values()) if (ok(m)) rows.push({ id: m.id, score: 0, m });
    rows.sort((a, b) => b.score - a.score || b.m.mod - a.m.mod);
    return { rows, terms, phrases, neg, total: rows.length };
  }
  /* Vérifie « expression exacte » et -exclu sur les candidats (lit les notes, 400 au plus) ; renvoie les lignes gardées */
  async function refine(res, limit = 400) {
    if (!res.phrases.length && !res.neg.length) return res.rows;
    const out = [];
    for (const r of res.rows.slice(0, limit)) {
      const it = await get(r.id).catch(() => null); if (!it) continue;
      const tx = strip(it.title + '\n' + htmlText(it.body) + '\n' + (it.tags || []).join(' '));
      if (res.phrases.every(p => tx.includes(p)) && !res.neg.some(n => tx.includes(n))) out.push(r);
    }
    return out;
  }
  /* extrait avec les mots trouvés repérés : [[texte, trouvé?], …] */
  function snippet(it, terms, phrases, len = 180) {
    const txt = htmlText(it.body); if (!txt) return [];
    const nrm = Array.from(txt, ch => { const b = strip(ch); return b.length ? b[0] : ch; }).join(''), keys = [...terms, ...(phrases || [])].filter(Boolean);
    let at = -1; for (const k of keys) { const i = nrm.indexOf(k); if (i >= 0 && (at < 0 || i < at)) at = i; }
    const start = Math.max(0, (at < 0 ? 0 : at) - 50), seg = txt.slice(start, start + len), ns = nrm.slice(start, start + len), marks = [];
    for (const k of keys) { let i = 0; while ((i = ns.indexOf(k, i)) >= 0) { marks.push([i, i + k.length]); i += k.length; } }
    marks.sort((a, b) => a[0] - b[0]); const out = []; let p = 0;
    for (const [a, b] of marks) { if (b <= p) continue; const s = Math.max(a, p); if (s > p) out.push([seg.slice(p, s), 0]); out.push([seg.slice(s, b), 1]); p = b; }
    if (p < seg.length) out.push([seg.slice(p), 0]);
    if (start > 0) out.unshift(['… ', 0]); if (start + len < txt.length) out.push([' …', 0]);
    return out.map(x => [x[0].replace(/\n+/g, ' ⏎ '), x[1]]);
  }

  /* ===================== Instantané (démarrage rapide) ===================== */
  let snapDirty = false, snapT = 0, snapTm = 0;
  async function snapBytes() {
    if (DEAD) sweep();
    const idx = {}; for (const [w, m] of IDX) { const a = []; for (const [n, s] of m) a.push(n, s); idx[w] = a; }
    const cat = []; for (const m of CAT.values()) cat.push(m);
    return seal({ v: 1, ids: IDS, cat, idx }, 'snap');
  }
  async function snapLoad(bytes) {
    const s = await unseal(bytes, 'snap'); if (!s || s.v !== 1) throw new Error('instantané inconnu');
    CAT.clear(); BYNAME.clear(); IDX = new Map(); IDS = s.ids.slice(); DEAD = 0; SORTED = null;
    for (const m of s.cat) { CAT.set(m.id, m); BYNAME.set(m.nm, m.id); }
    for (const [w, a] of Object.entries(s.idx)) { const m = new Map(); for (let i = 0; i < a.length; i += 2) m.set(a[i], a[i + 1]); IDX.set(w, m); }
  }
  async function snapSave(force) {
    if (!K || (!snapDirty && !force)) return;
    snapDirty = false; snapT = Date.now();
    try {
      const b = await snapBytes();
      await idb.put(DATA, 'kv', 'snap', b);
      for (const d of DR) if (d.state === 'ok') { try { await putFile(d, 'x', b); } catch { /* prochain essai */ } }
    } catch (e) { snapDirty = true; console.warn(e); }
  }

  /* ===================== Lecture / écriture d'un élément ===================== */
  async function get(id) {
    const m = CAT.get(id); if (!m) return null;
    let r = await idb.get(DATA, 'items', id).catch(() => null);
    if (!r || r.rev !== m.rev) {   // pas (ou ancienne) copie locale : téléchargée sur un lecteur actif
      for (const d of DR) {
        if (d.state === 'down') continue; const sh = m.nm[0];
        try { const b = await getFile(d, 'i/' + sh + '/' + m.nm + '.' + m.rev + (m.del ? '.d' : ''), [404]); if (b) { r = { id, rev: m.rev, nm: m.nm, b }; await idb.ops(DATA, [['items', id, r], ['rv', id, { rev: m.rev, nm: m.nm }]]).catch(() => {}); break; } } catch (e) { setState(d, 'down', e); }
      }
    }
    if (!r) throw new Error('Élément introuvable : aucun lecteur ne répond et il n’est pas gardé sur cet appareil.');
    return unseal(r.b, m.nm + '|' + m.rev);
  }
  async function put(it) {
    if (!K) throw new Error('Pense-Bête est verrouillé.');
    const cur = CAT.get(it.id); const oldRv = cur ? await idb.get(DATA, 'rv', it.id).catch(() => null) : null;
    if (cur) { it.anc = [cur.rev, ...(it.anc || [])].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 12); it.base = oldRv && oldRv.ack === cur.rev ? cur.rev : (it.base || cur.rev); }   // ascendance : sert à reconnaître deux modifications faites chacune de son côté (conflit)
    it.rev = nextRev(cur && cur.rev); it.mod = Date.now(); if (!it.cr) it.cr = (cur && cur.cr) || it.mod;
    const nm = (cur && cur.nm) || await nameOf(it.id), b = await seal(it, nm + '|' + it.rev);
    await idb.ops(DATA, [['items', it.id, { id: it.id, rev: it.rev, nm, b }], ['rv', it.id, { rev: it.rev, nm, ack: oldRv ? oldRv.ack : '' }]]);
    applyMeta(it, nm); snapDirty = true; clearTimeout(snapTm); snapTm = setTimeout(() => snapSave(), 60000); await markUnpushed(it.id, true); push(it.id); emit('items', { id: it.id });
    return it;
  }
  const newItem = (t, extra) => ({ id: uid(), t, title: '', body: '', folder: '', day: '', due: '', done: 0, prio: 0, tags: [], att: [], pin: 0, trash: 0, ...extra });
  async function remove(id) {   // suppression définitive : une « pierre tombale » se propage aux lecteurs
    const cur = CAT.get(id); if (!cur) return;
    for (const [aid, n] of cur.at || []) attForget(aid, n, id).catch(() => {});
    return put({ id, t: cur.t, del: 1 });
  }
  async function markUnpushed(id, on) { on ? UNPUSHED.add(id) : UNPUSHED.delete(id); await idb.put(DATA, 'kv', 'unpushed', [...UNPUSHED]).catch(() => {}); }

  /* ----- conflits : deux modifications du même élément, faites chacune de son côté pendant une coupure ----- */
  const lineage = it => new Set([it.rev, it.base, ...(it.anc || [])].filter(Boolean));
  const sig = it => JSON.stringify([it.title, it.body, it.folder, it.day, it.due, it.rem | 0, it.rep || '', it.done | 0, it.prio | 0, it.tags, it.pin | 0, it.trash | 0, (it.att || []).map(a => a.id)]);
  async function ack(id, rev) { try { const r = await idb.get(DATA, 'rv', id); if (r && r.rev === rev && r.ack !== rev) { r.ack = rev; await idb.put(DATA, 'rv', id, r); } } catch { /* sans importance */ } }
  async function conflictCopy(src) {   // la version « perdante » est gardée comme nouvel élément : rien n'est jamais écrasé en silence
    if (!src || src.del) return;
    const h = await nameOf('cf:' + src.id + ':' + src.rev), cid = h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20, 32);   // identifiant déterminé par la version sauvée : deux appareils qui détectent le même conflit créent la MÊME copie (pas de doublon)
    if (CAT.has(cid)) return;
    const c = { ...src, id: cid, anc: [], base: '', pin: 0, title: String(src.title || '').slice(0, 250) + ' ' + tr('(copie en conflit du {0})').replace('{0}', new Date().toLocaleDateString(typeof LANG !== 'undefined' && LANG !== 'tet' ? LANG : 'pt')), att: (src.att || []).map(a => ({ ...a })) };
    delete c.rev; delete c.cr; await put(c); emit('conflict', { id: c.id });
  }

  /* ----- envoi vers les lecteurs (file d'attente) ----- */
  const PQ = new Set(); let pushing = false;
  function push(id) { PQ.add(id); if (!pushing) setTimeout(pushLoop, 30); }
  async function pushLoop() {
    if (pushing) return; pushing = true;
    try {
      while (PQ.size && K) {
        const batch = [...PQ].slice(0, 8); batch.forEach(i => PQ.delete(i));
        await Promise.all(batch.map(async id => {
          const m = CAT.get(id); if (!m) return; const r = await idb.get(DATA, 'items', id); if (!r || r.rev !== m.rev) return;
          let okOne = false, pending = false;
          for (const d of DR) {
            if (d.state === 'down' || !d.listed) { pending = true; continue; }
            const have = d.revs.get(m.nm); if (have && have.rev >= m.rev) { okOne = true; continue; }
            d.busy = (d.busy || 0) + 1; emit('status');
            try {
              await putFile(d, 'i/' + m.nm[0] + '/' + m.nm + '.' + m.rev + (m.del ? '.d' : ''), r.b);
              if (have && have.file) { let seq = false; try { seq = lineage(await unseal(r.b, m.nm + '|' + m.rev)).has(have.rev); } catch { /* inconnu */ } if (seq) await delFile(d, 'i/' + have.file); else (d.extra = d.extra || []).push(have.file); }
              d.revs.set(m.nm, { rev: m.rev, file: m.nm[0] + '/' + m.nm + '.' + m.rev + (m.del ? '.d' : ''), del: !!m.del }); okOne = true;
            } catch (e) { pending = true; setState(d, 'down', e); watch(); } finally { d.busy = Math.max(0, (d.busy || 1) - 1); emit('status'); }
          }
          if (okOne) { await markUnpushed(id, false); await ack(id, m.rev); } else if (!DR.length) await markUnpushed(id, false);
          void pending;
        }));
        pulseOut();
      }
    } finally { pushing = false; }
  }

  /* ===================== Fusion entre les lecteurs ===================== */
  let SY = { busy: false, again: false, p: null };
  async function syncAll(o = {}) {
    if (!K) return;
    if (SY.busy) { SY.again = true; return SY.p; }
    SY.busy = true; DR.forEach(d => { d.sync = 1; }); emit('status'); SY.p = (async () => { try { do { SY.again = false; await syncOnce(o); o = {}; } while (SY.again && K); } finally { SY.busy = false; DR.forEach(d => { d.sync = 0; }); emit('status'); emit('sync', { done: true }); } })();
    return SY.p;
  }
  async function syncOnce(o) {
    emit('sync', { start: true });
    const ups = [];
    await Promise.all(DR.map(async d => {
      try { await listItems(d); if (d.state !== 'ok') setState(d, 'ok'); ups.push(d); }
      catch (e) { d.listed = false; setState(d, 'down', e); }
    }));
    if (!ups.length) { watch(); return; }
    await syncHeader(ups).catch(e => console.warn(e));
    // 1) ce qui diffère : pour chaque nom, la révision la plus récente
    const names = new Set(BYNAME.keys()); for (const d of ups) for (const n of d.revs.keys()) names.add(n);
    const pulls = [], pushes = [];
    for (const n of names) {
      const id = BYNAME.get(n), loc = id ? CAT.get(id) : null; let best = loc ? loc.rev : '', src = null;
      for (const d of ups) { const r = d.revs.get(n); if (r && r.rev > best) { best = r.rev; src = d; } }
      if (src) pulls.push([n, best, src]);
      for (const d of ups) { const r = d.revs.get(n); if ((!r || r.rev < best) && (loc || src)) pushes.push([n, best, d, !!src]); }
    }
    let done = 0; const total = pulls.length + pushes.length, tick = () => { if (total > 20 && ++done % 10 === 0) emit('sync', { progress: done / total }); };
    await pool(pulls, 6, async ([n, rev, d]) => {
      try {
        const e = d.revs.get(n), b = await getFile(d, 'i/' + e.file); if (!b) return;
        const it = await unseal(b, n + '|' + rev), L = CAT.get(it.id);
        if (L && !L.del && !lineage(it).has(L.rev)) { try { const li = await get(it.id); if (li && sig(li) !== sig(it)) await conflictCopy(li); } catch (e) { console.warn('conflit', e); } }   // modifié des deux côtés : la version locale est gardée en copie
        await idb.ops(DATA, [['items', it.id, { id: it.id, rev, nm: n, b }], ['rv', it.id, { rev, nm: n, ack: rev }]]);
        applyMeta(it, n, null); snapDirty = true; UNPUSHED.delete(it.id);
      } catch (e) { console.warn('pull', n, e); if (e && /réponse|délai|Connexion|Erreur du lecteur/.test(e.message || '')) setState(d, 'down', e); }
      tick();
    });
    // les éléments tirés d'un lecteur doivent aussi aller sur l'autre : on revoit la liste des envois avec les revs à jour
    if (pushes.length) pulseOut();   // un lecteur est remis à niveau : les autres appareils sont prévenus
    await pool(pushes, 4, async ([n, rev, d]) => {
      if (d.state === 'down') return;
      const id = BYNAME.get(n), m = id && CAT.get(id); if (!m || m.rev !== rev) { tick(); return; }
      try {
        let r = await idb.get(DATA, 'items', id); if (!r || r.rev !== rev) { const sd = ups.find(x => x !== d && x.revs.get(n) && x.revs.get(n).rev === rev); if (!sd) { tick(); return; } const b = await getFile(sd, 'i/' + sd.revs.get(n).file); if (!b) { tick(); return; } r = { id, rev, nm: n, b }; }
        const file = n[0] + '/' + n + '.' + rev + (m.del ? '.d' : ''), old = d.revs.get(n);
        if (old && !old.del && old.file !== file) {   // la version du lecteur descend-elle de la nôtre ? sinon elle a été modifiée de son côté : on la garde en copie
          try { const li = await unseal(r.b, n + '|' + rev); if (!lineage(li).has(old.rev)) { const ob = await getFile(d, 'i/' + old.file); if (ob) { const oi = await unseal(ob, n + '|' + old.rev); if (sig(oi) !== sig(li)) await conflictCopy(oi); } } } catch (e) { console.warn('conflit', e); }
        }
        await putFile(d, 'i/' + file, r.b); if (old && old.file !== file) await delFile(d, 'i/' + old.file);
        d.revs.set(n, { rev, file, del: !!m.del }); await ack(id, rev);
      } catch (e) { setState(d, 'down', e); }
      tick();
    });
    for (const d of ups) if (d.state === 'ok') for (const f of (d.extra || []).splice(0, 200)) {   // révisions restées sur un lecteur : copie en cas de modification parallèle, puis nettoyage
      try {
        const m0 = REV_RE.exec(f.split('/')[1]), id0 = m0 && BYNAME.get(m0[1]), cm = id0 && CAT.get(id0);
        if (cm && !cm.del && !m0[3] && m0[2] !== cm.rev) { const li = await get(id0); if (li && !lineage(li).has(m0[2])) { const ob = await getFile(d, 'i/' + f, [404]); if (ob) { const oi = await unseal(ob, m0[1] + '|' + m0[2]); if (sig(oi) !== sig(li)) await conflictCopy(oi); } } }
      } catch (e) { console.warn('extra', e); }
      await delFile(d, 'i/' + f);
    }
    for (const m of CAT.values()) if (UNPUSHED.has(m.id) && ups.some(d => { const r = d.revs.get(m.nm); return r && r.rev >= m.rev; })) UNPUSHED.delete(m.id);
    await idb.put(DATA, 'kv', 'unpushed', [...UNPUSHED]).catch(() => {});
    // 2) pièces jointes manquantes sur un lecteur
    if (o.noAtt !== true) await syncAtt(ups).catch(e => console.warn('att', e));
    emit('items', { all: true }); snapDirty = true; await snapSave();
    if (ups.length > 1 && DR.every(d => d.state === 'ok')) emit('sync', { copy: true });
  }
  async function syncAtt(ups) {
    const need = [];   // noms de fichiers attendus : <nom HMAC>.<n>
    for (const m of CAT.values()) if (!m.del && !m.trash) for (const [aid, n] of m.at || []) { const nm = await attPrep(aid); for (let i = 0; i < n; i++) need.push(nm + '.' + i); }
    await Promise.all(ups.map(d => listAtt(d)));
    if (ups.length < 2) return;
    const jobs = []; for (const k of need) for (const d of ups) if (!d.att.has(k)) jobs.push([k, d]);
    await pool(jobs, 3, async ([k, d]) => {
      const src = ups.find(x => x !== d && x.att.has(k)); let b = null;
      try { const loc = await idb.get(DATA, 'att', k); if (loc) b = loc.b; } catch { /* lecture locale impossible */ }
      try {
        if (!b && src) b = await getAtt(src, k);
        if (!b) return; await putFile(d, apath(k), b); d.att.add(k);
      } catch (e) { setState(d, 'down', e); }
    });
  }
  async function syncHeader(ups) {
    let best = HDR, src = null;
    for (const d of ups) { const b = await getFile(d, 'h', [404]).catch(() => null); if (!b) continue; try { const h = JSON.parse(TD.decode(b)); if (h && h.vid === (HDR && HDR.vid) && (!best || h.rev > best.rev)) { best = h; src = d; } } catch { /* ignoré */ } }
    if (src) { HDR = best; await idb.put('pb-boot', 'kv', 'header:' + HDR.vid, HDR); }
    const bytes = TE.encode(JSON.stringify(HDR));
    for (const d of ups) { const b = await getFile(d, 'h', [404]).catch(() => null); let cur = null; try { cur = b && JSON.parse(TD.decode(b)); } catch { /* absent */ } if (!cur || cur.rev < HDR.rev) { try { await putFile(d, 'h', bytes); } catch (e) { setState(d, 'down', e); } } }
  }

  /* ----- surveillance : un lecteur « inactif » est revérifié ; dès qu'il répond, il rattrape tout ce qui lui manque ----- */
  let wT = 0, autoT = 0;
  function watch() {
    if (wT || !K) return;
    wT = setTimeout(async function loop() {
      wT = 0; if (!K) return;
      const downs = DR.filter(d => d.state !== 'ok');
      if (!downs.length) return;
      let back = false;
      await Promise.all(downs.map(async d => { try { await probe(d); back = true; } catch (e) { setState(d, 'down', e); } }));
      if (back) syncAll(); else watch();
    }, 20000);
  }
  function startAuto() { clearInterval(autoT); autoT = setInterval(() => { if (K && document.visibilityState !== 'hidden') syncAll({ noAtt: true }); }, 180000); clearInterval(pulseT); pulseT = setInterval(() => { if (K && document.visibilityState !== 'hidden') pulseCheck(); }, 10000); }

  /* ----- impulsion : un tout petit fichier « pl » est réécrit à CHAQUE envoi ; les autres appareils le consultent toutes les 10 secondes (et au retour sur l'onglet).
     Dès qu'il change sur un lecteur, la fusion complète est lancée tout de suite : une modification faite ailleurs apparaît en quelques secondes au lieu de 3 minutes. ----- */
  let pulseT = 0, pT = 0, pBusy = false, pLast = 0;
  function pulseOut() {
    clearTimeout(pT);
    pT = setTimeout(async () => {
      if (!K) return; const b = TE.encode(JSON.stringify({ t: Date.now(), r: hex(rnd(6)) })), tok = TD.decode(b);
      await Promise.all(DR.filter(d => d.state === 'ok').map(async d => { try { await putFile(d, 'pl', b); d.pulse = tok; } catch { /* le lecteur sera rattrapé par la surveillance */ } }));
    }, 150);
  }
  async function pulseCheck(force) {
    if (!K || pBusy || SY.busy) return; const now = Date.now(); if (!force && now - pLast < 2000) return; pLast = now; pBusy = true;
    try {
      let changed = false;
      await Promise.all(DR.filter(d => d.state === 'ok').map(async d => {
        try { const L = loc(d, 'pl'), r = await dav(L.c, 'GET', L.path, null, { 'x-bust': 1 }, [404], 8000), tok = r.status === 404 ? '' : await r.text(); if (tok && tok !== d.pulse) { d.pulse = tok; changed = true; } } catch { /* revérifié au prochain passage */ }
      }));
      if (changed) syncAll({ noAtt: true });
    } finally { pBusy = false; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pulseCheck(true); });
  addEventListener('focus', () => pulseCheck());
  addEventListener('online', () => pulseCheck(true));

  /* ===================== Pièces jointes ===================== */
  const attNames = new Map();
  const attName = id => attNames.get(id) || '';
  async function attPrep(id) { if (!attNames.has(id)) attNames.set(id, await nameOf('a:' + id)); return attNames.get(id); }
  const attInUse = (id, except) => { for (const m of CAT.values()) if (m.id !== except && !m.del && m.at && m.at.some(a => a[0] === id)) return true; return false; };
  async function attForget(id, n, except) {
    if (attInUse(id, except)) return;
    const nm = await attPrep(id);
    for (let i = 0; i < (n || 1); i++) { const k = nm + '.' + i; idb.del(DATA, 'att', k).catch(() => {}); for (const d of DR) if (d.state === 'ok') { delFile(d, apath(k)); delFile(d, aroot(k)); delFile(d, aold(k)); delFile(d, alegacy(k)); } }
  }
  /* Ajoute un fichier : coupé en morceaux de 4 Mo, chaque morceau chiffré. onprog(0..1). Renvoie { id, name, type, size, n } */
  /* Après jointure : l'original pris dans la boîte de dépôt (« /Pieces-jointes ») est déplacé dans « <base>/Pieces-jointes/ » (nom unique). Renvoie le chemin d'archivage ou ''. */
  async function archiveSrc(src) {
    const c = src && src.c, p = src && String(src.path || ''); if (!c || !/^\/Pieces-jointes\/[^/]+(\/[^/]+)*$/.test(p)) return '';
    const rc = { ...c, base: '' }, dir = '/' + [String(c.base || '').replace(/^\/+|\/+$/g, ''), anearD()].filter(Boolean).join('/');
    await mkdirs(rc, new Set(), dir.slice(1));
    const have = new Set((await ls(rc, dir)).map(f => f.name)); let name = p.split('/').pop(); const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    for (let n = 2; have.has(name) && n < 500; n++) name = stem + ' (' + n + ')' + ext;
    await dav(rc, 'MOVE', p, null, { Destination: dUrl(rc, dir + '/' + name), Overwrite: 'F' });
    return dir + '/' + name;
  }
  async function attAdd(file, name, onprog) {
    if (!K) throw new Error('Pense-Bête est verrouillé.');
    const id = uid().replace(/-/g, ''), nm = await attPrep(id), n = Math.max(1, Math.ceil(file.size / CHUNK)), up = [];
    for (let i = 0; i < n; i++) {
      const u = new Uint8Array(await file.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer()), b = await seal(null, 'a:' + id + ':' + i, u), k = nm + '.' + i;
      await idb.put(DATA, 'att', k, { b, at: Date.now() });
      for (const d of DR) { if (d.state === 'down') continue; try { await putFile(d, apath(k), b); if (d.att) d.att.add(k); up.push(d.id); } catch (e) { setState(d, 'down', e); watch(); } }
      onprog && onprog((i + 1) / n);
    }
    attEvict().catch(() => {});
    return { id, name: String(name || file.name || 'fichier').slice(0, 200), type: file.type || '', size: file.size, n };
  }
  async function attBlob(a, onprog) {
    const nm = await attPrep(a.id), parts = [];
    for (let i = 0; i < (a.n || 1); i++) {
      const k = nm + '.' + i; let r = await idb.get(DATA, 'att', k).catch(() => null), b = r && r.b;
      if (!b) {
        for (const d of DR) { if (d.state === 'down') continue; try { b = await getAtt(d, k); if (b) break; } catch (e) { setState(d, 'down', e); watch(); } }
        if (!b) throw new Error('Pièce jointe introuvable : aucun lecteur actif ne la contient pour le moment.');
        idb.put(DATA, 'att', k, { b, at: Date.now() }).catch(() => {});
      }
      parts.push(await unseal(b, 'a:' + a.id + ':' + i, true)); onprog && onprog((i + 1) / (a.n || 1));
    }
    return new Blob(parts, { type: a.type || 'application/octet-stream' });
  }
  async function attEvict() {   // cache local borné : on garde les plus récemment utilisées (lecture au curseur : rien n'est gardé en mémoire)
    const d = await dbOpen(DATA), rows = []; let tot = 0;
    await new Promise((res, rej) => { const q = d.transaction('att').objectStore('att').openCursor(); q.onsuccess = () => { const c = q.result; if (c) { rows.push([c.key, c.value.at, c.value.b.length]); tot += c.value.b.length; c.continue(); } else res(); }; q.onerror = () => rej(q.error); });
    if (tot <= CACHE_MAX) return; rows.sort((a, b) => a[1] - b[1]);
    for (const [k, , n] of rows) { if (tot <= CACHE_MAX * 0.8) break; await idb.del(DATA, 'att', k); tot -= n; }
  }

  /* ===================== Coffre : création, déverrouillage, verrouillage ===================== */
  let HDR = null, TMP = null;   // en-tête ; { conns, drives, relay } d'un appareil qui rejoint un coffre existant
  const trace = () => { const v = lsGet('pb.trace'); return v === 'keep' || v === 'none' || v === 'trust' ? v : 'wipe'; };   // trust = « appareil de confiance » : copie chiffrée gardée, un seul facteur (mot de passe ou clé d’accès)
  const cfgSave = async () => { if (!K || !CFG) return; await idb.put('pb-boot', 'kv', 'cfg:' + VID, await seal(CFG, 'cfg')); };
  function buildDrives() {
    DR.length = 0;
    for (const id of CFG.drives || []) { const c = (CFG.conns || []).find(x => x.id === id); if (c) DR.push({ id: c.id, name: c.name || c.url, c, state: 'unknown', err: '', revs: new Map(), att: new Set(), dirs: new Set(), listed: false, extra: [] }); }
    RS.url = (CFG.relay && CFG.relay.url) || ''; RS.tok = (CFG.relay && CFG.relay.tok) || '';
  }
  async function loadLocal() {
    DEV = lsGet('pb.dev') || ''; if (!/^[0-9a-z]{3}$/.test(DEV)) { DEV = Array.from(rnd(3), b => (b % 36).toString(36)).join(''); lsSet('pb.dev', DEV); }
    const up = await idb.get(DATA, 'kv', 'unpushed').catch(() => null); UNPUSHED = new Set(up || []);
  }
  async function bringUp() {   // clés prêtes : config, instantané, index
    await loadLocal();
    const cb = await idb.get('pb-boot', 'kv', 'cfg:' + VID).catch(() => null);
    if (TMP) CFG = { conns: TMP.conns, drives: TMP.drives, relay: TMP.relay || { url: '', tok: '' } };
    else if (cb) CFG = await unseal(cb, 'cfg'); else throw new Error('Réglages introuvables : joignez un lecteur WebDAV (code de liaison).');
    CFG.conns = CFG.conns || []; CFG.drives = CFG.drives || []; CFG.relay = CFG.relay || { url: '', tok: '' };
    buildDrives(); await cfgSave(); TMP = null;
    CAT.clear(); BYNAME.clear(); IDX = new Map(); IDS = []; DEAD = 0; SORTED = null;
    let loaded = false;
    const sb = await idb.get(DATA, 'kv', 'snap').catch(() => null);
    if (sb) { try { await snapLoad(sb); loaded = true; } catch { /* reconstruit */ } }
    if (!loaded) for (const d of DR) { try { const b = await getFile(d, 'x', [404]); if (b) { await snapLoad(b); loaded = true; setState(d, 'ok'); break; } } catch (e) { setState(d, 'down', e); } }
    // copie locale plus récente que l'instantané : on réindexe ces éléments
    const rv = await idb.all(DATA, 'rv').catch(() => []);
    for (const [id, v] of rv) { const m = CAT.get(id); if (!m || m.rev < v.rev) { try { const r = await idb.get(DATA, 'items', id); applyMeta(await unseal(r.b, v.nm + '|' + v.rev), v.nm); } catch { /* ignoré */ } } }
    emit('items', { all: true }); emit('status');
    startAuto(); syncAll();
  }
  const hdrBytes = () => TE.encode(JSON.stringify(HDR));
  async function hdrSave() { HDR.rev = nextRev(); await idb.put('pb-boot', 'kv', 'header:' + HDR.vid, HDR); for (const d of DR) if (d.state === 'ok') { try { await putFile(d, 'h', hdrBytes()); } catch (e) { setState(d, 'down', e); } } pulseOut(); }
  /* Crée un coffre : conns = lecteurs saisis, drives = identifiants des 1 ou 2 lecteurs qui stockeront les données. Renvoie la clé de récupération. */
  const slug = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  const normDir = d => String(d || '').trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '');
  const dirOk = d => { const s = d.split('/'); return s.length >= 1 && s.length <= 6 && d.length <= 200 && s.every(x => x.length >= 1 && x.length <= 60 && x === x.trim() && !x.startsWith('.') && !/[\\:*?"<>|\u0000-\u001f]/.test(x)); };   // chemin sur les lecteurs : dossier ou sous-dossiers (noms existants acceptés : espaces, accents)
  const defDir = label => VLIST.length ? 'PenseBete-' + (slug(label) || uid().slice(0, 6)) : 'PenseBete';
  async function vlistSave() { await idb.put('pb-boot', 'kv', 'vaults', VLIST); }
  async function register(label) { VLIST = VLIST.filter(v => v.vid !== HDR.vid); VLIST.push({ vid: HDR.vid, label: String(label || 'Pense-Bête').slice(0, 40), dir: DIR, t: Date.now() }); await vlistSave(); }
  async function create({ pw, conns, drives, relay, label, dir }) {
    if (String(pw).length < 10) throw new Error('Mot de passe : 10 caractères minimum.');
    DIR = normDir(dir) || defDir(label); if (!dirOk(DIR)) throw new Error('Nom de dossier invalide : évitez \\ : * ? " < > | et les noms commençant par un point.');
    if (!drives || !drives.length) throw new Error('Choisissez au moins un lecteur WebDAV.');
    await loadLocal();
    const dek = rnd(32), salt = rnd(16), rk = rnd(20);
    K = await subKeys(dek);
    HDR = { v: 1, vid: hex(rnd(8)), rev: nextRev(), it: ITER, ps: b64e(salt), pw: await wrap(await pwKey(pw, salt, ITER), dek, 'pb-dek'), rk: await wrap(await hkdfKey(rk, 'pb-rk-v1'), dek, 'pb-dek'), pk: [] };
    VID = HDR.vid; DATA = 'pb-data-' + VID; TMP = { conns, drives, relay }; CFG = null; TMP.label = label;
    await idb.drop(DATA);
    try {
      await bringUpFresh();
    } catch (e) { K = null; HDR = null; VID = ''; CFG = null; TMP = null; DR.length = 0; throw e; }
    return b32(rk).replace(/(.{4})(?=.)/g, '$1-');
  }
  async function bringUpFresh() {
    CFG = { conns: TMP.conns, drives: TMP.drives, relay: TMP.relay || { url: '', tok: '' } }; buildDrives();
    // le premier lecteur doit répondre ; l'en-tête est écrit sur chaque lecteur actif
    let okN = 0;
    for (const d of DR) { try { await probe(d); if (await getFile(d, 'h', [404])) throw new Error('Ce dossier « ' + DIR + ' » contient déjà un Pense-Bête : choisissez un autre nom de dossier, ou utilisez « Retrouver mon Pense-Bête ».'); await listItems(d); setState(d, 'ok'); await putFile(d, 'h', hdrBytes()); okN++; } catch (e) { setState(d, 'down', e); if (/contient déjà/.test(e.message)) { DR.length = 0; throw e; } } }
    if (!okN) throw new Error('Aucun lecteur WebDAV ne répond : ' + (DR[0] && DR[0].err || 'vérifiez l’adresse et les identifiants.'));
    const lab = TMP.label; TMP = null; await idb.put('pb-boot', 'kv', 'header:' + HDR.vid, HDR); await cfgSave(); await register(lab); lsSet('pb.has', '1');
    await loadLocal(); CAT.clear(); BYNAME.clear(); IDX = new Map(); IDS = []; DEAD = 0; SORTED = null; emit('status'); startAuto(); watch();
  }
  /* Appareil qui rejoint un coffre existant : on lit l'en-tête sur le premier lecteur qui répond (aucun secret n'y est lisible). */
  async function join({ conns, drives, relay, dir, label }) {
    DIR = normDir(dir) || 'PenseBete'; if (!dirOk(DIR)) throw new Error('Nom de dossier invalide : évitez \\ : * ? " < > | et les noms commençant par un point.');
    CFG = { conns, drives, relay: relay || { url: '', tok: '' } }; buildDrives(); let h = null, err = null;
    for (const d of DR) { try { const b = await getFile(d, 'h', [404]); if (b) { const x = JSON.parse(TD.decode(b)); if (!h || (x.vid === h.vid && x.rev > h.rev)) h = x; } setState(d, 'ok'); } catch (e) { err = e; setState(d, 'down', e); } }   // tous les lecteurs sont lus : on garde l'en-tête le plus récent (un lecteur de secours peut être en retard)
    if (!h) { CFG = null; DR.length = 0; DIR = 'PenseBete'; throw new Error(err ? err.message : 'Aucun Pense-Bête trouvé sur ce lecteur : vérifiez que c’est le bon lecteur (dossier « PenseBete »).'); }
    HDR = h; VID = h.vid; DATA = 'pb-data-' + VID; TMP = { conns, drives, relay, label }; CFG = null; DR.length = 0; await idb.put('pb-boot', 'kv', 'header:' + HDR.vid, HDR); await register(label); lsSet('pb.has', '1');
  }
  async function open(dek) { K = await subKeys(dek); await bringUp(); }
  async function refreshHeaderRemote() {   // mot de passe changé sur un autre appareil : on lit l'en-tête le plus récent sur les lecteurs saisis
    let best = null;
    if (!TMP) return false;
    for (const id of TMP.drives) { const cn = TMP.conns.find(x => x.id === id); if (!cn) continue; try { const b = await getFile({ c: cn, dirs: new Set() }, 'h', [404]); if (b) { const h = JSON.parse(TD.decode(b)); if (h.vid === HDR.vid && h.rev > (best || HDR).rev) best = h; } } catch { /* suivant */ } }
    if (best) { HDR = best; await idb.put('pb-boot', 'kv', 'header:' + HDR.vid, HDR); return true; }
    return false;
  }
  async function unlockPw(pw) {
    if (!HDR) throw new Error('Aucun Pense-Bête sur cet appareil.');
    const attempt = async p => { try { return await unwrap(await pwKey(p, b64d(HDR.ps), HDR.it || ITER), HDR.pw, 'pb-dek'); } catch { return null; } };
    const tr1 = String(pw).replace(/[\u200B-\u200D\u2060\uFEFF\u00A0]/g, m => m === '\u00A0' ? ' ' : '').trim();   // espace, retour à la ligne ou caractère invisible parasite après un copier-coller (surtout sur mobile) : essayé seulement si le mot de passe tel quel échoue
    const tries = async () => { let d = await attempt(pw); if (!d && tr1 && tr1 !== pw) d = await attempt(tr1); return d; };
    let dek = await tries();
    if (!dek && TMP && await refreshHeaderRemote()) dek = await tries();
    if (!dek) throw new Error('Mot de passe incorrect.');
    await open(dek);
  }
  async function refreshHeader(link) {   // mot de passe changé sur un autre appareil : relit l'en-tête le plus récent avec les lecteurs d'un fichier ou code de liaison (même coffre uniquement)
    if (!HDR) throw new Error('Aucun Pense-Bête sur cet appareil.');
    const keep = TMP; TMP = { conns: link.conns || [], drives: link.drives && link.drives.length ? link.drives : (link.conns || []).map(x => x.id), relay: link.relay };
    try { return await refreshHeaderRemote(); } finally { TMP = keep; }
  }
  async function unlockRecovery(code) {
    let rk; try { rk = unb32(code); } catch (e) { throw e; }
    let dek; try { dek = await unwrap(await hkdfKey(rk, 'pb-rk-v1'), HDR.rk, 'pb-dek'); } catch { throw new Error('Clé de récupération incorrecte.'); }
    await open(dek);
  }
  async function unlockPasskey() {
    if (!HDR || !(HDR.pk || []).length) throw new Error('Aucune clé d’accès pour ce coffre : utilisez le mot de passe.');
    const g = await pkGet(HDR.pk); let dek;
    try { dek = await unwrap(await hkdfKey(g.prf, 'pb-pk-v1'), HDR.pk[g.i].w, 'pb-dek'); } catch { throw new Error('Cette clé d’accès ne correspond plus : utilisez le mot de passe.'); }
    await open(dek);
  }
  async function addPasskey(name) {
    if (!K) throw new Error('Pense-Bête est verrouillé.'); if (!pkOk()) throw new Error('Les clés d’accès ne sont pas disponibles ici (navigateur récent et adresse https nécessaires).');
    const list = HDR.pk || []; if (list.length >= 8) throw new Error('8 clés d’accès au maximum.');
    let c;
    try { c = await navigator.credentials.create({ publicKey: { rp: { name: 'Pense-Bête' }, user: { id: rnd(16), name: 'Pense-Bête', displayName: 'Pense-Bête' }, challenge: rnd(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 120000, extensions: { prf: {} }, excludeCredentials: list.map(e => ({ type: 'public-key', id: b64d(e.cid) })) } }); }
    catch (e) { throw new Error(e && e.name === 'NotAllowedError' ? 'Création de la clé d’accès annulée.' : e && e.name === 'InvalidStateError' ? 'Cette clé d’accès existe déjà sur cet appareil.' : 'Création de la clé d’accès impossible ici.'); }
    const salt = list.length ? b64d(list[0].salt) : rnd(32), cid = new Uint8Array(c.rawId);
    const g = await pkGet([{ cid: b64e(cid), salt: b64e(salt) }]);   // un essai réel : certains navigateurs n'annoncent le PRF qu'à la lecture
    HDR.pk = [...list, { cid: b64e(cid), salt: b64e(salt), w: await wrap(await hkdfKey(g.prf, 'pb-pk-v1'), K.dek, 'pb-dek'), n: String(name || 'Appareil').slice(0, 30), t: Date.now() }];
    await hdrSave(); emit('status');
  }
  async function removePasskey(cid) { HDR.pk = (HDR.pk || []).filter(e => e.cid !== cid); await hdrSave(); emit('status'); }
  async function changePassword(oldPw, newPw) {
    if (String(newPw).length < 10) throw new Error('Mot de passe : 10 caractères minimum.');
    try { await unwrap(await pwKey(oldPw, b64d(HDR.ps), HDR.it || ITER), HDR.pw, 'pb-dek'); } catch { throw new Error('Mot de passe actuel incorrect.'); }
    const salt = rnd(16); HDR.ps = b64e(salt); HDR.it = ITER; HDR.pw = await wrap(await pwKey(newPw, salt, ITER), K.dek, 'pb-dek'); await hdrSave();
  }
  async function newRecovery() { const rk = rnd(20); HDR.rk = await wrap(await hkdfKey(rk, 'pb-rk-v1'), K.dek, 'pb-dek'); await hdrSave(); return b32(rk).replace(/(.{4})(?=.)/g, '$1-'); }
  /* code de liaison : réglages des lecteurs chiffrés par une phrase secrète, à coller sur un autre appareil */
  async function packLink(obj, secret) {   // chiffre { conns, drives, relay, dir, label } avec une phrase secrète → « PB1.… »
    if (String(secret).length < 10) throw new Error('Phrase secrète : 10 caractères minimum.');
    const salt = rnd(16), iv = rnd(12), key = await pwKey(secret, salt, ITER), raw = TE.encode(JSON.stringify({ v: 1, ...obj }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode('pb-link') }, key, raw)), o = new Uint8Array(28 + ct.length); o.set(salt); o.set(iv, 16); o.set(ct, 28);
    return 'PB1.' + b64e(o);
  }
  /* fichier de liaison .PB : binaire (illisible dans un bloc-notes), chiffré AES-GCM ; mot de passe de fichier facultatif.
     Sans mot de passe, la clé est celle de l’application : le fichier est illisible à l’œil mais pas secret → à traiter comme une clé. */
  const FKEY = 'sormick-pb-liaison-fichier-v1', FMAG = [0x50, 0x42, 0x4c, 0x4b];
  async function packLinkFile(obj, pw) {
    const salt = rnd(16), iv = rnd(12), key = await pwKey(pw || FKEY, salt, ITER), raw = TE.encode(JSON.stringify({ v: 1, ...obj }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: TE.encode('pb-linkfile') }, key, raw)), o = new Uint8Array(34 + ct.length);
    o.set(FMAG); o[4] = 1; o[5] = pw ? 1 : 0; o.set(salt, 6); o.set(iv, 22); o.set(ct, 34); return o;
  }
  const linkFileInfo = b => { b = new Uint8Array(b); return b.length > 50 && FMAG.every((x, i) => b[i] === x) ? { pw: !!(b[5] & 1) } : null; };
  async function parseLinkFile(b, pw) {
    b = new Uint8Array(b); const inf = linkFileInfo(b); if (!inf) throw new Error('Ce fichier n’est pas un fichier de liaison Pense-Bête (.PB).');
    if (inf.pw && !pw) throw new Error('Mot de passe du fichier requis.');
    let j; try { j = JSON.parse(TD.decode(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(22, 34), additionalData: TE.encode('pb-linkfile') }, await pwKey(inf.pw ? pw : FKEY, b.slice(6, 22), ITER), b.slice(34))))); } catch { throw new Error('Mot de passe du fichier incorrect ou fichier abîmé.'); }
    if (!j || !Array.isArray(j.conns)) throw new Error('Fichier de liaison invalide.');
    return { conns: j.conns, drives: j.drives || [], relay: j.relay, dir: j.dir || 'PenseBete', label: j.label || '' };
  }
  const linkObj = () => { if (!CFG) throw new Error('Pense-Bête est verrouillé.'); return { conns: CFG.conns, drives: CFG.drives, relay: CFG.relay, dir: DIR, label: (VLIST.find(v => v.vid === VID) || {}).label || '' }; };
  const linkFile = pw => packLinkFile(linkObj(), pw);
  async function linkCode(secret) {
    if (!CFG) throw new Error('Pense-Bête est verrouillé.');
    return packLink({ conns: CFG.conns, drives: CFG.drives, relay: CFG.relay, dir: DIR, label: (VLIST.find(v => v.vid === VID) || {}).label || '' }, secret);
  }
  async function parseLink(code, secret) {
    const m = /^PB1\.([A-Za-z0-9+/=]+)$/.exec(String(code).replace(/\s+/g, '')); if (!m) throw new Error('Code de liaison invalide.');
    const r = b64d(m[1]); let j;
    try { j = JSON.parse(TD.decode(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.slice(16, 28), additionalData: TE.encode('pb-link') }, await pwKey(secret, r.slice(0, 16), ITER), r.slice(28))))); } catch { throw new Error('Phrase secrète incorrecte ou code abîmé.'); }
    if (!j || !Array.isArray(j.conns)) throw new Error('Code de liaison invalide.');
    return { conns: j.conns, drives: j.drives || [], relay: j.relay, dir: j.dir || 'PenseBete', label: j.label || '' };
  }

  /* ----- dossiers verrouillés : un mot de passe par dossier (sous-dossiers compris) ; accès, modification et suppression refusés tant qu’il n’est pas saisi.
     Protection de l’application : les données restent de toute façon chiffrées par la clé du coffre. Réouverture automatique : 10 min sans activité. ----- */
  let LKV = 0; const UNL = new Map(), FTTL = 10 * 60000; let LMC = null, lkT = 0;
  const lockHash = async (pw, salt) => b64e(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, await crypto.subtle.importKey('raw', TE.encode(String(pw).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), 256)));
  const rootOpen = id => { const t = UNL.get(id); return !!t && Date.now() - t < FTTL; };
  function lockMap() {   // dossier inaccessible en ce moment → dossier verrouillé qui le ferme ; null s’il n’y a aucun verrou
    const key = LKV + ':' + CAT.size + ':' + [...UNL].map(([k, t]) => k + (Date.now() - t < FTTL ? 1 : 0)).join(',');
    if (LMC && LMC.key === key) return LMC.map;
    let any = false; for (const m of CAT.values()) if (m.fl && m.t === 'f' && !m.del) { any = true; break; }
    let map = null;
    if (any) { map = new Map(); for (const f of CAT.values()) { if (f.t !== 'f' || f.del) continue; let id = f.id, g = 0; while (id && g++ < 40) { const x = CAT.get(id); if (!x || x.del) break; if (x.fl && !rootOpen(x.id)) { map.set(f.id, x.id); break; } id = x.folder; } } if (!map.size) map = null; }
    LMC = { key, map }; return map;
  }
  const lockErr = root => { const e = new Error('Dossier verrouillé : saisissez son mot de passe.'); e.locked = true; e.root = root; return e; };
  const lockRoot = id => { const mp = lockMap(); return (mp && mp.get(id || '')) || ''; };   // « dossier verrouillé qui ferme ce dossier » ('' si accessible)
  const guardItem = m => { const mp = lockMap(); if (!mp || !m) return; const r = mp.get(m.id) || mp.get(m.folder || ''); if (r) throw lockErr(r); };
  const hidLk = (mp, m) => mp.has(m.folder || '') || (m.t === 'f' && mp.has(m.id));   // masqué : contenu d’un dossier verrouillé fermé, et ce dossier lui-même
  const catView = { get size() { let n = 0; for (const _ of this.values()) n++; return n; }, get: id => { const m = CAT.get(id), mp = m && lockMap(); return m && mp && hidLk(mp, m) ? undefined : m; }, has(id) { return this.get(id) !== undefined; },
    *values() { const mp = lockMap(); for (const m of CAT.values()) if (!(mp && hidLk(mp, m))) yield m; }, *entries() { for (const m of this.values()) yield [m.id, m]; }, *keys() { for (const m of this.values()) yield m.id; }, forEach(f) { for (const m of this.values()) f(m, m.id, this); }, [Symbol.iterator]() { return this.entries(); } };
  const gGet = async id => { guardItem(CAT.get(id)); return get(id); };
  const gPut = async it => { const cur = CAT.get(it.id); guardItem(cur); guardItem(it); return put(it); };
  const gRemove = async id => { guardItem(CAT.get(id)); return remove(id); };
  const lkStart = () => { if (!lkT) lkT = setInterval(() => { const had = UNL.size; for (const [k, t] of UNL) if (Date.now() - t >= FTTL) UNL.delete(k); if (UNL.size !== had) { LKV++; emit('items', {}); } if (!UNL.size) { clearInterval(lkT); lkT = 0; } }, 15000); };
  async function lockFolderSet(id, pw) {
    if (String(pw).length < 6) throw new Error('Mot de passe du dossier : 6 caractères minimum.');
    const f = await get(id); if (!f || f.t !== 'f') throw new Error('Dossier introuvable.'); const salt = rnd(16); f.fl = { s: b64e(salt), h: await lockHash(pw, salt) }; await put(f); UNL.delete(id); LKV++; emit('items', {});   // masqué tout de suite
  }
  async function lockVerify(id, pw) { const f = await get(id); if (!f || !f.fl) throw new Error('Ce dossier n’est pas verrouillé.'); if (await lockHash(pw, b64d(f.fl.s)) !== f.fl.h) throw new Error('Mot de passe du dossier incorrect.'); return f; }
  const folderLock = {
    info: id => { const m = CAT.get(id); const mp = lockMap(); return { own: !!(m && m.fl), root: (mp && mp.get(id || '')) || '' }; },
    root: lockRoot,
    set: lockFolderSet,
    async open(id, pw) { await lockVerify(id, pw); UNL.set(id, Date.now()); lkStart(); LKV++; emit('items', {}); },
    async openAny(pw) {   // un seul mot de passe : affiche tous les dossiers masqués qui l’utilisent (chaque dossier peut avoir le sien)
      let n = 0; for (const m of [...CAT.values()]) { if (m.t === 'f' && m.fl && !m.del && !m.trash && !rootOpen(m.id)) { try { const f = await get(m.id); if (f && f.fl && await lockHash(pw, b64d(f.fl.s)) === f.fl.h) { UNL.set(m.id, Date.now()); n++; } } catch { /* ignoré */ } } }
      if (!n) throw new Error('Mot de passe incorrect.'); lkStart(); LKV++; emit('items', {}); return n;
    },
    hidden: () => [...CAT.values()].filter(m => m.t === 'f' && m.fl && !m.del && !m.trash && !rootOpen(m.id)).length,
    close(id) { if (id) UNL.delete(id); else UNL.clear(); LKV++; emit('items', {}); },
    async remove(id, pw) { const f = await lockVerify(id, pw); delete f.fl; await put(f); UNL.delete(id); LKV++; },
    async change(id, oldPw, newPw) { const f = await lockVerify(id, oldPw); if (String(newPw).length < 6) throw new Error('Mot de passe du dossier : 6 caractères minimum.'); const salt = rnd(16); f.fl = { s: b64e(salt), h: await lockHash(newPw, salt) }; await put(f); },
    touch() { const n = Date.now(); for (const k of UNL.keys()) UNL.set(k, n); },
    list: () => [...CAT.values()].filter(m => m.t === 'f' && m.fl && !m.del && !m.trash).map(m => ({ id: m.id, title: m.title, open: rootOpen(m.id) }))
  };

  /* ----- zone rouge : effacer TOUT le Pense-Bête (lecteurs + cet appareil) ; exige le mot de passe ET le code/fichier de liaison de ce Pense-Bête ----- */
  async function eraseEverything(pw, link) {
    if (!K || !CFG) throw new Error('Pense-Bête est verrouillé.');
    let ok = false; try { await unwrap(await pwKey(pw || '', b64d(HDR.ps), HDR.it || ITER), HDR.pw, 'pb-dek'); ok = true; } catch { /* mauvais mot de passe */ }
    if (!ok) throw new Error('Mot de passe incorrect.');
    if (!link || !Array.isArray(link.conns) || !link.conns.some(x => (CFG.conns || []).some(c => c.url === x.url && c.user === x.user && (c.base || '') === (x.base || '')))) throw new Error('Ce code de liaison ne correspond pas à ce Pense-Bête.');
    const drs = [...DR], vid = VID, res = { ok: [], fail: [] };
    clearInterval(autoT); clearTimeout(wT); wT = 0;
    const attKeys = []; for (const m of CAT.values()) for (const [aid, n] of m.at || []) { const nm = await attPrep(aid); for (let i = 0; i < n; i++) attKeys.push(nm + '.' + i); }
    const wipeAtt = async () => { for (const d of drs) await pool(attKeys, 4, async k => { await delFile(d, apath(k)); await delFile(d, aroot(k)); }); };
    await wipeAtt();
    const wipeRemote = async () => { for (const d of drs) { try { await dav(d.c, 'DELETE', '/' + DIR + '/', null, {}, [404]); if (!res.ok.includes(d.name)) res.ok.push(d.name); res.fail = res.fail.filter(f => f.name !== d.name); } catch (e) { if (!res.fail.some(f => f.name === d.name) && !res.ok.includes(d.name)) res.fail.push({ name: d.name, msg: String(e.message || e) }); } } };
    await wipeRemote();
    await lock({ fast: true, keep: true }); await wipeRemote();   // 2e passage : ce qu’une synchronisation en cours aurait pu réécrire
    await removeVault(vid); await wipeData(false);
    return res;
  }

  /* ----- effacement des traces ----- */
  const pendingLocal = () => UNPUSHED.size;
  const allData = async () => { try { return indexedDB.databases ? (await indexedDB.databases()).map(x => x.name).filter(n => /^pb-data/.test(n)) : []; } catch { return []; } };
  async function wipeData(all) {   // copie de travail (éléments, pièces jointes, index) de TOUS les utilisateurs ; les en-têtes et réglages chiffrés restent pour rouvrir avec le mot de passe
    for (const n of new Set(all ? [DATA, ...await allData()] : [DATA])) await idb.drop(n);
    try { if (window.caches) for (const k of await caches.keys()) if (/^pb-(data|tmp)/.test(k)) await caches.delete(k); } catch { /* facultatif */ }
    try { sessionStorage.clear(); } catch { /* facultatif */ }
  }
  async function wipeAll() { await wipeData(true); await idb.drop('pb-boot'); VLIST = []; HDR = null; VID = ''; for (const k of ['pb.has', 'pb.dev', 'pb.al', 'pb.view']) lsSet(k, null); try { if (window.caches) for (const k of await caches.keys()) if (/^pb-/.test(k)) await caches.delete(k); } catch { /* facultatif */ } }
  async function lock(o = {}) {
    if (K) { try { if (!o.fast) { await Promise.race([pushLoop(), sleep(4000)]); await Promise.race([snapSave(true), sleep(4000)]); } } catch { /* au mieux */ } }
    UNL.clear(); LKV++; K = null; CFG = null; CAT.clear(); BYNAME.clear(); IDX = new Map(); IDS = []; DEAD = 0; SORTED = null; DR.length = 0; PQ.clear(); attNames.clear();
    clearInterval(autoT); clearTimeout(wT); wT = 0; RS.url = ''; RS.tok = '';
    const t = trace(); const unsafe = UNPUSHED.size > 0;
    if (!o.keep) { if (t === 'none') { if (!unsafe) await wipeAll(); } else if (t === 'wipe') { if (!unsafe) await wipeData(); } }
    emit('lock', { unsafe });
  }
  /* fermeture de l'onglet : effacement le plus rapide possible (sans attendre) */
  function quickWipe() { const t = trace(); if (!K || t === 'keep' || t === 'trust' || UNPUSHED.size) return; try { indexedDB.deleteDatabase(DATA); if (t === 'none') { indexedDB.deleteDatabase('pb-boot'); } } catch { /* rien */ } }

  return {
    async testConn(c, relay) {   // → { ok, msg } ; essaie le lecteur tel quel (relais d'essai facultatif)
      TRY = relay && relay.url ? relay : null; const d = { c: { ...c }, dirs: new Set() };
      try { await probe(d); await ls(d.c, '/'); return { ok: true, relay: d.c.relay === true || d.c.rm === 'relay' }; } catch (e) { return { ok: false, msg: e.message }; } finally { TRY = null; }
    },
    async browseDirs(c, path, relay) {   // sous-dossiers d’un dossier d’un lecteur (assistant de création, avant que le coffre existe)
      TRY = relay && relay.url ? relay : null; const d = { c: { ...c }, dirs: new Set() };
      try { await probe(d); return (await ls(d.c, path || '/')).filter(f => f.dir && !f.name.startsWith('.')).map(f => f.name).sort((a, b) => a.localeCompare(b)); } finally { TRY = null; }
    },
    async makeDir(c, path, relay) { TRY = relay && relay.url ? relay : null; const d = { c: { ...c }, dirs: new Set() }; try { await probe(d); await mkdirs(d.c, d.dirs, normDir(path)); } finally { TRY = null; } },
    normDir, on, status: () => (K ? 'open' : HDR ? 'locked' : VLIST.length ? 'choose' : 'new'), hasHeader: () => !!HDR,
    async init() { try { VLIST = (await idb.get('pb-boot', 'kv', 'vaults')) || []; } catch { VLIST = []; } HDR = null; VID = ''; if (VLIST.length === 1) await selectV(VLIST[0].vid); return VLIST.length; },
    attDir: () => '/' + ADIR, attRe: ATT_RE, vaults: () => VLIST.map(v => ({ ...v })), select: selectV, deselect() { if (K) return; HDR = null; VID = ''; TMP = null; }, current: () => VID ? VLIST.find(v => v.vid === VID) || null : null, removeVault, defDir, slug,
    create, join, packLink, unlockPw, refreshHeader, unlockPasskey, unlockRecovery, lock, addPasskey, removePasskey, changePassword, newRecovery, linkCode, parseLink, packLinkFile, parseLinkFile, linkFileInfo, linkFile, eraseEverything,
    passkeys: () => (HDR && HDR.pk) || [], pkOk, trace, setTrace: async v => {   // quitter le mode « appareil de confiance » : l’appareil ne l’est plus, la copie locale est effacée (sauf si « garder une copie » est choisi)
      const old = trace(); v = v === 'keep' || v === 'none' || v === 'trust' ? v : 'wipe'; lsSet('pb.trace', v);
      if (old === 'trust' && v !== 'trust' && v !== 'keep' && !UNPUSHED.size) { try { if (v === 'none') { const k = K; await wipeData(true); if (!k) await wipeAll(); } else await wipeData(true); } catch { /* au mieux */ } }
      return old === 'trust' && v !== 'trust';
    }, quickWipe, wipeAll, wipeData, pendingLocal,
    get cfg() { return CFG; }, saveCfg: async () => { buildDrives0(); await cfgSave(); }, drives: () => DR, driveStat, probe, syncAll, watch,
    cat: catView, get: gGet, put: gPut, remove: gRemove, folderLock, newItem, search, refine, snippet, htmlText, tokens, strip,
    attAdd, attBlob, attForget, archiveSrc, dav, ls, dUrl, snapSave, markDirty: () => { snapDirty = true; }, ready: () => !!K, setup: {}
  };
  async function selectV(vid) {
    const v = VLIST.find(x => x.vid === vid); if (!v) throw new Error('Utilisateur inconnu.');
    const h = await idb.get('pb-boot', 'kv', 'header:' + vid); if (!h) throw new Error('Données de cet utilisateur introuvables sur cet appareil : utilisez « Retrouver mon Pense-Bête ».');
    HDR = h; VID = vid; DIR = v.dir; DATA = 'pb-data-' + vid; TMP = null; return v;
  }
  async function removeVault(vid) {   // retire l'utilisateur de CET appareil (rien n'est supprimé sur les lecteurs)
    if (K && VID === vid) throw new Error('Verrouillez d’abord Pense-Bête.');
    VLIST = VLIST.filter(v => v.vid !== vid); await vlistSave(); await idb.del('pb-boot', 'kv', 'header:' + vid).catch(() => {}); await idb.del('pb-boot', 'kv', 'cfg:' + vid).catch(() => {}); await idb.drop('pb-data-' + vid);
    if (VID === vid) { HDR = null; VID = ''; }
  }
  function buildDrives0() { const old = new Map(DR.map(d => [d.id, d])); buildDrives(); for (const d of DR) { const o = old.get(d.id); if (o) Object.assign(d, { state: o.state, err: o.err, revs: o.revs, att: o.att, dirs: o.dirs, listed: o.listed, extra: o.extra }); } emit('status'); }
})();
