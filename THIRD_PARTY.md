# Bibliothèques incluses (copiées telles quelles, sans modification)

| Fichier | Projet | Version | Licence | Usage |
|---|---|---|---|---|
| `pdfjs.js`, `pdfjs-worker.js` | [PDF.js](https://github.com/mozilla/pdf.js) (`pdf.min.mjs`, `pdf.worker.min.mjs`) | 6.2.108 | Apache-2.0 | affichage des PDF dans le Lecteur de documents |
| `openjpeg.wasm`, `jbig2.wasm`, `qcms_bg.wasm`, `*_nowasm_fallback.js` | décodeurs de [PDF.js](https://github.com/mozilla/pdf.js) 6.2.108 : OpenJPEG (`openjpeg.wasm`, JPEG 2000), JBIG2 (`jbig2.wasm`), QCMS (`qcms_bg.wasm`, profils de couleur) et leurs variantes de secours `*_nowasm_fallback.js` | 6.2.108 | Apache-2.0 / BSD-2 (licences dans `wasm-LICENSES.txt`) | affichage des PDF scannés (images JPEG 2000 ou JBIG2) dans le Lecteur de documents |
| `jszip.min.js` | [JSZip](https://github.com/Stuk/jszip) | 3.10.1 | MIT (ou GPL-3.0) | ouverture des fichiers .docx, .xlsx, .pptx, .odt, .ods, .odp (archives ZIP) |

Elles sont servies par votre propre site (aucun CDN) et ne sont chargées que lorsqu'un document est ouvert.

# Services et données externes (appelés par votre navigateur, rien n'est copié dans le dépôt)

| Service | Usage | Remarque |
|---|---|---|
| [Radio Browser](https://www.radio-browser.info) | annuaire des radios (Sormick Radio) | base communautaire libre, interrogée en direct |
| [iptv-org/iptv](https://github.com/iptv-org/iptv) | listes M3U publiques (Sormick TV) | licence CC0 ; seuls les noms des listes sont dans `iptvdata.js` |
| IMDb (suggestions publiques) | affiches des films (Lecteur vidéo) | usage personnel ; les images appartiennent à IMDb ; le titre cherché est envoyé à imdb.com |
| OpenSubtitles | sous-titres (facultatif) | compte et clé API de l'utilisateur |

Icônes : tracés [Feather](https://feathericons.com) (MIT).


## LRCLIB (paroles)
Service en ligne utilisé par Sormick Radio pour chercher les paroles : https://lrclib.net (base de paroles libre et gratuite, sans clé). L'application n'y envoie que le texte « artiste / titre » cherché. Aucun code de ce projet n'est intégré.

## Pochettes, photos d'artistes et guides de programmes (services en ligne facultatifs)
- Sormick Radio cherche la **pochette d'album** (iTunes Search API ; MusicBrainz + Cover Art Archive) ou, à défaut, la **photo de l'artiste** (TheAudioDB, clé publique de test) pour l'afficher à droite des paroles. Seul le texte « artiste / titre » est envoyé ; aucune clé, aucun cookie. Les images appartiennent à leurs ayants droit.
- Sormick TV charge à la demande des guides XMLTV publics (EPGShare, epg.pw ou ceux que vous ajoutez). Aucun code de ces projets n'est inclus.
