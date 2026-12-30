'use strict';
/* Service Worker de Pense-Bête (/Pense-Bete/) : permet l'installation et l'ouverture hors connexion du PROGRAMME (fichiers publics du site).
   Aucune donnée de l'utilisateur n'y passe : les notes restent chiffrées dans IndexedDB / vos lecteurs WebDAV, et les requêtes vers
   d'autres sites (WebDAV, relais) ne sont jamais interceptées. */
const CACHE = 'pb-shell-v1';
const SHELL = ['./', 'index.html', 'sandbox.html', 'page.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'favicon.png', 'apple-touch-icon.png',
  '../style.css', '../memo.css', '../responsive.js', '../config.js', '../i18n.js', '../jszip.min.js', '../memo-lite.js', '../medialinks.js', '../export-formats.js',
  '../playlist.js', '../memo-core.js', '../memo-ed.js', '../memo-x.js', '../memo-ui.js', '../memo-app.js', '../memo-export.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pb-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'purge') e.waitUntil(caches.delete(CACHE)); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/_dav/')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const n = await fetch(r); if (n.ok && n.type === 'basic') c.put(r, n.clone()).catch(() => {}); return n; }   // en ligne : toujours la version à jour
    catch { return (await c.match(r)) || (await c.match(r, { ignoreSearch: true })) || (r.mode === 'navigate' ? await c.match('index.html') : null) || Response.error(); }
  })());
});
