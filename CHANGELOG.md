# Historique des versions

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Numérotation
[SemVer](https://semver.org/lang/fr/).

## [Non publié]

## [1.5.2] — 2026-12-23

### Modifié
- **Mise à jour du système** : l'ordinateur redémarre complètement à la fin, au lieu de relancer seulement l'interface.
  Si tout était déjà à jour, il ne redémarre pas.

## [1.2.5-beta] — 2026-12-23

### Corrigé
- **Navigateur** : après une mise à jour par Internet (Paramètres › Système), le moteur de recherche manquait et toutes les
  recherches échouaient. Il s'installe maintenant tout seul, avec un message pendant l'installation.

## [1.2.4-beta] — 2026-12-23

### Modifié
- **Navigateur** refait : accueil avec grande barre de recherche et recherches récentes, résultats en cartes Chablais OS
  (plus jamais la page d'un moteur), encadré Wikipédia, pages d'accueil des sites en cartes, liens suivis sur place.
- **Recherche web** : moteur SearXNG intégré à Chablais OS, sans compte ni clé, démarré seulement quand le Navigateur
  sert (environ 100 Mo). Clé Tavily gratuite en secours facultatif (Paramètres › Lecture). Ecosia est retiré.

### Corrigé
- **Applications** : la première rangée n'est plus coupée en haut quand elle est sélectionnée (TV…).
- **TV** : les logos hauts (arte, Berbere TV…) ne débordent plus de leur carte.
- **Clavier à l'écran** : le contour orange des suggestions n'est plus coupé, et les suggestions trop longues défilent.

## [1.2.3-beta] — 2026-12-23

### Modifié
- **Menu de démarrage de la clé USB** : plus de démarrage automatique, le menu attend votre choix.
- **Navigateur** : les résultats de recherche s'affichent toujours dans l'application, plus en page web plein écran
  (quand DuckDuckGo refuse la recherche intégrée, sa page est affichée sous la barre de recherche ; Ecosia en secours).
- **Paramètres › Accueil** : les applications se règlent comme les widgets (Affiché / Masqué, monter, descendre), à la
  place du glisser-déposer.

### Corrigé
- **iMac et autres ordinateurs en EFI 32 bits** : l'écran restait parfois noir au démarrage avec plus de 2 Go de
  mémoire (option du noyau `nokaslr`, sur la clé et sur le système installé).
- **Clé USB** : l'ISO démarre aussi sur les PC en mode BIOS (secteur de démarrage et table de partitions manquants).

## [1.2.2-beta] — 2026-12-23

### Ajouté
- **Paramètres › Son** : choix de la sortie (haut-parleurs, casque, HDMI, USB…), équilibre gauche-droite, chaque
  haut-parleur activé ou désactivé séparément, son d'essai de chaque côté.
- **Paramètres › Accueil** : applications à ranger par glisser-déposer (ou à la télécommande : OK, flèches, OK), avec
  un bouton « Ordre d'origine ». Remplace les applications épinglées ; l'ordre déjà choisi est gardé.
- **YouTube** : langue du son au choix dans le lecteur pour les vidéos doublées (bouton « Audio »).
- **Paramètres › Affichage › Sous-titres** : affichage automatique et langue, taille, couleur, fond, avec un aperçu.
- **20 Minutes** : nouvelle application (rubriques, articles en mode lecture), reliée au widget de l'accueil.
- **RTP Play** : sous-titres portugais dans le lecteur pour les épisodes qui en ont.

### Modifié
- Nouveaux logos de YouTube, de Netflix, de RTS, de RTP Play, de Sunrise TV et de Disney+ sur l'accueil.
- **YouTube** : titres en français quand la chaîne les a traduits.
- Le bouton « Sous-titres » du lecteur n'apparaît que s'il y en a.

### Corrigé
- **Navigateur** : la recherche ne donnait rien dans l'OS (DuckDuckGo refuse les requêtes du serveur). Les résultats
  s'ouvrent alors dans le navigateur plein écran, avec un bouton « Résultats web » au retour.
- Le contour orange n'est plus coupé sur les côtés dans les listes de choix (Résolution, Effets visuels…).
- Play RTS, RTP Play et YouTube : le haut de la tuile sélectionnée n'est plus coupé.
- Widgets de l'accueil : contour de sélection orange, sans le vert qui s'y ajoutait, et de la même épaisseur partout.
- **Sous-titres** : plus de texte décalé ou affiché en double sur YouTube, toujours au-dessus de la barre de commandes,
  présents aussi en 1080p sur Play RTS ; un message prévient quand YouTube refuse une traduction automatique.
- **YouTube** : « Lecture impossible » au lancement (flux refusés les premières secondes) et vidéo doublée lue dans une
  langue au hasard au lieu de l'originale.
- **RTP Play** : le lecteur essayait un vieux programme de démonstration au lieu de l'épisode ; les épisodes chiffrés sont
  maintenant annoncés comme tels, avec RTP Play dans Chrome.

### Retiré
- **Installateur** : choix de la langue, qui n'avait pas d'effet sur l'interface (en français uniquement pour l'instant).
- Effets visuels « Complets » : restent Automatiques, Équilibrés et Économie.

## [1.2.1-beta] — 2026-12-23

Version d'essai de la mise à jour sans clé USB : aucun autre changement.

## [1.2.0-beta] — 2026-12-23

### Ajouté
- **Mettre à jour le système** (Paramètres › Système) : logiciels Debian et dernière version publiée de Chablais OS,
  avec retour automatique à l'ancienne version si la nouvelle ne démarre pas.

### Modifié
- **mpv retiré** de l'ISO : toute la vidéo passe par le lecteur intégré, à la qualité choisie dans
  Paramètres › Lecture (360p à 1440p). Les réglages « Lecteur vidéo » et « Haute qualité du lecteur
  intégré » disparaissent ; un format non pris en charge affiche un message.
- Recopie AirPlay : code au hasard par appareil, demandé une seule fois ; le cadre ne recouvre plus le titre.
- Menu de démarrage GRUB aux couleurs du projet ; assistant d'installation : connexion obligatoire, marges.

## [1.0.0-stable] — 2026-12-21

Première version publique.

### Système
- ISO Debian 12 hybride BIOS / EFI x64 / **EFI ia32** pour l'iMac mid-2007, construite avec live-build dans
  Docker (≈ 12 min avec les outils en cache), Google Chrome intégré en option (`-Chrome`).
- Démarrage direct sur l'interface (Xorg sans gestionnaire de fenêtres, Chromium en kiosque), écran de
  démarrage Plymouth et menu GRUB aux couleurs de Chablais.
- Assistant d'installation piloté à la télécommande (langue, Wi-Fi, nom, disque), **mise à jour sans
  effacement**, GRUB EFI 32 bits, option rEFInd.
- Veille prolongée (hibernation) et économiseur d'écran.
- Touches multimédia et Apple Remote infrarouge, clavier Mac et PC, clavier virtuel suisse romand.

### Applications
- **YouTube** natif : accueil par thèmes, recherche, chaînes, abonnements et historique sans compte, reprise,
  sous-titres, vitesse ; lecteur intégré ou mpv, qualité de 360p à 1440p.
- **Play RTS** et **RTP Play** natifs ; **Sunrise TV, Netflix, Disney+, Spotify** dans Google Chrome,
  ouverture en ≈ 0,1 s.
- **Médias** (musique, vidéos, photos, fichiers, clés USB), **Radio** avec **Podcasts**, **TV** IPTV.
- **Téléphone** : recopie AirPlay (UxPlay 1.71.1) dans un cadre ou en plein écran, envoi de photos, vidéos
  et liens, télécommande sur le téléphone appairée par QR code.
- **Jeux** : Serpent, Blocs, Memory, Solitaire. **Météo**, **Horloge**, **Navigateur**, **Paramètres**,
  **Infos système**.
- Accueil avec widgets RTS, RTP, Sport et 20 minutes ; cinq fonds d'écran ; trois niveaux d'effets
  (Économie choisi automatiquement sur l'iMac).

### Sécurité
- Code d'accès à 4 chiffres pour les téléphones et la recopie AirPlay, jetons révocables.
- Protection contre les requêtes d'autres sites (Origin) et le DNS rebinding.
- SSH désactivé, `sudo` limité, gestionnaire de mots de passe de Chrome désactivé.

[1.0.0-stable]: ../../releases/tag/v1.0.0-stable
