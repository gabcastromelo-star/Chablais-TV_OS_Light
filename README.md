<p align="center">
  <img src="shell/assets/logo.svg" width="96" alt="Logo Chablais OS">
</p>

<h1 align="center">Chablais OS Light</h1>

<p align="center">
  <b>Un système TV complet pour redonner vie à d'anciens appareils qui ont toujours un bon écran.</b><br>
  Debian 12 · interface web plein écran · télécommande Apple, clavier ou téléphone
</p>

<p align="center">
  <img alt="Debian 12" src="https://img.shields.io/badge/Debian-12%20bookworm-a80030">
  <img alt="Licence GPL-3.0" src="https://img.shields.io/badge/licence-GPL--3.0-blue">
</p>

<p align="center">
  <img src="docs/images/installation2.png" width="880" alt="Menu d'installation">
</p>

Chablais OS transforme un **iMac mi-2007** par exemple,
en télévision connectée. Aucun bureau, aucun gestionnaire de fenêtres : Debian démarre directement sur une
interface plein écran claire, vert et orange, conçue pour être pilotée à distance.

- **YouTube et Play RTS** avec leurs lecteurs officiels, **Netflix, Disney+, Sunrise TV, Spotify, RTP Play** dans Google Chrome discret
- **Radio et podcasts**, **IPTV**, **médias locaux** (musique, vidéos, photos, clés USB)
- **Recopie AirPlay** d'un iPhone et envoi de photos, vidéos et liens depuis n'importe quel téléphone
- **Télécommande sur le téléphone** (page web, sans application), protégée par un code
- **Mises à jour depuis la TV**, sans clé USB : réglages et fichiers sont conservés
- **Mise en veille** et extinction depuis la TV, le téléphone ou le bouton d'alimentation de l'ordinateur
- Jeux, météo, horloge et réveil, navigateur, installation à la télécommande

## Sommaire

- [Aperçu](#aperçu)
- [Applications](#applications)
- [Démarrage rapide](#démarrage-rapide)
- [Architecture](#architecture)
- [Documentation](#documentation)
- [Sécurité](#sécurité)
- [Licences](#licences)

## Aperçu

| | |
|---|---|
| <img src="docs/images/accueil3.png" alt="Accueil"> | <img src="docs/images/lecteur.png" alt="Lecteur YouTube"> |
| **Aperçu** : La page d'accueil | **Lecteur YouTube** : le lecteur officiel, avec la barre de la TV |
| <img src="docs/images/media.png" alt="Médias"> | <img src="docs/images/parametres.png" alt="Paramètres"> |
| **Médias** : musique, vidéos, photos et fichiers | **Paramètres** : réseau, son, affichage, lecture… |
| <img src="docs/images/quitter_une_app_chrome.png" alt="Quitter une application tournant sur Chrome"> | <img src="docs/images/info_sytème.png" alt="Info Système"> |
| **Application Chrome** : Quitter l'application en faisant apparaître un popup| **Application** : les infos système |
| <img src="docs/images/telephone.png" alt="Application Téléphone"> | <img src="docs/images/telecommande.png" alt="Télécommande du téléphone" height="420"> |
| **Application téléphone** : Pour gérer ses connexions | **Télécommande** : La télécommande sur le téléphone. |
| <img src="docs/images/solitaire.png" alt="Solitaire"> | <img src="docs/images/youtube_shorts.png" alt="Shorts d'une chaîne YouTube"> |
| **Jeux** : Serpent, Blocs, Memory, Solitaire, Bouquetin, Étincelle | **YouTube** : vidéos et Shorts d'une chaîne |

*Captures prises en mode développement, avec des données de démonstration. Lecteur et vignettes de l'accueil : « Big Buck Bunny »,
© Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).*

## Applications

| Application | Contenu |
|---|---|
| **YouTube** (lecteur officiel) | nouveautés des chaînes que vous suivez, **Shorts**, recherche dans vos chaînes (et bouton vers youtube.com), une page par chaîne avec « Tout lire », abonnements et historique sans compte, reprise de lecture ; rien n'est demandé à YouTube avant votre accord ; vidéos lues par le lecteur intégré de YouTube, avec ses annonces |
| **Play RTS** (lecteur officiel) | à la une, plus vus, émissions A–Z, thèmes, recherche ; vidéos lues par le lecteur à intégrer de la RTS quand elle le permet (19h30, météo, Couleur 3…), sinon sur le site Play RTS en plein écran (films, séries, RTS 1, RTS 2, RTS Info) |
| **RTP Play** | site officiel en plein écran dans Google Chrome ; raccourcis des chaînes et des radios sur l'accueil |
| **Sunrise TV, Netflix, Disney+, Spotify** | sites officiels en plein écran dans Google Chrome (DRM Widevine), connexion mémorisée, ouverture en ≈ 0,1 s |
| **Médias** | onglets Musique, Vidéos, Photos et Fichiers ; clés USB montées automatiquement ; diaporama |
| **Radio** | stations populaires, favoris, genres, recherche (Radio Browser) et onglet **Podcasts** |
| **TV** | chaînes IPTV d'une liste M3U que vous ajoutez vous-même (aucune n'est fournie) |
| **Téléphone** | **Projection** (recopie AirPlay dans un cadre ou en plein écran, envoi de médias) et **Télécommande** (appairage par QR code) |
| **Jeux** | Serpent, Blocs, Memory, Solitaire, Bouquetin, Étincelle — à la télécommande, au clavier ou à la souris |
| **20 Minutes** | actualités de 20min.ch, titres par rubrique ; les articles s'ouvrent sur 20min.ch, avec une barre « Retour à Chablais » en bas de l'écran |
| **Météo, Horloge, Navigateur** | Open-Meteo, horloges du monde, réveil et minuteur, navigateur avec mode lecture |
| **Paramètres, Infos système** | réseau, son, affichage et lecture, personnalisation, région et **clavier**, widgets d'accueil, système (mises à jour, test de la mise en veille, **réinitialiser la TV**) |

L'accueil affiche l'heure, la météo, la reprise de la dernière vidéo, les applications et des widgets
(RTS, RTP, Sport, 20 minutes) réordonnables.

Le bouton **Éteindre**, en haut à droite de toutes les pages, ouvre le menu Alimentation : éteindre l'écran, mettre
en veille, relancer l'interface, redémarrer ou éteindre. Le bouton d'alimentation de l'ordinateur ouvre le même menu.

## Langues

Chablais OS existe en français, anglais, allemand, italien, espagnol, portugais (Portugal), néerlandais et
chinois simplifié. La langue de la TV se choisit à l'installation, puis dans Paramètres › Région ; la
télécommande du téléphone la suit. Le français et l'anglais sont livrés avec le système ; les autres sont
téléchargées (site du projet, sinon GitHub) et restent utilisables hors ligne. L'installateur est en français
ou en anglais. Les contenus de la RTS, de RTP Play et de 20 Minutes restent dans leur langue.

## Démarrage rapide

### Essayer sous Windows (mode développement)

```powershell
pip install -r server/requirements.txt
.\dev.ps1
```

Ouvrez <http://localhost:8080/> (la TV) et <http://localhost:8080/remote/> (le téléphone). Le système est
simulé (volume, Wi-Fi, alimentation, bibliothèque de démonstration, assistant d'installation sur
<http://localhost:8080/?install>) ; YouTube, radio, météo et podcasts sont réels si le PC a Internet.

### Matériel nécessaire

| | Minimum | Recommandé |
|---|---|---|
| **Mémoire (RAM)** | 2 Go | 4 Go |
| **Stockage** | 16 Go | 64 Go |

Il faut aussi un processeur 64 bits (Intel ou AMD), une clé USB de 8 Go et une connexion Internet pendant
l'installation, de préférence par câble.

## Architecture

| Dossier | Rôle |
|---|---|
| [`shell/`](shell) | interface TV : modules ES sans framework, navigation spatiale, applications (`shell/js/apps/`) |
| [`remote/`](remote) | télécommande du téléphone (PWA) |
| [`server/`](server) | `chablais-server` : API REST et WebSocket (aiohttp), YouTube, RTS, Chrome, AirPlay, système |
| [`build/`](build) | construction de l'ISO (live-build dans Docker), configuration Debian, systemd, Plymouth, installateur, |
| [`docs/`](docs) | documentation |

Pas de framework ni d'étape de compilation pour l'interface : le navigateur charge directement les modules.

## Documentation

| Document | Pour qui | Contenu |
|---|---|---|
| [**GUIDE.pdf**](docs/GUIDE.pdf) | utilisateurs | mode d'emploi : télécommandes, chaque application, projection, réglages, extinction |
| [**INSTALL.md**](docs/INSTALL.md) | installateurs | clé USB, démarrage sur iMac et PC, matériel de l'iMac, installation, VirtualBox, dépannage |
| [**DESIGN.md**](docs/DESIGN.md) | développeurs | architecture, choix techniques, performances, sécurité |
| [**API.md**](docs/API.md) | développeurs | API REST et messages WebSocket du serveur |
| [**DEVELOPPEMENT.md**](docs/DEVELOPPEMENT.md) | développeurs | environnement de développement, organisation du code, ajouter une application |

## Sécurité

- Les téléphones saisissent un **code à 4 chiffres** affiché sur la TV (une fois par appareil) ; les iPhone
  aussi pour la recopie AirPlay. « Nouveau code » déconnecte tous les appareils.
- Le serveur refuse les noms d'hôte inconnus (DNS rebinding) et les requêtes venues d'autres sites (en-tête
  Origin) : une page web ouverte sur la TV ne peut pas le piloter.
- SSH désactivé par défaut, droits administrateur limités à quelques commandes, gestionnaire de mots de
  passe de Chrome désactivé.

Détails dans [DESIGN.md](docs/DESIGN.md#sécurité) et [SECURITY.md](SECURITY.md).

Le projet n'accepte pas de contributions extérieures (issues et pull requests désactivées). Vous pouvez
en revanche en faire votre propre copie et la modifier dans le cadre de la licence GPL-3.0.

## Licences

Copyright © 2026 gabcastromelo-star.

Chablais OS est un logiciel libre distribué sous **GNU GPL version 3** ([LICENSE](LICENSE)) : vous pouvez
l'utiliser, le modifier et le redistribuer, à condition que toute version redistribuée, modifiée ou non,
reste sous GPL-3.0 et soit accompagnée de son code source. Il est fourni **sans aucune garantie**.

Composants tiers :

| Composant | Licence | Inclusion |
|---|---|---|
| hls.js 1.7.5 | Apache-2.0 | dans le dépôt (`shell/vendor/`, licence jointe) |
| Noyau Linux 6.12 | GPL-2.0 | installé à la construction de l'ISO (rétroportages Debian) |
| Debian, Chromium, GStreamer, FFmpeg | licences libres respectives (GPL, LGPL, BSD, MIT…) | installés à la construction |
| GRUB, systemd, Plymouth | GPL-3.0+, LGPL-2.1+, GPL-2.0+ | installés à la construction (démarrage) |
| NetworkManager, wpa_supplicant, Avahi | GPL-2.0+ et LGPL-2.1+, BSD-3-Clause, LGPL-2.0+ | installés à la construction (réseau et Wi-Fi) |
| PipeWire, WirePlumber | MIT (certaines parties de PipeWire : LGPL-2.1+, GPL-2.0) | installés à la construction (son) |
| PulseAudio (`pactl`) | LGPL-2.1+ | installé à la construction (réglages du son) |
| aiohttp, qrcode, Mutagen | Apache-2.0 et MIT, BSD-3-Clause, GPL-2.0+ | installés à la construction (serveur) |
| Polices Inter, Noto Color Emoji, DejaVu, Liberation | OFL-1.1, OFL-1.1, licence Bitstream Vera, GPL-2.0 avec exception pour les polices | installées à la construction |
| Microprogrammes AMD, Intel, Realtek, Atheros, Broadcom, Marvell et autres ; microcodes Intel et AMD | **non libres**, redistribuables, licences des fabricants | installés à la construction (carte graphique, Wi-Fi, Bluetooth, son, processeur) |
| Microprogramme des puces Wi-Fi Broadcom `b43` | **non libre**, non redistribuable | absent de l'image : téléchargé au premier démarrage si la puce en a besoin |
| [SearXNG](https://github.com/searxng/searxng) | AGPL-3.0 | installé sans modification à la construction (recherche du Navigateur) |
| [UxPlay 1.71.1](https://github.com/FDH2/UxPlay/tree/v1.71.1) | GPL-3.0 | compilé depuis les sources à la construction |
| Google Chrome | conditions d'utilisation de Google | intégré avec `-Chrome` pour un usage personnel, sinon téléchargé au premier démarrage |

Sur un système installé, la licence de chaque paquet Debian se trouve dans `/usr/share/doc/<paquet>/copyright`
(ou dans le dossier du paquet principal dont il dépend).

### Code source des composants

- **Chablais OS** : ce dépôt ; chaque version a aussi son archive « Source code » dans les
  [versions publiées](https://github.com/gabcastromelo-star/Chablais-TV_OS_Light/releases).
- **Liste exacte des logiciels de l'ISO** : fichier `chablais-os-<version>-paquets.txt`, publié avec l'ISO et présent dans
  le système (`/usr/share/doc/chablais/paquets.txt`). Elle donne chaque paquet, sa version et son paquet source.
- **Paquets Debian** : cherchez le nom et la version du paquet source sur
  [snapshot.debian.org](https://snapshot.debian.org/), qui garde les anciennes versions ;
  [deb.debian.org](https://deb.debian.org/debian/) propose les versions actuelles.
- **UxPlay** : [version 1.71.1](https://github.com/FDH2/UxPlay/tree/v1.71.1), sans modification.
- **SearXNG** : [dépôt officiel](https://github.com/searxng/searxng), sans modification, à la version indiquée dans la liste.
- **hls.js** : [dépôt officiel](https://github.com/video-dev/hls.js), sans modification.
- **Autres modules Python** : [pypi.org](https://pypi.org/), au nom et à la version de la liste.

Données et contenus en ligne :

| Source | Utilisation | Conditions |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/) | météo | données sous CC BY 4.0, usage non commercial |
| [Radio Browser](https://www.radio-browser.info/) | annuaire des radios | domaine public |
| [Wikipédia](https://fr.wikipedia.org/) | résultats de recherche | textes sous CC BY-SA 4.0 |
| [YouTube](https://www.youtube.com/) | listes des chaînes (flux publics), titres (oEmbed) et lecteur intégré | [conditions de YouTube](https://www.youtube.com/t/terms) et [de son lecteur](https://developers.google.com/youtube/terms/api-services-terms-of-service) |
| [Play RTS](https://www.rts.ch/play/tv) | listes de vidéos et lecteur à intégrer | [conditions de la RTS](https://www.rts.ch/entreprise/a-propos/conditions-generales/) |
| DuckDuckGo, Yahoo, Google, Tavily, Wikipédia, ESPN, 20 minutes, Apple Podcasts, Radio France | recherche, sport, titres d'actualité, podcasts, radios | conditions de chaque service |

Chablais OS n'est affilié à aucun des services cités (YouTube, RTS, RTP, Netflix, Disney+, Sunrise, Spotify,
Apple, Google, DuckDuckGo, ESPN, 20 minutes, Radio France…). Leurs noms, marques et logos appartiennent à leurs
propriétaires respectifs : ils servent seulement à reconnaître les services et ne sont **pas** couverts par la
licence GPL de Chablais OS. Il en va de même des contenus visibles sur les captures d'écran.
Debian est une marque de Software in the Public Interest, Inc. ; Chablais OS n'est pas affilié à Debian.
