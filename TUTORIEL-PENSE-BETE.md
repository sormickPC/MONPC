# Pense-Bête : mini-tutoriel (5 minutes)

Pense-Bête est le carnet de notes et de tâches de sormick Cloud : calendrier, dossiers, éditeur riche, pièces jointes, rappels. **Tout est chiffré dans votre navigateur avant d'être envoyé sur VOS lecteurs WebDAV** : personne d'autre (ni l'hébergeur du site) ne peut lire vos notes.

Il s'ouvre de deux façons :
- depuis le bureau (application **Pense-Bête**) ;
- seul, comme une application indépendante : `https://VOTRE-NOM.github.io/sormick-cloud/Pense-Bete/` (installable sur téléphone, tablette ou PC : menu du navigateur → « Installer l'application »).

## 1. Premier démarrage (3 étapes)

1. **Ajoutez 1 ou 2 lecteurs WebDAV.** Pour chacun : un nom, l'adresse `https://…`, l'utilisateur et un **mot de passe d'application** (pas votre mot de passe principal si votre fournisseur en propose un). Avec 2 lecteurs, vos notes sont copiées sur les deux : si l'un tombe en panne, l'autre prend le relais et le premier se remet à jour tout seul à son retour.
   - Déjà configurés dans le bureau ? Dans Pense-Bête du bureau, ouvrez **Réglages → Autres appareils**. Trois façons de relier un autre appareil, sans rien ressaisir :
     - **Enregistrer un fichier de liaison (.PB)** : un petit fichier qui ne s'ouvre dans aucun éditeur de texte. Sur l'autre appareil, ouvrez `/Pense-Bete/` → « Retrouver mon Pense-Bête » → **Charger un fichier .PB**. Le fichier est lu sans jamais afficher son contenu.
     - **Copier un code de liaison** (`PB1.…`) : du texte à coller sur l'autre appareil.
     - **Ouvrir Pense-Bête hors du bureau** : un bouton / lien qui ouvre le Pense-Bête autonome dans son propre onglet.
2. **Choisissez le dossier** où seront rangées les données chiffrées (bouton « Choisir un dossier sur le lecteur… ») : un dossier ou un sous-dossier, sur chaque lecteur.
3. **Créez votre mot de passe Pense-Bête** (distinct de celui du bureau) et, si votre appareil le permet, une **clé d'accès** (empreinte, visage, clé de sécurité) pour vous reconnecter d'un geste. **Notez la clé de récupération** affichée à la fin : sans elle ni mot de passe, rien ne peut être récupéré.

## 2. Comment fonctionne le code de liaison / fichier .PB

- Il contient ce dont le nouvel appareil a besoin : vos lecteurs WebDAV (adresse, utilisateur, mot de passe), le relais (adresse + jeton) et le dossier du coffre. Il ne contient **ni** votre mot de passe Pense-Bête **ni** vos notes.
- Il est **chiffré** (AES-GCM, clé dérivée d'une phrase secrète par PBKDF2). Le fichier `.PB` est dans un format binaire, illisible dans un bloc-notes ; la phrase secrète est demandée au chargement (ou un mot de passe de fichier facultatif).
- Au chargement, le contenu est utilisé en interne et **jamais affiché** : aucun code à copier ni à lire. Il faut ensuite votre mot de passe Pense-Bête pour ouvrir le coffre.
- Sans mot de passe de fichier, un `.PB` est illisible à l'œil mais **pas secret** (il porte une clé intégrée) : traitez-le comme une clé, ne le laissez pas traîner et supprimez-le après usage. Ajoutez un mot de passe de fichier pour une vraie protection.

## 3. « Accès au serveur » : direct, relais ou automatique

Dans la fiche de chaque lecteur, le réglage **Accès au serveur** permet de mélanger les deux mondes :

- **Automatique** (par défaut) : essai direct, puis passage par le relais si le serveur refuse les navigateurs (erreur CORS).
- **Direct, sans relais** : pour un serveur qui accepte les navigateurs, par exemple **votre propre rclone** ou Nextcloud bien configuré. Rien ne passe par un tiers, et en cas de panne le lecteur n'est jamais redirigé vers le relais.
- **Toujours via le relais** : pour un fournisseur qui refuse les navigateurs. Il faut un relais Cloudflare (voir le guide principal) : adresse et jeton dans Réglages → Relais.

Le relais ne peut atteindre que des adresses https publiques (pas un serveur sur votre réseau local). Il voit vos identifiants WebDAV pendant qu'il transmet les requêtes, mais vos fichiers sont déjà chiffrés avant d'arriver chez lui.

## 4. Les deux nuages (état des lecteurs)

En haut, **un nuage par lecteur** : A (nuage plein, pastille ronde) et B (nuage creux, pastille carrée).

- **Vert** : tout est enregistré sur ce lecteur.
- **Orange** (icône qui tourne) : enregistrement ou synchronisation en cours (il passe à l'orange dès que vous tapez).
- **Rouge** (icône d'alerte) : problème avec ce lecteur. Touchez le nuage pour lire le message. Vos données restent chiffrées sur l'appareil et partent dès que le lecteur revient.

Le bureau affiche le même état pour **tous** ses lecteurs WebDAV connectés, en haut à droite de l'écran.

## 5. Au quotidien

- **Nouveau** (bouton jaune +) : note, tâche, dossier, ou « Depuis un modèle ». Clic droit (ou appui long) sur un élément pour toutes les actions.
- **Calendrier** : cliquez un jour pour voir ses notes et tâches ; « Aujourd'hui » rassemble tout ce qui vous attend (la liste défile).
- **Recherche** (touche `/`) : mots, « expression exacte », `-mot` pour exclure. Le bouton calendrier à côté filtre par **jour, semaine, mois, année** ou entre deux dates, selon la date de modification, de création ou le jour de la note / l'échéance de la tâche. Saisie rapide : `réunion date:2026-11`.
- **Éditeur** : images, tableaux (collez depuis Excel ou Word), code dans de nombreux langages, diagrammes, dessin, encadrés, sections repliables, colonnes, table des matières, notes de bas de page, liens entre notes (`[[`), site intégré, dictée vocale, mode Markdown. **Autres écritures** : boutons droite-à-gauche (arabe, hébreu, persan) et gauche-à-droite ; chinois, japonais, coréen, hindi et autres méthodes de saisie fonctionnent.
- **Calculs comme Excel (pour débutants)** : le bouton **🧮 Calcul** de la barre d'outils ouvre un assistant. Une **barre de recherche** liste toutes les actions (Additionner, Soustraire, Multiplier, Diviser, Pourcentage, Total, Moyenne, Compter si…) et toutes les fonctions (SOMME, NB.SI, SI…). Cliquez sur l'une : un **encadré** explique très simplement à quoi elle sert, comment l'écrire, donne un exemple chiffré (`=5/2`, `=SOMME(A1:A10)`, `=NB.SI(A1:A20;"Payé")`) et « en clair » ce qui se passe. Hors d'un tableau, c'est une calculatrice ; dans un tableau, remplissez les cases (ou cliquez les cellules) et le résultat s'affiche avant d'appliquer. Une erreur est expliquée en français simple. Vous pouvez aussi taper `=…` directement dans une cellule (noms de fonctions français ou anglais).
- **Copier pour une autre application** (menu clic droit) : texte, images et tableaux sont conservés quand vous collez dans Word, un e-mail, etc.
- **Exporter** (bouton + → Exporter) : vous **cochez exactement les notes et tâches** voulues, et les formats (Word, PDF via l'impression, HTML, texte, Markdown…), plus des tableaux Excel (.csv) et un **calendrier .ics à importer dans Outlook, Google Agenda ou Calendrier Apple**. Attention : un export n'est plus chiffré, gardez-le en lieu sûr.

## 6. Protéger et nettoyer

- **Dossiers verrouillés = dossiers masqués** (clic droit sur un dossier → *Verrouiller ce dossier*, ou Réglages → Dossiers verrouillés) : le dossier devient **invisible** (liste, recherche, calendrier) mais Pense-Bête et le bureau continuent de l'utiliser normalement (synchronisation, sauvegardes, rappels). Pour le revoir : bouton **Afficher les dossiers masqués** et mot de passe ; ils se masquent de nouveau après 10 minutes (ou avec le bouton **Masquer de nouveau**). C'est un masquage dans l'application (vos données sont de toute façon chiffrées ; un autre logiciel WebDAV voit le dossier). « Retirer le verrou » (définitif) est une action distincte.
- **Connexion** : sur un appareil de confiance, mot de passe **ou clé d'accès** suffisent, sans « Retrouver mon Pense-Bête » : un nouvel onglet, un rechargement ou la page autonome `/Pense-Bete/` affichent directement l'écran de connexion (mot de passe ou clé d'accès) dès que l'appareil connaît déjà votre Pense-Bête. Si aucune clé n'existe, saisissez votre mot de passe puis le bouton sous le champ en crée une. Le bouton **Ouvrir Pense-Bête autonome** (à côté de « Créer mon Pense-Bête » dans la fenêtre du bureau) ouvre la page `/Pense-Bete/`.
- **Verrouillage automatique** : Pense-Bête ne se verrouille qu'après le temps d'inactivité réglé dans les Réglages, jamais pendant que vous l'utilisez.
- **Appareil de confiance** (Réglages → Traces sur cet appareil) : l'appareil garde une copie chiffrée de vos données et lecteurs ; votre mot de passe ou clé d'accès suffit. À réserver à un appareil à vous seul ; changer l'option retire la confiance et efface la copie locale.
- **Zone rouge** (Réglages) : effacer tout votre Pense-Bête (lecteurs + cet appareil). Elle demande votre mot de passe **et** le code de liaison (ou fichier .PB) **et** de taper « EFFACER ». Irréversible.

## 7. À savoir (honnêtement)

- Mot de passe oublié **et** clé de récupération perdue = données définitivement illisibles. C'est le prix du chiffrement de bout en bout.
- Un lecteur voit le nombre de fichiers, leur taille, leurs dates et le chemin du dossier choisi, mais jamais les titres ni le contenu.
- Les rappels ne sonnent que si l'application est ouverte.
- La dictée vocale envoie la voix au fournisseur de votre navigateur ; vos notes, elles, restent chiffrées.
- Les clés d'accès demandent un navigateur et un appareil compatibles (extension « PRF »). Sinon, le mot de passe fonctionne toujours.
- L'application ne peut pas effacer l'historique ni le cache de votre navigateur : sur un ordinateur partagé, utilisez « Verrouiller » et une session privée.
- Le calendrier est local (années 1900 à 2200) : il n'y a pas d'abonnement à des calendriers externes.
- Formules : la première ligne du tableau compte comme ligne 1 ; les cellules fusionnées ne sont qu'approximées.

## 8. Profils du bureau : même principe

Pour déplacer vos **profils du bureau** (comptes, avec leurs lecteurs, relais et jetons) vers un autre appareil : *Mon compte → Exporter tous mes profils*.

- Vous obtenez un **fichier `.SPR`** (binaire, illisible dans un bloc-notes) et un **code `PR1.…`** avec bouton Copier.
- Sur l'autre appareil, à l'écran de connexion : **Importer un profil** (fichier `.SPR`, chargé sans afficher son contenu) ou **Importer un code de profils**.
- Trois protections : chaque profil reste chiffré par son mot de passe ; l'ensemble est chiffré par le **mot de passe d'export** (demandé à l'import) ; le fichier peut avoir en plus un **mot de passe de fichier** (facultatif, recommandé).
- Sans mot de passe de fichier, le `.SPR` est illisible à l'œil mais **pas secret** : traitez-le comme une clé et supprimez-le après usage. Les anciens exports `.json` restent importables.

## 9. Changer de lecteur WebDAV : retrouver ses données

Vos notes sont chiffrées sur **votre** lecteur. Pour passer à un **nouveau lecteur** :
1. Copiez, avec votre logiciel habituel (explorateur du bureau, rclone, WinSCP…), le dossier de données **`PenseBete`** **et** le dossier **`Pieces-jointes`** (images et fichiers joints, à la racine du lecteur) vers le nouveau lecteur. Sans `Pieces-jointes`, les notes s'ouvrent mais les pièces jointes manquent.
2. Dans le bureau, ajoutez le nouveau lecteur WebDAV, puis dans Pense-Bête choisissez-le comme lecteur (Réglages → lecteurs, ou « Retrouver mon Pense-Bête » sur un appareil neuf).
3. Pense-Bête lit le dossier copié, demande votre mot de passe (ou clé d'accès) et **retrouve tout automatiquement**. Rien n'est ressaisi : la clé de chiffrement est dans le dossier lui-même, protégée par votre mot de passe.
Conservez l'ancien lecteur jusqu'à avoir vérifié que tout s'ouvre.
