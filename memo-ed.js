'use strict';
/* memo-ed.js — éditeur de texte riche de « Pense-Bête » (notes et tâches).
   Fonctions : styles de paragraphe (titres, citation, code), police, taille, couleur du texte et du surlignage, gras / italique / souligné / barré,
   exposant / indice, alignement, puces, numéros, cases à cocher (clic sur la case), retrait, tableaux (lignes et colonnes), ligne de séparation, liens,
   images (appareil, lecteur WebDAV, adresse, collage, glisser-déposer ; taille et alignement réglables), vidéos et musiques avec image détectée
   automatiquement (comme « Playlist Medias ») ou capturée dans un onglet, pièces jointes, émojis, date et heure, rechercher / remplacer,
   raccourcis Markdown (« - », « 1. », « [] », « # », « > »), annuler / rétablir, compteur de mots.
   Tout le HTML passe par memoClean() (liste blanche) : rien de ce qui est collé ou ouvert ne peut exécuter de code. */

const MEMO_FONTS = [['', 'Police par défaut'],
  /* [nom, pile CSS, groupe] — uniquement des polices déjà présentes sur l’appareil (rien n’est téléchargé) ; si une police manque, la suivante de la pile la remplace */
  ['Arial', 'Arial, Helvetica, sans-serif', 'Sans empattement'], ['Helvetica', 'Helvetica, "Helvetica Neue", Arial, sans-serif', 'Sans empattement'], ['Verdana', 'Verdana, Geneva, sans-serif', 'Sans empattement'], ['Tahoma', 'Tahoma, sans-serif', 'Sans empattement'], ['Trebuchet MS', '"Trebuchet MS", sans-serif', 'Sans empattement'],
  ['Calibri', 'Calibri, Carlito, sans-serif', 'Sans empattement'], ['Segoe UI', '"Segoe UI", sans-serif', 'Sans empattement'], ['Century Gothic', '"Century Gothic", Futura, sans-serif', 'Sans empattement'], ['Gill Sans', '"Gill Sans", "Gill Sans MT", Calibri, sans-serif', 'Sans empattement'], ['Candara', 'Candara, Optima, sans-serif', 'Sans empattement'],
  ['Optima', 'Optima, Candara, sans-serif', 'Sans empattement'], ['Lucida Sans', '"Lucida Sans", "Lucida Grande", sans-serif', 'Sans empattement'], ['Franklin Gothic', '"Franklin Gothic Medium", "Arial Narrow", sans-serif', 'Sans empattement'], ['Arial Narrow', '"Arial Narrow", Arial, sans-serif', 'Sans empattement'], ['System UI', 'system-ui, sans-serif', 'Sans empattement'],
  ['Georgia', 'Georgia, serif', 'Avec empattement'], ['Times New Roman', '"Times New Roman", Times, serif', 'Avec empattement'], ['Garamond', 'Garamond, serif', 'Avec empattement'], ['Palatino', '"Palatino Linotype", Palatino, serif', 'Avec empattement'], ['Cambria', 'Cambria, serif', 'Avec empattement'],
  ['Book Antiqua', '"Book Antiqua", Palatino, serif', 'Avec empattement'], ['Baskerville', 'Baskerville, "Baskerville Old Face", serif', 'Avec empattement'], ['Didot', 'Didot, "Bodoni MT", serif', 'Avec empattement'], ['Bookman', '"Bookman Old Style", Bookman, serif', 'Avec empattement'], ['Rockwell', 'Rockwell, "Courier Bold", serif', 'Avec empattement'],
  ['Comic Sans MS', '"Comic Sans MS", cursive', 'Écriture manuscrite'], ['Segoe Print', '"Segoe Print", "Bradley Hand", cursive', 'Écriture manuscrite'], ['Segoe Script', '"Segoe Script", "Snell Roundhand", cursive', 'Écriture manuscrite'], ['Brush Script MT', '"Brush Script MT", "Brush Script Std", cursive', 'Écriture manuscrite'],
  ['Lucida Handwriting', '"Lucida Handwriting", "Apple Chancery", cursive', 'Écriture manuscrite'], ['Bradley Hand', '"Bradley Hand", "Segoe Print", cursive', 'Écriture manuscrite'], ['Snell Roundhand', '"Snell Roundhand", "Segoe Script", cursive', 'Écriture manuscrite'], ['Marker Felt', '"Marker Felt", "Comic Sans MS", fantasy', 'Écriture manuscrite'],
  ['Courier New', '"Courier New", monospace', 'Chasse fixe (code)'], ['Consolas', 'Consolas, monospace', 'Chasse fixe (code)'], ['Lucida Console', '"Lucida Console", Monaco, monospace', 'Chasse fixe (code)'], ['Monaco', 'Monaco, Menlo, monospace', 'Chasse fixe (code)'], ['Menlo', 'Menlo, Monaco, monospace', 'Chasse fixe (code)'], ['Cascadia Code', '"Cascadia Code", Consolas, monospace', 'Chasse fixe (code)'],
  ['Impact', 'Impact, sans-serif', 'Titres et affiches'], ['Arial Black', '"Arial Black", Gadget, sans-serif', 'Titres et affiches'], ['Copperplate', 'Copperplate, "Copperplate Gothic Light", fantasy', 'Titres et affiches'], ['Papyrus', 'Papyrus, fantasy', 'Titres et affiches'], ['Stencil', 'Stencil, "Stencil Std", fantasy', 'Titres et affiches']];
const MEMO_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];
const MEMO_COLORS = ['#000000', '#212529', '#434343', '#666666', '#999999', '#bbbbbb', '#dddddd', '#ffffff', '#c92a2a', '#e03131', '#ff8787', '#d9480f', '#f76707', '#ffa94d', '#e67700', '#f59f00', '#ffd43b', '#087f5b', '#2f9e44', '#8ce99a', '#0b7285', '#1098ad', '#66d9e8', '#1864ab', '#1971c2', '#74c0fc', '#364fc7', '#5f3dc4', '#b197fc', '#862e9c', '#c2255c', '#faa2c1', '#5c3d2e', '#8d6e63', '#d7ccc8'];
const MEMO_HILITE = ['#fff3bf', '#ffec99', '#d3f9d8', '#b2f2bb', '#d0ebff', '#a5d8ff', '#e5dbff', '#d0bfff', '#ffdeeb', '#fcc2d7', '#ffd8a8', '#e9ecef'];
const MEMO_EMOJI = '😀 😃 😄 😁 😅 😂 🙂 😉 😊 😍 😘 😎 🤔 😐 😴 😢 😭 😡 😱 👍 👎 👏 🙏 💪 👋 🤝 ✌️ 👌 ❤️ 💔 ⭐ 🌟 ✨ 🔥 💡 ✅ ❌ ⚠️ ❓ ❗ 📌 📎 📅 ⏰ 📞 📧 📝 📚 📖 📁 📷 🎵 🎬 🎁 🎉 🎂 🍕 ☕ 🍷 🏠 🚗 ✈️ 🌍 ☀️ 🌧️ ❄️ 🌸 🐶 🐱 💰 🛒 💼 💻 📱 🔒 🔑'.split(' ');
const MEMO_OKT = new Set('P DIV BR SPAN B STRONG I EM U S STRIKE DEL SUB SUP H1 H2 H3 H4 UL OL LI A BLOCKQUOTE PRE CODE HR TABLE THEAD TBODY TR TD TH IMG MARK DETAILS SUMMARY'.split(' '));
/* classes autorisées par balise : encadrés, colonnes, formules, diagrammes, notes de bas de page, table des matières, signets, saut de page */
const MEMO_CLS = { DIV: /^(pbo (info|warn|tip|imp)|cols c[23]|pbd|pbm|pbe|fns|toc)$/, SPAN: /^(pbm|bmk)$/, SUP: /^fnr$/, HR: /^pgb$/ };
const MEMO_ANC = /^pb-[a-z0-9-]{1,40}$/;
const MEMO_DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT|FORM|INPUT|BUTTON|LINK|META|BASE|AUDIO|VIDEO|SOURCE|CANVAS|TEXTAREA|SELECT)$/;
const memoSafeHref = h => { h = String(h || '').trim(); if (/^(mailto|tel):[^\s"'<>]{1,200}$/i.test(h)) return h; return httpUrl(h) || ''; };
const memoFontCanon = v => { const l = String(v).toLowerCase(), first = l.split(',')[0].replace(/["']/g, '').trim(); for (const [n, f] of MEMO_FONTS) if (n && n.toLowerCase() === first) return f; if (first === 'system-ui' || first === '-apple-system') return MEMO_FONTS.find(x => x[0] === 'System UI')[1]; for (const [n, f] of MEMO_FONTS) if (n && l.includes(n.toLowerCase())) return f; return /monospace/.test(l) ? '"Courier New", monospace' : /serif/.test(l) && !/sans/.test(l) ? 'Georgia, serif' : ''; };
const MEMO_CSS = { 'color': v => /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)|[a-z]{3,20})$/i.test(v) ? v : '', 'background-color': v => /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)|[a-z]{3,20})$/i.test(v) ? v : '',
  'font-family': memoFontCanon, 'font-size': v => { const m = /^([\d.]{1,5})(px|pt)$/.exec(v); if (!m) return ''; const px = m[2] === 'pt' ? m[1] * 4 / 3 : +m[1]; return px >= 8 && px <= 96 ? Math.round(px) + 'px' : ''; },
  'text-align': v => /^(left|right|center|justify)$/.test(v) ? v : '', 'font-weight': v => /^(bold|normal|[1-9]00)$/.test(v) ? v : '', 'font-style': v => /^(italic|normal)$/.test(v) ? v : '',
  'text-decoration': v => /^(underline|line-through|none|underline line-through|line-through underline)$/.test(v) ? v : '', 'text-decoration-line': v => /^(underline|line-through|none|underline line-through|line-through underline)$/.test(v) ? v : '',
  'line-height': v => /^(\d(\.\d{1,2})?|\d{2,3}%)$/.test(v) ? v : '', 'margin-top': v => /^\d{1,2}(px)$/.test(v) ? v : '', 'margin-bottom': v => /^\d{1,2}(px)$/.test(v) ? v : '', 'text-indent': v => /^\d{1,3}px$/.test(v) ? v : '', 'column-count': v => '',
  'margin-left': v => /^\d{1,3}(px|pt)$/.test(v) ? v : '', 'width': v => /^\d{1,4}(px|%)$/.test(v) ? v : '' };
const MEMO_ID = /^[0-9a-f]{20,40}$/, MEMO_NID = /^[0-9a-f-]{20,40}$/;
const MEMO_EXT = [];   // extensions de l'éditeur (memo-x.js)
/* assainisseur à liste blanche : renvoie du HTML sûr ; les images ne gardent que leur référence (jamais d'adresse) */
function memoClean(html, opt) {
  const d = new DOMParser().parseFromString(String(html || ''), 'text/html'), root = document.createElement('div');
  (function walk(n, to) {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { to.append(c.textContent); continue; }
      if (c.nodeType !== 1) continue;
      const tg = c.tagName;
      if (MEMO_DROP.test(tg)) continue;
      if (!MEMO_OKT.has(tg)) { walk(c, to); continue; }
      if (tg === 'PRE' && c.classList.contains('pbx')) {   // bloc HTML / JavaScript : on ne garde que son texte source (affiché plus tard dans un cadre isolé)
        const code = c.getAttribute('data-code'); if ((opt && opt.nocode) || code == null) continue;
        const e = document.createElement('pre'); e.className = 'pbx'; e.setAttribute('data-code', code.slice(0, 200000)); to.append(e); continue;
      }
      if (tg === 'IMG') {
        const id = c.getAttribute('data-att'); if (!MEMO_ID.test(id || '')) continue;
        const e = document.createElement('img'); e.setAttribute('data-att', id); const alt = c.getAttribute('alt'); if (alt) e.setAttribute('alt', alt.slice(0, 200));
        const st = c.getAttribute('style') || ''; const w = /width:\s*(\d{1,4}(?:px|%))/.exec(st); if (w) e.style.width = w[1];
        const fl = /float:\s*(left|right)/.exec(st); if (fl) e.style.float = fl[1]; if (/display:\s*block/.test(st) && /margin-left:\s*auto/.test(st)) { e.style.display = 'block'; e.style.marginLeft = 'auto'; e.style.marginRight = /margin-right:\s*auto/.test(st) ? 'auto' : '0'; }
        to.append(e); continue;
      }
      const e = document.createElement(tg === 'STRIKE' || tg === 'DEL' ? 'S' : tg);
      if (tg === 'A') {
        const cl = c.getAttribute('class') || '';
        if (/\bmvc\b/.test(cl)) {
          const h = httpUrl(c.getAttribute('href')); if (!h) continue;
          e.className = 'mvc'; e.href = h; e.target = '_blank'; e.rel = 'noopener noreferrer';
          for (const k of ['data-t', 'data-p']) { const v = c.getAttribute(k); if (v) e.setAttribute(k, v.slice(0, 200)); }
          const th = c.getAttribute('data-th'); if (th && MEMO_ID.test(th)) e.setAttribute('data-th', th);
          const kk = c.getAttribute('data-k'); if (kk === 'm' || kk === 'v') e.setAttribute('data-k', kk);
          to.append(e); continue;   // l'intérieur de la carte est reconstruit à l'affichage
        }
        if (/\batc\b/.test(cl) && MEMO_ID.test(c.getAttribute('data-att') || '')) { e.className = 'atc'; e.setAttribute('data-att', c.getAttribute('data-att')); e.setAttribute('data-nm', (c.getAttribute('data-nm') || '').slice(0, 200)); walk(c, e); to.append(e); continue; }
        if (/\bnl\b/.test(cl) && MEMO_NID.test(c.getAttribute('data-id') || '')) { e.className = 'nl'; e.setAttribute('data-id', c.getAttribute('data-id')); walk(c, e); to.append(e); continue; }
        if (/\btl\b/.test(cl) && MEMO_ANC.test(c.getAttribute('data-go') || '')) { e.className = 'tl'; e.setAttribute('data-go', c.getAttribute('data-go')); walk(c, e); to.append(e); continue; }
        const h = memoSafeHref(c.getAttribute('href')); if (!h) { walk(c, to); continue; } e.href = h; e.rel = 'noopener noreferrer'; if (/^https?:/.test(h)) e.target = '_blank';
      }
      if ((tg === 'TD' || tg === 'TH')) for (const k of ['colspan', 'rowspan']) { const v = +c.getAttribute(k); if (v > 1 && v < 50) e.setAttribute(k, v); }
      if (/^(P|H[1-6]|LI|UL|OL|BLOCKQUOTE|DIV|TD|TH|PRE)$/.test(tg)) { const d = c.getAttribute('dir'); if (d === 'rtl' || d === 'ltr') e.setAttribute('dir', d); }
      if (tg === 'UL' && c.classList.contains('chk')) e.className = 'chk';
      if (tg === 'LI' && c.classList.contains('on') && c.parentElement && c.parentElement.classList.contains('chk')) e.className = 'on';
      if (tg === 'TABLE') e.className = 'bt';
      { const cl = (c.getAttribute('class') || '').trim().replace(/\s+/g, ' '); if (MEMO_CLS[tg] && MEMO_CLS[tg].test(cl)) e.className = cl; }
      { const g = c.getAttribute('id'); if (g && MEMO_ANC.test(g) && /^(H[1-4]|SPAN|LI)$/.test(tg)) e.id = g; }
      if (tg === 'DETAILS' && c.hasAttribute('open')) e.setAttribute('open', '');
      if (e.className === 'pbd') { const v = c.getAttribute('data-src'); if (v == null) continue; e.setAttribute('data-src', v.slice(0, 20000)); to.append(e); continue; }
      if (e.className === 'pbe') { const u = c.getAttribute('data-url') || '', h = /^https:\/\/[^\s"'<>]{3,1500}$/.test(u) ? httpUrl(u) : ''; if (!h) continue; e.setAttribute('data-url', h); const n = +c.getAttribute('data-h'); e.setAttribute('data-h', String(n >= 120 && n <= 2000 ? Math.round(n) : 480)); to.append(e); continue; }
      if (e.className === 'pbm') { const v = c.getAttribute('data-tex'); if (v == null) continue; e.setAttribute('data-tex', v.slice(0, 4000)); to.append(e); continue; }
      if ((tg === 'SUP' && e.className === 'fnr') || (tg === 'LI' && c.parentElement && c.parentElement.parentElement && c.parentElement.parentElement.classList.contains('fns'))) { const v = c.getAttribute('data-fn'); if (/^[a-z0-9]{1,8}$/.test(v || '')) e.setAttribute('data-fn', v); }
      if ((tg === 'TD' || tg === 'TH') && /^((SUM|AVG|MIN|MAX|COUNT):[cr]|=[\w\s.,;:()+\-*\/^%<>=&"$\u00a0-\uffff]{1,300})$/.test(c.getAttribute('data-f') || '')) e.setAttribute('data-f', c.getAttribute('data-f'));
      if (tg === 'PRE') { const lg = c.getAttribute('data-lang'); if (lg && /^[a-z0-9+#.-]{1,14}$/i.test(lg)) e.setAttribute('data-lang', lg.toLowerCase()); }
      for (const r of (c.getAttribute('style') || '').split(';')) { const i = r.indexOf(':'); if (i < 1) continue; let k = r.slice(0, i).trim().toLowerCase(), v = r.slice(i + 1).trim(); if (k === 'background' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z]{3,20})(\s+none)?$/i.test(v)) { k = 'background-color'; v = v.replace(/\s+none$/i, ''); }   /* Excel / Word : « background:#ffff00 » */ const f = MEMO_CSS[k]; if (f) { const o = f(v); if (o) e.style.setProperty(k, o); } }
      if (tg === 'FONT') { const col = c.getAttribute('color'); if (col && MEMO_CSS.color(col)) e.style.color = col; }
      walk(c, e); to.append(e);
    }
  })(d.body, root);
  root.querySelectorAll('span:not([style]):not([class])').forEach(s => s.replaceWith(...s.childNodes));
  root.querySelectorAll('td:empty,th:empty').forEach(c => c.append(document.createElement('br')));
  return root.innerHTML;
}
/* identifiants des fichiers utilisés dans un texte (images, cartes vidéo, pièces jointes insérées) */
const memoUsed = html => { const d = new DOMParser().parseFromString(String(html || ''), 'text/html'), s = new Set(); d.querySelectorAll('[data-att],[data-th]').forEach(e => { for (const k of ['data-att', 'data-th']) { const v = e.getAttribute(k); if (v) s.add(v); } }); return s; };
const memoEsc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const MEMO_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
const memoCopyText = async t => { try { await navigator.clipboard.writeText(t); toast('Copié.', 1500); } catch { toast('Copie impossible : sélectionnez le texte.'); } };
const memoClipVisible = h => !!String(h || '').replace(/<head[\s\S]*?<\/head>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]*>/gi, '').replace(/&nbsp;|\s/g, '') || /<table/i.test(h || '');
const MEMO_LANGS = [['', 'Texte brut'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['python', 'Python'], ['html', 'HTML'], ['css', 'CSS'], ['sql', 'SQL'], ['bash', 'Bash / Shell'], ['powershell', 'PowerShell'], ['batch', 'Batch (.bat)'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['java', 'Java'], ['kotlin', 'Kotlin'], ['swift', 'Swift'], ['php', 'PHP'], ['go', 'Go'], ['rust', 'Rust'], ['ruby', 'Ruby'], ['lua', 'Lua'], ['r', 'R'], ['vba', 'VBA'], ['json', 'JSON'], ['xml', 'XML'], ['yaml', 'YAML'], ['markdown', 'Markdown']];
/* texte tabulé (copié depuis Excel, LibreOffice Calc, Word…) → tableau HTML ; null si ce n'est pas un tableau */
function memoTsvTable(t) {
  t = String(t || '').replace(/\r\n?/g, '\n'); if (!t.includes('\t')) return null;
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length && rows.length < 2000; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every(x => !x)) rows.pop();
  if (!rows.length) return null;
  const w = Math.max(...rows.map(r => r.length)); if (w < 2 || w > 60) return null;
  const full = rows.filter(r => r.filter(x => x.trim()).length >= 2).length; if (full < Math.ceil(rows.length / 2)) return null;   // du code indenté n'est pas un tableau
  const tr_ = (r, k) => '<tr>' + Array.from({ length: w }, (_, j) => '<' + k + '>' + (memoEsc(r[j] || '').replace(/\n/g, '<br>') || '<br>') + '</' + k + '>').join('') + '</tr>';
  return '<table class="bt"><tbody>' + rows.map((r, k) => tr_(r, k ? 'td' : 'th')).join('') + '</tbody></table><p><br></p>';
}
/* tableau HTML → texte tabulé (Excel le colle en cellules) */
const memoTableTsv = tb => [...tb.rows].map(r => [...r.cells].map(c => { const x = c.innerText != null && c.isConnected ? c.innerText : c.textContent; const v = x.replace(/ /g, ' ').trim(); return /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join('\t')).join('\n');
/* bloc HTML / JavaScript : toujours dans un cadre isolé (sandbox sans « allow-same-origin ») : il ne peut ni lire les notes, ni les clés, ni la page */
const MEMO_SBX = location.pathname.includes('/Pense-Bete/') ? 'sandbox.html' : 'Pense-Bete/sandbox.html';
const MEMO_FR = new Set();
window.addEventListener('message', e => { const d = e.data; if (!d || typeof d.pbh !== 'number') return; for (const f of MEMO_FR) { if (!f.isConnected) { MEMO_FR.delete(f); continue; } if (f.contentWindow === e.source) f.style.height = Math.min(1600, Math.max(48, Math.ceil(d.pbh) + 2)) + 'px'; } });
/* menu contextuel : memoPop(x, y, éléments, { kb, onclose }) ; élément = null (séparateur) | { t, i, f, dis, k } | { sub: [...], t, i } | { row: [{ g, t, f, dis }] } */
let MEMO_POP = null;
function memoPop(x, y, items, opt = {}) {
  if (MEMO_POP) MEMO_POP();
  const zoom = document.documentElement.hasAttribute('data-scale') ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1) : 1;
  const m = el('div', { className: 'pb-cm', role: 'menu', 'aria-label': 'Menu contextuel' }); let closed = false;
  const done = back => { if (closed) return; closed = true; m.remove(); MEMO_POP = null; document.removeEventListener('pointerdown', off, true); document.removeEventListener('contextmenu', off, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', closeNow); window.removeEventListener('resize', closeNow); if (opt.onclose) opt.onclose(back === true); };
  const closeNow = () => done(false);
  const off = e => { if (!m.contains(e.target)) done(false); };
  const fail = e => toast((e && e.message) || String(e), 6000);
  const run = f => () => { done(false); try { const r = f(); if (r && r.catch) r.catch(fail); } catch (e) { fail(e); } };
  const sp = () => el('span', { className: 'pb-cmx' });
  const fit = () => { const W = innerWidth / zoom, H = innerHeight / zoom; m.style.maxHeight = (H - 12) + 'px'; const w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(6, Math.min(x / zoom, W - w - 6)) + 'px'; m.style.top = Math.max(6, Math.min(y / zoom, H - h - 6)) + 'px'; };
  const mk = it => {
    if (!it) return el('hr');
    if (it.row) return el('div', { className: 'pb-cmrow', role: 'group' }, ...it.row.map(b => el('button', { type: 'button', className: 'pb-cmq', title: b.t, 'aria-label': b.t, disabled: !!b.dis, onmousedown: e => e.preventDefault(), onclick: run(b.f) }, el('span', { nt: 1, textContent: b.g }))));
    if (it.sub) {
      const box = el('div', { className: 'pb-cms', hidden: true, role: 'group' }, ...tidy(it.sub).map(mk));
      const h = el('button', { type: 'button', role: 'menuitem', className: 'pb-cmi sub', 'aria-expanded': 'false', onmousedown: e => e.preventDefault(), onclick: () => { box.hidden = !box.hidden; h.setAttribute('aria-expanded', String(!box.hidden)); fit(); if (!box.hidden) box.scrollIntoView({ block: 'nearest' }); } }, it.i ? ico(it.i, 16) : sp(), el('span', { className: 'pb-cml', textContent: it.t }));
      return el('div', { className: 'pb-cmg' }, h, box);
    }
    return el('button', { type: 'button', role: 'menuitem', className: 'pb-cmi', disabled: !!it.dis, onmousedown: e => e.preventDefault(), onclick: run(it.f) }, it.i ? ico(it.i, 16) : sp(), el('span', { className: 'pb-cml', textContent: it.t }), it.k ? el('kbd', { nt: 1, textContent: it.k }) : null);
  };
  const tidy = a => { const o = []; for (const it of a) { if (it === false || it === undefined) continue; if (it === null && (!o.length || o[o.length - 1] === null)) continue; o.push(it); } while (o.length && o[o.length - 1] === null) o.pop(); return o; };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(true); return; }
    if (e.key === 'Tab') { done(false); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const bs = [...m.querySelectorAll('button:not(:disabled)')].filter(b => !b.closest('[hidden]')); if (!bs.length) return; e.preventDefault();
    const i = bs.indexOf(document.activeElement), n = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? (i + 1) % bs.length : (i <= 0 ? bs.length - 1 : i - 1);
    bs[n].focus();
  };
  m.append(...tidy(items).map(mk)); m.style.left = '0px'; m.style.top = '0px'; document.body.append(m); fit();
  MEMO_POP = closeNow;
  setTimeout(() => { if (closed) return; document.addEventListener('pointerdown', off, true); document.addEventListener('contextmenu', off, true); document.addEventListener('keydown', key, true); window.addEventListener('blur', closeNow); window.addEventListener('resize', closeNow); }, 0);
  if (opt.kb) { const b = m.querySelector('button:not(:disabled)'); if (b) b.focus(); }
  return closeNow;
}

/* Image → JPEG ou PNG réduit (1 600 px au plus) ; GIF et SVG gardés tels quels. */
async function memoPrepImage(file) {
  if (!/^image\//.test(file.type)) throw new Error('Ce fichier n’est pas une image.');
  if (/gif|svg/.test(file.type) || file.size < 90000) return file;
  const u = URL.createObjectURL(file);
  try {
    const i = await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error('Image illisible.')); im.src = u; });
    const k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)); if (k === 1 && file.size < 1.5e6) return file;
    const c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    const g = c.getContext('2d'); const png = /png|webp/.test(file.type); if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.86));
    return b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + (png ? '.png' : '.jpg'), { type: b.type }) : file;
  } finally { URL.revokeObjectURL(u); }
}

/* host : { att: { add(file) → {id,name,type,size,n}, url(id) → Promise<blobURL>, open(id) }, pick: { files(accept, multi) → Promise<File[]>, drive(kind) → Promise<File|null> }, onchange(html) }
   renvoie { root, getHtml, setHtml, focus, destroy, insertImageFile, insertFiles, wordCount } */
function memoEditor(host, html0) {
  const ed = el('div', { className: 'pb-ed', contentEditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte', spellcheck: 'true', dir: 'auto', lang: (typeof LANG !== 'undefined' && LANG && LANG !== 'tet' ? LANG : '') || document.documentElement.lang || '' });
  const urls = new Map(); let range = null, timer = 0, destroyed = false;
  const api = { hydrators: [], cleaners: [], pre: [], menu: [], host };   // points d’extension de memo-x.js
  const save = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
  const restore = () => { ed.focus(); if (range) { const sl = getSelection(); sl.removeAllRanges(); sl.addRange(range); } };
  document.addEventListener('selectionchange', () => { if (document.activeElement === ed) { save(); sync(); } });
  ed.composing = false; ed.addEventListener('compositionstart', () => { ed.composing = true; }); ed.addEventListener('compositionend', () => { ed.composing = false; changed(); });
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => { if (destroyed) return; /* pas de nettoyage ni de recalcul pendant une composition IME */ if (ed.composing) return changed(); for (const f of api.pre) { try { f(); } catch (x) { console.error(x); } } if (host.onchange) host.onchange(getHtml()); count(); }, 700); };
  const cmd = (c, v) => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand(c, false, v); fixLists(); changed(); sync(); };
  /* ----- images / cartes / pièces jointes : résolution des fichiers chiffrés ----- */
  let hydrating = 0, queue = [];
  const hydrate = () => {
    for (const im of ed.querySelectorAll('img[data-att]:not([src])')) if (!queue.includes(im)) queue.push(im);
    const run = async () => {
      while (queue.length && hydrating < 3) {
        const im = queue.shift(); hydrating++;
        (async () => { const id = im.getAttribute('data-att'); try { let u = urls.get(id); if (!u) { u = await host.att.url(id); urls.set(id, u); } if (!destroyed) im.src = u; } catch { im.alt = (im.alt || '') + ' ⚠'; im.classList.add('miss'); } })().finally(() => { hydrating--; run(); });
      }
    };
    run();
    for (const a of ed.querySelectorAll('a.mvc')) buildCard(a);
    for (const a of ed.querySelectorAll('a.atc')) { a.contentEditable = 'false'; if (!a.firstChild) a.textContent = '📎 ' + (a.getAttribute('data-nm') || 'fichier'); }
    for (const p of ed.querySelectorAll('pre.pbx')) buildCode(p);
    for (const f of api.hydrators) { try { f(); } catch (x) { console.error(x); } }
  };
  function buildCard(a) {
    if (a.dataset.built) return; a.dataset.built = '1'; a.contentEditable = 'false'; a.replaceChildren();
    const th = a.getAttribute('data-th'), k = a.getAttribute('data-k') === 'm';
    const box = el('span', { className: 'mvc-i' }); if (th) box.append(el('img', { 'data-att': th, alt: '' })); else box.append(el('span', { className: 'mvc-n', textContent: k ? '♪' : '▶' }));
    a.append(box, el('span', { className: 'mvc-t' }, el('b', { nt: 1, textContent: a.getAttribute('data-t') || a.getAttribute('href') }), el('small', { nt: 1, textContent: (a.getAttribute('data-p') ? a.getAttribute('data-p') + ' · ' : '') + tr(k ? 'Musique' : 'Vidéo') })));
    hydrate();
  }
  function getHtml() {
    const c = ed.cloneNode(true);
    c.querySelectorAll('img').forEach(i => { i.removeAttribute('src'); i.classList.remove('sel', 'miss'); });
    c.querySelectorAll('a.mvc,a.atc').forEach(a => { a.removeAttribute('contenteditable'); a.removeAttribute('data-built'); });
    c.querySelectorAll('.mvc-i img').forEach(i => i.removeAttribute('src'));
    c.querySelectorAll('pre.pbx').forEach(p => { p.removeAttribute('contenteditable'); p.removeAttribute('data-built'); p.replaceChildren(); });
    for (const f of api.cleaners) { try { f(c); } catch (x) { console.error(x); } }
    return memoClean(c.innerHTML);
  }
  function setHtml(h) { ed.innerHTML = memoClean(h); fixLists(); hydrate(); count(); }
  /* ----- listes ----- */
  const fixLists = () => { ed.querySelectorAll('ul.chk ul:not(.chk)').forEach(u => u.classList.add('chk')); };
  const curNode = () => { const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null; return n && (n.nodeType === 1 ? n : n.parentNode); };
  const inEd = n => n && ed.contains(n);
  const curLi = () => { const n = curNode(); return inEd(n) ? n.closest('li') : null; };
  const checkList = () => {
    restore(); let li = curLi(); if (!li) { document.execCommand('insertUnorderedList'); li = curLi(); }
    const ul = li && li.parentElement; if (ul && ul.tagName === 'UL') { const on = !ul.classList.contains('chk'); [ul, ...ul.querySelectorAll('ul')].forEach(u => u.classList.toggle('chk', on)); changed(); sync(); } else toast('Placez le curseur dans une liste à puces (ou une ligne vide).');
  };
  const zone = e => { const li = e.target.closest && e.target.closest('ul.chk > li'); return li && e.target === li && (document.dir === 'rtl' ? li.getBoundingClientRect().right - e.clientX < 32 : e.clientX - li.getBoundingClientRect().left < 32) ? li : null; };
  ed.addEventListener('mousedown', e => { if (zone(e)) e.preventDefault(); });
  ed.addEventListener('click', e => {
    const li = zone(e); if (li) { li.classList.toggle('on'); changed(); return; }
    const a = e.target.closest && e.target.closest('a'); if (a && ed.contains(a)) { e.preventDefault(); if (a.classList.contains('atc')) host.att.open(a.getAttribute('data-att')); else if (e.ctrlKey || e.metaKey || a.classList.contains('mvc')) { const h = httpUrl(a.href); if (h) window.open(h, '_blank', 'noopener,noreferrer'); } else linkDlg(a); return; }
    const im = e.target.closest && e.target.closest('img[data-att]'); if (im && ed.contains(im)) imgSel(im); else imgSel(null);
  });
  /* ----- raccourcis clavier et Markdown ----- */
  ed.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;   // saisie par clavier IME (chinois, japonais, arabe…) : ne rien intercepter
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { const li = curLi(); if (li && li.parentElement.classList.contains('chk')) { e.preventDefault(); li.classList.toggle('on'); changed(); } }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { if (curLi()) { e.preventDefault(); document.execCommand(e.shiftKey ? 'outdent' : 'indent'); fixLists(); changed(); } else if (inEd(curNode()) && curNode().closest('td,th')) { e.preventDefault(); tabCell(e.shiftKey ? -1 : 1); } }
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); linkDlg(); }
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); findBar(true); }
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p' && host.print) { e.preventDefault(); host.print(); }
    else if (e.key === ' ' && md()) e.preventDefault();
    else if (e.key === 'Delete' || e.key === 'Backspace') { const im = ed.querySelector('img.sel'); if (im && getSelection().isCollapsed) { e.preventDefault(); im.remove(); imgSel(null); changed(); } }
  });
  function md() {   // « - » « * » « 1. » « [] » « # » « ## » « > » au début d'une ligne, puis espace
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false; const n = s.anchorNode; if (!n || n.nodeType !== 3 || !inEd(n)) return false;
    const blk = n.parentElement.closest('p,div,h1,h2,h3,h4,li,blockquote'); if (!blk || blk === ed || blk.closest('li') && !/^li$/i.test(blk.tagName) || n !== blk.firstChild) return false;
    const t = n.data.slice(0, s.anchorOffset), rm = () => { n.data = n.data.slice(s.anchorOffset); const r = document.createRange(); r.setStart(n, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
    if (/^[-*]$/.test(t)) { rm(); document.execCommand('insertUnorderedList'); }
    else if (/^\d{1,2}[.)]$/.test(t)) { rm(); document.execCommand('insertOrderedList'); }
    else if (t === '[]' || t === '[ ]') { rm(); checkList(); }
    else if (/^#{1,3}$/.test(t)) { rm(); document.execCommand('formatBlock', false, 'H' + t.length); }
    else if (t === '>') { rm(); document.execCommand('formatBlock', false, 'BLOCKQUOTE'); }
    else return false;
    fixLists(); changed(); return true;
  }
  ed.addEventListener('input', e => { if (e.inputType === 'insertParagraph') { const li = curLi(); if (li && li.classList.contains('on')) li.classList.remove('on'); } changed(); });
  /* ----- collage et glisser-déposer ----- */
  let plainNext = false;
  ed.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') plainNext = true; });
  /* collage riche : texte et tableaux (Excel, Word, LibreOffice, pages web) ; le code (<script>, HTML) n'est jamais collé tel quel */
  function pasteRich(h, t) {
    if (h) { const c = memoClean(h.replace(/<img[^>]*>/gi, ''), { nocode: true }); if (c.replace(/<[^>]*>/g, '').trim() || /<table/i.test(c)) { document.execCommand('insertHTML', false, c); fixLists(); changed(); return true; } }
    t = t || ''; const tb = memoTsvTable(t); if (tb) { document.execCommand('insertHTML', false, tb); changed(); return true; }
    if (/^https?:\/\/\S+$/.test(t.trim())) { if (typeof chatMediaInfo === 'function' && chatMediaInfo(t.trim())) { mediaDlg(t.trim()); return true; } document.execCommand('insertHTML', false, '<a href="' + memoEsc(t.trim()) + '">' + memoEsc(t.trim()) + '</a>&nbsp;'); changed(); return true; }
    if (t) { document.execCommand('insertText', false, t); changed(); return true; }
    return false;
  }
  ed.addEventListener('paste', e => {
    const cd = e.clipboardData; if (!cd) return; const pl = plainNext; plainNext = false;
    const files = [...(cd.files || [])], h = cd.getData('text/html'), t = cd.getData('text/plain'), vis = memoClipVisible(h), imgs = files.filter(f => /^image\//.test(f.type));
    if (files.length && (files.length > imgs.length || (!vis && !t.trim()))) { e.preventDefault(); insertFiles(files); return; }   // Excel met aussi une image du tableau dans le presse-papiers : le texte passe avant
    if (pl) { if (t) { e.preventDefault(); document.execCommand('insertText', false, t); changed(); } return; }
    if ((h && vis) || memoTsvTable(t) || /^https?:\/\/\S+$/.test(t.trim())) { e.preventDefault(); pasteRich(h && vis ? h : '', t); }
  });
  /* copie d'un tableau : Excel et Word le recollent en cellules (HTML avec bordures + texte tabulé) */
  ed.addEventListener('copy', e => {
    const s0 = getSelection(); if (!s0.rangeCount || s0.isCollapsed || !inEd(s0.anchorNode)) return;
    const d = document.createElement('div'); d.append(s0.getRangeAt(0).cloneContents()); const tbs = [...d.querySelectorAll('table')]; if (!tbs.length) return;
    const plain = tbs.length === 1 && d.children.length === 1 && d.firstElementChild === tbs[0] ? memoTableTsv(tbs[0]) : s0.toString();
    for (const t of tbs) { t.removeAttribute('class'); t.setAttribute('border', '1'); t.setAttribute('cellspacing', '0'); t.setAttribute('cellpadding', '4'); t.style.borderCollapse = 'collapse'; }
    d.querySelectorAll('img[data-att],.mvc-i').forEach(i => i.remove());
    e.clipboardData.setData('text/html', d.innerHTML); e.clipboardData.setData('text/plain', plain); e.preventDefault();
  });
  ed.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  ed.addEventListener('drop', e => { const f = [...(e.dataTransfer ? e.dataTransfer.files : [])]; if (f.length) { e.preventDefault(); insertFiles(f); } });
  async function insertFiles(files) {
    for (const f of files) { try { if (/^image\//.test(f.type)) await insertImage(f); else await insertAttachment(f); } catch (x) { toast(x.message, 5000); } }
  }
  /* ----- insertion ----- */
  const place = h => {
    restore();
    if (/^<(pre|div|details|hr|table|ul|ol|blockquote)\b/i.test(h)) {   // bloc : Chrome fusionne un <pre> posé au milieu d’une ligne (il devient un simple <span>) → on insère après le bloc courant
      const sel = getSelection(); let n = sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
      if (n && inEd(n)) {
        if (!sel.isCollapsed) { document.execCommand('delete'); n = sel.rangeCount ? sel.getRangeAt(0).startContainer : n; }
        while (n.parentNode && n.parentNode !== ed) n = n.parentNode;
        if (n.parentNode === ed) {
          if (n.nodeType === 3 || (n.nodeType === 1 && /^(span|a|b|i|u|em|strong|font|code|sup|sub|br)$/i.test(n.nodeName))) { const p = document.createElement('p'); n.replaceWith(p); p.append(n); n = p; }
          const t = document.createElement('template'); t.innerHTML = memoClean(h, { nocode: false }); const fr = t.content, last = fr.lastChild;
          n.after(fr); const r = document.createRange(); r.selectNodeContents(last || n); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
          fixLists(); hydrate(); changed(); return;
        }
      }
    }
    document.execCommand('insertHTML', false, h); fixLists(); hydrate(); changed();
  };
  async function insertImage(file, name) {
    const t = toast('Ajout de l’image…', 0);
    try { const f = await memoPrepImage(file), a = await host.att.add(f, name || file.name || 'image', null, true); urls.set(a.id, URL.createObjectURL(f)); place('<img data-att="' + a.id + '" alt="' + memoEsc(a.name) + '">&nbsp;'); } finally { t.close(); }
  }
  async function insertAttachment(file) {
    const t = toast('Ajout du fichier…', 0);
    try { const a = await host.att.add(file, file.name, p => t.set(tr('Chiffrement et envoi : {0} %').replace('{0}', Math.round(p * 100)))); place('<a class="atc" data-att="' + a.id + '" data-nm="' + memoEsc(a.name) + '">📎 ' + memoEsc(a.name) + '</a>&nbsp;'); } finally { t.close(); }
  }
  /* ----- code de programmation et bloc HTML / JavaScript ----- */
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T-]/g, '');
  const selText = () => { const s0 = getSelection(); return s0.rangeCount && inEd(s0.anchorNode) ? s0.toString() : ''; };
  async function codeDlg(pre) {
    save(); const lang = pre ? pre.getAttribute('data-lang') || '' : '';
    const v = await dialog(pre ? 'Modifier le code' : 'Insérer du code de programmation', [{ k: 'l', type: 'select', label: 'Langage', options: MEMO_LANGS, value: lang }, { k: 't', type: 'textarea', label: 'Code', max: 100000, req: true, value: pre ? pre.textContent : selText(), cls: 'pb-code', rows: 12 }], pre ? 'Enregistrer' : 'Insérer', { note: 'Le code est affiché tel quel (police à chasse fixe), jamais exécuté.' });
    if (!v) return;
    if (pre) { pre.textContent = v.t; if (v.l) pre.setAttribute('data-lang', v.l); else pre.removeAttribute('data-lang'); changed(); return; }
    place('<pre' + (v.l ? ' data-lang="' + v.l + '"' : '') + '>' + memoEsc(v.t) + '</pre><p><br></p>');
  }
  function buildCode(pre) {   // cadre isolé : sandbox sans « allow-same-origin » + page de support avec sa propre politique (sandbox.html)
    if (pre.dataset.built) return; pre.dataset.built = '1'; pre.contentEditable = 'false';
    const code = pre.getAttribute('data-code') || '', fr = el('iframe', { className: 'pbx-f', title: 'Bloc HTML ou JavaScript', sandbox: 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals', referrerPolicy: 'no-referrer', src: MEMO_SBX });
    fr.setAttribute('allow', ''); fr.onload = () => { try { fr.contentWindow.postMessage({ pbx: 1, html: code }, '*'); } catch { /* cadre fermé */ } }; MEMO_FR.add(fr);
    pre.replaceChildren(el('div', { className: 'pbx-h' }, el('span', { className: 'grow', textContent: 'HTML / JavaScript — exécuté dans un cadre isolé' }),
      btn('Modifier', 'edit', () => htmlDlg(pre), 'sm', 'Modifier le code HTML / JavaScript'), btn('', 'trash', () => { pre.remove(); changed(); }, 'sm dng', 'Supprimer ce bloc')), fr);
  }
  async function htmlDlg(pre) {
    save();
    const v = await dialog(pre ? 'Modifier le bloc HTML / JavaScript' : 'Insérer un bloc HTML / JavaScript', [{ k: 't', type: 'textarea', label: 'Code HTML (avec <script>, <style> si besoin)', max: 100000, req: true, value: pre ? pre.getAttribute('data-code') : '', cls: 'pb-code', rows: 12 }], pre ? 'Enregistrer' : 'Insérer', { note: 'Le code s’exécute dans un cadre isolé : il ne peut lire ni vos notes, ni vos clés, ni cette page. Il ne s’exécute pas dans les exports ni à l’impression (le code source y est affiché). Il peut charger des ressources en https.' });
    if (!v) return;
    if (pre) { pre.setAttribute('data-code', v.t); delete pre.dataset.built; buildCode(pre); changed(); return; }
    place('<pre class="pbx" data-code="' + memoEsc(v.t) + '"></pre><p><br></p>');
  }
  /* ----- presse-papiers ----- */
  async function clipCopy(cut) {
    restore(); let ok = false; try { ok = document.execCommand(cut ? 'cut' : 'copy'); } catch { /* repli */ }
    if (!ok) { const t = selText(); if (t) { try { await navigator.clipboard.writeText(t); if (cut) { restore(); document.execCommand('delete'); } ok = true; } catch { /* refusé */ } } }
    if (!ok) toast('Copie impossible : utilisez Ctrl+C.'); else if (cut) changed();
  }
  async function clipPaste(plain) {
    restore();
    try {
      if (!plain && navigator.clipboard && navigator.clipboard.read) {
        const its = await navigator.clipboard.read(); let img = null, html = '', txt = '';
        for (const it of its) for (const ty of it.types) { if (/^image\//.test(ty) && !img) img = await it.getType(ty); else if (ty === 'text/html' && !html) html = await (await it.getType(ty)).text(); else if (ty === 'text/plain' && !txt) txt = await (await it.getType(ty)).text(); }
        const vis = memoClipVisible(html);
        if (img && !vis && !txt.trim()) { await insertImage(new File([img], 'image-collee-' + stamp() + '.' + ((img.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\+.*/, '')), { type: img.type })); return; }
        restore(); if (!pasteRich(vis ? html : '', txt)) toast('Le presse-papiers est vide.'); return;
      }
      const t = await navigator.clipboard.readText(); restore();
      if (!t) return toast('Le presse-papiers ne contient pas de texte.');
      if (plain) { document.execCommand('insertText', false, t); changed(); } else pasteRich('', t);
    } catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Accès au presse-papiers refusé : autorisez-le dans le navigateur ou utilisez Ctrl+V.' : 'Collage impossible ici : utilisez Ctrl+V.', 7000); }
  }
  const imgPng = im => new Promise((res, rej) => { if (!im.complete || !im.naturalWidth) return rej(new Error('Image pas encore chargée.')); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); c.toBlob(b => b ? res(b) : rej(new Error('Image illisible.')), 'image/png'); });
  const copyImg = async im => { const b = await imgPng(im); if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Copie d’image impossible ici : utilisez « Enregistrer l’image ».'); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('Image copiée.', 2000); };
  const saveImg = async im => { const b = await imgPng(im); download(b, ((im.alt || 'image').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\\/:*?"<>|]/g, '_') || 'image') + '.png'); };
  const selectNode = n => { const r = document.createRange(); r.selectNode(n); const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(r); };
  /* ----- menu clic droit ----- */
  const KEY = k => (MEMO_MAC ? '⌘' : 'Ctrl+') + k;
  function ctxItems(target) {
    const n = target && target.nodeType === 1 ? target : ed, ro = ed.contentEditable === 'false';
    const lk = n.closest('a'), lnk = lk && ed.contains(lk) ? lk : null, im0 = n.closest('img[data-att]'), im = im0 && ed.contains(im0) ? im0 : null, td = n.closest('td,th'), tbl = td && ed.contains(td) ? td.closest('table') : null, pr = n.closest('pre'), pre = pr && ed.contains(pr) && !pr.classList.contains('pbx') ? pr : null;
    if (im) imgSel(im);
    const hs = !!selText(), I = [], U = (c, v) => ({ g: c, t: v[0], f: v[1] });
    if (!ro) I.push({ row: [U('↶', ['Annuler', () => { restore(); document.execCommand('undo'); changed(); }]), U('↷', ['Rétablir', () => { restore(); document.execCommand('redo'); changed(); }]), U('B', ['Gras', () => cmd('bold')]), U('I', ['Italique', () => cmd('italic')]), U('U', ['Souligné', () => cmd('underline')]), U('S', ['Barré', () => cmd('strikeThrough')]), U('⌫', ['Effacer la mise en forme', () => { cmd('removeFormat'); cmd('formatBlock', 'P'); }])] }, null);
    if (lnk && lnk.classList.contains('atc')) I.push({ t: 'Ouvrir la pièce jointe', i: 'ext', f: () => host.att.open(lnk.getAttribute('data-att')) }, null);
    else if (lnk && lnk.classList.contains('mvc')) I.push({ t: 'Ouvrir la vidéo ou la musique', i: 'ext', f: () => { const h = httpUrl(lnk.href); if (h) window.open(h, '_blank', 'noopener,noreferrer'); } }, { t: 'Copier l’adresse du lien', i: 'copy', f: () => memoCopyText(lnk.href) }, null);
    else if (lnk && lnk.classList.contains('nl')) I.push({ t: 'Ouvrir la note liée', i: 'ext', f: () => host.open && host.open(lnk.getAttribute('data-id')) }, null);
    else if (lnk && !lnk.classList.contains('tl')) I.push({ t: 'Ouvrir le lien', i: 'ext', f: () => { const h = httpUrl(lnk.href); if (h) window.open(h, '_blank', 'noopener,noreferrer'); else toast('Ce lien ne peut pas être ouvert ici.'); } }, ro ? null : { t: 'Modifier le lien…', i: 'edit', f: () => linkDlg(lnk) }, { t: 'Copier l’adresse du lien', i: 'copy', f: () => memoCopyText(lnk.href) }, ro ? null : { t: 'Retirer le lien', i: 'x', f: () => { lnk.replaceWith(...lnk.childNodes); changed(); } }, null);
    if (im) I.push({ t: 'Copier l’image', i: 'copy', f: () => copyImg(im) }, { t: 'Enregistrer l’image…', i: 'download', f: () => saveImg(im) }, ro ? null : { t: 'Texte alternatif…', i: 'edit', f: async () => { const v = await dialog('Texte alternatif de l’image', [{ k: 'a', label: 'Description', value: im.alt || '', max: 200 }], 'Enregistrer'); if (v) { im.alt = v.a; changed(); } } }, ro ? null : { t: 'Supprimer l’image', i: 'trash', f: () => { im.remove(); imgSel(null); changed(); } }, null);
    if (pre) I.push({ t: 'Copier le code', i: 'copy', f: () => memoCopyText(pre.textContent) }, ro ? null : { t: 'Modifier le code…', i: 'edit', f: () => codeDlg(pre) }, null);
    if (tbl) I.push({ t: 'Copier le tableau (pour Excel, Word…)', i: 'copy', f: () => { selectNode(tbl); if (!document.execCommand('copy')) toast('Copie impossible : utilisez Ctrl+C.'); } },
      ro ? null : { t: 'Tableau', i: 'list', sub: [{ t: 'Ajouter une ligne au-dessus', f: () => tblOp('rowA', 0) }, { t: 'Ajouter une ligne en dessous', f: () => tblOp('rowA', 1) }, { t: 'Ajouter une colonne à gauche', f: () => tblOp('colA', 0) }, { t: 'Ajouter une colonne à droite', f: () => tblOp('colA', 1) }, null, { t: 'Supprimer la ligne', i: 'trash', f: () => tblOp('rowD') }, { t: 'Supprimer la colonne', i: 'trash', f: () => tblOp('colD') }, { t: 'Supprimer le tableau', i: 'trash', f: () => tblOp('del') }] }, null);
    for (const f of api.menu) { try { const x = f(n, ro, hs); if (x && x.length) I.push(...x, null); } catch (e) { console.error(e); } }
    if (!ro) I.push({ t: 'Couper', i: 'cut', k: KEY('X'), dis: !hs, f: () => clipCopy(true) });
    I.push({ t: 'Copier', i: 'copy', k: KEY('C'), dis: !hs, f: () => clipCopy(false) });
    if (!ro) I.push({ t: 'Coller', i: 'paste', k: KEY('V'), f: () => clipPaste(false) }, { t: 'Coller sans mise en forme', i: 'paste', k: MEMO_MAC ? '⇧⌘V' : 'Ctrl+Maj+V', f: () => clipPaste(true) });
    I.push({ t: 'Tout sélectionner', i: 'selall', k: KEY('A'), f: () => { ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(r); } });
    if (!ro) I.push(null, { t: 'Insérer une image…', i: 'image', f: () => imgDlg() }, { t: 'Capture d’écran ou texte d’une page web…', i: 'camera', f: () => capDlg() },
      { t: 'Autres insertions', i: 'plus', sub: [{ t: 'Vidéo ou musique (lien)…', i: 'link', f: () => mediaDlg() }, { t: 'Pièce jointe…', i: 'upload', f: () => attDlg() }, { t: 'Tableau…', i: 'list', f: () => tableDlg() }, { t: 'Lien…', i: 'link', f: () => linkDlg() }, { t: 'Liste de cases à cocher', i: 'check', f: () => checkList() }, null, { t: 'Code de programmation…', i: 'text', f: () => codeDlg() }, { t: 'Bloc HTML / JavaScript…', i: 'text', f: () => htmlDlg() }, null, { t: 'Date et heure', i: 'calendar', f: () => { restore(); document.execCommand('insertText', false, new Date().toLocaleString(typeof LANG !== 'undefined' && LANG !== 'tet' ? LANG : 'pt', { dateStyle: 'full', timeStyle: 'short' })); changed(); } }, { t: 'Ligne de séparation', i: 'minus', f: () => cmd('insertHorizontalRule') }] });
    I.push(null, { t: 'Rechercher / remplacer…', i: 'search', k: KEY('F'), f: () => findBar(true) });
    if (host.print) I.push({ t: 'Imprimer…', i: 'print', k: KEY('P'), f: () => host.print() });
    if (host.exportDlg) I.push({ t: 'Exporter (PDF, Word, TXT…)…', i: 'download', f: () => host.exportDlg() });
    return I;
  }
  let mdAt = 0; ed.addEventListener('mousedown', e => { if (e.button === 2) mdAt = Date.now(); });
  const ctxOpen = (x, y, target, kb) => { save(); memoPop(x, y, ctxItems(target), { kb, onclose: back => { if (back) restore(); } }); };
  ed.addEventListener('contextmenu', e => {
    if (e.shiftKey && Date.now() - mdAt < 700) return;   // Maj + clic droit : menu du navigateur (correcteur orthographique, etc.)
    e.preventDefault(); const kb = !e.pointerType && Date.now() - mdAt > 700; let x = e.clientX, y = e.clientY;
    if (kb || (!x && !y)) { const r = range && range.getClientRects()[0], b = r || ed.getBoundingClientRect(); x = b.left; y = b.bottom; }
    ctxOpen(x, y, e.target, kb);
  });
  /* ----- barre d'outils ----- */
  const T = (g, title, fn, cls = '') => el('button', { type: 'button', className: 'pb-t ' + cls, title, 'aria-label': title, textContent: g, onmousedown: e => { e.preventDefault(); save(); fn(); } });
  const state = {};   // boutons à état (gras, italique…)
  const ST = (g, title, c, cls = '') => { const b = T(g, title, () => cmd(c), cls); state[c] = b; return b; };
  const sel = (title, items, fn) => { const s = el('select', { className: 'pb-s', title, 'aria-label': title }); s.append(...items.map(([v, t]) => el('option', { value: v, textContent: t }))); s.onchange = () => { fn(s.value); s.value = items[0][0]; }; s.onmousedown = save; return s; };
  const fmtBlock = el('select', { className: 'pb-s', title: 'Style du paragraphe', 'aria-label': 'Style du paragraphe' }); fmtBlock.append(...[['P', 'Paragraphe'], ['H1', 'Titre 1'], ['H2', 'Titre 2'], ['H3', 'Titre 3'], ['H4', 'Titre 4'], ['BLOCKQUOTE', 'Citation'], ['PRE', 'Code']].map(([v, t]) => el('option', { value: v, textContent: t })));
  fmtBlock.onmousedown = save; fmtBlock.onchange = () => { cmd('formatBlock', fmtBlock.value); };
  const fontSel = el('select', { className: 'pb-s', title: 'Police', 'aria-label': 'Police' }); { const gr = {}; for (const [n, f, g] of MEMO_FONTS) { const o = el('option', { value: n, textContent: n || 'Police par défaut', nt: 1, style: n ? 'font-family:' + f : '' }); if (!n) { o.textContent = tr('Police par défaut'); fontSel.append(o); continue; } (gr[g] || (gr[g] = fontSel.appendChild(el('optgroup', { label: tr(g) })))).append(o); } }
  fontSel.onmousedown = save; fontSel.onchange = () => { if (fontSel.value) cmd('fontName', fontSel.value); else cmd('removeFormat'); };
  const sizeSel = el('select', { className: 'pb-s pb-sz', title: 'Taille du texte', 'aria-label': 'Taille du texte' }); sizeSel.append(...MEMO_SIZES.map(n => el('option', { value: n, textContent: n + '', nt: 1 }))); sizeSel.value = 16;
  sizeSel.onmousedown = save; sizeSel.onchange = () => { restore(); document.execCommand('styleWithCSS', false, true); document.execCommand('fontSize', false, '7'); ed.querySelectorAll('[style*="xxx-large"],font[size="7"]').forEach(n => { n.style.fontSize = sizeSel.value + 'px'; if (n.tagName === 'FONT') { const s = document.createElement('span'); s.style.cssText = n.style.cssText; s.append(...n.childNodes); n.replaceWith(s); } }); changed(); };
  function palette(title, colors, apply, none) {
    const b = T('', title, () => {}), pop = el('div', { className: 'pb-pop pcol', hidden: true }), rk = 'pb.rc.' + title; let recent = []; try { recent = (JSON.parse(localStorage.getItem(rk) || '[]') || []).filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8); } catch { /* stockage indisponible */ }
    const remember = c => { if (!/^#[0-9a-f]{6}$/i.test(c || '')) return; recent = [c, ...recent.filter(x => x.toLowerCase() !== c.toLowerCase())].slice(0, 8); try { localStorage.setItem(rk, JSON.stringify(recent)); } catch { /* stockage indisponible */ } };
    const pick = c => { pop.hidden = true; restore(); apply(c); remember(c); changed(); };
    const swatch = c => el('button', { type: 'button', className: 'pb-sw', style: 'background:' + c, title: c, 'aria-label': c, onmousedown: e => { e.preventDefault(); pick(c); } });
    const custom = el('input', { type: 'color', 'aria-label': tr('Autre couleur…'), value: '#1971c2', onchange: () => pick(custom.value) });
    const rec = el('div', { className: 'pb-rec' });
    const fill = () => { rec.replaceChildren(...(recent.length ? [el('small', { className: 'mut pb-recl', textContent: 'Couleurs récentes' }), ...recent.map(swatch)] : [])); rec.hidden = !recent.length; };
    pop.append(rec, ...colors.map(swatch), el('button', { type: 'button', className: 'pb-sw none', title: none, 'aria-label': none, textContent: '∅', onmousedown: e => { e.preventDefault(); pop.hidden = true; restore(); apply(null); changed(); } }), el('label', { className: 'pb-oc' }, custom, el('span', { textContent: 'Autre couleur…' })));
    const wrap = el('span', { className: 'pb-w' }, b, pop); b.onmousedown = e => { e.preventDefault(); save(); for (const p of root.querySelectorAll('.pb-pop')) if (p !== pop) p.hidden = true; fill(); pop.hidden = !pop.hidden; };
    return { wrap, btn: b };
  }
  const fcol = palette('Couleur du texte', MEMO_COLORS, c => { document.execCommand('styleWithCSS', false, true); if (c) document.execCommand('foreColor', false, c); else document.execCommand('foreColor', false, getComputedStyle(ed).color); }, 'Couleur par défaut');
  fcol.btn.append(el('b', { textContent: 'A', nt: 1 }), el('i', { className: 'pb-bar' })); fcol.btn.classList.add('pb-col');
  const hcol = palette('Surligner', MEMO_HILITE, c => { document.execCommand('styleWithCSS', false, true); document.execCommand('hiliteColor', false, c || 'transparent'); }, 'Sans surlignage');
  hcol.btn.append(el('b', { textContent: 'ab', nt: 1 }), el('i', { className: 'pb-bar y' })); hcol.btn.classList.add('pb-col');
  const emo = (() => { const pop = el('div', { className: 'pb-pop emo', hidden: true }), b = T('😊', 'Émoji', () => {}); pop.append(...MEMO_EMOJI.map(x => el('button', { type: 'button', className: 'pb-em', textContent: x, nt: 1, onmousedown: e => { e.preventDefault(); pop.hidden = true; restore(); document.execCommand('insertText', false, x); changed(); } }))); b.onmousedown = e => { e.preventDefault(); save(); pop.hidden = !pop.hidden; }; return el('span', { className: 'pb-w' }, b, pop); })();
  const ins = { link: T('🔗', 'Lien (Ctrl+K)', () => linkDlg()), unlink: T('⛓', 'Retirer le lien', () => cmd('unlink')), img: T('🖼', 'Image', () => imgDlg()), media: T('▶', 'Vidéo ou musique (lien)', () => mediaDlg()), att: T('📎', 'Pièce jointe (tout type de fichier)', () => attDlg()),
    cap: T('📷', 'Capture d’écran ou texte d’une page web', () => capDlg()),
    code: T('{ }', 'Code de programmation', () => codeDlg()), html: T('</>', 'Bloc HTML ou JavaScript (exécuté dans un cadre isolé)', () => htmlDlg()),
    clip: T('📋', 'Presse-papiers et insertions (clic droit)', () => { const r = ins.clip.getBoundingClientRect(), n0 = curNode(); ctxOpen(r.left, r.bottom + 4, inEd(n0) ? n0 : ed, true); }),
    prn: T('🖨', 'Imprimer (Ctrl+P)', () => host.print && host.print()), exp: T('⤓', 'Exporter : PDF, Word, TXT, Markdown, HTML…', () => host.exportDlg && host.exportDlg()),
    tbl: T('▦', 'Tableau', () => tableDlg()), hr: T('―', 'Ligne de séparation', () => cmd('insertHorizontalRule')), date: T('📅', 'Date et heure', () => { restore(); document.execCommand('insertText', false, new Date().toLocaleString(typeof LANG !== 'undefined' && LANG !== 'tet' ? LANG : 'pt', { dateStyle: 'full', timeStyle: 'short' })); changed(); }),
    find: T('🔍', 'Rechercher / remplacer (Ctrl+F)', () => findBar()) };
  const tblBar = el('div', { className: 'pb-tbar', hidden: true }, ...[['＋ ligne ↑', 'Ajouter une ligne au-dessus', () => tblOp('rowA', 0)], ['＋ ligne ↓', 'Ajouter une ligne en dessous', () => tblOp('rowA', 1)], ['＋ col ←', 'Ajouter une colonne à gauche', () => tblOp('colA', 0)], ['＋ col →', 'Ajouter une colonne à droite', () => tblOp('colA', 1)], ['− ligne', 'Supprimer la ligne', () => tblOp('rowD')], ['− col', 'Supprimer la colonne', () => tblOp('colD')], ['− tableau', 'Supprimer le tableau', () => tblOp('del')]].map(([t, ti, f]) => T(t, ti, f, 'tbb')));
  const BLK = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,div,td,th,pre';
  function setDir(d) {   // sens d’écriture des paragraphes touchés par la sélection ; un second clic revient au sens automatique
    restore(); const s0 = getSelection(); if (!s0.rangeCount || !inEd(s0.anchorNode)) return;
    let r = s0.getRangeAt(0), bl = [...ed.querySelectorAll(BLK)].filter(b => !b.classList.contains('pb-ed') && r.intersectsNode(b) && !b.querySelector(BLK));
    if (!bl.length) { document.execCommand('formatBlock', false, 'P'); r = getSelection().getRangeAt(0); bl = [...ed.querySelectorAll(BLK)].filter(b => r.intersectsNode(b) && !b.querySelector(BLK)); }
    const all = bl.length && bl.every(b => b.getAttribute('dir') === d);
    for (const b of bl) { if (all) b.removeAttribute('dir'); else b.setAttribute('dir', d); if (!all) b.style.removeProperty('text-align'); }
    changed(); sync();
  }
  const group = (...k) => el('span', { className: 'pb-g' }, ...k);
  const tools = el('div', { className: 'pb-tools', role: 'toolbar', 'aria-label': 'Mise en forme' },
    group(ins.clip, T('↶', 'Annuler (Ctrl+Z)', () => { restore(); document.execCommand('undo'); changed(); }), T('↷', 'Rétablir (Ctrl+Y)', () => { restore(); document.execCommand('redo'); changed(); })),
    group(fmtBlock, fontSel, sizeSel),
    group(ST('B', 'Gras (Ctrl+B)', 'bold', 'b'), ST('I', 'Italique (Ctrl+I)', 'italic', 'i'), ST('U', 'Souligné (Ctrl+U)', 'underline', 'u'), ST('S', 'Barré', 'strikeThrough', 's'), ST('x²', 'Exposant', 'superscript'), ST('x₂', 'Indice', 'subscript'), fcol.wrap, hcol.wrap, T('⌫', 'Effacer la mise en forme', () => { cmd('removeFormat'); cmd('formatBlock', 'P'); })),
    group(T('¶◂', 'Texte de droite à gauche (arabe, hébreu, persan…)', () => setDir('rtl')), T('▸¶', 'Texte de gauche à droite', () => setDir('ltr'))),
    group(ST('⇤', 'Aligner à gauche', 'justifyLeft'), ST('↔', 'Centrer', 'justifyCenter'), ST('⇥', 'Aligner à droite', 'justifyRight'), ST('☰', 'Justifier', 'justifyFull')),
    group(ST('•', 'Liste à puces', 'insertUnorderedList'), ST('1.', 'Liste numérotée', 'insertOrderedList'), T('☑', 'Liste de cases à cocher', checkList), T('⇠', 'Diminuer le retrait', () => { cmd('outdent'); }), T('⇢', 'Augmenter le retrait', () => { cmd('indent'); })),
    group(ins.link, ins.unlink, ins.img, ins.media, ins.cap, ins.att, ins.tbl, ins.code, ins.html, ins.hr, emo, ins.date, ins.find), group(ins.prn, ins.exp));
  /* petits écrans : barre d'outils repliée par défaut (un seul bandeau « Mise en forme »), dépliable ; le choix est mémorisé */
  const tgl = el('button', { type: 'button', className: 'pb-tgl', 'aria-expanded': 'false', title: 'Afficher ou masquer les outils de mise en forme' });
  const tglLabel = () => { const o = tools.classList.contains('open'); tgl.textContent = tr('Mise en forme') + (o ? '  ▴' : '  ▾'); tgl.setAttribute('aria-expanded', o ? 'true' : 'false'); };
  try { if (localStorage.getItem('pb.tools') === '1') tools.classList.add('open'); } catch { /* sans mémoire */ }
  tglLabel();
  tgl.onclick = () => { tools.classList.toggle('open'); tglLabel(); try { localStorage.setItem('pb.tools', tools.classList.contains('open') ? '1' : '0'); } catch { /* ok */ } };
  tools.prepend(tgl);
  /* état des boutons selon la sélection */
  function sync() {
    for (const [c, b] of Object.entries(state)) { let on = false; try { on = document.queryCommandState(c); } catch { /* indisponible */ } b.classList.toggle('on', !!on); }
    const n = curNode(); const blk = inEd(n) ? (n.closest('h1,h2,h3,h4,blockquote,pre') || { tagName: 'P' }) : null; if (blk) fmtBlock.value = blk.tagName;
    tblBar.hidden = !(inEd(n) && n.closest('td,th'));
  }
  /* ----- tableaux ----- */
  async function tableDlg() {
    const v = await dialog('Insérer un tableau', [{ k: 'r', label: 'Lignes', value: '3', max: 2, req: true }, { k: 'c', label: 'Colonnes', value: '3', max: 2, req: true }], 'Insérer'); if (!v) return;
    const r = Math.max(1, Math.min(30, +v.r || 3)), c = Math.max(1, Math.min(12, +v.c || 3)), row = (tag) => '<tr>' + `<${tag}><br></${tag}>`.repeat(c) + '</tr>';
    place('<table class="bt"><tbody>' + row('th') + row('td').repeat(r - 1) + '</tbody></table><p><br></p>');
  }
  const tabCell = d => { const td = curNode().closest('td,th'), cells = [...td.closest('table').querySelectorAll('td,th')], i = cells.indexOf(td) + d; if (i >= cells.length && d > 0) { tblOp('rowA', 1); return tabCell(1); } const t = cells[Math.max(0, i)]; if (t) { const r = document.createRange(); r.selectNodeContents(t); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); } };
  function tblOp(op, after) {
    restore(); const n = curNode(), td = n && n.closest('td,th'); if (!td) return; const tr0 = td.parentElement, tb = td.closest('table'), ci = [...tr0.children].indexOf(td);
    if (op === 'del') tb.remove();
    else if (op === 'rowD') { if (tb.rows.length > 1) tr0.remove(); else tb.remove(); }
    else if (op === 'colD') { if (tr0.children.length > 1) for (const r of tb.rows) r.children[ci] && r.children[ci].remove(); else tb.remove(); }
    else if (op === 'rowA') { const nr = tr0.cloneNode(false); for (const c of tr0.children) { const x = document.createElement('td'); x.innerHTML = '<br>'; nr.append(x); } after ? tr0.after(nr) : tr0.before(nr); }
    else if (op === 'colA') for (const r of tb.rows) { const x = document.createElement(r.children[ci] && r.children[ci].tagName === 'TH' ? 'th' : 'td'); x.innerHTML = '<br>'; const ref = r.children[ci]; after ? ref.after(x) : ref.before(x); }
    changed(); sync();
  }
  /* ----- lien ----- */
  async function linkDlg(a) {
    save(); const s = getSelection(), selTxt = a ? a.textContent : (range && !range.collapsed ? range.toString() : '');
    const v = await dialog(a ? 'Modifier le lien' : 'Insérer un lien', [{ k: 'u', label: 'Adresse (https://…)', value: a ? a.getAttribute('href') : 'https://', max: 1000, req: true }, { k: 't', label: 'Texte affiché', value: selTxt, max: 300 }], a ? 'Enregistrer' : 'Insérer', { alt: a ? 'Retirer le lien' : '' });
    if (!v) return; if (v.alt) { a.replaceWith(...a.childNodes); changed(); return; }
    const h = memoSafeHref(/^[\w.-]+@[\w.-]+\.\w+$/.test(v.u.trim()) ? 'mailto:' + v.u.trim() : /^[a-z]+:/i.test(v.u.trim()) ? v.u.trim() : 'https://' + v.u.trim()); if (!h) return toast('Adresse invalide.');
    if (a) { a.href = h; if (v.t) a.textContent = v.t; changed(); return; }
    restore(); if (range && !range.collapsed && !v.t) { document.execCommand('createLink', false, h); ed.querySelectorAll('a[href]').forEach(x => { if (!x.target) { x.target = '_blank'; x.rel = 'noopener noreferrer'; } }); changed(); } else place('<a href="' + memoEsc(h) + '" target="_blank" rel="noopener noreferrer">' + memoEsc(v.t || v.u) + '</a>&nbsp;');
  }
  /* ----- image ----- */
  async function imgDlg() {
    save();
    const r = await new Promise(res => {
      const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { ov.remove(); res(null); } } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Insérer une image') },
        el('h3', { textContent: 'Insérer une image' }),
        btn('Depuis cet appareil', 'upload', () => { ov.remove(); res('dev'); }, 'wide pri'), btn('Depuis un lecteur WebDAV', 'cloud', () => { ov.remove(); res('dav'); }, 'wide'), btn('Depuis une adresse (URL)', 'link', () => { ov.remove(); res('url'); }, 'wide'),
        el('div', { className: 'row end' }, btn('Annuler', '', () => { ov.remove(); res(null); })))); document.body.append(ov); ov.querySelector('button').focus();
    });
    try {
      if (r === 'dev') { const f = await host.pick.files('image/*', true); if (f.length) await insertFiles(f); }
      else if (r === 'dav') { const f = await host.pick.drive('image'); if (f) { await insertImage(f); await memoArchivePicked(f); } }
      else if (r === 'url') {
        const v = await dialog('Image depuis une adresse', [{ k: 'u', label: 'Adresse de l’image (https://…)', value: 'https://', max: 1000, req: true }], 'Insérer'); if (!v) return;
        const u = httpUrl(v.u.trim()); if (!u) return toast('Adresse invalide.');
        const t = toast('Téléchargement de l’image…', 0); try { const rs = await fetchAny(u); if (!rs.ok) throw new Error('Image introuvable.'); const b = await rs.blob(); if (!/^image\//.test(b.type)) throw new Error('Ce n’est pas une image.'); await insertImage(new File([b], u.split('/').pop().split('?')[0] || 'image', { type: b.type })); } finally { t.close(); }
      }
    } catch (e) { toast(e.message, 6000); }
  }
  /* ----- capture : zone d'un onglet en photo, texte d'une page web ----- */
  const canOcr = () => typeof window.TextDetector === 'function';
  const textHtml = (txt, src, title) => {
    const paras = String(txt).replace(/\r/g, '').split(/\n{2,}/).map(x => x.trim()).filter(Boolean).slice(0, 2000);
    const body = paras.map(x => '<p>' + memoEsc(x).replace(/\n/g, '<br>') + '</p>').join('');
    const cite = src ? '<p><small>Source : <a href="' + memoEsc(src) + '">' + memoEsc(title || src) + '</a></small></p>' : '';
    return '<blockquote>' + body + cite + '</blockquote><p><br></p>';
  };
  async function capDlg() {
    save();
    const r = await new Promise(res => {
      const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { ov.remove(); res(null); } } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Capture et texte de page web') },
        el('h3', { textContent: 'Capture et texte de page web' }),
        el('p', { className: 'mut', textContent: 'Rien n’est envoyé à un tiers : l’image est chiffrée avec la note.' }),
        btn('Copie d’écran d’une zone d’un onglet (photo)', 'camera', () => { ov.remove(); res('shot'); }, 'wide pri'),
        canOcr() ? btn('Zone d’un onglet → texte reconnu', 'file', () => { ov.remove(); res('ocr'); }, 'wide') : null,
        btn('Texte d’une page web (à partir de son adresse)', 'link', () => { ov.remove(); res('url'); }, 'wide'),
        btn('Coller un texte copié d’une autre page', 'copy', () => { ov.remove(); res('paste'); }, 'wide'),
        el('div', { className: 'row end' }, btn('Annuler', '', () => { ov.remove(); res(null); })))); document.body.append(ov); ov.querySelector('button').focus();
    });
    try {
      if (r === 'shot' || r === 'ocr') {
        if (typeof vpGrabScreen !== 'function' || !vpCanCapture()) return toast('Capture d’onglet indisponible sur cet appareil (téléphones : utilisez la capture d’écran de l’appareil puis « Image > Depuis cet appareil »).', 8000);
        let c; try { c = await vpGrabScreen(); } catch (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') toast(tr('Capture impossible : {0}').replace('{0}', e.message || e.name), 6000); return; }
        const b = await vpCropper(c, 16 / 9, true); if (!b) return;
        if (r === 'shot') { await insertImage(new File([b], 'capture-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.png', { type: 'image/png' })); return; }
        const t = toast('Reconnaissance du texte…', 0); try { const bm = await createImageBitmap(b), lines = await new window.TextDetector().detect(bm); const txt = lines.map(x => x.rawValue).filter(Boolean).join('\n'); if (!txt.trim()) { toast('Aucun texte reconnu : insérez plutôt la capture comme image.', 6000); return; } place(textHtml(txt)); } finally { t.close(); }
      } else if (r === 'url') {
        const v = await dialog('Texte d’une page web', [{ k: 'u', label: 'Adresse de la page (https://…)', value: 'https://', max: 1000, req: true }], 'Récupérer le texte'); if (!v) return;
        const u = httpUrl(v.u.trim()); if (!u) return toast('Adresse invalide.');
        const t = toast('Lecture de la page…', 0);
        try {
          const rs = await fetchAny(u); if (!rs.ok) throw new Error('Page introuvable.'); const html = (await rs.text()).slice(0, 3000000);
          const d = new DOMParser().parseFromString(html, 'text/html'); d.querySelectorAll('script,style,noscript,template,svg,iframe,nav,footer,header,aside,form,button,[hidden],[aria-hidden="true"]').forEach(n => n.remove());
          const root = d.querySelector('article') || d.querySelector('main') || d.body; if (!root) throw new Error('Aucun texte lisible.');
          const out = []; let n = 0;
          for (const e of root.querySelectorAll('h1,h2,h3,h4,p,li,pre,blockquote')) { if (e.parentElement.closest('li,blockquote,p') && e.tagName !== 'LI') continue; const x = e.textContent.replace(/\s+/g, ' ').trim(); if (x.length < 2) continue; n += x.length; if (n > 80000) break; out.push((/^H[1-4]$/.test(e.tagName) ? '• ' : e.tagName === 'LI' ? '- ' : '') + x); }
          const txt = out.join('\n\n'); if (txt.length < 20) throw new Error('Cette page ne contient pas de texte lisible sans exécuter de script : copiez le texte puis utilisez « Coller un texte ».');
          place(textHtml(txt, u, (d.title || '').trim().slice(0, 150)));
        } finally { t.close(); }
      } else if (r === 'paste') {
        const v = await dialog('Coller un texte', [{ k: 't', type: 'textarea', label: 'Texte copié depuis une autre page', max: 100000, req: true }, { k: 'u', label: 'Adresse de la page d’origine (facultatif)', value: '', max: 1000 }], 'Insérer');
        if (!v) return; const u = v.u && httpUrl(v.u.trim()); place(textHtml(v.t, u || '', ''));
      }
    } catch (e) { toast(e.message, 7000); }
  }
  async function attDlg() {
    save();
    const r = await new Promise(res => {
      const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { ov.remove(); res(null); } } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Joindre un fichier') },
        el('h3', { textContent: 'Joindre un fichier' }), el('p', { className: 'mut', textContent: 'Document, vidéo, musique… tous les formats. Le fichier est chiffré puis copié dans vos lecteurs WebDAV.' }),
        btn('Depuis cet appareil', 'upload', () => { ov.remove(); res('dev'); }, 'wide pri'), btn('Depuis un lecteur WebDAV', 'cloud', () => { ov.remove(); res('dav'); }, 'wide'),
        el('div', { className: 'row end' }, btn('Annuler', '', () => { ov.remove(); res(null); })))); document.body.append(ov); ov.querySelector('button').focus();
    });
    try { if (r === 'dev') { const f = await host.pick.files('', true); if (f.length) await insertFiles(f); } else if (r === 'dav') { const f = await host.pick.drive('any'); if (f) { await insertFiles([f]); await memoArchivePicked(f); } } } catch (e) { toast(e.message, 6000); }
  }
  /* barre flottante de l'image sélectionnée */
  const ibar = el('div', { className: 'pb-ibar', hidden: true });
  function imgSel(im) {
    ed.querySelectorAll('img.sel').forEach(i => i.classList.remove('sel')); ibar.hidden = !im; if (!im) return;
    im.classList.add('sel');
    const set = (w, al) => { if (w) im.style.width = w; if (al === 'l') { im.style.cssText = im.style.cssText.replace(/(display|margin-left|margin-right|float):[^;]+;?/g, ''); im.style.float = 'left'; } else if (al === 'c') { im.style.float = ''; im.style.display = 'block'; im.style.marginLeft = 'auto'; im.style.marginRight = 'auto'; } else if (al === 'r') { im.style.float = 'right'; im.style.display = ''; im.style.marginLeft = ''; } else if (al === 'n') { im.style.float = ''; im.style.display = ''; im.style.marginLeft = ''; im.style.marginRight = ''; } changed(); };
    const B = (t, ti, f) => T(t, ti, f); ibar.replaceChildren(B('25 %', 'Petite', () => set('25%')), B('50 %', 'Moyenne', () => set('50%')), B('75 %', 'Grande', () => set('75%')), B('100 %', 'Pleine largeur', () => set('100%')), B('⇤', 'À gauche du texte', () => set(null, 'l')), B('↔', 'Centrée', () => set(null, 'c')), B('⇥', 'À droite du texte', () => set(null, 'r')), B('⏎', 'Dans le texte', () => set(null, 'n')),
      B('✎', 'Texte alternatif', async () => { const v = await dialog('Texte alternatif de l’image', [{ k: 'a', label: 'Description', value: im.alt || '', max: 200 }], 'Enregistrer'); if (v) { im.alt = v.a; changed(); } }), B('✏', 'Annoter l’image (dessiner, flèches, texte)', () => api.annotate && api.annotate(im)), B('🗑', 'Supprimer l’image', () => { im.remove(); imgSel(null); changed(); }));
  }
  /* ----- vidéo / musique (même détection d'image que « Playlist Medias ») ----- */
  async function mediaDlg(first) {
    save(); let th = null, thRaw = '', timer2 = 0, pend = null, thUrl = '';
    return new Promise(res => {
      const url = el('input', { type: 'url', placeholder: 'https://… lien de la vidéo ou de la musique', maxLength: 1000, 'aria-label': 'Lien', value: first || '' }), title = el('input', { maxLength: 200, placeholder: 'Titre (facultatif)', 'aria-label': 'Titre' });
      const info = el('p', { className: 'mut' }), pv = el('div', { className: 'pb-mvp' }); let tOk = true;
      const norm = () => { const h = httpUrl(url.value.trim()); return h && /^https?:/.test(h) ? h : ''; };
      const paint = () => { pv.replaceChildren(th ? el('img', { src: thUrl, alt: '' }) : el('span', { className: 'mut', textContent: 'Aucune image pour l’instant' })); };
      const setTh = async b => { if (thUrl) URL.revokeObjectURL(thUrl); th = b; thUrl = b ? URL.createObjectURL(b) : ''; paint(); };
      const detect = async () => {
        const raw = norm(); if (!raw || typeof vpAutoThumb !== 'function') return; const inf = chatMediaInfo(raw); thRaw = raw; info.textContent = tr('Recherche de l’image…');
        try { const b = await vpAutoThumb(raw, inf); if (raw !== thRaw) return; if (b) { await setTh(b); info.textContent = tr('Image trouvée automatiquement.'); } else { await setTh(null); info.textContent = tr('Aucune image trouvée : capturez-en une dans un onglet, ou choisissez un fichier.'); } } catch { info.textContent = tr('Image introuvable.'); }
      };
      const upd = () => { const raw = norm(), inf = raw ? chatMediaInfo(raw) : null; clearTimeout(timer2); if (raw !== thRaw && th) setTh(null); if (raw) { if (inf && !title.value) title.placeholder = inf.name; timer2 = setTimeout(() => { pend = detect(); }, 600); } info.textContent = !url.value.trim() ? '' : !raw ? tr('Lien invalide : une adresse http(s):// est requise.') : inf ? tr('Fournisseur reconnu : {0}.').replace('{0}', inf.name) + ' ' + tr(inf.kind === 'm' ? 'Musique' : 'Vidéo') : tr('Lien non reconnu comme vidéo ou musique : il sera inséré comme une carte-lien.'); add.disabled = !raw; };
      url.oninput = upd;
      const cap = btn('Capturer une image dans un onglet', 'camera', async () => { if (typeof vpGrabScreen !== 'function' || !vpCanCapture()) return toast('Capture d’onglet indisponible sur cet appareil.'); try { const c = await vpGrabScreen(); const b = await vpCropper(c, 16 / 9); if (b) { thRaw = norm(); await setTh(b); } } catch (e) { toast(e && e.name === 'NotAllowedError' ? 'Capture annulée.' : 'Capture impossible ici.', 5000); } }, 'sm');
      const fileB = btn('Choisir un fichier image', 'image', async () => { const f = (await host.pick.files('image/*', false))[0]; if (!f) return; try { thRaw = norm(); await setTh(await vpMakeThumb(f)); } catch (e) { toast(e.message); } }, 'sm');
      const done = v => { clearTimeout(timer2); ov.remove(); if (thUrl) URL.revokeObjectURL(thUrl); res(v); };
      const add = btn('Insérer', 'plus', async () => {
        const raw = norm(); if (!raw) return; clearTimeout(timer2); if (pend) { try { await pend; } catch { /* sans image */ } }
        const inf = chatMediaInfo(raw), t = title.value.trim() || (inf ? inf.name : new URL(raw).hostname); let thId = '';
        if (th) { try { const a = await host.att.add(new File([th], 'miniature.jpg', { type: th.type || 'image/jpeg' }), 'miniature', null, true); thId = a.id; urls.set(a.id, URL.createObjectURL(th)); } catch (e) { toast(e.message, 5000); } }
        done(1); place('<a class="mvc" href="' + memoEsc((inf && inf.href) || raw) + '" target="_blank" rel="noopener noreferrer" data-t="' + memoEsc(t) + '" data-p="' + memoEsc(inf ? inf.name : new URL(raw).hostname) + '" data-k="' + (inf && inf.kind === 'm' ? 'm' : 'v') + '"' + (thId ? ' data-th="' + thId + '"' : '') + '></a><p><br></p>');
      }, 'pri'); add.disabled = true;
      const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Insérer une vidéo ou une musique') },
        el('h3', { textContent: 'Insérer une vidéo ou une musique' }), el('p', { className: 'mut', textContent: 'Collez le lien : l’image de la vidéo est cherchée automatiquement. Sinon, capturez-la dans un onglet.' }),
        url, title, info, pv, el('div', { className: 'row' }, cap, fileB), el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), add)));
      document.body.append(ov); paint(); url.focus(); if (first) upd();
    });
  }
  /* ----- rechercher / remplacer ----- */
  const fq = el('input', { type: 'search', placeholder: 'Rechercher dans le texte', 'aria-label': 'Rechercher dans le texte', maxLength: 100 }), fr = el('input', { placeholder: 'Remplacer par', 'aria-label': 'Remplacer par', maxLength: 200 }), fcs = el('input', { type: 'checkbox', 'aria-label': 'Respecter la casse' });
  const fnd = back => { if (!fq.value) return; ed.focus(); const f = window.find && window.find(fq.value, fcs.checked, !!back, true, false, false, false); if (!f) toast('Aucun résultat.', 1500); };
  const rep1 = () => { const s = getSelection(); if (s.rangeCount && inEd(s.anchorNode) && (fcs.checked ? s.toString() === fq.value : s.toString().toLowerCase() === fq.value.toLowerCase())) { document.execCommand('insertText', false, fr.value); changed(); } fnd(); };
  const repAll = () => { if (!fq.value) return; let n = 0; const r0 = document.createRange(); r0.selectNodeContents(ed); r0.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r0); while (n < 2000 && window.find(fq.value, fcs.checked, false, false, false, false, false) && inEd(getSelection().anchorNode)) { document.execCommand('insertText', false, fr.value); n++; } toast(tr('{0} remplacement(s).').replace('{0}', n), 2500); changed(); };
  const fbar = el('div', { className: 'pb-find', hidden: true }, fq, fr, el('label', { className: 'row tight' }, fcs, el('span', { textContent: 'Casse' })), T('↑', 'Précédent', () => fnd(true)), T('↓', 'Suivant', () => fnd(false)), T('Remplacer', 'Remplacer', rep1, 'wide'), T('Tout', 'Tout remplacer', repAll, 'wide'), T('✕', 'Fermer', () => findBar(false)));
  fq.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fnd(e.shiftKey); } else if (e.key === 'Escape') findBar(false); };
  function findBar(on) { const v = on === undefined ? fbar.hidden : on; fbar.hidden = !v; if (v) { const s = getSelection(); if (s.rangeCount && !s.isCollapsed && inEd(s.anchorNode) && s.toString().length < 80) fq.value = s.toString(); fq.focus(); fq.select(); } else restore(); }
  /* ----- compteur ----- */
  const cnt = el('span', { className: 'mut pb-cnt' });
  function count() { const t = ed.innerText || ''; const w = (t.match(/[\p{L}\p{N}]+/gu) || []).length; cnt.textContent = tr('{0} mots · {1} caractères').replace('{0}', w).replace('{1}', t.replace(/\s/g, '').length); if (api.stat) api.stat(t, w); }
  const root = el('div', { className: 'pb-edw' }, tools, tblBar, fbar, ibar, ed, el('div', { className: 'pb-foot' }, cnt));
  root.addEventListener('pointerdown', e => { if (!e.target.closest('.pb-w')) for (const p of root.querySelectorAll('.pb-pop')) p.hidden = true; });
  ed.addEventListener('blur', () => { clearTimeout(timer); if (!destroyed && host.onchange) host.onchange(getHtml(), true); });
  Object.assign(api, { ed, root, tools, T, group, place, changed, restore, save, cmd, curNode, inEd, insertImage, urls, imgSel, sync, count, tblOp, fixLists });
  for (const f of MEMO_EXT) { try { f(api); } catch (x) { console.error(x); } }
  ed.lang = typeof LANG !== 'undefined' && LANG && LANG !== 'tet' ? LANG : 'pt';
  setHtml(html0 || '');
  return {
    root, el: ed, getHtml, setHtml, focus: () => ed.focus(), insertFiles, insertImage, wordCount: () => (ed.innerText.match(/[\p{L}\p{N}]+/gu) || []).length,
    flush: () => { clearTimeout(timer); return getHtml(); }, readOnly: v => { ed.contentEditable = v ? 'false' : 'true'; tools.hidden = !!v; },
    destroy() { destroyed = true; clearTimeout(timer); for (const u of urls.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u); urls.clear(); }
  };
}
