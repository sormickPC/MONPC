'use strict';
/* ebooks.js — application intégrée « Bibliothèque eBooks ».
   Vous choisissez, sur vos lecteurs WebDAV déjà connectés, un ou plusieurs dossiers contenant des ebooks ; l'app explore ces
   dossiers (sous-dossiers compris) et affiche une bibliothèque avec couverture, titre et recherche. Formats lus : EPUB et FB2
   (texte, images, table des matières — lecteur intégré ci-dessous), HTML et HTMLZ (page(s) web, archive Calibre — même lecteur),
   CBZ (bande dessinée : pages image), PDF, RTF et texte (délégués au lecteur de documents déjà présent, docs.js). Les formats
   Kindle (MOBI, AZW, AZW3) et les bandes dessinées RAR (CBR) ne sont pas pris en charge (pas de bibliothèque de
   déchiffrement/décompression pour ces formats ici).

   Stockage (aucun serveur) :
   - dossiers choisis + position de lecture de chaque livre : dans le profil chiffré (D.books), donc synchronisés avec vos
     sauvegardes cloud comme le reste du profil (accessibles depuis n'importe quel appareil) ;
   - le contenu exploré (liste des fichiers) et les couvertures : UNIQUEMENT en cache local (IndexedDB de cet appareil, via
     thumbPut/thumbGet de playlist.js), jamais copiés dans le profil ni dans une sauvegarde : rien à synchroniser, l'app relit
     simplement vos dossiers WebDAV sur un nouvel appareil.

   Sécurité : le contenu d'un chapitre EPUB/FB2 (HTML tiré d'un fichier que vous avez vous-même déposé sur votre WebDAV) n'est
   jamais injecté dans la page de l'application. Il est assaini (liste blanche de balises, aucun script, aucun gestionnaire
   d'événement, images converties en images intégrées « data: ») puis affiché dans un cadre isolé (iframe) avec
   sandbox="allow-same-origin" : aucun script ne peut s'y exécuter, et le cadre ne peut naviguer nulle part ; seul le code de
   cette page (jamais le contenu du livre) peut lire sa position de défilement ou intercepter un clic sur un renvoi interne. */

/* ---------- petit utilitaire : empreinte courte et stable d'une chaîne (clé de cache locale, pas de cryptographie nécessaire ici) ---------- */
const bkHash = s => {
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x85ebca6b); }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
};
const bkExtOf = n => { const m = /\.([a-z0-9]+)$/i.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
const BK_EXTS = new Set(['epub', 'fb2', 'cbz', 'pdf', 'txt', 'rtf', 'html', 'htm', 'htmlz']);
const BK_FMT_NAME = { epub: 'EPUB', fb2: 'FB2', cbz: 'CBZ (bande dessinée)', pdf: 'PDF', txt: 'Texte', rtf: 'RTF', html: 'HTML', htm: 'HTML', htmlz: 'HTMLZ (Calibre)' };

/* ---------- dossiers de la bibliothèque ---------- */
const bkDirConn = d => D.conns.find(c => c.id === d.cid) || null;
const bkDirLabel = d => { const c = bkDirConn(d); return (c ? c.name : 'connexion introuvable') + ' · ' + d.path; };
async function bkAddDir() {
  if (!D.conns.length) { toast('Aucun stockage connecté : ouvrez « Stockage cloud » pour en ajouter un.', 6000); return null; }
  if (D.books.dirs.length >= 40) { toast('Limite de 40 dossiers atteinte.', 5000); return null; }
  const r = await dialog('Ajouter un dossier d’ebooks', [{ k: 'c', label: 'Stockage', type: 'select', options: D.conns.map(c => [c.id, c.name]) }], 'Suivant',
    { note: 'Choisissez le lecteur WebDAV, puis le dossier qui contient vos ebooks (ses sous-dossiers seront explorés aussi).' });
  if (!r) return null;
  const c = D.conns.find(x => x.id === r.c); if (!c) return null;
  const p = await pickFolder(c, '/', 'Dossier contenant vos ebooks'); if (p == null) return null;
  if (D.books.dirs.some(d => d.cid === c.id && d.path === p)) { toast('Ce dossier est déjà dans votre bibliothèque.', 4000); return null; }
  const d = { id: uid(), cid: c.id, path: p }; D.books.dirs.push(d); save(); return d;
}
function bkRemoveDir(d) { D.books.dirs = D.books.dirs.filter(x => x.id !== d.id); thumbDel(['bkcache-' + d.id]).catch(() => {}); save(); }

/* ---------- exploration récursive d'un dossier (fichiers reconnus comme ebooks uniquement) ---------- */
const BK_LIM = { maxDirs: 3000, maxFiles: 6000, maxMs: 60000, depth: 10, conc: 5 };
async function bkScanDir(dir, onStat) {
  const c = bkDirConn(dir); if (!c) throw new Error('Connexion introuvable pour ce dossier.');
  const items = []; let dirs = 0, over = false, active = 0; const q = [[dir.path, 0]], t0 = Date.now();
  await new Promise(doneP => {
    const finish = () => {
      active--; if (Date.now() - t0 > BK_LIM.maxMs || dirs > BK_LIM.maxDirs || items.length >= BK_LIM.maxFiles) over = true;
      if (onStat) onStat(dirs, items.length);
      if ((over || !q.length) && active === 0) doneP(); else pump();
    };
    const pump = () => {
      while (!over && active < BK_LIM.conc && q.length) {
        const [path, depth] = q.shift(); active++;
        FS.list(c, path, { view: true }).then(list => {
          dirs++;
          for (const x of list) {
            const n = String(x.name || ''); if (!n || n.startsWith('.')) continue;
            if (x.dir) { if (depth < BK_LIM.depth) q.push([joinP(path, n), depth + 1]); }
            else if (BK_EXTS.has(bkExtOf(n))) items.push({ name: n, path: joinP(path, n), size: x.size || 0, mod: x.mod || 0 });
          }
        }).catch(() => {}).finally(finish);
      }
      if (!active && (over || !q.length)) doneP();
    };
    pump();
  });
  items.sort((a, b) => cmpU(a.name, b.name));
  return { items, partial: over };
}
const bkCacheId = d => 'bkcache-' + d.id;
async function bkLoadCache(d) { try { const b = await thumbGet(bkCacheId(d), 'application/json'); return b ? JSON.parse(await b.text()) : null; } catch { return null; } }
async function bkSaveCache(d, items) { try { await thumbPut(bkCacheId(d), new Blob([JSON.stringify(items)], { type: 'application/json' })); } catch { /* cache facultatif : rien de grave si l'écriture échoue */ } }

/* ---------- résolution de chemin relatif à l'intérieur d'une archive (EPUB/CBZ) ---------- */
const bkResolveRel = (basePath, href) => {
  if (!href) return '';
  const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/') + 1) : '';
  try { return decodeURIComponent(new URL(href, 'http://e/' + baseDir).pathname.slice(1)); } catch { return baseDir + href; }
};

/* ===================== Lecture progressive d'une archive ZIP par plages HTTP (Range) =====================
   Pour un gros EPUB/CBZ/HTMLZ : plutôt que de tout télécharger avant de pouvoir afficher quoi que ce soit (getBlob + ARC.open),
   on ne lit d'abord que la fin du fichier (table centrale ZIP : la liste des fichiers qu'il contient, avec leur position),
   PUIS uniquement les fichiers réellement nécessaires (métadonnées, 1er chapitre…) — chaque chapitre suivant n'étant lui aussi
   lu qu'au moment d'être affiché (déjà le cas : bkRenderXhtml n'appelle findEntry que pour le chapitre demandé). Repli
   automatique et silencieux (exception « norange », jamais montrée telle quelle) sur le téléchargement complet habituel dès
   que ce n'est pas possible : serveur qui ignore les plages HTTP ou ne les expose pas en CORS, ZIP64 (fichiers/archives
   énormes, non géré ici), fichier manifestement corrompu… Dans tous ces cas, le format reste lisible, juste plus lentement. */
const BZ_TAIL = 65600;   // couvre l'enregistrement de fin de ZIP + le commentaire maximal (65 535 octets)
async function bzOpen(entry) {
  if (!entry.c || entry.blob) throw Object.assign(new Error('Fichier local : pas de lecture par plage.'), { code: 'norange' });   // fichier déjà en mémoire (ex. test) : rien à gagner à passer par Range
  const tail = await FS.rangeReq(entry.c, entry.path, 'bytes=-' + BZ_TAIL);
  if (!tail.total) throw Object.assign(new Error('Taille totale inconnue.'), { code: 'norange' });
  const total = tail.total, tailStart = Math.max(0, total - tail.buf.byteLength), dv = new DataView(tail.buf);
  let eocd = -1;
  for (let i = tail.buf.byteLength - 22; i >= 0; i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw Object.assign(new Error('Fin de ZIP introuvable.'), { code: 'norange' });
  const nEntries = dv.getUint16(eocd + 10, true), cdSize = dv.getUint32(eocd + 12, true), cdOff = dv.getUint32(eocd + 16, true);
  if (cdOff === 0xFFFFFFFF || cdSize === 0xFFFFFFFF || nEntries === 0xFFFF) throw Object.assign(new Error('ZIP64 non pris en charge en lecture progressive.'), { code: 'norange' });
  let cdBuf;
  if (cdOff >= tailStart && cdOff + cdSize <= tailStart + tail.buf.byteLength) cdBuf = tail.buf.slice(cdOff - tailStart, cdOff - tailStart + cdSize);
  else { const r = await FS.rangeReq(entry.c, entry.path, 'bytes=' + cdOff + '-' + (cdOff + cdSize - 1)); cdBuf = r.buf; }
  const cdv = new DataView(cdBuf), list = []; let p = 0;
  for (let i = 0; i < nEntries; i++) {
    if (p + 46 > cdBuf.byteLength || cdv.getUint32(p, true) !== 0x02014b50) break;
    const method = cdv.getUint16(p + 10, true), compSize = cdv.getUint32(p + 20, true), uncompSize = cdv.getUint32(p + 24, true),
      nameLen = cdv.getUint16(p + 28, true), extraLen = cdv.getUint16(p + 30, true), commentLen = cdv.getUint16(p + 32, true),
      dirFlag = (cdv.getUint16(p + 38, true) & 0x10) !== 0, lho = cdv.getUint32(p + 42, true);
    if (p + 46 + nameLen > cdBuf.byteLength) break;
    if (compSize === 0xFFFFFFFF || uncompSize === 0xFFFFFFFF || lho === 0xFFFFFFFF) throw Object.assign(new Error('ZIP64 non pris en charge en lecture progressive.'), { code: 'norange' });
    const name = new TextDecoder('utf-8').decode(new Uint8Array(cdBuf, p + 46, nameLen));
    if (!dirFlag && !name.endsWith('/')) list.push({ name, method, compSize, lho });
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (!list.length) throw Object.assign(new Error('Table centrale ZIP vide ou illisible.'), { code: 'norange' });
  const byName = new Map(list.map(x => [x.name, x]));
  const mk = e => ({
    path: e.name,
    async read() {
      const over = 512, end = Math.min(e.lho + 30 + over + e.compSize - 1, total - 1);
      const r = await FS.rangeReq(entry.c, entry.path, 'bytes=' + e.lho + '-' + end);
      const dv2 = new DataView(r.buf);
      if (r.buf.byteLength < 30 || dv2.getUint32(0, true) !== 0x04034b50) throw new Error('En-tête local ZIP invalide.');
      const nameLen2 = dv2.getUint16(26, true), extraLen2 = dv2.getUint16(28, true), start = 30 + nameLen2 + extraLen2;
      if (start + e.compSize > r.buf.byteLength) throw new Error('Fichier ZIP tronqué ou en-tête local inattendu.');
      const compBytes = r.buf.slice(start, start + e.compSize);
      if (e.method === 0) return new Blob([compBytes]);
      if (e.method === 8) { if (typeof DecompressionStream === 'undefined') throw new Error('Décompression non disponible (navigateur trop ancien).'); return new Response(new Blob([compBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); }
      throw new Error('Méthode de compression ZIP non prise en charge (' + e.method + ').');
    }
  });
  return { total, names: list.map(x => x.name), findEntry: p2 => { const e = byName.get(p2) || byName.get(String(p2).replace(/^\//, '')); return e ? mk(e) : null; } };
}

/* ===================== EPUB ===================== */
async function bkEpubParse(entry) {
  let findEntry;
  try { findEntry = (await bzOpen(entry)).findEntry; }
  catch { const blob = await getBlob(entry); const { entries } = await ARC.open(blob, entry.name); const byPath = new Map(entries.filter(x => !x.dir).map(x => [x.path, x])); findEntry = p => byPath.get(p) || byPath.get(String(p).replace(/^\//, '')); }
  const containerE = findEntry('META-INF/container.xml'); if (!containerE) throw new Error('Fichier EPUB invalide (container.xml introuvable).');
  const cdoc = new DOMParser().parseFromString(await (await containerE.read()).text(), 'application/xml');
  if (cdoc.querySelector('parsererror')) throw new Error('Fichier EPUB invalide (container.xml illisible).');
  const rootfile = cdoc.querySelector('rootfile'); const opfPath = rootfile && rootfile.getAttribute('full-path');
  if (!opfPath) throw new Error('Fichier EPUB invalide (rootfile introuvable).');
  const opfE = findEntry(opfPath); if (!opfE) throw new Error('Fichier EPUB invalide (fichier OPF introuvable).');
  const odoc = new DOMParser().parseFromString(await (await opfE.read()).text(), 'application/xml');
  if (odoc.querySelector('parsererror')) throw new Error('Fichier EPUB invalide (fichier OPF illisible).');
  const manifest = new Map();
  odoc.querySelectorAll('manifest > item').forEach(it => { const id = it.getAttribute('id'); if (id) manifest.set(id, { href: bkResolveRel(opfPath, it.getAttribute('href') || ''), mediaType: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' }); });
  const spineEl = odoc.querySelector('spine');
  const spine = [...(spineEl ? spineEl.querySelectorAll('itemref') : [])].map(x => x.getAttribute('idref')).filter(Boolean).map(id => manifest.get(id)).filter(Boolean);
  if (!spine.length) throw new Error('Fichier EPUB invalide (aucun chapitre trouvé dans la liste de lecture).');
  const txt = sel => { const e = odoc.querySelector(sel); return e ? e.textContent.trim() : ''; };
  const title = txt('metadata title, metadata dc\\:title') || entry.name.replace(/\.[^.]+$/, '');
  const author = txt('metadata creator, metadata dc\\:creator');
  let coverHref = '';
  const coverMeta = [...odoc.querySelectorAll('metadata>meta')].find(m => m.getAttribute('name') === 'cover');
  if (coverMeta) { const it = manifest.get(coverMeta.getAttribute('content')); if (it) coverHref = it.href; }
  if (!coverHref) { const it = [...manifest.values()].find(x => /cover-image/.test(x.props)); if (it) coverHref = it.href; }
  if (!coverHref) { const it = [...manifest.values()].find(x => /^image\//.test(x.mediaType) && /cover/i.test(x.href)); if (it) coverHref = it.href; }
  const hrefToChap = href => spine.findIndex(s => s.href === href.split('#')[0]);
  const toc = [];
  try {
    const navItem = [...manifest.values()].find(x => /\bnav\b/.test(x.props));
    const ncxItem = spineEl && spineEl.getAttribute('toc') ? manifest.get(spineEl.getAttribute('toc')) : [...manifest.values()].find(x => /ncx/.test(x.mediaType));
    if (navItem) {
      const navE = findEntry(navItem.href);
      if (navE) {
        const ndoc = new DOMParser().parseFromString(await (await navE.read()).text(), 'text/html');
        const nav = [...ndoc.querySelectorAll('nav')].find(n => /toc/.test(n.getAttribute('epub:type') || n.getAttribute('type') || '')) || ndoc.querySelector('nav');
        if (nav) nav.querySelectorAll('a[href]').forEach(a => { const href = bkResolveRel(navItem.href, a.getAttribute('href')); const idx = hrefToChap(href); if (idx >= 0) toc.push({ label: (a.textContent || '').trim().slice(0, 200) || ('Chapitre ' + (idx + 1)), chap: idx }); });
      }
    } else if (ncxItem) {
      const ncxE = findEntry(ncxItem.href);
      if (ncxE) {
        const ndoc = new DOMParser().parseFromString(await (await ncxE.read()).text(), 'application/xml');
        ndoc.querySelectorAll('navPoint').forEach(np => {
          const lblEl = np.querySelector('navLabel text'), srcEl = np.querySelector('content'), src = srcEl ? srcEl.getAttribute('src') || '' : '';
          const href = bkResolveRel(ncxItem.href, src), idx = hrefToChap(href);
          if (idx >= 0) toc.push({ label: (lblEl ? lblEl.textContent : '').trim().slice(0, 200) || ('Chapitre ' + (idx + 1)), chap: idx });
        });
      }
    }
  } catch { /* table des matières facultative : son absence n'empêche pas la lecture */ }
  return { findEntry, spine, title, author, coverHref, toc };
}
const BK_TAGS = new Set(['P', 'DIV', 'SPAN', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'EM', 'I', 'STRONG', 'B', 'U', 'S', 'STRIKE', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'IMG', 'HR', 'SUP', 'SUB', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'PRE', 'SMALL', 'BIG', 'CENTER', 'FIGURE', 'FIGCAPTION', 'A']);
const BK_RENAME = { FIGURE: 'DIV', FIGCAPTION: 'SMALL' };
/* Retire, AVANT toute analyse XML/HTML, les attributs « gestionnaire d'événement » (onclick, onload…) qu'un fichier mal
   intentionné pourrait contenir : notre analyseur ne les copie de toute façon jamais vers le rendu, mais les retirer ici évite
   aussi que le simple fait de les analyser déclenche une notification (bénigne mais inutile) de la politique de sécurité. */
const bkStripHandlers = s => String(s).replace(/\son\w+\s*=\s*"(?:[^"\\]|\\.)*"/gi, '').replace(/\son\w+\s*=\s*'(?:[^'\\]|\\.)*'/gi, '').replace(/\son\w+\s*=\s*[^\s"'>]+/gi, '');
/* Espace réservé affiché à la place d'une image quand D.books.imgOff est actif (gain de vitesse sur un livre très illustré) :
   un petit bloc cliquable (géré par le onClick du lecteur, via data-bk-img) qui charge l'image à la demande, à l'unité. */
function bkImgPlaceholder(outDoc, path, alt) {
  const e = outDoc.createElement('SPAN'); e.className = 'bk-imgoff'; e.dataset.bkImg = path; e.textContent = '🖼 ' + (alt ? alt.slice(0, 80) + ' — ' : '') + 'afficher l\u2019image';
  return e;
}
async function bkRenderXhtml(chapterHref, parsed, outDoc) {
  const chE = parsed.findEntry(chapterHref); if (!chE) throw new Error('Chapitre introuvable dans le fichier EPUB.');
  const raw = bkStripHandlers(await (await chE.read()).text());
  let src = new DOMParser().parseFromString(raw, 'application/xhtml+xml');
  if (src.querySelector('parsererror')) src = new DOMParser().parseFromString(raw, 'text/html');
  const body = src.querySelector('body') || src.documentElement;
  const walk = async (n, to) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) { to.append(c.textContent); continue; }
      if (c.nodeType !== 1) continue;
      const tag = c.tagName.toUpperCase();
      if (/^(SCRIPT|STYLE|LINK|IFRAME|OBJECT|EMBED|AUDIO|VIDEO|NOSCRIPT|BUTTON|INPUT|FORM|SELECT|TEXTAREA)$/.test(tag)) continue;
      if (tag === 'IMAGE' && c.namespaceURI === 'http://www.w3.org/2000/svg') {   // <svg><image/></svg> : page de couverture de nombreux EPUB (Gutenberg…)
        const href = c.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || c.getAttribute('xlink:href') || c.getAttribute('href');
        if (href) {
          const p = bkResolveRel(chapterHref, href);
          if (p) { if (D.books.imgOff) to.append(bkImgPlaceholder(outDoc, p, '')); else { const fe = parsed.findEntry(p); if (fe) { try { const b = await fe.read(); if (b.size < 6e6) { const e = outDoc.createElement('IMG'); e.src = await blobDataUrl(b); to.append(e); } } catch { /* image illisible : ignorée */ } } } }
        }
        continue;
      }
      if (!BK_TAGS.has(tag)) { await walk(c, to); continue; }
      const e = outDoc.createElement(BK_RENAME[tag] || tag);
      const oid = c.getAttribute && c.getAttribute('id'); if (oid && /^[\w-]{1,80}$/.test(oid)) e.id = 'bk-' + oid;
      if (tag === 'IMG') {
        const src2 = c.getAttribute('src'); const alt = c.getAttribute('alt');
        const p = src2 ? bkResolveRel(chapterHref, src2) : '';
        if (p && D.books.imgOff) { const ph = bkImgPlaceholder(outDoc, p, alt); if (e.id) ph.id = e.id; to.append(ph); continue; }
        if (p) { const fe = parsed.findEntry(p); if (fe) { try { const b = await fe.read(); if (b.size < 6e6) e.src = await blobDataUrl(b); } catch { /* image illisible : ignorée */ } } }
        if (alt) e.alt = alt.slice(0, 300);
      } else if (tag === 'A') {
        const href = (c.getAttribute('href') || '').trim();
        if (/^https?:\/\//i.test(href)) { const h = httpUrl(href); if (h) e.dataset.bkExt = h; }
        else if (href && !/^(mailto|javascript):/i.test(href)) { const p = bkResolveRel(chapterHref, href.split('#')[0]); if (p) e.dataset.bkHref = p; const frag = href.split('#')[1]; if (frag && /^[\w-]{1,80}$/.test(frag)) e.dataset.bkFrag = frag; }
      }
      await walk(c, e); to.append(e);
    }
  };
  const root = outDoc.createDocumentFragment(); await walk(body, root); return root;
}
/* Charge à la demande une image désactivée par D.books.imgOff (clic sur l'espace réservé) : s'appuie sur findEntry,
   déjà rétabli en repli sur l'archive complète si la lecture progressive par plages n'a pas fonctionné pour ce livre. */
const bkLoadImageViaFindEntry = parsed => async p => { const fe = parsed.findEntry(p); if (!fe) throw new Error('Image introuvable.'); return blobDataUrl(await fe.read()); };
function bkEpubBook(parsed, entry) {
  return {
    kind: 'epub', title: parsed.title, author: parsed.author, chapterCount: parsed.spine.length,
    toc: parsed.toc, key: entry.c.id + '|' + entry.path,
    chapterLabel: i => (parsed.toc.find(t => t.chap === i) || {}).label || ('Chapitre ' + (i + 1)),
    render: (i, outDoc) => bkRenderXhtml(parsed.spine[i].href, parsed, outDoc),
    linkTarget: href => parsed.spine.findIndex(s => s.href === href),
    loadImage: bkLoadImageViaFindEntry(parsed)
  };
}
async function bkEpubCover(entry) {
  const parsed = await bkEpubParse(entry); if (!parsed.coverHref) return null;
  const fe = parsed.findEntry(parsed.coverHref); return fe ? fe.read() : null;
}

/* ===================== HTML (fichier seul) et HTMLZ (archive Calibre) ===================== */
const bkDocTitle = raw => { const d = new DOMParser().parseFromString(raw, 'text/html'); const t = d.querySelector('title'); return t ? t.textContent.trim() : ''; };
async function bkHtmlParse(entry) {
  const blob = await getBlob(entry); if (blob.size > 50e6) throw new Error('Fichier HTML trop volumineux (50 Mo maximum).');
  const text = await blob.text();
  const self = { path: 'doc.html', read: () => Promise.resolve(blob) };
  const findEntry = p => (p === 'doc.html' ? self : null);
  const title = bkDocTitle(bkStripHandlers(text)) || entry.name.replace(/\.[^.]+$/, '');
  return { findEntry, path: 'doc.html', title, author: '' };
}
function bkHtmlBook(parsed, entry) {
  return {
    kind: 'html', title: parsed.title, author: parsed.author, chapterCount: 1, toc: [], key: entry.c.id + '|' + entry.path,
    chapterLabel: () => parsed.title, render: (i, outDoc) => bkRenderXhtml(parsed.path, parsed, outDoc), linkTarget: () => -1,
    loadImage: bkLoadImageViaFindEntry(parsed)
  };
}
async function bkHtmlzParse(entry) {
  let findEntry, names;
  try { const bz = await bzOpen(entry); findEntry = bz.findEntry; names = bz.names; }
  catch { const blob = await getBlob(entry); const { entries } = await ARC.open(blob, entry.name); const byPath = new Map(entries.filter(x => !x.dir).map(x => [x.path, x])); findEntry = p => byPath.get(p) || byPath.get(String(p).replace(/^\//, '')); names = [...byPath.keys()]; }
  const idx = findEntry('index.html') || findEntry('index.xhtml') || (() => { const n = names.find(x => /\.x?html?$/i.test(x)); return n ? findEntry(n) : null; })();
  if (!idx) throw new Error('Fichier HTMLZ invalide (page principale introuvable).');
  let title = '', author = '';
  const metaE = findEntry('metadata.opf');
  if (metaE) { try { const mdoc = new DOMParser().parseFromString(await (await metaE.read()).text(), 'application/xml'); const t = mdoc.querySelector('title'), a = mdoc.querySelector('creator'); title = t ? t.textContent.trim() : ''; author = a ? a.textContent.trim() : ''; } catch { /* métadonnées facultatives */ } }
  if (!title) title = bkDocTitle(bkStripHandlers(await (await idx.read()).text())) || entry.name.replace(/\.[^.]+$/, '');
  return { findEntry, path: idx.path, title, author };
}
function bkHtmlzBook(parsed, entry) {
  return {
    kind: 'htmlz', title: parsed.title, author: parsed.author, chapterCount: 1, toc: [], key: entry.c.id + '|' + entry.path,
    chapterLabel: () => parsed.title, render: (i, outDoc) => bkRenderXhtml(parsed.path, parsed, outDoc), linkTarget: () => -1,
    loadImage: bkLoadImageViaFindEntry(parsed)
  };
}

/* ===================== FB2 ===================== */
const FB2_MAP = { p: 'P', emphasis: 'EM', strong: 'STRONG', strikethrough: 'S', sub: 'SUB', sup: 'SUP', title: 'H2', subtitle: 'H3', 'empty-line': 'BR', cite: 'BLOCKQUOTE', v: 'DIV', 'text-author': 'SMALL', date: 'SMALL', stanza: 'DIV', poem: 'DIV', section: 'DIV', annotation: 'DIV', epigraph: 'DIV', code: 'PRE' };
function fb2Walk(n, outDoc, bin) {
  const frag = outDoc.createDocumentFragment();
  for (const c of [...n.childNodes]) {
    if (c.nodeType === 3) { frag.append(c.textContent); continue; }
    if (c.nodeType !== 1) continue;
    const tag = (c.localName || c.tagName || '').toLowerCase();
    if (tag === 'image') {
      const href = (c.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || c.getAttribute('l:href') || c.getAttribute('xlink:href') || c.getAttribute('href') || '').replace(/^#/, '');
      if (href && bin.has(href)) { if (D.books.imgOff) frag.append(bkImgPlaceholder(outDoc, href, '')); else { const img = outDoc.createElement('IMG'); img.src = bin.get(href); frag.append(img); } }
      continue;
    }
    const oid = c.getAttribute && c.getAttribute('id');
    if (tag === 'a') { const node = fb2Walk(c, outDoc, bin); frag.append(node); continue; }   // renvoi de note : texte gardé, lien ignoré
    const htag = FB2_MAP[tag];
    if (!htag) { frag.append(fb2Walk(c, outDoc, bin)); continue; }
    const e = outDoc.createElement(htag); if (oid && /^[\w-]{1,80}$/.test(oid)) e.id = 'bk-' + oid;
    e.append(fb2Walk(c, outDoc, bin)); frag.append(e);
  }
  return frag;
}
async function bkFb2Parse(entry) {
  const blob = await getBlob(entry); if (blob.size > 150e6) throw new Error('Fichier FB2 trop volumineux (150 Mo maximum).');
  const text = bkStripHandlers(await blob.text()), doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Fichier FB2 invalide (XML illisible).');
  const bin = new Map();
  doc.querySelectorAll('binary').forEach(b => { const id = b.getAttribute('id'); const ct = b.getAttribute('content-type') || 'image/jpeg'; if (id) bin.set(id, 'data:' + ct + ';base64,' + (b.textContent || '').replace(/\s+/g, '')); });
  const bodies = [...doc.querySelectorAll('body')], body = bodies.find(b => !b.getAttribute('name')) || bodies[0];
  if (!body) throw new Error('Fichier FB2 invalide (aucun contenu trouvé).');
  let sections = [...body.children].filter(c => (c.localName || c.tagName || '').toLowerCase() === 'section');
  if (!sections.length) sections = [body];
  const ti = doc.querySelector('description title-info');
  const title = (ti && ti.querySelector('book-title') ? ti.querySelector('book-title').textContent : '').trim() || entry.name.replace(/\.[^.]+$/, '');
  const author = ti ? [...ti.querySelectorAll('author')].map(a => {
    const f = a.querySelector('first-name'), l = a.querySelector('last-name'); return [f ? f.textContent : '', l ? l.textContent : ''].filter(Boolean).join(' ').trim();
  }).filter(Boolean).join(', ') : '';
  let coverHref = ''; const cov = ti ? ti.querySelector('coverpage image') : null;
  if (cov) coverHref = (cov.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || cov.getAttribute('l:href') || cov.getAttribute('href') || '').replace(/^#/, '');
  const chapLabel = s => { const t = s.querySelector(':scope>title'); return t ? (t.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 200) : ''; };
  return { sections, bin, title, author, coverHref };
}
function bkFb2Book(parsed, entry) {
  return {
    kind: 'fb2', title: parsed.title, author: parsed.author, chapterCount: parsed.sections.length,
    toc: parsed.sections.map((s, i) => ({ label: (s.querySelector(':scope>title') ? s.querySelector(':scope>title').textContent.trim().replace(/\s+/g, ' ').slice(0, 200) : '') || ('Chapitre ' + (i + 1)), chap: i })),
    key: entry.c.id + '|' + entry.path,
    chapterLabel: i => ((parsed.sections[i] && parsed.sections[i].querySelector(':scope>title')) ? parsed.sections[i].querySelector(':scope>title').textContent.trim().slice(0, 200) : '') || ('Chapitre ' + (i + 1)),
    render: (i, outDoc) => Promise.resolve(fb2Walk(parsed.sections[i], outDoc, parsed.bin)),
    linkTarget: () => -1,
    loadImage: async href => { const b = parsed.bin.get(href); if (!b) throw new Error('Image introuvable.'); return b; }
  };
}
async function bkFb2Cover(entry) {
  const parsed = await bkFb2Parse(entry); if (!parsed.coverHref) return null;
  const d = parsed.bin.get(parsed.coverHref); if (!d) return null;
  const r = await fetch(d); return r.blob();
}

/* ===================== CBZ (bande dessinée) ===================== */
const BK_IMG_RE = /\.(jpe?g|png|gif|webp)$/i;
async function bkCbzParse(entry) {
  let pages;
  try { const bz = await bzOpen(entry); pages = bz.names.filter(n => BK_IMG_RE.test(n)).sort(cmpU).map(n => bz.findEntry(n)); }
  catch { const blob = await getBlob(entry); const { entries } = await ARC.open(blob, entry.name); pages = entries.filter(x => !x.dir && BK_IMG_RE.test(x.path)).sort((a, b) => cmpU(a.path, b.path)); }
  if (!pages.length) throw new Error('Aucune image trouvée dans ce fichier CBZ.');
  return pages;
}
async function bkCbzCover(entry) { const pages = await bkCbzParse(entry); return pages[0].read(); }

/* ===================== Lecteur : texte (EPUB / FB2) ===================== */
const BK_SIZES = ['15px', '17px', '19.5px', '23px'];
const BKR = { w: null };
function bkPosGet(key) { return D.books.pos[bkHash(key)] || null; }
function bkPosSet(key, a, b) { D.books.pos[bkHash(key)] = { a, b, t: Date.now() }; save(); }
/* Marque-pages : plusieurs par livre, conservés dans un tableau (D.books.bm[clef] = [{id,a,b,t,lbl}, …]). */
function bkBmList(key) { const a = D.books.bm[bkHash(key)]; return Array.isArray(a) ? a : []; }
function bkBmAdd(key, a, b, lbl) {
  const h = bkHash(key), arr = Array.isArray(D.books.bm[h]) ? D.books.bm[h] : (D.books.bm[h] = []);
  arr.push({ id: uid(), a, b, t: Date.now(), lbl: String(lbl || '').slice(0, 200) });
  if (arr.length > 50) arr.splice(0, arr.length - 50);   // sécurité : jamais plus de 50 marque-pages par livre
  save();
}
function bkBmRemove(key, id) { const arr = D.books.bm[bkHash(key)]; if (!Array.isArray(arr)) return; const i = arr.findIndex(e => e.id === id); if (i >= 0) { arr.splice(i, 1); save(); } }
/* Petit menu générique de marque-pages (même esprit que ctxMenu dans app.js, mais avec un bouton « supprimer » sur chaque
   ligne), ouvert depuis le bouton unique « Marque-pages » de la barre d'un lecteur : liste les marque-pages enregistrés,
   avec une ligne pour en poser un nouveau. Réutilisé tel quel par le Lecteur de documents (docs.js, chargé avant ce
   fichier mais qui n'appelle cette fonction qu'au clic, bien après le chargement complet de la page). */
function bmMenu(anchor, getList, addLabel, onAdd, onJump, onDel) {
  document.querySelectorAll('.ctx').forEach(m => m.remove());
  const body = el('div', { className: 'col' });
  const addBtn = el('button', { type: 'button', role: 'menuitem' }, ico('plus', 16), el('span', { textContent: addLabel }));
  const m = el('div', { className: 'ctx', role: 'menu' }, addBtn, el('hr'), body);
  const rebuild = () => {
    const list = getList();
    body.replaceChildren(...(list.length ? list.map(b => el('div', { className: 'row tight ctx-row' },
      el('button', { type: 'button', role: 'menuitem', onclick: () => { close(); onJump(b); } }, ico('search', 16), el('span', { textContent: b.lbl || 'Marque-page', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' })),
      el('button', { type: 'button', className: 'ctx-del', title: 'Supprimer ce marque-page', onclick: () => { onDel(b.id); rebuild(); } }, ico('trash', 16))
    )) : [el('p', { className: 'mut', style: 'padding:6px 10px;margin:0', textContent: 'Aucun marque-page pour le moment.' })]));
  };
  addBtn.onclick = () => { onAdd(); rebuild(); };
  rebuild();
  const away = e => { if (!m.contains(e.target)) close(); }, key = e => { if (e.key === 'Escape') close(); };
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(r.left, innerWidth - m.offsetWidth - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 70)) + 'px';
  addEventListener('pointerdown', away, true); addEventListener('keydown', key, true);
}
function bkReaderWin(book) {
  if (BKR.w && BKR.w.isConnected) BKR.w.close();
  let idx = 0, tok = 0, stok = 0;
  const frame = el('iframe', { className: 'bk-frame', sandbox: 'allow-same-origin', title: book.title });
  const chapLbl = el('small', { className: 'mut', style: 'min-width:9em;text-align:center' });
  const tocSel = el('select', { 'aria-label': 'Table des matières' }); tocSel.hidden = !book.toc.length;
  if (book.toc.length) opts(tocSel, book.toc.map(t => [String(t.chap), t.label]));
  const sizeSel = el('select', { 'aria-label': 'Taille du texte' }); opts(sizeSel, BK_SIZES.map((_, i) => [String(i), ['Petit', 'Normal', 'Grand', 'Très grand'][i]])); sizeSel.value = String(Math.min(3, Math.max(0, D.books.fsize || 1)));
  const applyStyle = () => { const doc = frame.contentDocument; if (!doc) return; let st = doc.getElementById('bk-style'); if (!st) { st = doc.createElement('style'); st.id = 'bk-style'; doc.head.append(st); } st.textContent = 'body{font:' + BK_SIZES[+sizeSel.value] + '/1.6 Georgia,"Times New Roman",serif;background:#fff;color:#111;max-width:720px;margin:0 auto;padding:28px 32px;overflow-wrap:anywhere}img{max-width:100%;height:auto}a[data-bk-href],a[data-bk-ext],a[data-bk-frag]{color:#2b6fe0;text-decoration:underline;cursor:pointer}h1,h2,h3{line-height:1.25}.bk-imgoff{display:inline-block;margin:4px 0;padding:6px 10px;border:1px dashed #999;border-radius:8px;color:#2b6fe0;cursor:pointer;font-size:.9em;background:#f4f6fa}.bk-imgoff:hover{background:#e8eef7}'; };
  sizeSel.onchange = () => { D.books.fsize = +sizeSel.value; save(); applyStyle(); };
  const savePos = () => { try { const doc = frame.contentDocument, h = doc.documentElement.scrollHeight - frame.clientHeight; bkPosSet(book.key, idx, h > 0 ? Math.max(0, Math.min(1, frame.contentWindow.scrollY / h)) : 0); } catch { /* position non enregistrée */ } };
  let pt = 0; const schedSave = () => { clearTimeout(pt); pt = setTimeout(savePos, 600); };
  const onClick = e => {
    const ph = e.target.closest('.bk-imgoff');
    if (ph) { e.preventDefault(); if (!book.loadImage || ph.dataset.bkLoading) return; ph.dataset.bkLoading = '1'; const prev = ph.textContent; ph.textContent = '⏳ chargement…';
      book.loadImage(ph.dataset.bkImg).then(src => { const img = frame.contentDocument.createElement('IMG'); img.src = src; if (ph.id) img.id = ph.id; ph.replaceWith(img); })
        .catch(() => { ph.textContent = prev; delete ph.dataset.bkLoading; toast('Image illisible.', 3000); });
      return;
    }
    const a = e.target.closest('A'); if (!a) return; e.preventDefault();
    if (a.dataset.bkExt) return openTab(a.dataset.bkExt);
    if (a.dataset.bkHref) { const i = book.linkTarget(a.dataset.bkHref); if (i >= 0) return goChap(i, a.dataset.bkFrag); }
    if (a.dataset.bkFrag) { const t = frame.contentDocument.getElementById('bk-' + a.dataset.bkFrag); if (t) t.scrollIntoView(); }
  };
  const goChap = async (n, frag, scrollFrac) => {
    idx = Math.max(0, Math.min(book.chapterCount - 1, n)); const my = ++tok;
    chapLbl.textContent = (idx + 1) + ' / ' + book.chapterCount; if (book.toc.length) tocSel.value = String((book.toc.filter(t => t.chap <= idx).slice(-1)[0] || book.toc[0]).chap);
    const doc = frame.contentDocument; doc.open(); doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>'); doc.close();
    try {
      const node = await book.render(idx, doc); if (my !== tok) return;
      doc.body.replaceChildren(node); applyStyle(); doc.addEventListener('click', onClick);
      if (frag) { const t = doc.getElementById('bk-' + frag); if (t) t.scrollIntoView(); }
      else if (scrollFrac != null) { const h = doc.documentElement.scrollHeight - frame.clientHeight; if (h > 0) frame.contentWindow.scrollTo(0, scrollFrac * h); }
      else { const p = bkPosGet(book.key); if (p && p.a === idx && p.b) { const h = doc.documentElement.scrollHeight - frame.clientHeight; if (h > 0) frame.contentWindow.scrollTo(0, p.b * h); } }
      frame.contentWindow.addEventListener('scroll', schedSave, { passive: true });
    } catch (e) { if (my === tok) { doc.body.replaceChildren(); const p = doc.createElement('p'); p.textContent = 'Erreur de lecture : ' + (e.message || e); doc.body.append(p); } }
    bkPosSet(book.key, idx, 0);
  };
  const bmBtn = btn('', 'bookmark', () => bmMenu(bmBtn, () => bkBmList(book.key).slice().sort((x, y) => x.a - y.a),
    'Poser un marque-page ici',
    () => {
      let frac = 0; try { const doc = frame.contentDocument, h = doc.documentElement.scrollHeight - frame.clientHeight; frac = h > 0 ? Math.max(0, Math.min(1, frame.contentWindow.scrollY / h)) : 0; } catch { /* position non lisible */ }
      const n = bkBmList(book.key).length + 1;   // numérotation « Marque 1 », « Marque 2 », … pour les distinguer même si plusieurs sont posés dans le même chapitre
      bkBmAdd(book.key, idx, frac, 'Marque ' + n + ' — ' + book.chapterLabel(idx)); toast('Marque-page posé.', 2500);
    },
    b => goChap(b.a, null, b.b),
    id => bkBmRemove(book.key, id)
  ), '', 'Marque-pages');
  const imgBtn = btn('', 'image', () => {
    D.books.imgOff = !D.books.imgOff; save(); imgBtn.classList.toggle('on', D.books.imgOff);
    const lbl = D.books.imgOff ? 'Images désactivées (cliquer pour les réactiver)' : 'Désactiver les images (gain de vitesse)';
    imgBtn.title = lbl; imgBtn.setAttribute('aria-label', lbl); goChap(idx);
  }, '', D.books.imgOff ? 'Images désactivées (cliquer pour les réactiver)' : 'Désactiver les images (gain de vitesse)');
  imgBtn.classList.toggle('on', D.books.imgOff);
  const bar = el('div', { className: 'row tight vwbar' },
    btn('', 'prev', () => goChap(idx - 1), '', 'Chapitre précédent'), chapLbl, btn('', 'next', () => goChap(idx + 1), '', 'Chapitre suivant'),
    tocSel, el('span', { className: 'mut', textContent: 'Texte :' }), sizeSel, imgBtn, bmBtn, el('span', { className: 'grow' }));
  tocSel.onchange = () => goChap(+tocSel.value);
  const titleEl = el('b', { className: 'grow', nt: 1, textContent: book.title + (book.author ? ' — ' + book.author : '') });
  BKR.w = win(book.title, 'book', [pin(el('div', { className: 'row' }, titleEl)), bar, frame], { w: 820, h: 680, cls: 'bkw', onclose: () => { tok++; savePos(); } });
  const first = bkPosGet(book.key); goChap(first ? first.a : 0);
}

/* ===================== Lecteur : bande dessinée (CBZ) ===================== */
function bkComicWin(pages, title, key) {
  if (BKR.w && BKR.w.isConnected) BKR.w.close();
  let idx = 0, url = null, tok = 0;
  const img = el('img', { className: 'bk-page', alt: '' }), lbl = el('small', { className: 'mut', style: 'min-width:7em;text-align:center' });
  const stage = el('div', { className: 'bk-stage' }, img);
  const show = async n => {
    idx = Math.max(0, Math.min(pages.length - 1, n)); const my = ++tok;
    lbl.textContent = (idx + 1) + ' / ' + pages.length; bkPosSet(key, idx, 0);
    try { const b = await pages[idx].read(); if (my !== tok) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); img.src = url; } catch { toast('Page illisible.', 4000); }
  };
  const bmBtn = btn('', 'bookmark', () => bmMenu(bmBtn, () => bkBmList(key).slice().sort((x, y) => x.a - y.a),
    'Poser un marque-page ici',
    () => { bkBmAdd(key, idx, 0, 'Page ' + (idx + 1)); toast('Marque-page posé.', 2500); },
    b => show(b.a),
    id => bkBmRemove(key, id)
  ), '', 'Marque-pages');
  const bar = el('div', { className: 'row tight vwbar' }, btn('', 'prev', () => show(idx - 1), '', 'Page précédente'), lbl, btn('', 'next', () => show(idx + 1), '', 'Page suivante'), bmBtn, el('span', { className: 'grow' }));
  stage.tabIndex = 0; stage.onkeydown = e => { if (e.key === 'ArrowLeft') show(idx - 1); else if (e.key === 'ArrowRight') show(idx + 1); };
  BKR.w = win(title, 'image', [bar, stage], { w: 760, h: 700, cls: 'bkw', onclose: () => { tok++; if (url) URL.revokeObjectURL(url); } });
  const first = bkPosGet(key); show(first ? first.a : 0);
}

/* ===================== Ouverture d'un livre selon son format ===================== */
async function bkOpen(it) {
  const c = bkDirConn(it.dir); if (!c) return toast('Connexion introuvable pour ce dossier : ouvrez « Mes dossiers » pour le retirer ou le remplacer.', 7000);
  const entry = { name: it.name, c, path: it.path }, e = bkExtOf(it.name);
  if (e === 'pdf' || e === 'txt' || e === 'rtf') return docWin([entry], 0);
  const prog = toast('Chargement de ' + it.name + '…', 0);
  try {
    if (e === 'epub') { const parsed = await bkEpubParse(entry); prog.close(); bkReaderWin(bkEpubBook(parsed, entry)); }
    else if (e === 'fb2') { const parsed = await bkFb2Parse(entry); prog.close(); bkReaderWin(bkFb2Book(parsed, entry)); }
    else if (e === 'cbz') { const pages = await bkCbzParse(entry); prog.close(); bkComicWin(pages, it.name, entry.c.id + '|' + entry.path); }
    else if (e === 'html' || e === 'htm') { const parsed = await bkHtmlParse(entry); prog.close(); bkReaderWin(bkHtmlBook(parsed, entry)); }
    else if (e === 'htmlz') { const parsed = await bkHtmlzParse(entry); prog.close(); bkReaderWin(bkHtmlzBook(parsed, entry)); }
    else { prog.close(); toast('Format non pris en charge.'); }
  } catch (err) { prog.close(); toast(err.message || 'Lecture impossible.', 7000); }
}

/* ---------- couverture (grille), mise en cache locale (IndexedDB, jamais synchronisée) ---------- */
const bkCoverId = it => 'bkcov-' + bkHash(it.dir.id + '|' + it.path);
async function bkGetCover(it) {
  const cached = await thumbGet(bkCoverId(it)).catch(() => null); if (cached) return cached;
  const c = bkDirConn(it.dir); if (!c) return null;
  const entry = { name: it.name, c, path: it.path }, e = bkExtOf(it.name);
  let blob = null;
  try { if (e === 'epub') blob = await bkEpubCover(entry); else if (e === 'fb2') blob = await bkFb2Cover(entry); else if (e === 'cbz') blob = await bkCbzCover(entry); } catch { blob = null; }
  if (!blob) return null;
  let thumb; try { thumb = await vpMakeThumb(blob); } catch { thumb = blob; }
  thumbPut(bkCoverId(it), thumb).catch(() => {}); return thumb;
}

/* ===================== Fenêtre « Bibliothèque eBooks » ===================== */
const BKW = { w: null, urls: [] };
function booksWin() {
  if (BKW.w && BKW.w.isConnected) { BKW.w.hidden = false; BKW.w.style.zIndex = ++Z; return; }
  let all = [], view = [], shown = 48, rtok = 0, scanning = false;
  const q = el('input', { type: 'search', placeholder: 'Rechercher un livre (titre de fichier)…', maxLength: 100, className: 'grow', 'aria-label': 'Rechercher un livre' });
  const fmtSel = el('select', { 'aria-label': 'Format' }); opts(fmtSel, [['', 'Tous les formats'], ['epub', 'EPUB'], ['fb2', 'FB2'], ['cbz', 'CBZ'], ['pdf', 'PDF'], ['txt', 'Texte'], ['rtf', 'RTF'], ['html', 'HTML'], ['htmlz', 'HTMLZ']]);
  const dirsBar = el('div', { className: 'row tight wrap' }), stat = el('small', { className: 'mut' }), grid = el('div', { className: 'vpgrid' }), moreB = btn('Afficher plus', 'down', () => more(), ''); moreB.hidden = true;
  const refreshB = btn('Actualiser', 'refresh', () => scanAll(true), '', 'Relire vos dossiers WebDAV (les nouveaux fichiers ajoutés depuis la dernière fois)');
  const io = new IntersectionObserver(es => { for (const en of es) if (en.isIntersecting) { io.unobserve(en.target); en.target.bkLoad && en.target.bkLoad(); } }, { rootMargin: '200px' });
  const revoke = () => { BKW.urls.forEach(u => URL.revokeObjectURL(u)); BKW.urls = []; };
  const drawDirs = () => {
    dirsBar.replaceChildren(...D.books.dirs.map(d => el('span', { className: 'chip bk-dirchip' }, el('span', { nt: 1, textContent: bkDirLabel(d) }),
      btn('', 'x', async () => { if (await confirmBox('Retirer le dossier « ' + bkDirLabel(d) + ' » de la bibliothèque ? Vos fichiers ne sont pas touchés sur le cloud.', 'Retirer', true)) { bkRemoveDir(d); drawDirs(); compute(); } }, '', 'Retirer ce dossier'))),
      btn('Ajouter un dossier…', 'plus', async () => { const d = await bkAddDir(); if (d) { drawDirs(); scanOne(d, true); } }, '', 'Choisir un dossier WebDAV contenant des ebooks'));
  };
  const compute = () => {
    const w = vpNorm(q.value).split(/\s+/).filter(Boolean), f = fmtSel.value, fam = e => (e === 'htm' ? 'html' : e);
    view = all.filter(it => (!f || fam(bkExtOf(it.name)) === f) && w.every(s => vpNorm(it.name).includes(s)));
    view.sort((a, b) => cmpU(a.name, b.name));
  };
  const card = it => {
    const box = el('div', { className: 'vpimg' }), e = bkExtOf(it.name), my = rtok;
    const ph = () => box.replaceChildren(el('span', { className: 'vpph', style: 'background:linear-gradient(145deg,hsl(' + hue(it.name) + ' 55% 38%),hsl(' + ((hue(it.name) + 50) % 360) + ' 55% 24%))' }, ico('book', 34)));
    ph();
    const c = el('div', { className: 'vpcard' },
      el('button', { type: 'button', className: 'vpopen', title: 'Ouvrir « ' + it.name + ' »', 'aria-label': 'Ouvrir « ' + it.name + ' »', onclick: () => bkOpen(it) }, box),
      el('div', { className: 'vpbody' }, el('b', { className: 'vpt', title: it.name, nt: 1, textContent: it.name }),
        el('div', { className: 'row tight' }, el('span', { className: 'chip', textContent: BK_FMT_NAME[e] || e.toUpperCase() }), el('small', { className: 'mut', nt: 1, textContent: bkDirLabel(it.dir) }))));
    c.bkLoad = () => { if (my !== rtok) return; bkGetCover(it).then(b => { if (my !== rtok) return; if (!b) return; const u = URL.createObjectURL(b); BKW.urls.push(u); box.replaceChildren(el('img', { src: u, alt: '', loading: 'lazy' })); }).catch(() => {}); };
    io.observe(c); return c;
  };
  const more = () => { const a = Math.min(shown, view.length), b = Math.min(shown + 48, view.length); shown = b; grid.append(...view.slice(a, b).map(card)); moreB.hidden = shown >= view.length; moreB.lastChild.textContent = tr('Afficher plus') + ' (' + (view.length - shown) + ')'; };
  const render = () => {
    rtok++; revoke(); io.disconnect(); compute(); shown = Math.min(48, view.length);
    stat.textContent = tr('{0} livre(s)').replace('{0}', all.length) + (view.length !== all.length ? ' · ' + tr('{0} trouvé(s)').replace('{0}', view.length) : '') + (scanning ? ' · ' + tr('exploration en cours…') : '');
    grid.replaceChildren(...(view.length ? view.slice(0, shown).map(card) : [el('p', { className: 'mut vpempty', textContent: D.books.dirs.length ? (scanning ? 'Exploration de vos dossiers…' : 'Aucun livre trouvé dans les dossiers choisis (formats lus : EPUB, FB2, CBZ, PDF, texte).') : 'Ajoutez un dossier WebDAV contenant vos ebooks pour commencer.' })]));
    moreB.hidden = shown >= view.length; moreB.lastChild.textContent = tr('Afficher plus') + ' (' + (view.length - shown) + ')';
  };
  const mergeIn = (dir, items) => { all = all.filter(x => x.dir.id !== dir.id); for (const x of items) all.push({ dir, name: x.name, path: x.path, size: x.size }); render(); };
  const scanOne = async (dir, force) => {
    if (!force) { const cached = await bkLoadCache(dir); if (cached) mergeIn(dir, cached); }
    scanning = true; render();
    try { const r = await bkScanDir(dir); mergeIn(dir, r.items); bkSaveCache(dir, r.items); if (r.partial) toast('Exploration de « ' + bkDirLabel(dir) + ' » incomplète (trop de fichiers ou de temps) : relancez « Actualiser » si besoin.', 7000); }
    catch (e) { toast('« ' + bkDirLabel(dir) + ' » : ' + e.message, 7000); }
  };
  const scanAll = async force => { scanning = true; render(); for (const d of D.books.dirs) await scanOne(d, force); scanning = false; render(); };
  let qt = 0; q.oninput = () => { clearTimeout(qt); qt = setTimeout(render, 120); }; fmtSel.onchange = render;
  BKW.w = win('Bibliothèque eBooks', 'book', [
    pin(el('div', { className: 'col' }, el('small', { className: 'mut', textContent: 'Dossiers explorés (WebDAV, sous-dossiers compris) :' }), dirsBar)),
    pin(el('div', { className: 'row' }, q, fmtSel, refreshB)),
    stat, grid, el('div', { className: 'row center' }, moreB)
  ], { w: 920, h: 660, onclose: () => { rtok++; revoke(); io.disconnect(); BKW.w = null; } });
  drawDirs(); render(); if (D.books.dirs.length) scanAll(false); else scanning = false;
}
