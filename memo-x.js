'use strict';
/* memo-x.js — extensions de l'éditeur de « Pense-Bête » :
   formules mathématiques (LaTeX → MathML), diagrammes (organigrammes, syntaxe proche de Mermaid), dessin et annotation d'images,
   encadrés colorés, sections repliables, colonnes, saut de page, table des matières, interligne / espacement / retrait,
   notes de bas de page, signets et liens internes, liens entre notes [[…]], tableaux avancés (fusion, couleurs, tri, formules),
   dictée et lecture à voix haute, source Markdown, plein écran, statistiques d'écriture, modèles de notes.
   Tout ce qui est généré est construit avec le DOM (jamais par concaténation de HTML venant de l'utilisateur) et repasse par memoClean(). */

/* ============================== Formules : LaTeX → MathML ============================== */
const MEMO_GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', hbar: 'ℏ', ell: 'ℓ', aleph: 'ℵ', infty: '∞', partial: '∂', nabla: '∇' };
const MEMO_SYM = { times: '×', cdot: '⋅', pm: '±', mp: '∓', div: '÷', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', forall: '∀', exists: '∃', in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', mapsto: '↦', uparrow: '↑', downarrow: '↓', ldots: '…', cdots: '⋯', dots: '…', vdots: '⋮', ddots: '⋱', degree: '°', angle: '∠', perp: '⊥', parallel: '∥', neg: '¬', land: '∧', lor: '∨', wedge: '∧', vee: '∨', prime: '′', circ: '∘', star: '⋆', bullet: '∙', oplus: '⊕', otimes: '⊗', therefore: '∴', because: '∵', ll: '≪', gg: '≫', mid: '∣', setminus: '∖', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋', langle: '⟨', rangle: '⟩', Re: 'ℜ', Im: 'ℑ', '{': '{', '}': '}', '|': '‖', '%': '%', '$': '$', '&': '&', '#': '#', '_': '_', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ' };
const MEMO_BIG = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', lim: 'lim', limsup: 'lim sup', liminf: 'lim inf', max: 'max', min: 'min', sup: 'sup', inf: 'inf' };
const MEMO_FUN = new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp det gcd deg dim ker arg Pr hom mod'.split(' '));
const MEMO_BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', H: 'ℍ' };
function memoTexToMathML(tex, display) {
  const NS = 'http://www.w3.org/1998/Math/MathML', mk = (t, txt) => { const e = document.createElementNS(NS, t); if (txt != null) e.textContent = txt; return e; };
  const toks = String(tex || '').slice(0, 4000).match(/\\[a-zA-Z]+|\\[^a-zA-Z]|[{}^_&]|\s+|[^\\{}^_&\s]/g) || []; let pos = 0, guard = 0;
  const peek = () => toks[pos], next = () => toks[pos++], ws = () => { while (pos < toks.length && /^\s+$/.test(toks[pos])) pos++; };
  const parseUntil = ends => { const row = mk('mrow'); while (pos < toks.length && !ends.includes(peek())) { if (++guard > 20000) throw new Error('trop long'); const a = script(); if (a) row.append(a); } return row; };
  function script() {
    const base = atom(); if (!base) return null; let sub = null, sup = null; ws();
    while (peek() === '^' || peek() === '_') { const k = next(); ws(); const a = atom() || mk('mrow'); if (k === '^') sup = a; else sub = a; ws(); }
    if (!sub && !sup) return base; const big = base._big, tag = sub && sup ? (big ? 'munderover' : 'msubsup') : sub ? (big ? 'munder' : 'msub') : (big ? 'mover' : 'msup'), e = mk(tag);
    e.append(base); if (sub) e.append(sub); if (sup) e.append(sup); return e;
  }
  const arg = () => { ws(); return atom() || mk('mrow'); };
  const raw = () => { ws(); if (peek() !== '{') return next() || ''; next(); let d = 1, s = ''; while (pos < toks.length) { const t = next(); if (t === '{') d++; else if (t === '}' && --d === 0) break; s += t; } return s; };
  const delim = () => { ws(); const t = next(); if (t == null || t === '.') return ''; if (t[0] === '\\') { const n = t.slice(1); return MEMO_SYM[n] != null ? MEMO_SYM[n] : n === 'lbrace' ? '{' : n === 'rbrace' ? '}' : ''; } return t; };
  const op = (t, extra) => { const o = mk('mo', t); if (extra) for (const k in extra) o.setAttribute(k, extra[k]); return o; };
  function atom() {
    const t = next(); if (t == null) return null;
    if (/^\s+$/.test(t) || t === '}' || t === '&') return null;
    if (t === '{') { const g = parseUntil(['}']); next(); return g; }
    if (t[0] === '\\') return command(t.slice(1));
    if (/^\d$/.test(t)) { let n = t; while (/^[\d.]$/.test(peek() || '')) n += next(); return mk('mn', n); }
    if (/^[A-Za-z]$/.test(t)) return mk('mi', t);
    if (t === '-') return mk('mo', '−'); if (t === '*') return mk('mo', '∗'); if (t === "'") return mk('mo', '′');
    return mk('mo', t);
  }
  function accent(ch, over) { const a = arg(), e = mk(over === false ? 'munder' : 'mover'); e.setAttribute('accent', 'true'); e.append(a, mk('mo', ch)); return e; }
  function command(n) {
    if (n === 'frac' || n === 'dfrac' || n === 'tfrac') { const e = mk('mfrac'); e.append(arg(), arg()); return e; }
    if (n === 'binom') { const e = mk('mfrac'); e.setAttribute('linethickness', '0'); e.append(arg(), arg()); const r = mk('mrow'); r.append(op('('), e, op(')')); return r; }
    if (n === 'sqrt') { ws(); let idx = null; if (peek() === '[') { next(); idx = parseUntil([']']); next(); } const a = arg(); if (idx) { const e = mk('mroot'); e.append(a, idx); return e; } const e = mk('msqrt'); e.append(a); return e; }
    if (n === 'text' || n === 'mathrm' || n === 'mbox' || n === 'operatorname' || n === 'textrm') return mk(n === 'text' || n === 'mbox' || n === 'textrm' ? 'mtext' : 'mi', raw());
    if (n === 'mathbf' || n === 'boldsymbol' || n === 'bf') { const e = mk('mstyle'); e.setAttribute('mathvariant', 'bold'); e.append(arg()); return e; }
    if (n === 'mathit') { const e = mk('mstyle'); e.setAttribute('mathvariant', 'italic'); e.append(arg()); return e; }
    if (n === 'mathcal' || n === 'mathscr') { const e = mk('mstyle'); e.setAttribute('mathvariant', 'script'); e.append(arg()); return e; }
    if (n === 'mathsf') { const e = mk('mstyle'); e.setAttribute('mathvariant', 'sans-serif'); e.append(arg()); return e; }
    if (n === 'mathtt') { const e = mk('mstyle'); e.setAttribute('mathvariant', 'monospace'); e.append(arg()); return e; }
    if (n === 'mathbb') { const s = raw(); return mk('mi', s.split('').map(c => MEMO_BB[c] || c).join('')); }
    if (n === 'overline' || n === 'bar') return accent('‾'); if (n === 'underline') return accent('_', false);
    if (n === 'vec') return accent('→'); if (n === 'hat' || n === 'widehat') return accent('^'); if (n === 'tilde' || n === 'widetilde') return accent('~'); if (n === 'dot') return accent('˙'); if (n === 'ddot') return accent('¨');
    if (n === 'left') { const l = delim(), inner = parseUntil(['\\right']); next(); const r = delim(), e = mk('mrow'); if (l) e.append(op(l, { fence: 'true', stretchy: 'true' })); e.append(inner); if (r) e.append(op(r, { fence: 'true', stretchy: 'true' })); return e; }
    if (n === 'right') return null;
    if (n === 'quad' || n === 'qquad') { const s = mk('mspace'); s.setAttribute('width', n === 'quad' ? '1em' : '2em'); return s; }
    if (n === 'begin') {
      const env = raw(), rows = []; let row = [], cell = mk('mrow');
      const endCell = () => { row.push(cell); cell = mk('mrow'); }, endRow = () => { endCell(); rows.push(row); row = []; };
      while (pos < toks.length) {
        const t = peek();
        if (t === '\\end') { next(); raw(); break; }
        if (t === '&') { next(); endCell(); continue; }
        if (t === '\\\\') { next(); endRow(); continue; }
        if (++guard > 20000) throw new Error('trop long'); const a = script(); if (a) cell.append(a);
      }
      if (cell.childNodes.length || row.length) endRow();
      const tbl = mk('mtable'); for (const r of rows) { const tr0 = mk('mtr'); for (const c of r) { const td = mk('mtd'); td.append(c); tr0.append(td); } tbl.append(tr0); }
      if (/^(aligned|align|split|cases)\*?$/.test(env)) tbl.setAttribute('columnalign', 'right left');
      const D = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''] }[env], e = mk('mrow');
      if (D && D[0]) e.append(op(D[0], { fence: 'true', stretchy: 'true' })); e.append(tbl); if (D && D[1]) e.append(op(D[1], { fence: 'true', stretchy: 'true' })); return e;
    }
    if (n === 'end') { raw(); return null; }
    if (n === 'not') return null; if (n === '\\') return null;
    if (MEMO_BIG[n]) { const o = mk('mo', MEMO_BIG[n]); o.setAttribute('movablelimits', 'true'); if (n === 'int' || n === 'iint' || n === 'iiint' || n === 'oint') { o.setAttribute('largeop', 'true'); return o; } o._big = true; o.setAttribute('largeop', /^[a-z]+$/.test(MEMO_BIG[n]) ? 'false' : 'true'); return o; }
    if (MEMO_FUN.has(n)) return mk('mi', n);
    if (MEMO_GREEK[n]) return mk('mi', MEMO_GREEK[n]);
    if (MEMO_SYM[n] != null) return mk(/^[a-z]+$/i.test(n) || n === '|' ? 'mo' : 'mtext', MEMO_SYM[n]);
    return mk('mtext', '\\' + n);
  }
  const m = mk('math'); if (display) m.setAttribute('display', 'block');
  try { m.append(parseUntil([])); } catch { m.replaceChildren(mk('mtext', String(tex).slice(0, 200))); }
  return m;
}

/* ============================== Diagrammes (organigrammes, schémas de processus) ============================== */
function memoDiagram(src) {
  const SV = 'http://www.w3.org/2000/svg', mk = (t, at, txt) => { const e = document.createElementNS(SV, t); for (const k in at || {}) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; return e; };
  const lines = String(src || '').replace(/\r/g, '').split('\n').map(l => l.replace(/%%.*$/, '').trim()).filter(Boolean).slice(0, 400); let dir = 'TD';
  const nodes = new Map(), edges = [];
  const cleanT = t => String(t || '').replace(/^["']|["']$/g, '').replace(/<br\s*\/?>/gi, '\n').slice(0, 120);
  const nodeOf = tok => {
    const m = /^([^\s\[\](){}|]+)\s*(?:\[\[?([\s\S]*?)\]?\]|\(\(([\s\S]*)\)\)|\(([\s\S]*)\)|\{([\s\S]*)\})?\s*$/.exec(tok.trim()); if (!m) return null;
    const id = m[1], shape = m[2] != null ? 'rect' : m[3] != null ? 'circle' : m[4] != null ? 'round' : m[5] != null ? 'diamond' : null, label = cleanT(m[2] ?? m[3] ?? m[4] ?? m[5] ?? '');
    let n = nodes.get(id); if (!n) { n = { id, label: label || id, shape: shape || 'rect' }; nodes.set(id, n); } else if (shape) { n.shape = shape; n.label = label || n.label; }
    return n;
  };
  const ARROW = /\s*(-->|---|-\.->|==>|-\.-|===)\s*(?:\|([^|]*)\|)?\s*/;
  for (const ln of lines) {
    const h = /^(?:graph|flowchart)\s+(TD|TB|LR|RL|BT)\b/i.exec(ln); if (h) { dir = h[1].toUpperCase() === 'TB' ? 'TD' : h[1].toUpperCase(); continue; }
    if (/^(subgraph|end|classDef|class|style|linkStyle|click)\b/.test(ln)) continue;
    const parts = ln.split(ARROW); if (parts.length === 1) { nodeOf(ln); continue; }
    for (let i = 0; i + 2 < parts.length + 0; i += 3) { const a = nodeOf(parts[i]), b = nodeOf(parts[i + 3] ?? ''); if (a && b) edges.push({ a: a.id, b: b.id, arrow: /^(-->|-\.->|==>)$/.test(parts[i + 1]), label: cleanT(parts[i + 2] || '') }); if (i + 3 >= parts.length - 1) break; }
  }
  const list = [...nodes.values()].slice(0, 120); if (!list.length) return mk('svg', { width: 10, height: 10 });
  const CW = 7.6, LH = 17, horiz = dir === 'LR' || dir === 'RL';
  for (const n of list) { const ls = n.label.split('\n'), tw = Math.max(...ls.map(x => x.length)) * CW; n.ls = ls; n.w = Math.max(n.shape === 'circle' ? 64 : 80, tw + (n.shape === 'diamond' ? 60 : 28)); n.h = Math.max(40, ls.length * LH + (n.shape === 'diamond' ? 34 : 18)); if (n.shape === 'circle') n.w = n.h = Math.max(n.w, n.h); }
  /* rangs : plus long chemin depuis les sources, arêtes de retour (cycles) ignorées */
  const out = new Map(list.map(n => [n.id, []])), ind = new Map(list.map(n => [n.id, 0]));
  for (const e of edges) if (out.has(e.a) && out.has(e.b) && e.a !== e.b) { out.get(e.a).push(e.b); }
  const rank = new Map(), state = new Map(), back = new Set();
  const dfs = id => { state.set(id, 1); for (const b of out.get(id)) { if (state.get(b) === 1) { back.add(id + '>' + b); continue; } if (!state.has(b)) dfs(b); } state.set(id, 2); };
  for (const n of list) if (!state.has(n.id)) dfs(n.id);
  for (const e of edges) if (out.has(e.a) && out.has(e.b) && e.a !== e.b && !back.has(e.a + '>' + e.b)) ind.set(e.b, ind.get(e.b) + 1);
  const q = list.filter(n => !ind.get(n.id)).map(n => n.id); list.forEach(n => rank.set(n.id, 0));
  for (let i = 0; i < q.length; i++) { const a = q[i]; for (const b of out.get(a)) { if (back.has(a + '>' + b)) continue; rank.set(b, Math.max(rank.get(b), rank.get(a) + 1)); ind.set(b, ind.get(b) - 1); if (ind.get(b) === 0) q.push(b); } }
  const R = []; for (const n of list) (R[rank.get(n.id)] = R[rank.get(n.id)] || []).push(n);
  const GA = 64, GC = 30, along = n => horiz ? n.w : n.h, across = n => horiz ? n.h : n.w;
  let a0 = 20; const widths = R.map(r => r.reduce((s, n) => s + across(n), 0) + GC * (r.length - 1)), W = Math.max(...widths);
  R.forEach((r, i) => { const A = Math.max(...r.map(along)); let c = 20 + (W - widths[i]) / 2; for (const n of r) { n.a = a0 + (A - along(n)) / 2; n.c = c; c += across(n) + GC; } a0 += A + GA; });
  for (const n of list) { n.x = horiz ? n.a : n.c; n.y = horiz ? n.c : n.a; n.cx = n.x + n.w / 2; n.cy = n.y + n.h / 2; }
  let width = Math.max(...list.map(n => n.x + n.w)) + 20, height = Math.max(...list.map(n => n.y + n.h)) + 20;
  if (dir === 'RL') for (const n of list) { n.x = width - n.x - n.w; n.cx = n.x + n.w / 2; }
  if (dir === 'BT') for (const n of list) { n.y = height - n.y - n.h; n.cy = n.y + n.h / 2; }
  const svg = mk('svg', { viewBox: `0 0 ${Math.ceil(width)} ${Math.ceil(height)}`, width: Math.ceil(width), height: Math.ceil(height), role: 'img', 'aria-label': 'Diagramme', style: 'max-width:100%;height:auto;font:14px system-ui,sans-serif' });
  const defs = mk('defs'), mkr = mk('marker', { id: 'pbarr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' }); mkr.append(mk('path', { d: 'M0 0 10 5 0 10z', fill: '#7d93b8' })); defs.append(mkr); svg.append(defs);
  const clip = (n, tx, ty) => { const dx = tx - n.cx, dy = ty - n.cy; if (!dx && !dy) return [n.cx, n.cy]; const hw = n.w / 2, hh = n.h / 2; let k; if (n.shape === 'circle') k = (hw) / Math.hypot(dx, dy); else if (n.shape === 'diamond') k = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh); else k = Math.min(Math.abs(dx) > 0 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 0 ? hh / Math.abs(dy) : 1e9); return [n.cx + dx * k, n.cy + dy * k]; };
  const lab = [];
  for (const e of edges) {
    const A = nodes.get(e.a), B = nodes.get(e.b); if (!A || !B || !list.includes(A) || !list.includes(B)) continue;
    if (A === B) { const p = mk('path', { d: `M${A.x + A.w} ${A.cy - 8} h22 v-${A.h / 2 + 10} h-${A.w / 2 + 22} v${A.h / 2 + 2}`, fill: 'none', stroke: '#7d93b8', 'stroke-width': 1.6 }); if (e.arrow) p.setAttribute('marker-end', 'url(#pbarr)'); svg.append(p); continue; }
    const [x1, y1] = clip(A, B.cx, B.cy), [x2, y2] = clip(B, A.cx, A.cy), p = mk('line', { x1, y1, x2, y2, stroke: '#7d93b8', 'stroke-width': 1.6 }); if (e.arrow) p.setAttribute('marker-end', 'url(#pbarr)'); svg.append(p);
    if (e.label) lab.push([(x1 + x2) / 2, (y1 + y2) / 2, e.label]);
  }
  for (const n of list) {
    const g = mk('g'), at = { fill: '#f3f6fb', stroke: '#4b648a', 'stroke-width': 1.6 };
    if (n.shape === 'diamond') g.append(mk('polygon', { ...at, points: `${n.cx},${n.y} ${n.x + n.w},${n.cy} ${n.cx},${n.y + n.h} ${n.x},${n.cy}` }));
    else if (n.shape === 'circle') g.append(mk('ellipse', { ...at, cx: n.cx, cy: n.cy, rx: n.w / 2, ry: n.h / 2 }));
    else g.append(mk('rect', { ...at, x: n.x, y: n.y, width: n.w, height: n.h, rx: n.shape === 'round' ? n.h / 2 : 6 }));
    n.ls.forEach((l, i) => g.append(mk('text', { x: n.cx, y: n.cy + (i - (n.ls.length - 1) / 2) * LH + 5, 'text-anchor': 'middle', fill: '#12203a' }, l)));
    svg.append(g);
  }
  for (const [x, y, t] of lab) { const w = t.length * 7 + 10, g = mk('g'); g.append(mk('rect', { x: x - w / 2, y: y - 10, width: w, height: 20, rx: 4, fill: '#f3f6fb', stroke: '#b9c6dc' }), mk('text', { x, y: y + 5, 'text-anchor': 'middle', fill: '#12203a', 'font-size': 12 }, t)); svg.append(g); }
  return svg;
}

/* ============================== Dessin à main levée et annotation d'image ============================== */
/* memoDraw({ bg: <img> }) → Promise<Blob PNG | null> */
function memoDraw(o = {}) {
  return new Promise(res => {
    const bg = o.bg || null; let W = 1200, H = 700;
    if (bg) { W = bg.naturalWidth; H = bg.naturalHeight; const k = Math.min(1, 1800 / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k); }
    const cv = el('canvas', { width: W, height: H, className: 'pb-dcv' }), cx = cv.getContext('2d');
    let tool = 'pen', col = '#e03131', size = 4, shapes = [], redo = [], cur = null;
    const rend = () => {
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); if (bg) cx.drawImage(bg, 0, 0, W, H);
      for (const s of cur ? [...shapes, cur] : shapes) draw(s);
    };
    const draw = s => {
      cx.save(); cx.strokeStyle = s.c; cx.fillStyle = s.c; cx.lineWidth = s.w; cx.lineCap = cx.lineJoin = 'round'; if (s.t === 'hl') { cx.globalAlpha = .35; cx.lineWidth = s.w * 4; cx.lineCap = 'butt'; }
      if (s.t === 'pen' || s.t === 'hl') { cx.beginPath(); s.p.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); if (s.p.length === 1) cx.lineTo(s.p[0][0] + .1, s.p[0][1]); cx.stroke(); }
      else if (s.t === 'line' || s.t === 'arrow') {
        cx.beginPath(); cx.moveTo(s.x, s.y); cx.lineTo(s.x2, s.y2); cx.stroke();
        if (s.t === 'arrow') { const a = Math.atan2(s.y2 - s.y, s.x2 - s.x), L = 10 + s.w * 3; cx.beginPath(); cx.moveTo(s.x2, s.y2); cx.lineTo(s.x2 - L * Math.cos(a - .42), s.y2 - L * Math.sin(a - .42)); cx.lineTo(s.x2 - L * Math.cos(a + .42), s.y2 - L * Math.sin(a + .42)); cx.closePath(); cx.fill(); }
      }
      else if (s.t === 'rect') cx.strokeRect(Math.min(s.x, s.x2), Math.min(s.y, s.y2), Math.abs(s.x2 - s.x), Math.abs(s.y2 - s.y));
      else if (s.t === 'ell') { cx.beginPath(); cx.ellipse((s.x + s.x2) / 2, (s.y + s.y2) / 2, Math.abs(s.x2 - s.x) / 2, Math.abs(s.y2 - s.y) / 2, 0, 0, 7); cx.stroke(); }
      else if (s.t === 'text') { cx.font = '600 ' + (s.w * 4 + 12) + 'px system-ui,sans-serif'; cx.textBaseline = 'top'; s.txt.split('\n').forEach((l, i) => cx.fillText(l, s.x, s.y + i * (s.w * 4 + 16))); }
      cx.restore();
    };
    const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    const dseg = (px, py, x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0; return Math.hypot(px - x1 - t * dx, py - y1 - t * dy); };
    const hit = (s, x, y) => { const tol = s.w + 10; if (s.t === 'pen' || s.t === 'hl') return s.p.some(([a, b], i) => dseg(x, y, a, b, (s.p[i + 1] || [a, b])[0], (s.p[i + 1] || [a, b])[1]) < tol + (s.t === 'hl' ? s.w * 2 : 0)); if (s.t === 'line' || s.t === 'arrow') return dseg(x, y, s.x, s.y, s.x2, s.y2) < tol; if (s.t === 'text') return x >= s.x && x <= s.x + 400 && y >= s.y && y <= s.y + (s.w * 4 + 16) * s.txt.split('\n').length; return x >= Math.min(s.x, s.x2) - tol && x <= Math.max(s.x, s.x2) + tol && y >= Math.min(s.y, s.y2) - tol && y <= Math.max(s.y, s.y2) + tol; };
    cv.onpointerdown = async e => {
      if (e.button) return; e.preventDefault(); const [x, y] = pt(e);
      if (tool === 'erase') { for (let i = shapes.length - 1; i >= 0; i--) if (hit(shapes[i], x, y)) { shapes.splice(i, 1); redo = []; rend(); break; } return; }
      if (tool === 'text') { const v = await dialog('Texte à écrire sur le dessin', [{ k: 't', type: 'textarea', label: 'Texte', max: 400, req: true, rows: 3 }], 'Ajouter'); if (v) { shapes.push({ t: 'text', x, y, txt: v.t, c: col, w: Math.max(2, size / 2) }); redo = []; rend(); } return; }
      cv.setPointerCapture(e.pointerId); cur = tool === 'pen' || tool === 'hl' ? { t: tool, p: [[x, y]], c: col, w: size } : { t: tool, x, y, x2: x, y2: y, c: col, w: size }; rend();
    };
    cv.onpointermove = e => { if (!cur) return; const [x, y] = pt(e); if (cur.p) cur.p.push([x, y]); else { cur.x2 = x; cur.y2 = y; } rend(); };
    const up = () => { if (!cur) return; shapes.push(cur); cur = null; redo = []; rend(); };
    cv.onpointerup = up; cv.onpointercancel = up;
    const TB = [['pen', '✎', 'Crayon'], ['hl', '▮', 'Surligneur'], ['line', '╱', 'Ligne'], ['arrow', '➚', 'Flèche'], ['rect', '▭', 'Rectangle'], ['ell', '◯', 'Ellipse'], ['text', 'T', 'Texte'], ['erase', '⌫', 'Gomme (touchez un trait pour le retirer)']];
    const tb = TB.map(([k, g, t]) => el('button', { type: 'button', className: 'pb-t' + (k === tool ? ' on' : ''), title: t, 'aria-label': t, textContent: g, onclick: e => { tool = k; tb.forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }));
    const colors = ['#e03131', '#f76707', '#f59f00', '#2f9e44', '#1971c2', '#6741d9', '#000000', '#ffffff'], cs = colors.map(c => el('button', { type: 'button', className: 'pb-sw', style: 'background:' + c, title: c, 'aria-label': c, onclick: () => { col = c; ci.value = c; } })), ci = el('input', { type: 'color', value: col, 'aria-label': 'Couleur', oninput: () => { col = ci.value; } });
    const sz = el('select', { 'aria-label': 'Épaisseur', onchange: () => { size = +sz.value; } }); for (const n of [2, 4, 8, 14, 24]) sz.append(el('option', { value: n, textContent: n + ' px', nt: 1 })); sz.value = 4;
    const done = v => { ov.remove(); res(v); };
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(null); } }, el('div', { className: 'dlg pb-drw', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Dessin') },
      el('h3', { textContent: bg ? 'Annoter l’image' : 'Dessin' }),
      el('div', { className: 'pb-dtb row tight' }, ...tb, el('span', { className: 'pb-dsp' }), ...cs, ci, sz, el('span', { className: 'pb-dsp' }),
        btn('', 'undo', () => { if (shapes.length) { redo.push(shapes.pop()); rend(); } }, 'sm', 'Annuler le dernier trait'), btn('', 'redo', () => { if (redo.length) { shapes.push(redo.pop()); rend(); } }, 'sm', 'Rétablir'), btn('', 'trash', () => { if (shapes.length) { redo = []; shapes = []; rend(); } }, 'sm dng', 'Tout effacer')),
      el('div', { className: 'pb-dcw' }, cv),
      el('div', { className: 'row end' }, btn('Annuler', '', () => done(null)), btn('Insérer', 'check', () => cv.toBlob(b => done(b), 'image/png'), 'pri'))));
    document.body.append(ov); rend();
  });
}

/* ============================== Markdown → HTML (pour le mode « source Markdown ») ============================== */
function memoMdToHtml(md) {
  const E = memoEsc;
  const inl = t => {
    const keep = []; t = String(t).replace(/`([^`]+)`/g, (_, c) => { keep.push('<code>' + E(c) + '</code>'); return '\u0001' + (keep.length - 1) + '\u0001'; });
    t = E(t).replace(/!?\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, a, u) => { const h = memoSafeHref(u.replace(/&amp;/g, '&')); return m[0] === '!' || !h ? a : '<a href="' + E(h) + '">' + a + '</a>'; })
      .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => '<b>' + (a || b) + '</b>').replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_([^_\s][^_]*)_(?!\w)/g, '$1<i>$2</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
    return t.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]);
  };
  const L = String(md || '').replace(/\r/g, '').split('\n'), out = []; let i = 0;
  const isTbl = (a, b) => a && b && /\|/.test(a) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(b);
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  while (i < L.length) {
    const l = L[i]; let m;
    if ((m = /^```\s*([\w+#.-]*)\s*$/.exec(l))) { const buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]); i++; out.push('<pre' + (m[1] && m[1].length < 15 ? ' data-lang="' + E(m[1].toLowerCase()) + '"' : '') + '>' + E(buf.join('\n')) + '</pre>'); continue; }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { out.push('<h' + m[1].length + '>' + inl(m[2]) + '</h' + m[1].length + '>'); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(l)) { const buf = []; while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, '')); out.push('<blockquote>' + buf.map(inl).join('<br>') + '</blockquote>'); continue; }
    if (isTbl(l, L[i + 1])) { const hd = cells(l); i += 2; const rows = []; while (i < L.length && /\|/.test(L[i]) && L[i].trim()) rows.push(cells(L[i++])); out.push('<table class="bt"><tbody><tr>' + hd.map(c => '<th>' + (inl(c) || '<br>') + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + hd.map((_, j) => '<td>' + (inl(r[j] || '') || '<br>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>'); continue; }
    if (/^\s*([-*+]|\d{1,3}[.)])\s+/.test(l)) {
      const items = []; while (i < L.length && /^\s*([-*+]|\d{1,3}[.)])\s+/.test(L[i])) { const mm = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(L[i++]); items.push({ d: Math.min(4, Math.floor(mm[1].replace(/\t/g, '  ').length / 2)), o: /\d/.test(mm[2]), t: mm[3] }); }
      let h = '', stack = []; const close = d => { while (stack.length > d) { h += '</li></' + stack.pop() + '>'; } };
      for (const it of items) {
        let chk = '', t = it.t, on = false; const c = /^\[( |x|X)\]\s+(.*)$/.exec(t); if (c) { chk = ' class="chk"'; on = c[1] !== ' '; t = c[2]; }
        if (it.d + 1 > stack.length) { while (stack.length < it.d + 1) { const tag = it.o ? 'ol' : 'ul'; h += '<' + tag + (stack.length === it.d ? chk : '') + '>'; stack.push(tag); } } else { close(it.d + 1); h += '</li>'; }
        h += '<li' + (on ? ' class="on"' : '') + '>' + inl(t);
      }
      close(0); out.push(h); continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = []; while (i < L.length && L[i].trim() && !/^(#{1,4}\s|```|>\s?|\s*([-*+]|\d{1,3}[.)])\s+)/.test(L[i]) && !isTbl(L[i], L[i + 1])) buf.push(L[i++]);
    out.push('<p>' + buf.map(inl).join('<br>') + '</p>');
  }
  return memoClean(out.join('')) || '<p><br></p>';
}

/* ============================== Modèles de notes ============================== */
const MEMO_TPL = [
  { n: 'Compte rendu de réunion', t: 'n', h: '<h1>Compte rendu de réunion</h1><p><b>Date :</b> {date}</p><p><b>Participants :</b> </p><h2>Ordre du jour</h2><ol><li><br></li></ol><h2>Décisions</h2><ul><li><br></li></ul><h2>Actions à mener</h2><ul class="chk"><li><br></li></ul>' },
  { n: 'Liste de courses', t: 'n', h: '<h1>Courses du {date}</h1><ul class="chk"><li>Fruits et légumes</li><li>Pain</li><li>Produits laitiers</li><li><br></li></ul>' },
  { n: 'Journal du jour', t: 'n', h: '<h1>{date}</h1><h2>Ce qui s’est bien passé</h2><p><br></p><h2>Ce qui peut être amélioré</h2><p><br></p><h2>Demain</h2><ul class="chk"><li><br></li></ul>' },
  { n: 'Projet', t: 'n', h: '<h1>Projet : </h1><div class="pbo info"><p>Objectif : </p></div><h2>Étapes</h2><ul class="chk"><li><br></li></ul><h2>Ressources</h2><ul><li><br></li></ul><h2>Échéances</h2><table class="bt"><tbody><tr><th>Étape</th><th>Responsable</th><th>Date</th></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>' },
  { n: 'Voyage : liste à préparer', t: 'n', h: '<h1>Voyage : </h1><h2>Documents</h2><ul class="chk"><li>Pièce d’identité / passeport</li><li>Billets et réservations</li><li>Assurance</li></ul><h2>Valise</h2><ul class="chk"><li><br></li></ul><h2>Avant de partir</h2><ul class="chk"><li>Fermer l’eau et le gaz</li><li>Prévenir la banque</li></ul>' },
  { n: 'Tâche avec étapes', t: 'k', h: '<p>Description :</p><p><br></p><h3>Étapes</h3><ul class="chk"><li><br></li></ul>' },
  { n: 'Fiche de cours / étude', t: 'n', h: '<h1>Sujet : </h1><div class="pbo tip"><p>À retenir : </p></div><h2>Notions clés</h2><ul><li><br></li></ul><h2>Exemples</h2><p><br></p><h2>Questions</h2><ol><li><br></li></ol>' }
];
const memoTplFill = h => String(h).replace(/\{date\}/g, new Date().toLocaleDateString(typeof LANG !== 'undefined' && LANG && LANG !== 'tet' ? LANG : 'pt', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));

/* ============================== Formules de tableau (comme Excel) ==============================
   Évaluateur sûr (aucun eval) : références A1, plages A1:B3, + - * / ^ & % comparaisons, fonctions en français ou en anglais.
   memoCalc(texte, get) → nombre | texte | booléen | { e: '#ERREUR' } ; get(col, ligne) rend la valeur déjà évaluée d’une cellule (ou undefined hors du tableau). */
const MEMO_CALC_ERR = (e) => ({ e });
const MEMO_FN_ALIAS = { SOMME: 'SUM', MOYENNE: 'AVERAGE', AVG: 'AVERAGE', NB: 'COUNT', NBVAL: 'COUNTA', ARRONDI: 'ROUND', 'ARRONDI.SUP': 'ROUNDUP', 'ARRONDI.INF': 'ROUNDDOWN', RACINE: 'SQRT', PUISSANCE: 'POWER', ENT: 'INT', SI: 'IF', ET: 'AND', OU: 'OR', NON: 'NOT', CONCATENER: 'CONCAT', NBCAR: 'LEN', MAJUSCULE: 'UPPER', MINUSCULE: 'LOWER', PRODUIT: 'PRODUCT', MEDIANE: 'MEDIAN', AUJOURDHUI: 'TODAY', 'NB.SI': 'COUNTIF', 'SOMME.SI': 'SUMIF', SIERREUR: 'IFERROR', VRAI: 'TRUE', FAUX: 'FALSE', MAX: 'MAX', MIN: 'MIN', ABS: 'ABS', MOD: 'MOD', PI: 'PI', SIGNE: 'SIGN', GAUCHE: 'LEFT', DROITE: 'RIGHT', SUPPRESPACE: 'TRIM', 'MOYENNE.SI': 'AVERAGEIF', 'NB.VIDE': 'COUNTBLANK', ANNEE: 'YEAR', MOIS: 'MONTH', JOUR: 'DAY', MAINTENANT: 'NOW', STXT: 'MID' };
/* catalogue des fonctions (recherche dans la fenêtre « Formule ») : [nom FR, nom EN, catégorie, syntaxe, description, exemple] */
const MEMO_FN_DOC = [
  ['SOMME', 'SUM', 'Maths', 'SOMME(nombre1; nombre2; …)', 'Additionne des nombres, des cellules ou une plage.', '=SOMME(B2:B9)'],
  ['PRODUIT', 'PRODUCT', 'Maths', 'PRODUIT(nombre1; nombre2; …)', 'Multiplie les nombres entre eux.', '=PRODUIT(A1:A4)'],
  ['ARRONDI', 'ROUND', 'Maths', 'ARRONDI(nombre; décimales)', 'Arrondit au nombre de décimales voulu.', '=ARRONDI(A1/3;2)'],
  ['ARRONDI.SUP', 'ROUNDUP', 'Maths', 'ARRONDI.SUP(nombre; décimales)', 'Arrondit toujours vers le haut (loin de zéro).', '=ARRONDI.SUP(2,31;1)'],
  ['ARRONDI.INF', 'ROUNDDOWN', 'Maths', 'ARRONDI.INF(nombre; décimales)', 'Arrondit toujours vers le bas (vers zéro).', '=ARRONDI.INF(2,39;1)'],
  ['ENT', 'INT', 'Maths', 'ENT(nombre)', 'Partie entière : arrondit à l’entier inférieur.', '=ENT(7,8)'],
  ['ABS', 'ABS', 'Maths', 'ABS(nombre)', 'Valeur absolue (sans le signe moins).', '=ABS(A1-B1)'],
  ['SIGNE', 'SIGN', 'Maths', 'SIGNE(nombre)', 'Donne 1 si positif, -1 si négatif, 0 si nul.', '=SIGNE(A1)'],
  ['RACINE', 'SQRT', 'Maths', 'RACINE(nombre)', 'Racine carrée d’un nombre positif.', '=RACINE(A1)'],
  ['PUISSANCE', 'POWER', 'Maths', 'PUISSANCE(nombre; exposant)', 'Élève un nombre à une puissance (comme ^).', '=PUISSANCE(2;10)'],
  ['MOD', 'MOD', 'Maths', 'MOD(nombre; diviseur)', 'Reste de la division.', '=MOD(17;5)'],
  ['LN', 'LN', 'Maths', 'LN(nombre)', 'Logarithme népérien.', '=LN(A1)'],
  ['LOG10', 'LOG10', 'Maths', 'LOG10(nombre)', 'Logarithme en base 10.', '=LOG10(1000)'],
  ['EXP', 'EXP', 'Maths', 'EXP(nombre)', 'e élevé à la puissance du nombre.', '=EXP(1)'],
  ['PI', 'PI', 'Maths', 'PI()', 'Le nombre π (3,14159…).', '=PI()*A1^2'],
  ['MOYENNE', 'AVERAGE', 'Statistiques', 'MOYENNE(nombre1; nombre2; …)', 'Moyenne des nombres (les cellules vides ou textes sont ignorés).', '=MOYENNE(B2:B9)'],
  ['MEDIANE', 'MEDIAN', 'Statistiques', 'MEDIANE(nombre1; …)', 'Valeur du milieu d’une série triée.', '=MEDIANE(B2:B9)'],
  ['MIN', 'MIN', 'Statistiques', 'MIN(nombre1; …)', 'Plus petite valeur.', '=MIN(B2:B9)'],
  ['MAX', 'MAX', 'Statistiques', 'MAX(nombre1; …)', 'Plus grande valeur.', '=MAX(B2:B9)'],
  ['NB', 'COUNT', 'Statistiques', 'NB(plage)', 'Compte les cellules qui contiennent un nombre.', '=NB(B2:B9)'],
  ['NBVAL', 'COUNTA', 'Statistiques', 'NBVAL(plage)', 'Compte les cellules non vides.', '=NBVAL(A1:A9)'],
  ['NB.VIDE', 'COUNTBLANK', 'Statistiques', 'NB.VIDE(plage)', 'Compte les cellules vides.', '=NB.VIDE(A1:A9)'],
  ['NB.SI', 'COUNTIF', 'Statistiques', 'NB.SI(plage; critère)', 'Compte les cellules qui répondent à un critère (">5", "=oui", "<>0").', '=NB.SI(B2:B9;">10")'],
  ['SOMME.SI', 'SUMIF', 'Statistiques', 'SOMME.SI(plage; critère; plage_somme)', 'Additionne les cellules qui répondent à un critère.', '=SOMME.SI(A2:A9;"Pain";B2:B9)'],
  ['MOYENNE.SI', 'AVERAGEIF', 'Statistiques', 'MOYENNE.SI(plage; critère; plage_moyenne)', 'Moyenne des cellules qui répondent à un critère.', '=MOYENNE.SI(A2:A9;"Pain";B2:B9)'],
  ['SI', 'IF', 'Logique', 'SI(test; si_vrai; si_faux)', 'Renvoie une valeur ou une autre selon un test.', '=SI(A1>10;"grand";"petit")'],
  ['ET', 'AND', 'Logique', 'ET(test1; test2; …)', 'Vrai si tous les tests sont vrais.', '=ET(A1>0;B1>0)'],
  ['OU', 'OR', 'Logique', 'OU(test1; test2; …)', 'Vrai si au moins un test est vrai.', '=OU(A1>0;B1>0)'],
  ['NON', 'NOT', 'Logique', 'NON(test)', 'Inverse un résultat vrai / faux.', '=NON(A1>5)'],
  ['SIERREUR', 'IFERROR', 'Logique', 'SIERREUR(valeur; si_erreur)', 'Remplace une erreur (division par zéro…) par une valeur de votre choix.', '=SIERREUR(A1/B1;0)'],
  ['CONCATENER', 'CONCAT', 'Texte', 'CONCATENER(texte1; texte2; …)', 'Assemble plusieurs textes ou valeurs (comme &).', '=CONCATENER(A1;" ";B1)'],
  ['NBCAR', 'LEN', 'Texte', 'NBCAR(texte)', 'Nombre de caractères d’un texte.', '=NBCAR(A1)'],
  ['MAJUSCULE', 'UPPER', 'Texte', 'MAJUSCULE(texte)', 'Convertit en majuscules.', '=MAJUSCULE(A1)'],
  ['MINUSCULE', 'LOWER', 'Texte', 'MINUSCULE(texte)', 'Convertit en minuscules.', '=MINUSCULE(A1)'],
  ['GAUCHE', 'LEFT', 'Texte', 'GAUCHE(texte; nombre)', 'Premiers caractères d’un texte.', '=GAUCHE(A1;3)'],
  ['DROITE', 'RIGHT', 'Texte', 'DROITE(texte; nombre)', 'Derniers caractères d’un texte.', '=DROITE(A1;3)'],
  ['SUPPRESPACE', 'TRIM', 'Texte', 'SUPPRESPACE(texte)', 'Supprime les espaces en trop.', '=SUPPRESPACE(A1)'],
  ['AUJOURDHUI', 'TODAY', 'Date', 'AUJOURDHUI()', 'Date du jour (AAAA-MM-JJ).', '=AUJOURDHUI()'],
  ['MAINTENANT', 'NOW', 'Date', 'MAINTENANT()', 'Date et heure actuelles.', '=MAINTENANT()'],
  ['ANNEE', 'YEAR', 'Date', 'ANNEE(date)', 'Année d’une date (AAAA-MM-JJ ou JJ/MM/AAAA).', '=ANNEE(A1)'],
  ['MOIS', 'MONTH', 'Date', 'MOIS(date)', 'Numéro du mois d’une date.', '=MOIS(A1)'],
  ['JOUR', 'DAY', 'Date', 'JOUR(date)', 'Numéro du jour d’une date.', '=JOUR(A1)'],
  ['QUOTIENT', 'QUOTIENT', 'Maths', 'QUOTIENT(nombre; diviseur)', 'Résultat entier d’une division (sans le reste).', '=QUOTIENT(17;5)'],
  ['STXT', 'MID', 'Texte', 'STXT(texte; début; nombre)', 'Extrait des caractères au milieu d’un texte.', '=STXT(A1;2;3)']
];
/* Explications « pour quelqu’un qui est nul en calcul » : [à quoi ça sert, exemple (sur le tableau d’exemple DEMO), l’exemple expliqué, mots-clés de recherche]. Elles restent en français. */
const MEMO_DEMO = [['Pain', '10', 'Payé'], ['Lait', '20', 'Non payé'], ['Café', '30', 'Payé'], ['Thé', '', 'Payé']];   // A1:C4 du tableau d’exemple
const MEMO_FN_SIMPLE = {
  'SOMME': ['Additionne des nombres. Idéal pour faire le total d’une colonne ou d’une ligne.', '=SOMME(B1:B4)', 'On additionne les cellules de B1 à B4 : 10 + 20 + 30 = 60 (la case vide ne compte pas).', 'total additionner ajouter somme plus cumul'],
  'PRODUIT': ['Multiplie des nombres entre eux.', '=PRODUIT(B1:B3)', '10 × 20 × 30 = 6000.', 'multiplier fois produit'],
  'ARRONDI': ['Garde seulement quelques chiffres après la virgule (arrondi normal).', '=ARRONDI(B1/3;2)', '10 ÷ 3 = 3,3333… On garde 2 chiffres après la virgule : 3,33.', 'arrondir virgule decimales chiffres'],
  'ARRONDI.SUP': ['Arrondit toujours vers le haut.', '=ARRONDI.SUP(B1/3;1)', '10 ÷ 3 = 3,33… Arrondi vers le haut avec 1 chiffre après la virgule : 3,4.', 'arrondir haut superieur'],
  'ARRONDI.INF': ['Arrondit toujours vers le bas.', '=ARRONDI.INF(B1/3;1)', '10 ÷ 3 = 3,33… Arrondi vers le bas avec 1 chiffre après la virgule : 3,3.', 'arrondir bas inferieur'],
  'ENT': ['Garde seulement la partie avant la virgule.', '=ENT(B1/3)', '10 ÷ 3 = 3,33… On ne garde que 3.', 'entier partie entiere virgule'],
  'ABS': ['Enlève le signe moins : donne toujours un nombre positif. Pratique pour un écart.', '=ABS(B1-B2)', '10 − 20 = −10 ; sans le signe moins, il reste 10.', 'absolu positif signe ecart difference'],
  'SIGNE': ['Dit si un nombre est positif (1), négatif (−1) ou nul (0).', '=SIGNE(B1-B2)', '10 − 20 = −10, qui est négatif : le résultat est −1.', 'positif negatif signe'],
  'RACINE': ['Racine carrée : le nombre qui, multiplié par lui-même, donne votre nombre.', '=RACINE(B1*10)', '10 × 10 = 100. La racine de 100 est 10, car 10 × 10 = 100.', 'racine carre'],
  'PUISSANCE': ['Multiplie un nombre par lui-même plusieurs fois (2 puissance 3 = 2 × 2 × 2).', '=PUISSANCE(2;3)', '2 × 2 × 2 = 8.', 'puissance exposant carre cube'],
  'MOD': ['Donne le reste d’une division.', '=MOD(B1;3)', '10 ÷ 3 = 3 et il reste 1 : le résultat est 1.', 'reste modulo division'],
  'LN': ['Logarithme népérien (usage scientifique).', '=LN(1)', 'Le logarithme népérien de 1 est 0.', 'logarithme neperien'],
  'LOG10': ['Logarithme en base 10 : combien de fois on multiplie 10 par lui-même pour obtenir le nombre.', '=LOG10(1000)', '10 × 10 × 10 = 1000, donc le résultat est 3.', 'logarithme'],
  'EXP': ['Exponentielle (usage scientifique) : le nombre e (2,718…) élevé à une puissance.', '=EXP(1)', 'e puissance 1 = 2,718…', 'exponentielle'],
  'PI': ['Donne le nombre π (3,14159…), utile pour les cercles.', '=PI()*2^2', 'Aire d’un cercle de rayon 2 : π × 2 × 2 = 12,566…', 'pi cercle aire'],
  'MOYENNE': ['Calcule la moyenne : on additionne tout, puis on divise par le nombre de valeurs.', '=MOYENNE(B1:B3)', '(10 + 20 + 30) ÷ 3 = 20.', 'moyenne'],
  'MEDIANE': ['La valeur du milieu quand on range les nombres du plus petit au plus grand.', '=MEDIANE(B1:B3)', 'Rangés : 10, 20, 30. Celui du milieu est 20.', 'mediane milieu'],
  'MIN': ['Trouve le plus petit nombre.', '=MIN(B1:B4)', 'Parmi 10, 20 et 30, le plus petit est 10.', 'minimum plus petit'],
  'MAX': ['Trouve le plus grand nombre.', '=MAX(B1:B4)', 'Parmi 10, 20 et 30, le plus grand est 30.', 'maximum plus grand'],
  'NB': ['Compte combien de cellules contiennent un nombre (le texte n’est pas compté).', '=NB(A1:B4)', 'Entre A1 et B4, il y a 3 nombres (10, 20 et 30). Les mots et la case vide ne comptent pas.', 'compter nombres combien'],
  'NBVAL': ['Compte les cellules qui ne sont pas vides (texte ou nombre).', '=NBVAL(B1:B4)', 'Il y a 3 cellules remplies sur 4 : B4 est vide.', 'compter remplies non vides'],
  'NB.VIDE': ['Compte les cellules vides.', '=NB.VIDE(B1:B4)', 'Une seule case est vide (B4) : le résultat est 1.', 'vides compter'],
  'NB.SI': ['Compte combien de cellules contiennent une valeur précise, ou respectent une condition comme >10. Très pratique pour compter les « Payé ».', '=NB.SI(C1:C4;"Payé")', 'Dans C1 à C4, le mot Payé apparaît 3 fois : le résultat est 3.', 'compter si combien condition paye'],
  'SOMME.SI': ['Additionne seulement les montants des lignes qui répondent à une condition.', '=SOMME.SI(C1:C4;"Payé";B1:B4)', 'On regarde la colonne C. Pour chaque « Payé », on additionne le montant de la colonne B : 10 + 30 = 40.', 'additionner si condition total paye'],
  'MOYENNE.SI': ['Moyenne des montants des lignes qui répondent à une condition.', '=MOYENNE.SI(C1:C4;"Payé";B1:B4)', 'Les lignes « Payé » ont pour montants 10 et 30 (B4 est vide) : (10 + 30) ÷ 2 = 20.', 'moyenne si condition'],
  'SI': ['Choisit un résultat ou un autre selon une condition : SI(condition ; résultat si c’est vrai ; résultat sinon).', '=SI(B1>15;"Cher";"Pas cher")', 'B1 vaut 10, ce n’est pas plus grand que 15 : le résultat est « Pas cher ».', 'si condition alors sinon test'],
  'ET': ['Vrai seulement si TOUTES les conditions sont vraies.', '=ET(B1>5;B2>5)', 'B1 est plus grand que 5 et B2 aussi : les deux sont vrais, donc VRAI.', 'et conditions toutes'],
  'OU': ['Vrai si AU MOINS UNE condition est vraie.', '=OU(B1>15;B2>15)', 'B1 > 15 est faux mais B2 > 15 est vrai : il suffit d’une seule, donc VRAI.', 'ou une des conditions'],
  'NON': ['Inverse : vrai devient faux et faux devient vrai.', '=NON(B1>15)', 'B1 > 15 est faux ; l’inverse est VRAI.', 'non contraire inverse'],
  'SIERREUR': ['Remplace un message d’erreur par une valeur de votre choix (par exemple 0).', '=SIERREUR(B1/B4;0)', 'B4 est vide : B1 ÷ B4 donnerait une erreur (division par zéro). On affiche 0 à la place.', 'erreur eviter remplacer division zero'],
  'CONCATENER': ['Colle plusieurs textes bout à bout.', '=CONCATENER(A1;" ";C1)', 'On colle Pain, un espace et Payé : « Pain Payé ».', 'coller assembler texte joindre'],
  'NBCAR': ['Compte les lettres d’un texte (espaces compris).', '=NBCAR(A1)', 'Le mot « Pain » a 4 lettres.', 'longueur lettres caracteres'],
  'MAJUSCULE': ['Met un texte en majuscules.', '=MAJUSCULE(A1)', '« Pain » devient « PAIN ».', 'majuscules'],
  'MINUSCULE': ['Met un texte en minuscules.', '=MINUSCULE(A2)', '« Lait » devient « lait ».', 'minuscules'],
  'GAUCHE': ['Garde les premières lettres d’un texte.', '=GAUCHE(A3;2)', 'Les 2 premières lettres de « Café » : « Ca ».', 'premieres lettres debut gauche'],
  'DROITE': ['Garde les dernières lettres d’un texte.', '=DROITE(A3;2)', 'Les 2 dernières lettres de « Café » : « fé ».', 'dernieres lettres fin droite'],
  'SUPPRESPACE': ['Enlève les espaces en trop au début, à la fin et entre les mots.', '=SUPPRESPACE("  Bonjour   Anna ")', 'Il reste « Bonjour Anna », avec un seul espace entre les mots.', 'espaces nettoyer'],
  'AUJOURDHUI': ['Donne la date du jour (elle change chaque jour).', '=AUJOURDHUI()', 'Affiche la date d’aujourd’hui.', 'date aujourd hui jour'],
  'MAINTENANT': ['Donne la date et l’heure actuelles.', '=MAINTENANT()', 'Affiche la date et l’heure du moment.', 'date heure maintenant'],
  'ANNEE': ['Donne l’année d’une date.', '=ANNEE("2026-12-02")', 'Dans la date du 2 décembre 2026, l’année est 2026.', 'annee date'],
  'MOIS': ['Donne le numéro du mois d’une date (1 = janvier … 12 = décembre).', '=MOIS("2026-12-02")', 'Le 2 décembre 2026 : le mois est le 12.', 'mois date'],
  'JOUR': ['Donne le numéro du jour d’une date.', '=JOUR("2026-12-02")', 'Le 2 décembre 2026 : le jour est le 2.', 'jour date'],
  'QUOTIENT': ['Donne le résultat entier d’une division, sans le reste.', '=QUOTIENT(B3;7)', '30 ÷ 7 = 4 et il reste 2 : on garde seulement 4.', 'division entier'],
  'STXT': ['Prend quelques lettres au milieu d’un texte : STXT(texte ; position de départ ; nombre de lettres).', '=STXT(A3;2;3)', 'Dans « Café », à partir de la 2e lettre, on prend 3 lettres : « afé ».', 'milieu extraire texte']
};
function memoColNum(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
function memoColName(n) { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function memoToNum(v) {   // texte de cellule → nombre (virgule ou point décimal, espaces, %) sinon null
  if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; if (v == null) return null;
  const t = String(v).replace(/[\s  ]/g, '').replace(/,/g, '.'); if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i.test(t)) return null;
  const n = parseFloat(t); return t.endsWith('%') ? n / 100 : n;
}
function memoDecFix(s) {   // virgule décimale à la française : « =5,5*2 » ou « =ARRONDI(2,5;1) » ; avec des « ; » (écriture française), toute virgule entre deux chiffres est décimale ; sinon seulement hors parenthèses
  let q = false, d = 0, semi = false; for (const ch of s) { if (ch === '"') q = !q; else if (!q && ch === ';') { semi = true; break; } }
  let out = ''; q = false;
  for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '"') q = !q; else if (!q) { if (ch === '(') d++; else if (ch === ')') d = Math.max(0, d - 1); else if (ch === ',' && /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '') && (semi || d === 0)) { out += '.'; continue; } } out += ch; }
  return out;
}
function memoCalcWhy(e) {   // explication d’une erreur en français simple
  return ({ '#DIV/0!': 'Division par zéro : le diviseur est 0 ou une cellule vide.', '#VALEUR!': 'Une cellule contient du texte alors qu’un nombre est attendu.', '#NOM?': 'Nom de fonction inconnu : vérifiez l’orthographe (SOMME, MOYENNE, NB.SI…).', '#REF!': 'Cellule introuvable : elle est en dehors du tableau.', '#NOMBRE!': 'Résultat impossible (racine ou logarithme d’un nombre négatif, nombre trop grand…).', '#CYCLE!': 'La formule se mord la queue : elle dépend de sa propre cellule.', '#ERREUR': 'Formule mal écrite : vérifiez les parenthèses, les points-virgules ; et les guillemets " ".' })[e] || 'Formule incorrecte.';
}
function memoCalc(src, get) {
  const s = memoDecFix(String(src || '').replace(/^\s*=/, '')); if (s.length > 400) return MEMO_CALC_ERR('#ERREUR');
  const T = []; const re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|"((?:[^"]|"")*)"|(\$?[A-Za-z]{1,3}\$?\d{1,4})(?::(\$?[A-Za-z]{1,3}\$?\d{1,4}))?(?![\w(])|([A-Za-z_][A-Za-z0-9_.]*)\s*(\()?|(<=|>=|<>|[-+*\/^&=<>%(),;:]))/y; let p = 0;
  while (p < s.length) { re.lastIndex = p; const m = re.exec(s); if (!m) { if (/^\s*$/.test(s.slice(p))) break; return MEMO_CALC_ERR('#ERREUR'); } p = re.lastIndex;
    if (m[1] != null) T.push({ t: 'n', v: parseFloat(m[1]) }); else if (m[2] != null) T.push({ t: 's', v: m[2].replace(/""/g, '"') });
    else if (m[3]) T.push({ t: 'r', a: m[3], b: m[4] || null }); else if (m[5]) { const nm = m[5].toUpperCase(); T.push(m[6] ? { t: 'f', v: nm } : { t: 'id', v: nm }); if (m[6]) T.push({ t: 'o', v: '(' }); } else T.push({ t: 'o', v: m[7] === ';' ? ',' : m[7] }); }
  let i = 0, steps = 0; const pk = () => T[i], isO = v => T[i] && T[i].t === 'o' && T[i].v === v, ER = e => { throw MEMO_CALC_ERR(e); };
  const cellOf = a => { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,4})$/.exec(a); return [memoColNum(m[1]), +m[2] - 1]; };
  const one = v => { if (v && v.e) throw v; return v; };
  const getCell = (c, r) => { const v = get(c, r); if (v === undefined) ER('#REF!'); if (v && v.e) throw v; return v; };
  const rangeVals = (a, b) => { const [c1, r1] = cellOf(a), [c2, r2] = cellOf(b), out = []; for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) { if (++steps > 20000) ER('#ERREUR'); out.push(getCell(c, r)); } return out; };
  const num = v => { v = one(v); if (v === '' || v == null) return 0; const n = memoToNum(v); if (n == null) ER('#VALEUR!'); return n; };
  const str = v => { v = one(v); return v == null ? '' : typeof v === 'boolean' ? (v ? 'VRAI' : 'FAUX') : String(v); };
  const flat = args => args.flatMap(a => Array.isArray(a) ? a : [a]);
  const nums = args => flat(args).map(v => one(v)).filter(v => typeof v === 'number' || (typeof v === 'string' && memoToNum(v) != null) || typeof v === 'boolean' && false).map(v => memoToNum(v));
  const dateOf = v => { const t = str(v).trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t); if (m) return [+m[1], +m[2], +m[3]]; m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/.exec(t); if (m) return [+m[3], +m[2], +m[1]]; return ER('#VALEUR!'); };
  const truth = v => { v = one(v); if (typeof v === 'string') { const u = v.toUpperCase(); if (u === 'VRAI' || u === 'TRUE') return true; if (u === 'FAUX' || u === 'FALSE' || u === '') return false; return memoToNum(v) !== 0 && memoToNum(v) != null; } return !!v; };
  const crit = c => { c = str(c); const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(c), op = m[1] || '=', x = m[2], xn = memoToNum(x); return v => { v = one(v); const vn = memoToNum(v); if (xn != null && vn == null) return op === '<>'; if (xn != null && vn != null) { return op === '=' ? vn === xn : op === '<>' ? vn !== xn : op === '<' ? vn < xn : op === '>' ? vn > xn : op === '<=' ? vn <= xn : vn >= xn; } const a = String(v ?? '').toLowerCase(), b = x.toLowerCase(); if ((op === '=' || op === '<>') && /[*?]/.test(b)) { const hit = new RegExp('^' + b.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 's').test(a); return op === '=' ? hit : !hit; } return op === '<>' ? a !== b : op === '=' ? a === b : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b; }; };
  const FN = {
    SUM: a => nums(a).reduce((x, y) => x + y, 0), AVERAGE: a => { const v = nums(a); if (!v.length) ER('#DIV/0!'); return v.reduce((x, y) => x + y, 0) / v.length; }, MIN: a => { const v = nums(a); return v.length ? Math.min(...v) : 0; }, MAX: a => { const v = nums(a); return v.length ? Math.max(...v) : 0; },
    COUNT: a => nums(a).length, COUNTA: a => flat(a).filter(v => v !== '' && v != null).length, PRODUCT: a => nums(a).reduce((x, y) => x * y, 1),
    MEDIAN: a => { const v = nums(a).sort((x, y) => x - y); if (!v.length) ER('#DIV/0!'); const h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; },
    ROUND: a => { const k = Math.pow(10, a[1] == null ? 0 : Math.trunc(num(a[1]))), x = num(a[0]) * k; return Math.sign(x) * Math.round(Math.abs(x) + 1e-9) / k; }, ROUNDUP: a => { const k = Math.pow(10, a[1] == null ? 0 : Math.trunc(num(a[1]))), x = num(a[0]) * k; return Math.sign(x) * Math.ceil(Math.abs(x) - 1e-9) / k; }, ROUNDDOWN: a => { const k = Math.pow(10, a[1] == null ? 0 : Math.trunc(num(a[1]))), x = num(a[0]) * k; return Math.sign(x) * Math.floor(Math.abs(x) + 1e-9) / k; },
    INT: a => Math.floor(num(a[0])), ABS: a => Math.abs(num(a[0])), SIGN: a => Math.sign(num(a[0])), SQRT: a => { const x = num(a[0]); if (x < 0) ER('#NOMBRE!'); return Math.sqrt(x); }, POWER: a => { const r = Math.pow(num(a[0]), num(a[1])); if (!Number.isFinite(r)) ER('#NOMBRE!'); return r; },
    MOD: a => { const d = num(a[1]); if (!d) ER('#DIV/0!'); const x = num(a[0]); return x - d * Math.floor(x / d); }, PI: () => Math.PI,
    IF: a => a.length < 2 ? ER('#ERREUR') : truth(a[0]) ? a[1] : (a.length > 2 ? a[2] : false), AND: a => flat(a).every(truth), OR: a => flat(a).some(truth), NOT: a => !truth(a[0]),
    CONCAT: a => flat(a).map(str).join(''), LEN: a => str(a[0]).length, UPPER: a => str(a[0]).toUpperCase(), LOWER: a => str(a[0]).toLowerCase(), TODAY: () => new Date().toISOString().slice(0, 10), NOW: () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); },
    YEAR: a => dateOf(a[0])[0], MONTH: a => dateOf(a[0])[1], DAY: a => dateOf(a[0])[2], QUOTIENT: a => { const d = num(a[1]); if (!d) ER('#DIV/0!'); return Math.trunc(num(a[0]) / d); },
    MID: a => { const t = str(a[0]), k = Math.trunc(num(a[1])), n = Math.trunc(num(a[2])); if (k < 1 || n < 0) ER('#VALEUR!'); return t.slice(k - 1, k - 1 + n); }, TRUE: () => true, FALSE: () => false, IFERROR: a => a[0],
    LEFT: a => str(a[0]).slice(0, a[1] == null ? 1 : Math.max(0, num(a[1]))), RIGHT: a => { const t = str(a[0]), n = a[1] == null ? 1 : Math.max(0, num(a[1])); return n ? t.slice(-n) : ''; }, TRIM: a => str(a[0]).trim().replace(/\s+/g, ' '),
    COUNTBLANK: a => flat(a).filter(v => v === '' || v == null).length, LN: a => { const x = num(a[0]); if (x <= 0) ER('#NOMBRE!'); return Math.log(x); }, LOG10: a => { const x = num(a[0]); if (x <= 0) ER('#NOMBRE!'); return Math.log10(x); }, EXP: a => { const r = Math.exp(num(a[0])); if (!Number.isFinite(r)) ER('#NOMBRE!'); return r; },
    AVERAGEIF: a => { const f = crit(a[1]), r = flat([a[0]]), s2 = flat([a[2] == null ? a[0] : a[2]]), v = []; r.forEach((x, k) => { if (f(x)) { const n = memoToNum(s2[k]); if (n != null) v.push(n); } }); if (!v.length) ER('#DIV/0!'); return v.reduce((x, y) => x + y, 0) / v.length; },
    COUNTIF: a => { const f = crit(a[1]); return flat([a[0]]).filter(f).length; }, SUMIF: a => { const f = crit(a[1]), r = flat([a[0]]), s2 = flat([a[2] == null ? a[0] : a[2]]); return r.reduce((t, v, k) => t + (f(v) ? (memoToNum(s2[k]) || 0) : 0), 0); }
  };
  // grammaire : cmp → concat → add → mul → pow → unary → postfix(%) → primaire
  const prim = () => {
    const t = T[i]; if (!t) ER('#ERREUR'); i++;
    if (t.t === 'n') return t.v; if (t.t === 's') return t.v;
    if (t.t === 'r') { if (!t.b) { const [c, r] = cellOf(t.a); return getCell(c, r); } return rangeVals(t.a, t.b); }
    if (t.t === 'o' && t.v === '(') { const v = cmp(); if (!isO(')')) ER('#ERREUR'); i++; return v; }
    if (t.t === 'id') { const k = MEMO_FN_ALIAS[t.v] || t.v; if (k === 'TRUE' || k === 'FALSE' || k === 'PI') return FN[k](); ER('#NOM?'); }
    if (t.t === 'f') {
      const k = MEMO_FN_ALIAS[t.v] || t.v, f = FN[k]; if (!f) ER('#NOM?'); i++;   // saute « ( »
      const args = []; if (!isO(')')) { for (;;) { if (isO(',')) { args.push(''); } else { if (k === 'IFERROR') { try { args.push(cmp()); } catch (e) { if (e && e.e) args.push(e); else throw e; } } else args.push(cmp()); } if (isO(',')) { i++; continue; } break; } }
      if (!isO(')')) ER('#ERREUR'); i++;
      if (k === 'IFERROR') { return args[0] && args[0].e ? args[1] : args[0]; }
      return f(args);
    }
    ER('#ERREUR');
  };
  const post = () => { let v = prim(); while (isO('%')) { i++; v = num(v) / 100; } return v; };
  const un = () => { if (isO('-')) { i++; return -num(un()); } if (isO('+')) { i++; return num(un()); } return post(); };
  const pw = () => { let v = un(); while (isO('^')) { i++; const r = Math.pow(num(v), num(un())); if (!Number.isFinite(r)) ER('#NOMBRE!'); v = r; } return v; };
  const mul = () => { let v = pw(); while (isO('*') || isO('/')) { const o = T[i++].v, r = num(pw()); if (o === '*') v = num(v) * r; else { if (r === 0) ER('#DIV/0!'); v = num(v) / r; } } return v; };
  const add = () => { let v = mul(); while (isO('+') || isO('-')) { const o = T[i++].v, r = num(mul()); v = o === '+' ? num(v) + r : num(v) - r; } return v; };
  const cat = () => { let v = add(); while (isO('&')) { i++; v = str(v) + str(add()); } return v; };
  const cmp = () => { let v = cat(); while (T[i] && T[i].t === 'o' && ['=', '<>', '<', '>', '<=', '>='].includes(T[i].v)) { const o = T[i++].v, r = cat(), a = one(v), b = one(r), an = memoToNum(a), bn = memoToNum(b), both = an != null && bn != null && a !== '' && b !== ''; const x = both ? an : String(a ?? '').toLowerCase(), y = both ? bn : String(b ?? '').toLowerCase(); v = o === '=' ? x === y : o === '<>' ? x !== y : o === '<' ? x < y : o === '>' ? x > y : o === '<=' ? x <= y : x >= y; } return v; };
  try { const v = cmp(); if (i < T.length) return MEMO_CALC_ERR('#ERREUR'); return Array.isArray(v) ? MEMO_CALC_ERR('#VALEUR!') : v; } catch (e) { if (e && e.e) return e; return MEMO_CALC_ERR('#ERREUR'); }
}

/* ============================== Extension de l'éditeur ============================== */
const MEMO_BCP = { fr: 'fr-FR', en: 'en-US', pt: 'pt-PT', es: 'es-ES', it: 'it-IT', pl: 'pl-PL', ru: 'ru-RU', de: 'de-DE', zh: 'zh-CN', ja: 'ja-JP', mn: 'mn-MN', tet: 'pt-PT', hi: 'hi-IN', id: 'id-ID', ar: 'ar-SA', sw: 'sw-KE' };
MEMO_EXT.push(function (X) {
  const { ed, root, host, T, group, place, changed, restore, save, cmd, curNode, inEd, insertImage, urls } = X;
  const lang = () => (typeof LANG !== 'undefined' && MEMO_BCP[LANG]) || 'fr-FR', rnd = () => Math.random().toString(36).slice(2, 6);
  const selHtml = () => { const s0 = getSelection(); if (!s0.rangeCount || s0.isCollapsed || !inEd(s0.anchorNode)) return ''; const d = document.createElement('div'); d.append(s0.getRangeAt(0).cloneContents()); return d.innerHTML; };
  /* ---- affichage des formules et diagrammes (recalculé depuis la source) ---- */
  X.hydrators.push(() => {
    for (const n of ed.querySelectorAll('.pbm,.pbd,.pbe')) {
      if (n.dataset.built) continue; n.dataset.built = '1'; n.contentEditable = 'false'; n.replaceChildren();
      if (n.classList.contains('pbe')) { buildEmbed(n); continue; }
      if (n.classList.contains('pbm')) { const m = memoTexToMathML(n.getAttribute('data-tex') || '', n.tagName === 'DIV'); n.append(m); n.title = n.getAttribute('data-tex') || ''; }
      else { try { n.append(memoDiagram(n.getAttribute('data-src') || '')); } catch (e) { n.append(el('pre', { nt: 1, textContent: String(e.message || e) })); } }
    }
  });
  X.cleaners.push(c => { c.querySelectorAll('.pbm,.pbd,.pbe').forEach(n => { n.removeAttribute('contenteditable'); n.removeAttribute('data-built'); n.removeAttribute('title'); n.replaceChildren(); }); });
  /* ---- mise en forme des paragraphes ---- */
  const blocks = () => {
    restore(); const sel = 'p,div,h1,h2,h3,h4,li,blockquote,pre', s0 = getSelection(); if (!s0.rangeCount) return [];
    const r = s0.getRangeAt(0), out = new Set(), up = n => { n = n && (n.nodeType === 1 ? n : n.parentElement); const b = n && n.closest(sel); return b && b !== ed && ed.contains(b) ? b : null; };
    const a = up(r.startContainer), z = up(r.endContainer); if (a) out.add(a); if (z) out.add(z);
    if (!a && !z) { document.execCommand('formatBlock', false, 'P'); const b = up(getSelection().anchorNode); return b ? [b] : []; }
    for (const b of ed.querySelectorAll(sel)) if (r.intersectsNode(b) && !b.querySelector(sel)) out.add(b);
    return [...out].filter(b => !b.closest('.pbm,.pbd,pre.pbx'));
  };
  const setStyle = (k, v) => { for (const b of blocks()) { if (v) b.style[k] = v; else b.style.removeProperty(k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())); } changed(); };
  const paraMenu = (x, y) => memoPop(x, y, [
    { t: 'Interligne', i: 'list', sub: [['Simple', ''], ['1,15', '1.15'], ['1,5', '1.5'], ['Double', '2'], ['2,5', '2.5']].map(([t, v]) => ({ t, f: () => setStyle('lineHeight', v) })) },
    { t: 'Espace après le paragraphe', i: 'down', sub: [['Aucun', ''], ['6 px', '6px'], ['12 px', '12px'], ['18 px', '18px'], ['24 px', '24px']].map(([t, v]) => ({ t, f: () => setStyle('marginBottom', v) })) },
    { t: 'Espace avant le paragraphe', i: 'up', sub: [['Aucun', ''], ['6 px', '6px'], ['12 px', '12px'], ['18 px', '18px'], ['24 px', '24px']].map(([t, v]) => ({ t, f: () => setStyle('marginTop', v) })) },
    { t: 'Retrait de première ligne', i: 'fwd', sub: [['Aucun', ''], ['Petit (20 px)', '20px'], ['Moyen (36 px)', '36px'], ['Grand (60 px)', '60px']].map(([t, v]) => ({ t, f: () => setStyle('textIndent', v) })) },
    null, { t: 'Tout réinitialiser (interligne, espaces, retrait)', i: 'refresh', f: () => { for (const b of blocks()) for (const k of ['line-height', 'margin-top', 'margin-bottom', 'text-indent']) b.style.removeProperty(k); changed(); } }]);
  /* ---- insertions de mise en page ---- */
  const callout = k => { const h = selHtml(); X.place('<div class="pbo ' + k + '">' + (h && /<(p|div|ul|ol|h\d)\b/i.test(h) ? h : '<p>' + (h || tr('Texte de l’encadré…')) + '</p>') + '</div><p><br></p>') };
  const fold = () => { const h = selHtml(); X.place('<details open><summary>' + memoEsc(tr('Titre de la section')) + '</summary>' + (h && /<(p|div|ul|ol|h\d)\b/i.test(h) ? h : '<p>' + (h || '<br>') + '</p>') + '</details><p><br></p>') };
  const cols = n => { const h = selHtml(); X.place('<div class="cols c' + n + '">' + (h && /<(p|div|ul|ol|h\d)\b/i.test(h) ? h : '<p>' + (h || tr('Texte en colonnes…')) + '</p>') + '</div><p><br></p>') };
  const toc = () => {
    const hs = [...ed.querySelectorAll('h1,h2,h3,h4')].filter(h => !h.closest('.toc') && h.textContent.trim()); if (!hs.length) return toast('Ajoutez d’abord des titres (Titre 1, 2…) pour créer une table des matières.', 5000);
    const lines = hs.map(h => { if (!h.id) h.id = 'pb-h' + rnd() + rnd(); return '<p style="margin-left:' + (+h.tagName[1] - 1) * 18 + 'px"><a class="tl" data-go="' + h.id + '">' + memoEsc(h.textContent.trim().slice(0, 120)) + '</a></p>'; }).join('');
    const html = '<div class="toc"><p><b>' + memoEsc(tr('Table des matières')) + '</b></p>' + lines + '</div>', old = ed.querySelector('.toc');
    if (old) { const t = document.createElement('template'); t.innerHTML = html; old.replaceWith(t.content); changed(); X.hydrate && X.hydrate(); } else X.place(html + '<p><br></p>');
  };
  const goTo = id => { const n = ed.querySelector('#' + CSS.escape(id)); if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1400); } else toast('Cette cible n’existe plus.'); };
  const bookmark = async () => { save(); const v = await dialog('Insérer un signet', [{ k: 'n', label: 'Nom du signet', max: 60, req: true }], 'Insérer'); if (!v) return; place('<span class="bmk" id="pb-bm-' + rnd() + rnd() + '">🔖 ' + memoEsc(v.n.trim()) + '</span>&nbsp;'); };
  const linkHere = async () => {
    save(); const ts = [...ed.querySelectorAll('h1,h2,h3,h4,span.bmk')].map(n => { if (!n.id) n.id = 'pb-h' + rnd() + rnd(); return [n.id, (n.tagName === 'SPAN' ? '🔖 ' : '') + n.textContent.trim().slice(0, 70)]; }).filter(x => x[1]);
    if (!ts.length) return toast('Aucun titre ni signet dans cette note.', 4000);
    const v = await dialog('Lien vers un titre ou un signet', [{ k: 'i', type: 'select', label: 'Destination', options: ts }, { k: 't', label: 'Texte du lien (facultatif)', max: 120 }], 'Insérer'); if (!v) return;
    place('<a class="tl" data-go="' + v.i + '">' + memoEsc(v.t.trim() || (ts.find(x => x[0] === v.i) || [0, ''])[1]) + '</a>&nbsp;');
  };
  const footnote = async () => {
    save(); const v = await dialog('Note de bas de page', [{ k: 't', type: 'textarea', label: 'Texte de la note', max: 600, req: true, rows: 3 }], 'Insérer'); if (!v) return;
    const id = rnd() + rnd().slice(0, 2); restore(); { const sp = document.createElement('sup'); sp.className = 'fnr'; sp.setAttribute('data-fn', id); sp.textContent = '0'; const sl = getSelection(); if (sl.rangeCount && ed.contains(sl.anchorNode)) { const r = sl.getRangeAt(0); r.collapse(false); r.insertNode(sp); r.setStartAfter(sp); r.collapse(true); sl.removeAllRanges(); sl.addRange(r); } else ed.append(sp); }   // insertHTML transformerait <sup> en <span style>
    let box = ed.querySelector('.fns'); if (!box) { box = document.createElement('div'); box.className = 'fns'; box.append(document.createElement('ol')); ed.append(box); }
    const li = document.createElement('li'); li.setAttribute('data-fn', id); li.textContent = v.t.trim(); box.querySelector('ol').append(li); renum(); changed();
  };
  const renum = () => {
    const refs = [...ed.querySelectorAll('sup.fnr')], box = ed.querySelector('.fns'); if (!refs.length && !box) return;
    const ol = box && box.querySelector('ol'), lis = ol ? [...ol.children] : [];
    refs.forEach((r, i) => { if (r.textContent !== String(i + 1)) r.textContent = String(i + 1); });
    if (ol) { const by = new Map(lis.map(l => [l.getAttribute('data-fn'), l])), ordered = refs.map(r => by.get(r.getAttribute('data-fn'))).filter(Boolean); if (ordered.length !== lis.length || ordered.some((l, i) => l !== lis[i])) { if (!ordered.length) box.remove(); else ol.replaceChildren(...ordered); } }
  };
  X.pre.push(renum);
  /* ---- liens entre notes ---- */
  const titleOf = m => m.title || m.pv || tr('Sans titre');
  const linkNote = (m, rng) => {
    restore(); if (rng) { const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(rng); }
    document.execCommand('insertHTML', false, '<a class="nl" data-id="' + m.id + '">' + memoEsc(titleOf(m).slice(0, 120)) + '</a>&nbsp;'); changed();
  };
  let acT = 0;
  const autoNote = () => {
    clearTimeout(acT); acT = setTimeout(() => {
      const s0 = getSelection(); if (!s0.rangeCount || !s0.isCollapsed || s0.anchorNode.nodeType !== 3 || !inEd(s0.anchorNode) || typeof MEMO === 'undefined' || !MEMO.cat) return;
      const n = s0.anchorNode, off = s0.anchorOffset, m = /\[\[([^\]\[\n]{0,40})$/.exec(n.data.slice(0, off)); if (!m) return;
      const q = m[1].trim().toLowerCase(), rng = document.createRange(); rng.setStart(n, off - m[0].length); rng.setEnd(n, off);
      const me = host.curId && host.curId(), list = [...MEMO.cat.values()].filter(x => !x.del && !x.trash && (x.t === 'n' || x.t === 'k') && x.id !== me && (!q || titleOf(x).toLowerCase().includes(q))).sort((a, b) => b.mod - a.mod).slice(0, 8);
      const r = rng.getBoundingClientRect();
      memoPop(r.left, r.bottom + 4, list.length ? list.map(x => ({ t: titleOf(x), i: x.t === 'k' ? 'tasks' : 'note', f: () => linkNote(x, rng) })) : [{ t: 'Aucune note ne correspond', dis: true }], {});
    }, 180);
  };
  ed.addEventListener('input', e => { if (!e.isComposing) autoNote(); });
  ed.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a.nl,a.tl,sup.fnr'); if (!a || !ed.contains(a)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (a.classList.contains('nl')) { if (host.open) host.open(a.getAttribute('data-id')); }
    else if (a.classList.contains('tl')) goTo(a.getAttribute('data-go'));
    else { const li = ed.querySelector('.fns li[data-fn="' + a.getAttribute('data-fn') + '"]'); if (li) { li.scrollIntoView({ block: 'center', behavior: 'smooth' }); li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 1400); } }
  }, true);
  /* ---- formule, diagramme, dessin ---- */
  async function mathDlg(n) {
    save(); let prev; const ta = { k: 't', type: 'textarea', label: 'Formule (écriture LaTeX)', max: 4000, req: true, rows: 4, value: n ? n.getAttribute('data-tex') : '', cls: 'pb-code' };
    const v = await dialog(n ? 'Modifier la formule' : 'Insérer une formule', [ta, { k: 'd', type: 'select', label: 'Affichage', options: [['i', 'Dans le texte'], ['b', 'Centrée, sur sa ligne']], value: n && n.tagName === 'DIV' ? 'b' : 'i' }], n ? 'Enregistrer' : 'Insérer', {
      note: 'Exemples : \\frac{a}{b}   \\sqrt{x^2+y^2}   \\sum_{i=1}^{n} i   \\int_0^1 x\\,dx   \\alpha \\leq \\beta   \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', extra: inputs => { prev = el('div', { className: 'pb-mprev' }); const f = () => { prev.replaceChildren(memoTexToMathML(inputs.t.value, true)); }; setTimeout(() => { inputs.t.addEventListener('input', f); f(); }, 0); return prev; } });
    if (!v) return; const tex = v.t.trim();
    if (n) { const blk = v.d === 'b'; if ((n.tagName === 'DIV') !== blk) { const e = document.createElement(blk ? 'div' : 'span'); e.className = 'pbm'; e.setAttribute('data-tex', tex); n.replaceWith(e); } else { n.setAttribute('data-tex', tex); delete n.dataset.built; } X.hydrate(); changed(); return; }
    place(v.d === 'b' ? '<div class="pbm" data-tex="' + memoEsc(tex) + '"></div><p><br></p>' : '<span class="pbm" data-tex="' + memoEsc(tex) + '"></span>&nbsp;');
  }
  async function diagDlg(n) {
    save(); let prev; const sample = 'graph TD\nA[Début] --> B{Condition ?}\nB -->|Oui| C(Action 1)\nB -->|Non| D(Action 2)\nC --> E((Fin))\nD --> E';
    const v = await dialog(n ? 'Modifier le diagramme' : 'Insérer un diagramme', [{ k: 't', type: 'textarea', label: 'Texte du diagramme', max: 20000, req: true, rows: 9, value: n ? n.getAttribute('data-src') : sample, cls: 'pb-code' }], n ? 'Enregistrer' : 'Insérer', {
      note: 'Une ligne par lien : A[Rectangle] --> B(Arrondi) --> C{Choix} --> D((Rond)). Avec texte sur la flèche : A -->|oui| B. Sens : « graph TD » (haut→bas) ou « graph LR » (gauche→droite).', extra: inputs => { prev = el('div', { className: 'pb-dprev' }); const f = () => { try { prev.replaceChildren(memoDiagram(inputs.t.value)); } catch { prev.textContent = ''; } }; setTimeout(() => { inputs.t.addEventListener('input', f); f(); }, 0); return prev; } });
    if (!v) return;
    if (n) { n.setAttribute('data-src', v.t); delete n.dataset.built; X.hydrate(); changed(); return; }
    place('<div class="pbd" data-src="' + memoEsc(v.t) + '"></div><p><br></p>');
  }
  const stampF = () => new Date().toISOString().slice(0, 16).replace(/[:T-]/g, '');
  async function drawNew() { save(); const b = await memoDraw({}); if (b) await insertImage(new File([b], 'dessin-' + stampF() + '.png', { type: 'image/png' })); }
  async function annotate(im) {
    try { const copy = new Image(); copy.src = im.src; await copy.decode(); const b = await memoDraw({ bg: copy }); if (!b) return; const f = new File([b], 'annotation-' + stampF() + '.png', { type: 'image/png' }), a = await host.att.add(f, f.name, null, true); urls.set(a.id, URL.createObjectURL(f)); im.setAttribute('data-att', a.id); im.src = urls.get(a.id); im.alt = a.name; changed(); }
    catch (e) { toast(e.message || 'Annotation impossible.', 5000); }
  }
  X.menu.push((n, ro) => {
    if (ro) return [];
    const o = [], im = n.closest('img[data-att]'), pm = n.closest('.pbm'), pd = n.closest('.pbd'), td = n.closest('td,th');
    if (im && ed.contains(im)) o.push({ t: 'Annoter l’image (dessiner, flèches, texte)…', i: 'brush', f: () => annotate(im) });
    if (pm && ed.contains(pm)) o.push({ t: 'Modifier la formule…', i: 'edit', f: () => mathDlg(pm) }, { t: 'Copier le code LaTeX', i: 'copy', f: () => memoCopyText(pm.getAttribute('data-tex')) });
    const pe = n.closest('.pbe'); if (pe && ed.contains(pe)) o.push({ t: 'Modifier l’adresse du site intégré…', i: 'edit', f: () => embedDlg(pe) });
    if (pd && ed.contains(pd)) o.push({ t: 'Modifier le diagramme…', i: 'edit', f: () => diagDlg(pd) }, { t: 'Copier le texte du diagramme', i: 'copy', f: () => memoCopyText(pd.getAttribute('data-src')) });
    if (td && ed.contains(td)) o.push({ t: 'Cellule, colonne et calculs', i: 'list', sub: tblItems(td) });
    o.push({ t: 'Mise en page et insertions avancées', i: 'plus', sub: moreItems() });
    return o;
  });

  /* ---- site web intégré (iframe redimensionnable, agrandissable) ---- */
  const embedUrl = raw => {
    let u; try { u = new URL(String(raw || '').trim()); } catch { return ''; } if (u.protocol !== 'https:' || u.origin === location.origin) return '';
    const h = u.hostname.replace(/^www\./, ''); let m;
    if (h === 'youtube.com' || h === 'm.youtube.com') { if (u.pathname === '/watch' && (m = u.searchParams.get('v'))) return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(m); if ((m = /^\/(shorts|live)\/([\w-]{6,20})/.exec(u.pathname))) return 'https://www.youtube-nocookie.com/embed/' + m[2]; }
    if (h === 'youtu.be' && (m = /^\/([\w-]{6,20})/.exec(u.pathname))) return 'https://www.youtube-nocookie.com/embed/' + m[1];
    if (h === 'vimeo.com' && (m = /^\/(\d{4,12})/.exec(u.pathname))) return 'https://player.vimeo.com/video/' + m[1];
    return u.href;
  };
  const SBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-modals';
  const frame = (url, cls) => { const f = el('iframe', { className: cls, title: 'Site web intégré', sandbox: SBOX, referrerPolicy: 'no-referrer', loading: 'lazy', src: url }); f.setAttribute('allow', 'fullscreen; picture-in-picture'); return f; };
  function bigEmbed(url, open) {
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') ov.remove(); } }, el('div', { className: 'dlg pb-big', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Site web intégré') },
      el('div', { className: 'row tight' }, el('b', { className: 'grow pb-bigu', nt: 1, textContent: url }), btn('Ouvrir dans un onglet', 'ext', open, 'sm'), btn('Fermer', 'x', () => ov.remove(), 'pri sm')), frame(url, 'pb-bigf')));
    document.body.append(ov); ov.querySelector('.pri').focus();
  }
  function buildEmbed(n) {
    const orig = n.getAttribute('data-url') || '', url = embedUrl(orig) || orig; let h = +n.getAttribute('data-h') || 480;
    const open = () => window.open(orig, '_blank', 'noopener,noreferrer'), fr = frame(url, 'pbe-f'), wrap = el('div', { className: 'pbe-w' }, fr); fr.style.height = h + 'px';
    const size = v => { h = v; fr.style.height = v + 'px'; n.setAttribute('data-h', String(v)); changed(); };
    const grip = el('div', { className: 'pbe-g', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': tr('Redimensionner : tirez vers le bas ou le haut'), title: tr('Tirez pour agrandir ou réduire'), tabIndex: 0 });
    grip.onpointerdown = e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); const y0 = e.clientY, h0 = h; fr.style.pointerEvents = 'none'; grip.onpointermove = ev => { h = Math.max(120, Math.min(2000, Math.round(h0 + ev.clientY - y0))); fr.style.height = h + 'px'; }; grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; fr.style.pointerEvents = ''; n.setAttribute('data-h', String(h)); changed(); }; };
    grip.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); size(Math.max(120, Math.min(2000, h + (e.key === 'ArrowDown' ? 40 : -40)))); } };
    const hs = btn('', 'zin', () => { const r = hs.getBoundingClientRect(); memoPop(r.left, r.bottom + 4, [['Petite (300 px)', 300], ['Moyenne (480 px)', 480], ['Grande (800 px)', 800], ['Très grande (1 200 px)', 1200], ['Presque tout l’écran', Math.round(Math.max(300, innerHeight * .85))]].map(([t, v]) => ({ t, f: () => size(v) })), {}); }, 'sm', 'Hauteur de la fenêtre intégrée');
    n.replaceChildren(el('div', { className: 'pbe-h' }, el('span', { className: 'grow pbe-u', nt: 1, textContent: '🌐 ' + (() => { try { return new URL(orig).hostname; } catch { return orig; } })() }), hs,
      btn('', 'full', () => bigEmbed(url, open), 'sm', 'Agrandir dans une grande fenêtre'), btn('', 'refresh', () => { fr.src = url; }, 'sm', 'Recharger'), btn('', 'ext', open, 'sm', 'Ouvrir dans un onglet'), btn('', 'edit', () => embedDlg(n), 'sm', 'Modifier l’adresse'), btn('', 'trash', () => { n.remove(); changed(); }, 'sm dng', 'Retirer cette fenêtre')),
      wrap, grip, el('div', { className: 'pbe-n mut', textContent: 'Si la fenêtre reste vide, ce site refuse d’être intégré : utilisez « Ouvrir dans un onglet ».' }));
  }
  async function embedDlg(n) {
    save(); const v = await dialog(n ? 'Modifier le site intégré' : 'Intégrer un site web', [{ k: 'u', label: 'Adresse (https://…)', value: n ? n.getAttribute('data-url') : 'https://', max: 1500, req: true }, { k: 'h', type: 'select', label: 'Hauteur', options: [['300', 'Petite (300 px)'], ['480', 'Moyenne (480 px)'], ['800', 'Grande (800 px)'], ['1200', 'Très grande (1 200 px)']], value: n ? String(n.getAttribute('data-h') || '480') : '480' }], n ? 'Enregistrer' : 'Intégrer', { note: 'Le site s’affiche dans la note, dans un cadre isolé de Pense-Bête (adresse https uniquement). Vous pourrez l’agrandir. Certains sites (banques, Google, réseaux sociaux…) interdisent l’intégration et resteront vides.', check: v => { const u = httpUrl(v.u.trim().startsWith('http') ? v.u.trim() : 'https://' + v.u.trim()); return !u || !/^https:/.test(u) ? 'Adresse https:// invalide.' : embedUrl(u) ? '' : 'Cette adresse ne peut pas être intégrée.'; } });
    if (!v) return; const raw = v.u.trim(), u = httpUrl(raw.startsWith('http') ? raw : 'https://' + raw);
    if (n) { n.setAttribute('data-url', u); n.setAttribute('data-h', v.h); delete n.dataset.built; X.hydrate(); changed(); return; }
    place('<div class="pbe" data-url="' + memoEsc(u) + '" data-h="' + v.h + '"></div><p><br></p>');
  }
  /* ---- tableaux avancés : fusion, couleurs, tri, largeur, formules ---- */
  const cellIdx = td => { const tb = td.closest('table'), grid = [...tb.rows].map(r => [...r.cells]); let ri = grid.findIndex(r => r.includes(td)); return { tb, ri, ci: grid[ri].indexOf(td), grid }; };
  const mergeRight = td => { const nx = td.nextElementSibling; if (!nx) return toast('Pas de cellule à droite.'); const cs = (+td.getAttribute('colspan') || 1) + (+nx.getAttribute('colspan') || 1); if (nx.textContent.trim()) td.append(' ', ...nx.childNodes); nx.remove(); td.setAttribute('colspan', cs); changed(); };
  const mergeDown = td => {
    const { tb, ri, ci } = cellIdx(td), rs = +td.getAttribute('rowspan') || 1, row = tb.rows[ri + rs]; if (!row) return toast('Pas de cellule en dessous.'); const below = row.cells[ci]; if (!below || (+td.getAttribute('colspan') || 1) !== (+below.getAttribute('colspan') || 1)) return toast('Fusion impossible ici : les colonnes ne correspondent pas.', 4500);
    if (below.textContent.trim()) td.append(' ', ...below.childNodes); below.remove(); td.setAttribute('rowspan', rs + (+below.getAttribute('rowspan') || 1)); changed();
  };
  const split = td => { const cs = +td.getAttribute('colspan') || 1, rs = +td.getAttribute('rowspan') || 1; if (cs === 1 && rs === 1) return toast('Cette cellule n’est pas fusionnée.'); td.removeAttribute('colspan'); td.removeAttribute('rowspan'); const mkc = () => { const c = document.createElement(td.tagName); c.innerHTML = '<br>'; return c; }; let ref = td; for (let k = 1; k < cs; k++) { const c = mkc(); ref.after(c); ref = c; } let r = td.parentElement; for (let j = 1; j < rs; j++) { r = r.nextElementSibling; if (!r) break; const { ci } = cellIdx(td); const at = r.cells[ci - 0]; for (let k = 0; k < cs; k++) { const c = mkc(); at ? at.before(c) : r.append(c); } } changed(); };
  const shade = (td, c, whole) => { const cells = whole === 'row' ? [...td.parentElement.cells] : whole === 'col' ? (() => { const { tb, ci } = cellIdx(td); return [...tb.rows].map(r => r.cells[ci]).filter(Boolean); })() : [td]; for (const x of cells) { if (c) x.style.backgroundColor = c; else x.style.removeProperty('background-color'); } changed(); };
  const sortCol = (td, dir) => {
    const { tb, ci } = cellIdx(td), rows = [...tb.rows]; if (rows.length < 3) return; const head = rows[0].querySelector('th') ? rows.shift() : null, num = x => { const v = parseFloat(String(x).replace(/\s/g, '').replace(',', '.')); return Number.isNaN(v) ? null : v; };
    const key = r => (r.cells[ci] ? r.cells[ci].textContent.trim() : ''), allNum = rows.every(r => !key(r) || num(key(r)) != null);
    rows.sort((a, b) => (allNum ? (num(key(a)) ?? -Infinity) - (num(key(b)) ?? -Infinity) : key(a).localeCompare(key(b), lang(), { numeric: true, sensitivity: 'base' })) * dir); const body = tb.tBodies[0] || tb; body.append(...rows); if (head) body.prepend(head); changed();
  };
  const setW = (td, w) => { const { tb, ci } = cellIdx(td); for (const r of tb.rows) { const c = r.cells[ci]; if (c) { if (w) c.style.width = w; else c.style.removeProperty('width'); } } changed(); };
  const formula = (td, fn, dirk) => { td.setAttribute('data-f', fn + ':' + dirk); recalc(); changed(); };
  const nums = cells => cells.map(c => parseFloat(c.textContent.replace(/\s/g, '').replace(',', '.'))).filter(v => !Number.isNaN(v));
  const recalc = () => {
    for (const td of ed.querySelectorAll('td[data-f],th[data-f]')) {
      if (td.getAttribute('data-f')[0] === '=') continue;
      const [fn, k] = td.getAttribute('data-f').split(':'), { tb, ri, ci } = cellIdx(td); let cells;
      if (k === 'c') cells = [...tb.rows].slice(0, ri).map(r => r.cells[ci]).filter(c => c && !c.hasAttribute('data-f')); else cells = [...tb.rows[ri].cells].slice(0, ci).filter(c => !c.hasAttribute('data-f'));
      const v = nums(cells); let r = fn === 'COUNT' ? v.length : !v.length ? 0 : fn === 'SUM' ? v.reduce((a, b) => a + b, 0) : fn === 'AVG' ? v.reduce((a, b) => a + b, 0) / v.length : fn === 'MIN' ? Math.min(...v) : Math.max(...v);
      const t = String(Math.round(r * 1e6) / 1e6).replace('.', lang().startsWith('en') || lang().startsWith('zh') || lang().startsWith('ja') ? '.' : ','); if (td.textContent !== t) td.textContent = t;
    }
  };
  /* formules « =… » comme Excel : A1 = première colonne, première ligne du tableau (en-tête compris) ; cellules fusionnées comptées comme une seule */
  const decSep = () => (lang().startsWith('en') || lang().startsWith('zh') || lang().startsWith('ja') ? '.' : ',');
  const fmtVal = v => v && v.e ? v.e : typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 1e9) / 1e9).replace('.', decSep()) : '#NOMBRE!') : typeof v === 'boolean' ? (lang().startsWith('en') ? (v ? 'TRUE' : 'FALSE') : (v ? 'VRAI' : 'FAUX')) : String(v == null ? '' : v);
  const recalcX = () => {
    for (const tb of new Set([...ed.querySelectorAll('td[data-f^="="],th[data-f^="="]')].map(c => c.closest('table')))) {
      const grid = [...tb.rows].map(r => [...r.cells]), memo = new Map(), stack = new Set();
      const val = (c, r) => {
        const td = grid[r] && grid[r][c]; if (!td) return undefined;
        const f = td.getAttribute('data-f');
        if (f && f[0] === '=' && !td.hasAttribute('data-fe')) {
          if (memo.has(td)) return memo.get(td); if (stack.has(td)) return { e: '#CYCLE!' }; stack.add(td);
          const v = memoCalc(f, val); stack.delete(td); memo.set(td, v); return v;
        }
        return td.textContent.trim();
      };
      for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) {
        const td = grid[r][c], f = td.getAttribute('data-f'); if (!f || f[0] !== '=' || td.hasAttribute('data-fe')) continue;
        const t = fmtVal(val(c, r)); if (td.textContent !== t) td.textContent = t; td.title = f;
      }
    }
  };
  X.pre.push(recalcX);
  const addrOf = td => { const { ri, ci } = cellIdx(td); return memoColName(ci) + (ri + 1); };
  /* encadré d’explication (très simple + exemple chiffré sur un tableau d’exemple) ; partagé par la recherche du Calcul guidé et par la fenêtre « Formule » */
  const demoGet = (c, r) => (MEMO_DEMO[r] && MEMO_DEMO[r][c] !== undefined ? MEMO_DEMO[r][c] : undefined);
  const fnCard = () => {
    const box = el('div', { className: 'pb-fcard', 'aria-live': 'polite' }, el('p', { className: 'mut', textContent: 'Cliquez sur une action ou une fonction de la liste : une explication toute simple et un exemple s’affichent ici.' }));
    const demoTbl = () => { const t = el('table', { className: 'pb-xgrid pb-demo', 'aria-label': tr('Tableau d’exemple') }), h = el('tr', {}, el('th', { className: 'pb-cc' })); for (let c = 0; c < 3; c++) h.append(el('th', { className: 'pb-cc', nt: 1, textContent: memoColName(c) })); t.append(h); MEMO_DEMO.forEach((r, i) => t.append(el('tr', {}, el('th', { className: 'pb-cc', nt: 1, textContent: String(i + 1) }), ...r.map(x => el('td', { nt: 1, textContent: x }))))); return t; };
    const showX = (o, use) => {   // o = { title, sub, simple, syntax, f, clair }
      const v = memoCalc(o.f, demoGet), err = v && v.e, usesCells = /\b[A-C]\d\b/.test(o.f);
      box.replaceChildren(...[
        el('h4', {}, el('span', { nt: 1, textContent: o.title }), o.sub ? el('small', { className: 'mut', nt: 1, textContent: ' (' + o.sub + ')' }) : null),
        el('p', {}, el('b', { textContent: 'À quoi ça sert' }), el('br'), el('span', { textContent: o.simple })),
        o.syntax ? el('p', {}, el('b', { textContent: 'Comment l’écrire' }), el('br'), el('code', { nt: 1, dir: 'ltr', textContent: o.syntax })) : null,
        el('p', {}, el('b', { textContent: 'Exemple' }), el('br'), el('code', { nt: 1, dir: 'ltr', textContent: o.f }), ' → ', el('b', { className: err ? 'pb-cerr' : 'pb-cok', nt: 1, textContent: err ? err : fmtVal(v) })),
        o.clair ? el('p', { className: 'pb-fclair' }, el('b', { textContent: 'En clair :' }), ' ', el('span', { textContent: o.clair })) : null,
        usesCells ? el('div', { className: 'pb-fdemo' }, el('small', { className: 'mut', textContent: 'Tableau d’exemple utilisé :' }), demoTbl()) : null,
        use ? el('div', { className: 'row end' }, use) : null].filter(Boolean));
    };
    const showFn = (d, use) => { const sm = MEMO_FN_SIMPLE[d[0]]; showX({ title: d[0], sub: d[1], simple: sm ? sm[0] : d[4], syntax: d[3], f: sm ? sm[1] : d[5], clair: sm ? sm[2] : '' }, use); };
    return { el: box, showX, showFn };
  };
  /* recherche de fonctions : par nom (français ou anglais), mot-clé ou catégorie ; un clic insère la fonction dans la formule */
  const fnSearch = (inputs, onIns) => {
    const norm = x => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), cats = ['Toutes', 'Maths', 'Statistiques', 'Logique', 'Texte', 'Date']; let cat = 'Toutes';
    const card = fnCard(), q = el('input', { type: 'search', dir: 'auto', placeholder: 'Rechercher une fonction (nom, mot-clé, catégorie)…', 'aria-label': 'Rechercher une fonction', maxLength: 60 }), list = el('div', { className: 'pb-fnl', role: 'list' });
    const chips = el('div', { className: 'row tight pb-fnc' }, ...cats.map(c => btn(c, '', () => { cat = c; for (const x of chips.children) x.classList.toggle('pri', x.dataset.c === c); draw(); }, 'sm' + (c === cat ? ' pri' : ''))));
    [...chips.children].forEach((x, k) => { x.dataset.c = cats[k]; });
    const ins = f => { card.showFn(f); if (onIns) return onIns(f); const i = inputs.f; let v = i.value, s0 = i.selectionStart == null ? v.length : i.selectionStart, e0 = i.selectionEnd == null ? s0 : i.selectionEnd; if (!v.trim().startsWith('=')) { v = '=' + v; s0++; e0++; } const t = f[0] + (/\(\)$/.test(f[3]) ? '()' : '('); i.value = v.slice(0, s0) + t + v.slice(e0); const c = s0 + t.length; i.focus(); i.setSelectionRange(c, c); i.dispatchEvent(new Event('input')); };
    const rank = () => { const t = norm(q.value).split(/\s+/).filter(Boolean); return MEMO_FN_DOC.map(f => { if (cat !== 'Toutes' && f[2] !== cat) return null; const nm = norm(f[0] + ' ' + f[1]), hay = norm((MEMO_FN_SIMPLE[f[0]] || [0, 0, 0, ''])[3] + ' ' + f[0] + ' ' + f[1] + ' ' + f[2] + ' ' + tr(f[2]) + ' ' + f[4] + ' ' + tr(f[4])); let sc = 0; for (const w of t) { if (norm(f[0]) === w || norm(f[1]) === w) sc += 10; else if (nm.startsWith(w)) sc += 6; else if (nm.includes(w)) sc += 4; else if (hay.includes(w)) sc += 1; else if (w.length >= 5 && hay.includes(w.slice(0, w.length - 2))) sc += 0.5; else return null; } return [sc, f]; }).filter(Boolean).sort((x, y) => y[0] - x[0]).map(x => x[1]); };
    const draw = () => { const rows = rank(); list.replaceChildren(...(rows.length ? rows.map(f => el('button', { type: 'button', className: 'pb-fni', title: tr('Insérer') + ' ' + f[0], onclick: () => ins(f) }, el('span', { className: 'pb-fnh' }, el('b', { nt: 1, textContent: f[0] }), el('span', { className: 'mut', nt: 1, textContent: f[3] })), el('small', { textContent: f[4] }), el('code', { nt: 1, textContent: f[5] }))) : [el('p', { className: 'mut', textContent: 'Aucune fonction ne correspond.' })])); };
    q.oninput = draw; q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const r = rank(); if (r[0]) ins(r[0]); } }; draw();
    return { k: 'f', el: el('div', { className: 'col pb-fns' }, el('b', { textContent: 'Rechercher une fonction' }), q, chips, list, card.el) };
  };
  const formulaDlg = async (td, init) => {
    const v = await dialog(tr('Formule de la cellule') + ' ' + addrOf(td), [{ k: 'f', label: 'Formule (commence par =)', value: init || ((td.getAttribute('data-f') || '')[0] === '=' ? td.getAttribute('data-f') : '='), max: 300, req: true }], 'Appliquer', {
      note: 'Comme Excel : =5/2 · =A1+B2*2 · =SOMME(A1:A10) · =NB.SI(A1:A20;"Payé") · =SI(A1>10;"oui";"non"). Colonnes A, B, C… et lignes 1, 2, 3… (la première ligne du tableau est la ligne 1). Séparez les valeurs par un point-virgule ;',
      extra: inputs => { const o = el('div', { className: 'pb-cres', 'aria-live': 'polite' }), up = () => { const t = inputs.f.value.trim(); if (!/^=\s*\S/.test(t)) return o.replaceChildren(); calcShow(o, t, memoCalc(t, tblVal(td.closest('table'), td).val)); }; inputs.f.addEventListener('input', up); up(); return o; },
      after: inputs => fnSearch(inputs), check: x => /^\s*=\s*\S/.test(x.f) ? '' : 'La formule doit commencer par =.' });
    if (!v) return; td.setAttribute('data-f', v.f.trim()); td.removeAttribute('data-fe'); recalcX(); changed();
    if (/^#/.test(td.textContent)) toast(tr('La formule renvoie une erreur : {0}').replace('{0}', td.textContent), 5000);
  };
  /* ---- Calcul guidé (débutants) : un bouton visible, des opérations en français simple, un tableau repéré A B C / 1 2 3 où cliquer, résultat en direct ---- */
  const CALC_REF = /^\$?[A-Za-z]{1,3}\$?\d{1,4}(:\$?[A-Za-z]{1,3}\$?\d{1,4})?$/;
  const calcTxt = v => { v = String(v == null ? '' : v).trim(); if (!v) return '""'; if (/^"[\s\S]*"$/.test(v) || /^[-+]?\d+([.,]\d+)?$/.test(v) || CALC_REF.test(v)) return v; return '"' + v.replace(/"/g, '""') + '"'; };
  const calcPar = x => (/^[-+]?[\d.,]+$/.test(x) || CALC_REF.test(x) ? x : '(' + x + ')');
  /* [id, symbole, libellé, aide, champs [clé, libellé, type (c = nombre ou cellule, r = zone de cellules, t = texte), exemple], construction de la formule] */
  const CALC_OPS = [
    ['add', '+', 'Additionner', 'Ajoute deux nombres ou deux cellules.', [['a', 'Premier nombre ou cellule', 'c', 'A1'], ['b', 'Deuxième nombre ou cellule', 'c', 'B1']], v => calcPar(v.a) + '+' + calcPar(v.b)],
    ['sub', '−', 'Soustraire', 'Retire le deuxième nombre du premier.', [['a', 'Nombre de départ ou cellule', 'c', 'A1'], ['b', 'Nombre à retirer ou cellule', 'c', 'B1']], v => calcPar(v.a) + '-' + calcPar(v.b)],
    ['mul', '×', 'Multiplier', 'Multiplie deux nombres ou deux cellules.', [['a', 'Premier nombre ou cellule', 'c', 'A1'], ['b', 'Deuxième nombre ou cellule', 'c', 'B1']], v => calcPar(v.a) + '*' + calcPar(v.b)],
    ['div', '÷', 'Diviser', 'Divise le premier nombre par le deuxième.', [['a', 'Nombre à diviser ou cellule', 'c', 'A1'], ['b', 'Diviser par (nombre ou cellule)', 'c', 'B1']], v => calcPar(v.a) + '/' + calcPar(v.b)],
    ['pct', '%', 'Pourcentage d’un nombre', 'Calcule par exemple 20 % de 150.', [['a', 'Pourcentage (ex. 20)', 'c', '20'], ['b', 'du nombre ou de la cellule', 'c', 'B1']], v => calcPar(v.b) + '*' + calcPar(v.a) + '/100'],
    ['sum', 'Σ', 'Total (SOMME)', 'Additionne toutes les cellules d’une zone, par exemple une colonne.', [['r', 'Zone à additionner (ex. A1:A10)', 'r', 'A1:A10']], v => 'SOMME(' + v.r + ')'],
    ['avg', 'μ', 'Moyenne', 'Calcule la moyenne des nombres d’une zone.', [['r', 'Zone à calculer (ex. A1:A10)', 'r', 'A1:A10']], v => 'MOYENNE(' + v.r + ')'],
    ['min', '▼', 'Plus petit nombre (MIN)', 'Trouve le plus petit nombre d’une zone.', [['r', 'Zone à examiner (ex. A1:A10)', 'r', 'A1:A10']], v => 'MIN(' + v.r + ')'],
    ['max', '▲', 'Plus grand nombre (MAX)', 'Trouve le plus grand nombre d’une zone.', [['r', 'Zone à examiner (ex. A1:A10)', 'r', 'A1:A10']], v => 'MAX(' + v.r + ')'],
    ['cnt', '#', 'Compter les cellules remplies', 'Compte les cellules qui ne sont pas vides.', [['r', 'Zone à compter (ex. A1:A20)', 'r', 'A1:A20']], v => 'NBVAL(' + v.r + ')'],
    ['cif', '?', 'Compter si (NB.SI)', 'Compte les cellules qui contiennent une valeur précise, par exemple « Payé ».', [['r', 'Zone à examiner (ex. A1:A20)', 'r', 'A1:A20'], ['k', 'Valeur cherchée (ex. Payé, ou >10)', 't', 'Payé']], v => 'NB.SI(' + v.r + ';' + calcTxt(v.k) + ')'],
    ['sif', 'Σ?', 'Additionner si (SOMME.SI)', 'Additionne les montants des lignes qui contiennent une valeur précise.', [['r', 'Zone à examiner (ex. A1:A20)', 'r', 'A1:A20'], ['k', 'Valeur cherchée (ex. Payé)', 't', 'Payé'], ['s', 'Zone des montants à additionner (ex. B1:B20)', 'r', 'B1:B20']], v => 'SOMME.SI(' + v.r + ';' + calcTxt(v.k) + ';' + v.s + ')'],
    ['if', '⇄', 'Si… alors… sinon', 'Affiche un résultat ou un autre selon une condition.', [['t', 'Condition (ex. A1>10)', 'c', 'A1>10'], ['y', 'Afficher si c’est vrai', 't', 'Oui'], ['n', 'Afficher sinon', 't', 'Non']], v => 'SI(' + v.t + ';' + calcTxt(v.y) + ';' + calcTxt(v.n) + ')'],
    ['rnd', '≈', 'Arrondir', 'Arrondit un nombre au nombre de décimales voulu.', [['a', 'Nombre ou cellule', 'c', 'A1'], ['d', 'Nombre de décimales (ex. 2)', 'c', '2']], v => 'ARRONDI(' + v.a + ';' + v.d + ')']
  ];
  const CALC_DEMO = { add: { a: 'B1', b: 'B2' }, sub: { a: 'B2', b: 'B1' }, mul: { a: 'B1', b: 'B2' }, div: { a: 'B2', b: 'B1' }, pct: { a: '20', b: 'B3' }, sum: { r: 'B1:B4' }, avg: { r: 'B1:B3' }, min: { r: 'B1:B4' }, max: { r: 'B1:B4' }, cnt: { r: 'A1:A4' }, cif: { r: 'C1:C4', k: 'Payé' }, sif: { r: 'C1:C4', k: 'Payé', s: 'B1:B4' }, if: { t: 'B1>15', y: 'Cher', n: 'Pas cher' }, rnd: { a: 'B1/3', d: '2' } };
  const CALC_CLAIR = { add: 'B1 vaut 10 et B2 vaut 20 : 10 + 20 = 30.', sub: 'B2 vaut 20 et B1 vaut 10 : 20 − 10 = 10.', mul: '10 × 20 = 200.', div: '20 ÷ 10 = 2.', pct: '20 % de 30, c’est 30 × 20 ÷ 100 = 6.', sum: 'On additionne B1 à B4 : 10 + 20 + 30 = 60.', avg: '(10 + 20 + 30) ÷ 3 = 20.', min: 'Parmi 10, 20 et 30, le plus petit est 10.', max: 'Parmi 10, 20 et 30, le plus grand est 30.', cnt: 'Les 4 cases de A1 à A4 sont remplies : le résultat est 4.', cif: 'Dans C1 à C4, le mot Payé apparaît 3 fois : le résultat est 3.', sif: 'Pour chaque « Payé » de la colonne C, on additionne le montant de la colonne B : 10 + 30 = 40.', if: 'B1 vaut 10, ce n’est pas plus grand que 15 : on affiche « Pas cher ».', rnd: '10 ÷ 3 = 3,3333… arrondi à 2 chiffres après la virgule : 3,33.' };
  const tblVal = (tb, skip) => {   // valeur d’une cellule du tableau (celle qu’on est en train de remplir compte pour vide)
    const grid = [...tb.rows].map(r => [...r.cells]), memo = new Map(), stack = new Set();
    const val = (c, r) => {
      const t = grid[r] && grid[r][c]; if (!t) return undefined; if (t === skip) return '';
      const f = t.getAttribute('data-f');
      if (f && f[0] === '=' && !t.hasAttribute('data-fe')) { if (memo.has(t)) return memo.get(t); if (stack.has(t)) return { e: '#CYCLE!' }; stack.add(t); const v = memoCalc(f, val); stack.delete(t); memo.set(t, v); return v; }
      return t.textContent.trim();
    };
    return { grid, val };
  };
  const calcShow = (out, f, v) => {   // formule + résultat + explication de l’erreur
    const err = v && v.e;
    out.replaceChildren(el('div', {}, el('b', { textContent: 'Formule :' }), ' ', el('code', { nt: 1, dir: 'ltr', textContent: f })), el('div', { className: err ? 'pb-cerr' : 'pb-cok' }, el('b', { textContent: 'Résultat :' }), ' ', el('span', { nt: 1, textContent: err ? err : fmtVal(v) }), err ? el('small', { className: 'pb-cwhy', textContent: memoCalcWhy(err) }) : null));
  };
  const calcCloseOv = ov => { ov.remove(); };
  const calcFree = () => {   // hors d’un tableau : calculatrice simple (le résultat s’insère dans la note) ou création d’un tableau de calcul
    const inp = el('input', { type: 'text', dir: 'ltr', placeholder: '=5/2     =12*3+4     =20%*150', maxLength: 200, 'aria-label': tr('Votre calcul'), autocomplete: 'off', spellcheck: false });
    const out = el('div', { className: 'pb-cres', 'aria-live': 'polite' }); let last = null;
    const calc = () => { const t = inp.value.trim(); last = null; if (!t) return out.replaceChildren(el('span', { className: 'mut', textContent: 'Tapez un calcul : le résultat s’affiche ici.' })); const f = /^\s*=/.test(t) ? t : '=' + t, v = memoCalc(f, () => undefined); if (!(v && v.e)) last = { f: f.replace(/^\s*=\s*/, ''), r: fmtVal(v) }; calcShow(out, f, v); };
    inp.oninput = calc; calc();
    /* fenêtre « Aide au calcul » : recherche de fonctions et de formules ; un clic écrit la fonction dans « Votre calcul » (résultat en direct) */
    const helpWin = () => {
      const fs = fnSearch({ f: inp }), o = el('div', { className: 'pb-cres', 'aria-live': 'polite' });
      const up = () => { const t = inp.value.trim(); if (!t) return o.replaceChildren(el('span', { className: 'mut', textContent: 'Tapez un calcul : le résultat s’affiche ici.' })); const f = /^\s*=/.test(t) ? t : '=' + t; calcShow(o, f, memoCalc(f, () => undefined)); };
      inp.addEventListener('input', up); up();
      const close = () => { inp.removeEventListener('input', up); ov2.remove(); inp.focus(); };
      const ov2 = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } },
        el('div', { className: 'dlg pb-calc pb-xhd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Aide au calcul') }, el('h3', { textContent: 'Aide au calcul' }),
          el('p', { className: 'mut', textContent: 'Cliquez une fonction pour l’écrire dans « Votre calcul » : le résultat s’affiche en direct.' }), o, fs.el,
          el('div', { className: 'row end' }, btn('Fermer', '', close, 'pri'))));
      document.body.append(ov2); fs.el.querySelector('input[type=search]').focus();
    };
    const fb = btn('Chercher une fonction ou une formule', 'search', helpWin);
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') calcCloseOv(ov); } },
      el('div', { className: 'dlg pb-calc', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Calcul comme Excel') }, el('h3', { textContent: 'Calcul comme Excel' }),
        el('p', { className: 'mut', textContent: 'Vous n’êtes pas dans un tableau : utilisez la calculatrice ci-dessous, ou insérez un tableau pour faire des calculs avec des cellules (A1, B2…).' }),
        el('label', { className: 'fld' }, el('span', { textContent: 'Votre calcul' }), inp), out, el('div', { className: 'row' }, fb),
        el('div', { className: 'row' }, btn('Insérer le résultat dans la note', 'plus', () => { if (!last) return toast(tr('Corrigez d’abord le calcul.')); calcCloseOv(ov); restore(); place(escH(last.r)); changed(); }, 'pri'), btn('Insérer le calcul et le résultat', 'plus', () => { if (!last) return toast(tr('Corrigez d’abord le calcul.')); calcCloseOv(ov); restore(); place(escH(last.f + ' = ' + last.r)); changed(); })),
        el('hr'), el('b', { textContent: 'Calculer avec des cellules' }), el('p', { className: 'mut', textContent: 'Insère un petit tableau d’exemple (article, quantité, prix, total) : cliquez ensuite dans une cellule puis sur le bouton Calcul.' }),
        el('div', { className: 'row end' }, btn('Fermer', '', () => calcCloseOv(ov)), btn('Insérer un tableau de calcul', 'plus', () => { calcCloseOv(ov); restore(); const H = ['Article', 'Quantité', 'Prix', 'Total'].map(x => '<th>' + escH(tr(x)) + '</th>').join(''), R = [[tr('Pain'), '2', '1,20'], [tr('Lait'), '3', '1,10'], [tr('Café'), '1', '4,50']].map((r, k) => '<tr><td>' + escH(r[0]) + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td><td data-f="=B' + (k + 2) + '*C' + (k + 2) + '"><br></td></tr>').join(''), Z = '<tr><td>' + escH(tr('Total')) + '</td><td><br></td><td><br></td><td data-f="=SOMME(D2:D4)"><br></td></tr>'; place('<table class="bt"><tbody><tr>' + H + '</tr>' + R + Z + '</tbody></table><p><br></p>'); recalcX(); changed(); toast('Tableau inséré : cliquez dans une cellule puis sur le bouton Calcul (🧮).', 6000); }, 'pri'))));
    document.body.append(ov); inp.focus();
  };
  const escH = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const calcDlg = td => {
    if (!td || !td.isConnected) return calcFree();
    const { tb } = cellIdx(td), target = addrOf(td), F = {}; let op = null, act = '', formula = '';
    const out = el('div', { className: 'pb-cres', 'aria-live': 'polite' }), fm = el('div', { className: 'col pb-cform' }), hint = el('p', { className: 'mut pb-chint' });
    const opsBox = el('div', { className: 'pb-cops', role: 'group', 'aria-label': tr('Que voulez-vous calculer ?') });
    const ap = btn('Appliquer', 'check', () => { if (!formula) return toast(tr('Remplissez d’abord les cases.')); td.setAttribute('data-f', formula); td.removeAttribute('data-fe'); recalcX(); changed(); calcCloseOv(ov); if (/^#/.test(td.textContent)) toast(tr('La formule renvoie une erreur : {0}').replace('{0}', td.textContent), 5000); }, 'pri'); ap.disabled = true;
    /* aperçu du tableau, repéré comme dans Excel */
    const { grid } = tblVal(tb, null), nR = Math.min(grid.length, 60), nC = Math.min(Math.max(...grid.map(r => r.length)), 26);
    const gt = el('table', { className: 'pb-xgrid', 'aria-label': tr('Aperçu du tableau') }), gh = el('tr', {}, el('th', { className: 'pb-cc' }));
    for (let c = 0; c < nC; c++) gh.append(el('th', { className: 'pb-cc', nt: 1, textContent: memoColName(c) })); gt.append(gh);
    const gcell = {};
    for (let r = 0; r < nR; r++) { const tr_ = el('tr', {}, el('th', { className: 'pb-cc', nt: 1, textContent: String(r + 1) })); for (let c = 0; c < nC; c++) { const t = grid[r][c]; if (!t) { tr_.append(el('td', { className: 'x' })); continue; } const a = memoColName(c) + (r + 1), cl = el('td', { tabIndex: 0, role: 'button', className: (t === td ? 'tg' : '') + (t.tagName === 'TH' ? ' hd' : ''), title: a, nt: 1, textContent: t.textContent.trim().slice(0, 14), onclick: () => pick(a), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(a); } } }); gcell[a] = cl; tr_.append(cl); } gt.append(tr_); }
    const gridBox = el('div', { className: 'pb-cgw' }, gt);
    const parseRef = a => { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,4})$/.exec(a); return m ? [memoColNum(m[1]), +m[2] - 1] : null; };
    const paintSel = () => {
      for (const c of Object.values(gcell)) c.classList.remove('sel');
      for (const f of Object.values(F)) { const m = /^(\$?[A-Za-z]{1,3}\$?\d{1,4})(?::(\$?[A-Za-z]{1,3}\$?\d{1,4}))?$/.exec(f.inp.value.trim()); if (!m) continue; const p1 = parseRef(m[1]), p2 = parseRef(m[2] || m[1]); if (!p1 || !p2) continue;
        for (let r = Math.min(p1[1], p2[1]); r <= Math.max(p1[1], p2[1]); r++) for (let c = Math.min(p1[0], p2[0]); c <= Math.max(p1[0], p2[0]); c++) { const x = gcell[memoColName(c) + (r + 1)]; if (x) x.classList.add('sel'); } }
    };
    const update = () => {
      if (!op) return; const v = {}; let ok = true; for (const [k, f] of Object.entries(F)) { v[k] = f.inp.value.trim(); if (!v[k]) ok = false; }
      paintSel(); formula = ''; ap.disabled = !ok;
      if (!ok) return out.replaceChildren(el('span', { className: 'mut', textContent: 'Remplissez les cases pour voir le résultat.' }));
      formula = '=' + op[5](v); calcShow(out, formula, memoCalc(formula, tblVal(tb, td).val));
    };
    const setAct = k => { act = k; for (const [kk, f] of Object.entries(F)) f.lab.classList.toggle('act', kk === k); const f = F[k]; hint.textContent = !f || f.kind === 't' ? '' : f.kind === 'r' ? tr('Astuce : cliquez dans le tableau pour remplir la zone « {0} » (première cellule, puis dernière).').replace('{0}', tr(f.label)) : tr('Astuce : cliquez une cellule du tableau pour remplir « {0} ».').replace('{0}', tr(f.label)); };
    const next = k => { const ks = Object.keys(F), i = ks.indexOf(k); for (let j = i + 1; j < ks.length; j++) if (F[ks[j]].kind !== 't') return setAct(ks[j]); };
    function pick(a) {
      if (!op) return toast(tr('Choisissez d’abord ce que vous voulez calculer (boutons du haut).'), 4000);
      if (a === target) return toast(tr('Choisissez une autre cellule : le résultat s’écrit dans celle-ci.'), 4000);
      const f = F[act]; if (!f || f.kind === 't') return toast(tr('Cliquez d’abord dans la case à remplir.'), 3500);
      if (f.kind === 'r') { if (f.pk) { f.inp.value = f.pk === a ? a : f.pk + ':' + a; f.pk = null; update(); next(act); } else { f.inp.value = a; f.pk = a; update(); } }
      else { f.inp.value = a; update(); next(act); }
    }
    const choose = o => {
      if (o === 'own') { calcCloseOv(ov); return formulaDlg(td); }
      op = o; for (const k in F) delete F[k]; formula = ''; for (const b of opsBox.children) b.setAttribute('aria-pressed', String(b.dataset.id === o[0]));
      fm.replaceChildren(el('p', { className: 'pb-chelp' }, el('b', { textContent: o[2] }), ' — ', tr(o[3])));
      for (const [k, label, kind, ex] of o[4]) { const inp = el('input', { type: 'text', dir: 'ltr', placeholder: ex, maxLength: 120, 'aria-label': tr(label), autocomplete: 'off', spellcheck: false }); const lab = el('label', { className: 'fld' }, el('span', { textContent: label }), inp); F[k] = { inp, kind, label, lab, pk: null }; inp.oninput = () => { F[k].pk = null; update(); }; inp.onfocus = () => setAct(k); fm.append(lab); }
      const first = Object.keys(F).find(k => F[k].kind !== 't') || Object.keys(F)[0]; setAct(first); F[Object.keys(F)[0]].inp.focus(); update();
    };
    /* barre de recherche : actions et fonctions, avec encadré d’explication simple + exemple */
    const card = fnCard(), norm = x => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const sq = el('input', { type: 'search', dir: 'auto', placeholder: 'Rechercher : total, moyenne, compter, arrondir, SI, NB.SI…', 'aria-label': tr('Rechercher une action ou une fonction'), maxLength: 60, autocomplete: 'off' }), sl = el('div', { className: 'pb-fnl pb-csl', role: 'list' });
    const showAct = o => { const dm = CALC_DEMO[o[0]], f = '=' + o[5](dm); card.showX({ title: tr(o[2]), sub: tr('action'), simple: tr(o[3]), syntax: '', f, clair: CALC_CLAIR[o[0]] }); };
    const items = () => [...CALC_OPS.map(o => ({ a: o, name: o[2], hay: norm(o[2] + ' ' + o[3] + ' ' + (o[1] === '+' ? 'plus ajouter' : o[1] === '−' ? 'moins retirer' : o[1] === '×' ? 'fois multiplier' : o[1] === '÷' ? 'diviser partager' : '')) })), ...MEMO_FN_DOC.map(d => ({ d, name: d[0], hay: norm((MEMO_FN_SIMPLE[d[0]] || [0, 0, 0, ''])[3] + ' ' + d[0] + ' ' + d[1] + ' ' + d[2] + ' ' + d[4]) }))];
    const sdraw = () => {
      const t = norm(sq.value).split(/\s+/).filter(Boolean), all = items();
      const rows = all.map(x => { let sc = 0; for (const w of t) { const nm = norm(x.name); if (nm === w) sc += 10; else if (nm.startsWith(w)) sc += 6; else if (nm.includes(w)) sc += 4; else if (x.hay.includes(w)) sc += 1; else if (w.length >= 5 && x.hay.includes(w.slice(0, w.length - 2))) sc += 0.5; else return null; } return [sc, x]; }).filter(Boolean).sort((a, b) => b[0] - a[0]).map(r => r[1]);
      sl.replaceChildren(...(rows.length ? rows.slice(0, 60).map(x => el('button', { type: 'button', className: 'pb-fni', onclick: () => { if (x.a) { choose(x.a); showAct(x.a); } else card.showFn(x.d, btn(tr('Utiliser cette fonction dans la cellule') + ' ' + target, 'plus', () => { calcCloseOv(ov); formulaDlg(td, '=' + x.d[0] + '('); }, 'pri')); } }, el('span', { className: 'pb-fnh' }, el('b', { nt: x.a ? 0 : 1, textContent: x.name }), el('span', { className: 'mut', nt: x.a ? 0 : 1, textContent: x.a ? 'action' : x.d[3] })), el('small', { textContent: x.a ? x.a[3] : x.d[4] }))) : [el('p', { className: 'mut', textContent: 'Aucun résultat : essayez un autre mot (total, moyenne, compter, si…).' })]));
    };
    sq.oninput = sdraw; sq.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const b = sl.querySelector('button'); if (b) b.click(); } }; sdraw();
    for (const o of CALC_OPS) opsBox.append(el('button', { type: 'button', className: 'pb-cop', 'data-id': o[0], 'aria-pressed': 'false', title: tr(o[3]), onclick: () => choose(o) }, el('b', { nt: 1, textContent: o[1] }), el('span', { textContent: o[2] })));
    opsBox.append(el('button', { type: 'button', className: 'pb-cop', 'data-id': 'own', title: tr('Écrire soi-même une formule (avec recherche de fonctions)'), onclick: () => choose('own') }, el('b', { nt: 1, textContent: '=' }), el('span', { textContent: 'Écrire ma formule…' })));
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') calcCloseOv(ov); } },
      el('div', { className: 'dlg pb-calc', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Calcul comme Excel') }, el('h3', { textContent: 'Calcul comme Excel' }),
        el('p', { className: 'mut', nt: 1, textContent: tr('Le résultat sera écrit dans la cellule') + ' ' + target + '.' }),
        el('b', { textContent: 'Rechercher une action ou une fonction' }), sq, sl, card.el,
        el('b', { textContent: 'Que voulez-vous calculer ?' }), opsBox, fm, hint, out,
        el('b', { textContent: 'Votre tableau (colonnes A, B, C… lignes 1, 2, 3…)' }), gridBox,
        el('div', { className: 'row end' }, btn('Annuler', '', () => calcCloseOv(ov)), ap)));
    document.body.append(ov); out.replaceChildren(el('span', { className: 'mut', textContent: 'Choisissez une opération ci-dessus.' }));
  };
  const cellNow = () => { const n = curNode(); const e = n && inEd(n) ? n.closest('td,th') : null; return e && ed.contains(e) ? e : null; };
  /* aide au calcul : dès qu’on tape « = » dans une cellule, un panneau se pose en haut ou en bas de l’écran (résultat en direct + recherche de fonctions + explications) ;
     un clic sur une fonction l’écrit dans la cellule. Réductible, refermable ; il ne bloque rien (la cellule reste modifiable au clavier). */
  const xhelp = (() => {
    let box = null, tdT = null, dis = null, mini = false, out = null, ttl = null, body = null, down = 0;
    const root = () => ed.closest('.pb') || document.body;
    const fOf = td => td.hasAttribute('data-fe') ? td.textContent : (td.getAttribute('data-f') || td.textContent);
    const upd = () => {
      if (!box || !tdT || !tdT.isConnected) return; const t = fOf(tdT).trim();
      if (!/^=\s*\S/.test(t)) return out.replaceChildren(el('span', { className: 'mut', textContent: 'Tapez une formule dans la cellule : le résultat s’affichera ici.' }));
      calcShow(out, t, memoCalc(t, tblVal(tdT.closest('table'), tdT).val));
    };
    const put = f => {
      const td = tdT; if (!td || !td.isConnected) return; let v = fOf(td).trim(); if (!v.startsWith('=')) v = '=' + v;
      v += f[0] + (/\(\)$/.test(f[3]) ? '()' : '('); td.setAttribute('data-fe', '1'); td.textContent = v;
      ed.focus(); const r = document.createRange(); r.selectNodeContents(td); r.collapse(false); const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(r); upd();
    };
    const hide = () => { if (box) { box.remove(); box = null; tdT = null; } };
    const place = td => { const rr = root().getBoundingClientRect(), cr = td.getBoundingClientRect(); box.classList.toggle('top', (cr.top + cr.bottom) / 2 > rr.top + rr.height * 0.55); };
    const build = () => {
      ttl = el('b', { className: 'grow', textContent: 'Aide au calcul' }); out = el('div', { className: 'pb-cres', 'aria-live': 'polite' });
      const toggle = btn('Réduire', '', () => { mini = !mini; box.classList.toggle('mini', mini); const t0 = tr(mini ? 'Agrandir' : 'Réduire'); toggle.setAttribute('aria-label', t0); toggle.title = t0; toggle.querySelector('span').textContent = t0; }, 'sm');
      body = el('div', { className: 'col pb-xhb' }, el('p', { className: 'mut pb-xhn', textContent: 'Exemples : =B2*C2 · =SOMME(B2:B5) · =MOYENNE(B2:B5). Cliquez une fonction pour l’insérer dans la cellule.' }), fnSearch({}, put).el);
      box = el('div', { className: 'pb-xh', role: 'region', 'aria-label': tr('Aide au calcul') }, el('div', { className: 'row pb-xhh' }, ttl, el('code', { className: 'pb-xha', nt: 1 }), toggle, btn('Fermer', 'x', () => { dis = tdT; hide(); }, 'sm')), out, body);
      box.classList.toggle('mini', mini); box.addEventListener('pointerdown', () => { down = Date.now(); }); root().append(box);
    };
    return {
      sync(td, force) {   // td = cellule active (ou null) ; ouvre le panneau si elle commence par « = »
        const on = !!td && td.isConnected && ed.contains(td) && /^=/.test(fOf(td).trim()) && (td.hasAttribute('data-fe') || td.hasAttribute('data-f') || force);
        if (on && td !== dis) { if (!box) build(); tdT = td; box.querySelector('.pb-xha').textContent = addrOf(td); place(td); upd(); }
        else if (!on && box && (td || (!box.contains(document.activeElement) && Date.now() - down > 600))) hide();
        if (td !== dis && td !== tdT) dis = null;
      }, hide };
  })();
  /* saisie directe façon Excel : taper =… dans une cellule puis la quitter ; revenir dans la cellule montre la formule pour la modifier */
  { let cur = null;
    const commit = td => {
      if (!td || !td.isConnected) return; const editing = td.hasAttribute('data-fe'), t = td.textContent.trim();
      if (editing) { td.removeAttribute('data-fe'); if (/^=\s*\S/.test(t)) td.setAttribute('data-f', t.slice(0, 300)); else td.removeAttribute('data-f'); recalcX(); changed(); }
      else if (/^=\s*\S/.test(t) && !td.hasAttribute('data-f')) { td.setAttribute('data-f', t.slice(0, 300)); recalcX(); changed(); }
    };
    const enter = td => { const f = td && td.getAttribute('data-f'); if (!f || f[0] !== '=' || td.hasAttribute('data-fe')) return; td.setAttribute('data-fe', '1'); td.textContent = f; const r = document.createRange(); r.selectNodeContents(td); r.collapse(false); const s0 = getSelection(); s0.removeAllRanges(); s0.addRange(r); };
    document.addEventListener('selectionchange', () => {
      if (ed.composing) return;
      const s0 = getSelection(), n = s0 && s0.rangeCount ? s0.anchorNode : null, el0 = n && inEd(n) ? (n.nodeType === 1 ? n : n.parentElement) : null, td = el0 ? el0.closest('td,th') : null;
      if (td === cur) return; const old = cur; cur = td; commit(old); if (td) enter(td); xhelp.sync(td);
    });
    ed.addEventListener('input', () => { if (ed.composing) return; const n = getSelection().anchorNode, t = n && inEd(n) ? (n.nodeType === 1 ? n : n.parentElement) : null, c = t ? t.closest('td,th') : null; if (c && /^=\s*\S?/.test(c.textContent.trim()) && !c.hasAttribute('data-f') && !c.hasAttribute('data-fe')) c.setAttribute('data-fe', '1'); xhelp.sync(c, true); });
  }
  function tblItems(td) {
    const sw = ['#fff3bf', '#d3f9d8', '#d0ebff', '#ffd8a8', '#ffdeeb', '#e5dbff', '#dee2e6'], F = [['Somme', 'SUM'], ['Moyenne', 'AVG'], ['Minimum', 'MIN'], ['Maximum', 'MAX'], ['Nombre de valeurs', 'COUNT']];
    return [{ t: 'Fusionner avec la cellule de droite', f: () => mergeRight(td) }, { t: 'Fusionner avec la cellule du dessous', f: () => mergeDown(td) }, { t: 'Scinder la cellule fusionnée', f: () => split(td) }, null,
      { t: 'Couleur de la cellule', i: 'drop', sub: [...sw.map(c => ({ t: c, f: () => shade(td, c) })), { t: 'Aucune', f: () => shade(td, '') }] }, { t: 'Couleur de la ligne', i: 'drop', sub: [...sw.map(c => ({ t: c, f: () => shade(td, c, 'row') })), { t: 'Aucune', f: () => shade(td, '', 'row') }] }, { t: 'Couleur de la colonne', i: 'drop', sub: [...sw.map(c => ({ t: c, f: () => shade(td, c, 'col') })), { t: 'Aucune', f: () => shade(td, '', 'col') }] }, null,
      { t: 'Trier la colonne A → Z (ou 1 → 9)', i: 'up', f: () => sortCol(td, 1) }, { t: 'Trier la colonne Z → A (ou 9 → 1)', i: 'down', f: () => sortCol(td, -1) },
      { t: 'Largeur de la colonne', i: 'move', sub: [['Automatique', ''], ['80 px', '80px'], ['120 px', '120px'], ['200 px', '200px'], ['300 px', '300px']].map(([t, w]) => ({ t, f: () => setW(td, w) })) }, null,
      { t: 'Calcul : colonne au-dessus', i: 'plus', sub: F.map(([t, f]) => ({ t, f: () => formula(td, f, 'c') })) }, { t: 'Calcul : ligne à gauche', i: 'plus', sub: F.map(([t, f]) => ({ t, f: () => formula(td, f, 'r') })) },
      { t: 'Calcul guidé : additionner, total, moyenne…', i: 'plus', f: () => calcDlg(td) }, { t: 'Formule comme Excel (=SOMME(A1:A5)…)', i: 'plus', f: () => formulaDlg(td) },
      td.hasAttribute('data-f') ? { t: 'Retirer le calcul (garder la valeur)', i: 'x', f: () => { td.removeAttribute('data-f'); changed(); } } : false];
  }
  /* ---- menu « Plus » : insertions et mise en page ---- */
  function moreItems() {
    return [
      { t: 'Encadré coloré', i: 'note', sub: [['ℹ Information', 'info'], ['⚠ Attention', 'warn'], ['💡 Astuce', 'tip'], ['❗ Important', 'imp']].map(([t, k]) => ({ t, f: () => callout(k) })) },
      { t: 'Section repliable', i: 'down', f: fold }, { t: 'Colonnes de texte', i: 'list', sub: [{ t: '2 colonnes', f: () => cols(2) }, { t: '3 colonnes', f: () => cols(3) }] },
      { t: 'Saut de page (impression, PDF)', i: 'minus', f: () => X.place('<hr class="pgb"><p><br></p>') },
      null, { t: 'Table des matières (créer / mettre à jour)', i: 'list', f: toc }, { t: 'Signet…', i: 'pin', f: bookmark }, { t: 'Lien vers un titre ou un signet…', i: 'link', f: linkHere },
      { t: 'Note de bas de page…', i: 'text', f: footnote }, { t: 'Lien vers une autre note (tapez [[ )', i: 'note', f: () => { restore(); document.execCommand('insertText', false, '[['); autoNote(); } },
      null, { t: 'Site web intégré (fenêtre agrandissable)…', i: 'globe', f: () => embedDlg() }, { t: 'Formule mathématique…', i: 'text', f: () => mathDlg() }, { t: 'Diagramme (organigramme)…', i: 'share', f: () => diagDlg() }, { t: 'Dessin à main levée…', i: 'brush', f: drawNew },
      null, { t: 'Insérer un modèle…', i: 'copy', f: () => host.templates && host.templates(html => X.place(memoTplFill(html))) }];
  }
  const plus = T('✚', 'Mise en page et insertions avancées (encadrés, formules, diagrammes…)', () => { const r = plus.getBoundingClientRect(); memoPop(r.left, r.bottom + 4, moreItems(), {}); }),
    para = T('¶', 'Interligne, espacement et retrait', () => { const r = para.getBoundingClientRect(); paraMenu(r.left, r.bottom + 4); }),
    embB = T('🌐', 'Intégrer un site web (fenêtre agrandissable)', () => embedDlg()), mathB = T('π', 'Formule mathématique (écriture LaTeX : fractions, racines, puissances…)', () => mathDlg()), calcB = T('🧮', 'Calcul comme Excel : additions, totaux, moyennes, NB.SI… (assistant pour débutants)', () => calcDlg(cellNow()), 'pb-calcb'), drawB = T('✏', 'Dessin à main levée', drawNew);
  /* ---- dictée et lecture à voix haute ---- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null, dictOn = false;
  const dict = T('🎤', 'Dictée vocale', async () => {
    if (dictOn) { dictOn = false; try { rec.stop(); } catch { /* arrêtée */ } dict.classList.remove('on'); return; }
    if (!SR) return toast('Dictée indisponible dans ce navigateur (essayez Chrome, Edge ou Safari).', 6000);
    let ok = false; try { ok = localStorage.getItem('pb.dict') === '1'; } catch { /* ignoré */ }
    if (!ok) { if (!await confirmBox('La dictée utilise le service de reconnaissance vocale de votre navigateur : votre voix peut être envoyée à son éditeur (Google, Apple, Microsoft…). Vos notes restent chiffrées, mais pas la voix pendant la dictée. Continuer ?', 'Dicter')) return; try { localStorage.setItem('pb.dict', '1'); } catch { /* ignoré */ } }
    rec = new SR(); rec.lang = lang(); rec.continuous = true; rec.interimResults = false;
    rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) { restore(); document.execCommand('insertText', false, e.results[i][0].transcript.trim() + ' '); changed(); } };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { dictOn = false; dict.classList.remove('on'); toast('Micro refusé : autorisez-le dans le navigateur.', 6000); } };
    rec.onend = () => { if (dictOn) { try { rec.start(); } catch { dictOn = false; dict.classList.remove('on'); } } };
    save(); dictOn = true; dict.classList.add('on'); try { rec.start(); toast(MEMO_BCP[LANG] === 'pt-PT' && LANG === 'tet' ? 'Dictée en portugais (le tétoum n’est pas disponible).' : 'Parlez : le texte s’ajoute au curseur. Recliquez pour arrêter.', 4000); } catch { dictOn = false; dict.classList.remove('on'); }
  });
  const read = T('🔊', 'Lire à voix haute (la sélection, sinon toute la note)', () => {
    const ss = window.speechSynthesis; if (!ss) return toast('Lecture vocale indisponible dans ce navigateur.', 5000);
    if (ss.speaking) { ss.cancel(); read.classList.remove('on'); return; }
    const t = (getSelection().toString() || ed.innerText || '').trim(); if (!t) return toast('Rien à lire.');
    const u = new SpeechSynthesisUtterance(t.slice(0, 20000)); u.lang = lang(); u.onend = u.onerror = () => read.classList.remove('on'); read.classList.add('on'); ss.speak(u);
  });
  /* ---- source Markdown, plein écran ---- */
  const richOnly = h => /<img|class="(mvc|atc|pbx|pbm|pbd|pbo|cols|fns|toc)|<details|style="[^"]*(color|font-family|font-size|background)|colspan|rowspan/.test(h);
  const mdSrc = T('MD', 'Source Markdown', () => {
    let md = ''; try { md = typeof exMd === 'function' ? exMd(exModel(X.host.getBody ? X.host.getBody() : ed.innerHTML)) : ed.innerText; } catch { md = ed.innerText; }
    const ta = el('textarea', { className: 'pb-code pb-mdta', rows: 18, spellcheck: false, 'aria-label': tr('Source Markdown') }); ta.value = md;
    const done = () => ov.remove();
    const ov = el('div', { className: 'ov', onkeydown: e => { if (e.key === 'Escape') done(); } }, el('div', { className: 'dlg pb-mdd', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Source Markdown') }, el('h3', { textContent: 'Source Markdown' }),
      el('p', { className: 'mut', textContent: 'Vue en texte simple de la note. « Appliquer » remplace le contenu par ce texte : couleurs, images, pièces jointes, formules, diagrammes, encadrés et fusions de cellules ne sont pas conservés en Markdown.' }), ta,
      el('div', { className: 'row end' }, btn('Copier', 'copy', () => memoCopyText(ta.value)), btn('Fermer', '', done), btn('Appliquer', 'check', async () => { if (richOnly(ed.innerHTML) && !await confirmBox('Cette note contient des éléments que le Markdown ne sait pas décrire (images, couleurs, formules, pièces jointes…). Les remplacer par le texte ci-dessus ?', 'Remplacer', true)) return; ed.innerHTML = memoMdToHtml(ta.value); X.hydrate(); changed(); done(); toast('Contenu remplacé.', 2500); }, 'pri'))));
    document.body.append(ov); ta.focus();
  });
  const fsB = T('⛶', 'Plein écran (Échap pour quitter)', () => { const on = !root.classList.contains('fs'); root.classList.toggle('fs', on); fsB.classList.toggle('on', on); ed.focus(); });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('fs') && !document.querySelector('.ov,.pb-cm')) { root.classList.remove('fs'); fsB.classList.remove('on'); } });
  /* ---- statistiques d'écriture ---- */
  const foot = root.querySelector('.pb-foot'), goalB = el('button', { type: 'button', className: 'pb-goal', title: tr('Objectif de mots'), 'aria-label': tr('Objectif de mots') }), bar = el('i', { className: 'pb-gb' }); goalB.append(bar, el('span', { nt: 1 }));
  let goal = 0; try { goal = +localStorage.getItem('pb.goal') || 0; } catch { /* ignoré */ }
  X.stat = (t, w) => {
    const paras = (t.match(/\S[^\n]*(\n|$)/g) || []).length, min = Math.max(1, Math.round(w / 200)); cntExtra.textContent = ' · ' + tr('{0} paragraphes').replace('{0}', paras) + ' · ' + tr('lecture : {0} min').replace('{0}', min);
    goalB.querySelector('span').textContent = goal ? w + ' / ' + goal : tr('Objectif'); bar.style.width = goal ? Math.min(100, Math.round(100 * w / goal)) + '%' : '0'; goalB.classList.toggle('ok', !!goal && w >= goal);
  };
  const cntExtra = el('span', { className: 'mut', nt: 1 }); const cnt0 = foot && foot.querySelector('.pb-cnt'); if (foot) foot.append(cntExtra, goalB);
  goalB.onclick = async () => { const v = await dialog('Objectif de mots', [{ k: 'n', type: 'number', label: 'Nombre de mots visé (0 = aucun)', value: String(goal), max: 6 }], 'Enregistrer'); if (!v) return; goal = Math.max(0, Math.min(999999, +v.n || 0)); try { localStorage.setItem('pb.goal', String(goal)); } catch { /* ignoré */ } X.count(); };
  void cnt0;
  /* ---- barre d'outils ---- */
  X.hydrate = () => X.hydrators.forEach(f => f());
  X.tools.append(group(para, plus, calcB, embB, mathB, drawB), group(dict, read, mdSrc, fsB));
  /* barre de l'image : annoter */
  X.annotate = annotate;
});
