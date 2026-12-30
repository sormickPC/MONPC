# NOTES-DEVELOPPEUR — sormick Cloud (à lire avant toute mise à jour)

Ce fichier résume l'architecture pour reprendre le projet sans l'historique des conversations. Il est dans le zip **privé** uniquement.

## 1. Principe
- Application web **100 % côté client** (HTML/CSS/JS « classiques », aucun framework, aucune étape de build). Interface française ; 16 langues : fr, en, pt, es, it, pl, ru, de, zh, ja, mn, tet, hi, id, ar, sw. Dossier racine = site statique (GitHub Pages, Cloudflare Pages…).
- Les données des utilisateurs sont chiffrées dans le navigateur et stockées sur **leurs** lecteurs WebDAV. Aucun serveur applicatif. Un **relais** Cloudflare Worker (`worker.js`) existe seulement pour les serveurs WebDAV qui refusent les navigateurs (CORS).
- Écrans : PC, téléphone, tablette, paysage, 1920 / 4K / TV (télécommande, curseur, clavier virtuel). `responsive.js` pose `--ui` (zoom TV) et `data-scale` sur `<html>`.

## 2. Fichiers (racine)
- Bureau : `index.html`, `style.css`, `config.js` (contact, URL du relais par défaut), `vault.js` (coffre du profil), `app.js` (bureau, fenêtres, WebDAV du bureau, explorateur), `sync.js`, `passkey.js`, `responsive.js`, `keyboard.js`, `pointer.js`, `predict.js`, `i18n.js`, `sw.js`.
- Applications : `chat.js`/`chat-rec.js` (Tchat), `konekt*.js`, `radio*.js`, `tv.js`/`tvextra.js`/`iptvdata.js`/`epgdata.js`, `media.js`, `playlist.js`, `kaleido.js`/`kfilters.js`, `docs.js`, `outils.js`, `readers.js`, `pdf-tools.js`, `pdfjs*.js`, `recorder.js`, `browser.js`, `cast.js`, `favoris.js`, `fx.js`, etc.
- **Pense-Bête** : `memo-core.js` (coffre, chiffrement, WebDAV, synchronisation, index de recherche), `memo-ed.js` (éditeur contenteditable), `memo-x.js` (éléments riches : encadrés, formules, diagrammes, dessin, dictée…), `memo-ui.js` (assistant de démarrage, réglages, dialogues), `memo-app.js` (écrans, calendrier, listes, recherche), `memo-export.js` (exports, impression, copie vers une autre application), `memo.css`, `memo-lite.js` (mini-bibliothèque d'aides pour la page autonome), dossier `Pense-Bete/` (page autonome PWA : `index.html`, `page.js`, `sw.js`, `manifest.webmanifest`, `sandbox.html`, icônes).
- **Client LLM** : `llm.js` (chargé avant `app.js`). Tables `LLM_G` (groupes) / `LLM_P` (fournisseurs : `f` format `openai` | `gemini` | `anthropic`, `u` base d'URL, `k` page de clé, `free`, `nokey`, `edit`, `rel` = CORS non vérifié → relais conseillé). Profil : `D.llm` (`keys`, `ext`, `mod`, `sel`, `sys`, `ctx`, `max`, `keep`, `hist`), **à whitelister dans `vault.js` (`normLlm`)** si un champ est ajouté. Extraction de documents : `pdfToText`, `edImport`, `renderXlsx/Pptx/Odf`, `decodeText` ; extraction de passages au-delà de `ctx`. Flux SSE par format (`llmStream`). Capture : `vpGrabScreen` / `vpCropper` (`playlist.js`). Entrée dans `BUILTIN` (`id: 'b:llm'`, `ai: true`).
- **PWA** : `manifest.webmanifest`, icônes, bloc `PWA` de `app.js` (`beforeinstallprompt`). `sw.js` (flux WebDAV) n'est pas un cache hors-ligne.
- **Barre des tâches** : variable CSS `--tk` (hauteur) ; sur téléphone la liste des fenêtres a sa propre ligne.
- **Musique aléatoire** : `randomScan` / `randomDo` dans `app.js`, `P.rndB`, liste temporaire (`P.mode==='folder'`, rien dans `D.pl`). Mémoire d'exploration : `rndLoad`/`rndSave` (IndexedDB `sormick-rnd`, valeurs chiffrées par `seal(SESSION.key…)`, clé = profil|lecteur|dossier) ; entrée par dossier `{m: date, d: sous-dossiers, f: titres}` ; un dossier sans sous-dossier dont la date (PROPFIND du parent) est inchangée n'est pas relu ; date < 3 s ou absente = non fiable ; fraîcheur 10 min (`RND.trust`) ; « Réexplorer » = `randomDo(false, true)`. Copie cloud : `rndSave(key, idx, true)` écrit `/sormick-cloud/sormick-<id>.musique-<hash>.json` sur `bkConn()` (gzip → `seal`), relue par `rndLoad` si rien en local (marquée non fraîche). Tests : `trnd2.py` (compte les PROPFIND), `trnd3.py` (copie cloud).
- `worker.js` : relais Cloudflare (SITE = adresse du site, OLD_SITE = ancienne adresse tolérée). `worker-cloudflare-sormickpc.app.js` : version personnelle (adresse du propriétaire) — **jamais dans le zip public**.
- Données : `jszip.min.js`, `*.wasm` (JBIG2, OpenJPEG, QCMS), `THIRD_PARTY.md`, `wasm-LICENSES.txt`.

## 3. Conventions de code
- Scripts classiques, variables globales. Aides communes : `el(tag, props, ...kids)` (traduit automatiquement les chaînes via `tr()` ; `nt: 1` = ne pas traduire), `btn(label, icon, onclick, cls, title)`, `dialog(title, fields, ok, {note, extra, after, alt, check, danger})`, `confirmBox`, `toast`, `ico(name, size)`, `opts`, `uid`, `iso`, `isoToday`, `isoParse`.
- **i18n** : `i18n.js`, ligne 7 `I18N_ROWS` = tableau de 16 colonnes, **clé = texte français exact**. `tr(s)` fait une correspondance exacte (et des modèles `{0}`, `{1}`). Toute nouvelle phrase = une nouvelle ligne dans les 16 langues. Un texte absent reste en français. Vérifier chaque langue à l'écran (arabe = droite à gauche).
- Chaque fichier JS doit passer `node --check`. Version de cache : paramètre `?v=20261204e` dans `index.html` / `Pense-Bete/index.html` et constante dans `app.js` / `sw.js` — à changer à chaque publication.
- Éditeur (Chrome) : `insertHTML` de blocs (`pre`, `div`) ou de `<sup>` en milieu de ligne est aplati → utiliser `place()` / l'API Range. Après enregistrement, `stats` est remis à `null` : toujours passer par `curStats()`.

## 4. Pense-Bête : modèle de données et sécurité
- Une clé de données (DEK) aléatoire chiffre tout (AES-GCM). La DEK est « enveloppée » par : mot de passe Pense-Bête (PBKDF2), clés d'accès (passkeys, extension PRF), clé de récupération. Mot de passe **distinct** de celui du bureau.
- Sur les lecteurs : dossier choisi par l'utilisateur (`DIR`, sous-dossiers possibles), fichiers à noms opaques (`i/…`), en-tête `h`, pièces jointes chiffrées dans `<base>/Pieces-jointes/<0-f>/` (`apath`, à côté du dossier de données ; anciens emplacements lus : `~/Pieces-jointes/<0-f>/` = `aroot`, `<DIR>/Pieces-jointes` = `aold`, `<DIR>/a` = `alegacy`) ; « boîte de dépôt » VISIBLE `/Pieces-jointes` à la racine du lecteur (préfixe `~/` = racine, hors base) : le sélecteur de fichiers de Pense-Bête part de la racine (`rc()`), et `archiveSrc` déplace l’original joint vers `<base>/Pieces-jointes/` (nom unique) après jointure (identique sur les deux lecteurs ; l'ancien `a/` reste lisible).
- Synchronisation : deux lecteurs, révisions comparées, copie vers le plus à jour, fusion en cas de modification des deux côtés (copie « en conflit »), file d'envoi (`PQ`), rattrapage après panne (`d.state`, `d.revs`), instantané local chiffré.
- État affiché : `MEMO.driveStat(d)` → `ok` | `sy` | `bad` | `wait` (un nuage par lecteur dans `statusDraw0`).
- **Accès au serveur** par lecteur : champ `rm` de la connexion = `auto` (défaut) | `direct` | `relay` (même logique dans `dav()` de `memo-core.js` et de `app.js`). `relay === true` est le drapeau « appris » en mode automatique.
- Relais : `CFG.relay = {url, tok}`. Le jeton (secret `RELAY_TOKEN` côté Cloudflare) est chiffré dans le coffre. Le relais voit les identifiants et les fichiers **en transit** ; il ne joint que des https publics.
- Relais et POST : `worker.js` n'accepte POST que vers `LLM_HOSTS` (liste fermée d'API d'IA) ou vers les domaines de la variable `LLM_HOSTS_EXTRA` (séparés par des virgules ; contrôle suffixe exact, pas de sous-chaîne) ; les en-têtes de clé (`Authorization`, `x-api-key`, `x-goog-api-key`, `anthropic-version`) sont transmis, supprimés en cas de redirection vers un autre hôte. **Après modification, redéployer le Worker.** Les deux fichiers (`worker.js`, `worker-cloudflare-sormickpc.app.js`) doivent rester identiques hors adresse du site.
- Changement de lecteur Pense-Bête : copier le dossier de données (`PenseBete`) **et** `/Pieces-jointes` (racine du lecteur) vers le nouveau lecteur, puis le sélectionner (« Retrouver mon Pense-Bête » ou Réglages → lecteurs).
- Transfert bureau → page autonome : `packLink` / `parseLink` (code `PB1.…`, AES-GCM, phrase secrète), lien `#pb=PB1…` effacé de l'URL après lecture.
- **Fichier de liaison `.PB`** : `packLinkFile` / `parseLinkFile` / `linkFileInfo` / `linkFile` (`memo-core.js`), format binaire (magie `PBLK`), même contenu que `PB1.` (lecteurs, relais + jeton, dossier du coffre), AES-GCM + PBKDF2, mot de passe de fichier facultatif ; sans mot de passe, clé intégrée → illisible à l'œil, **pas secret**. Chargement via `memoPickFile` / `memoReadLinkFile` (`memo-ui.js`) : le contenu n'est jamais affiché. Boutons *Copier* : option `copy: true` des champs de `dialog()`.
- **Profils .SPR / code PR1** (`vault.js`) : `profilesPack` / `profilesPackInfo` / `profilesUnpack` (conteneur binaire magie `SPRF`, AES-GCM + PBKDF2, mot de passe de fichier facultatif, sinon clé intégrée → pas secret) autour de `exportAllProfiles` (couche « mot de passe d'export ») ; `profilesCode` / `profilesCodeBytes` pour `PR1.…`. Côté bureau (`app.js`) : `importProfilesBytes`, `importProfilesFile` (détecte `.SPR` ou ancien `.json`), `importProfilesCode`, `profilesImported`, boutons sur l'écran de connexion et dialogue d'export (fichier + code avec bouton Copier). Test : `test_spr.py`.
- **Verrou de dossier = masquage** (`memo-core.js`, bloc `LKV/UNL/lockMap/hidLk`) : `it.fl` sur l'élément dossier (synchronisé), `catView` masque les dossiers verrouillés et leur contenu dans les listes, la recherche et le calendrier ; le moteur (synchro, sauvegardes, rappels) les voit toujours. `MEMO.folderLock` (`openAny(pw)`, `hidden()`). Côté bureau (`app.js`, `dlk*`) : `D.dlk`, `dlkHidden`, `DLKCB`/`dlkNotify` ; `FS.list(…, {view:true})` filtre les dossiers masqués pour l'interface (explorateur, sélecteurs, `readers.js`), alors que lecture, écriture, suppression et transfert par les applications ne sont plus bloqués. **Masquage d'interface uniquement** (les données sont déjà chiffrées ; un autre logiciel WebDAV voit le dossier).
- **Verrouillage inactif** (`memo-app.js` : `lastAct`, `idleCheck`, `armIdle`) ; **Appareil de confiance** : mode `trust` de `trace()` / `setTrace()` ; **Zone rouge** : `eraseEverything` (mot de passe + code/fichier de liaison + « EFFACER »).
- **Formules** (`memo-x.js`) : `memoCalc` (virgule décimale `memoDecFix`, critères avec jokers, `memoCalcWhy` = erreur expliquée en clair), `MEMO_FN_ALIAS` (FR/EN), `MEMO_FN_DOC` (catalogue), `MEMO_FN_SIMPLE` (explication pour débutant + exemple sur le tableau `MEMO_DEMO`), `fnCard`/`fnSearch`, assistant **Calcul guidé** (`calcDlg`, `CALC_OPS`, `calcFree`, bouton 🧮 `.pb-calcb`) ; `recalcX` ; 1re ligne du tableau = ligne 1. Toute phrase affichée passe par `tr()` (clé = texte français, 16 langues dans `i18n.js`).
- **Aide au calcul** (`memo-x.js`, objet `xhelp`) : panneau flottant `.pb-xh` ouvert dès qu’une cellule commence par « = » (saisie directe, `data-fe`) ; réutilise `fnSearch(inputs, onIns)` (2ᵉ paramètre = insertion personnalisée). `calcFree` → bouton « Chercher une fonction ou une formule » = fenêtre `.pb-xhd`. Polices : `MEMO_FONTS` = [nom, pile CSS, groupe] ; `memoFontCanon` compare la 1ʳᵉ famille. Couleurs : `palette()` (récentes en localStorage `pb.rc.<titre>`, « Autre couleur… »). Sélecteur de pièces jointes (`memoDrivePick`) : dans le dossier de données on ne voit que `Pieces-jointes` ; dossiers masqués du bureau cachés via `window.memoDeskHidden` (app.js).
- **Connexion Pense-Bête** (`memo-ui.js`, `unlock()`) : bouton « Créer / Ajouter une clé d'accès pour cet appareil » sous le mot de passe (`mkPk`) ; bouton « Ouvrir Pense-Bête autonome » (`app.openOutside`, URL relative `Pense-Bete/`) à côté de « Créer mon Pense-Bête ».
- **Multilingue** : `lang`/`dir` sur l'éditeur, `setDir` (boutons RTL/LTR), garde IME (`ed.composing`), `strip` = NFKD sans marques combinantes ni arabes, polices de repli dans `memo.css` / `memo-export.js`.
- **Bureau — état des lecteurs** (`app.js`) : `dav` enveloppe `dav0` et alimente `DST` ; `dstPaint` dessine `#dst` (barre fixe en haut, toutes tailles d'écran : une icône par lecteur + bouton « Refermer les dossiers » si des dossiers verrouillés sont ouverts ; la classe `hastop` sur `<html>` pose `--top` : `#desk` et les fenêtres agrandies / smartphone commencent sous la barre, voir `style.css`), `dstWin` = fenêtre de détail, `dstProbe` = test (vérification automatique toutes les minutes).
- Blocs HTML/JS de l'utilisateur : uniquement dans `Pense-Bete/sandbox.html` (iframe `sandbox` sans `allow-same-origin`), CSP stricte ; jamais exécutés dans les exports.
- Règles à ne pas casser : pas de script inline (CSP), pas de requête vers un tiers sans action de l'utilisateur, aucune donnée de l'utilisateur dans le dépôt, mots de passe jamais journalisés, `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`.
- Choix produit : **pas de calendrier externe** (aucun abonnement .ics) ; l'export `.ics` (Outlook, Google, Apple) est conservé.

## 5. Tests (méthode utilisée)
- Navigateur : Chrome headless + Playwright (Python), serveur statique sur le dossier du site, **faux serveur WebDAV** local en https (utilisateur de test, deux dossiers A/B pour simuler deux lecteurs ; panne simulée en bloquant les requêtes vers un lecteur).
- À rejouer après chaque modification : création du coffre, deux lecteurs, notes/tâches, pièces jointes, panne et rattrapage, passkeys (authentificateur virtuel), recherche et filtre par date, export (zip, `.ics`), tailles d'écran (360×740, 390×844, 740×360, 768×1024, 1024×768, 1280×800, 1920×1080, 3840×2160 : aucun débordement horizontal), langues (fr, en, ar, tet au minimum).

## 6. Reconstruire les zips (trois, dont un seul contient les .md)
Dossier `publication/` (dans ce zip) :
- `mkzips.py` : fabrique `virtual-desktop-github.zip` (privé), `sormick-cloud-public.zip` (public) et `documents-md-et-tutoriels.zip`. **Règle : aucun fichier `.md` dans les deux zips du site ; tous les `.md` (README, notes, tutoriels, Reddit, README de la version publique) sont uniquement dans `documents-md-et-tutoriels.zip`, avec les PDF des tutoriels.** Plus de zip « fichiers à remplacer ». Adapter les trois chemins en tête de fichier (`SRC` = dossier du site, `OLDPUB` = dossier `publication/modele-public`, `OUT` = dossier de sortie).
- `modele-public/` : `config.js` et `worker.js` génériques (adresse `https://VOTRE-NOM.github.io`, sans contact personnel) et `README.md` fournissant les deux lignes « contact » / « config.js » de la version publique.
- Le zip **public** remplace `config.js` et `worker.js`, exclut `worker-cloudflare-sormickpc.app.js`, `NOTES-DEVELOPPEUR.md`, `publication/` et tout fichier de test (`zz-*`).
- Vérifications avant livraison : **0** occurrence de l'adresse du propriétaire, de son e-mail ou de son domaine dans le zip public (`grep -ril` sur le contenu décompressé), présence de `worker.js` et `fx.js`, `node --check` sur tous les `.js` (dont `Pense-Bete/*.js`), même numéro de version partout.
- Les deux zips s'ouvrent à plat : le privé à la racine, le public dans un dossier `sormick-cloud/`.

## Client LLM : modèles de prompt (llm.js)
- État `PR` (items, tombstones `del`, `st`, `cloudOk`, `dirty`) ; `prConn()` = `D.llm.pcid` → `bkConn()` → premier cloud DAV. Fichier cloud : `BK_DIR/sormick-<uid>.prompts.json`, scellé (`seal`) avec `SESSION.key` ; copie locale scellée dans IndexedDB `sormick-rnd` / `idx`, clé `prompts|<uid>`.
- `prNorm` (≤400 modèles, titre 80, texte 8000, catégorie 40), `prMerge` (champ `u` le plus récent gagne ; tombstone plus récente supprime ; purge à 90 jours). `prFlush` : lecture-fusion-écriture (jamais d'écrasement d'une copie illisible), debounce 700 ms (`prSoon`). `prLoad` à l'ouverture du panneau.
- `pcid` (cloud choisi) est dans `D.llm` et doit rester dans la liste blanche de `normLlm` (vault.js). `lockNow()` (app.js) vide `PR` après flush.
- Interface : `ppBox` dans `.llm-comp`, raccourci « / » dans la zone vide, Tab saute au `{{champ}}` suivant. Test : `tprompts` (création, recherche, insertion, cloud chiffré, rechargement, fusion, changement de PC par export/import du profil).

## Mots de passe : double saisie et verrou du Client LLM
- Tout mot de passe ou phrase secrète **créé** par l'utilisateur se saisit deux fois (champ de confirmation + `check` du `dialog`) : export des profils (mot de passe d'export et mot de passe du fichier .SPR), fichier de liaison .PB, code de liaison, transfert vers Pense-Bête autonome, changement du mot de passe des dossiers verrouillés (bureau et Pense-Bête). Les mots de passe de services tiers (WebDAV, TURN, jetons de relais) ne se confirment pas.
- Client LLM : mot de passe PROPRE au client. `D.llm.lk = { s, h }` (sel + empreinte PBKDF2 via `dlkHash`, whitelist `normLlm` dans vault.js) ; `llmLkSet/llmLkOk/llmLkNew`. `llmWin()` (llm.js) a trois modes : `create` (aucun `lk` : double saisie, 8 car. min), `ask` (saisie) et `reset` (oubli : mot de passe du PROFIL via `unlockBlob`, ou clé d'accès via `pkCheck` — vérification sans nouvelle session, ≠ `pkLogin`). `llmWinMain()` est la vraie fenêtre ; bouton `lkB` pour changer. Autorisation `LLMOK.s === SESSION` : tombe au verrouillage (`SESSION` = null) et à tout changement de profil. Délai après 3 échecs (5 s × n, max 60 s). Verrou d'accès à l'outil, pas un chiffrement supplémentaire des clés. Tests : `tlock`, `tlockpk` (authentificateur virtuel CDP avec PRF).

## Pense-Bête : déverrouillage sur un autre appareil (memo-core.js / memo-ui.js)
- `unlockPw` essaie aussi le mot de passe nettoyé (espaces, retour à la ligne, caractères invisibles collés par erreur) si la saisie exacte échoue. `join` lit TOUS les lecteurs et garde l'en-tête le plus récent ; `refreshHeader(lien)` (écran de saisie : « Actualiser avec un fichier / code de liaison ») relit l'en-tête quand le mot de passe a été changé ailleurs. Le champ n'est plus rempli par le gestionnaire de mots de passe (même site que le bureau), avec bouton « Afficher le mot de passe saisi ». Pas de blocage après erreurs (seule la lenteur de PBKDF2 limite les essais). Tests : `tpbpw`, `tpbpw2`, `tpbpw3`, `tpbpw4`.

## Adresse canonique (config.js)
- `CANON_ORIGIN` (config.js, version privée ; le modèle public n'en a pas) : redirection `www.<hôte>` → adresse canonique avant tout accès au stockage (origines distinctes = IndexedDB/localStorage distincts). Le relais (worker.js) accepte déjà l'adresse avec et sans `www.` (`altHost`). Test : `twww` (résolution d'hôtes forcée).

## Identité des PWA (manifestes)
- Le champ `id` d'un manifeste se résout par rapport à l'ORIGINE de `start_url`, pas à son dossier : `"id": "./"` donnait la même identité (`https://<site>/`) au bureau et à Pense-Bête, donc Chrome les confondait (Pense-Bête installé ouvrait la page d'accueil du bureau). Pense-Bête a maintenant `"id": "pense-bete"`. Un `id` n'a pas besoin d'exister comme page. Changer l'`id` d'une application déjà installée en crée une autre : il faut désinstaller puis réinstaller.

## 7. Limites et pièges connus
OCR seulement si `TextDetector` existe ; DOCX sans images (HTML et impression PDF en ont) ; copie d'une image dans l'éditeur puis collage dans une autre note → utiliser « Copier l'image » ; mathématiques = sous-ensemble LaTeX maison ; diagrammes = organigrammes seulement ; historique et modèles synchronisés mais limités en taille ; numéros de page à l'impression : Chrome ≥ 131 ; `…/pense-bete` en minuscules peut renvoyer 404 sur un hébergeur sensible à la casse ; certains préfixes de messages d'erreur concaténés et textes d'aide longs peuvent rester en français.

- **Verrou des dossiers du bureau** : `D.dlk` {s, h, items} doit être conservé par `normUser` (vault.js) — sinon il est perdu à la reconnexion ; il suit l’export `.SPR` et la sauvegarde cloud du profil (bloc chiffré). Verrou de dossiers de Pense-Bête : champ `fl` de l’élément dossier, chiffré dans le coffre, donc retrouvé sur un autre appareil.

## Éditeur de note sur petit écran (20261204e)
- `memo-ed.js` : bouton `.pb-tgl` en tête de `.pb-tools` ; classe `open` mémorisée dans `localStorage['pb.tools']`.
- `memo-app.js` : bouton `.pb-mtgl` en tête de `.pb-meta` (rappel, jour, dossier, étiquettes) ; mémorisé dans `pb.meta`. La case « Terminée » des tâches reste visible.
- `memo.css` (fin du fichier) : tout est limité à `.pb[data-w=s]` ; hors petit écran les boutons de pli sont masqués. `.pb-edw` y prend `flex:1 0 auto` pour que la page défile si tout est déplié.
- Éditeur de texte du bureau (`app.js`, fonction `editor`) : l'assistant local `fold(clé, libellé, …éléments)` crée `div.edfold` + bouton `.edtg` ; sur grand écran `.edfold{display:contents}` et le bouton est masqué, donc aucune différence ; sous 700 px le bloc est replié sauf mémorisation `localStorage['ed.<clé>']`. Styles en fin de `style.css`.

## Téléchargement ZIP dans l'explorateur WebDAV (20261204e)
- `app.js`, `explorer()` : `dlSel(zipOnly)` ; `ZIP_MIN = 5` (seuil à partir duquel on PROPOSE le choix ZIP / un par un ; jamais imposé), `ZIP_MAX = 600e6` (somme des tailles), `ZIP_RAW` (extensions stockées sans recompression). Bouton `zpB` « Télécharger en ZIP » → `dlSel(true)`.
- Utilise `JSZip` (déjà chargé par `index.html`) : chaque fichier est lu via `getBlob`, ajouté au ZIP, puis `generateAsync` (DEFLATE niveau 3) ; progression dans un toast. Tout le ZIP est construit en mémoire.

## Archives et barres repliables (20261204e)
- `archive.js` (`ARC`, script classique + export CommonJS pour tests Node) : `ARC.kind(nom)`, `ARC.open(blob, nom)` → `{entries:[{path,size,dir,read()}], skipped, total}` (lecture paresseuse par `blob.slice`), `ARC.build(files, 'zip'|'tar'|'tgz'|'gz')`, `ARC.safePath`. ZIP via JSZip ; TAR/ISO/GZ écrits à la main (GZ : `DecompressionStream` / `CompressionStream`). Noms non ASCII ou > 100 octets : en-têtes PAX à la création, `L`/`x` à la lecture. Garde-fous : 20 000 entrées, 4 Go déclarés, 2 Go par fichier, 1,5 Go décompressé pour GZ.
- Test Node : `package.json` du site déclare `"type":"module"` → copier `archive.js` en `.cjs` pour `require` ; JSZip ne lit pas les `Blob` Node (tester `build('zip')` dans le navigateur).
- Explorateur : `compressSel`, `extractSel`, `gather` (récursif via `FS.list`), boutons `cmB`, `exB`, `zpB` ; jamais d'écrasement (nom de dossier de destination vérifié).
- `mobFold(clé, libellé, …éléments)` (global, `app.js`) : bloc `.edfold` + bouton `.edtg` (libellé `.edtl` tronqué, flèche `.eda`) ; `g.upd()` rafraîchit le libellé. Hors petit écran (> 820 px) : `display:contents` et bouton masqué. `foldBars(bd, titre)` replie automatiquement les rangées `.vwbar`/`.pinbar` de 6 contrôles ou plus (sauf celles qui contiennent curseur, média, canvas ou textarea) ; appelé par `win()`.
- Kaléido : `optBar` et `side` enveloppés par `mobFold` (CSS `.kd-main>.edfold{order:3}` sur mobile).
- `.pb[data-n="1"]` (Pense-Bête de moins de 960 px) pilote les replis du Pense-Bête, y compris tablette en portrait.

## Barre des tâches sur 2 rangées, curseur proposé sur grand écran (20261204e)
- `responsive.js` (`fitBar`) : les fenêtres ouvertes restent en ligne entre les icônes tant qu'elles tiennent ; sinon (PC avec beaucoup de fenêtres, tablette, pliable, TV…) `html.tk-row` les place sur une rangée à part au-dessus de la barre (même mécanisme `--tk` que le smartphone ≤ 900 px). Mesure faite barre « complète » (palier `data-bar` 0), refaite à chaque changement de fenêtres ou de taille.
- `pointer.js` : `isTV()` = TV, ou écran ≥ 1280 px (hors smartphone) sans pointeur « fin » (`any-pointer:fine` faux) ; pose `html[data-ptr]` (le bouton `#bk-ptr` de la barre en dépend) ; `window.devPtr(true|false|'')` force / interdit / remet en auto (localStorage `vd2.ptr`). Un PC avec souris ne voit pas le bouton.
- `edgeScroll` : l'élément de départ ignore les messages flottants (`#toast`, `#bk-alert`, rond) ; sans cela, un toast sous le rond empêchait le défilement de la liste de l'explorateur (TV 4K).
- Indicateur d'état des clouds (`#dst`) : inchangé.

## Menu Démarrer, Boîte à outils mobile, pochettes et paroles plein écran (20261204e)
- `style.css` (fin) : `html.hastop #start{max-height:…-var(--top)…}` : le menu Démarrer s'arrête sous la barre d'état des clouds (`#dst`) ; la recherche n'est plus coupée sur mobile.
- `outils.js` : la liste des outils est enveloppée dans `mobFold('mf.tools', …)` (classe `tl-fold`) ; ≤ 820 px : une ligne « outil en cours — changer d'outil ▾ » déplie une grille de 2 colonnes, le choix la replie ; sur grand écran la barre latérale reste identique (`.edfold{display:contents}`).
- `app.js` : `zoomCover(src, légende)` et `coverZoomable(img, légende)` : un clic (ou Entrée) sur une pochette l'affiche en plein écran (classe `cov-lb`, croix, Échap) ; branché sur le lecteur de musique (`P.cover`), la radio (`cover`, `topImg`) et le cover du lecteur vidéo (`vv-poster`). `lyricsFull(node, titre)` : paroles en plein écran À LA DEMANDE (bouton « Plein écran » dans le panneau de paroles de la radio et dans la fenêtre « Paroles » du lecteur ; le bloc est déplacé dans `.lyfs`, puis remis à sa place ; boutons A−/A+).
- Téléchargement groupé WebDAV : choix ZIP / un par un à partir de 5 fichiers (jamais imposé).

## Paroles synchronisées qui défilent (20261204e)
- Lecteur de musique : `P.tags.sync` (trame ID3 `SYLT`, horodatage en ms, lue dans `readers.js` `parseId3`) ou paroles `USLT` au format LRC (`parseLrcT` dans `app.js` : `[mm:ss.xx]` ou `[h:mm:ss.xx]`) → fenêtre « Paroles » en lignes `.lyl` ; `P.lyrTick` (appelé par `ontimeupdate`) met en valeur la ligne chantée (`.cur`) ; un clic sur une ligne place la lecture à ce passage. Sans horodatage : texte simple comme avant.
- `lyFollow(ligne)` (global, `app.js`) : fait défiler la zone défilante la plus proche (fenêtre normale OU plein écran), ligne gardée au milieu ; pause de 3 s si l'utilisateur fait défiler lui-même. La radio l'utilise aussi (`radio.js`, suivi LRCLIB).
- Polices : fenêtre `.lyr.timed` en `clamp(15px, 13px + .5vw, 19px)` (16 px sous 480 px, 22 px sur TV) ; plein écran : taille de base selon l'écran (`max(20, min(0,062 × largeur, 30 × --ui))`), A−/A+ ×0,75 / 1 / 1,35 / 1,8, jamais < 16 px ni > 10 % de la largeur. Le nom `parseLrc` de `media.js` (LRCLIB) est conservé : ne pas le redéfinir.

## Boîte à outils (bas des outils) et lecteur vidéo (20261204e)
- `style.css` : `.win.tlw.max>.bd{padding-bottom:var(--bar)}` (+ variante `data-scale`) : le bas de chaque outil n'est plus caché sous la barre des tâches ; `.tl-grid` en `minmax(min(100%,150px),1fr)` sur mobile, `.tl-col1` (couleurs) sur une colonne ; mot de passe généré dans un `textarea` 2 lignes (retour à la ligne).
- `readers.js` / `style.css` : lecteur vidéo ≤ 820 px : les boutons précédente / suivante (`.vv-navm`) sont dans la zone du cover, à côté du titre (à droite de la pochette sur téléphone ≤ 700 px) ; ceux de la barre (`.vv-pnb`) sont alors masqués. Grand écran : inchangé (boutons dans la barre).

## Décalage réglable des paroles synchronisées (20261204e)
- `app.js` : `lyOffCtl(get, set)` : contrôle « − / valeur / + / croix » (pas de 0,5 s, croix = remise à zéro) ; valeur positive = paroles plus tard, négative = plus tôt (comme les sous-titres de la vidéo). Lecteur de musique : décalage mémorisé par titre pendant la séance (`P.lyOffs`), position utilisée = `currentTime − décalage` ; affiché sous l'en-tête de la fenêtre « Paroles » (seulement si les paroles sont synchronisées). Radio : le contrôle remplace l'ancien − / + de 1 s (`sy.off` garde sa convention interne, signe inversé à l'affichage ; défaut −3 s interne = « +3,0 s »).
- En plein écran, le contrôle est déplacé dans l'en-tête (`lyricsFull(node, titre, extra)`), puis remis à sa place ; sous 560 px l'en-tête passe sur 2 rangées (titre + croix, puis contrôles).
- Correction : après un changement de décalage, l'ancienne ligne `.cur` restait surlignée (deux lignes en couleur) : on retire maintenant `.cur` de toutes les lignes avant d'en marquer une (musique et radio).

## Résumé du film / de la série / de l'émission dans le lecteur vidéo (20261204f)
- `readers.js` : `showName(nom)` (retire S01E02, qualité, année…), `descLang()` (langue du profil `LANG` si elle fait partie de `DESC_L`, sinon **anglais** : mongol, tétoum, hindi, swahili), `descIn(langue, termes, année)` (Apple TV / iTunes du pays de la langue : films + saisons de séries, nom proche et année préférée ; sinon Wikipédia de la langue, page au titre proche et dont le début parle d'une œuvre audiovisuelle), `frDesc(nom, année, libellé)` (langue du profil puis repli anglais), `fillDesc(piste)` (asynchrone, une seule requête à la fois).
- Stockage : `D.covers[clé].d` (texte, ≤ 700 car.), `.ds` (source), `.dl` (langue du texte), `.dw` (langue demandée) ; changement de langue du profil → nouvelle recherche ; si rien n'est trouvé, l'ancien résumé est conservé.
- Affichage : bloc `.vv-sum` dans `.vv-info`, sous les boutons du cover, sans toucher à la pochette, au titre ni aux flèches. ≤ 820 px : 5 lignes max + « Lire la suite » (`textFull(titre, texte, source)` dans `app.js`, fenêtre `.sum-lb`, Échap / croix). Au-dessus : texte entier, sans bouton.
- Aucun résumé trouvé : le bloc n'apparaît pas. Les résumés viennent de services tiers : titre ou langue parfois indisponibles.

## Chromecast sur toutes les apps, fournisseurs réglables, barre du bas (20261204g)
- `cast.js` (Musique, Vidéo, Radio, TV) : sur Android / tablette / TV (API « Remote Playback »), le lecteur AUDIO (Musique, Radio) était sans rendu (`display:none`, attribut `hidden`) : le navigateur refusait d'ouvrir la liste des appareils (message « Le lien est prêt : cliquez une seconde fois » en boucle). `castShow(m)` le rend « présent » (2 px, transparent, `controls`) pendant la diffusion, `castHide(m)` remet l'état d'avant. Même correctif pour la radio.
- Pendant la diffusion d'un fichier du cloud, le lecteur local porte le lien du relais : `castHeld(m)` empêche `P.a.onerror` (repli téléchargement) et `vid.onerror` de casser la diffusion. 2e clic : la vraie source d'origine est conservée (`m.__castOrig`), un seul écouteur « disconnect » par lecteur, pas de rechargement du lien déjà en cours.
- Titre / vidéo suivant pendant la diffusion : kit Google Cast → `castSdkNext` (même session, nouveau lien) ; API du navigateur → écouteur `loadstart` qui renvoie le nouveau fichier du cloud par le relais. Type MIME pris dans le nom du fichier si le lien n'a pas d'extension. Le lien est préparé dès `pointerdown` sur le bouton (`castHas`, `castLink`).
- Réglages → « Fournisseurs de covers, résumés et paroles » (`provBox`, `PROV`, `provList` dans `app.js`) : `D.prov = {lyr, mcov, fcov, fsum}` (listes ordonnées de fournisseurs ACTIVÉS ; absente = tous) ; normalisé dans `vault.js`. Paroles (radio) : LRCLIB, lyrics.ovh (nouveau, texte seul) ; covers musique : iTunes, MusicBrainz + Cover Art Archive, TheAudioDB ; covers films/séries : Apple TV / iTunes, TVmaze (nouveau), IMDb ; résumés : Apple TV, Wikipédia, TVmaze (nouveau, anglais). Le premier activé est essayé en premier. Le lecteur de musique lit les paroles et pochettes incluses dans les fichiers (aucun fournisseur en ligne).
- `vault.js` : les résumés (`d, ds, dl, dw`) étaient perdus au rechargement du profil ; ils sont maintenant conservés.
- Barre du bas : nouveau niveau `data-bar="5"` (`responsive.js`, `style.css`) : sur 320–412 px tous les boutons se partagent la largeur (le dernier n'est plus coupé).

## Fenêtre « À propos » de bienvenue seulement sans profil enregistré (20261204h)
- `app.js` : la fenêtre « À propos » ne s'ouvre seule que si AUCUN profil n'est enregistré sur l'appareil au démarrage de la page (`NO_PROFILE_AT_BOOT = !G.users.length`), une seule fois par chargement (`ABOUT_DONE`) : première utilisation, ou après effacement des données du navigateur. Dès qu'un profil existe (reconnexion, 2e profil, mise à jour), elle ne s'ouvre plus seule. Aucun drapeau mémorisé.

## Fournisseurs ajoutés à la main (20261204i)
- Réglages → « Fournisseurs de covers, résumés et paroles » : bouton « Ajouter un fournisseur… » dans chacun des 4 groupes (5 au maximum par type). Un fournisseur ajouté = nom + adresse de recherche `https://…` contenant `{q}` (titre complet), `{artist}`, `{title}`, `{year}`, `{lang}` (remplacés, encodés) + chemin du résultat dans la réponse JSON (`results.0.image`, `data.text`… ; vide = réponse entière en texte). Le serveur doit autoriser CORS ; seule la recherche lui est envoyée ; https obligatoire.
- Stockage : `D.provx[type] = [{id, name, url, path}]` ; identifiant dans les listes d'ordre `D.prov[type]` : `x:<id>`. Normalisé dans `vault.js`. Helpers dans `app.js` : `provX`, `provAll`, `provList`, `provInfo`, `provUrl`, `provPick`, `provCall`.
- Branchement : `media.js` (`lyricsCustom` : texte LRC → paroles synchronisées ; `coverFind` : l'adresse renvoie l'URL de l'image) ; `readers.js` (`DESC_SRC`/`descIn` : texte du résumé ; `customCovers`, `fcFetch`, `coverSearch`, `bestCover` : URL de l'affiche, `{year}` lu dans le titre).
- Rappel : le lecteur de musique lit les paroles/pochettes des fichiers eux-mêmes ; les groupes « Paroles » et « Covers de musique » concernent la radio.
- Résumé du film : un clic (ou Entrée) sur le texte du résumé, ou « Lire la suite », ouvre `textFull` (`app.js`) ; sur mobile ≤ 820 px le panneau `.sum-pn` occupe toute la largeur et presque toute la hauteur (`style.css`, fin).

## Chromecast mobile : lecteurs audio diffusés via un élément vidéo (20261204j)
- `cast.js` (`castViaVideo`) : sur Android / tablette / TV (API « Remote Playback », pas de kit Google Cast), Musique et Radio ne passent plus `prompt()` sur l'élément `<audio>` : un élément `<video>` invisible (2 px) reçoit le lien (relais ou flux) et c'est lui qu'on diffuse (Chrome Android ne diffuse correctement que les éléments vidéo). Le lecteur audio de l'appli reste en place : ses propriétés (`currentTime`, `duration`, `paused`, `ended`, `volume`, `muted`) et `play()` / `pause()` sont déléguées à la vidéo, et les événements (`play`, `pause`, `timeupdate`, `ended`…) sont relayés (les boutons, la barre de position, le volume et la suite de la liste fonctionnent comme avant).
- Titre / station suivants : écouteur `loadstart` sur le lecteur audio → le nouveau lien (relais pour un fichier du cloud, adresse du flux pour une radio) est envoyé à la même vidéo ; `play()` est neutralisé tant que le nouveau lien n'est pas parti (pas de redémarrage de l'ancien titre).
- Fin de diffusion (`disconnect`) : propriétés rendues, élément vidéo retiré, le lecteur audio reprend à la position où la télévision en était. 2e clic pendant la diffusion : rouvre la liste des appareils sans créer de 2e élément.
- Les messages d'erreur de diffusion (mobile) se terminent par le code technique du navigateur entre crochets (ex. `[NotAllowedError]`) pour faciliter le diagnostic.
- Windows / ordinateur (kit Google Cast) : inchangé.

## Chromecast Android : kit Google Cast réactivé (20261204k)
- Cause trouvée (documentation Google Cast + suivi Chromium) : le kit officiel « Web Sender » est pris en charge par Chrome sur Android, alors que `castSdkOk()` (`cast.js`) l'excluait (`Android` dans l'expression) ; Android passait donc par l'API « Remote Playback » du navigateur, qui ne détecte pas / refuse les éléments `<audio>` (message « Le lien est prêt : cliquez une seconde fois » en boucle). `castSdkOk()` n'exclut plus Android (restent exclus : Opera, Samsung Internet, Tizen, webOS, Smart-TV, Chromecast ; Android TV : le kit se déclare indisponible → repli).
- Le kit (script `www.gstatic.com`) et le lien du relais sont préparés dès l'appui (`pointerdown`) sur « Caster » : le clic suivant peut ouvrir la liste des appareils sans attente (le navigateur exige un geste récent). Si le geste a expiré, le message « cliquez une seconde fois » reste exact : le 2e clic est immédiat (tout est en cache).
- Ordre des chemins : kit Google Cast (ordinateur ET Android) → sinon API du navigateur ; pour Musique/Radio, élément `<video>` invisible (`castViaVideo`, 20261204j).
- Limite connue côté Google : un défaut intermittent du kit sur Android Chrome (première connexion qui échoue, la suivante réussit après rechargement de la page) ; on ne peut pas le corriger depuis l'application.

## Mise à jour IPTV : guides EPG (20261204l)
- « Mettre à jour mes chaînes » (`updTv`, `tv.js`) actualise aussi les guides des programmes : `epgRefresh()` retélécharge les guides déjà en mémoire (`epgGet(url, signal, force)`, `tvextra.js`) ; si un téléchargement échoue, l'ancien guide est conservé. Aucun changement visuel : seul le statut du guide (ligne sous « Guide des programmes ») change.
- Fenêtre « Sources de mise à jour » : nouvelle section « Guides des programmes (EPG) » (boutons « Ajouter un guide », « Guides par pays… », « Actualiser les guides », liste de vos guides avec retrait). `epgWin(onChange, addNow)` s'ouvre directement sur le formulaire d'ajout puis se referme.
- EPG manuel pour n'importe quelle chaîne : le formulaire « Ajouter / Modifier la chaîne » (Mes chaînes, et chaînes d'une liste via leur copie dans « Mes chaînes ») a deux champs facultatifs : adresse du guide de la chaîne (`epg`, https) et identifiant dans le guide (`tvg`). Le guide de la chaîne est essayé en premier (`epgCands`) et prioritaire (`epgFind`). Champ `epg` conservé par `normStations` (`vault.js`).

## Enregistrement : choix du stockage proposé (20261204m)
- Radio, TV et Enregistreur d’écran : au premier enregistrement de la session, si un stockage WebDAV est connecté et qu’aucun n’est choisi, la question « Où enregistrer ? » (cloud de votre choix ou cet appareil) s’affiche (`recAsk`, `media.js`). Avant : l’enregistrement partait tout seul vers « Cet appareil », et la barre « Enregistrer dans : … [Choisir…] » restait à l’écart du bouton. Pour l’enregistreur d’écran, la question vient après le choix de l’écran à partager (le geste de partage n’est pas perdu).
- En cas d’échec d’envoi (« Envoi impossible pour N fichier(s). »), cliquer sur ce message rouvre le choix du stockage et du dossier (`recStat`, `media.js`) ; le fichier reste téléchargeable depuis la notification.
- Déjà en place, inchangés : enregistreurs de Chat/Konekt (`chat-rec.js`) et Dessin (`kaleido.js`) demandaient déjà le stockage.

## Précédent / suivant dans toutes les apps (20261204n)
- Images et Documents : sur téléphone (≤ 820 px) la barre d’outils est repliée ; une rangée « ◀ nom · n / N ▶ » s’affiche donc sous la barre (classes `dv-navm`, `vv-pnm`, `iv-info1`). Sur grand écran rien ne change (précédent / suivant restent dans la barre).
- Éditeur de texte : deux boutons « Fichier précédent / suivant du dossier » dans le bloc « Fichier » (`edStep`, `app.js`). La liste vient de « Ouvrir (cloud)… » ou, pour un fichier ouvert depuis le Stockage cloud, de son dossier ; confirmation si le texte a été modifié et non enregistré (`dirty`).
- Radio : « Radio précédente / suivante » (`stepSt`, `radio.js`) dans la ligne de commandes, après Caster. La liste suivie est celle d’où vient la radio en cours (Découvrir, Favoris ou Mes radios, filtres compris) ; boucle aux extrémités.
- TV : « Chaîne précédente / suivante » (`stepCh`, `tv.js`), même principe (catalogue ou Mes chaînes).
- Inchangés : lecteur vidéo (boutons à côté de la pochette sur téléphone), lecteur de musique (déjà précédent / suivant), covers, paroles, résumés.

## Synchronisation miroir entre appareils : bureau et Pense-Bête (20261204o)

**Bureau (sync.js).** Chaque envoi crée une *version* : numéro croissant `rev`, jeton `tok`, heure `at`, écrits dans `sormick-<id>.meta.json` (quelques octets) **après** le profil, sur le lecteur principal ET sur la copie de secours, en parallèle.
- Envoi : 2,5 s après la dernière modification (avant : 60 s) ; aussi quand on quitte l'onglet. Rien n'est renvoyé si le contenu n'a pas changé (empreinte `csigOf`, sans `mt`, `sync`, `pk`).
- Réception : à la connexion, au retour sur l'onglet, au retour du réseau et toutes les 10 s. Les deux lecteurs sont lus ; la version la plus récente est reprise. Le profil local est **remplacé** (ajouts, modifications, suppressions : lecteurs WebDAV, icônes, post-it, réglages…), `D.sync` et `D.pk` restant propres à l'appareil. Catalogue/boutique : le cloud fait foi.
- Avant chaque envoi, la version du cloud est relue : un appareil en retard ne peut plus écraser une version plus récente.
- Conflit (les deux ont changé) : la modification la plus récente (`D.mt`) gagne ; si c'est le cloud, un bouton « Annuler » rétablit les changements de l'appareil.
- Lecteur en panne : ignoré, tout vient de l'autre ; dès qu'il répond il reçoit une copie exacte (`sdCatchUp`). Bandeau d'alerte précis (« Un lecteur de sauvegarde ne répond pas : vos données sont à l'abri sur l'autre »), qui disparaît tout seul. Les icônes d'état des lecteurs ne sont pas modifiées.
- Bouton « Synchroniser maintenant » dans Mon compte. Mot de passe changé sur un autre appareil : synchronisation suspendue ici avec explication.
- Mots appris du clavier prédictif : fusion toutes les minutes (kpSync).
- Propres à chaque appareil (volontairement) : langue, disposition du clavier, mode pointeur/écran, taille des paroles, état ouvert/fermé de certaines barres.

**Pense-Bête (memo-core.js).** Les envois étaient déjà immédiats ; la réception se faisait toutes les 3 minutes. Un petit fichier « impulsion » `pl` est réécrit à chaque envoi sur chaque lecteur ; les autres appareils le consultent toutes les 10 s (et au retour sur l'onglet) et lancent la fusion complète dès qu'il change.

Tests (Playwright, deux appareils, deux lecteurs WebDAV simulés, panne simulée) : lecteurs ajoutés/supprimés reflétés en ~5 s ; profil entier identique (30 rubriques) ; panne du principal puis copie exacte ; conflit + « Annuler » ; Pense-Bête : création 4–6 s, modification et suppression ~10 s, panne d'un lecteur puis rattrapage.

## Bouton « Synchroniser maintenant » de la barre des tâches (20261204p)

Le bouton de la barre (à droite, `#bk-save`) s'appelle de nouveau « Synchroniser maintenant » (icône de synchronisation) : il reprend d'abord ce que les autres appareils ont modifié (même si la synchronisation automatique est décochée sur cet appareil), puis envoie ce qui n'est pas encore parti. Messages : « Déjà à jour », « Synchronisé… », ou lecteur injoignable. Le rouge clignotant en cas de problème est inchangé. Test : le bouton est visible à 390 px, reprend la note d'un autre appareil, et envoie une modification.

## Synchronisation miroir : contournement du cache, fusion élément par élément (20261204q)

Cas rapporté : un post-it créé sur l'écran A n'arrivait pas sur l'écran B, même après une minute. Causes trouvées et corrigées :

- **Cache du navigateur** : les lectures WebDAV (petit fichier de version, profil, Pense-Bête) pouvaient être relues depuis le cache HTTP d'un appareil. Toutes ces lectures passent maintenant par un paramètre anti-cache (`?_=<aléatoire>`, pseudo-en-tête `x-bust` dans `dav0` d'app.js et `dav` de memo-core.js ; pas d'en-tête `Cache-Control` ajouté, car il casserait la pré-vérification CORS de nombreux serveurs).
- **« Le plus récent écrase tout »** : si les deux appareils avaient des changements, la version la plus récente remplaçait l'autre en entier. Désormais fusion à trois voies, élément par élément (`m3` dans sync.js) : objets par clé, listes par identifiant, listes de textes comme des ensembles ; une suppression faite d'un côté est conservée ; un même champ modifié des deux côtés prend la valeur la plus récente. La dernière version commune est gardée dans IndexedDB (`sormick-sync`, chiffrée avec la clé du profil). Sans base mais avec des modifications locales non envoyées, fusion « union » : rien de ce qui a été ajouté sur l'appareil ne disparaît.
- **Récupération indépendante de la case « automatique »** : un appareil dont la case était décochée ne reprenait rien. La reprise a toujours lieu ; l'envoi reste soumis à la case. La case cochée sur un autre appareil l'est aussi ici.
- **Ancienne version en cache** : `appVersionCheck()` compare régulièrement la version chargée à celle du site (lecture sans cache) et propose « Mettre à jour » (rechargement).
- Correction d'un bug de portée dans `syncCore` (la variable locale `S` masquait la fonction `S()`).

Propres à chaque appareil (volontairement non synchronisés) : langue, disposition du clavier, mode du pointeur, taille des paroles, états repliés de l'interface, clés d'accès (passkeys). Tests : deux appareils simulés, cache périmé simulé, fusion simultanée, lecteur en panne, Pense-Bête.

## Diagnostic de synchronisation et bandeau « synchronisation automatique désactivée » (20261204r)

Cas rapporté : post-it créé sur A absent de B, et le bouton de la barre des tâches répond « déjà à jour » sur B. Cela signifie que le cloud ne contient rien de plus récent : c'est l'envoi depuis A qui n'a pas eu lieu. Le parcours réel (fenêtre Post-it, saisie au clavier) arrive sur B en 5 s lorsque l'envoi automatique est activé ; sans lui, rien ne part tant qu'on ne clique pas sur « Synchroniser maintenant » sur A.

- **Bandeau** (sync.js, `bkAlertText`) : si l'envoi automatique est décoché, qu'un lecteur est choisi et que des modifications ne sont pas envoyées depuis 20 s, un bandeau propose « Activer la synchronisation automatique » ou « Envoyer maintenant ». Mise en page du bandeau corrigée (style.css : les boutons passent sous le texte au lieu de l'écraser).
- **Diagnostic** (Mon compte → Sauvegarde dans mon cloud → « Diagnostic de synchronisation », `syncDiag`) : version de l'application, repère de l'appareil, case automatique, modifications en attente, version connue, et pour chaque lecteur : dossier lu, version, âge, appareil et version de l'application qui ont envoyé ; nombre de post-it, icônes et lecteurs ici et dans le cloud ; conclusion. Bouton « Forcer l'envoi de cet appareil ».
- Chaque version porte maintenant `dev` (repère aléatoire de l'appareil, `localStorage vd2.devid`) et `ver` (version de l'application) dans `sormick-<id>.meta.json`.
- Le message du bouton de la barre indique la version du cloud, son âge et l'appareil expéditeur.
- Fusion sans base mais avec modifications locales non envoyées : fusion « union » (rien ne disparaît).

## Annulation de « Toujours dans un onglet » depuis l'App Store (20261204s)

Demande : pouvoir annuler à tout moment, depuis l'App Store, le choix « Toujours dans un onglet » fait pour un site (bouton proposé dans `openInWindow()` quand un site refuse l'affichage intégré, qui ajoute son hôte à `D.tabHosts`).

- `storeWin()` (`card(a)`, app.js) : calcule `host = !a.lc && hostOf(a.url)` et `forced = host && D.tabHosts.includes(host)`.
  - Puce « Toujours en onglet » ajoutée à côté de « ✓ Installée » quand `forced`.
  - Bouton « Reprendre l'affichage automatique » (visible seulement si `forced`, qu'elle soit installée ou non) : `D.tabHosts = D.tabHosts.filter(h => h !== host); save(); draw();` puis confirmation par toast.
- Aucun changement sur le mécanisme d'ajout (`openInWindow()`, bouton « Toujours dans un onglet ») ni sur `D.tabHosts` lui-même (toujours synchronisé entre appareils, comme avant).
- `i18n.js` : 4 nouvelles chaînes (16 langues) : « Toujours en onglet », « Reprendre l'affichage automatique », son infobulle, et le message de confirmation.

## Jumelage téléphone/TV par code QR + code à 6 chiffres (20261206a)

Demande : transmettre à un écran malcommode à utiliser au clavier (TV, notamment sans clavier physique/souris) des identifiants WebDAV, un code de profil, ou un fichier `.SPR`, sans passer par le clavier virtuel/télécommande. Solution : la TV affiche un code QR (+ un code à 6 chiffres en secours) ; le téléphone scanne, saisit ses données, et les envoie chiffrées via le relais existant. Strictement additif : `importProfilesFile`, `importProfilesCode`, `restoreDlg`, `restoreFrom` ne sont pas modifiées, seulement appelées depuis le nouveau code.

**`qrencode.js` (nouveau)** : encodeur QR (ISO/IEC 18004) écrit de zéro — arithmétique GF(256), Reed-Solomon, construction des mots de code (mode octet, versions 1-6, niveaux L/M), placement des motifs de fonction (repères, séparateurs, timing, alignement, module sombre), encodage BCH(15,5) de l'information de format. Vérifié avec zbar et OpenCV (`cv2.QRCodeDetector`, et `cv2.QRCodeEncoder` forcé en mode octet comme référence indépendante) sur plusieurs versions/niveaux/contenus.

**`worker-cloudflare-sormickpc.app.js`** : nouvelles routes `/pair/<id>` (PUT par le téléphone, GET par la TV) — boîte aux lettres éphémère à usage unique dans un espace Workers KV nommé `PAIR` (nouveau binding à ajouter manuellement, voir README) : TTL 180 s, 2 Mo max, limitation de débit par IP (`PAIR_RATE_MAX = 60/60s`, relevé de 30 car la TV interroge deux identifiants en parallèle toutes les 3 s). Ne stocke que des octets opaques (IV + texte chiffré AES-GCM) : le relais ne voit jamais le secret ni les données en clair. Origin toujours exigée (comme le reste du relais), même si `RELAY_TOKEN` n'est pas requis sur cette route (le téléphone ne le connaît pas).

**`config.js`** : `PAIR_URL` (vide par défaut) — contrairement à `RELAY_URL`, doit être lisible **avant** la connexion (le téléphone doit aussi la connaître) ; si vide, demandée une fois (`pairUrlAsk()`, app.js) et mémorisée dans `localStorage` de cet appareil (jamais dans le profil chiffré, jamais réécrite dans ce fichier).

**`app.js`** : `restorePhoneDlg()` — génère un secret aléatoire (16 octets) et un code à 6 chiffres, dérive de chacun (SHA-256, deux domaines distincts) un identifiant de recherche et une clé AES-GCM (`pairDerive`), affiche le QR (rendu en `<path>` SVG, un rectangle par module sombre, via le `NS` SVG déjà utilisé par `ico()`) et le code, puis interroge `/pair/<lookupId>` toutes les 3 s (`PAIR_POLL_MS`) pendant au plus 170 s (`PAIR_LIFETIME_MS`) pour les deux identifiants en parallèle. Le contenu du QR est `CANON_ORIGIN + '/importer/#' + secret + '.' + relais` (l'adresse du relais est incluse dans le QR, encodée en base64url, pour que le téléphone n'ait rien à saisir ; absente si le code à 6 chiffres est utilisé et que `PAIR_URL` est vide côté téléphone, ce dernier demande alors l'adresse). Une fois les données reçues et déchiffrées, dispatch vers `restoreFrom`, `importProfilesBytes(profilesCodeBytes(...))`, ou `importProfilesBytes(b64d(...))` selon `payload.kind`, exactement comme les boutons existants.

**`/importer/index.html` + `/importer/importer.js`** (nouveau, côté téléphone) : page autonome, CSP stricte propre (pas de script inline), style minimal reprenant la palette de l'application. Lit `location.hash` (`secret.relais`) ou demande le code à 6 chiffres (+ l'adresse du relais si `PAIR_URL` est vide dans `config.js`), dérive la même paire `{lookupId, clé}` (chiffrement cette fois), et propose 3 onglets (WebDAV / code de profil / fichier) qui réutilisent les libellés déjà traduits de `restoreDlg`. Un PUT unique suffit (la TV sonde en continu).

**Un seul bouton au lieu de quatre** : les 4 options (importer un profil, importer un code, restaurer depuis le cloud, restaurer par QR) surchargeaient l'écran de connexion sur un écran étroit. `importMenuBtn(items)` les regroupe derrière un unique bouton qui ouvre le menu contextuel existant (`ctxMenu`, jusque-là réservé au clic droit du bureau) positionné sous le bouton (`getBoundingClientRect()`). **Bug découvert à cette occasion** : `.ctx` avait `z-index:99999`, inférieur à celui de `#login` (`100000`) — invisible, bien que présent dans le DOM, chaque fois que `ctxMenu` était appelé depuis l'écran de connexion (jamais le cas auparavant, `ctxMenu` ne servait qu'au bureau). Corrigé en relevant `.ctx` à `150000` (marge confortable sous `.ov`/toasts à 200000+, au-dessus de `#login`/`#bar`/`#dst`).

**i18n.js** : 23 nouvelles chaînes (16 langues) pour l'ensemble de la fonctionnalité (dialogue de jumelage, page téléphone, menu unique).

Tests : encodeur QR vérifié par décodage indépendant (zbar + OpenCV) directement sur une capture d'écran de la vraie fenêtre de jumelage (pas seulement en isolation) ; relais testé par un harnais Node simulant l'environnement Workers/KV (cas normaux, usage unique, id invalide, Origin absente/refusée, charge utile trop grosse, limitation de débit à 65 requêtes) et une suite de non-régression (page d'état, ping, OPTIONS, `/turn`) ; page `/importer/` et fenêtre de jumelage TV vérifiées visuellement (Playwright, plusieurs langues).

## Marge de sécurité d'écran TV (overscan) + jumelage QR pour le Pense-Bête (20261206c)

Deux ajouts distincts, strictement additifs (aucune des contraintes protégées — `#dst`, lecteur vidéo, icônes WebDAV, `importProfilesFile`/`importProfilesCode`/`restoreDlg`/`restoreFrom` — n'est modifiée).

**1. Marge de sécurité « overscan » (bug remonté : boutons précédent/suivant du lecteur coupés en mode TV)**

Cause : certains téléviseurs rognent une partie de l'image affichée (overscan), un phénomène invisible au navigateur (différent des encoches gérées par `env(safe-area-inset-*)`). N'importe quel élément plaqué sur les bords de l'écran peut donc se retrouver partiellement hors-vue, quels que soient sa taille et sa forme — pas seulement le lecteur de musique.

- Nouvelle variable CSS `--ovp` (`style.css`), fraction de 0 à 0.10 (0 à 10 %), appliquée via `calc(var(--ovp)*100vh)` / `calc(var(--ovp)*100vw)` aux propriétés d'ancrage (`inset`, `top`, `left`, `right`) de tous les éléments plaqués plein écran : `#desk`, `#bar`, `.win.max`, `#login`, `.ov`, `#dst`. Vaut `0` par défaut partout (aucun changement de comportement hors TV).
- `responsive.js` : `measure()` fixe `--ovp` à `0.03` (3 %) automatiquement quand `dev==='tv'`, sinon `0`. Un réglage manuel est possible (`vd2.ov` dans `localStorage`, 0 à 10, même logique que `vd2.ui`/`vd2.dev`), exposé via `window.ovInfo()`/`window.ovForce()`.
- `app.js` : nouveau champ dans Réglages (« Marge de sécurité de l'écran (TV), % ») à côté du réglage « Type d'écran » existant, vide = automatique.
- Comme `#desk` se rétrécit, toutes les fenêtres flottantes (déjà bornées par `fitAll()`/`fit()`/`setWz()` à `#desk.clientWidth/clientHeight`) respectent automatiquement la zone de sécurité, sans aucun changement sur chaque app individuellement (lecteur de musique inclus).

**2. Jumelage par code QR étendu au Pense-Bête**

Jusqu'ici, le Pense-Bête ne proposait que le fichier `.PB` ou un code texte pour relier un second appareil ; pas de QR comme le bureau virtuel.

- **`pairshare.js`** (nouveau) : la logique de jumelage (QR, code à 6 chiffres, chiffrement, sondage du relais) de `app.js` en est extraite telle quelle dans ce module partagé, chargé par les deux pages. `pairStartDlg({ctx, onPayload})` fait tout le travail (affichage, sondage, déchiffrement) ; seule l'interprétation de la donnée reçue reste propre à chaque appelant. `restorePhoneDlg()` (app.js) devient un simple appel à `pairStartDlg()` — comportement strictement identique à avant, aucune des 3 options existantes n'est touchée.
- `ctx` (segment optionnel du QR, `a` ou `p`) indique au téléphone pour quelle app le jumelage a lieu ; `memoPairDlg()` (nouveau, `memo-ui.js`) l'utilise avec `ctx:'p'`.
- **`/importer/`** (page téléphone) : onglets adaptés au `ctx` reçu — 3 onglets habituels (WebDAV / code / fichier) pour le bureau virtuel, 2 nouveaux (code de liaison Pense-Bête / fichier `.PB`) pour le Pense-Bête ; réutilise `MEMO.parseLink`/`MEMO.linkFileInfo`/`MEMO.parseLinkFile` (déjà existants dans `memo-core.js`) directement sur les octets reçus. Sans `ctx` dans le lien (cas du code à 6 chiffres saisi à la main), un petit choix « Mon bureau virtuel / Mon Pense-Bête » est proposé avant le reste du formulaire.
- Nouveau bouton « Jumeler avec mon téléphone (QR) » dans l'écran `join()` du Pense-Bête, à côté des options existantes (fichier `.PB`, code texte, saisie manuelle d'un lecteur).
- **i18n.js** : 8 nouvelles chaînes (16 langues chacune) pour l'ensemble de ces deux ajouts.

Tests : `node --check` sur tous les fichiers modifiés/créés ; fonctionnement de `i18n.js` revérifié en l'exécutant réellement (`vm.runInContext` + `i18nBuild()`/`tr()`), pas seulement par analyse syntaxique ; Playwright sans erreur console sur les deux pages ; capture d'écran du QR du Pense-Bête décodée (OpenCV) pour confirmer le contenu exact (secret + relais + `.p`) ; fenêtre du lecteur de musique vérifiée en mode TV forcé (`localStorage['vd2.dev']='tv'`, écran 1920×1080) : `--ovp` bien à `0.03`, fenêtre maximisée et boutons précédent/suivant entièrement à l'intérieur de la marge de 3 %, plus aucun bord touché.

## Jumelage QR du Pense-Bête inopérant (cache), et cul-de-sac de la télécommande sur `<select>`/`<textarea>` (20261206d)

Deux corrections, remontées par un test réel sur TV.

**1. Jumelage QR du Pense-Bête : boutons de contexte vides et inactifs**

Cause : `/importer/index.html` chargeait `../config.js`, `../i18n.js` et `importer.js` **sans paramètre `?v=`**, contrairement à tout le reste du site (oubli lors de l'ajout de cette page). Un appareil ayant déjà ouvert cette page avant l'ajout du support Pense-Bête (`ctx`) gardait en cache l'ancien `importer.js`, qui ignore totalement les éléments `#ctxApp`/`#ctxPb`/`#l-ctx` (ajoutés uniquement dans le HTML le plus récent) : ils restent vides (jamais remplis par du JS obsolète) et inertes (aucun gestionnaire de clic), expliquant à la fois l'absence de texte et l'impossibilité d'accéder aux onglets « Code de liaison » / « Fichier de liaison .PB ». Corrigé en ajoutant `?v=` aux 3 scripts de cette page, et en portant la version du site à `20261206d` partout (nouveau cache-bust, comme pour l'incident similaire de la session précédente sur `PAIR_URL`).

**2. Cul-de-sac de la télécommande (sans souris/clavier) sur un `<select>` ou un `<textarea>`**

Remonté comme « sur TV, dans une app large/grande, impossible d'atteindre les boutons du bas » — le correctif de marge de sécurité (20261206c) réglait le rognage visuel (overscan), mais une cause indépendante et plus générale subsistait : dans `responsive.js`, le gestionnaire de navigation spatiale aux flèches excluait entièrement `SELECT`/`TEXTAREA` (`return` immédiat), pour laisser le comportement natif de ces champs (choisir une valeur / déplacer le curseur). Mais une fois le focus posé dessus **avec le focus clavier seul** (`element.focus()`, comme le fait la navigation aux flèches — pas un clic qui ouvrirait le menu déroulant natif du `<select>`), haut/bas restent captés indéfiniment par le champ, sans aucun moyen d'en sortir : dans une mise en page à une seule colonne (Réglages, formulaires), gauche/droite ne trouvent rien non plus à côté. Au moindre `<select>`/`<textarea>` rencontré en descendant, tout ce qui suit devient inatteignable à la télécommande.

Corrigé en gardant le comportement natif tant qu'il reste de la marge (changer de valeur / déplacer le curseur), mais en laissant la même touche continuer vers l'élément suivant dès que la limite est atteinte (dernière/première option d'un `<select>`, tout début/toute fin du texte d'un `<textarea>`) ; gauche/droite permettent en plus de sortir d'un `<select>` à tout moment (sans effet natif sur un menu fermé). `VIDEO`/`AUDIO`/`isContentEditable` ne sont pas touchés (comportement inchangé, flèches réservées à la lecture/l'édition). Vérifié avec un harnais isolé (focus → cycler un `<select>` de 3 options → sortie automatique vers le bouton suivant → poursuite normale jusqu'à un `<textarea>` → sortie via flèche haut en tout début de texte) et sur le vrai lecteur de musique en mode TV forcé (liste « Mes playlists » → flèche droite → bouton « Charger »).

Rien ne change hors du mode TV (`root.dataset.dev!=='tv'`), ni pour `VIDEO`/`AUDIO`/l'édition de texte riche.

## Zoom auto-adapté généralisé à toutes les fenêtres en TV, et masquage automatique de la barre des tâches (20261206e)

**1. Zoom auto-adapté : généralisé à n'importe quelle application ouverte sur TV**

Le correctif précédent (20261206d) étendait la boucle de réduction du zoom (`setWz()`, déjà utilisée pour le clavier virtuel) à `root.dataset.dev === 'tv'`, donc déjà à toutes les fenêtres en théorie — mais deux angles morts subsistaient, remontés par un test réel :

- **Bandeau `#dst` (statut des lecteurs WebDAV, en haut)** : `dstPaint()` (app.js) bascule la classe `hastop` sur `<html>` quand des lecteurs WebDAV sont connectés (ce qui réduit la hauteur disponible pour les fenêtres maximisées via `--top`/`html.hastop .win.max`), mais n'appelait jamais `fitAll()` ensuite : une fenêtre déjà ouverte et déjà zoomée pour tenir sans `#dst` ne se réajustait pas quand `#dst` apparaissait ensuite (connexion d'un lecteur après coup), redevenant débordante. Corrigé : `window.fitAll` est maintenant exposé par `responsive.js`, et `dstPaint()` l'appelle dès que `hastop` change réellement d'état (apparition ou disparition de `#dst`), pour que toutes les fenêtres ouvertes se réévaluent immédiatement.
- Confirmé par test : fenêtre maximisée du lecteur de musique, zoom `1.04` sans `#dst` (contenu tenant déjà), connexion simulée d'un lecteur WebDAV → `#dst` apparaît (45px) → zoom réévalué à `0.93` → contenu continue de tenir entièrement (`scrollHeight === clientHeight`).

**2. Masquage automatique de la barre des tâches (`#bar`, en bas)**

Nouveau, pour libérer de la place sur le bureau. `responsive.js`, fonction `autoHideBar()` : écoute `mousemove`, calcule si le pointeur est dans la zone basse (à moins de 26px du bord, marge d'approche) ou si un élément de `#bar` a le focus ; sinon, programme le masquage (classe CSS `.ah`, `transform:translateY(100%)`, transition 0.16s) après 500 ms. Réapparition immédiate (sans délai) dès que la souris s'approche à nouveau. N'agit que si `root.dataset.input === 'mouse'` (posé par `measure()`) : jamais sur TV ni tactile, où aucune souris ne permettrait de la faire reparaître — comportement inchangé là où il n'y a pas de souris.

`#dst` (bandeau de statut des lecteurs WebDAV, en haut) est **volontairement exclu** de ce masquage automatique, à la demande explicite : il reste toujours visible, quel que soit l'écran.

Testé : `#bar` se masque bien ~500 ms après que la souris la quitte (et uniquement quand `data-input=mouse`), réapparaît dès l'approche du bord bas ou sur focus clavier d'un de ses boutons ; `#dst` ne reçoit jamais la classe `.ah`.

## Masquage de la barre des tâches : l'espace réservé en bas n'était pas récupéré (20261206f)

Remonté juste après 20261206e : le masquage fonctionnait (la barre disparaît bien), mais un bandeau sombre restait visible en bas de l'écran à la place — le fond d'écran et le contenu des fenêtres ne descendaient pas jusqu'au bord.

Cause : `#bar.ah{transform:translateY(100%)}` masque la barre visuellement, mais ne change rien à `--bar` (la variable CSS qui donne sa hauteur), que `#desk` (`inset` du bas) et le contenu des fenêtres maximisées (`.win.max>.bd{padding-bottom:calc(var(--bar) + 12px)}`, et les variantes par type de fenêtre : `.web`, `.kdw`, `.chatw`, `.kocW`, `.llmw`, `.tlw`) réservaient en permanence pour ne pas passer sous la barre — réservation qui n'a plus de raison d'être une fois la barre masquée.

Corrigé : une classe `bar-ah` est posée sur `<html>` en même temps que `.ah` sur `#bar`, et `html.bar-ah{--bar:0px}` — comme toutes ces règles dépendent déjà de `--bar`, le fond d'écran (`#desk`) et le contenu de toutes les fenêtres (quel que soit leur type) récupèrent automatiquement l'espace libéré, sans avoir à modifier chaque règle une par une. Une transition (`.16s`) a été ajoutée sur `#desk` (inset) et `.win.max>.bd` (padding-bottom) pour que le redimensionnement accompagne en douceur le glissement de la barre.

Point d'attention traité : la zone de survol qui refait réapparaître la barre (« souris à moins de 26px du bas ») se basait sur la hauteur courante de `--bar` — qui vaut 0 une fois masquée, ce qui aurait réduit cette zone à presque rien et rendu la barre très difficile à faire revenir. `autoHideBar()` mesure maintenant la hauteur réelle de la barre et la garde de côté tant que celle-ci est visible, et continue à s'en servir pour la zone de survol une fois masquée, sans être affectée par `--bar:0px`.

Vérifié (Playwright, lecteur de musique maximisé) : fond d'écran et fenêtre jusqu'au pixel 0 du bas une fois la barre masquée (`desk` : 0 px d'écart avec le bord ; `padding-bottom` du contenu : 12px, sans la réservation) ; réapparition normale au survol du bord bas (espace à nouveau réservé) ; `#dst` toujours non concerné. Aucune erreur console sur les 3 pages principales.

## Masquage de `#bar` étendu à la télécommande TV sans souris (20261206g)

Remonté : sur TV et mobile, la barre ne se masquait jamais. Pour le mobile, confirmé volontaire (rien à changer : pas de geste fiable pour la faire revenir sur tactile). Pour la TV, remonté comme un vrai blocage : sans elle qui se masque, le lecteur de musique perd en pratique la hauteur de la barre, ce que le zoom auto-adapté doit alors compenser en rognant d'autant plus le contenu, et le bouton le plus bas de la fenêtre peut rester difficile à atteindre.

Clarification de l'utilisateur : sur TV, il existe deux familles de navigateurs — ceux avec un curseur virtuel (se comportant comme une vraie souris aux yeux du navigateur : `pointer:fine`, `hover:hover`) et ceux qui ne font que de la sélection d'éléments aux flèches (`pointer:coarse` ou `none`), sans aucun curseur. Les deux doivent fonctionner.

- **Curseur virtuel** : fonctionnait déjà sans rien faire — `root.dataset.input` vaut `'mouse'` dans ce cas (posé par `measure()`, basé sur les media queries `pointer`/`hover`, pas sur la détection TV), donc le mécanisme de masquage à la souris existant (20261206e/f) s'applique tel quel.
- **Flèches seules (nouveau)** : `#bar` est maintenant masquée par défaut sur TV dès que `root.dataset.input !== 'mouse'` (après un court délai de 900 ms, le temps que l'écran s'installe). Pour la faire réapparaître sans souris : si la flèche Bas ne trouve plus aucun élément en dessous (`nav()` renvoie `false` — on est déjà tout en bas de la fenêtre ou du bureau), c'est qu'il ne reste que la barre des tâches à atteindre : elle est réaffichée et le focus posé directement sur son premier bouton (nouvelle fonction `navTV()`, qui enveloppe `nav()` et ajoute ce cas de secours ; branchée aux trois points d'appel existants, y compris l'échappement `<select>`/`<textarea>` de 20261206d). Elle se remasque dès que le focus en ressort (`focusout` sur `#bar`, avec un tour d'event-loop de battement pour laisser `document.activeElement` se stabiliser sur sa nouvelle cible avant de vérifier).

Pour éviter que l'ancien filet de sécurité (« jamais de souris détectée → la forcer visible en permanence », pensé pour le tactile) ne vienne contredire ce nouveau comportement sur TV, il ne s'applique plus que hors TV (`root.dataset.dev !== 'tv'`) : le tactile (mobile/tablette) garde la barre toujours visible comme avant (aucun changement, conformément à la demande explicite de ne pas toucher au mobile), la TV sans souris gère désormais elle-même son affichage via les flèches.

Détail technique : les variables et fonctions de masquage (`bar`, `barIn`, `showBar()`, `hideBarNow()`, `hideBarSoon()`, `barMeasure()`) sont sorties de l'ancienne IIFE `autoHideBar()` vers la portée commune du fichier, pour être accessibles à la fois depuis la détection souris (`mousemove`) et depuis la navigation aux flèches (`keydown`), qui vivent dans deux sections distinctes du fichier mais partagent déjà la même fermeture de plus haut niveau.

Vérifié (Playwright, TV forcée, pointeur `coarse`/`none` pour simuler l'absence de curseur) : `data-input` bien `touch`, `#bar` masquée ~900 ms après le chargement (`#desk` descend jusqu'au bord, hors marge de sécurité overscan de la TV, inchangée) ; plusieurs appuis sur flèche Bas depuis une icône du bureau font sortir de la fenêtre puis atterrir directement sur un bouton de `#bar` (classe `.ah` retirée) ; flèche Haut depuis la barre la remasque aussitôt ; `#dst` toujours non concerné ; aucune régression sur le masquage à la souris (desktop) ni sur l'échappement `<select>`/`<textarea>` ; aucune erreur sur les 3 pages principales, y compris Pense-Bête qui n'a pas de `#bar` (toutes les fonctions le vérifient avant d'agir).

## Pavé de navigation TV : 4 flèches + bouton central, pour le contenu qui déborde et comme filet de secours (20261206g, suite)

Demandé en complément : un moyen simple de naviguer/faire défiler une fenêtre dont le contenu déborde (au-delà de ce que corrige déjà le zoom auto-adapté — par exemple du contenu non interactif, sans rien à focaliser dedans), et un bouton de secours pour réafficher les barres en bas si jamais le mécanisme automatique (flèche Bas en bas de fenêtre) ne suffisait pas. Doit fonctionner aussi bien avec une télécommande à flèches qu'avec un curseur virtuel (souris).

Ajouté : un petit pavé flottant (`#tvpad`), coin bas-droit de l'écran, 4 boutons fléchés autour d'un bouton central — TV uniquement (cachée ailleurs par le CSS, `html[data-dev=tv] #tvpad`).

- **Flèches** : rejouent exactement `navTV()` (la même logique que la télécommande physique, bar-de-secours compris) ; si rien à focaliser dans cette direction (contenu non interactif qui déborde), repli sur un défilement direct (`scrollBy`, 120px) de l'élément qui défile le plus proche du focus actuel, ou sinon du contenu principal de la fenêtre au premier plan.
- **Bouton central** : réaffiche `#bar` sans condition, en secours explicite.
- **Apparition/disparition** (précisé par l'utilisateur après une première version toujours visible) : masqué par défaut, apparaît dès qu'on « touche à quelque chose » — une flèche de la télécommande ou un mouvement de souris/curseur virtuel — et disparaît après 3,5 s d'inactivité. Géré en CSS par une classe `.show` (`opacity`/`pointer-events`, transition 0,25 s), ce qui a aussi pour effet naturel de l'exclure de la navigation aux flèches tant qu'il n'est pas affiché (le test de visibilité de `usable()`, basé sur `elementFromPoint`, échoue déjà tout seul quand `pointer-events:none`).

Vérifié (Playwright, TV forcée sans curseur) : masqué au repos ; apparaît et reste affiché après une pression de flèche ou un survol de souris (minuteur réarmé à chaque interaction, y compris un clic sur le pavé lui-même) ; le bouton central réaffiche bien `#bar` (classe `.ah` retirée) ; redisparaît après ~3,5 s sans nouvelle interaction ; aucune erreur console.

## Bug de fond trouvé : impossible de sortir d'une colonne qui défile vers la colonne voisine (fenêtres à 2 colonnes) (20261206i)

Remonté avec capture d'écran : dans le lecteur de musique, la liste de lecture (colonne de droite) se parcourt bien à la télécommande, mais impossible de rejoindre les boutons de lecture (colonne de gauche — lecture/pause, précédent/suivant, paroles…), qui restent invisibles en bas à gauche. Vérification demandée : est-ce que d'autres applications sont concernées ? Oui — toute fenêtre à 2 colonnes où chaque colonne défile indépendamment (`.win.split`, CSS : `.ws-side{overflow:auto}` / `.ws-main{overflow:auto}`, séparées) est touchée : Lecteur de musique, **App Store**, **Mes apps**, **Applications IA** (ces 3 dernières via la fonction commune `listWin`).

Cause (dans `nav()`, `responsive.js`) : quand le focus est dans une liste qui défile, la fonction cherche d'abord une cible *dans cette même liste* avant d'envisager le reste de la page (`same = sc0 ? list.filter(e => sc0.contains(e)) : []`) — pensé pour qu'on puisse descendre toute une longue liste (Menu Démarrer…) sans se faire dérouter vers un élément visuellement plus proche mais hors de la liste. Problème : cette préférence s'appliquait aussi à Gauche/Droite. Or chaque ligne de la liste de lecture a elle-même 1 à 2 boutons côte à côte (« + », « x ») : Gauche/Droite y trouvent donc presque toujours quelque chose *dans la même colonne qui défile*, et ne considèrent jamais la colonne voisine, même quand un bouton s'y trouve juste à côté. Un cul-de-sac impossible à quitter, symétrique au problème `<select>`/`<textarea>` corrigé en 20261206d, mais à l'échelle d'une colonne entière.

Corrigé : cette préférence « rester dans la même liste » ne s'applique plus qu'à Haut/Bas (`/^Arrow(Up|Down)$/.test(dir)`) — cohérent avec le fait que `scroller()` ne détecte que des défilements **verticaux** (`overflowY`). Gauche/Droite utilisent désormais directement la recherche globale (qui couvre de toute façon aussi les éléments de la liste en cours), qui trouve alors naturellement le bouton le plus proche, qu'il soit dans la même colonne ou dans la colonne voisine.

Vérifié (Playwright, TV forcée) :
- Lecteur de musique, playlist de 8 titres simulée : focus sur le bouton « retirer » du 3ᵉ titre (colonne de droite) → 5 appuis Gauche → atteint un contrôle de la colonne de gauche (curseur de progression). Avant le correctif, le raisonnement montre que Gauche restait piégé dans la colonne de droite (bouton « + » du même titre, puis les boutons de la barre d'outils au-dessus) sans jamais en sortir.
- App Store (grande liste d'applications) : focus sur un bouton au milieu de la liste → 3 appuis Gauche → atteint la navigation de catégories (colonne de gauche).
- Haut/Bas dans la liste de lecture : toujours confiné à la colonne de droite tant qu'il reste des pistes en dessous (comportement voulu, non régressé).
- Aucune erreur console (les échecs réseau d'icônes de l'App Store, sans connexion dans l'environnement de test, ne sont pas liés).

Le gros bouton turquoise « Souris » visible sur la capture d'écran (avec un pavé fléché à 4 directions juste au-dessus, et un curseur flèche blanc libre) ne fait pas partie de sormick Cloud — rien dans le code de la page ne produit un bouton nommé « Souris » ni ce pavé à 4 boutons sans bouton central doré. C'est très probablement un élément de l'interface propre au boîtier TV ou à son application de télécommande (bascule entre mode flèches et mode curseur), au-dessus de la page, hors de notre contrôle depuis ici.

## Mini-contrôleur « en cours de lecture » (TV uniquement) : précédent/lecture/pause/suivant/plein écran accessibles sans ouvrir le lecteur (20261206j)

Demande : avec le correctif de navigation à 2 colonnes (20261206i), les boutons du lecteur de musique/vidéo sont désormais atteignables à la télécommande, mais ça reste plusieurs appuis de distance. Demandé : un popup qui s'affiche automatiquement dès qu'une lecture démarre (musique ou vidéo), avec les boutons principaux du lecteur, pour ne pas avoir à y retourner naviguer — pratique en particulier sur TV. Confirmé : TV uniquement (PC/mobile inchangés), le bouton « Stop » du popup met en pause seulement (ne ferme rien, ne vide pas la liste de lecture), et le popup se masque après quelques secondes d'inactivité, comme le pavé de navigation. Ajout en cours de route : un bouton plein écran, pour la vidéo uniquement (la musique n'en a pas besoin).

Ajouté (`responsive.js`) : un nouvel objet `window.VD_NOWPLAY`, pont générique entre le lecteur actif et un popup flottant `#nowplay` (coin bas-gauche, pavé de navigation `#tvpad` à droite). Le lecteur appelle `VD_NOWPLAY.set({tag, toggle, prev, next, paused, fullscreen?})` au démarrage de la lecture et `VD_NOWPLAY.clear(tag)` à la fermeture de sa fenêtre ; ce fichier n'a besoin de rien connaître du fonctionnement interne de la musique ou de la vidéo. Le bouton plein écran est optionnel : s'il n'est pas fourni (cas de la musique), le clic ne fait rien. Même logique d'apparition/disparition que le pavé de navigation (flèche télécommande ou souris → affiche 3,5 s).

Branché :
- Musique (`app.js`) : `P.a.onplay`/`onpause` tiennent le popup à jour (icône lecture/pause, titre), `prev`/`next` réutilisent `nextTrack(±1)` déjà existant, et la fermeture de la fenêtre du lecteur appelle `VD_NOWPLAY.clear('music')`. Pas de `fullscreen` fourni (non demandé).
- Vidéo (`readers.js`) : attaché aux événements `onplay`/`onpause` du nouvel élément `<video>` créé à chaque piste (dans `fresh()`), `prev`/`next` réutilisent `playIdx(idx±1)` déjà existant, `fullscreen` bascule le plein écran natif du navigateur sur l'élément vidéo (`requestFullscreen()`/`exitFullscreen()`) — le lecteur natif (`<video controls>`) n'est pas modifié, ce bouton s'ajoute en plus. La fermeture de la fenêtre vidéo appelle `VD_NOWPLAY.clear('video')`.

Vérifié (Playwright, TV forcée) :
- Rien ne s'affiche tant qu'aucune lecture n'est en cours.
- Dès qu'une lecture démarre (musique simulée) : le popup apparaît, l'icône lecture/pause reflète bien l'état en cours, « Précédent » change effectivement de piste, « Stop » met en pause sans fermer la fenêtre du lecteur.
- Après ~3,5 s sans interaction : le popup se masque (mais reste actif, prêt à réapparaître).
- Le bouton plein écran appelle bien la fonction fournie par le lecteur actif ; sans fonction fournie (cas musique), le clic ne fait rien et ne produit aucune erreur.
- Sur PC/mobile (`data-dev` autre que `tv`) : le popup reste `display:none` même si un lecteur est actif — aucun changement de comportement hors TV.
- Aucune erreur console sur les 3 pages principales.

**Correctif (20261206k)** : remonté avec capture d'écran (lecture de « …Baby One More Time ») — le bouton « Stop » utilisait le même symbole (❚❚, barres de pause) que le bouton lecture/pause lorsque la musique jouait, donnant l'impression de deux boutons identiques côte à côte. Corrigé : le bouton « Stop » a maintenant sa propre icône carrée (■), visuellement distincte du bouton lecture/pause — son comportement ne change pas (il met toujours en pause seulement, sans rien fermer). Vérifié : les deux boutons affichent désormais des symboles différents pendant la lecture.

## Sauvegarde impossible à recréer après suppression du dossier de départ d'un lecteur WebDAV (20261206m)

Remonté : sur un des deux lecteurs WebDAV de sauvegarde (« Pcloud Backup »), l'utilisateur avait supprimé le dossier de départ configuré pour ce lecteur (« SORMICKPC-BACKUP », le dossier qui CONTIENT le dossier interne « sormick-cloud », pas ce dernier lui-même). Résultat : chaque tentative de sauvegarde échouait avec « Impossible de créer le dossier ici (dossier parent introuvable) », et ce lecteur restait bloqué indéfiniment au lieu de se reconstruire automatiquement à partir de l'autre lecteur (resté intact).

Cause (`FS.mkdir`, `app.js`) : la création du dossier « sormick-cloud » ne tentait qu'un seul niveau (`MKCOL` sur ce seul dossier). Si son dossier parent — ici le dossier de départ du lecteur lui-même — n'existe plus, le serveur WebDAV répond 409 (Conflict, "parent manquant") et la création échoue, sans aucun rattrapage : le protocole WebDAV (MKCOL) ne crée jamais plus d'un niveau à la fois, et rien ne recréait les niveaux manquants au-dessus.

Corrigé : ajout de `FS.mkdirp(c, p)`, qui tente d'abord la création normale (rapide, cas habituel) et, seulement si elle échoue avec « dossier parent introuvable », recrée chaque dossier manquant un par un en partant de la racine du lecteur (dossier de départ compris) jusqu'au dossier final. Les 3 endroits qui créaient le dossier de sauvegarde (sauvegarde principale, copie de secours, remise à niveau automatique d'un lecteur en retard) utilisent maintenant cette version. Purement additif : la création manuelle d'un dossier dans l'explorateur de fichiers n'est pas concernée (elle continue de signaler clairement un dossier parent manquant, ce qui reste pertinent là où un niveau manquant est probablement une erreur de saisie).

Avec ce correctif, le scénario remonté se résout de lui-même à la prochaine tentative : le dossier de départ et le dossier « sormick-cloud » sont recréés automatiquement sur le lecteur où ils avaient disparu, puis repeuplés avec les données de l'autre lecteur (resté intact) via le mécanisme de remise à niveau déjà existant — sans aucune action de l'utilisateur.

Vérifié (test ciblé, réseau simulé reproduisant exactement les réponses du scénario remonté — 409 puis succès une fois le niveau manquant recréé) :
- 1ʳᵉ tentative de création du dossier final : 409 (comme dans le scénario réel).
- Recréation automatique du dossier de départ manquant, puis du dossier final : les deux réussissent.
- Aucune erreur renvoyée à l'appelant après coup.
- Aucune régression : la création d'un dossier déjà existant reste ignorée normalement (« Ce dossier existe déjà »), et aucune erreur console sur les 3 pages principales.

**Complément (20261206n)** : l'erreur persistait pour un cas que le correctif ci-dessus ne couvrait pas encore. Vérifié avec l'utilisateur : son lecteur « Pcloud Backup » a son adresse WebDAV réglée directement sur `https://dav.exemple.tld/pcloud/SORMICKPC-BACKUP` (le nom du dossier fait partie de l'adresse elle-même), sans utiliser le champ séparé « Dossier de départ ». Dans ce cas, `FS.mkdirp` ne recréait que les niveaux manquants relatifs au « dossier de départ » (`c.base`) et au chemin demandé — pas un niveau qui fait partie de l'ADRESSE elle-même, puisque celle-ci est traitée comme un point de départ fixe, pas comme une suite de dossiers à recréer.

Corrigé : `FS.mkdirp` part maintenant de la racine ABSOLUE du serveur (adresse du lecteur comprise, pas seulement le dossier de départ) pour recréer chaque niveau manquant un par un, jusqu'au dossier final. Ça couvre les deux façons de configurer un lecteur : dossier indiqué dans « Dossier de départ », OU inclus directement dans l'adresse.

Vérifié (test ciblé reproduisant exactement ce cas — adresse `…/pcloud/SORMICKPC-BACKUP`, dossier de départ vide, « SORMICKPC-BACKUP » manquant côté serveur) :
- 1ʳᵉ tentative (chemin complet) : 409, comme remonté.
- Reconstruction, niveau par niveau, depuis la racine du serveur : « pcloud » (déjà là, ignoré), puis « SORMICKPC-BACKUP » (recréé), puis « sormick-cloud » (recréé) : tout réussit.
- Aucune régression sur le cas déjà couvert par 20261206m (dossier de départ seul manquant), ni sur le cas normal (rien de manquant). Aucune erreur console sur les 3 pages principales.

## Code PIN (TV) : saisie impossible au clavier/télécommande, seule la souris fonctionnait (20261206l)

Remonté : le code PIN à 6 chiffres (écran de connexion TV) ne pouvait être saisi qu'à la souris (clic sur les boutons du pavé numérique à l'écran), pas avec le clavier de la télécommande (Google TV, boîtier...) ni un clavier physique.

Cause (`showLogin()`, `app.js`) : à l'affichage de l'écran de connexion avec un code PIN actif, **aucun élément ne recevait le focus** — l'ancienne logique (`if (!(pinOk() && pick.pin)) pw.focus();`) ne faisait rien dans le cas contraire (PIN actif), alors que `pinPad()` prévoyait déjà une écoute du clavier physique (chiffres 0-9, ⌫) directement sur le conteneur du pavé. Sans aucun focus posé à l'intérieur de ce conteneur, un événement clavier ne remonte jamais jusqu'à cette écoute (un événement ne remonte que depuis l'élément qui a le focus vers ses parents), et la navigation aux flèches de la télécommande (`nav()`/`navTV()`, basée elle aussi sur l'élément focalisé de départ) n'avait pas de point de départ cohérent non plus. Résultat : seul un clic (souris ou curseur virtuel TV) pouvait initier quoi que ce soit.

Corrigé : à l'affichage de l'écran de connexion, si le code PIN est actif, le focus est maintenant posé automatiquement sur le premier bouton du pavé (le chiffre « 1 »), en plus du cas déjà existant (focus sur le champ mot de passe si le PIN n'est pas actif). Ceci active immédiatement les deux mécanismes déjà prévus dans le code : la saisie au clavier physique (touches 0-9, ⌫) et la navigation aux flèches de la télécommande (chaque chiffre est un `<button>`, déjà pris en charge par la navigation spatiale générale) + validation avec OK/Entrée (comportement natif d'un bouton focalisé).

Vérifié (Playwright, TV forcée, code PIN réel créé et testé) :
- Au chargement de l'écran de connexion (PIN actif), le bouton « 1 » du pavé a bien le focus dès l'affichage, sans aucune interaction préalable.
- Déverrouillage réussi en appuyant uniquement les 6 touches numériques du clavier physique, sans aucun clic de souris.
- Navigation aux flèches (←/→) entre les chiffres du pavé, puis validation d'un chiffre avec la touche Entrée (équivalent du bouton OK de la télécommande) : fonctionne correctement.
- Aucune erreur console sur les 3 pages principales.

## Mini-lecteur « en cours de lecture » étendu à la Radio et à l'IPTV ; navigation télécommande déjà valable sur tout le bureau (20261206o)

Demandé : étendre le mini-lecteur flottant « en cours de lecture » (`#nowplay`, mode TV uniquement — déjà branché sur la Musique et la Vidéo) à l'application Radio et à l'application IPTV ; et vérifier si la navigation aux flèches de la télécommande (pavé `#tvpad`) peut atteindre, en plus du contenu de la fenêtre ouverte, tous les éléments du bureau (boutons, icônes d'applications, menus…).

**Radio** (`radio.js`) : la radio utilise un seul élément `<audio>` (pas de file d'attente comme la musique). Ajout d'une fonction `npSync()` qui alimente le pont `window.VD_NOWPLAY` à chaque lecture : bouton lecture/pause relié au lecteur existant (`play()`/`stop()`), précédent/suivant reliés à la fonction `stepSt()` déjà présente (elle fait déjà défiler Découvrir, Favoris ou Mes radios — selon la liste d'où vient la station en cours — en bouclant aux extrémités). Pas de bouton plein écran (une radio n'a pas d'image, comme pour la musique). Le pont est effacé à la fermeture de la fenêtre Radio.

**IPTV** (`tv.js`) : la TV utilise un lecteur vidéo classique (`<video>`), exactement comme le lecteur vidéo déjà branché. Même principe : lecture/pause reliés au `<video>` natif, précédent/suivant reliés à la fonction `stepCh()` déjà présente (même logique que `stepSt()` pour la radio, mais pour les chaînes), et bouton plein écran relié au bouton plein écran déjà existant de la fenêtre IPTV. Le pont est effacé à la fermeture de la fenêtre IPTV.

Dans les deux cas, le mini-lecteur n'apparaît qu'en mode TV (comme pour la Musique et la Vidéo), sans rien changer à l'interface normale (souris/tactile) des deux applications.

Vérifié (Playwright, TV forcée) :
- Radio : au déclenchement de la lecture, le mini-lecteur apparaît (`#nowplay` passe à l'état visible).
- IPTV : au déclenchement de la lecture, le mini-lecteur apparaît également, et son bouton plein écran déclenche bien le plein écran du lecteur vidéo IPTV.
- Aucune erreur console sur les 3 pages principales.

**Navigation sur tout le bureau** : vérification faite (pas de correctif nécessaire — déjà fonctionnel). La navigation aux flèches (`nav()`/`navTV()`, commune au clavier physique et au pavé `#tvpad`) cherche déjà, par défaut, parmi TOUS les éléments visibles de la page entière (icônes du bureau, barre des tâches, menu Démarrer, contenu de la ou des fenêtres ouvertes), et pas seulement dans la fenêtre au premier plan — une fenêtre modale (ex. une boîte de dialogue) reste, elle, correctement cantonnée à son propre contenu tant qu'elle est ouverte, comme sur un véritable bureau. Un élément caché par une fenêtre maximisée au-dessus de lui reste logiquement hors de portée (il n'est pas visible à l'écran), exactement comme sur un bureau Windows classique.

Vérifié (Playwright, TV forcée) :
- Avec une fenêtre ouverte (non maximisée) et le focus posé sur un bouton à l'intérieur, des appuis répétés sur Bas atteignent d'abord une icône du bureau, puis la barre des tâches.
- Avec le menu Démarrer ouvert, les flèches naviguent correctement entre ses éléments (clavier virtuel, enregistreur d'écran…).
- Aucune erreur console sur les 3 pages principales.

## Deux nouvelles applications intégrées : « Jeux en ligne » et « Bibliothèque eBooks » (20261206p)

Demandé : une application « Jeux en ligne », sur le même principe que « Playlist Medias » (liens ajoutés à la main, détection automatique de l'image, fonction capture d'un onglet) ; et une application « eBooks » permettant de choisir un ou plusieurs dossiers sur les lecteurs WebDAV déjà connectés, pour lire la majorité des formats d'ebooks qui s'y trouvent. Confirmé par l'utilisateur : comme pour toutes les autres applications, ces données doivent être sauvegardées dans le profil pour être retrouvées sur n'importe quel appareil.

### Jeux en ligne (`games.js`, nouveau fichier)

Calquée sur `videoPlaylistWin()` (playlist.js), en réutilisant directement ses briques plutôt qu'en les dupliquant : `thumbPut`/`thumbGet`/`thumbDel` (miniatures dans IndexedDB, non chiffrées), `vpMakeThumb`, `vpFetchImg`, `vpAutoThumb` (détection automatique de l'image d'un lien : convention YouTube, puis fournisseurs oEmbed, puis repli sur les balises `og:image`/`twitter:image` de la page — fonctionne pour n'importe quel site de jeu, pas seulement les vidéos), `vpGrabScreen`/`vpCropper` (fonction capture d'une zone d'un onglet, demandée explicitement), `blobDataUrl`. Recherche par mot, filtre par catégorie, tri, sélection multiple (suppression groupée, changement de catégorie groupé), export/import.

Stockage : liens, titres et catégories dans `D.games` (3 000 jeux maximum), dans le profil chiffré — donc synchronisés avec les sauvegardes cloud comme le reste du profil. Miniatures dans IndexedDB, comme pour la playlist vidéo ; `exportMedia()`/`importMedia()` (playlist.js) étendues pour couvrir aussi `D.games` (les miniatures des jeux sont donc incluses dans la sauvegarde « média » du cloud, au même titre que celles de la playlist).

### Bibliothèque eBooks (`ebooks.js`, nouveau fichier)

- **Dossiers** : un ou plusieurs dossiers choisis parmi les lecteurs WebDAV déjà connectés (bouton « Ajouter un dossier… » → choix du lecteur puis de son dossier, réutilisant `pickFolder()` déjà existant). Dossiers mémorisés dans `D.books.dirs` (40 maximum), dans le profil chiffré.
- **Exploration** : parcours récursif du dossier choisi (et de ses sous-dossiers) via `FS.list`, à la recherche des fichiers `.epub`/`.fb2`/`.cbz`/`.pdf`/`.txt` ; limites de sécurité (nombre de dossiers, de fichiers, durée, profondeur) pour rester raisonnable même sur un très grand dossier. Le résultat de l'exploration (liste des fichiers) et les couvertures extraites sont mis en cache **uniquement en local** (IndexedDB de l'appareil, via les mêmes `thumbPut`/`thumbGet` que la playlist, détournés ici pour stocker aussi un petit bloc JSON) : rien de tout cela n'est copié dans le profil ni dans une sauvegarde, pour ne pas alourdir inutilement la synchronisation — sur un nouvel appareil, l'application relit simplement les dossiers WebDAV déjà enregistrés.
- **Formats lus** : EPUB et FB2 (texte, images, table des matières — lecteur dédié intégré), CBZ (bande dessinée : pages image, via `ARC.open`, déjà utilisé par l'archiveur du site), PDF et texte (**délégués tels quels à `docWin()`**, le lecteur de documents déjà existant — aucun nouveau code de lecture pour ces deux formats). Explicitement **non pris en charge**, et annoncé comme tel plutôt que de silencieusement échouer : les formats Kindle propriétaires (MOBI, AZW, AZW3) et les bandes dessinées RAR (CBR), faute de bibliothèque de déchiffrement/décompression disponible ici.
- **Lecteur EPUB/FB2** : l'EPUB est ouvert avec `ARC.open` (ZIP) puis analysé (container.xml → fichier OPF → manifeste, liste de lecture, table des matières EPUB3 `nav` ou NCX, couverture) ; le FB2 est du XML brut, analysé avec `DOMParser` (titre, auteur, sections = chapitres, couverture et images en base64 dans les balises `<binary>`). **Sécurité** : le contenu d'un chapitre (HTML ou XML provenant d'un fichier que l'utilisateur a lui-même déposé sur son WebDAV) n'est jamais injecté tel quel. Il est assaini (liste blanche de balises, aucun script, aucun gestionnaire d'événement conservé, images réencodées en `data:` URI) puis affiché dans un cadre isolé (`<iframe sandbox="allow-same-origin">`, sans `allow-scripts`) : aucun script ne peut s'y exécuter ni le cadre naviguer nulle part ; seul le code de cette page peut lire sa position de défilement ou intercepter un clic sur un renvoi interne (table des matières, notes de bas de page) ou externe (ouvert dans un nouvel onglet). Avant même l'analyse XML/HTML, les attributs `on*="…"` sont retirés par précaution supplémentaire (en plus d'être de toute façon ignorés par l'assainisseur). Position de lecture (chapitre + défilement) mémorisée par livre dans `D.books.pos`, dans le profil chiffré.
- **Lecteur CBZ** : pages image extraites avec `ARC.open`, feuilletées une à une (flèches clavier comprises) ; position (page courante) mémorisée elle aussi dans `D.books.pos`.
- **Couvertures de la grille** : extraites à la demande (`IntersectionObserver` : seules les vignettes visibles à l'écran déclenchent la lecture du fichier) puis mises en cache localement (IndexedDB), pour ne pas re-télécharger tout un livre à chaque passage dans la bibliothèque.

### Modèle de données (`vault.js`)

Nouveaux champs `D.games` (tableau, comme `D.vp`) et `D.books` (`{ dirs, pos, fsize }`) ajoutés à `defUser()` et validés strictement par `normUser()` (types, longueurs, bornes — même discipline que les champs existants). `mergeCloudData()` (sync.js) étendue pour fusionner aussi, sans rien supprimer, `D.games`, `D.books.dirs` et `D.books.pos` (le plus récent l'emporte pour une même position de lecture) entre deux appareils.

### Confirmation à l'utilisateur

Comme pour toutes les autres applications intégrées, les données de ces deux applications (liens et catégories des jeux, miniatures, dossiers eBooks choisis, position de lecture) sont enregistrées dans le profil chiffré de l'utilisateur et suivent donc ses sauvegardes cloud habituelles : elles sont retrouvées telles quelles en se connectant depuis n'importe quel autre appareil.

Vérifié (Playwright) :
- Aucune erreur console sur les 3 pages principales.
- « Jeux en ligne » : ajout d'un jeu (lien, titre, catégorie) ; l'entrée est bien enregistrée dans `D.games` et retrouvée après déconnexion/reconnexion (profil chiffré).
- « Bibliothèque eBooks » : ouverture de la fenêtre, et message clair invitant à connecter un lecteur WebDAV lorsque aucun n'est disponible.
- Lecteurs EPUB/FB2/CBZ testés avec des fichiers construits pour l'occasion : titre, auteur, table des matières, couverture, images intégrées (`data:`), lien interne résolu vers le bon chapitre, lien externe conservé séparément, bande dessinée paginée correctement ; le cadre isolé du lecteur EPUB/FB2 porte bien `sandbox="allow-same-origin"` (sans `allow-scripts`), et un gestionnaire d'événement injecté volontairement dans le fichier de test n'apparaît jamais dans le rendu.
- Après rechargement de la page et reconnexion : les jeux, les dossiers eBooks et les réglages (`D.books.fsize`) sont bien retrouvés tels quels (persistance du profil chiffré confirmée).

## eBooks : page de couverture EPUB blanche corrigée, et trois nouveaux formats lus (HTML, HTMLZ, RTF) (20261206q)

**Signalement utilisateur** : « L'application eBooks n'arrive pas à lire le format epub. J'ai une page blanche. », avec capture d'écran montrant la fenêtre de lecture correctement ouverte (titre, auteur, « 1 / 21 », sélecteur de chapitre) mais une zone de texte entièrement blanche. L'utilisateur a ensuite transmis le fichier EPUB en cause (« De Pontoise à Stamboul » d'Edmond About, généré par l'Ebookmaker de Project Gutenberg) et demandé par ailleurs que l'application « accepte un maximum de formats d'ebooks ».

**Diagnostic** : testé directement avec le fichier réel de l'utilisateur, hors de l'application (page de test isolée chargeant `archive.js` + `ebooks.js`, lecture du vrai fichier `.epub` en mémoire). Le premier élément de la liste de lecture (`spine`) de ce fichier — donc la page affichée à l'ouverture, « 1 / 21 » — n'est pas un chapitre de texte mais la page de couverture : un fichier XHTML qui ne contient qu'un `<svg>` enveloppant une seule balise `<image xlink:href="…"/>` (pratique très répandue des générateurs d'EPUB, dont celui de Project Gutenberg). Or l'assainisseur de `bkRenderXhtml` (`ebooks.js`) ne connaissait que la balise HTML `<img>` ; la balise SVG `<image>` (espace de noms différent) n'étant ni dans sa liste blanche ni bloquée, le code descendait dans ses enfants (qui n'existent pas) et ne produisait donc strictement rien : page blanche, sans erreur, puisque le fichier est par ailleurs parfaitement valide.

**Correctif** : `bkRenderXhtml` reconnaît désormais spécifiquement `<image>` en espace de noms SVG (`http://www.w3.org/2000/svg`), lit son attribut `xlink:href` (ou `href`), retrouve le fichier correspondant dans l'archive EPUB et l'intègre comme une image `<img src="data:…">` normale — exactement le même traitement que pour un `<img>` HTML classique. Revérifié avec le fichier exact de l'utilisateur : la page de couverture affiche maintenant correctement l'image (auparavant : 24 caractères de texte, essentiellement vide ; désormais : image intégrée correctement affichée).

**Formats supplémentaires** (suite à la demande « un maximum de formats ») :
- **HTML** (`.html`/`.htm`, fichier seul) : nouveau lecteur minimal (`bkHtmlParse`/`bkHtmlBook`), réutilisant tel quel l'assainisseur/rendu `bkRenderXhtml` existant (titre extrait de la balise `<title>` à défaut du nom de fichier) ; pas de dossier d'images séparé pris en charge pour ce format (fichier unique).
- **HTMLZ** (`.htmlz`, format d'export « ebook HTML » de Calibre : une archive ZIP contenant `index.html`, ses images et un `metadata.opf` facultatif) : nouveau lecteur (`bkHtmlzParse`/`bkHtmlzBook`), qui réutilise également `bkRenderXhtml` (images internes donc correctement résolues, comme pour l'EPUB) ; titre/auteur lus dans `metadata.opf` si présent, sinon dans la balise `<title>` du HTML. `archive.js` a dû être complété (sa détection de format par extension ne reconnaissait pas `.htmlz` comme une archive ZIP) — changement additif, sans effet sur les formats déjà reconnus (ZIP, CBZ, EPUB, DOCX…).
- **RTF** (`.rtf`) : délégué tel quel à `docWin()` (lecteur de documents déjà existant, qui sait déjà importer un RTF dans l'éditeur de texte) — aucun nouveau code de lecture, à l'identique de ce qui existait déjà pour le PDF et le texte brut.
- Le sélecteur de format de la bibliothèque et l'étiquette affichée sur chaque vignette tiennent compte des nouveaux formats ; `.htm` et `.html` sont traités comme un seul format (« HTML ») dans le filtre, bien que ce soient deux extensions distinctes.
- Formats **toujours non pris en charge**, et annoncés comme tels (description de l'application, en-tête du fichier) : les formats Kindle propriétaires (MOBI, AZW, AZW3) et les bandes dessinées RAR (CBR), qui demanderaient chacun une bibliothèque de décodage/décompression conséquente et non présente ici ; mieux vaut l'annoncer clairement que de risquer un rendu silencieusement incorrect.

Vérifié (Playwright) :
- Rejoué avec le fichier EPUB exact fourni par l'utilisateur : page de couverture désormais affichée (image intégrée), les chapitres suivants inchangés (déjà correctement affichés avant ce correctif).
- Nouveaux lecteurs HTML et HTMLZ testés avec des fichiers construits pour l'occasion (y compris accents, image intégrée pour le HTMLZ, lien externe) : titre/auteur, texte et image correctement rendus.
- `node --check` sur `ebooks.js`, `archive.js` et `app.js` : aucune erreur.
- Aucune erreur console sur les 3 pages principales après ce changement.

## eBooks : lecture progressive par plages HTTP (« morceau par morceau »), images désactivables, et marque-pages (20261206r)

Demandé par l'utilisateur : améliorer la vitesse de lecture des fichiers (cloud parfois lent) ; pour les très gros ebooks, afficher la première page tout de suite sans attendre le téléchargement complet du fichier ; pouvoir désactiver les images d'un ebook pour accélérer son chargement, via un bouton (choix explicite de l'utilisateur, pas une désactivation automatique silencieuse) ; et ajouter une fonction marque-page, pour tous les formats compatibles, avec un bouton pour aller directement à l'endroit marqué.

### Lecture progressive par plages HTTP (`ebooks.js`, nouvelle fonction `bzOpen`)

Jusqu'ici, ouvrir un EPUB, un CBZ ou un HTMLZ (tous trois des archives ZIP) obligeait à télécharger le fichier entier avant de pouvoir afficher quoi que ce soit — pénalisant sur un cloud lent pour un gros livre illustré. `bzOpen(entry)` lit maintenant une archive ZIP **par petits morceaux**, via des requêtes HTTP « Range » (plage d'octets), sans bibliothèque supplémentaire :
1. Récupère uniquement la toute fin du fichier (les 64 derniers Ko environ), qui contient la table des matières du ZIP (« fin de répertoire central ») ;
2. Si cette table centrale n'était pas entièrement comprise dans cette fin de fichier (très gros livre avec énormément de fichiers internes), une seconde requête « Range » va chercher uniquement cette table, toujours sans le reste du fichier ;
3. Pour chaque fichier interne nécessaire (le chapitre à afficher, son image…), une troisième requête « Range » ne récupère que les octets de ce fichier précis, puis les décompresse avec l'API native du navigateur (`DecompressionStream`), sans bibliothèque de décompression supplémentaire.

Un nouvel outil d'accès bas niveau, `FS.rangeReq` (`app.js`), envoie ces requêtes « Range » ; il n'est utilisé que par cette fonction, jamais par le reste de l'application (aucun risque pour les autres fonctionnalités). **Sécurité de repli, sans exception possible** : si la moindre étape échoue — serveur WebDAV qui ignore l'en-tête « Range », qui ne renvoie pas les informations attendues, fichier ZIP64 (très rare, non pris en charge par ce mode rapide), fichier corrompu, etc. — le code bascule automatiquement et silencieusement sur l'ancienne méthode (téléchargement complet du fichier), exactement comme avant ce changement. Aucune régression possible : au pire, un serveur qui ne gère pas les plages d'octets se comporte exactement comme avant.

Branché sur les trois formats concernés (`bkEpubParse`, `bkCbzParse`, `bkHtmlzParse`), chacun essayant `bzOpen` en premier puis se repliant sur l'ancienne méthode (`ARC.open` sur le fichier complet) en cas d'échec. **Bénéfice concret mesuré** (fichier de test de 10 Mo avec beaucoup de contenu avant le premier chapitre) : afficher la première page ne télécharge plus que 0,7 % du fichier environ, contre 100 % auparavant ; pour un très gros livre (plusieurs dizaines ou centaines de Mo), le gain de temps d'affichage de la première page est donc considérable. Les couvertures de la grille (CBZ notamment) bénéficient du même mécanisme : afficher la vignette d'un gros CBZ ne télécharge plus que sa première image, plus le petit bloc de table des matières du ZIP.

### Images désactivables (bouton dédié)

Nouveau bouton dans la barre du lecteur EPUB/FB2/HTML/HTMLZ (icône image) : désactive l'affichage des images du livre (gain de vitesse et de mémoire sur un livre très illustré), **à la demande explicite de l'utilisateur** — jamais automatique ni silencieux, conformément à sa demande. Réglage global (`D.books.imgOff`, dans le profil chiffré, donc partagé entre les appareils), appliqué à la couverture (y compris la balise SVG `<image>` des couvertures EPUB) et aux images du texte, pour l'EPUB/HTML/HTMLZ comme pour le FB2 (images encodées en base64 dans le fichier FB2 lui-même). Quand une image est désactivée, un petit encart cliquable (« 🖼 afficher l'image ») prend sa place ; cliquer dessus la charge et l'affiche à l'unité, sans avoir à réactiver le réglage général ni recharger le chapitre. Sans effet sur le lecteur CBZ (bande dessinée), où les pages sont elles-mêmes des images.

### Marque-pages (`D.books.bm`)

Deux nouveaux boutons dans la barre des lecteurs EPUB/FB2/HTML/HTMLZ et CBZ : « poser un marque-page ici » (icône étoile) et « aller au marque-page » (icône loupe, grisé tant qu'aucun marque-page n'existe pour ce livre). Le marque-page (chapitre ou page, et position de défilement pour les formats texte) est distinct de la reprise automatique de lecture déjà existante (`D.books.pos`) : il ne bouge que lorsque l'utilisateur clique sur « poser », et un clic sur « aller au marque-page » y ramène directement, quel que soit l'endroit du livre où l'on se trouve. Stocké par livre dans `D.books.bm`, dans le profil chiffré, donc retrouvé sur tous les appareils ; `mergeCloudData()` (sync.js) fusionne ce nouveau champ entre appareils comme les autres positions (le plus récent l'emporte, par livre). Explicitement hors périmètre pour cette fois : PDF, RTF et texte brut, délégués à `docWin()` (lecteur de documents partagé par de nombreuses autres fonctionnalités du site), qui n'a pas de mécanisme de marque-page et n'a pas été modifié ici pour limiter le risque sur ce composant largement réutilisé.

### Vitesse de lecture des clouds (vidéo, musique, autres fichiers)

Vérification faite : la lecture vidéo/audio depuis un cloud WebDAV passe déjà, depuis une version antérieure, par le `service worker` (`sw.js`) qui relaie les requêtes « Range » du lecteur `<video>`/`<audio>` directement vers le serveur WebDAV (avec relais si besoin) — c'est-à-dire que la lecture démarre déjà sans attendre le téléchargement complet du fichier, et permet déjà l'avance/le retour rapide sans tout retélécharger. Aucun changement n'était donc nécessaire ni souhaitable à cet endroit (composant du lecteur vidéo protégé). Le travail concret de cette version pour « accélérer la lecture d'un gros fichier » porte donc sur les ebooks (ci-dessus), qui ne bénéficiaient pas encore de ce principe.

### Modèle de données (`vault.js`, `sync.js`)

Nouveaux champs `D.books.bm` (marque-pages, 3 000 entrées maximum par profil, même discipline de validation que `D.books.pos`) et `D.books.imgOff` (préférence booléenne globale) ajoutés à `defUser()`/`normUser()`. `mergeCloudData()` étendue pour fusionner aussi `D.books.bm` entre appareils (le plus récent l'emporte, par livre) ; `D.books.imgOff` est une simple préférence qui suit la synchronisation habituelle du profil, sans entrée de fusion dédiée (comme `D.books.fsize` déjà existant).

Vérifié (Playwright, harnais de test isolé avec fichiers ZIP synthétiques de plusieurs Mo construits pour l'occasion, puis rejoué avec le fichier EPUB réel de l'utilisateur) :
- `bzOpen` ouvre correctement un EPUB/CBZ/HTMLZ « lourd » (dix Mo et plus, contenu volumineux placé volontairement avant le premier chapitre) en ne téléchargeant qu'une fraction du fichier (moins de 1 % dans le test EPUB) ; titre, auteur, table des matières, pages et images identiques à l'ancienne méthode.
- Repli automatique vérifié en simulant un serveur qui refuse les requêtes « Range » : les trois formats retombent correctement sur l'ancien téléchargement complet, avec un résultat identique.
- Rejoué avec le fichier EPUB réel de l'utilisateur (« De Pontoise à Stamboul ») : titre, auteur, 21 chapitres, table des matières et couverture (balise SVG `<image>`) toujours corrects via le nouveau chemin progressif.
- Bouton « désactiver les images » : la couverture et les images du texte sont bien remplacées par un encart cliquable quand il est activé, et aucune image n'est téléchargée tant qu'on ne clique pas dessus ; le chargement à la demande d'une image désactivée fonctionne correctement.
- Marque-pages : pose et lecture testées via les fonctions de données (`bkBmSet`/`bkBmGet`), avec les bonnes valeurs retrouvées.
- `node --check` sur `vault.js`, `sync.js`, `app.js` et `ebooks.js` : aucune erreur.
- Aucune erreur console sur les 3 pages principales après ce changement.

## Marque-pages dans le Lecteur de documents (PDF et autres formats) (20261206s)

Suite à la version précédente (20261206r), qui avait volontairement laissé le Lecteur de documents (`docs.js`, utilisé pour le PDF, Word, Excel, PowerPoint, OpenDocument, texte et RTF — à la fois en application autonome « Lecteur de documents » et depuis l'explorateur de fichiers ou la Bibliothèque eBooks) de côté par prudence : l'utilisateur a signalé l'absence du marque-page pour le PDF. Ajouté dans cette version, avec les mêmes deux boutons que pour les eBooks (« poser un marque-page ici », icône étoile, et « aller au marque-page », icône loupe) dans la barre du lecteur :
- Pour un **PDF**, le marque-page retient le numéro de page (`ctl.current()`/`ctl.goto()`, déjà utilisés par le champ de numéro de page existant) ;
- Pour les **autres formats** affichés dans ce lecteur (Word, Excel, PowerPoint, OpenDocument, texte, RTF), qui n'ont pas de pagination, le marque-page retient une position de défilement (fraction de la hauteur totale), de la même façon que pour les formats texte des eBooks.

**Clé de retrouvaille** : comme pour les eBooks, le marque-page est associé au fichier cloud précis (connexion + chemin WebDAV). Un fichier ouvert « depuis cet appareil » ou glissé-déposé n'a pas de chemin cloud stable auquel l'associer durablement : dans ce cas, les deux boutons sont simplement désactivés (grisés), plutôt que de créer un marque-page qui ne pourrait de toute façon jamais être retrouvé après la fermeture du document.

**Nouveau champ de données**, distinct de `D.books.bm` (qui reste réservé aux eBooks) car le Lecteur de documents est un composant généraliste, partagé par bien d'autres fonctionnalités du site (il ouvre n'importe quel PDF/Office depuis n'importe quel cloud, pas seulement des ebooks) — et le nom `D.docs` était déjà pris par une fonctionnalité sans rapport (« Mes documents », des notes texte gardées dans le profil, `app.js`). Nouveau champ : `D.docview.bm` (`defUser()`/`normUser()` dans `vault.js`, même discipline de validation que `D.books.bm` : 3 000 entrées maximum, clés de 120 caractères maximum). `mergeCloudData()` (`sync.js`) fusionne ce nouveau champ entre appareils, le plus récent l'emportant par fichier, exactement comme pour les eBooks.

Vérifié (Playwright, avec un vrai PDF de test à plusieurs pages, moteur PDF.js réel) :
- Les boutons marque-page apparaissent bien dans la barre du Lecteur de documents, désactivés tant qu'aucun fichier cloud n'est ouvert.
- Pour un fichier cloud : poser un marque-page sur la page 3 puis revenir à la page 1, cliquer sur « aller au marque-page » ramène bien exactement à la page 3.
- Pour un fichier ouvert « depuis cet appareil » (sans chemin cloud) : les deux boutons sont bien désactivés automatiquement.
- `node --check` sur `vault.js`, `sync.js` et `docs.js` : aucune erreur.
- Aucune erreur console sur les 3 pages principales après ce changement.

## Suppression d'un marque-page (eBooks et Lecteur de documents) (20261206t)

Demandé par l'utilisateur, qui ne trouvait pas comment retirer un marque-page posé par erreur ou devenu inutile : jusqu'ici, un marque-page ne pouvait qu'être remplacé (en en posant un nouveau au même endroit) ou disparaître avec le temps via la limite de 3 000 entrées — aucun moyen direct de le supprimer.

Ajout d'un troisième bouton (icône corbeille, « Supprimer le marque-page »), à côté des boutons « poser » et « aller au marque-page » déjà existants, dans les quatre lecteurs concernés : EPUB/FB2/HTML/HTMLZ et CBZ (`bkReaderWin`/`bkComicWin`, `ebooks.js`), et le Lecteur de documents PDF/Office/texte (`docWin`, `docs.js`). Grisé tant qu'aucun marque-page n'existe pour le livre ou le fichier ouvert, comme le bouton « aller au marque-page » ; un clic supprime le marque-page du profil chiffré (`D.books.bm` ou `D.docview.bm` selon le lecteur) et les deux boutons se grisent aussitôt. Nouvelles fonctions `bkBmDel(key)` (`ebooks.js`) et `dvBmDel(key)` (`docs.js`), simples miroirs en suppression des fonctions `bkBmSet`/`dvBmSet` déjà existantes ; la suppression se propage ensuite normalement sur les autres appareils via la synchronisation habituelle du profil (rien à ajouter à `mergeCloudData()` : une clé absente d'un profil plus récent est déjà, par construction, une clé qui ne sera pas recréée par la fusion additive existante — sauf si l'autre appareil n'a pas encore vu la suppression et la renvoie ; limite mineure et sans conséquence pratique, cohérente avec le fonctionnement déjà existant de la position de lecture).

Vérifié (Playwright) :
- eBooks (fonctions de données) : poser un marque-page puis le supprimer avec `bkBmDel` le fait bien disparaître (`bkBmGet` renvoie `null` ensuite).
- Lecteur de documents (intégration réelle avec un PDF de test, moteur PDF.js réel) : marque-page posé sur la page 3 → les boutons « aller au marque-page » et « supprimer » sont actifs → clic sur « supprimer » → les deux boutons redeviennent grisés et le marque-page a bien disparu des données.
- `node --check` sur `ebooks.js` et `docs.js` : aucune erreur.
- Aucune erreur console sur les 3 pages principales après ce changement.

## Marque-pages : un seul bouton avec mini-menu, et plusieurs marque-pages par livre/fichier (20261206u)

Demandé par l'utilisateur : regrouper les trois boutons (poser / aller au / supprimer) en un seul bouton ouvrant un petit menu listant le ou les marque-pages déjà enregistrés, avec un bouton « supprimer » juste à côté de chaque marque-page dans ce menu. Cela impliquait aussi de permettre plusieurs marque-pages par livre ou par fichier, et non plus un seul (la formulation « le ou les marque-pages » le demandait explicitement).

**Modèle de données.** `D.books.bm[clef]` et `D.docview.bm[clef]` passent d'un objet unique `{a,b,t,lbl}` à un **tableau** d'entrées `{id,a,b,t,lbl}` (`id` = identifiant unique via `uid()`, déjà utilisé ailleurs dans le profil). Compatibilité ascendante assurée dans `vault.js` par la nouvelle fonction `normBmList(v)`, appelée par `normUser()` pour les deux namespaces (`books.bm` et `docview.bm`) : elle accepte aussi bien l'ancien format (un seul objet, repris tel quel comme unique entrée d'une liste à un élément) que le nouveau (un tableau), valide chaque entrée (`a` entier ≥ 0, `b` entre 0 et 1, `t` fini, `lbl` ≤ 200 caractères, `id` généré via `uid()` si absent ou invalide), et plafonne chaque liste à 50 marque-pages. Les profils déjà enregistrés avec les versions précédentes (marque-page unique par livre) sont donc migrés automatiquement et sans perte dès le prochain chargement.

**Interface.** Dans les lecteurs eBooks (`bkReaderWin` pour EPUB/FB2/HTML/HTMLZ, `bkComicWin` pour CBZ, `ebooks.js`) et dans le Lecteur de documents (`docWin`, `docs.js`), les trois boutons sont remplacés par un bouton unique « Marque-pages » (icône étoile) qui ouvre un petit menu : une ligne « Poser un marque-page ici » en haut, puis la liste des marque-pages déjà posés pour ce livre/fichier (triés par position), chacun avec son libellé cliquable pour y aller directement et un bouton corbeille juste à côté pour le supprimer sans fermer le menu. Le menu se ferme sur un clic en dehors ou sur Échap, comme les autres menus de l'application. Nouvelle fonction générique `bmMenu(anchor, getList, addLabel, onAdd, onJump, onDel)` dans `ebooks.js`, réutilisée telle quelle par `docs.js` (pas de dépendance propre aux eBooks dans cette fonction). Nouvelles fonctions de données : `bkBmList`/`bkBmAdd`/`bkBmRemove` (`ebooks.js`) et `dvBmList`/`dvBmAdd`/`dvBmRemove` (`docs.js`), qui remplacent les anciennes `bkBmGet`/`bkBmSet`/`bkBmDel` et `dvBmGet`/`dvBmSet`/`dvBmDel`.

**Synchronisation.** `mergeCloudData()` (`sync.js`) utilise désormais une nouvelle fonction `mergeBmMap(local, remote, maxKeys)` : fusion par union des identifiants (un marque-page connu d'un seul appareil est conservé, aucun n'est jamais supprimé par la fusion), avec un plafond de 50 marque-pages par livre/fichier (les plus anciens sont alors écartés) et de 3 000 livres/fichiers au total, au lieu de l'ancienne logique « le plus récent remplace tout » qui ne convenait plus à une liste. Limite connue, déjà présente avant ce changement et volontairement conservée (fusion additive simple) : un marque-page supprimé sur un appareil peut réapparaître si un autre appareil le resynchronise avant d'avoir vu la suppression.

Vérifié :
- `normBmList` (test Node isolé) : migration de l'ancien format (objet unique → liste à un élément avec `id` généré), acceptation du nouveau format, génération d'un `id` propre quand il est absent/invalide (un bug de validation d'`id` manquant — mauvais usage d'une expression régulière sur `undefined` — a été détecté et corrigé à cette occasion), plafond de 50 entrées, nettoyage des valeurs hors bornes.
- `ebooks.js` (Playwright, fonctions de données) : ajout de plusieurs marque-pages, suppression ciblée d'un seul d'entre eux (les autres restent), plafond de 50 par livre.
- `ebooks.js` (Playwright, UI du menu `bmMenu`) : ouverture, ajout d'une ligne, clic sur une ligne (va au marque-page et ferme le menu), suppression d'une ligne précise (le menu reste ouvert et se met à jour), fermeture par clic extérieur et par Échap.
- `node --check` sur `vault.js`, `sync.js`, `docs.js`, `ebooks.js` : aucune erreur.
- Aucune erreur console sur les 3 pages principales après ce changement.

## Icône du bouton « Marque-pages » (20261206v)

Demandé par l'utilisateur : l'icône étoile du bouton unique « Marque-pages » (ajouté en 20261206u) ne correspondait pas visuellement à la fonction. Remplacée par une icône de marque-page classique (ruban rectangulaire échancré en V, comme un signet de livre), nouvelle entrée `bookmark` dans le jeu d'icônes `IC` (`app.js`), utilisée à la place de `star` sur ce bouton dans les trois lecteurs concernés (`bkReaderWin`/`bkComicWin` de `ebooks.js`, `docWin` de `docs.js`). Purement visuel : aucun changement de comportement ni de données.

Vérifié : `node --check` sur `app.js`, `ebooks.js`, `docs.js` ; aucune erreur console sur les 3 pages principales.

## Libellés des marque-pages : « Page *n* » quand il y a une pagination (20261206w)

Signalé par l'utilisateur (avec capture d'écran) : dans le Lecteur de documents, plusieurs marque-pages posés sur le même fichier affichaient tous le même libellé (le nom du fichier, inchangé d'un marque-page à l'autre), rendant impossible de les distinguer dans le menu. Même défaut latent côté eBooks pour un HTML/HTMLZ (livre à un seul « chapitre », donc `chapterLabel()` toujours identique).

Les libellés automatiques générés lors de la pose d'un marque-page (poser un nouveau marque-page = le seul moment où le libellé est choisi, aucune saisie manuelle n'existe) sont désormais, à la demande de l'utilisateur, simplement « Page *n* » (le numéro de la page où se trouve le marque-page) partout où une pagination réelle existe :
- Lecteur de documents, pour un PDF (`docWin`, `docs.js`) : « Page *p* ».
- eBooks CBZ (`bkComicWin`, `ebooks.js`) : « Page *p* ».

Là où il n'existe pas de numéro de page réel, un repli reste nécessaire pour éviter que deux marque-pages du même livre/fichier partagent le même libellé :
- Lecteur de documents, pour un fichier sans pagination (Word, Excel, texte…) : « Marque *n* » (numéroté selon le nombre de marque-pages déjà posés pour ce fichier).
- eBooks EPUB/FB2/HTML/HTMLZ (`bkReaderWin`, `ebooks.js`), à pagination variable selon l'affichage : « Marque *n* — *titre du chapitre* ».

Les marque-pages déjà posés avec les versions précédentes gardent leur ancien libellé : seuls les nouveaux marque-pages posés à partir de cette version utilisent ce nouveau schéma.

Vérifié : `node --check` sur `ebooks.js` et `docs.js` ; aucune erreur console sur les 3 pages principales.
