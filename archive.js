/* Lecture d'archives, sans bibliothèque externe en dehors de JSZip (déjà présent) :
   ZIP (et .jar .apk .cbz .epub .htmlz…), TAR, TAR.GZ / TGZ, GZ, ISO 9660 (Joliet et Rock Ridge simples).
   RAR, 7z, XZ, BZ2 : non pris en charge (il faudrait une bibliothèque de décompression absente d'ici).
   ARC.kind(nom)               → 'zip' | 'tar' | 'tgz' | 'gz' | 'iso' | ''
   ARC.open(blob, nom)         → { entries: [{ path, size, dir, read: async () => Blob }], skipped }
   ARC.safePath(chemin)        → chemin assaini (sans « .. », sans /, sans caractères interdits) ou ''
   Les entrées sont lues à la demande (blob.slice) : rien n'est décompressé tant qu'on n'appelle pas read(). */
const ARC = (() => {
  const MAX_ENTRIES = 20000, MAX_TOTAL = 4e9, MAX_ONE = 2e9, MAX_GUNZIP = 1.5e9;
  const kind = name => {
    const n = String(name || '').toLowerCase();
    if (/\.(tar\.gz|tgz)$/.test(n)) return 'tgz';
    if (/\.(zip|jar|apk|cbz|epub|htmlz|war|xpi|odt|ods|odp|docx|xlsx|pptx)$/.test(n)) return 'zip';
    if (/\.tar$/.test(n)) return 'tar';
    if (/\.gz$/.test(n)) return 'gz';
    if (/\.(iso|img)$/.test(n)) return 'iso';
    return '';
  };
  const safeSeg = s => s.replace(/[\u0000-\u001f\u007f\\:*?"<>|]+/g, '_').replace(/^\.+$/, '').trim().slice(0, 150);
  const safePath = p => {
    const segs = String(p || '').replace(/\\/g, '/').split('/').filter(x => x !== '' && x !== '.');
    if (!segs.length || segs.includes('..')) return '';
    return segs.map(safeSeg).filter(Boolean).join('/');
  };
  const dec = (u8, enc = 'utf-8') => { try { return new TextDecoder(enc).decode(u8); } catch { return new TextDecoder('latin1').decode(u8); } };
  const u8 = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());

  /* ---------- ZIP ---------- */
  async function openZip(blob) {
    if (typeof JSZip === 'undefined') throw new Error('Bibliothèque ZIP absente (jszip.min.js).');
    const z = await JSZip.loadAsync(blob), entries = [];
    z.forEach((rel, f) => { entries.push({ path: rel.replace(/\/$/, ''), dir: f.dir, size: (f._data && f._data.uncompressedSize) || 0, read: () => f.async('blob') }); });
    return entries;
  }

  /* ---------- TAR ---------- */
  const octal = (b, a, n) => { const s = dec(b.subarray(a, a + n)).replace(/\0.*$/s, '').trim(); return s ? parseInt(s, 8) : 0; };
  const field = (b, a, n) => dec(b.subarray(a, a + n)).replace(/\0.*$/s, '');
  async function openTar(blob) {
    const entries = []; let off = 0, longName = '', pax = {}; const end = blob.size;
    while (off + 512 <= end) {
      const h = await u8(blob, off, off + 512);
      if (h.every(x => x === 0)) break;
      let size = 0; if (h[124] & 0x80) { for (let i = 125; i < 136; i++) size = size * 256 + h[i]; } else size = octal(h, 124, 12);
      const type = String.fromCharCode(h[156] || 48), magic = field(h, 257, 6);
      let name = field(h, 0, 100); if (magic.startsWith('ustar')) { const pre = field(h, 345, 155); if (pre) name = pre + '/' + name; }
      const data = off + 512, next = data + Math.ceil(size / 512) * 512;
      if (type === 'L') { longName = field(await u8(blob, data, data + size), 0, size); }
      else if (type === 'x') {
        const bytes = await u8(blob, data, data + size); pax = {};
        for (let i = 0; i < bytes.length;) {   // « longueur clé=valeur\n » ; la longueur est en octets
          let sp = i; while (sp < bytes.length && bytes[sp] !== 32) sp++;
          const len = parseInt(dec(bytes.subarray(i, sp), 'latin1'), 10); if (!(len > 0) || i + len > bytes.length) break;
          const kv = dec(bytes.subarray(sp + 1, i + len - 1)), eq = kv.indexOf('='); if (eq > 0) pax[kv.slice(0, eq)] = kv.slice(eq + 1); i += len;
        }
      } else if (type === 'g') { /* en-tête global : ignoré */ }
      else {
        if (longName) { name = longName; longName = ''; } if (pax.path) name = pax.path; if (pax.size) size = parseInt(pax.size, 10) || size; pax = {};
        if (type === '0' || type === '\0' || type === '7') entries.push({ path: name, dir: false, size, read: async () => blob.slice(data, data + size) });
        else if (type === '5') entries.push({ path: name.replace(/\/$/, ''), dir: true, size: 0, read: null });
        /* liens, périphériques, FIFO : ignorés */
      }
      if (entries.length > MAX_ENTRIES) throw new Error('Archive trop riche (plus de ' + MAX_ENTRIES + ' éléments).');
      off = next;
    }
    return entries;
  }

  /* ---------- GZ ---------- */
  async function gunzip(blob) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Ce navigateur ne sait pas décompresser le format GZ (DecompressionStream absent).');
    let n = 0;
    const cap = new TransformStream({ transform(ch, ctl) { n += ch.length; if (n > MAX_GUNZIP) throw new Error('Fichier décompressé trop volumineux (plus de ' + Math.round(MAX_GUNZIP / 1e9 * 10) / 10 + ' Go).'); ctl.enqueue(ch); } });
    try { return await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(cap)).blob(); }
    catch (e) { throw new Error(/trop volumineux/.test(e.message) ? e.message : 'Fichier GZ illisible ou corrompu.'); }
  }
  const looksTar = async b => b.size >= 512 && field(await u8(b, 257, 263), 0, 6).startsWith('ustar');

  /* ---------- ISO 9660 ---------- */
  async function openIso(blob) {
    const S = 2048; if (blob.size < 17 * S) throw new Error('Image ISO trop courte ou invalide.');
    let pvd = null, joliet = null;
    for (let s = 16; s < 64 && (s + 1) * S <= blob.size; s++) {
      const v = await u8(blob, s * S, s * S + S), id = dec(v.subarray(1, 6), 'latin1');
      if (id !== 'CD001') { if (s === 16) throw new Error('Ce fichier n’est pas une image ISO 9660 (UDF seul non pris en charge).'); break; }
      if (v[0] === 255) break;
      if (v[0] === 1 && !pvd) pvd = v;
      if (v[0] === 2) { const esc = dec(v.subarray(88, 91), 'latin1'); if (['%/@', '%/C', '%/E'].includes(esc)) joliet = v; }
    }
    const root = joliet || pvd; if (!root) throw new Error('Volume ISO 9660 introuvable.');
    const isJ = !!joliet, entries = []; let seen = 0;
    const nameOf = (rec, idLen, idOff, area) => {
      let n;
      if (isJ) { const raw = rec.subarray(idOff, idOff + idLen), sw = new Uint8Array(raw.length); for (let i = 0; i + 1 < raw.length; i += 2) { sw[i] = raw[i + 1]; sw[i + 1] = raw[i]; } n = dec(sw, 'utf-16le'); }
      else {
        n = dec(rec.subarray(idOff, idOff + idLen), 'latin1');
        let o = area; const su = []; // Rock Ridge « NM » : nom long
        while (o + 4 <= rec.length) { const sig = String.fromCharCode(rec[o], rec[o + 1]), len = rec[o + 2]; if (len < 4) break; if (sig === 'NM' && !(rec[o + 4] & 6)) su.push(dec(rec.subarray(o + 5, o + len))); o += len; }
        if (su.length) n = su.join('');
      }
      return n.replace(/;\d+$/, '').replace(/\.$/, '');
    };
    async function walk(lba, len, prefix, depth) {
      if (depth > 32) return;
      const data = await u8(blob, lba * S, lba * S + len); let o = 0;
      while (o < len) {
        const l = data[o]; if (!l) { o = Math.ceil((o + 1) / S) * S; continue; }
        const rec = data.subarray(o, o + l), flags = rec[25], idLen = rec[32], idOff = 33, ext = rec[2] | rec[3] << 8 | rec[4] << 16 | rec[5] * 16777216, sz = (rec[10] | rec[11] << 8 | rec[12] << 16) + rec[13] * 16777216;
        o += l;
        if (idLen === 1 && (rec[idOff] === 0 || rec[idOff] === 1)) continue;   // « . » et « .. »
        const area = idOff + idLen + (idLen % 2 === 0 ? 1 : 0), name = nameOf(rec, idLen, idOff, area), path = prefix + name;
        if (++seen > MAX_ENTRIES) throw new Error('Image trop riche (plus de ' + MAX_ENTRIES + ' éléments).');
        if (flags & 2) { entries.push({ path, dir: true, size: 0, read: null }); await walk(ext, sz, path + '/', depth + 1); }
        else entries.push({ path, dir: false, size: sz, read: async () => blob.slice(ext * S, ext * S + sz) });
      }
    }
    const r = root.subarray(156, 190);
    await walk(r[2] | r[3] << 8 | r[4] << 16 | r[5] * 16777216, (r[10] | r[11] << 8 | r[12] << 16) + r[13] * 16777216, '', 0);
    return entries;
  }

  /* ---------- point d'entrée ---------- */
  async function open(blob, name) {
    let k = kind(name); if (!k) throw new Error('Format d’archive non pris en charge (ZIP, TAR, TAR.GZ, GZ et ISO le sont ; RAR et 7z ne le sont pas).');
    let raw;
    if (k === 'zip') raw = await openZip(blob);
    else if (k === 'tar') raw = await openTar(blob);
    else if (k === 'iso') raw = await openIso(blob);
    else {   // gz / tgz
      const inner = await gunzip(blob);
      if (k === 'tgz' || await looksTar(inner)) raw = await openTar(inner);
      else raw = [{ path: String(name).replace(/\.gz$/i, '') || 'fichier', dir: false, size: inner.size, read: async () => inner }];
    }
    let skipped = 0, total = 0; const entries = [], seen = new Set();
    for (const e of raw) {
      const p = safePath(e.path); if (!p || seen.has(p)) { if (!p) skipped++; continue; } seen.add(p);
      if (!e.dir) { if (e.size > MAX_ONE) { skipped++; continue; } total += e.size; }
      entries.push({ ...e, path: p });
    }
    if (total > MAX_TOTAL) throw new Error('Contenu trop volumineux à extraire (plus de ' + Math.round(MAX_TOTAL / 1e9) + ' Go).');
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return { entries, skipped, total };
  }
  /* ---------- création : ZIP, TAR, TAR.GZ, GZ ---------- */
  const RAW = /\.(zip|7z|rar|gz|bz2|xz|jpe?g|png|gif|webp|avif|heic|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mkv|webm|mov|avi|pdf|docx|xlsx|pptx|odt|ods|odp)$/i;   // déjà compressés : stockés tels quels dans un ZIP
  const enc = s => new TextEncoder().encode(s), pad = (n, w) => n.toString(8).padStart(w - 1, '0') + '\0';
  function tarHead(name, size, dir, mtime) {
    const h = new Uint8Array(512), put = (s, o, n) => { const b = enc(s); h.set(b.subarray(0, n), o); };
    put(name, 0, 100); put('0000644\0', 100, 8); put('0000000\0', 108, 8); put('0000000\0', 116, 8);
    put(pad(size, 12), 124, 12); put(pad(Math.floor(mtime / 1000), 12), 136, 12); put('        ', 148, 8); h[156] = dir ? 53 : 48; put('ustar\0' + '00', 257, 8);
    let sum = 0; for (const x of h) sum += x; put(pad(sum, 7).slice(0, 6) + '\0 ', 148, 8); return h;
  }
  const paxRec = (k, v) => { const body = ' ' + k + '=' + v + '\n'; let len = enc(body).length + 1; while (String(len).length + enc(body).length !== len) len = String(len).length + enc(body).length; return len + body; };
  async function buildTar(files) {
    const parts = [], now = Date.now();
    for (const f of files) {
      const dir = !f.blob, p = f.path + (dir ? '/' : ''), size = dir ? 0 : f.blob.size, nb = enc(p);
      if (nb.length > 100 || /[^\x00-\x7f]/.test(p)) {   // nom long ou non ASCII : en-tête PAX
        const rec = enc(paxRec('path', p)), ph = tarHead('PaxHeader/' + (f.path.slice(-60)).replace(/[^\x20-\x7e]/g, '_'), rec.length, false, now); ph[156] = 120;
        let sum = 0; ph.set(enc('        '), 148); for (const x of ph) sum += x; ph.set(enc(pad(sum, 7).slice(0, 6) + '\0 '), 148);
        parts.push(ph, rec, new Uint8Array((512 - rec.length % 512) % 512));
      }
      const short = nb.length > 100 || /[^\x00-\x7f]/.test(p) ? 'fichier' + (parts.length) : p;
      parts.push(tarHead(short, size, dir, now));
      if (!dir) parts.push(f.blob, new Uint8Array((512 - size % 512) % 512));
    }
    parts.push(new Uint8Array(1024)); return new Blob(parts, { type: 'application/x-tar' });
  }
  async function gzip(blob) {
    if (typeof CompressionStream === 'undefined') throw new Error('Ce navigateur ne sait pas créer de fichier GZ (CompressionStream absent).');
    return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  /* files : [{ path, blob }] (blob absent = dossier vide) ; fmt : 'zip' | 'tar' | 'tgz' | 'gz' → { blob, ext } */
  async function build(files, fmt, onprog) {
    if (!files.length) throw new Error('Rien à compresser.');
    if (fmt === 'zip') {
      if (typeof JSZip === 'undefined') throw new Error('Bibliothèque ZIP absente (jszip.min.js).');
      const z = new JSZip(); for (const f of files) { if (f.blob) z.file(f.path, f.blob, RAW.test(f.path) ? { compression: 'STORE' } : { compression: 'DEFLATE', compressionOptions: { level: 6 } }); else z.folder(f.path); }
      return { blob: await z.generateAsync({ type: 'blob' }, m => onprog && onprog(m.percent / 100)), ext: 'zip' };
    }
    if (fmt === 'tar') return { blob: await buildTar(files), ext: 'tar' };
    if (fmt === 'tgz') return { blob: await gzip(await buildTar(files)), ext: 'tar.gz' };
    if (fmt === 'gz') { if (files.length !== 1 || !files[0].blob) throw new Error('Le format GZ ne compresse qu’un seul fichier (utilisez ZIP ou TAR.GZ pour plusieurs).'); return { blob: await gzip(files[0].blob), ext: 'gz' }; }
    throw new Error('Format de compression inconnu.');
  }
  return { kind, open, build, safePath, RAW };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ARC;
