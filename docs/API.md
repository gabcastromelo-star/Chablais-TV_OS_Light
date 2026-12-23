# API du serveur Chablais

`chablais-server` (Python aiohttp, port **8080**) sert l'interface TV (`/`), la télécommande (`/remote`), une
API REST sous `/api/` et un WebSocket temps réel sur `/ws`. Le code est dans `server/chablais/app.py`.

Toutes les réponses sont en JSON sauf mention contraire. Les corps de requête POST sont en JSON.

## Accès et sécurité

| Règle | Détail |
|---|---|
| **Code d'accès** (`phone_guard`) | Hors de la TV elle-même (127.0.0.1), tout appel demande le cookie de jeton obtenu par `POST /api/pair`. Exceptions : la page `/remote`, ses fichiers et l'appairage. Désactivable dans Téléphone › « Ne plus demander de code ». |
| **Origine** (`origin_guard`) | Les POST et le WebSocket sont refusés (403) si l'en-tête `Origin` n'est pas l'adresse du serveur. |
| **Nom d'hôte** | Seuls `localhost`, le nom de la machine, un nom `.local` ou une adresse IP sont acceptés (403 sinon). |
| **Fichiers** | `path` est toujours résolu dans les dossiers autorisés (`Media.resolve`). |

En mode `--dev`, le système est simulé (`MockSystem`) : les routes système répondent sans rien modifier.

## Appairage des téléphones

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/pair/status` | — | le téléphone est-il appairé ? le code est-il exigé ? |
| POST | `/api/pair` | `{pin}` | vérifie le code (5 essais par minute et par IP), pose le cookie de jeton |
| POST | `/api/pair/reset` | — | nouveau code, révoque tous les jetons et les appareils AirPlay |
| GET | `/api/pair/url` | `view` | adresse de la télécommande (avec le code) pour le QR code |
| GET | `/api/qr.svg` | `data` | QR code SVG du texte donné |

## État et réglages

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/state` | — | version, mode dev, nom d'hôte, adresse de la télécommande, etc. |
| GET / POST | `/api/shell/ready` | — | l'interface signale qu'elle est affichée (fin de l'écran de démarrage) |
| GET | `/api/config` | — | tous les réglages (voir `server/chablais/config.py`) |
| POST | `/api/config` | objet partiel | fusionne et enregistre, diffuse `config` aux écrans |
| POST | `/api/config/reset` | `{section}` | remet une section (ou tout) aux valeurs par défaut |

## Système

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/system/info` | — | matériel, versions, disque, mémoire |
| GET | `/api/system/stats` | — | processeur, mémoire, températures (Infos système) |
| GET / POST | `/api/system/volume` | `{level}`, `{delta}`, `{mute}`, `{toggle_mute}` | lit ou règle le volume (PipeWire, sinon ALSA) |
| GET / POST | `/api/system/audio` | `{output}`, `{balance}` (−100 à gauche, 100 à droite), `{channel, on}` | sorties, équilibre et haut-parleurs (PipeWire) |
| POST | `/api/system/power` | `{action}` : `suspend`, `hibernate`, `screen_off`, `restart_shell`, `reboot`, `poweroff` | alimentation |
| GET | `/api/system/update/check` | — | version installée, dernière version publiée |
| GET | `/api/system/update` | — | avancement : `state` (`idle`, `running`, `done`, `error`), `pct`, `step` |
| POST | `/api/system/update` | — | lance la mise à jour du système (depuis la TV seulement) |
| POST | `/api/system/update-ytdlp` | — | met yt-dlp à jour |
| GET | `/api/network/status` | — | connexion active, adresse IP, signal |
| GET | `/api/network/wifi` | — | réseaux Wi-Fi visibles |
| POST | `/api/network/connect` | `{ssid, password}` | se connecte (nmcli) |
| GET | `/api/display/modes` | — | résolutions disponibles (xrandr) |
| POST | `/api/display/mode` | `{mode}` | change de résolution |

## Installation (session live uniquement)

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/install/disks` | — | disques internes candidats, installation existante détectée |
| POST | `/api/install/start` | `{disk, …}` | lance `chablais-install` |
| GET | `/api/install/status` | — | progression ; aussi diffusée par le message `install` |

## Fichiers et médias

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/files/roots` | — | dossiers de départ (Musique, Vidéos, Photos, clés USB…) |
| GET | `/api/files/list` | `path` | contenu d'un dossier |
| GET | `/api/files/raw` | `path` | le fichier lui-même (lecture par plages) |
| GET | `/api/media/library` | `kind` : `music`, `video`, `photo` | bibliothèque indexée |
| GET | `/api/media/cover` | `path` | pochette d'un fichier audio |

## YouTube (yt-dlp)

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/yt/home` | — | rayons de l'accueil |
| GET | `/api/yt/shelf` | `id` | un rayon |
| GET | `/api/yt/search` | `q`, `limit` | recherche |
| GET | `/api/yt/suggest` | `q` | suggestions de recherche |
| GET | `/api/yt/channel` | `id` | page d'une chaîne |
| GET | `/api/yt/video` | `id`, `q` (hauteur max., défaut : réglage `video_quality`) | infos et flux : `stream` (360p tout-en-un), `video_hd` + `audio_hd` (pistes séparées), `hls`, sous-titres, `audio_tracks` (vidéos doublées), chapitres |
| GET | `/api/yt/hls` | `id`, `q` | liste HLS limitée à la hauteur max. (directs) |
| POST | `/api/yt/history` | objet vidéo (`id`, `title`, `position`…) | historique et reprise |
| POST | `/api/yt/subscribe` | `{id, subscribe}` | abonnements locaux, sans compte |
| GET | `/api/sub` | `u` | relais de sous-titres WebVTT (même origine) |
| GET | `/api/hlsproxy` | `u` | relais de flux (hôtes YouTube, SRG, RTP autorisés seulement) |

## RTS et RTP

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/rts/home` | — | directs, à la une, plus vus |
| GET | `/api/rts/topic` | `id` | un thème |
| GET | `/api/rts/search` | `q` | recherche |
| GET | `/api/rts/shows` | — | émissions A–Z |
| GET | `/api/rts/show` | `urn` | épisodes d'une émission |
| GET | `/api/rts/resolve` | `urn` | flux lisible, ou indication « protégé » |
| GET | `/api/rtp/channels` | — | chaînes TV et radio |
| GET | `/api/rtp/live` | `id` | flux d'une chaîne en direct |
| GET | `/api/rtp/programs` | — | programmes |
| GET | `/api/rtp/program` | `id`, `slug` | épisodes d'un programme |
| GET | `/api/rtp/episode` | `path` | flux d'un épisode |

## Radio, podcasts, TV, informations

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/radio/top` | `country` | stations populaires (Radio Browser) |
| GET | `/api/radio/search` | `q` | recherche |
| GET | `/api/radio/tag` | `tag` | stations d'un genre |
| GET | `/api/podcasts/top` | — | classement |
| GET | `/api/podcasts/search` | `q` | recherche |
| GET | `/api/podcasts/feed` | `id` ou `url` | épisodes d'un podcast |
| GET | `/api/iptv/channels` | — | chaînes de la liste M3U configurée |
| GET | `/api/weather` | — | météo du lieu configuré (Open-Meteo) |
| GET | `/api/geocode` | `q` | recherche de ville |
| GET | `/api/sports` | — | résultats et matchs (widget Sport) |
| GET | `/api/news/20min` | `section`, `limit` | actualités (application et widget 20 Minutes) |

## Lecteurs et navigateur

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| POST | `/api/browser/open` | `{url, name}` | ouvre un service dans Google Chrome (`--app`) |
| POST | `/api/browser/close` | — | ferme la fenêtre Chrome |
| GET | `/api/browser/search` | `q` | recherche web (SearXNG local, sinon Tavily ou DuckDuckGo) et encadré Wikipédia (`about`) ; `limited` : seulement Wikipédia |
| POST | `/api/browser/prepare` | — | démarre SearXNG pendant la saisie |
| GET, POST | `/api/browser/key` | `{key}` | clé Tavily : enregistrée après essai, jamais renvoyée (`set`) |
| GET | `/api/browser/read` | `url` | page mise en forme : `blocks` (texte, images), `links` ; `portal` : page d'accueil, surtout des liens |

## Projection

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/cast/status` | — | récepteur AirPlay disponible, recopie active, plein écran, code |
| POST | `/api/cast/forget` | — | oublie les appareils AirPlay autorisés (TV seulement) : chacun recevra un nouveau code |
| POST | `/api/cast/stop` | — | coupe la recopie en cours (UxPlay reste à l'écoute) |
| POST | `/api/cast/layout` | `{full: true}` ou `{full: false, x, y, w, h}` (pixels écran, min. 160×90) | place la fenêtre de recopie dans le cadre ou en plein écran |
| POST | `/api/cast/upload` | multipart (fichiers, 2 Go max. chacun) | photos et vidéos du téléphone, enregistrées dans Photos › Téléphone |
| POST | `/api/cast/link` | `{url}` | ouvre un lien (YouTube, article…) sur la TV |

## WebSocket `/ws`

Connexion : `ws://<tv>:8080/ws?role=shell|remote&name=<nom>`. Messages JSON `{"type": …}`.

### Du téléphone (ou de l'interface) vers le serveur

| `type` | Champs | Effet |
|---|---|---|
| `key` | `key` : `up`, `down`, `left`, `right`, `ok`, `back`, `home`, `playpause`, `prev`, `next`… | relayé à l'interface ; pendant Chrome, converti en commande pour eux |
| `text`, `backspace`, `enter` | `text` | saisie au clavier du téléphone |
| `search` | `q`, `app` (défaut `youtube`) | lance une recherche |
| `launch` | `app`, `args` | ouvre une application |
| `mouse` | `dx`, `dy`, ou `click` (1–3), ou `scroll` | pavé tactile (pointeur X11) |
| `volume` | `level`, `delta`, `mute`, `toggle_mute` | volume |
| `power` | `action` | alimentation |
| `shell_state` | `state`, `merge` | (interface seulement) état transmis aux téléphones : app ouverte, lecture, flèches des jeux |
| `remote_config` | `config` | boutons affichés sur la télécommande |
| `toast`, `buzz`, `ping` | — | notification, vibration du téléphone, maintien de connexion |

### Du serveur vers les clients

| `type` | Destinataires | Contenu |
|---|---|---|
| `hello` | tous | état initial à la connexion |
| `shell_state` | téléphones | ce qu'affiche la TV |
| `config`, `remote_config` | interface, tous | réglages modifiés |
| `volume` | tous | nouveau volume |
| `kbd_volume` | interface | une touche volume vient d'un clavier (pas de l'Apple Remote) |
| `browser_opened`, `browser_closed` | interface | fenêtre Chrome |
| `cast` | tous | recopie AirPlay commencée ou terminée |
| `airplay_pin` | shell | code à 4 chiffres à afficher pour un nouvel appareil AirPlay (`pin`), `null` pour le masquer |
| `cast_media`, `cast_link` | interface | média ou lien envoyé par un téléphone |
| `remotes` | interface | nombre de téléphones connectés |
| `install`, `wifi`, `power`, `toast`, `buzz`, `img`, `pong` | selon le cas | progression d'installation, réseau, alimentation, notifications |
