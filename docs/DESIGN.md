# Chablais OS — design

## Vision
Un « OS TV » pour iMac mi-2007 : on allume, on tombe sur une interface claire,
vert/orange, pilotable à la télécommande (Apple Remote IR, clavier, souris ou téléphone).
Aucun environnement de bureau : le **shell HTML/CSS/JS rendu en plein écran EST l'interface**.

## Architecture

```
┌──────────────── iMac 2007 (Debian 12 minimale, amd64, boot EFI32) ────────────────┐
│ systemd ─┬─ chablais-server.service  (Python aiohttp, :8080, utilisateur chablais) │
│          │     ├─ /            → shell/   (l'interface TV)                         │
│          │     ├─ /remote      → remote/  (télécommande téléphone, PWA)            │
│          │     ├─ /ws          → WebSocket temps réel (shell ⇄ serveur ⇄ remotes)  │
│          │     └─ /api/*       → système (PipeWire, nmcli, xrandr, power),         │
│          │                       fichiers, yt-dlp, RTS/RTP, radio, IPTV, podcasts, │
│          │                       météo, mpv IPC, Chrome (CDP), AirPlay, install.   │
│          │     lance à la demande : mpv · Google Chrome · UxPlay · chablais-corner │
│          ├─ chablais-kiosk.service  (xinit → Chromium --kiosk, sans WM ni bureau)  │
│          ├─ chablais-firstboot      (installe Google Chrome s'il manque)           │
│          └─ chablais-ytdlp-update.timer (yt-dlp à jour chaque jour)                │
└────────────────────────────────────────────────────────────────────────────────────┘
```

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
Chromium + mpv + Chrome + UxPlay est simple sous X (le serveur place les fenêtres avec
`xdotool`), le pilote `radeon` + glamor est éprouvé et la télécommande Apple IR arrive
directement en touches. `cog --platform=drm` reste sélectionnable dans
`/etc/chablais/kiosk.conf` (`ENGINE=cog`) pour expérimenter.

### Performance sur Radeon HD 2600
- Cartes, menus et dialogues **opaques** (blanc, léger dégradé, liseré spéculaire) :
  lisibles sur n'importe quel fond et sans flou d'arrière-plan à calculer. Le flou
  (`backdrop-filter`) reste réservé à quelques éléments `.blur`, en effets Complets ou Équilibrés.
- **Effets** (Paramètres › Affichage) : Complets, Équilibrés, **Économie** (choisi
  automatiquement sur ≤ 2 cœurs). En Économie : aucun flou, animations minimales et
  ombres courtes (mesuré sans GPU sur 1 cœur : 615 ms de rendu au lieu de 1 100 ms
  avec les grandes ombres floues), un seul contour de focus.
- Animations limitées à `transform`/`opacity` (composition GPU, pas de reflow).
- Échelle en `rem` calculée sur la largeur : 1920×1200 comme 1680×1050.
- Ordre des feuilles de style : `theme.css` → `shell.css` → `components.css` → `apps.css`.

### Vidéo
- **Lecteur intégré (HTML5)** : lecteur maison dans le thème. YouTube jusqu'à la qualité
  maximale choisie (720p par défaut) : piste vidéo avc1 (VP9 au-delà de 1080p, seul format
  proposé) et piste audio m4a téléchargées séparément, un `<audio>` caché suit
  la vidéo (lecture, pause, saut, vitesse) et se recale si l'écart dépasse 0,3 s
  (correction douce de ±3 % sinon). En cas d'erreur, retour au flux simple 360p.
  Interrupteur « Haute qualité du lecteur intégré » pour toujours utiliser le flux simple.
- **mpv** (jusqu'à 1440p, HLS, MKV) : piloté via IPC JSON par le serveur, OSC Lua maison
  vert/orange, commandes de la télécommande relayées, `hwdec=auto-safe`.
- Choix du format (serveur et mpv, via `format-sort` de yt-dlp) : la définition demandée
  d'abord, sans la dépasser ; puis H.264 ; puis 30 images/s à définition égale. Jamais d'AV1.
- Sous-titres et vitesse de lecture dans les deux lecteurs.

### Services avec DRM (Netflix, Disney+, Sunrise TV, Spotify, Play RTS protégé)
- Ouverts dans **Google Chrome** (module Widevine ; Chromium ne l'a pas), en fenêtre
  « application » plein écran (`--app`, sans barre d'adresse), profil persistant
  `~/.local/share/chablais/browser`.
- **Ouverture rapide** : un Chrome reste lancé sans fenêtre (`--no-startup-window`,
  débogage CDP sur 127.0.0.1:9223). Ouvrir un service relance Chrome avec `--app=url` :
  la demande passe au Chrome déjà ouvert, la fenêtre apparaît en ≈ 0,1 s ; le serveur la
  repère par CDP, la cale sur l'écran et la ferme par CDP.
- `chablais-corner` : bulle « Quitter » quand la souris va dans le coin en haut à gauche.
- Politiques gérées (`/etc/opt/chrome` et `/etc/chromium`, `policies/managed/chablais.json`) :
  pas de traduction, de synchronisation, de connexion au navigateur ni de télémétrie ;
  gestionnaire de mots de passe, alertes de fuite, clés d'accès et saisie automatique
  désactivés. Les mots de passe déjà enregistrés sont supprimés au démarrage.

### Projection
- **AirPlay** : UxPlay 1.71.1 toujours à l'écoute (≈ 0 % de CPU au repos), relancé
  automatiquement en cas de plantage. Code demandé aux iPhone (`-pin`, appareils
  mémorisés avec `-reg`). Pas de `-fs` : au début d'une recopie, le shell ouvre
  Téléphone › Projection et envoie la position du cadre (`POST /api/cast/layout`) ;
  le serveur y place la fenêtre UxPlay avec `xdotool`, ou sur tout l'écran.
- **Envoi depuis le téléphone** : `POST /api/cast/upload` (multipart en flux, 2 Go par
  fichier, enregistré dans Photos › Téléphone) et `POST /api/cast/link`.

## Navigation
Moteur de navigation spatiale maison : éléments `.f` focusables, recherche du plus
proche voisin dans la direction (distance pondérée), mémoire de focus par rangée,
pile de calques (modale › lecteur › app › accueil). Actions unifiées :
`up/down/left/right/ok/back/home/playpause/prev/next/volup/voldown/mute`, issues du
clavier, de l'Apple Remote, des touches multimédia (lues par le serveur dans evdev) ou
du téléphone (WebSocket). Chaque app reçoit d'abord la touche (`onKey`), puis la
navigation s'applique.

## Applications
Registre dans `shell/js/core/os.js` : `os.register(def)`, `os.launch(id, args)`, crochets
`onShow`, `onArgs`, `onBack`, `onKey`, `onHide`. Une app peut être l'onglet d'une autre
(`parent`) : la lancer ouvre l'app parente sur le bon onglet.

| App | Contenu |
|---|---|
| YouTube | natif (yt-dlp côté serveur) |
| Play RTS, RTP Play | natifs (API SRG, API RTP) |
| Sunrise TV, Netflix, Disney+, Spotify | Google Chrome |
| **Médias** | onglets Musique, Vidéos, Photos, Fichiers (apps `parent: 'media'`) |
| **Radio** | onglets Populaires, Favoris, Genres, Rechercher, Podcasts |
| TV | IPTV M3U |
| **Téléphone** | onglets Projection et Télécommande |
| Jeux | Serpent, Blocs, Memory, Solitaire |
| Météo, Horloge, Navigateur, Paramètres, Infos système | |

Accueil : widgets RTS, RTP, Sport, 20 minutes (configurables) ; économiseur d'écran.
Clavier virtuel suisse romand (QWERTZ), frappe au vrai clavier en parallèle.

## Sécurité

| Risque | Protection |
|---|---|
| Un appareil du Wi-Fi pilote la TV | code à 4 chiffres (middleware `phone_guard`) : tout sauf la page `/remote` et l'appairage demande un jeton (cookie httponly, 10 ans) obtenu avec le code ; 5 essais par minute et par IP, comparaison à temps constant. La TV elle-même (127.0.0.1) est toujours autorisée |
| Un iPhone inconnu recopie son écran | code AirPlay (le même), appareils autorisés mémorisés |
| Une page web ouverte sur la TV pilote le serveur (elle parle depuis 127.0.0.1) | middleware `origin_guard` : POST et WebSocket refusés si l'en-tête Origin n'est pas l'adresse de la TV |
| DNS rebinding (un site se fait passer pour la TV) | nom d'hôte limité à `localhost`, une adresse IP ou un nom `.local` |
| Lecture de fichiers arbitraires | le navigateur de fichiers n'accepte que les dossiers prévus (`Media.resolve`) |
| Effacement de disque | l'installation ne se lance que depuis la clé USB (session live), disque validé |
| Pilotage de Chrome | CDP limité à 127.0.0.1 |
| Accès administrateur | `sudo` sans mot de passe limité à : extinction, redémarrage, veille, relance du kiosque, `chablais-install` |
| Accès à distance | SSH désactivé par défaut ; compte `chablais` / `chablais` à changer avant de l'activer |

« Nouveau code » régénère le code, révoque tous les jetons, efface les appareils AirPlay
mémorisés et déconnecte les télécommandes ouvertes.

## Mode dev (Windows)
`python -m chablais --dev` (ou `.\dev.ps1`) : `MockSystem` (volume, Wi-Fi, écran,
extinction simulés), médias de démonstration, installation simulée (`/?install`), mais
YouTube/radio/météo/podcasts réels si réseau. Pas de mpv, de Chrome ni d'AirPlay :
les services s'ouvrent dans un nouvel onglet.

## Livrable
`build/` : live-build dans Docker (image `chablais-builder`), ISO hybride
BIOS(CSM)/EFI x64/**EFI ia32**, Plymouth aux couleurs de l'OS, autologin kiosque,
script `chablais-install` (partitionnement GPT, GRUB i386-efi `--removable`, veille
prolongée, mise à jour sans effacement, option rEFInd). Voir `docs/INSTALL.md`.
