/* sormick Cloud — page de jumelage téléphone (ouverte en scannant le code QR affiché sur la TV ou Pense-Bête, ou manuellement + code à 6 chiffres).
   Chiffre les données saisies (AES-GCM) avec une clé dérivée du secret du QR (ou du code à 6 chiffres) et les dépose un court instant sur le
   relais existant (/pair/<id>) : le relais ne voit jamais les données en clair, ni le secret. L'autre appareil récupère, déchiffre, et importe/
   restaure exactement comme avec ses boutons existants (aucune fonction existante n'est modifiée par cette page).
   « ctx » (3e segment du lien, ou choix manuel si pas de QR) : 'a' (ou absent) = bureau virtuel (3 onglets existants), 'p' = Pense-Bête
   (2 onglets : code de liaison + phrase secrète, ou fichier .PB). */
'use strict';
const $ = id => document.getElementById(id);
const httpUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.href : null; } catch { return null; } };
const b64uEnc = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uDec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const concatBytes = (a, extra) => { const out = new Uint8Array(a.length + extra.length); out.set(a); out.set(extra, a.length); return out; };
const PAIR_LIFETIME_MS = 170000;   // doit rester cohérent avec PAIR_LIFETIME_MS côté TV/Pense-Bête (pairshare.js) et le TTL du relais (180 s)
const loadedAt = Date.now();
async function deriveSend(bytes) {
  const d1 = new Uint8Array(await crypto.subtle.digest('SHA-256', concatBytes(bytes, [1])));
  const d2 = await crypto.subtle.digest('SHA-256', concatBytes(bytes, [2]));
  return { lookupId: b64uEnc(d1), key: await crypto.subtle.importKey('raw', d2, 'AES-GCM', false, ['encrypt']) };
}
async function sendPayload(pairUrl, pair, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(obj));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, pair.key, plain));
  const body = concatBytes(iv, ct);
  const res = await fetch(pairUrl.replace(/\/+$/, '') + '/pair/' + pair.lookupId, { method: 'PUT', body });
  if (!res.ok) throw new Error('HTTP ' + res.status);
}

document.title = 'sormick Cloud — ' + tr('Jumelage avec votre téléphone');
$('h-title').textContent = 'sormick Cloud';
$('p-intro').textContent = tr('Ces données sont chiffrées avant d’être envoyées : personne d’autre ne peut les lire.');
$('l-pin').textContent = tr('Code (si vous ne pouvez pas scanner) :');
$('l-ctx').textContent = tr('Jumelage pour :');
$('pinGo').textContent = tr('Continuer');
$('ctxApp').textContent = tr('Mon bureau virtuel');
$('ctxPb').textContent = tr('Mon Pense-Bête');
$('tabWebdav').textContent = tr('Restaurer depuis mon cloud');
$('tabCode').textContent = tr('Importer un code de profils');
$('tabFile').textContent = tr('Importer un profil');
$('tabPbcode').textContent = tr('Code de liaison');
$('tabPbfile').textContent = tr('Fichier de liaison .PB');
$('l-url').textContent = tr('Adresse du serveur WebDAV');
$('l-user').textContent = tr('Nom d’utilisateur');
$('l-pass').textContent = tr('Mot de passe du cloud');
$('l-base').textContent = tr('Dossier de départ du lecteur (facultatif)');
$('l-code').textContent = tr('Collez le code de profils (PR1.…)');
$('l-pbcode').textContent = tr('Collez ici le code de liaison (PB1.…)');
$('l-pbsecret').textContent = tr('Phrase secrète du code');
$('sendBtn').textContent = tr('Envoyer à ma TV');
{ const h = document.createElement('small'); h.className = 'mut'; h.textContent = tr('Choisissez votre fichier de profils (.SPR).'); $('panelFile').insertBefore(h, $('fFile')); }
{ const h = document.createElement('small'); h.className = 'mut'; h.textContent = tr('Choisissez votre fichier de liaison (.PB).'); $('panelPbfile').insertBefore(h, $('fPbFile')); }

let PAIR = null, ctx = 'a';   // PAIR : { pairUrl, lookupId, key } ; ctx : 'a' bureau virtuel, 'p' Pense-Bête
const GROUPS = {
  a: { tabs: { webdav: $('tabWebdav'), code: $('tabCode'), file: $('tabFile') }, panels: { webdav: $('panelWebdav'), code: $('panelCode'), file: $('panelFile') }, row: $('tabsApp'), first: 'webdav' },
  p: { tabs: { pbcode: $('tabPbcode'), pbfile: $('tabPbfile') }, panels: { pbcode: $('panelPbcode'), pbfile: $('panelPbfile') }, row: $('tabsPb'), first: 'pbcode' }
};
let active = 'webdav';
function showTab(k) {
  active = k;
  for (const g of Object.values(GROUPS)) for (const n in g.tabs) { g.tabs[n].classList.toggle('on', n === k); g.panels[n].classList.toggle('on', n === k); }
}
for (const g of Object.values(GROUPS)) for (const n in g.tabs) g.tabs[n].onclick = () => showTab(n);
function applyCtx(c) {
  ctx = c === 'p' ? 'p' : 'a';
  GROUPS.a.row.hidden = ctx !== 'a'; GROUPS.p.row.hidden = ctx !== 'p';
  showTab(GROUPS[ctx].first);
  $('sendBtn').textContent = ctx === 'p' ? tr('Envoyer') : tr('Envoyer à ma TV');
}
applyCtx('a');

$('fFile').onchange = () => { const f = $('fFile').files[0]; $('fileName').textContent = f ? f.name : ''; };
$('fPbFile').onchange = () => { const f = $('fPbFile').files[0]; $('pbFileName').textContent = f ? f.name : ''; };

function result(msg, ok) {
  $('result').innerHTML = '';
  const d = document.createElement('div'); d.className = 'msg ' + (ok ? 'ok' : 'err'); d.textContent = msg;
  $('result').append(d);
}

async function readFileB64(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = ''; for (const b of buf) s += String.fromCharCode(b);
  return btoa(s);
}

async function doSend() {
  if (!PAIR) return;
  if (Date.now() - loadedAt > PAIR_LIFETIME_MS) { result(tr("Ce lien a expiré ou a déjà été utilisé. Revenez à l'écran de votre TV pour obtenir un nouveau code QR."), false); return; }
  const btnEl = $('sendBtn'); btnEl.disabled = true;
  try {
    let payload;
    if (active === 'webdav') {
      let u = $('wUrl').value.trim();
      if (!u || !$('wUser').value.trim() || !$('wPass').value) throw new Error(tr('Adresse du serveur invalide.'));
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u) ? 'http://' : 'https://') + u;
      if (!httpUrl(u)) throw new Error(tr('Adresse du serveur invalide.'));
      payload = { kind: 'webdav', cd: { url: u, user: $('wUser').value.trim(), pass: $('wPass').value, base: $('wBase').value.trim() }, ru: '', rt: '' };
    } else if (active === 'code') {
      const code = $('cCode').value.trim();
      if (!/^PR1\.[A-Za-z0-9+/=]+$/.test(code)) throw new Error(tr('Code de profils invalide.'));
      payload = { kind: 'code', code };
    } else if (active === 'file') {
      const f = $('fFile').files[0];
      if (!f) throw new Error(tr('Choisissez votre fichier de profils (.SPR).'));
      payload = { kind: 'file', data: await readFileB64(f) };
    } else if (active === 'pbcode') {
      const code = $('pbCode').value.trim();
      if (!/^PB1\.[A-Za-z0-9+/=]+$/.test(code)) throw new Error(tr('Code de liaison invalide.'));
      payload = { kind: 'pbcode', code, secret: $('pbSecret').value };
    } else {
      const f = $('fPbFile').files[0];
      if (!f) throw new Error(tr('Choisissez votre fichier de liaison (.PB).'));
      payload = { kind: 'pbfile', data: await readFileB64(f) };
    }
    await sendPayload(PAIR.pairUrl, PAIR, payload);
    result(ctx === 'p' ? tr('Envoyé ! Vous pouvez fermer cette page et revenir à l’autre appareil.') : tr('Envoyé ! Vous pouvez fermer cette page et revenir à votre télévision.'), true);
  } catch (e) { result((e && e.message) || tr('Envoi impossible : réessayez.'), false); }
  finally { btnEl.disabled = false; }
}
$('sendBtn').onclick = doSend;

async function openForm(pairUrl, secretOrPinBytes, c) {
  if (!httpUrl(pairUrl)) { result(tr('Adresse invalide.'), false); return; }
  PAIR = Object.assign({ pairUrl }, await deriveSend(secretOrPinBytes));
  applyCtx(c);
  $('pinStep').hidden = true; $('form').hidden = false;
}

(function init() {
  const h = location.hash.replace(/^#/, '');
  const m = h && /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)(?:\.([ap]))?$/.exec(h);
  if (m) {
    let pairUrl = ''; try { pairUrl = new TextDecoder().decode(b64uDec(m[2])); } catch { /* relais absent du QR */ }
    if (!pairUrl && typeof PAIR_URL === 'string') pairUrl = PAIR_URL.trim();
    openForm(pairUrl, b64uDec(m[1]), m[3] || 'a');
    return;
  }
  $('pinStep').hidden = false;
  let pinCtx = 'a';
  $('ctxApp').classList.add('on'); $('ctxPb').classList.remove('on');
  $('ctxApp').onclick = () => { pinCtx = 'a'; $('ctxApp').classList.add('on'); $('ctxPb').classList.remove('on'); };
  $('ctxPb').onclick = () => { pinCtx = 'p'; $('ctxPb').classList.add('on'); $('ctxApp').classList.remove('on'); };
  $('pinGo').onclick = () => {
    const d = $('pinInput').value.replace(/\D/g, '');
    if (d.length !== 6) { result(tr('Code à 6 chiffres invalide.'), false); return; }
    const pairUrl = (typeof PAIR_URL === 'string' && PAIR_URL.trim()) || '';
    if (!pairUrl) { result(tr('Adresse invalide.'), false); return; }
    openForm(pairUrl, new TextEncoder().encode(d), pinCtx);
  };
})();
