# API du serveur Chablais

`chablais-server` (Python aiohttp, port **8080**) sert l'interface TV (`/`), la télécommande (`/remote`), une
API REST sous `/api/` et un WebSocket temps réel sur `/ws`. Le code est dans `server/chablais/app.py`.

Toutes les réponses sont en JSON sauf mention contraire. Les corps de requête POST sont en JSON.
Cette page décrit la version **1.1.0-beta**.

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
| 403 | route réservée à la TV, origine, nom d'hôte ou dossier refusé, code d'appairage incorrect, accord YouTube pas encore donné |
| 404 | fichier ou flux introuvable |
| 429 | trop d'essais de code : attendre une minute |
| 502 | le service extérieur (YouTube, RTS, podcast…) n'a pas répondu : `{"error": …}` |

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

## Langues

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/i18n` | `lang` (facultatif) | `{lang, shown, ready, dict}` : traductions de la langue (complétées par l'anglais). Accessible sans appairage. |
| POST | `/api/i18n/download` | `{lang}` | télécharge la langue sans la choisir (installateur) ; `{ok}` |
| POST | `/api/language` | `{lang}` | la télécharge si besoin puis l'applique ; en cas d'échec `{ok: false, message}` et rien ne change |

`lang` : `fr`, `en`, `de`, `it`, `es`, `pt`, `nl` ou `zh`. La langue choisie est le réglage `language` de la
configuration ; un changement diffuse `config`, et le message `language` annonce qu'une langue qui
manquait vient d'arriver.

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

## YouTube (flux publics des chaînes)

Rien n'est demandé à YouTube avant l'accord donné sur la TV : jusque-là, `home`, `latest`, `search`, `channel` et `video`
répondent 403 avec `{"error": …, "consent": false}`. Les listes viennent du flux public de chaque chaîne (15 dernières publications,
gardées 15 minutes) ; aucune clé, aucun compte, aucun flux vidéo.

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET / POST | `/api/yt/consent` | `{ok}` | accord ; `ok: false` le retire et efface abonnements, historique et recherches |
| GET | `/api/yt/home` | — | `subscriptions`, `suggested` (chaînes proposées), `history` |
| GET | `/api/yt/latest` | `shorts=1` (facultatif) | nouveautés des chaînes suivies, sinon des chaînes proposées ; vidéos ou Shorts |
| GET | `/api/yt/search` | `q` | recherche dans les publications récentes des chaînes suivies et proposées |
| GET | `/api/yt/suggest` | `q` | recherches déjà faites sur cette TV |
| GET | `/api/yt/channel` | `id` (`UC…` ou lien `youtube.com/channel/UC…`) | publications d'une chaîne ; `short` les distingue |
| GET | `/api/yt/video` | `id` | titre et chaîne d'une vidéo |
| POST | `/api/yt/history` | objet vidéo (`id`, `title`, `position`…) | historique et reprise |
| POST | `/api/yt/subscribe` | `{id, title, subscribe}` | abonnements locaux, sans compte |

## RTS

| Méthode | Route | Paramètres | Rôle |
|---|---|---|---|
| GET | `/api/rts/home` | — | directs, à la une, plus vus |
| GET | `/api/rts/topic` | `id` | un thème |
| GET | `/api/rts/search` | `q` | recherche |
| GET | `/api/rts/shows` | — | émissions A–Z |
| GET | `/api/rts/show` | `urn` | épisodes d'une émission |
| GET | `/api/rts/resolve` | `urn` | `embed` : adresse du lecteur officiel, vide si la RTS ne permet pas de l'intégrer ; `web` : page Play RTS ; jamais d'adresse de flux |
| POST | `/api/embed/key` | `{key, enter}` | **TV** · touche envoyée au lecteur de la RTS (`toggle`, `left`, `right`) |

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
| POST | `/api/browser/open` | `{url, name, bar}` | ouvre un service dans Google Chrome (`--app`) ; `bar` : barre « Retour à Chablais » en bas de l'écran |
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
