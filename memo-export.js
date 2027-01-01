'use strict';
/* memo-export.js — exports de Pense-Bête vers des formats lisibles par les logiciels Windows courants.
   Tout est produit ici, dans le navigateur, à partir des données déchiffrées : rien ne passe par un serveur.
   - Notes et tâches : Word (.docx), OpenDocument (.odt, LibreOffice), Rich Text (.rtf, WordPad), Page web (.html, images incluses), Texte (.txt), Markdown (.md)
   - Tableaux : CSV (Excel, séparateur « ; », UTF-8 avec BOM) — Calendrier : .ics (Outlook, Calendrier Windows) — Sauvegarde complète : JSON
   - Pièces jointes : fichiers d'origine, sous leur nom. Dépend de export-formats.js (exConvert) et de jszip.min.js. */

const PBX_FMT = [['docx', 'Word (.docx)'], ['odt', 'OpenDocument — LibreOffice (.odt)'], ['rtf', 'Rich Text — WordPad (.rtf)'], ['html', 'Page web (.html, images incluses)'], ['txt', 'Texte brut (.txt)'], ['md', 'Markdown (.md)']];
const pbxName = (s, d) => { const x = String(s || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80); return x || d || 'Sans titre'; };
const pbxDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result)); f.readAsDataURL(b); });
const pbxEsc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pbxIso = d => { const x = new Date(d); return isNaN(x) ? '' : x.toISOString(); };

/* Prépare le HTML d'un élément pour l'export : mode 'html' (images en base64) ou 'text' (images → repère, tableaux → lignes). */
async function pbxBody(it, mode, attLink) {
  const doc = new DOMParser().parseFromString('<body>' + (it.body || '') + '</body>', 'text/html'), root = doc.body, byId = new Map((it.att || []).map(a => [a.id, a]));
  /* éléments enrichis : le code HTML/JavaScript n'est jamais exécuté ni exporté comme page, seulement comme texte source */
  for (const c of [...root.querySelectorAll('pre.pbx')]) { const p = doc.createElement('pre'); p.textContent = '[' + tr('Bloc HTML / JavaScript') + ']\n' + (c.getAttribute('data-code') || ''); c.replaceWith(p); }
  for (const c of [...root.querySelectorAll('.pbm')]) { const tex = c.getAttribute('data-tex') || '', blk = c.tagName === 'DIV', n = doc.createElement(blk ? 'p' : 'span'); if (mode === 'html' && typeof memoTexToMathML === 'function') { const t = doc.createElement('div'); t.innerHTML = memoTexToMathML(tex, blk).outerHTML; n.append(...t.childNodes); } else n.textContent = '$' + tex + '$'; c.replaceWith(n); }
  for (const c of [...root.querySelectorAll('.pbd')]) { const src = c.getAttribute('data-src') || ''; if (mode === 'html' && typeof memoDiagram === 'function') { const t = doc.createElement('div'); try { t.innerHTML = memoDiagram(src).outerHTML; } catch { t.textContent = src; } c.replaceWith(t); } else { const p = doc.createElement('pre'); p.textContent = '[' + tr('Diagramme') + ']\n' + src; c.replaceWith(p); } }
  for (const c of [...root.querySelectorAll('.pbe')]) { const p = doc.createElement('p'), u = c.getAttribute('data-url') || ''; if (mode === 'html') { const a = doc.createElement('a'); a.href = u; a.textContent = '🌐 ' + u; p.append(tr('Site intégré') + ' : ', a); } else p.textContent = tr('Site intégré') + ' : ' + u; c.replaceWith(p); }
  for (const a of [...root.querySelectorAll('a.tl,a.nl')]) a.replaceWith(...a.childNodes);
  if (mode === 'text') for (const d of [...root.querySelectorAll('details')]) { const sm = d.querySelector('summary'), b = doc.createElement('p'), st = doc.createElement('b'); st.textContent = sm ? sm.textContent : ''; b.append(st); if (sm) sm.remove(); d.replaceWith(b, ...d.childNodes); }
  for (const i of [...root.querySelectorAll('img[data-att]')]) {
    const a = byId.get(i.getAttribute('data-att'));
    if (mode === 'html' && a) { try { i.setAttribute('src', await pbxDataUrl(await MEMO.attBlob(a))); i.removeAttribute('data-att'); i.style.maxWidth = '100%'; continue; } catch { /* repère */ } }
    const p = doc.createElement('span'); p.textContent = '[' + tr('Image') + (a ? ' : ' + a.name : '') + ']'; i.replaceWith(p);
  }
  for (const c of [...root.querySelectorAll('a.mvc')]) {
    const h = c.getAttribute('href'), t = c.getAttribute('data-t') || h, th = c.querySelector('img[data-att]'), p = doc.createElement('p'), l = doc.createElement('a');
    l.href = h; l.textContent = '▶ ' + t + (c.getAttribute('data-p') ? ' (' + c.getAttribute('data-p') + ')' : ''); p.append(l); c.replaceWith(p);
    void th;
  }
  for (const c of [...root.querySelectorAll('a.atc')]) {
    const a = byId.get(c.getAttribute('data-att')), nm = (a && a.name) || c.getAttribute('data-nm') || 'fichier', link = attLink && a ? attLink(a) : '';
    if (link && mode === 'html') { const l = doc.createElement('a'); l.href = link; l.textContent = '📎 ' + nm; c.replaceWith(l); } else { const s = doc.createElement('span'); s.textContent = '[' + tr('Pièce jointe') + ' : ' + nm + ']'; c.replaceWith(s); }
  }
  if (mode === 'text') {
    for (const t of [...root.querySelectorAll('table')]) { const f = doc.createDocumentFragment(); for (const r of t.rows) { const p = doc.createElement('p'); p.textContent = [...r.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('  |  '); f.append(p); } t.replaceWith(f); }
    for (const li of root.querySelectorAll('ul.chk > li')) li.insertBefore(doc.createTextNode(li.classList.contains('on') ? '☑ ' : '☐ '), li.firstChild);
    for (const c of root.querySelectorAll('ul.chk')) c.classList.remove('chk');
    for (const e of root.querySelectorAll('hr')) { const p = doc.createElement('p'); p.textContent = '———'; e.replaceWith(p); }
    for (const e of root.querySelectorAll('pre')) { const p = doc.createElement('p'); p.textContent = e.textContent; e.replaceWith(p); }
  }
  return root.innerHTML;
}
const PBX_CSS = 'body{font-family:system-ui,"Segoe UI",Roboto,"Noto Sans","Noto Sans Arabic","Microsoft YaHei","PingFang SC","Noto Sans SC","Hiragino Sans","Yu Gothic","Noto Sans Devanagari",sans-serif}p,h1,h2,h3,h4,li,blockquote,td,th{unicode-bidi:plaintext}[dir=rtl]{direction:rtl;unicode-bidi:isolate}[dir=ltr]{direction:ltr;unicode-bidi:isolate}pre,code{direction:ltr;text-align:left}.pbo{border-left:4px solid #1971c2;background:#e7f1ff;padding:6px 12px;margin:1em 0}.pbo.warn{border-color:#e67700;background:#fff4e0}.pbo.tip{border-color:#2f9e44;background:#e9f9ee}.pbo.imp{border-color:#e03131;background:#ffecec}.cols.c2{column-count:2;column-gap:2em}.cols.c3{column-count:3;column-gap:2em}hr.pgb{border:0;height:0;margin:0;break-after:page}pre{background:#f4f4f4;padding:8px 12px;overflow:auto;white-space:pre-wrap}.toc{border:1px solid #ccc;padding:4px 12px;margin:1em 0}.fns{border-top:1px solid #999;margin-top:2em;font-size:.9em}details{border:1px solid #ccc;padding:4px 10px;margin:.5em 0}summary{font-weight:600}svg{max-width:100%;height:auto}body{font:16px/1.55 "Segoe UI",Calibri,Arial,sans-serif;max-width:860px;margin:2em auto;padding:0 1em;color:#111}h1{font-size:1.7em}table{border-collapse:collapse}td,th{border:1px solid #888;padding:4px 8px}blockquote{border-left:4px solid #bbb;margin:1em 0;padding:0 1em;color:#444}pre{background:#f3f3f3;padding:8px;overflow:auto;white-space:pre-wrap}ul.chk{list-style:none;padding-left:4px}ul.chk>li{position:relative;padding-left:30px;margin:4px 0}ul.chk>li::before{content:"\\2610";position:absolute;left:4px}ul.chk>li.on::before{content:"\\2611"}.meta{color:#555;font-size:.9em;margin:0 0 1.5em}img{max-width:100%;height:auto}';
function pbxMeta(it) {
  const p = []; if (it.t === 'k') { if (it.due) p.push(tr('Échéance') + ' : ' + pbDateLong(it.due.slice(0, 10)) + (it.due.length > 10 ? ' ' + it.due.slice(11, 16) : '')); p.push(it.done ? tr('Terminée') : tr('À faire')); if (it.prio) p.push(tr('Priorité') + ' : ' + tr(PB_PRIO[it.prio][1])); }
  else if (it.day) p.push(tr('Jour') + ' : ' + pbDateLong(it.day));
  if (it.tags && it.tags.length) p.push(it.tags.map(g => '#' + g).join(' ')); return p.join(' · ');
}
async function pbxDoc(it, mode, attLink) {   // HTML complet (titre + infos + corps)
  const body = await pbxBody(it, mode, attLink);
  return '<h1>' + pbxEsc(it.title || tr('Sans titre')) + '</h1>' + (pbxMeta(it) ? '<p class="meta">' + pbxEsc(pbxMeta(it)) + '</p>' : '') + body;
}
async function pbxFile(it, ext, attLink) {   // → Blob
  if (ext === 'html') return new Blob(['<!doctype html><html lang="' + pbLang() + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + pbxEsc(it.title || '') + '</title><style>' + PBX_CSS + '</style><body>' + await pbxDoc(it, 'html', attLink) + '</body></html>'], { type: 'text/html' });
  if (typeof exConvert !== 'function') throw new Error('Module d’export absent (export-formats.js).');
  return exConvert(ext, await pbxDoc(it, 'text', attLink));
}

/* ----- CSV, ICS, JSON ----- */
const pbxCsv = rows => '\uFEFF' + rows.map(r => r.map(v => { const s = String(v == null ? '' : v).replace(/\r?\n/g, ' '); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n') + '\r\n';
const pbxIcsT = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const pbxFold = l => { const o = []; let s = l; while (s.length > 72) { o.push(s.slice(0, 72)); s = ' ' + s.slice(72); } o.push(s); return o.join('\r\n'); };
function pbxIcs(items) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pense-Bete//FR', 'CALSCALE:GREGORIAN'], now = pbxIso(Date.now()).replace(/[-:]|\.\d+/g, ''), d8 = s => s.replace(/-/g, '');
  for (const it of items) {
    const txt = MEMO.htmlText(it.body).slice(0, 4000);
    if (it.t === 'k') {
      const due = (it.due || '').slice(0, 10); L.push('BEGIN:VTODO', 'UID:' + it.id + '@pense-bete', 'DTSTAMP:' + now, 'SUMMARY:' + pbxIcsT(it.title || tr('Sans titre')), 'DESCRIPTION:' + pbxIcsT(txt));
      if (due) L.push(it.due.length > 10 ? 'DUE:' + d8(due) + 'T' + it.due.slice(11, 16).replace(':', '') + '00' : 'DUE;VALUE=DATE:' + d8(due));
      L.push('STATUS:' + (it.done ? 'COMPLETED' : 'NEEDS-ACTION'), 'PRIORITY:' + ({ 1: 9, 2: 5, 3: 1 }[it.prio] || 0), 'END:VTODO');
    } else if (it.day) {
      const nx = new Date(it.day + 'T12:00:00Z'); nx.setUTCDate(nx.getUTCDate() + 1);
      L.push('BEGIN:VEVENT', 'UID:' + it.id + '@pense-bete', 'DTSTAMP:' + now, 'DTSTART;VALUE=DATE:' + d8(it.day), 'DTEND;VALUE=DATE:' + nx.toISOString().slice(0, 10).replace(/-/g, ''), 'SUMMARY:' + pbxIcsT(it.title || tr('Note')), 'DESCRIPTION:' + pbxIcsT(txt), 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
  }
  L.push('END:VCALENDAR'); return L.map(pbxFold).join('\r\n') + '\r\n';
}

/* ----- exports ----- */
async function pbxAll(opt, prog) {
  if (typeof JSZip === 'undefined') throw new Error('Bibliothèque ZIP absente (jszip.min.js).');
  const metas = [...MEMO.cat.values()].filter(m => !m.del && m.t !== 'f' && (opt.ids ? opt.ids.has(m.id) : ((opt.trash || !m.trash) && ((m.t === 'n' && opt.notes) || (m.t === 'k' && opt.tasks)))));
  const z = new JSZip(), items = []; let k = 0;
  for (const m of metas) { const it = await MEMO.get(m.id); if (it) items.push(it); if (++k % 25 === 0) prog && prog(k / metas.length * .3); }
  const used = new Set(), uniq = (dir, base, ext) => { let n = 0, p; do { p = dir + base + (n ? ' (' + (n + 1) + ')' : '') + '.' + ext; n++; } while (used.has(p.toLowerCase())); used.add(p.toLowerCase()); return p; };
  const dirOf = it => it.t === 'k' ? tr('Tâches') + '/' : (it.trash ? tr('Corbeille') + '/' : '') + (it.folder ? folderPathX(it.folder).map(x => pbxName(x)).join('/') + '/' : (it.day ? '' : '')) ;
  const folderPathX = id => { const o = []; let g = 0; while (id && g++ < 40) { const f = MEMO.cat.get(id); if (!f || f.del) break; o.unshift(f.title); id = f.folder; } return o; };
  let n = 0;
  for (const it of items) {
    const base = pbxName(it.title || MEMO.htmlText(it.body).slice(0, 40), tr('Sans titre')), dir = (it.t === 'k' ? '' : tr('Notes') + '/') + dirOf(it), atts = (it.att || []).filter(a => !a.inl), attDir = base;
    const attLink = a => 'pieces-jointes/' + pbxName(base) + '/' + pbxName(a.name);
    for (const e of opt.fmts) { try { z.file(uniq(dir, base, e), await pbxFile(it, e, atts.length && opt.att ? (a => '../'.repeat(dir.split('/').length - 1) + attLink(a)) : null)); } catch (x) { z.file(uniq('erreurs/', base, 'txt'), String(x.message)); } }
    if (opt.att) for (const a of it.att || []) { try { z.file(uniq('pieces-jointes/' + pbxName(attDir) + '/', pbxName(a.name.replace(/\.[^.]*$/, '')), (/\.([^.]+)$/.exec(a.name) || [, 'bin'])[1]), await MEMO.attBlob(a)); } catch (x) { z.file(uniq('erreurs/', pbxName(a.name), 'txt'), 'Pièce jointe illisible : ' + x.message); } }
    prog && prog(.3 + (++n / items.length) * .6);
  }
  if (opt.csv) {
    const nt = items.filter(i => i.t === 'n'), tk = items.filter(i => i.t === 'k');
    if (opt.notes) z.file('Notes.csv', pbxCsv([[tr('Titre'), tr('Dossier'), tr('Jour'), tr('Étiquettes'), tr('Créée'), tr('Modifiée'), tr('Pièces jointes'), tr('Texte')], ...nt.map(i => [i.title, folderPathX(i.folder).join(' / '), i.day, (i.tags || []).join(' '), pbxIso(i.cr), pbxIso(i.mod), (i.att || []).filter(a => !a.inl).map(a => a.name).join(' | '), MEMO.htmlText(i.body)])]));
    if (opt.tasks) z.file('Taches.csv', pbxCsv([[tr('Titre'), tr('Échéance'), tr('Terminée'), tr('Priorité'), tr('Étiquettes'), tr('Créée'), tr('Modifiée'), tr('Texte')], ...tk.map(i => [i.title, i.due, i.done ? tr('Oui') : tr('Non'), tr(PB_PRIO[i.prio | 0][1]), (i.tags || []).join(' '), pbxIso(i.cr), pbxIso(i.mod), MEMO.htmlText(i.body)])]));
  }
  if (opt.ics) z.file('Calendrier.ics', pbxIcs(items.filter(i => !i.trash)));
  if (opt.json) z.file('sauvegarde-complete.json', JSON.stringify({ app: 'Pense-Bête', exporte: pbxIso(Date.now()), dossiers: [...MEMO.cat.values()].filter(m => m.t === 'f' && !m.del).map(m => ({ id: m.id, nom: m.title, parent: m.folder || '' })), elements: items.map(i => ({ ...i, rev: undefined, anc: undefined, base: undefined })) }, null, 1));
  z.file('LISEZ-MOI.txt', 'Export de Pense-Bête — ' + new Date().toLocaleString() + '\r\n\r\nCes fichiers ne sont PAS chiffrés : conservez-les en lieu sûr et supprimez-les quand vous n’en avez plus besoin.\r\n\r\nNotes/ et Tâches/ : un fichier par élément et par format choisi.\r\nNotes.csv / Taches.csv : tableaux pour Excel.\r\nCalendrier.ics : à importer dans Outlook, Google Agenda ou Calendrier Apple.\r\npieces-jointes/ : fichiers joints, sous leur nom d’origine.\r\n');
  prog && prog(.95); return { blob: await z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, streamFiles: true }), count: items.length };
}
async function memoExportDlg(app) {
  const f = {}, chk = (k, label, on) => { const i = el('input', { type: 'checkbox', checked: !!on }); f[k] = i; return el('label', { className: 'row tight pb-ck2' }, i, el('span', { textContent: label })); };
  const fmts = PBX_FMT.map(([e, t]) => { const i = el('input', { type: 'checkbox', checked: e === 'docx' || e === 'html' }); f['f_' + e] = i; return el('label', { className: 'row tight pb-ck2' }, i, el('span', { nt: 1, textContent: tr(t) })); });
  /* liste de choix : notes et tâches une par une (recherche, tout cocher / décocher) */
  const chosen = new Set([...MEMO.cat.values()].filter(m => !m.del && m.t !== 'f' && !m.trash).map(m => m.id));
  const q = el('input', { type: 'search', placeholder: tr('Rechercher…'), 'aria-label': tr('Rechercher'), oninput: () => render() }), list = el('div', { className: 'pb-pklist', style: 'max-height:240px;overflow:auto;border:1px solid var(--ln);border-radius:10px;padding:4px 8px;display:flex;flex-direction:column;gap:2px' }), cnt = el('span', { className: 'mut', nt: 1 });
  const visible = () => [...MEMO.cat.values()].filter(m => !m.del && m.t !== 'f' && (m.trash ? f.trash.checked : true) && ((m.t === 'n' && f.notes.checked) || (m.t === 'k' && f.tasks.checked)) && (!q.value || (m.title || '').toLowerCase().includes(q.value.toLowerCase()))).sort((a, b) => (a.t === b.t ? 0 : a.t === 'n' ? -1 : 1) || String(a.title || '').localeCompare(String(b.title || '')));
  const render = () => {
    const v = visible(); list.replaceChildren(...(v.length ? v.map(m => { const c = el('input', { type: 'checkbox', checked: chosen.has(m.id), onchange: () => { c.checked ? chosen.add(m.id) : chosen.delete(m.id); count(); } }); return el('label', { className: 'row tight pb-ck2' }, c, ico(m.t === 'k' ? 'check' : 'note', 15), el('span', { nt: 1, textContent: (m.title || tr('Sans titre')) + (m.trash ? ' — ' + tr('Corbeille') : '') + (m.t === 'k' && m.due ? ' · ' + m.due : '') })); }) : [el('span', { className: 'mut', textContent: 'Aucun résultat' })]));
    count();
  };
  const count = () => { cnt.textContent = tr('{0} élément(s) choisi(s)').replace('{0}', visible().filter(m => chosen.has(m.id)).length); };
  const setAll = on => { visible().forEach(m => on ? chosen.add(m.id) : chosen.delete(m.id)); render(); };
  const pickBox = el('div', { className: 'col', style: 'gap:6px', hidden: true }, q, el('div', { className: 'row tight' }, btn('Tout cocher', '', () => setAll(true)), btn('Tout décocher', '', () => setAll(false)), cnt), list);
  const ok = await new Promise(res => {
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { ov.remove(); res(false); } } }, el('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Exporter') },
      el('h3', { textContent: 'Exporter mes notes et tâches' }),
      el('p', { className: 'mut', textContent: 'Un fichier .zip est créé sur cet appareil. Attention : son contenu n’est plus chiffré.' }),
      el('b', { textContent: 'Contenu' }), chk('notes', tr('Notes'), 1), chk('tasks', tr('Tâches'), 1), chk('trash', tr('Inclure la corbeille'), 0),
      chk('pick', tr('Choisir précisément les éléments à exporter'), 0), pickBox,
      el('b', { textContent: 'Formats des documents' }), ...fmts,
      el('b', { textContent: 'En plus' }), chk('csv', tr('Tableaux Excel (.csv)'), 1), chk('ics', tr('Calendrier') + ' (.ics) : Outlook, Google, Apple', 1), chk('att', tr('Pièces jointes (fichiers d’origine)'), 1), chk('json', tr('Sauvegarde complète (.json)'), 0),
      el('div', { className: 'row end' }, btn('Annuler', '', () => { ov.remove(); res(false); }), btn('Exporter', 'download', () => { ov.remove(); res(true); }, 'pri')))); document.body.append(ov); ov.querySelector('input').focus();
    f.pick.addEventListener('change', () => { pickBox.hidden = !f.pick.checked; if (f.pick.checked) render(); });
    for (const k of ['notes', 'tasks', 'trash']) f[k].addEventListener('change', () => { if (f.pick.checked) render(); });
  });
  if (!ok) return;
  const opt = { notes: f.notes.checked, tasks: f.tasks.checked, trash: f.trash.checked, csv: f.csv.checked, ics: f.ics.checked, att: f.att.checked, json: f.json.checked, fmts: PBX_FMT.map(x => x[0]).filter(e => f['f_' + e].checked) };
  if (f.pick.checked) { opt.ids = new Set(visible().filter(m => chosen.has(m.id)).map(m => m.id)); if (!opt.ids.size) return toast('Rien à exporter : aucun élément coché.', 4000); }
  else if (!opt.notes && !opt.tasks) return toast('Rien à exporter : cochez Notes ou Tâches.', 4000);
  const t = toast('Préparation de l’export…', 0);
  try {
    const { blob, count } = await pbxAll(opt, p => t.set && t.set(tr('Export en cours : {0} %').replace('{0}', Math.round(p * 100))));
    download(blob, 'pense-bete-' + isoToday() + '.zip'); toast(tr('Export terminé : {0} élément(s).').replace('{0}', count), 6000);
  } catch (e) { toast(e.message, 8000); } finally { t.close(); }
}
async function memoExportOne(it) {
  const v = await dialog('Exporter cet élément', [{ k: 'f', type: 'select', label: 'Format', options: [['print', tr('Imprimer sur une imprimante…')], ['pdf', tr('PDF (.pdf) : « Enregistrer au format PDF » dans la fenêtre d’impression')], ...PBX_FMT.map(([e, t]) => [e, tr(t)]), ['ics', 'Calendrier (.ics)']] }], 'Continuer'); if (!v) return;
  if (v.f === 'pdf' || v.f === 'print') return memoPrintOne(it, v.f === 'pdf');
  const base = pbxName(it.title, tr('Sans titre')), t = toast('Préparation…', 0);
  try {
    if (v.f === 'ics') { if (!(it.t === 'k' || it.day)) return toast('Cet élément n’a ni échéance ni jour : rien à mettre au calendrier.', 5000); return download(new Blob([pbxIcs([it])], { type: 'text/calendar' }), base + '.ics'); }
    download(await pbxFile(it, v.f, null), base + '.' + v.f);
  } catch (e) { toast(e.message, 7000); } finally { t.close(); }
}
async function memoPrintOne(it, asPdf) {   // « Imprimer » → le navigateur propose aussi « Enregistrer au format PDF »
  const t = toast('Préparation de l’impression…', 0);
  try {
    const html = '<!doctype html><html lang="' + pbLang() + '"><meta charset="utf-8"><title>' + pbxEsc(it.title || '') + '</title><style>' + PBX_CSS + '@media print{body{margin:0;max-width:none}}@page{margin:18mm 16mm 20mm;@bottom-center{content:counter(page) " / " counter(pages);font:10px sans-serif;color:#666}@top-right{content:"' + String(it.title || '').replace(/["\\\n\r]/g, ' ').slice(0, 60) + '";font:10px sans-serif;color:#666}}</style><body>' + await pbxDoc(it, 'html', null) + '</body></html>';
    const fr = el('iframe', { style: 'position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0', 'aria-hidden': 'true', tabIndex: -1, title: 'print' });
    fr.srcdoc = html; document.body.append(fr);
    await new Promise(r => { fr.onload = r; setTimeout(r, 4000); }); await new Promise(r => setTimeout(r, 300));
    if (asPdf) toast('Dans la fenêtre d’impression, choisissez « Enregistrer au format PDF » (ou « Microsoft Print to PDF »).', 7000);
    fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000);
  } catch (e) { toast(e.message, 7000); } finally { t.close(); }
}

/* ----- copier toute la note / tâche pour la coller dans une autre application (Word, courriel, Notes, LibreOffice…) : mise en forme, tableaux et images compris ----- */
function pbxHtmlToText(html) {
  const d = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
  d.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  d.querySelectorAll('li').forEach(l => l.prepend('• '));
  d.querySelectorAll('td,th').forEach(c => c.append('\t'));
  d.querySelectorAll('p,div,h1,h2,h3,h4,li,tr,pre,blockquote,summary').forEach(b => b.append('\n'));
  return d.body.textContent.replace(/\t\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
async function memoCopyItem(it) {
  const t = toast('Préparation de la copie…', 0);
  try {
    const inner = await pbxDoc(it, 'html'), html = '<html><head><meta charset="utf-8"><style>' + PBX_CSS + '</style></head><body><!--StartFragment-->' + inner + '<!--EndFragment--></body></html>', txt = pbxHtmlToText(await pbxDoc(it, 'text'));
    let ok = false;
    if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
      try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); ok = true; } catch { /* repli ci-dessous */ }
    }
    if (!ok) {   // repli : sélection d’un élément caché puis « copier » (garde aussi la mise en forme et les images)
      const h = el('div', { contentEditable: 'true', 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;top:0;width:700px;white-space:normal' }); h.innerHTML = inner; document.body.append(h);
      const r = document.createRange(); r.selectNodeContents(h); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      try { ok = document.execCommand('copy'); } catch { ok = false; } s.removeAllRanges(); h.remove();
    }
    t.close(); toast(ok ? 'Copié : collez-le (Ctrl+V) dans Word, un courriel, Notes… texte, tableaux et images compris.' : 'Copie impossible : autorisez l’accès au presse-papiers du navigateur, ou utilisez « Exporter ».', ok ? 5000 : 7000);
  } catch (err) { t.close(); toast(err.message, 7000); }
}
