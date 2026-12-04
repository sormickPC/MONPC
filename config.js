'use strict';
/* Configuration publique. Aucun secret ici : le dépôt est public.
   - CONTACT : adresse de contact, jamais affichée dans l'interface (le lien « Contactez-moi » ouvre un e-mail).
   - RELAY_URL : vide par défaut. L'adresse du relais (Cloudflare Worker) et son jeton secret se saisissent dans l'application, pas ici.
   L'adresse de contact est seulement masquée (inversée + base64) pour échapper aux robots ; ce n'est PAS un chiffrement : un navigateur doit
   pouvoir les lire pour fonctionner. La protection réelle est que rien de confidentiel ne figure dans le dépôt. */
const dec = s => [...atob(s)].reverse().join('');
const CONTACT = { to: () => dec('ZW0udHhuaUBrY2ltcm9z') };
const RELAY_URL = '';   // laissé vide : l'adresse et le jeton du relais se saisissent une fois dans l'application (Stockages → Relais), chiffrés dans votre profil

/* Adresse canonique du site : « www.sormickpc.app » et « sormickpc.app » sont, pour le navigateur, DEUX sites distincts (stockage local, profils et Pense-Bête séparés).
   Quiconque arrive par « www. » est donc renvoyé vers l'adresse canonique, avec le même chemin et le même lien (#…), avant que quoi que ce soit ne soit lu ou enregistré. Vide = pas de redirection. */
const CANON_ORIGIN = 'https://sormickpc.app';
(() => { try { if (CANON_ORIGIN && location.origin !== CANON_ORIGIN && location.hostname === 'www.' + new URL(CANON_ORIGIN).hostname) location.replace(CANON_ORIGIN + location.pathname + location.search + location.hash); } catch { /* sans redirection */ } })();
