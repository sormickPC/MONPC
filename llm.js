'use strict';
/* llm.js — « Client LLM » : discussion avec le modèle de langage de votre choix (clé personnelle, « BYOK »), sans quitter le bureau.
   - Fournisseurs : gratuits d'abord, puis locaux (Ollama, LM Studio), puis payants. Trois formats d'API : « oai » (compatible OpenAI), « gem » (Google Gemini), « ant » (Anthropic).
   - Les requêtes partent DIRECTEMENT du navigateur vers le fournisseur (aucun serveur sormick entre les deux). Si le fournisseur refuse l'accès direct (CORS), le relais
     du site peut être utilisé (fetchAny) : il ne transporte que le POST vers une liste fermée d'API de modèles de langage (voir worker.js).
   - Documents : PDF, Word, OpenDocument, Excel, PowerPoint, RTF, texte… lus dans le navigateur (aucun envoi avant votre question), depuis l'ordinateur ou un lecteur WebDAV.
     Si le texte dépasse la limite choisie, seuls les passages les plus proches de la question sont envoyés.
   - Capture : même outil que « Playlist Medias » (choix d'un onglet, cadre tracé) : l'image est jointe à la question (modèles qui lisent les images).
   - Clés et conversations : dans le profil chiffré (D.llm), jamais en clair ailleurs. */

const LLM_G = [['free', 'Gratuits (clé gratuite à créer)'], ['local', 'Sur votre ordinateur (gratuits, sans clé)'], ['paid', 'Payants (facturés par le fournisseur)'], ['custom', 'Autre']];
const LLM_P = [
  /* ----- gratuits (offres à quotas : à vérifier sur le site du fournisseur, elles changent souvent) ----- */
  { id: 'gemini', g: 'free', f: 'gem', n: 'Google Gemini (AI Studio)', u: 'https://generativelanguage.googleapis.com/v1beta', k: 'https://aistudio.google.com/apikey', vis: 1,
    m: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'], note: 'Offre gratuite avec quotas. Avec l’offre gratuite, Google peut utiliser vos échanges pour améliorer ses produits.' },
  { id: 'groq', g: 'free', f: 'oai', n: 'Groq', u: 'https://api.groq.com/openai/v1', k: 'https://console.groq.com/keys', vis: 0,
    m: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3-32b'], note: 'Offre gratuite avec limites par minute et par jour. Très rapide.' },
  { id: 'openrouter', g: 'free', f: 'oai', n: 'OpenRouter (modèles « :free »)', u: 'https://openrouter.ai/api/v1', k: 'https://openrouter.ai/keys', vis: 1, free: m => /:free$/.test(m),
    m: ['meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free', 'deepseek/deepseek-chat-v3-0324:free', 'qwen/qwen3-coder:free', 'openai/gpt-oss-20b:free', 'mistralai/mistral-small-3.2-24b-instruct:free'],
    note: 'Un compte, une clé, des dizaines de modèles : ceux qui finissent par « :free » sont gratuits (limités). Les fournisseurs des modèles gratuits peuvent garder vos échanges.' },
  { id: 'cloudflare', g: 'free', f: 'oai', n: 'Cloudflare Workers AI', u: 'https://api.cloudflare.com/client/v4/accounts/{acct}/ai/v1', k: 'https://dash.cloudflare.com/profile/api-tokens', acct: 1, vis: 0, rel: 1,
    m: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct', '@cf/openai/gpt-oss-120b', '@cf/mistralai/mistral-small-3.1-24b-instruct'], note: 'Quota gratuit quotidien. Il faut DEUX choses : l’identifiant de compte (« Account ID », 32 caractères, sur la page d’accueil de votre compte Cloudflare) et un jeton d’API avec le droit « Workers AI ». Le navigateur refuse parfois l’accès direct : le relais du site peut alors servir.' },
  { id: 'nvidia', g: 'free', f: 'oai', n: 'NVIDIA (build.nvidia.com)', u: 'https://integrate.api.nvidia.com/v1', k: 'https://build.nvidia.com/settings/api-keys', vis: 0, rel: 1,
    m: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct', 'deepseek-ai/deepseek-r1', 'qwen/qwen2.5-coder-32b-instruct'], note: 'Crédits gratuits pour essayer les modèles du catalogue. Le navigateur refuse parfois l’accès direct : le relais du site peut alors servir.' },
  { id: 'cohere', g: 'free', f: 'oai', n: 'Cohere (clé d’essai)', u: 'https://api.cohere.ai/compatibility/v1', k: 'https://dashboard.cohere.com/api-keys', vis: 0, rel: 1,
    m: ['command-a-03-2025', 'command-r-plus-08-2024', 'command-r7b-12-2024'], note: 'La clé d’essai est gratuite (usage non commercial, limites de requêtes).' },
  { id: 'zai', g: 'free', f: 'oai', n: 'Z.ai (GLM)', u: 'https://api.z.ai/api/paas/v4', k: 'https://z.ai/manage-apikey/apikey-list', vis: 0, rel: 1,
    m: ['glm-4.5-flash', 'glm-4.5', 'glm-4.6'], note: 'Le modèle « flash » est proposé gratuitement avec des limites.' },
  { id: 'github', g: 'free', f: 'oai', n: 'GitHub Models', u: 'https://models.github.ai/inference', k: 'https://github.com/settings/personal-access-tokens', vis: 1, rel: 1,
    m: ['openai/gpt-4.1-mini', 'openai/gpt-4.1', 'meta/Llama-3.3-70B-Instruct', 'deepseek/DeepSeek-R1'], note: 'Accès gratuit limité avec un jeton d’accès GitHub (droit « models »). Le navigateur refuse parfois l’accès direct : le relais du site peut alors servir.' },
  /* ----- locaux ----- */
  { id: 'ollama', g: 'local', f: 'oai', n: 'Ollama (sur cet ordinateur)', u: 'http://localhost:11434/v1', nokey: 1, vis: 1, edit: 1, m: ['llama3.2', 'qwen2.5', 'mistral'], note: 'Aucune clé. Ollama doit tourner sur cet ordinateur, avec OLLAMA_ORIGINS autorisant ce site (ex. OLLAMA_ORIGINS=*). Rien ne quitte votre ordinateur.' },
  { id: 'lmstudio', g: 'local', f: 'oai', n: 'LM Studio (sur cet ordinateur)', u: 'http://localhost:1234/v1', nokey: 1, vis: 1, edit: 1, m: [], note: 'Aucune clé. Dans LM Studio : onglet « Developer », démarrez le serveur local et activez « CORS ». Rien ne quitte votre ordinateur.' },
  /* ----- payants (en fin de liste) ----- */
  { id: 'openai', g: 'paid', f: 'oai', n: 'OpenAI', u: 'https://api.openai.com/v1', k: 'https://platform.openai.com/api-keys', vis: 1, m: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'o4-mini'], note: 'Facturation à l’usage sur votre compte OpenAI.' },
  { id: 'anthropic', g: 'paid', f: 'ant', n: 'Anthropic (Claude)', u: 'https://api.anthropic.com/v1', k: 'https://console.anthropic.com/settings/keys', vis: 1, m: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'], note: 'Facturation à l’usage sur votre compte Anthropic (crédits à acheter).' },
  { id: 'xai', g: 'paid', f: 'oai', n: 'xAI (Grok)', u: 'https://api.x.ai/v1', k: 'https://console.x.ai', vis: 1, m: ['grok-4', 'grok-3-mini'], note: 'Facturation à l’usage.' },
  { id: 'deepseek', g: 'paid', f: 'oai', n: 'DeepSeek', u: 'https://api.deepseek.com/v1', k: 'https://platform.deepseek.com/api_keys', vis: 0, m: ['deepseek-chat', 'deepseek-reasoner'], note: 'Facturation à l’usage, tarifs bas.' },
  { id: 'mistral', g: 'paid', f: 'oai', n: 'Mistral AI', u: 'https://api.mistral.ai/v1', k: 'https://console.mistral.ai/api-keys', vis: 1, m: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'], note: 'L’offre gratuite de l’API a pris fin : facturation à l’usage.' },
  { id: 'cerebras', g: 'paid', f: 'oai', n: 'Cerebras', u: 'https://api.cerebras.ai/v1', k: 'https://cloud.cerebras.ai', vis: 0, m: ['llama-3.3-70b', 'gpt-oss-120b', 'qwen-3-32b'], note: 'Très rapide. Facturation à l’usage.' },
  { id: 'perplexity', g: 'paid', f: 'oai', n: 'Perplexity (avec recherche web)', u: 'https://api.perplexity.ai', k: 'https://www.perplexity.ai/settings/api', vis: 0, rel: 1, m: ['sonar', 'sonar-pro', 'sonar-reasoning'], note: 'Réponses appuyées sur le web. Facturation à l’usage.' },
  { id: 'together', g: 'paid', f: 'oai', n: 'Together AI', u: 'https://api.together.xyz/v1', k: 'https://api.together.ai/settings/api-keys', vis: 0, m: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'deepseek-ai/DeepSeek-V3'], note: 'Nombreux modèles ouverts. Facturation à l’usage.' },
  { id: 'fireworks', g: 'paid', f: 'oai', n: 'Fireworks AI', u: 'https://api.fireworks.ai/inference/v1', k: 'https://fireworks.ai/account/api-keys', vis: 0, m: ['accounts/fireworks/models/llama-v3p3-70b-instruct', 'accounts/fireworks/models/deepseek-v3'], note: 'Nombreux modèles ouverts. Facturation à l’usage.' },
  /* ----- autre ----- */
  { id: 'custom', g: 'custom', f: 'oai', n: 'Autre service compatible OpenAI…', u: '', edit: 1, vis: 1, m: [], note: 'Indiquez l’adresse de l’API (qui se termine par /v1), la clé si elle est demandée, et le nom du modèle.' }
];
const LLM_NOCHAT = /embed|whisper|tts|moderation|dall-e|image|rerank|guard|transcri|speech|audio-|stable-diffusion|flux/i;
const LLM_MODELS = {};   // listes récupérées auprès des fournisseurs (mémoire seulement)
const LLM_IMG = /^(png|jpe?g|gif|webp)$/;
const LLM_MAXDOC = 8e6;   // texte extrait gardé en mémoire par document (caractères)

const llmDef = () => ({ keys: {}, ext: {}, mod: {}, sel: 'gemini', sys: '', ctx: 100000, max: 4096, keep: true, hist: [], pcid: '' });
const llmD = () => { if (!D.llm || typeof D.llm !== 'object') D.llm = llmDef(); return D.llm; };
const llmProv = id => LLM_P.find(p => p.id === id) || LLM_P[0];
const llmAcctBad = p => { if (!p.acct) return ''; const a = String((llmD().ext[p.id] || {}).acct || '').trim(); return !a ? 'Indiquez l’identifiant de compte Cloudflare.' : /^[0-9a-f]{32}$/i.test(a) ? '' : 'L’identifiant de compte Cloudflare est une suite de 32 caractères (chiffres et lettres a à f), pas votre nom ni votre e-mail : copiez « Account ID » depuis le tableau de bord Cloudflare (page d’accueil du compte, ou Workers AI → Utiliser l’API REST).'; };
const llmBase = p => { const x = llmD().ext[p.id] || {}; let u = p.edit ? (x.url || p.u) : p.u; if (p.acct) { if (!String(x.acct || '').trim()) return ''; u = u.replace('{acct}', encodeURIComponent(String(x.acct).trim())); } return String(u || '').replace(/\/+$/, ''); };

/* ---------- appel réseau : direct d'abord, relais ensuite (HTTPS seulement) ---------- */
async function llmFetch(url, init) {
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url)) return fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', ...init });
  return fetchAny(url, init);
}
const llmHeaders = (p, key) => {
  const h = { 'Content-Type': 'application/json' };
  if (p.f === 'gem') h['x-goog-api-key'] = key; else if (p.f === 'ant') { h['x-api-key'] = key; h['anthropic-version'] = '2023-06-01'; h['anthropic-dangerous-direct-browser-access'] = 'true'; } else if (key) h.Authorization = 'Bearer ' + key;
  return h;
};
async function llmErr(r, name) {
  let t = ''; try { t = (await r.text()).slice(0, 600); } catch { /* sans détail */ }
  let d = ''; try { const j = JSON.parse(t); d = (j.error && (j.error.message || j.error)) || j.message || (Array.isArray(j.errors) && j.errors[0] && (j.errors[0].message || j.errors[0])) || (Array.isArray(j) && j[0] && j[0].error && j[0].error.message) || ''; if (typeof d !== 'string') d = JSON.stringify(d); } catch { d = t; }
  d = String(d).replace(/\s+/g, ' ').slice(0, 300);
  if (/api[ _-]?key.{0,30}(not valid|invalid|expired|missing|not found)|invalid[ _-]?api[ _-]?key|incorrect api key|api_key_invalid|invalid x-api-key|no auth credentials|unauthenticated|authentication (failed|error)|invalid authentication/i.test(d + ' ' + t)) return tr('Clé API refusée : elle n’est pas valide pour « {0} ». Chaque fournisseur a sa propre clé : vérifiez que c’est bien celle de ce fournisseur, sans espace ni guillemet, et qu’elle est active.').replace('{0}', name || '') + (d ? ' — ' + d : '');
  const s = r.status, base = s === 401 || s === 403 ? 'Clé refusée par le fournisseur : vérifiez-la (et ses droits).' : s === 429 ? 'Limite atteinte chez le fournisseur (trop de demandes ou quota gratuit épuisé) : patientez ou changez de modèle.'
    : s === 404 ? 'Modèle ou adresse introuvable : vérifiez le nom du modèle (bouton « Actualiser la liste »).' : s === 413 ? 'Trop de texte pour ce modèle : réduisez la « limite de texte envoyé » dans les réglages.' : s === 402 ? 'Crédit insuffisant chez le fournisseur.'
    : s === 400 ? 'Requête refusée par le fournisseur (texte trop long, image non acceptée par ce modèle, ou modèle inadapté).' : tr('Erreur du fournisseur ({0}).').replace('{0}', s);
  return (base.includes('{0}') ? base : tr(base)) + (d ? ' — ' + d : '');
}

/* ---------- liste des modèles d'un fournisseur ---------- */
async function llmModels(p) {
  const key = llmD().keys[p.id] || '', base = llmBase(p); if (!base) throw new Error(tr(p.acct ? 'Indiquez l’identifiant de compte Cloudflare.' : 'Indiquez d’abord l’adresse du service.'));
  if (llmAcctBad(p)) throw new Error(tr(llmAcctBad(p)));
  const url = p.id === 'cloudflare' ? base.replace(/\/ai\/v1$/, '/ai/models/search?task=Text%20Generation&per_page=100') : p.f === 'gem' ? base + '/models?pageSize=200' : p.f === 'ant' ? base + '/models?limit=100' : base + '/models';
  const r = await llmFetch(url, { method: 'GET', headers: llmHeaders(p, key), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(await llmErr(r, p.n));
  const j = await r.json(); let ids;
  if (p.f === 'gem') ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
  else if (p.id === 'cloudflare') ids = (j.result || []).map(m => m && m.name).filter(n => /^@(cf|hf)\//.test(String(n || '')));   // chez Cloudflare « id » est un UUID : le nom du modèle est dans « name »
  else ids = (j.data || j.models || j.result || []).map(m => typeof m === 'string' ? m : m.id || m.name).filter(Boolean);
  ids = [...new Set(ids.map(String))].filter(m => !LLM_NOCHAT.test(m));
  if (p.free) { const f = ids.filter(p.free); if (f.length) ids = f; }
  if (!ids.length) throw new Error(tr('Aucun modèle de discussion trouvé.'));
  return ids.sort();
}

/* ---------- lecture des documents → texte ---------- */
const llmBlockTag = /^(P|DIV|H[1-6]|LI|UL|OL|TR|TABLE|BR|SECTION|ARTICLE|BLOCKQUOTE|PRE|HR)$/;
function llmDomText(root) {
  let s = '';
  const walk = n => {
    if (n.nodeType === 3) { s += n.nodeValue; return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName)) return;
    if (n.tagName === 'TD' || n.tagName === 'TH') { for (const k of n.childNodes) walk(k); s += ' | '; return; }
    const b = llmBlockTag.test(n.tagName); if (b) s += '\n'; for (const k of n.childNodes) walk(k); if (b) s += '\n';
  };
  walk(root); return s.replace(/[ \t]*\|[ \t]*(?=\n)/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const llmShrinkImg = (blob, max = 1600) => new Promise((ok, ko) => {
  const u = URL.createObjectURL(blob), i = new Image();
  i.onload = () => { URL.revokeObjectURL(u); const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.width * k)); c.height = Math.max(1, Math.round(i.height * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.85)); };
  i.onerror = () => { URL.revokeObjectURL(u); ko(new Error(tr('Image illisible.'))); }; i.src = u;
});
/* → { text } ou { image: dataURL } ; erreur lisible sinon */
async function llmExtract(blob, name) {
  const e = ext(name);
  if (LLM_IMG.test(e)) return { image: await llmShrinkImg(blob) };
  if (blob.size > 60e6) throw new Error(tr('Fichier trop volumineux (60 Mo maximum).'));
  if (e === 'doc' || e === 'xls' || e === 'ppt') throw new Error(tr('Ancien format binaire (.{0}) : enregistrez-le d’abord en .docx, .xlsx ou .pptx.').replace('{0}', e));
  const urls = []; let t = '';
  try {
    if (e === 'pdf') { t = await pdfToText(blob); if (t.replace(/\s/g, '').length < 20) throw new Error(tr('Ce PDF ne contient pas de texte (scan ?). Joignez plutôt des images (capture ou fichier image).')); }
    else if (e === 'docx' || e === 'odt' || e === 'rtf' || e === 'md' || e === 'markdown' || e === 'html' || e === 'htm') { const r = await edImport(blob, name); t = r.html ? llmDomText(new DOMParser().parseFromString('<body>' + r.html, 'text/html').body) : r.text; }
    else if (e === 'xlsx' || e === 'ods' || e === 'pptx' || e === 'odp') {
      const host = document.createElement('div'); await (e === 'xlsx' ? renderXlsx(blob, host) : e === 'pptx' ? renderPptx(blob, host, urls) : renderOdf(blob, host, urls));
      t = llmDomText(host);
    } else t = decodeText(await blob.arrayBuffer());
  } finally { urls.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* déjà libérée */ } }); }
  t = String(t || '').replace(/\u0000/g, '').trim(); if (!t) throw new Error(tr('Aucun texte trouvé dans ce fichier.'));
  return { text: t.length > LLM_MAXDOC ? t.slice(0, LLM_MAXDOC) : t };
}

/* ---------- choix des passages envoyés (documents plus longs que la limite) ---------- */
const llmNorm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function llmContext(docs, question, budget) {
  const total = docs.reduce((n, d) => n + d.text.length, 0), head = docs.length ? 'Documents fournis par l’utilisateur (texte extrait ; peut être incomplet) :' : '';
  const wrap = (d, body) => '<document nom="' + d.name.replace(/["<>]/g, '') + '">\n' + body + '\n</document>';
  if (!docs.length) return { text: '', cut: false, total: 0, used: 0 };
  if (total <= budget) return { text: head + '\n' + docs.map(d => wrap(d, d.text)).join('\n'), cut: false, total, used: total };
  const terms = [...new Set(llmNorm(question).split(/[^a-z0-9]+/).filter(w => w.length >= 3))];
  const chunks = [];
  docs.forEach((d, di) => { const paras = d.text.split(/\n{2,}/); let cur = '', n = 0; const push = () => { if (cur.trim()) chunks.push({ di, n: n++, t: cur.trim() }); cur = ''; }; for (const p of paras) { if (cur.length + p.length > 1800) push(); cur += (cur ? '\n\n' : '') + p; while (cur.length > 2400) { chunks.push({ di, n: n++, t: cur.slice(0, 1800) }); cur = cur.slice(1800); } } push(); });
  for (const c of chunks) { const low = llmNorm(c.t); c.s = terms.reduce((s, w) => { let k = 0, i = -1; while ((i = low.indexOf(w, i + 1)) >= 0 && k < 20) k++; return s + (k ? 1 + Math.log(k) : 0); }, 0) + (c.n === 0 ? 0.5 : 0); }
  const pick = new Set(); let used = 0;
  for (const c of [...chunks].sort((a, b) => b.s - a.s || a.di - b.di || a.n - b.n)) { if (used + c.t.length > budget) { if (used > budget * 0.9) break; continue; } pick.add(c); used += c.t.length; }
  const parts = docs.map((d, di) => { const cs = chunks.filter(c => c.di === di && pick.has(c)).sort((a, b) => a.n - b.n); let prev = -1, out = ''; for (const c of cs) { if (prev >= 0 && c.n !== prev + 1) out += '\n[…]\n'; out += (out && !out.endsWith('\n[…]\n') ? '\n\n' : '') + c.t; prev = c.n; } return wrap(d, out || '[aucun passage retenu]'); });
  return { text: head + '\n(Le texte est plus long que la limite : seuls les passages les plus proches de la question sont fournis, « […] » marque les coupures.)\n' + parts.join('\n'), cut: true, total, used };
}

/* ---------- construction de la requête, lecture de la réponse ---------- */
const llmDataParts = u => { const m = /^data:([^;]+);base64,(.*)$/.exec(u); return m ? { mime: m[1], b64: m[2] } : null; };
function llmRequest(p, key, model, sys, msgs, max) {
  const base = llmBase(p); let url, body;
  if (p.f === 'gem') {
    url = base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
    body = { contents: msgs.map(m => ({ role: m.r === 'u' ? 'user' : 'model', parts: [{ text: m.t || ' ' }, ...(m.imgs || []).map(llmDataParts).filter(Boolean).map(x => ({ inlineData: { mimeType: x.mime, data: x.b64 } }))] })), generationConfig: { maxOutputTokens: max } };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
  } else if (p.f === 'ant') {
    url = base + '/messages';
    body = { model, max_tokens: max, stream: true, messages: msgs.map(m => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.imgs && m.imgs.length ? [...m.imgs.map(llmDataParts).filter(Boolean).map(x => ({ type: 'image', source: { type: 'base64', media_type: x.mime, data: x.b64 } })), { type: 'text', text: m.t || ' ' }] : (m.t || ' ') })) };
    if (sys) body.system = sys;
  } else {
    url = base + '/chat/completions';
    body = { model, stream: true, max_tokens: max, messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...msgs.map(m => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.imgs && m.imgs.length ? [{ type: 'text', text: m.t || ' ' }, ...m.imgs.map(u => ({ type: 'image_url', image_url: { url: u } }))] : (m.t || ' ') }))] };
  }
  return { url, init: { method: 'POST', headers: llmHeaders(p, key), body: JSON.stringify(body) } };
}
const llmPiece = (p, j) => {   // texte contenu dans un morceau (flux) ou une réponse entière
  if (j.error) throw new Error(typeof j.error === 'string' ? j.error : j.error.message || JSON.stringify(j.error));
  if (p.f === 'gem') { if (j.promptFeedback && j.promptFeedback.blockReason && !j.candidates) throw new Error(tr('Demande bloquée par le fournisseur') + ' (' + j.promptFeedback.blockReason + ').'); const c = (j.candidates || [])[0]; return c && c.content ? (c.content.parts || []).filter(x => !x.thought).map(x => x.text || '').join('') : ''; }
  if (p.f === 'ant') { if (j.type === 'error') throw new Error((j.error && j.error.message) || 'Erreur'); return j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta' ? j.delta.text : (j.content && j.content[0] && j.content[0].text) || ''; }
  const c = (j.choices || [])[0]; if (!c) return ''; const v = (c.delta && c.delta.content) || (c.message && c.message.content) || ''; return typeof v === 'string' ? v : Array.isArray(v) ? v.map(x => x.text || '').join('') : '';
};
async function llmStream(p, r, onText) {
  const ct = r.headers.get('content-type') || '';
  if (!r.body || /application\/json/.test(ct)) { const j = await r.json(); const t = llmPiece(p, Array.isArray(j) ? j[0] : j); onText(t); return; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (!d || d === '[DONE]') continue;
      let j; try { j = JSON.parse(d); } catch { continue; }
      const t = llmPiece(p, j); if (t) onText(t);
    }
  }
}

/* ---------- mise en forme des réponses (Markdown simple → éléments sûrs, jamais de HTML brut) ---------- */
function llmInline(s) {
  const out = []; const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s][^*\n]*\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))|(https?:\/\/[^\s<>)"']+)/g; let last = 0, m;
  const txt = t => { if (t) out.push(document.createTextNode(t)); };
  while ((m = re.exec(s))) {
    txt(s.slice(last, m.index)); const x = m[0];
    if (m[1]) out.push(el('code', { nt: 1, textContent: x.slice(1, -1) }));
    else if (m[2] || m[3]) out.push(el('strong', { nt: 1, textContent: x.slice(2, -2) }));
    else if (m[4]) out.push(el('em', { nt: 1, textContent: x.slice(1, -1) }));
    else if (m[5]) { const k = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(x); out.push(el('a', { nt: 1, href: k[2], target: '_blank', rel: 'noopener noreferrer', textContent: k[1] })); }
    else out.push(el('a', { nt: 1, href: x, target: '_blank', rel: 'noopener noreferrer', textContent: x }));
    last = m.index + x.length;
  }
  txt(s.slice(last)); return out;
}
function llmMd(src) {
  const box = document.createDocumentFragment(), lines = String(src).replace(/\r\n?/g, '\n').split('\n'); let i = 0, para = [];
  const flush = () => { if (para.length) { box.append(el('p', {}, ...llmInline(para.join('\n')))); para = []; } };
  while (i < lines.length) {
    const ln = lines[i]; let m;
    if ((m = /^\s*```\s*([\w+#.-]*)\s*$/.exec(ln))) {
      flush(); const code = []; i++; while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]); i++;
      const txt = code.join('\n'); box.append(el('div', { className: 'llm-code' }, el('div', { className: 'llm-ch' }, el('span', { nt: 1, textContent: m[1] || 'texte' }), btn('Copier', 'copy', () => llmCopy(txt), 'sm')), el('pre', {}, el('code', { nt: 1, textContent: txt })))); continue;
    }
    if (!ln.trim()) { flush(); i++; continue; }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { flush(); box.append(el('h' + Math.min(4, m[1].length + 1), {}, ...llmInline(m[2]))); i++; continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(ln)) { flush(); box.append(el('hr')); i++; continue; }
    if (/^\s*>/.test(ln)) { flush(); const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); box.append(el('blockquote', {}, ...llmInline(q.join('\n')))); continue; }
    if (/^\s*\|.*\|\s*$/.test(ln) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && /-/.test(lines[i + 1])) {
      flush(); const row = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()), head = row(ln); i += 2; const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(row(lines[i++]));
      box.append(el('div', { className: 'llm-tb' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map(c => el('th', {}, ...llmInline(c))))), el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(c => el('td', {}, ...llmInline(c))))))))); continue;
    }
    if ((m = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(ln))) {
      flush(); const ord = /\d/.test(m[2]), items = []; while (i < lines.length && (m = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(lines[i]))) { items.push({ d: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), t: m[3] }); i++; }
      box.append(el(ord ? 'ol' : 'ul', {}, ...items.map(x => el('li', { style: x.d ? 'margin-left:' + x.d * 16 + 'px' : '' }, ...llmInline(x.t))))); continue;
    }
    para.push(ln); i++;
  }
  flush(); return box;
}
const llmCopy = async t => { try { await navigator.clipboard.writeText(t); toast('Copié.'); } catch { toast('Copie impossible ici : sélectionnez le texte à la main.', 5000); } };

/* ---------- modèles de prompt : stockés CHIFFRÉS (clé du profil) dans un fichier de votre cloud WebDAV, avec copie locale chiffrée ---------- */
const PR = { items: [], del: {}, st: 'idle', err: '', cloudOk: false, dirty: false, timer: 0, t: 0, ui: null };
const prConn = () => { const id = llmD().pcid, c = id && D.conns.find(x => x.id === id); return c || (typeof bkConn === 'function' && bkConn()) || D.conns.find(x => x.type === 'dav' || x.url) || null; };
const prPath = () => BK_DIR + '/sormick-' + SESSION.user.id + '.prompts.json';
const prNorm = o => {
  const out = { items: [], del: {} }, it = Array.isArray(o && o.items) ? o.items : [], del = o && o.del && typeof o.del === 'object' ? o.del : {};
  for (const x of it.slice(0, 400)) if (x && typeof x.id === 'string' && typeof x.p === 'string') out.items.push({ id: x.id.slice(0, 60), t: String(x.t || '').slice(0, 80), p: x.p.slice(0, 8000), g: String(x.g || '').slice(0, 40), c: +x.c || 0, u: +x.u || 0 });
  const lim = Date.now() - 90 * 864e5; for (const k of Object.keys(del).slice(0, 800)) if (+del[k] > lim) out.del[String(k).slice(0, 60)] = +del[k];
  return out;
};
const prSig = o => o.items.map(x => x.id + ':' + x.u).sort().join(',') + '|' + Object.keys(o.del).sort().map(k => k + ':' + o.del[k]).join(',');
const prMerge = (a, b) => {   // fusion de deux copies : l'élément le plus récent gagne ; une suppression plus récente que la modification l'emporte
  const m = new Map(); for (const x of [...a.items, ...b.items]) { const o = m.get(x.id); if (!o || x.u > o.u) m.set(x.id, x); }
  const del = { ...a.del }; for (const k in b.del) del[k] = Math.max(del[k] || 0, b.del[k]);
  for (const [id, x] of [...m]) if (del[id] && del[id] >= x.u) m.delete(id);
  return prNorm({ items: [...m.values()], del });
};
async function prIdb(op, v) {
  const db = await rndIdb(), key = 'prompts|' + SESSION.user.id;
  try { return await new Promise((ok, ko) => { const tx = db.transaction('idx', op === 'put' ? 'readwrite' : 'readonly'), q = op === 'put' ? tx.objectStore('idx').put(v, key) : tx.objectStore('idx').get(key); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); }); } finally { db.close(); }
}
const prUi = () => { try { if (PR.ui) PR.ui(); } catch { /* fenêtre fermée */ } };
async function prRead(c) {   // lit le fichier du cloud et le fusionne ; vrai si le cloud doit être mis à jour
  let t = null; try { t = await (await FS.read(c, prPath())).text(); } catch (e) { if (e.code !== 'path') throw e; }
  let cloud = { items: [], del: {} };
  if (t && t.trim()) { try { cloud = prNorm(await unseal(SESSION.key, t.trim(), SESSION.user.id)); } catch { throw new Error(tr('Le fichier des modèles de ce cloud ne peut pas être lu avec ce profil (autre clé de chiffrement) : rien n’a été modifié.')); } }
  const m = prMerge({ items: PR.items, del: PR.del }, cloud); PR.items = m.items; PR.del = m.del; PR.cloudOk = true;
  return prSig(m) !== prSig(cloud);
}
async function prFlush() {
  clearTimeout(PR.timer); PR.timer = 0; if (!SESSION) return;
  const c = prConn();
  try { await prIdb('put', await seal(SESSION.key, { v: 1, items: PR.items, del: PR.del }, SESSION.user.id)); } catch { /* copie locale facultative */ }
  if (!c) { PR.st = 'local'; PR.dirty = false; prUi(); return; }
  PR.st = 'save'; prUi();
  try {
    await prRead(c);   // toujours lire avant d'écrire : on ne remplace jamais une copie du cloud sans l'avoir fusionnée
    const v = await seal(SESSION.key, { v: 1, items: PR.items, del: PR.del }, SESSION.user.id);
    try { await FS.mkdir(c, BK_DIR); } catch { /* existe déjà */ }
    await FS.write(c, prPath(), new Blob([v], { type: 'text/plain' }));
    PR.dirty = false; PR.st = 'ok'; PR.err = ''; PR.t = Date.now();
  } catch (e) { PR.st = 'err'; PR.err = e && e.message || 'Erreur.'; PR.dirty = true; }
  prUi();
}
const prSoon = () => { PR.dirty = true; clearTimeout(PR.timer); PR.timer = setTimeout(prFlush, 700); prUi(); };
async function prLoad() {
  if (!SESSION) return; PR.st = 'load'; PR.err = ''; prUi();
  try { const v = await prIdb('get'); if (v) { const m = prMerge({ items: PR.items, del: PR.del }, prNorm(await unseal(SESSION.key, v, SESSION.user.id))); PR.items = m.items; PR.del = m.del; } } catch { /* pas de copie locale */ }
  const c = prConn(); if (!c) { PR.st = 'local'; prUi(); return; }
  try { const ch = await prRead(c); PR.st = 'ok'; PR.t = Date.now(); if (ch || PR.dirty) await prFlush(); } catch (e) { PR.st = 'err'; PR.err = e && e.message || 'Erreur.'; }
  prUi();
}
const prAdd = (it, id) => { const now = Date.now(), t = String(it.t || '').trim().slice(0, 80), p = String(it.p || '').slice(0, 8000), g = String(it.g || '').trim().slice(0, 40); if (!t || !p.trim()) return;
  const o = id && PR.items.find(x => x.id === id); if (o) Object.assign(o, { t, p, g, u: now }); else PR.items.push({ id: uid(), t, p, g, c: now, u: now }); prSoon(); };
const prDel = id => { PR.items = PR.items.filter(x => x.id !== id); PR.del[id] = Date.now(); prSoon(); };

/* ---------- verrou : le Client LLM (clés API, conversations, modèles) demande le mot de passe du profil ----------
   Autorisation liée à l'objet SESSION : elle tombe d'elle-même au verrouillage du bureau (SESSION = null) et à tout changement de profil (nouvelle SESSION). */
const LLMOK = { s: null, fail: 0, until: 0 };
const llmUnlocked = () => !!(SESSION && LLMOK.s === SESSION);
const llmLk = () => { const k = llmD().lk; return k && k.s && k.h ? k : null; };   // { s: sel, h: empreinte PBKDF2 } : dans le profil chiffré ; le mot de passe lui-même n'est jamais gardé
const llmLkSet = async pw => { const s = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))); llmD().lk = { s, h: await dlkHash(pw, s) }; save(); };
const llmLkOk = async pw => { const k = llmLk(); return !!k && await dlkHash(pw, k.s) === k.h; };
const llmLkNew = (a, b) => !a || a.length < 8 ? 'Mot de passe : 8 caractères minimum.' : a !== b ? 'Les deux mots de passe sont différents.' : '';
const llmWait = () => { const w = LLMOK.until - Date.now(); return w > 0 ? tr('Trop d’essais : patientez {0} s.').replace('{0}', Math.ceil(w / 1000)) : ''; };
const llmFailed = () => { LLMOK.fail++; if (LLMOK.fail >= 3) LLMOK.until = Date.now() + Math.min(60, 5 * (LLMOK.fail - 2)) * 1000; };
function llmWin() {
  if (llmUnlocked()) return llmWinMain();
  const s0 = SESSION; if (!s0) return null;
  let mode = llmLk() ? 'ask' : 'create', busy = false, wk = null;
  const body = el('div', { className: 'llm-lock' }), st = el('p', { className: 'mut llm-lkst', role: 'status' });
  const inp = (ph, ac) => el('input', { type: 'password', placeholder: ph, 'aria-label': ph, maxLength: 500, autocomplete: ac });
  const open = () => { if (SESSION !== s0) return; LLMOK.s = s0; LLMOK.fail = 0; wk.close(); llmWinMain(); };
  const run = async f => { if (busy) return; busy = true; try { await f(); } catch (e) { st.textContent = tr(e && e.message || 'Erreur.'); } busy = false; };
  const enter = (i, f) => { i.onkeydown = e => { if (e.key === 'Enter') f(); }; return i; };
  const draw = () => {
    st.textContent = '';
    if (mode === 'create') {
      const p1 = inp('Nouveau mot de passe du Client LLM (8 caractères minimum)', 'new-password'), p2 = inp('Confirmer le mot de passe du Client LLM', 'new-password');
      const go = () => run(async () => { const m = llmLkNew(p1.value, p2.value); if (m) { st.textContent = tr(m); return; } await llmLkSet(p1.value); open(); });
      enter(p1, () => p2.focus()); enter(p2, go);
      body.replaceChildren(ico('lock', 40), el('h3', { textContent: 'Créez le mot de passe du Client LLM' }),
        el('p', { className: 'mut', textContent: 'Ce mot de passe est propre au Client LLM : il protège l’accès à vos clés API, à vos conversations et à vos modèles de prompt. Il est enregistré (sous forme chiffrée, non lisible) dans votre profil. Il ne sera redemandé qu’après un verrouillage du bureau ou un changement de profil. Notez-le : en cas d’oubli, vous pourrez le réinitialiser avec le mot de passe de votre profil.' }),
        p1, p2, st, btn('Créer le mot de passe', 'key', go, 'pri wide'));
      setTimeout(() => p1.focus(), 50);
    } else if (mode === 'ask') {
      const pw = inp('Mot de passe du Client LLM', 'off');
      const go = () => run(async () => {
        if (!pw.value) return; const w = llmWait(); if (w) { st.textContent = w; return; }
        st.textContent = tr('Vérification…');
        if (await llmLkOk(pw.value)) { pw.value = ''; open(); return; }
        pw.value = ''; llmFailed(); st.textContent = tr('Mot de passe incorrect.'); pw.focus();
      });
      enter(pw, go);
      body.replaceChildren(ico('lock', 40), el('h3', { textContent: 'Client LLM verrouillé' }),
        el('p', { className: 'mut', textContent: 'Saisissez le mot de passe du Client LLM. Il ne sera plus demandé tant que le bureau n’est pas verrouillé et que vous ne changez pas de profil.' }),
        pw, st, btn('Déverrouiller', 'key', go, 'pri wide'), btn('Mot de passe oublié ?', 'help', () => { mode = 'reset'; draw(); }, 'sm'));
      setTimeout(() => pw.focus(), 50);
    } else {
      const pp = inp('Mot de passe de votre profil', 'off'), n1 = inp('Nouveau mot de passe du Client LLM (8 caractères minimum)', 'new-password'), n2 = inp('Confirmer le mot de passe du Client LLM', 'new-password');
      const fin = async () => { if (SESSION !== s0) return; await llmLkSet(n1.value); open(); };
      const bad = () => { const m = llmLkNew(n1.value, n2.value); if (m) st.textContent = tr(m); return !!m; };
      const goPw = () => run(async () => {
        if (bad()) return; const w = llmWait(); if (w) { st.textContent = w; return; }
        if (!pp.value) { st.textContent = tr('Saisissez le mot de passe de votre profil.'); return; }
        try { await unlockBlob(s0.user, pp.value); } catch (e) { pp.value = ''; if (e && e.message === BAD_PW) llmFailed(); throw e; }
        await fin();
      });
      const goPk = () => run(async () => { if (bad()) return; st.textContent = tr('En attente de votre clé d’accès…'); await pkCheck(s0.user); await fin(); });
      enter(pp, () => n1.focus()); enter(n1, () => n2.focus()); enter(n2, goPw);
      body.replaceChildren(ico('lock', 40), el('h3', { textContent: 'Réinitialiser le mot de passe du Client LLM' }),
        el('p', { className: 'mut', textContent: 'Pour prouver que c’est bien vous : saisissez le mot de passe de votre profil (celui de l’écran de connexion du bureau) ou utilisez votre clé d’accès, puis choisissez un nouveau mot de passe pour le Client LLM.' }),
        pp, n1, n2, st, btn('Réinitialiser', 'key', goPw, 'pri wide'),
        ...(typeof pkList === 'function' && typeof pkSupported === 'function' && pkSupported() && pkList(s0.user).length ? [btn('Utiliser ma clé d’accès', 'key', goPk, 'wide', 'Utiliser Windows Hello, Touch ID, votre téléphone ou votre clé de sécurité')] : []),
        btn('Retour', 'up', () => { mode = 'ask'; draw(); }, 'sm'));
      setTimeout(() => pp.focus(), 50);
    }
  };
  draw();
  wk = win('Client LLM', 'spark', [body], { w: 470, h: 560, cls: 'llmlockw' });
  return wk;
}

/* ---------- la fenêtre ---------- */
function llmWinMain() {
  const S = llmD(); let prov = llmProv(S.sel), conv = null, docs = [], imgs = [], busy = null, sideOpen = false;
  const newConv = () => ({ id: uid(), t: Date.now(), title: '', p: prov.id, m: '', msgs: [] });
  conv = newConv();
  const msgsBox = el('div', { className: 'llm-msgs', role: 'log', 'aria-live': 'polite' });
  const attBox = el('div', { className: 'llm-att' }), histBox = el('div', { className: 'llm-hist' });
  const provSel = el('select', { 'aria-label': 'Fournisseur', className: 'llm-prov' }), modIn = el('input', { className: 'llm-mod', list: 'llm-ml', placeholder: 'Modèle', maxLength: 200, 'aria-label': 'Modèle', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  const dl = el('datalist', { id: 'llm-ml' }), keyIn = el('input', { type: (window.CSS && CSS.supports && CSS.supports('-webkit-text-security', 'disc')) ? 'text' : 'password', className: 'llm-key', name: 'llm-key-' + uid(), placeholder: 'Clé API', maxLength: 500, 'aria-label': 'Clé API', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  /* Le champ est un champ texte masqué par CSS : les gestionnaires de mots de passe (Chrome, Bitwarden, 1Password…) ne le prennent pas pour un identifiant et ne le remplissent plus avec la clé d'un autre fournisseur */
  for (const a of ['data-lpignore', 'data-1p-ignore', 'data-bwignore', 'data-form-type']) keyIn.setAttribute(a, a === 'data-form-type' ? 'other' : 'true');
  const urlIn = el('input', { className: 'llm-url', placeholder: 'Adresse de l’API (…/v1)', maxLength: 300, 'aria-label': 'Adresse de l’API', autocapitalize: 'off', spellcheck: false, inputMode: 'url' });
  const acctIn = el('input', { className: 'llm-acct', placeholder: 'Identifiant de compte Cloudflare', maxLength: 80, 'aria-label': 'Identifiant de compte Cloudflare', autocapitalize: 'off', spellcheck: false });
  const note = el('p', { className: 'mut llm-note', nt: 1 }), getKey = btn('Obtenir une clé', 'key', () => { if (prov.k) window.open(prov.k, '_blank', 'noopener'); }, 'sm', 'Ouvre le site du fournisseur dans un nouvel onglet pour créer votre clé');
  /* Résultat de « Actualiser la liste » : grand bandeau visible (vert = réussi, rouge = échec) qui reste affiché ; le petit message passager était trop discret */
  const refMsg = el('div', { className: 'llm-refmsg', role: 'status', hidden: true, nt: 1 });
  let refT = 0; const showRef = (kind, text) => { clearTimeout(refT); refMsg.className = 'llm-refmsg ' + kind; refMsg.textContent = text; refMsg.hidden = false; if (kind === 'ok') refT = setTimeout(() => { refMsg.hidden = true; }, 20000); };
  const refB = btn('Actualiser la liste', 'refresh', async () => {
    const pv = prov; refB.disabled = true; showRef('wait', '⏳ ' + tr('Mise à jour de la liste…'));
    try { const l = await llmModels(pv); LLM_MODELS[pv.id] = l; if (pv === prov) { fillModels(); showRef('ok', '✔ ' + tr('{0} modèle(s) trouvé(s).').replace('{0}', l.length) + ' (' + pv.n + ')'); } else refMsg.hidden = true; }
    catch (e) { if (pv === prov) showRef('err', '✖ ' + tr('Échec de la mise à jour de la liste :') + ' ' + (e.message || tr('Liste indisponible.'))); }
    refB.disabled = false;
  }, 'sm', 'Demande au fournisseur la liste de ses modèles (votre clé est utilisée)');
  /* Liste de modèles agrandie (la petite flèche native est difficile à viser) : grand bouton + liste à lignes hautes ; la saisie libre et l'auto-complétion restent possibles */
  const mpop = el('div', { className: 'llm-mpop', role: 'listbox', hidden: true }), modBtn = btn('', 'down', () => togPop(), 'llm-modbtn', 'Choisir un modèle dans la liste'), modW = el('div', { className: 'llm-modw' }, modIn, modBtn, mpop);
  const closePop = () => { mpop.hidden = true; document.removeEventListener('pointerdown', outPop, true); };
  const outPop = e => { if (!modW.contains(e.target)) closePop(); };
  const togPop = () => {
    if (!mpop.hidden) return closePop();
    const l = LLM_MODELS[prov.id] || prov.m || [], cur = modIn.value.trim();
    mpop.replaceChildren(...(l.length ? l.map(m => el('button', { type: 'button', role: 'option', className: 'llm-mi' + (m === cur ? ' on' : ''), nt: 1, textContent: m, onclick: () => { modIn.value = m; modIn.dispatchEvent(new Event('change')); setSum(); closePop(); } })) : [el('p', { className: 'llm-mnone', textContent: 'Aucun modèle connu : cliquez sur « Actualiser la liste », ou saisissez le nom du modèle.' })]));
    mpop.hidden = false; document.addEventListener('pointerdown', outPop, true);
    const on = mpop.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  modW.addEventListener('keydown', e => { if (e.key === 'Escape' && !mpop.hidden) { e.stopPropagation(); closePop(); modIn.focus(); } });
  const fillModels = () => { const l = LLM_MODELS[prov.id] || prov.m; dl.replaceChildren(...l.map(m => el('option', { value: m }))); };
  const group = g => { const o = el('optgroup', { label: tr(g[1]) }); for (const p of LLM_P.filter(x => x.g === g[0])) o.append(el('option', { value: p.id, textContent: p.n, nt: 1 })); return o; };
  provSel.replaceChildren(...LLM_G.map(group));
  const showConn = () => {
    prov = llmProv(provSel.value); S.sel = prov.id; const x = S.ext[prov.id] || {};
    keyIn.hidden = !!prov.nokey; keyIn.value = S.keys[prov.id] || ''; keyIn.dataset.p = prov.id; guardFill(); refMsg.hidden = true; getKey.hidden = !prov.k; urlIn.hidden = !prov.edit; urlIn.value = x.url || prov.u; acctIn.hidden = !prov.acct; acctIn.value = x.acct || '';
    modIn.value = S.mod[prov.id] || (LLM_MODELS[prov.id] || prov.m)[0] || ''; fillModels();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(modIn.value)) { modIn.value = prov.m[0] || ''; S.mod[prov.id] = modIn.value; }   // un identifiant interne (UUID) n'est jamais un nom de modèle : anciens choix erronés de Cloudflare
    setSum(); note.replaceChildren(document.createTextNode(tr(prov.note || '')), ...(prov.g === 'free' ? [document.createElement('br'), document.createTextNode(tr('Les offres gratuites changent souvent : vérifiez les conditions sur le site du fournisseur.'))] : []));
  };
  provSel.value = prov.id;
  const sum = el('span', { className: 'llm-sum grow', nt: 1 }), setSum = () => { sum.textContent = prov.n + ' · ' + (modIn.value.trim() || '—'); };
  const cbtn = btn('', 'sliders', () => root.classList.toggle('cnopen'), 'sm llm-cbtn', 'Fournisseur, clé et modèle');
  let typed = false; const reset = () => { keyIn.value = S.keys[prov.id] || ''; };
  const keep = () => { const k = keyIn.value.replace(/\s+/g, '').replace(/^(Bearer|Authorization:?)/i, '').replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '');   /* espaces, retours à la ligne, guillemets ou « Bearer » collés par erreur */
    if (k !== keyIn.value) keyIn.value = k;
    if (keyIn.dataset.p === prov.id) {   // la valeur du champ ne peut être rangée que sous le fournisseur auquel elle a été affichée, et seulement si elle vient de vous (pas d'un remplissage automatique)
      if (k === (S.keys[prov.id] || '')) { /* inchangée */ } else if (typed) { if (k) S.keys[prov.id] = k; else delete S.keys[prov.id]; } else reset();
      typed = false;
    }
    S.mod[prov.id] = modIn.value.trim().slice(0, 200); const x = S.ext[prov.id] = S.ext[prov.id] || {}; if (prov.edit) x.url = urlIn.value.trim().slice(0, 300); if (prov.acct) x.acct = acctIn.value.trim().slice(0, 80); save(); setSum(); };
  provSel.onchange = () => { keep(); showConn(); save(); root.classList.toggle('cnopen', !prov.nokey && !S.keys[prov.id]); };
  /* Remplissage automatique du navigateur ou d'un gestionnaire de mots de passe : il met souvent la dernière valeur enregistrée dans le champ (et déclenche « change »), ce qui écrasait la clé d'un autre fournisseur.
     Une clé n'est donc acceptée que si elle est tapée, collée ou glissée par vous ; sinon le champ revient à la clé enregistrée pour CE fournisseur. */
  for (const ev of ['keydown', 'paste', 'drop', 'cut']) keyIn.addEventListener(ev, () => { typed = true; });
  for (const i of [modIn, urlIn, acctIn]) i.onchange = keep;
  keyIn.onchange = () => keep();
  keyIn.onpaste = () => setTimeout(keep, 0);
  function guardFill() { typed = false; for (const ms of [0, 120, 500, 1500]) setTimeout(() => { if (keyIn.dataset.p === prov.id && !typed && document.activeElement !== keyIn && keyIn.value !== (S.keys[prov.id] || '')) reset(); }, ms); }

  /* --- messages --- */
  const atBottom = () => msgsBox.scrollHeight - msgsBox.scrollTop - msgsBox.clientHeight < 80;
  const toEnd = () => { msgsBox.scrollTop = msgsBox.scrollHeight; };
  const bubble = (m, idx) => {
    if (m.r === 'u') {
      return el('div', { className: 'llm-m u' }, ...(m.docs && m.docs.length ? [el('div', { className: 'llm-dn' }, ...m.docs.map(n => el('span', { className: 'chip', nt: 1, textContent: '📄 ' + n })))] : []),
        ...(m.imgs && m.imgs.length ? [el('div', { className: 'llm-ti' }, ...m.imgs.map(u => el('img', { src: u, alt: tr('Image jointe') })))] : []), ...(m.ni ? [el('div', { className: 'mut', textContent: tr('{0} image(s) jointe(s) (non gardée(s) dans l’historique)').replace('{0}', m.ni) })] : []), el('div', { className: 'llm-tx', nt: 1, textContent: m.t }));
    }
    const b = el('div', { className: 'llm-m a' }), body = el('div', { className: 'llm-body' }), foot = el('div', { className: 'llm-foot' });
    b.append(el('div', { className: 'llm-who mut', nt: 1, textContent: (m.pn || '') + (m.mm ? ' · ' + m.mm : '') }), body, foot);
    b._set = (t, fin) => { body.replaceChildren(llmMd(t)); if (m.err) body.append(el('p', { className: 'llm-err', nt: 1, textContent: m.err })); if (fin) { foot.replaceChildren(btn('Copier', 'copy', () => llmCopy(m.t), 'sm'), ...(idx === conv.msgs.length - 1 && !busy ? [btn('Régénérer', 'refresh', () => regen(), 'sm')] : [])); } };
    b._set(m.t || '', true); return b;
  };
  const drawMsgs = () => {
    if (!conv.msgs.length) { msgsBox.replaceChildren(el('div', { className: 'llm-empty' }, el('div', { className: 'llm-big' }, ico('spark', 40)), el('h3', { textContent: 'Posez votre question à l’IA de votre choix' }),
      el('p', { className: 'mut', textContent: 'Choisissez un fournisseur et collez votre clé (elle reste dans votre profil chiffré). Joignez au besoin un document (PDF, Word, Excel, PowerPoint, texte…) depuis cet ordinateur ou votre WebDAV, ou capturez une zone d’un onglet.' }),
      el('p', { className: 'mut', textContent: 'Vos messages et le texte des documents joints sont envoyés directement au fournisseur choisi. Les offres gratuites peuvent servir à entraîner leurs modèles : évitez les documents confidentiels.' }))); return; }
    msgsBox.replaceChildren(...conv.msgs.map(bubble)); toEnd();
  };
  const drawAtt = () => {
    attBox.replaceChildren(...docs.map((d, i) => el('span', { className: 'chip llm-chip' }, '📄 ', el('span', { nt: 1, textContent: d.name + ' (' + (d.text.length >= 1e6 ? (d.text.length / 1e6).toFixed(1) + ' M' : Math.max(1, Math.round(d.text.length / 1000)) + ' k') + ' ' + tr('car.') + ')' }), el('button', { type: 'button', className: 'llm-x', 'aria-label': tr('Retirer'), title: 'Retirer', onclick: () => { docs.splice(i, 1); drawAtt(); } }, '×'))),
      ...imgs.map((u, i) => el('span', { className: 'llm-chip llm-ichip' }, el('img', { src: u, alt: tr('Image jointe') }), el('button', { type: 'button', className: 'llm-x', 'aria-label': tr('Retirer'), title: 'Retirer', onclick: () => { imgs.splice(i, 1); drawAtt(); } }, '×'))));
    attBox.hidden = !docs.length && !imgs.length;
  };
  const addFiles = async list => {
    for (const f of list) {
      try {
        if (docs.length >= 12 && !LLM_IMG.test(ext(f.name))) { toast('12 documents au maximum par conversation.'); break; }
        toast(tr('Lecture de « {0} »…').replace('{0}', f.name), 2000);
        const r = await llmExtract(f.blob || f, f.name);
        if (r.image) { if (imgs.length >= 6) { toast('6 images au maximum par message.'); continue; } imgs.push(r.image); } else { docs = docs.filter(d => d.name !== f.name); docs.push({ name: f.name, text: r.text }); }
        drawAtt();
      } catch (e) { toast(f.name + ' : ' + (e.message || 'lecture impossible.'), 7000); }
    }
  };
  const fileIn = el('input', { type: 'file', multiple: true, hidden: true, accept: '.pdf,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.html,.htm,.docx,.odt,.rtf,.xlsx,.ods,.pptx,.odp,.log,.ini,.yml,.yaml,.js,.css,.srt,.vtt,.png,.jpg,.jpeg,.gif,.webp,text/*' });
  fileIn.onchange = async () => { const l = [...fileIn.files]; fileIn.value = ''; await addFiles(l); };
  const cloudB = btn('Joindre depuis le WebDAV…', 'cloud', async () => {
    const r = await pickCloud(['pdf', 'doc', 'text', 'legacy', 'image'], 'add'); if (!r || !r.files.length) return;
    for (const t of r.files) { try { toast(tr('Téléchargement de « {0} »…').replace('{0}', t.name), 2500); const blob = await FS.read(t.c, t.path); await addFiles([{ name: t.name, blob }]); } catch (e) { toast(t.name + ' : ' + (e.message || 'lecture impossible.'), 7000); } }
  }, '', 'Joindre un document ou une image qui se trouve sur un de vos lecteurs WebDAV');
  const capB = typeof vpCanCapture === 'function' && vpCanCapture() && typeof vpGrabScreen === 'function' ? btn('Capturer une zone d’un onglet…', 'camera', async () => {
    if (imgs.length >= 6) return toast('6 images au maximum par message.');
    let c; try { c = await vpGrabScreen(); } catch (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') toast(tr('Capture impossible : {0}').replace('{0}', e.message || e.name), 6000); return; }
    const b = await vpCropper(c, 16 / 9, true); if (!b) return;
    try { imgs.push(await llmShrinkImg(b)); drawAtt(); toast('Image jointe à votre prochaine question (modèles qui lisent les images).', 4500); } catch { toast('Image illisible.'); }
  }, '', 'Capturer une zone d’un autre onglet (page web, vidéo, document…) et la joindre à votre question') : null;

  /* --- envoi --- */
  const ta = el('textarea', { className: 'llm-ta', rows: 2, placeholder: 'Votre question… (Entrée = envoyer, Maj+Entrée = nouvelle ligne)', maxLength: 60000, 'aria-label': 'Votre question' });
  const sendB = btn('Envoyer', 'send', () => send(), 'pri'), stopB = btn('Arrêter', 'stop', () => { if (busy) busy.abort(); }, 'dng');
  const setBusy = v => { busy = v; sendB.hidden = !!v; stopB.hidden = !v; ta.disabled = false; };
  const run = async () => {   // appelle le fournisseur pour la dernière question de la conversation
    const key = (S.keys[prov.id] || '').trim(), model = modIn.value.trim();
    if (!prov.nokey && !key) { toast('Collez d’abord votre clé API (bouton « Obtenir une clé » pour en créer une).', 6000); keyIn.focus(); return false; }
    if (!model) { toast('Choisissez ou saisissez un modèle.', 5000); modIn.focus(); return false; }
    if (!llmBase(prov)) { toast(prov.acct ? 'Indiquez l’identifiant de compte Cloudflare.' : 'Indiquez l’adresse de l’API.', 5000); (prov.acct ? acctIn : urlIn).focus(); return false; }
    if (llmAcctBad(prov)) { toast(llmAcctBad(prov), 9000); acctIn.focus(); return false; }
    keep(); const q = [...conv.msgs].reverse().find(m => m.r === 'u'); const ctx = llmContext(docs, (q && q.t) || '', Math.max(5000, S.ctx | 0));
    const sys = [S.sys.trim() || 'You are a helpful assistant. Reply in the language of the user, clearly and reliably. If you are not sure, say so.', ctx.text].filter(Boolean).join('\n\n');
    const am = { r: 'a', t: '', pn: prov.n, mm: model }; conv.msgs.push(am); const node = bubble(am, conv.msgs.length - 1); msgsBox.append(node); toEnd();
    const ac = new AbortController(); setBusy(ac); let pend = false;
    const paint = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; const st = atBottom(); node._set(am.t, false); if (st) toEnd(); }); };
    try {
      const hist = conv.msgs.slice(0, -1).filter(m => m.r === 'u' || m.t), rq = llmRequest(prov, key, model, sys, hist, Math.max(256, S.max | 0));
      if (ctx.cut) toast(tr('Document long : {0} caractères sur {1} envoyés (passages choisis selon votre question).').replace('{0}', ctx.used).replace('{1}', ctx.total), 5000);
      const r = await llmFetch(rq.url, { ...rq.init, signal: ac.signal });
      if (!r.ok) throw new Error(await llmErr(r, prov.n));
      await llmStream(prov, r, t => { am.t += t; paint(); });
      if (!am.t.trim()) am.err = tr('Réponse vide : le modèle n’a rien renvoyé (essayez un autre modèle).');
    } catch (e) {
      if (e && e.name === 'AbortError') am.err = am.t ? '' : tr('Interrompu.');
      else { const m = e && e.message || ''; am.err = /CORS|relais|Connexion|fetch|network|Failed/i.test(m) || (e && e.name === 'TypeError') ? tr('Connexion impossible : le fournisseur refuse l’accès direct depuis un site web (CORS) ou n’est pas joignable. Essayez le relais du site (Stockage cloud → Relais), ou un autre fournisseur.') + (m ? ' — ' + m.slice(0, 160) : '') : m || tr('Erreur inconnue.'); }
    } finally { setBusy(null); }
    node._set(am.t, true); persist(); drawHist(); return true;
  };
  const send = async () => {
    if (busy) return; const t = ta.value.trim(); if (!t && !imgs.length) return;
    const m = { r: 'u', t: t || tr('(voir l’image jointe)'), imgs: imgs.slice(), docs: docs.map(d => d.name) }; conv.msgs.push(m); if (!conv.title) conv.title = (t || tr('Image')).replace(/\s+/g, ' ').slice(0, 60);
    conv.p = prov.id; conv.m = modIn.value.trim(); const keepTa = ta.value; ta.value = ''; imgs = []; drawAtt();
    if (conv.msgs.length === 1) msgsBox.replaceChildren(); msgsBox.append(bubble(m, conv.msgs.length - 1)); toEnd();
    if (!(await run())) { conv.msgs.pop(); ta.value = keepTa; drawMsgs(); }
  };
  const regen = async () => { if (busy) return; const l = conv.msgs[conv.msgs.length - 1]; if (!l || l.r !== 'a') return; conv.msgs.pop(); drawMsgs(); await run(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };

  /* --- historique (profil chiffré) --- */
  const persist = () => {
    if (!S.keep || !conv.msgs.some(m => m.r === 'a' && m.t)) return;
    const c = { id: conv.id, t: Date.now(), title: conv.title, p: conv.p, m: conv.m, msgs: conv.msgs.filter(m => m.r === 'u' || m.t).map(m => m.r === 'u' ? { r: 'u', t: m.t.slice(0, 20000), docs: (m.docs || []).slice(0, 12), ni: (m.imgs || []).length || m.ni || 0 } : { r: 'a', t: m.t.slice(0, 40000), pn: m.pn || '', mm: m.mm || '' }) };
    S.hist = [c, ...S.hist.filter(x => x.id !== c.id)].slice(0, 30); save();
  };
  const open = c => { if (busy) return toast('Attendez la fin de la réponse (ou arrêtez-la).'); conv = { ...c, msgs: c.msgs.map(m => ({ ...m })) }; if (llmProv(c.p).id === c.p) { provSel.value = c.p; showConn(); if (c.m) modIn.value = c.m; } sideOpen = false; root.classList.remove('side'); drawMsgs(); drawHist(); };
  const fresh = () => { if (busy) return toast('Attendez la fin de la réponse (ou arrêtez-la).'); conv = newConv(); docs = []; imgs = []; drawAtt(); drawMsgs(); drawHist(); sideOpen = false; root.classList.remove('side'); ta.focus(); };
  const drawHist = () => histBox.replaceChildren(...(S.hist.length ? S.hist.map(c => el('div', { className: 'li' + (c.id === conv.id ? ' on' : ''), tabIndex: 0, role: 'button', onclick: () => open(c), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) open(c); } },
    el('span', { className: 'grow llm-ht', nt: 1, textContent: c.title || tr('Conversation') }), btn('', 'trash', async e => { e.stopPropagation(); if (await confirmBox('Supprimer cette conversation ?', 'Supprimer', true)) { S.hist = S.hist.filter(x => x.id !== c.id); save(); if (c.id === conv.id) fresh(); else drawHist(); } }, 'sm dng', 'Supprimer'))) : [el('p', { className: 'mut', textContent: S.keep ? 'Aucune conversation enregistrée.' : 'Historique désactivé (réglages).' })]));
  const settingsB = btn('Réglages', 'sliders', async () => {
    const v = await dialog('Réglages du Client LLM', [
      { k: 'sys', label: 'Consigne permanente (facultatif) : ton, langue, rôle…', type: 'textarea', value: S.sys, max: 2000 },
      { k: 'ctx', label: 'Limite de texte envoyé pour les documents (caractères)', type: 'select', value: String(S.ctx), options: [['30000', '30 000 (petits modèles)'], ['100000', '100 000 (recommandé)'], ['300000', '300 000'], ['800000', '800 000 (grands contextes)']] },
      { k: 'max', label: 'Longueur maximale de la réponse (jetons)', type: 'select', value: String(S.max), options: [['1024', '1 024'], ['4096', '4 096'], ['8192', '8 192'], ['16384', '16 384']] },
      { k: 'keep', label: 'Garder l’historique des conversations (texte seulement, dans le profil chiffré)', type: 'select', value: S.keep ? '1' : '0', options: [['1', 'Oui'], ['0', 'Non (rien n’est gardé)']] }], 'Enregistrer', { note: 'Les clés API sont gardées dans votre profil chiffré (comme les mots de passe WebDAV). Elles ne sont envoyées qu’au fournisseur choisi.' });
    if (!v) return; S.sys = String(v.sys || '').slice(0, 2000); S.ctx = +v.ctx || 100000; S.max = +v.max || 4096; S.keep = v.keep === '1'; if (!S.keep) S.hist = []; save(); drawHist();
  }, 'sm', 'Consigne permanente, limite de texte, historique');
  const lkB = btn('Mot de passe du client', 'key', async () => {
    const v = await dialog('Mot de passe du Client LLM', [{ k: 'o', label: 'Mot de passe actuel', type: 'password', req: true, max: 500 }, { k: 'n', label: 'Nouveau mot de passe (8 caractères minimum)', type: 'password', req: true, max: 500 }, { k: 'n2', label: 'Confirmer le nouveau mot de passe', type: 'password', req: true, max: 500 }], 'Changer', { check: x => llmLkNew(x.n, x.n2) });
    if (!v) return; const w = llmWait(); if (w) return toast(w, 4000);
    if (!(await llmLkOk(v.o))) { llmFailed(); return toast('Mot de passe incorrect.', 4000); }
    await llmLkSet(v.n); toast('Mot de passe du Client LLM changé.', 3000);
  }, 'sm', 'Changer le mot de passe du Client LLM');
  const forgetB = btn('Effacer mes clés', 'trash', async () => { if (await confirmBox('Effacer toutes les clés API enregistrées dans ce profil ?', 'Effacer', true)) { S.keys = {}; save(); showConn(); toast('Clés effacées.'); } }, 'sm dng', 'Retire toutes les clés API de ce profil');

  /* --- modèles de prompt : recherche, insertion, création --- */
  const ppSearch = el('input', { type: 'search', className: 'llm-pps', placeholder: 'Rechercher un modèle de prompt (titre, catégorie, texte)…', maxLength: 100, 'aria-label': 'Rechercher un modèle de prompt', autocomplete: 'off', spellcheck: false });
  const ppList = el('div', { className: 'llm-ppl', role: 'listbox' }), ppStat = el('p', { className: 'mut llm-ppst', nt: 1 }), ppSel = el('select', { className: 'llm-ppd', 'aria-label': 'Cloud de stockage des modèles' });
  let ppI = 0, ppRows = [];
  const ppClose = () => { ppBox.hidden = true; ta.focus(); };
  const ppInsert = it => {
    const s0 = ta.selectionStart, e0 = ta.selectionEnd, v = ta.value, before = v.slice(0, s0), after = v.slice(e0);
    ta.value = (before + it.p + after).slice(0, 60000); const ph = /\{\{[^}]{1,60}\}\}/.exec(it.p); ppBox.hidden = true; ta.focus();
    if (ph) { const a = before.length + ph.index; ta.setSelectionRange(a, a + ph[0].length); } else { const a = before.length + it.p.length; ta.setSelectionRange(a, a); }
  };
  const ppEdit = async it => {
    const v = await dialog('Modèle de prompt', [
      { k: 't', label: 'Titre', value: (it && it.t) || '', max: 80, req: true },
      { k: 'g', label: 'Catégorie (facultatif)', value: (it && it.g) || '', max: 40 },
      { k: 'p', label: 'Texte du prompt', type: 'textarea', rows: 9, value: (it && it.p) || '', max: 8000, req: true }], 'Enregistrer',
      { note: 'Astuce : écrivez {{ce qu’il faut remplir}} : cette partie sera sélectionnée après l’insertion (touche Tab = suivante).' });
    if (!v) return; prAdd(v, it && it.id); ppDraw();
  };
  const ppDraw = () => {
    const terms = ppSearch.value.toLowerCase().split(/\s+/).filter(Boolean);
    ppRows = PR.items.filter(x => { const h = (x.t + ' ' + x.g + ' ' + x.p).toLowerCase(); return terms.every(t => h.includes(t)); })
      .sort((a, b) => { const ta_ = terms.length ? (b.t.toLowerCase().includes(terms[0]) ? 1 : 0) - (a.t.toLowerCase().includes(terms[0]) ? 1 : 0) : 0; return ta_ || a.t.localeCompare(b.t, uiLang(), { numeric: true, sensitivity: 'base' }); });
    if (ppI >= ppRows.length) ppI = Math.max(0, ppRows.length - 1);
    ppList.replaceChildren(...(ppRows.length ? ppRows.map((x, i) => el('div', { className: 'llm-ppr' + (i === ppI ? ' on' : ''), role: 'option', tabIndex: -1, onclick: () => ppInsert(x), onmouseenter: () => { ppI = i; for (const [j, n] of [...ppList.children].entries()) n.classList.toggle('on', j === i); } },
      el('div', { className: 'llm-pph1' }, el('b', { className: 'grow', nt: 1, textContent: x.t }), ...(x.g ? [el('span', { className: 'chip', nt: 1, textContent: x.g })] : []),
        btn('', 'edit', e => { e.stopPropagation(); ppEdit(x); }, 'sm', 'Modifier ce modèle'), btn('', 'trash', async e => { e.stopPropagation(); if (await confirmBox('Supprimer ce modèle de prompt ?', 'Supprimer', true)) { prDel(x.id); ppDraw(); } }, 'sm dng', 'Supprimer')),
      el('div', { className: 'mut llm-ppp', nt: 1, textContent: x.p.replace(/\s+/g, ' ').slice(0, 160) }))) : [el('p', { className: 'mut llm-ppnone', textContent: PR.items.length ? 'Aucun modèle ne correspond à la recherche.' : 'Aucun modèle de prompt. Créez-en un avec « Nouveau modèle ».' })]));
    const c = prConn(), nm = c ? (c.name || hostOf(c.url)) : '';
    ppStat.textContent = PR.st === 'load' ? tr('Chargement…') : PR.st === 'save' ? tr('Enregistrement…') : PR.st === 'err' ? '⚠ ' + PR.err : PR.st === 'local' || !c ? tr('Aucun cloud WebDAV connecté : modèles gardés sur cet appareil seulement.') : tr('Enregistrés (chiffrés) sur « {0} » : {1} modèle(s).').replace('{0}', nm).replace('{1}', PR.items.length);
    ppStat.classList.toggle('llm-pperr', PR.st === 'err');
    const cur = llmD().pcid || ''; ppSel.replaceChildren(el('option', { value: '', textContent: tr('Cloud de sauvegarde (automatique)') }), ...D.conns.map(x => el('option', { value: x.id, nt: 1, textContent: x.name || hostOf(x.url) }))); ppSel.value = D.conns.some(x => x.id === cur) ? cur : '';
  };
  ppSearch.oninput = () => { ppI = 0; ppDraw(); };
  ppSearch.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ppClose(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ppI = Math.max(0, Math.min(ppRows.length - 1, ppI + (e.key === 'ArrowDown' ? 1 : -1))); ppDraw(); const n = ppList.children[ppI]; if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && ppRows[ppI] && !e.isComposing) { e.preventDefault(); ppInsert(ppRows[ppI]); }
  };
  ppSel.onchange = () => { llmD().pcid = ppSel.value; save(); PR.cloudOk = false; PR.dirty = true; prLoad(); };
  const ppOpen = () => { ppSearch.value = ''; ppI = 0; ppBox.hidden = false; ppDraw(); ppSearch.focus(); if (!PR.t || Date.now() - PR.t > 60000 || PR.st === 'err') prLoad(); };
  const ppBox = el('div', { className: 'llm-pp', hidden: true },
    el('div', { className: 'llm-pphd' }, ppSearch, btn('', 'x', () => ppClose(), 'sm', 'Fermer')), ppList,
    el('div', { className: 'row tight llm-ppf' }, btn('Nouveau modèle', 'plus', () => ppEdit(null), 'pri sm'), btn('Enregistrer le texte saisi comme modèle', 'save', () => ppEdit({ p: ta.value }), 'sm'), ppSel), ppStat);
  PR.ui = () => { if (!ppBox.hidden) ppDraw(); };
  const ppB = btn('Modèles de prompt', 'book', () => (ppBox.hidden ? ppOpen() : ppClose()), '', 'Modèles de prompt : cliquez ici, ou tapez « / » dans la zone de saisie vide');
  ta.addEventListener('keydown', e => {
    if (e.key === '/' && !ta.value && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) { e.preventDefault(); ppOpen(); }
    else if (e.key === 'Tab' && !e.shiftKey && /\{\{[^}]{1,60}\}\}/.test(ta.value.slice(ta.selectionEnd))) { const m = /\{\{[^}]{1,60}\}\}/.exec(ta.value.slice(ta.selectionEnd)); e.preventDefault(); const a = ta.selectionEnd + m.index; ta.setSelectionRange(a, a + m[0].length); }
  });

  const root = el('div', { className: 'llm' },
    el('div', { className: 'llm-side' }, btn('Nouvelle conversation', 'plus', fresh, 'pri'), histBox, el('div', { className: 'row tight' }, settingsB, lkB, forgetB)),
    el('div', { className: 'llm-main' },
      el('div', { className: 'llm-conn' }, btn('', 'list', () => { sideOpen = !sideOpen; root.classList.toggle('side', sideOpen); }, 'sm llm-sidebtn', 'Conversations'), sum, cbtn, provSel, keyIn, getKey, acctIn, urlIn, modW, dl, refB, refMsg, note),
      msgsBox, attBox,
      el('div', { className: 'llm-comp' }, ppBox, ta, el('div', { className: 'row tight llm-acts' }, ppB, btn('Joindre un fichier…', 'paperclip', () => fileIn.click(), '', 'Joindre un document (PDF, Word, Excel, PowerPoint, texte…) ou une image de cet ordinateur'), fileIn, cloudB, ...(capB ? [capB] : []), el('span', { className: 'grow' }), sendB, stopB))));
  stopB.hidden = true;
  const w = win('Client LLM', 'spark', [root], { w: 1040, h: 740, max: true, cls: 'llmw', onclose: () => { if (busy) busy.abort(); } });
  showConn(); root.classList.toggle('cnopen', !prov.nokey && !S.keys[prov.id]); drawMsgs(); drawAtt(); drawHist(); setTimeout(() => ta.focus(), 50);
  return w;
}
