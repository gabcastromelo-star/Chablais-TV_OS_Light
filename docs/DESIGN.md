# Chablais OS — design

## Vision
Un « OS TV »  : on allume, on tombe sur une interface claire,
vert/orange, pilotable à la télécommande (Apple Remote IR, clavier, souris ou téléphone).
Aucun environnement de bureau : le **shell HTML/CSS/JS rendu en plein écran EST l'interface**.

Cette page décrit la version **1.1.0-beta**.

## Identité visuelle
Clair, doux, vert et orange. Tout est défini par des variables CSS en tête de `shell/css/theme.css` :
une nouvelle app les utilise au lieu d'écrire ses propres couleurs.

### Couleurs
| Rôle | Variable | Valeur |
|---|---|---|
| Vert principal (clair → foncé) | `--green-ll`, `--green-l`, `--green`, `--green-d`, `--green-dd` | `#e9f8ef`, `#c6f0d8`, `#2fb36b`, `#1d9152`, `#136b3b` |
| Orange : focus et accents (clair → foncé) | `--orange-ll`, `--orange-l`, `--orange`, `--orange-d` | `#fff1e6`, `#ffd8bb`, `#ff8a3d`, `#ec6b1c` |
| Textes, du plus fort au plus discret | `--ink`, `--ink-2`, `--ink-3`, `--ink-4` | `#18261e`, `#44574b`, `#7b8c82`, `#a9b6ae` |
| Cartes | `--glass-a` → `--glass-b` | `#ffffff` → `#f5f9f4` |
| Danger | `--danger` | `#e5484d` |
| Dégradés | `--grad-green`, `--grad-orange`, `--grad-mix` | vert, orange, vert → orange |

### Formes, texte et mouvement
- **Police** : Inter (paquet `fonts-inter`), émojis Noto.
- **Échelle** : tout est en `rem`, calculé sur la largeur de l'écran (`100vw / 120`) : 16 px à 1920 de large,
  14 px à 1680. La mise en page est donc la même partout ; sur un écran 4:3, le calcul se fait sur la hauteur.
- **Arrondis** : `--r-sm` .7, `--r-md` 1.1, `--r-lg` 1.6, `--r-xl` 2.2 rem ; boutons et pastilles entièrement ronds.
- **Focus** : liseré blanc puis contour **orange**, toujours visible depuis le canapé. Halo et léger
  agrandissement en Équilibrés, contour seul en Économie.
- **Durées** : `--t-fast` .16 s, `--t-med` .28 s ; courbes `--ease` et `--ease-spring`.
- **Fonds d'écran** : Aurore (défaut), Prairie, Agrume, Lac, Brume. Ce sont des dégradés CSS, sans image.
- **Pointeur** : visible quand la souris bouge, masqué à la télécommande, au clavier et après 3 s.
- **Télécommande du téléphone** : mêmes couleurs par défaut, thème clair ou sombre et couleurs au choix.

## Architecture

```
┌────────── Ordinateur 64 bits (Debian 12 minimale, noyau 6.12, EFI ou BIOS) ────────┐
│ systemd ─┬─ chablais-server.service  (Python aiohttp, :8080, utilisateur chablais) │
│          │     ├─ /            → shell/   (l'interface TV)                         │
│          │     ├─ /remote      → remote/  (télécommande téléphone, PWA)            │
│          │     ├─ /ws          → WebSocket temps réel (shell ⇄ serveur ⇄ remotes)  │
│          │     └─ /api/*       → système (PipeWire, nmcli, xrandr, power),         │
│          │                       fichiers, YouTube, RTS, radio, IPTV, podcasts,    │
│          │                       météo, Chrome (CDP), lecture, AirPlay, install.   │
│          │     lance à la demande : Google Chrome · UxPlay · chablais-corner       │
│          ├─ chablais-kiosk.service  (xinit → Chromium --kiosk, sans WM ni bureau)  │
│          └─ chablais-firstboot (Google Chrome, micrologiciel Wi-Fi Broadcom)       │
└────────────────────────────────────────────────────────────────────────────────────┘
```

- `chablais-server.socket` ouvre le port 8080 dès le début du démarrage : l'interface se lance en même temps
  que le serveur, et sa première demande patiente au lieu d'échouer.
- `chablais-prelecture` relit d'un bloc, au démarrage, les fichiers utiles à l'accueil (disques lents).
- `chablais-session` relance Chromium si l'accueil ne s'affiche pas, puis passe en rendu logiciel si cela se répète.
- Mémoire : `zram` (mémoire compressée) et `earlyoom`, qui sacrifie d'abord le navigateur plutôt que de figer la TV.
- Le noyau vient de `bookworm-backports`, pour les cartes Wi-Fi récentes.

### Moteur de rendu : Chromium kiosk sur Xorg nu (choix justifié)
| Critère | Chromium (retenu) | WPE WebKit / cog |
|---|---|---|
| Paquet Debian 12 maintenu (sécurité) | oui, suivi de près | wpewebkit 2.38 figé |
| Perf JS / CSS (backdrop-filter, transforms) | excellente, GPU raster | correcte |
| Codecs (H.264/AAC/MP3/Opus/VP9) | ffmpeg intégré | GStreamer (paquets à ajouter) |
| Radeon HD 2600 (r600, Mesa) | GL OK avec `--ignore-gpu-blocklist` | OK |
| Mémoire (4 Go) | ~350–500 Mo, acceptable | ~200 Mo |
| Débogage | DevTools distant | limité |

Xorg nu (pas de gestionnaire de fenêtres) plutôt que cage/Wayland : l'empilement
Chromium + Chrome + UxPlay est simple sous X (le serveur place les fenêtres avec
`xdotool`), le pilote `radeon` + glamor est éprouvé et la télécommande Apple IR arrive
directement en touches. `cog --platform=drm` reste sélectionnable dans
`/etc/chablais/kiosk.conf` (`ENGINE=cog`) pour expérimenter.

### Performance sur Radeon HD 2600
- Cartes, menus et dialogues **opaques** (blanc, léger dégradé, liseré spéculaire) :
  lisibles sur n'importe quel fond et sans flou d'arrière-plan à calculer. Le flou
  (`backdrop-filter`) reste réservé, en effets Équilibrés, au voile derrière les dialogues
  et aux éléments `.blur` qui ne sont pas des cartes.
- **Effets** (Paramètres › Affichage et lecture) : Automatiques (défaut), Équilibrés,
  **Économie** (choisie automatiquement avec 2 cœurs ou moins, ou 4 Go de mémoire ou moins).
  En Économie : aucun flou, aucune animation (sauf les indicateurs d'activité), fond
  peint une seule fois et ombres courtes (mesuré sans GPU sur 1 cœur : 615 ms de rendu au lieu de 1 100 ms
  avec les grandes ombres floues).
- Animations limitées à `transform`/`opacity` (composition GPU, pas de reflow).
- Ordre des feuilles de style : `theme.css` → `shell.css` → `components.css` → `apps.css`.

### Vidéo
- **Lecteur intégré (HTML5)** : lecteur maison dans le thème, pour la TV et les fichiers.
- **YouTube** : lecteur officiel (API IFrame, `shell/js/core/ytplayer.js`) avec l'interface et les annonces de YouTube :
  rien ne la recouvre. Notre barre (Fermer, De la même chaîne, Sous-titres, Vitesse, Suivant), où s'affichent aussi le volume et les messages, s'ouvre au-dessus de la vidéo, qui se décale.
  L'iframe est en `sandbox` sans `allow-popups` : aucun lien n'ouvre de page hors de la TV. Le serveur ne demande ni ne relaie aucun flux YouTube. YouTube choisit la qualité d'après la
  taille du lecteur : il est affiché à la hauteur réglée (720p par défaut), puis agrandi à l'écran.
- **RTS** : lecteur à intégrer de la RTS (`shell/js/core/rtsplayer.js`), sans rien par-dessus, quand elle autorise l'intégration (`noEmbed`) ;
  sinon, Play RTS en plein écran. Il n'offre pas d'API : la télécommande passe par ses raccourcis clavier (xdotool). Aucun flux n'est lu ni relayé.
- Pas de lecteur externe (mpv retiré pour alléger l'ISO) : un fichier que Chromium ne sait pas lire
  affiche « Ce format n'est pas pris en charge par le lecteur ».
- Sous-titres (taille, couleur et fond réglables), piste audio (flux HLS) et vitesse de lecture.

### Sites en plein écran (Netflix, Disney+, Sunrise TV, Spotify, RTP Play, 20 Minutes, Play RTS non intégrable)
- Ouverts dans **Google Chrome** (module Widevine ; Chromium ne l'a pas), en fenêtre
  « application » plein écran (`--app`, sans barre d'adresse), profil persistant
  `~/.local/share/chablais/browser`.
- **Ouverture rapide** : un Chrome reste lancé sans fenêtre (`--no-startup-window`,
  débogage CDP sur 127.0.0.1:9223). Ouvrir un service relance Chrome avec `--app=url` :
  la demande passe au Chrome déjà ouvert, la fenêtre apparaît en ≈ 0,1 s ; le serveur la
  repère par CDP, la cale sur l'écran et la ferme par CDP.
- `chablais-corner` : bulle « Quitter » quand la souris va dans le coin en haut à gauche.
  Avec `--bar` (articles de 20 Minutes), une barre « Retour à Chablais » reste aussi en bas ; la fenêtre du site est réduite d'autant.
- Politiques gérées (`/etc/opt/chrome` et `/etc/chromium`, `policies/managed/chablais.json`) :
  pas de traduction, de synchronisation, de connexion au navigateur ni de télémétrie ;
  gestionnaire de mots de passe, alertes de fuite, clés d'accès et saisie automatique
  désactivés. Les mots de passe déjà enregistrés sont supprimés au démarrage.

### Projection
- **AirPlay** : UxPlay 1.71.1 toujours à l'écoute (≈ 0 % de CPU au repos), relancé
  automatiquement en cas de plantage. Chaque nouvel appareil reçoit son propre code à 4 chiffres,
  tiré au hasard et affiché sur la TV (`-pin`) ; il est ensuite mémorisé (`-reg`). Pas de `-fs` : au début d'une recopie, le shell ouvre
  Téléphone › Projection et envoie la position du cadre (`POST /api/cast/layout`) ;
  le serveur y place la fenêtre UxPlay avec `xdotool`, ou sur tout l'écran.
- **Envoi depuis le téléphone** : `POST /api/cast/upload` (multipart en flux, 2 Go par
  fichier, enregistré dans Photos › Téléphone) et `POST /api/cast/link`.

### Recherche du Navigateur
SearXNG est fourni dans l'image et n'écoute que sur la TV (127.0.0.1:8888). Il démarre à l'ouverture du
Navigateur et s'arrête après 15 minutes sans recherche. Sans lui : Tavily (si une clé est enregistrée),
puis DuckDuckGo, puis les articles de Wikipédia. Les pages sont remises en forme par le serveur
(texte, images, liens) et affichées dans le thème.

### Alimentation et mise en veille
- Le bouton d'alimentation de l'ordinateur ouvre le menu Alimentation : éteindre l'écran, mise en veille
  (masquable dans les Paramètres), relancer l'interface, redémarrer, éteindre. Un appui de 5 s éteint
  proprement même si l'interface ne répond plus.
- `chablais-veille` recharge le pilote Ethernet au réveil. `chablais-ecran` corrige l'image rouge des anciennes
  puces Radeon ; « Tester la mise en veille » essaie les corrections une à une et garde la bonne.

### Mises à jour
`chablais-update` compare la version installée à celle publiée sur GitHub.

| Mise à jour | Ce qu'elle change | Quand |
|---|---|---|
| **Normale** | paquets Debian et application (`server`, `shell`, `remote`) ; l'ancienne version revient si la nouvelle ne démarre pas | par défaut |
| **Complète** | tout le système, noyau et menu de démarrage compris : l'image ISO est téléchargée sur le disque, puis installée au redémarrage, sans clé USB et sans effacer les réglages | quand le numéro de `/etc/chablais/systeme` augmente |

## Navigation
Moteur de navigation spatiale maison : éléments `.f` focusables, recherche du plus
proche voisin dans la direction (distance pondérée), mémoire de focus par rangée,
pile de calques (modale › lecteur › app › accueil). Actions unifiées :
`up/down/left/right/ok/back/home/playpause/prev/next/volup/voldown/mute`, issues du
clavier, de l'Apple Remote, des touches multimédia (lues par le serveur dans evdev) ou
du téléphone (WebSocket). Le `+` et le `−` de l'Apple Remote servent à monter et descendre.
Chaque app reçoit d'abord la touche (`onKey`), puis la
navigation s'applique.

## Applications
Registre dans `shell/js/core/os.js` : `os.register(def)`, `os.launch(id, args)`, crochets
`onShow`, `onArgs`, `onBack`, `onKey`, `onHide`. Une app peut être l'onglet d'une autre
(`parent`) : la lancer ouvre l'app parente sur le bon onglet.

| App | Contenu |
|---|---|
| YouTube | page d'accord au premier lancement, puis listes tirées des flux publics des chaînes (`feeds/videos.xml`, sans clé), vidéos dans le lecteur officiel : nouveautés, Shorts, recherche dans les chaînes suivies et proposées, page de chaîne, abonnements locaux |
| Play RTS | listes de l'API SRG, lecteur officiel à intégrer ou site Play RTS |
| Sunrise TV, Netflix, Disney+, Spotify, RTP Play | site officiel dans Google Chrome |
| **Médias** | onglets Musique, Vidéos, Photos, Fichiers (apps `parent: 'media'`) |
| **Radio** | onglets Populaires, Favoris, Genres, Rechercher, Podcasts |
| 20 Minutes | titres de 20min.ch (flux RSS), articles ouverts sur leur site |
| TV | IPTV M3U |
| **Téléphone** | onglets Projection et Télécommande |
| Jeux | Serpent, Blocs, Memory, Solitaire, Bouquetin, Étincelle |
| Météo, Horloge, Navigateur, Paramètres, Infos système | |

Accueil : widgets RTS, RTP, Sport, 20 Minutes (ordre et affichage réglables) ; économiseur d'écran.
Paramètres : Réseau, Son, Affichage et lecture, Personnalisation, Région et clavier, Accueil, Système.
Clavier à l'écran QWERTZ, AZERTY ou QWERTY, choisi d'après le clavier physique ; frappe au vrai clavier en parallèle.
Sons des jeux fabriqués à la volée (Web Audio), sans fichier à charger.

## Sécurité

| Risque | Protection |
|---|---|
| Un autre appareil ouvre l'interface de la TV | elle ne s'ouvre que sur la TV (127.0.0.1) ; tout autre appareil, même appairé, est redirigé vers `/remote/` |
| Un appareil du Wi-Fi pilote la TV | code à 4 chiffres (middleware `phone_guard`) : tout sauf la page `/remote` et l'appairage demande un jeton (cookie httponly, 10 ans) obtenu avec le code ; 5 essais par minute et par IP, comparaison à temps constant. La TV elle-même (127.0.0.1) est toujours autorisée |
| Un iPhone inconnu recopie son écran | code AirPlay au hasard, différent pour chaque appareil, affiché sur la TV ; appareils autorisés mémorisés |
| Une page web ouverte sur la TV pilote le serveur (elle parle depuis 127.0.0.1) | middleware `origin_guard` : POST et WebSocket refusés si l'en-tête Origin n'est pas l'adresse de la TV |
| DNS rebinding (un site se fait passer pour la TV) | nom d'hôte limité à `localhost`, une adresse IP ou un nom `.local` |
| Lecture de fichiers arbitraires | le navigateur de fichiers n'accepte que les dossiers prévus (`Media.resolve`) |
| Effacement de disque | l'installation ne se lance que depuis la clé USB (session live), disque validé |
| Un téléphone appairé réinitialise ou met à jour la TV | routes réservées à la TV (403), voir [API.md](API.md) |
| Pilotage de Chrome | CDP limité à 127.0.0.1 |
| Accès administrateur | `sudo` sans mot de passe limité à : extinction, redémarrage, mise en veille, relance de l'interface, `chablais-install`, `chablais-update --apply` |
| Accès à distance | SSH désactivé par défaut ; compte `chablais` / `chablais` à changer avant de l'activer |

« Nouveau code » régénère le code, révoque tous les jetons, efface les appareils AirPlay
mémorisés et déconnecte les télécommandes ouvertes.

## Mode dev (Windows)
`python -m chablais --dev` (ou `.\dev.ps1`) : `MockSystem` (volume, Wi-Fi, écran,
extinction simulés), médias de démonstration, installation simulée (`/?install`), mais
YouTube/radio/météo/podcasts réels si réseau. Pas de Chrome ni d'AirPlay :
les services s'ouvrent dans un nouvel onglet.

## Livrable
`build/` : live-build dans Docker (image `chablais-builder`), ISO hybride
BIOS(CSM)/EFI x64/**EFI ia32**, Plymouth aux couleurs de l'OS, autologin kiosque,
script `chablais-install` (partitionnement GPT, GRUB en EFI 32 bits, EFI 64 bits et BIOS, mise à jour sans
effacement, option rEFInd). Menu de la clé : démarrer, installer, mode sans échec, autre système.
Google Chrome n'est pas dans l'image : il est installé au premier démarrage avec Internet. Voir [INSTALL.md](INSTALL.md).
