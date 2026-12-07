'use strict';
/* Pense-Bête autonome (/Pense-Bete/) : aucun bureau, aucun fichier de profil. Connexion = mot de passe ou passkey de Pense-Bête.
   Ce fichier installe l'application (PWA), choisit la langue et démarre memoApp. */
(() => {
  const root = document.getElementById('pbroot');
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
  let deferred = null; const subs = new Set();
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; subs.forEach(f => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach(f => f()); try { toast('Pense-Bête est installé.', 4000); } catch { /* facultatif */ } });
  const pwaBtn = () => {
    const box = el('div', { className: 'col' }), draw = () => {
      if (!box.isConnected && subs.size > 20) return;
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      box.replaceChildren(standalone() ? el('p', { className: 'mut', textContent: 'Pense-Bête est installé sur cet appareil.' })
        : deferred ? btn('Installer Pense-Bête', 'download', async () => { const d = deferred; deferred = null; try { await d.prompt(); await d.userChoice; } catch { /* annulé */ } subs.forEach(f => f()); }, 'wide')
        : el('p', { className: 'mut', textContent: ios ? 'Pour installer : touchez « Partager » puis « Sur l’écran d’accueil ».' : 'Pour installer : menu du navigateur → « Installer l’application » (ou « Ajouter à l’écran d’accueil »).' }));
    };
    subs.add(draw); draw(); return box;
  };
  const langPicker = onchange => {
    const s = el('select', { 'aria-label': tr('Langue de l’interface'), nt: 1 }); s.append(...I18N_LANGS.map(([c, n]) => el('option', { value: c, textContent: n, nt: 1 }))); s.value = LANG;
    s.onchange = () => { i18nSet(s.value); onchange && onchange(); };
    return el('label', { className: 'fld' }, el('span', { className: 'mut', textContent: 'Langue de l’interface' }), s);
  };
  const q = new URLSearchParams(location.search), start = q.get('new');
  document.documentElement.classList.add('pbpage');
  const hm = /^#pb=(PB1\.[A-Za-z0-9+/=]+)$/.exec(location.hash), startCode = hm ? hm[1] : '';   // lien de transfert depuis le bureau (chiffré par une phrase secrète)
  if (hm) try { history.replaceState(null, '', location.pathname + location.search); } catch { /* facultatif */ }
  memoApp({ container: root, mode: 'page', langPicker, pwaBtn, startCode, start: start === 'task' ? 'task' : start === 'note' ? 'note' : '' });
  if (start) try { history.replaceState(null, '', location.pathname); } catch { /* facultatif */ }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { /* hors ligne non disponible */ });
})();
