'use strict';
/* Générateur de QR code autonome (aucune dépendance), pour le jumelage TV/téléphone (voir app.js, restorePhoneDlg()).
 * Implémentation « clean room » de l'algorithme standard (ISO/IEC 18004) : mode octet uniquement, versions 1 à 6,
 * niveaux de correction L et M (largement suffisant pour une URL courte). Renvoie une matrice de modules booléens ;
 * le dessin (SVG) est fait par l'appelant. Testé par décodage (voir outils de développement, pas livré dans ce fichier).
 */

// --- Arithmétique GF(256) (polynôme primitif 0x11D, générateur 2) ---
const QR_EXP = new Uint8Array(512), QR_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { QR_EXP[i] = x; QR_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; } for (let i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255]; })();
const gMul = (a, b) => (a === 0 || b === 0) ? 0 : QR_EXP[QR_LOG[a] + QR_LOG[b]];

function qrGenPoly(degree) {           // polynôme générateur, coefficients du degré le plus haut au plus bas, coefficient de tête = 1
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= gMul(poly[j], QR_EXP[i]); }
    poly = next;
  }
  return poly;
}
function qrRsEncode(data, ecCount) {   // division polynomiale : renvoie les ecCount octets de correction
  const gen = qrGenPoly(ecCount), buf = data.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const lead = buf[i]; if (lead === 0) continue;
    for (let j = 0; j < gen.length; j++) buf[i + j] ^= gMul(gen[j], lead);
  }
  return buf.slice(data.length);
}

// --- Table des blocs RS (versions 1-6, niveaux L et M) : [codewordsTotal, ecParBloc, [ [nBlocs, dataParBloc], ... ]] ---
const QR_RS_TABLE = {
  1: { L: [19, 7, [[1, 19]]], M: [16, 10, [[1, 16]]] },
  2: { L: [34, 10, [[1, 34]]], M: [28, 16, [[1, 28]]] },
  3: { L: [55, 15, [[1, 55]]], M: [44, 26, [[1, 44]]] },
  4: { L: [80, 20, [[1, 80]]], M: [64, 18, [[2, 32]]] },
  5: { L: [108, 26, [[1, 108]]], M: [86, 24, [[2, 43]]] },
  6: { L: [136, 18, [[2, 68]]], M: [108, 16, [[4, 27]]] },
};
const QR_ALIGN = { 2: 18, 3: 22, 4: 26, 5: 30, 6: 34 };   // position (unique) du motif d'alignement, versions 2-6

function qrBuildCodewords(bytes, version, level) {
  const [total, ecPerBlock, groups] = QR_RS_TABLE[version][level];
  const bits = []; const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(4, 4);                                              // indicateur de mode : octet (0100)
  push(bytes.length, version <= 9 ? 8 : 16);                // indicateur de longueur
  for (const b of bytes) push(b, 8);
  const capBits = total * 8;
  for (let i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);     // terminateur (jusqu'à 4 bits)
  while (bits.length % 8) bits.push(0);                                  // complète l'octet
  const data = []; for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; data.push(v); }
  const pad = [0xEC, 0x11]; for (let i = 0; data.length < total; i++) data.push(pad[i % 2]);   // octets de bourrage
  // découpe en blocs + correction d'erreur
  const dBlocks = [], eBlocks = []; let p = 0;
  for (const [n, dLen] of groups) for (let i = 0; i < n; i++) { const d = data.slice(p, p + dLen); p += dLen; dBlocks.push(d); eBlocks.push(qrRsEncode(d, ecPerBlock)); }
  const maxD = Math.max(...dBlocks.map(b => b.length)), out = [];
  for (let i = 0; i < maxD; i++) for (const b of dBlocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecPerBlock; i++) for (const b of eBlocks) out.push(b[i]);
  return out;
}

function qrMatrix(version, level, codewords) {
  const n = version * 4 + 17, M = Array.from({ length: n }, () => new Array(n).fill(null));   // null = libre, 0/1 = posé
  const set = (r, c, v) => { if (r >= 0 && r < n && c >= 0 && c < n) M[r][c] = v; };
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c; if (rr < -1 || cc < -1 || rr > n || cc > n) continue;
      const onRing = r === 0 || r === 6 || c === 0 || c === 6, inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const border = r === -1 || r === 7 || c === -1 || c === 7;
      set(rr, cc, border ? 0 : (onRing || inner) ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 0; i < n; i++) { if (M[6][i] === null) set(6, i, i % 2 === 0 ? 1 : 0); if (M[i][6] === null) set(i, 6, i % 2 === 0 ? 1 : 0); }   // timing
  const ac = QR_ALIGN[version];
  if (ac) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) { const ring = Math.max(Math.abs(r), Math.abs(c)); set(ac + r, ac + c, ring === 1 ? 0 : 1); }
  set(n - 8, 8, 1);   // module sombre
  for (let i = 0; i < 9; i++) { if (M[8][i] === null) set(8, i, 2); if (M[i][8] === null && i !== 6) set(i, 8, 2); }        // réservé format (copie haut-gauche), 2 = « réservé »
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, 2);    // copie bas-gauche/haut-droite : 8 cellules en colonne 8
  for (let i = 0; i < 8; i++) set(8, n - 1 - i, 2);    // … et 8 cellules en ligne 8 (couvre aussi la cellule juste à gauche du repère, sinon décalage des données)
  const isData = M.map(row => row.map(v => v === null));   // cellules encore libres juste avant le zigzag = données (donc masquables)
  // placement zigzag des données (droite -> gauche, colonnes par paires, en sautant la colonne 6)
  const bits = []; for (const byte of codewords) for (let b = 7; b >= 0; b--) bits.push((byte >> b) & 1);
  let bi = 0; let dir = -1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const row = dir < 0 ? n - 1 - i : i;
      for (const c of [col, col - 1]) if (M[row][c] === null) M[row][c] = bi < bits.length ? bits[bi++] : 0;
    }
    dir = -dir;
  }
  return { n, M, isData };
}
const QR_MASKFN = [
  (r, c) => (r + c) % 2 === 0, (r, c) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
];
function qrPenalty(G, n) {
  let p = 0;
  const run = line => { let c = line[0], len = 1; for (let i = 1; i < n; i++) { if (line[i] === c) len++; else { if (len >= 5) p += 3 + (len - 5); c = line[i]; len = 1; } } if (len >= 5) p += 3 + (len - 5); };
  for (let r = 0; r < n; r++) run(G[r]);
  for (let c = 0; c < n; c++) run(G.map(row => row[c]));
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) { const v = G[r][c]; if (v === G[r][c + 1] && v === G[r + 1][c] && v === G[r + 1][c + 1]) p += 3; }
  const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1], pat3 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const findPat = line => { let c = 0; for (let i = 0; i + 11 <= line.length; i++) { const w = line.slice(i, i + 11); if (w.join('') === pat2.join('') || w.join('') === pat3.join('')) c++; } return c; };
  for (let r = 0; r < n; r++) p += 40 * findPat(G[r]);
  for (let c = 0; c < n; c++) p += 40 * findPat(G.map(row => row[c]));
  let dark = 0; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) dark += G[r][c]; p += Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
  return p;
}
function qrFormatBits(level, maskIdx) {
  const ecBits = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 }[level];
  let data = (ecBits << 3) | maskIdx, d = data << 10;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= 0x537 << (i - 10);
  return ((data << 10) | d) ^ 0x5412;
}
function qrEncode(text, levelPref = 'M') {
  const bytes = [...new TextEncoder().encode(text)];
  let version = null, level = levelPref;
  for (let v = 1; v <= 6; v++) { const tab = QR_RS_TABLE[v][levelPref]; const capBytes = tab[0] - 2; if (bytes.length <= capBytes) { version = v; break; } }
  if (!version) for (let v = 1; v <= 6; v++) { const tab = QR_RS_TABLE[v].L; const capBytes = tab[0] - 2; if (bytes.length <= capBytes) { version = v; level = 'L'; break; } }
  if (!version) throw new Error('Texte trop long pour ce générateur de QR code.');
  const codewords = qrBuildCodewords(bytes, version, level);
  const { n, M, isData } = qrMatrix(version, level, codewords);
  let best = null, bestScore = Infinity;
  for (let mi = 0; mi < 8; mi++) {
    const G = M.map((row, r) => row.map((v, c) => (v === 2 ? 0 : (isData[r][c] && QR_MASKFN[mi](r, c) ? (v ^ 1) : v))));
    const fb = qrFormatBits(level, mi);
    const put = (r, c, i) => { G[r][c] = (fb >> i) & 1; };
    // Copie n°1 (coin haut-gauche) : bits 0-6 sur la COLONNE 8 (lignes 0→7, en montant), bits 7-14 sur la LIGNE 8 (colonnes 8→0, en descendant).
    for (let i = 0; i <= 5; i++) put(i, 8, i);
    put(7, 8, 6); put(8, 8, 7); put(8, 7, 8);
    for (let i = 9; i <= 14; i++) put(8, 14 - i, i);
    // Copie n°2 : bits 0-7 sur la LIGNE 8 (colonnes n-1→n-8, en descendant), bits 8-14 sur la COLONNE 8 (lignes n-7→n-1, en montant).
    for (let i = 0; i <= 7; i++) put(8, n - 1 - i, i);
    G[n - 8][8] = 1;                                        // module sombre fixe (toujours noir, ne transporte aucun bit d'info-format)
    for (let i = 8; i <= 14; i++) put(n - 15 + i, 8, i);
    const score = qrPenalty(G, n);
    if (score < bestScore) { bestScore = score; best = G; }
  }
  return { n, modules: best, version, level };
}
if (typeof module !== 'undefined') module.exports = { qrEncode };
