# API du serveur Chablais

`chablais-server` (Python aiohttp, port **8080**) sert l'interface TV (`/`), la télécommande (`/remote`), une
API REST sous `/api/` et un WebSocket temps réel sur `/ws`. Le code est dans `server/chablais/app.py`.

Toutes les réponses sont en JSON sauf mention contraire. Les corps de requête POST sont en JSON.
Cette page décrit la version **1.0.0**.

Dans les tableaux, **TV** signale une route réservée à la TV elle-même (127.0.0.1) : un téléphone, même
appairé, reçoit une erreur 403.

## Accès et sécurité

| Règle | Détail |
|---|---|
| **Interface de la TV** (`phone_guard`) | Elle ne s'ouvre que sur la TV. Un autre appareil, même appairé, qui demande `/` ou un fichier de l'interface est redirigé (302) vers `/remote/`. |
| **Code d'accès** (`phone_guard`) | Hors de la TV, tout appel à `/api/` ou à `/ws` demande le cookie `chablais_remote` obtenu par `POST /api/pair` (401 sinon). Exceptions : la page `/remote/`, ses fichiers et l'appairage. Désactivable dans Téléphone › « Ne plus demander de code ». |
| **Origine** (`origin_guard`) | Les POST et le WebSocket sont refusés (403) si l'en-tête `Origin` n'est pas l'adresse du serveur. |
| **Nom d'hôte** | Seuls `localhost`, le nom de la machine, un nom `.local` ou une adresse IP sont acceptés (403 sinon). |
| **Fichiers** | `path` est toujours résolu dans les dossiers autorisés (`Media.resolve`). |

### Erreurs

| Code | Sens |
|---|---|
| 400 | paramètre manquant ou invalide |
| 401 | code d'accès requis : `{"error": "code requis", "pair": true}` |
| 403 | route réservée à la TV, origine, nom d'hôte ou dossier refusé, code d'appairage incorrect |
| 404 | fichier ou flux introuvable |
| 429 | trop d'essais de code : attendre une minute |
| 502 | le service extérieur (YouTube, RTS, RTP, podcast…) n'a pas répondu : `{"error": …}` |
| 503 | yt-dlp n'est pas installé |

Une action refusée pour une raison normale (mise à jour déjà en cours, disque invalide…) répond 200 avec
`{"ok": false, "message": …}` ; le message peut être affiché tel quel.

En mode `--dev`, le système est simulé (`MockSystem`) : les routes système répondent sans rien modifier.

## Appairage des téléphones

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/pair/status` | — | le téléphone est-il appairé ? le code est-il exigé ? |
| POST | `/api/pair` | `{pin}` | vérifie le code (5 essais par minute et par IP), pose le cookie de jeton |
| POST | `/api/pair/reset` | — | **TV** · nouveau code, révoque tous les jetons et les appareils AirPlay |
| GET | `/api/pair/url` | `view` | **TV** · adresse de la télécommande (avec le code) pour le QR code |
| GET | `/api/qr.svg` | `data` | **TV** · QR code SVG du texte donné (par défaut : l'adresse de la télécommande) |

## État et réglages

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/state` | — | `version`, `dev`, `hostname`, `remote_url`, `remotes` (téléphones connectés), `config`, `volume`, `airplay`, `live` (démarré sur la clé), `install_mode`, `sleep_test`, etc. |
| GET / POST | `/api/shell/ready` | — | POST : l'interface signale qu'elle est affichée ; GET : heure de ce signal, en texte (0 : pas encore affichée) |
| GET | `/api/config` | — | tous les réglages (voir `server/chablais/config.py`) |
| POST | `/api/config` | objet partiel | fusionne et enregistre, diffuse `config` aux écrans |
| POST | `/api/config/reset` | `{section}` | remet une section aux valeurs par défaut ; pour toute la TV, voir `/api/system/reset` |

## Système

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/system/info` | — | matériel, versions, adresse IP, `times` (durées de démarrage) |
| GET | `/api/system/stats` | — | processeur, mémoire, disque, température, durée de fonctionnement (Infos système) |
| GET / POST | `/api/system/volume` | `{level}`, `{delta}`, `{mute}`, `{toggle_mute}` | lit ou règle le volume (PipeWire, sinon ALSA) |
| GET / POST | `/api/system/audio` | `{output}`, `{balance}` (−100 à gauche, 100 à droite), `{channel, on}` | sorties, équilibre et haut-parleurs (PipeWire) |
| POST | `/api/system/power` | `{action}` : `screen_off`, `suspend` (mise en veille), `restart_shell`, `reboot`, `poweroff` | alimentation ; `suspend` ne répond qu'au réveil |
| POST | `/api/system/reset` | — | **TV** · réinitialise la TV : efface réglages, historiques, téléphones appairés et comptes ouverts, puis redémarre. Les fichiers personnels, le Wi-Fi et la version installée restent |
| GET | `/api/system/sleep-test` | — | test de mise en veille (anciennes puces Radeon) : `available`, `fix` (correction gardée), `test` (essai en cours) |
| POST | `/api/system/sleep-test` | `{action}` : `start`, `sleep`, `answer` + `{good}`, `keep` + `{fix}`, `stop` | **TV** · déroule le test ; `sleep` ne répond qu'au réveil |
| GET | `/api/system/update/check` | — | `current`, `latest`, `available` (version plus récente), `full` (elle demande la mise à jour complète), `error` |
| GET | `/api/system/update` | — | avancement : `state` (`idle`, `running`, `done`, `error`), `pct`, `step` |
| POST | `/api/system/update` | `{full}` (facultatif) | **TV** · lance la mise à jour ; `full: true` refait la mise à jour complète même si la version est déjà installée |
| POST | `/api/system/update-ytdlp` | — | met yt-dlp à jour |
| GET | `/api/network/status` | — | connexion active, adresse IP, signal |
| GET | `/api/network/wifi` | — | réseaux Wi-Fi visibles |
| POST | `/api/network/connect` | `{ssid, password}` | se connecte (nmcli) |
| GET | `/api/display/modes` | — | résolutions disponibles (xrandr) |
| POST | `/api/display/mode` | `{mode}` | change de résolution |

## Installation (session live uniquement)

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/install/disks` | — | disques internes candidats, `chablais` : Chablais OS déjà installé dessus |
| POST | `/api/install/start` | `{disk, hostname, lang, refind, update}` | lance `chablais-install` et **efface le disque**, sauf avec `update: true` (met à jour un Chablais OS existant) |
| GET | `/api/install/status` | — | `state` (`idle`, `running`, `done`, `error`), `pct`, `step`, `detail`, `eta`, `log` ; aussi diffusée par le message `install` |

## Fichiers et médias

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/files/roots` | — | dossiers de départ : dossier personnel, clés USB et disques |
| GET | `/api/files/list` | `path` | contenu d'un dossier |
| GET | `/api/files/raw` | `path` | le fichier lui-même (lecture par plages) |
| GET | `/api/media/library` | `kind` : `videos` (défaut), `music`, `photos` | bibliothèque indexée |
| GET | `/api/media/cover` | `path` | pochette d'un fichier audio |

## YouTube (yt-dlp)

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/yt/home` | — | rayons de l'accueil, abonnements, historique |
| GET | `/api/yt/shelf` | `id` | un rayon |
| GET | `/api/yt/shorts` | `topic` ou `channel` | Shorts d'un thème ou d'une chaîne ; `topics` : thèmes proposés |
| GET | `/api/yt/search` | `q`, `limit` | recherche |
| GET | `/api/yt/suggest` | `q` | suggestions ; sans `q`, dernières recherches |
| GET | `/api/yt/channel` | `id` (`UC…` ou `@nom`) | page d'une chaîne : infos, dernières vidéos, `tabs` (onglets disponibles) |
| GET | `/api/yt/channel/tab` | `id` (`UC…`), `tab` : `videos`, `shorts`, `streams`, `releases`, `podcasts`, `playlists` | contenu d'un onglet : vidéos ou listes de lecture |
| GET | `/api/yt/playlist` | `id` | vidéos d'une liste de lecture (100 max.) |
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
| GET | `/api/browser/search` | `q` | recherche web (SearXNG intégré, sinon Tavily ou DuckDuckGo) et encadré Wikipédia (`about`) ; `limited` : seulement Wikipédia |
| POST | `/api/browser/prepare` | — | démarre SearXNG pendant la saisie |
| GET / POST | `/api/browser/key` | `{key}` | clé Tavily : enregistrée après essai, jamais renvoyée (`set` : une clé existe) ; vide : l'efface |
| GET | `/api/browser/read` | `url` | page mise en forme : `blocks` (texte, images), `links` ; `portal` : page d'accueil, surtout des liens |

## Projection

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/cast/status` | — | récepteur AirPlay disponible, recopie active, plein écran, code |
| POST | `/api/cast/forget` | — | **TV** · oublie les appareils AirPlay autorisés : chacun recevra un nouveau code |
| POST | `/api/cast/stop` | — | coupe la recopie en cours (UxPlay reste à l'écoute) |
| POST | `/api/cast/layout` | `{full: true}` ou `{full: false, x, y, w, h}` (pixels écran, min. 160×90) | place la fenêtre de recopie dans le cadre ou en plein écran |
| POST | `/api/cast/upload` | multipart (fichiers, 2 Go max. chacun) | photos et vidéos du téléphone, enregistrées dans Photos › Téléphone |
| POST | `/api/cast/link` | `{url}` | ouvre un lien (YouTube, article…) sur la TV |

## WebSocket `/ws`

Connexion : `ws://<tv>:8080/ws?role=shell|remote&name=<nom>`. Messages JSON `{"type": …}`.
Seule la TV peut se présenter comme `shell` : tout autre appareil est traité comme `remote`. « Nouveau code » ferme les
connexions des téléphones avec le code 4401.

### Du téléphone (ou de l'interface) vers le serveur

| `type` | Champs | Effet |
|---|---|---|
| `key` | `key` : `up`, `down`, `left`, `right`, `ok`, `back`, `home`, `playpause`, `prev`, `next`… | relayé à l'interface ; pendant Chrome, converti en touche pour lui, et `home` le ferme |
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
| `power_menu` | interface | bouton d'alimentation de l'ordinateur : ouvre le menu Alimentation |
| `power` | tous | action d'alimentation en cours (`action`) |
| `browser_opened`, `browser_closed` | interface | fenêtre Chrome |
| `cast` | tous | recopie AirPlay commencée ou terminée |
| `airplay_pin` | interface | code à 4 chiffres à afficher pour un nouvel appareil AirPlay (`pin`), `null` pour le masquer |
| `cast_media`, `cast_link` | interface | média ou lien envoyé par un téléphone |
| `remotes` | interface | nombre de téléphones connectés |
| `install` | interface | progression de l'installation (`status`) |
| `toast` | interface | notification à afficher |
| `buzz` | téléphones | vibration |
| `pong` | l'expéditeur | réponse à `ping` |
