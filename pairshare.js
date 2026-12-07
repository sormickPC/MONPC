'use strict';
/* ===================== Jumelage téléphone/TV (ou ordinateur) par code QR : logique commune, partagée entre le bureau (app.js) et Pense-Bête (memo-ui.js) =====================
   Principe : l'appareil à relier affiche un code QR (+ un code à 6 chiffres en secours) ; le téléphone ouvre /importer/, saisit ou choisit les
   données demandées, les chiffre (AES-GCM, clé dérivée du secret du QR — jamais transmise au relais) et les dépose un court instant sur le relais
   existant (/pair/<id>, voir worker). L'appareil récupère, déchiffre, et transmet la donnée reçue à « onPayload » : chaque appelant (bureau ou
   Pense-Bête) décide seul quoi en faire, selon ses propres « kind » de données. Fichier autonome : ne définit rien qui modifie une fonction
   existante ; il doit être chargé après qrencode.js et config.js (et après les fonctions el/btn/dialog/toast/tr/httpUrl/NS, déjà présentes dans
   app.js comme dans memo-lite.js), dans n'importe quel ordre par rapport à eux (rien ici ne s'exécute avant l'appel de pairStartDlg). */
const PAIR_POLL_MS = 3000, PAIR_LIFETIME_MS = 170000;   // un peu en-dessous du TTL du relais (180 s)
const pairB64uEnc = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pairB64uDec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - s.length % 4) % 4)), c => c.charCodeAt(0));
function pairUrlGet() {
  if (typeof PAIR_URL === 'string' && PAIR_URL.trim()) return PAIR_URL.trim().replace(/\/+$/, '');
  try { return (localStorage.getItem('vd2.pairUrl') || '').replace(/\/+$/, ''); } catch { return ''; }
}
async function pairUrlAsk() {
  const r = await dialog('Jumelage avec votre téléphone', [{ k: 'u', label: 'Adresse de votre relais (une seule fois sur cet appareil) :', req: true, max: 300, ph: 'https://votre-relais.workers.dev' }], 'Continuer');
  if (!r) return '';
  const u = r.u.trim().replace(/\/+$/, ''); if (!httpUrl(u)) { toast('Adresse invalide.'); return ''; }
  try { localStorage.setItem('vd2.pairUrl', u); } catch { /* facultatif */ }
  return u;
}
/* Dérive, à partir d'un secret (16 octets aléatoires du QR, ou les chiffres du code à 6 chiffres), un identifiant de recherche (envoyé au
   relais, jamais le secret lui-même) et une clé AES-GCM (ne quitte jamais les deux appareils) : même fonction pour les deux méthodes. */
async function pairDerive(bytes) {
  const d1 = new Uint8Array(await crypto.subtle.digest('SHA-256', pairConcatBytes(bytes, [1])));
  const d2 = await crypto.subtle.digest('SHA-256', pairConcatBytes(bytes, [2]));
  return { lookupId: pairB64uEnc(d1), key: await crypto.subtle.importKey('raw', d2, 'AES-GCM', false, ['decrypt']) };
}
const pairConcatBytes = (a, extra) => { const out = new Uint8Array(a.length + extra.length); out.set(a); out.set(extra, a.length); return out; };
function qrSvgEl(text) {
  let r; try { r = qrEncode(text, 'M'); } catch (e) { return el('small', { className: 'mut', textContent: e.message }); }
  const n = r.n, scale = 4, quiet = 4, size = (n + quiet * 2) * scale;
  let d = '';
  for (let row = 0; row < n; row++) for (let c = 0; c < n; c++) if (r.modules[row][c]) d += 'M' + (c + quiet) * scale + ' ' + (row + quiet) * scale + 'h' + scale + 'v' + scale + 'h-' + scale + 'z';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size); svg.setAttribute('width', '220'); svg.setAttribute('height', '220'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR');
  const bgRect = document.createElementNS(NS, 'rect'); bgRect.setAttribute('width', size); bgRect.setAttribute('height', size); bgRect.setAttribute('fill', '#fff');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#0b1424');
  svg.append(bgRect, p); return svg;
}
/* Boîte de dialogue générique (QR + code à 6 chiffres + attente) : { ctx, onPayload(obj) }. « ctx » est inscrit dans le QR (3e segment du lien,
   après le secret et l'adresse du relais) pour que /importer/ sache quoi proposer au téléphone (vide/absent = bureau virtuel, « p » = Pense-Bête).
   « onPayload » reçoit l'objet déchiffré tel quel (sa forme dépend du « kind » choisi par le téléphone) : chaque appelant l'interprète lui-même. */
async function pairStartDlg({ ctx = '', onPayload } = {}) {
  let pairUrl = pairUrlGet(); if (!pairUrl) { pairUrl = await pairUrlAsk(); if (!pairUrl) return; }
  const prev = document.activeElement;
  let stop = false, timer = 0, deadline = 0;
  const close = () => { stop = true; clearTimeout(timer); ov.remove(); if (prev && prev.focus && prev.isConnected) prev.focus(); };
  const status = el('p', { className: 'mut', textContent: 'En attente de votre téléphone…' });
  const qrBox = el('div', { className: 'pair-qr' });
  const pinBox = el('div', { className: 'pair-pin' });
  const newBtn = btn('Nouveau code', 'redo', () => start(), '');
  const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') close(); } },
    el('div', { className: 'dlg pair-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Jumelage avec votre téléphone') },
      el('h3', { textContent: 'Jumelage avec votre téléphone' }),
      el('p', { className: 'mut', textContent: "Scannez ce code avec l'appareil photo de votre téléphone, ou ouvrez cette adresse et saisissez le code ci-dessous :" }),
      el('div', { className: 'row center' }, qrBox),
      el('p', { className: 'mut', nt: 1, textContent: CANON_ORIGIN + '/importer/' }),
      el('div', { className: 'row center' }, el('span', { className: 'mut', textContent: 'Code (si vous ne pouvez pas scanner) :' }), pinBox),
      status,
      el('div', { className: 'row end' }, btn('Annuler', '', close), newBtn)));
  document.body.append(ov); newBtn.focus();

  async function pollOnce(id, key) {
    let res; try { res = await fetch(pairUrl + '/pair/' + id, { cache: 'no-store' }); } catch { return null; }
    if (res.status !== 200) return null;
    const raw = new Uint8Array(await res.arrayBuffer()); if (raw.length < 13) return null;
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    } catch { return null; }
  }
  async function handlePayload(p) {
    close();
    try { await onPayload(p); } catch (e) { toast(e.message, 6000); }
  }
  async function tick(qr, pin) {
    if (stop) return;
    if (Date.now() > deadline) { status.textContent = tr('Ce code a expiré. Générez-en un nouveau.'); return; }
    const a = await pollOnce(qr.lookupId, qr.key); if (stop) return;
    if (a) return handlePayload(a);
    const b = await pollOnce(pin.lookupId, pin.key); if (stop) return;
    if (b) return handlePayload(b);
    timer = setTimeout(() => tick(qr, pin), PAIR_POLL_MS);
  }
  async function start() {
    clearTimeout(timer); status.textContent = tr('En attente de votre téléphone…'); deadline = Date.now() + PAIR_LIFETIME_MS;
    const secret = crypto.getRandomValues(new Uint8Array(16));
    const pinDigits = String(100000 + Math.floor(Math.random() * 900000));
    const [qr, pin] = await Promise.all([pairDerive(secret), pairDerive(new TextEncoder().encode(pinDigits))]);
    const relayPart = '.' + pairB64uEnc(new TextEncoder().encode(pairUrl));   // adresse du relais incluse dans le QR : le téléphone n'a rien à saisir
    const ctxPart = ctx ? '.' + ctx : '';
    qrBox.replaceChildren(qrSvgEl(CANON_ORIGIN + '/importer/#' + pairB64uEnc(secret) + relayPart + ctxPart));
    pinBox.replaceChildren(el('b', { className: 'pair-pin-n', nt: 1, textContent: pinDigits.slice(0, 3) + ' ' + pinDigits.slice(3) }));
    tick(qr, pin);
  }
  start();
}
