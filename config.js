'use strict';
/* Configuration publique. Aucun secret ici : le dépôt est public.
   - CONTACT : adresse de contact, jamais affichée dans l'interface (le lien « Contactez-moi » ouvre un e-mail).
   - RELAY_URL : vide par défaut. L'adresse du relais (Cloudflare Worker) et son jeton secret se saisissent dans l'application, pas ici.
   L'adresse de contact est seulement masquée (inversée + base64) pour échapper aux robots ; ce n'est PAS un chiffrement : un navigateur doit
   pouvoir les lire pour fonctionner. La protection réelle est que rien de confidentiel ne figure dans le dépôt. */
const dec = s => [...atob(s)].reverse().join('');
const CONTACT = { to: () => dec('ZW0udHhuaUBrY2ltcm9z') };
const RELAY_URL = '';   // laissé vide : l'adresse et le jeton du relais se saisissent une fois dans l'application (Stockages → Relais), chiffrés dans votre profil

/* PAIR_URL : adresse de VOTRE relais (le même Worker Cloudflare que RELAY_URL/« /pair »), utilisée par le jumelage téléphone/TV par QR code
   (voir app.js, restorePhoneDlg()). Contrairement à RELAY_URL, elle n'a pas besoin d'être tenue secrète ni saisie après connexion : le jumelage
   doit justement fonctionner AVANT toute connexion (écran de première utilisation / écran de connexion), donc cette adresse est publique, comme
   CANON_ORIGIN ci-dessous. Si vous la laissez vide, l'application demande l'adresse du relais une seule fois (gardée ensuite sur cet appareil,
   dans son stockage local — jamais dans ce fichier) la première fois que vous utilisez le jumelage par QR code. */
const PAIR_URL = 'https://sormick-relais.micky75016.workers.dev';

/* Adresse canonique du site : « www.sormickpc.app » et « sormickpc.app » sont, pour le navigateur, DEUX sites distincts (stockage local, profils et Pense-Bête séparés).
   Quiconque arrive par « www. » est donc renvoyé vers l'adresse canonique, avec le même chemin et le même lien (#…), avant que quoi que ce soit ne soit lu ou enregistré. Vide = pas de redirection. */
const CANON_ORIGIN = 'https://sormickpc.app';
(() => { try { if (CANON_ORIGIN && location.origin !== CANON_ORIGIN && location.hostname === 'www.' + new URL(CANON_ORIGIN).hostname) location.replace(CANON_ORIGIN + location.pathname + location.search + location.hash); } catch { /* sans redirection */ } })();
