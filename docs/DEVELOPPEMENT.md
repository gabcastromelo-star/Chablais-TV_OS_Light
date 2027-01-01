# Développer Chablais OS

Ce guide explique comment travailler sur le projet sans iMac, comment il est organisé et quelles règles
le code respecte. Il décrit la version **1.1.0-beta**.

## Le principe à garder en tête

Chablais OS fonctionne sur les PC et les Mac 64 bits. La machine de référence est la plus lente : un
**iMac mid-2007** (Core 2 Duo 2 GHz, 4 Go de RAM, Radeon HD 2600 sans décodage vidéo utilisable, EFI 32 bits).
Tout doit rester **fluide sur ce matériel** et **pilotable avec six touches**
(flèches, OK, retour) depuis le canapé. Une fonction qui demande une souris ou qui fait ramer l'interface
ne sera pas acceptée telle quelle.

## Environnement de développement

Prérequis : Python 3.11 ou plus récent, un navigateur Chromium ou Chrome. Docker seulement pour construire l'ISO.

```powershell
pip install -r server/requirements.txt
.\dev.ps1                 # ou : cd server ; python -m chablais --dev
```

| Adresse | Rôle |
|---|---|
| <http://localhost:8080/> | l'interface TV |
| <http://localhost:8080/remote/> | la télécommande du téléphone (à ouvrir dans un autre onglet ou sur un téléphone du même réseau) |
| <http://localhost:8080/?app=youtube> | l'interface, ouverte directement sur une application |
| <http://localhost:8080/?install> | l'assistant d'installation (simulé) |

Depuis un autre appareil, seule la télécommande s'ouvre : l'interface TV n'est servie qu'à l'ordinateur lui-même.
Le code à 4 chiffres est affiché dans l'application Téléphone.

Le mode `--dev` remplace le système par `MockSystem` (volume, Wi-Fi, écran, alimentation simulés), fournit
une bibliothèque de démonstration et enregistre son état dans `server/.devstate/` (ignoré par git ; autre
dossier avec la variable `CHABLAIS_DATA`). Installation et mise à jour y sont simulées aussi.
YouTube, la radio, la météo, les podcasts et la RTS sont réels si le PC a Internet. Google Chrome et
AirPlay n'existent pas en mode dev : les services s'ouvrent dans un nouvel onglet.

Clavier : flèches · Entrée = OK · Échap = retour · Origine ou F1 = accueil ·
Espace = lecture/pause · F2 = recherche. La souris fonctionne aussi.

Après une modification Python, relancez le serveur. Après une modification JS ou CSS, rechargez la page.

## Organisation du code

```
shell/                    interface TV (servie telle quelle, sans compilation)
  index.html              point d'entrée
  css/                    theme.css → shell.css → components.css → apps.css (dans cet ordre)
  js/main.js              importe le cœur puis chaque application
  js/home.js              accueil et widgets
  js/installer.js         assistant d'installation
  js/sleeptest.js         « Tester la mise en veille »
  js/core/                os.js (registre d'apps, calques), nav.js (navigation spatiale, clavier),
                          api.js (REST + WebSocket, bus d'événements), ui.js (dialogues, clavier virtuel,
                          toasts), player.js (lecteur vidéo), audio.js (musique et radio en fond),
                          sfx.js (sons des jeux), hls.js (directs), dom.js (fonction h), icons.js,
                          brandicons.js (logos des services)
  js/apps/                une application par fichier ; `_…` : code partagé entre plusieurs
  vendor/                 hls.js (Apache-2.0)
remote/                   télécommande du téléphone (index.html, remote.js, remote.css, manifeste PWA)
server/chablais/
  app.py                  routes REST, WebSocket, middlewares de sécurité
  audio.py                sorties, équilibre et haut-parleurs (PipeWire)
  system.py               Linux réel (PipeWire, nmcli, xrandr, systemctl) et MockSystem
  youtube.py              flux publics des chaînes : nouveautés, Shorts, recherche (sans clé)
  broadcasters.py         RTS (SRG)
  feeds.py                météo, radio, podcasts, sport, actualités
  searx.py, searxng.yml   moteur de recherche du Navigateur (SearXNG)
  media.py                bibliothèque locale et fichiers
  player.py               Google Chrome (CDP) et pointeur
  cast.py                 AirPlay (UxPlay)
  hotkeys.py              touches multimédia et bouton d'alimentation lus dans /dev/input
  installer.py            pilotage de chablais-install
  updater.py              pilotage de chablais-update
  sleeptest.py            essai des corrections d'image après une veille
  boottime.py             durée du dernier démarrage (Infos système)
  devdata.py              médias de démonstration du mode dev
  config.py               réglages persistants et leurs valeurs par défaut
build/
  build.ps1, build-docker.sh, build.sh   construction de l'ISO
  hybrid.sh               rend l'ISO démarrable depuis une clé USB (BIOS, EFI 32 et 64 bits)
  grub-theme.sh           images et polices du menu de démarrage
  config/                 arborescence live-build : paquets, hooks, fichiers copiés dans le système
                          (includes.chroot/usr/local/bin : les programmes chablais-*)
docs/                     GUIDE, INSTALL, DESIGN, API
```

## Langues

Le français est la langue des sources : **la clé d'une traduction est le texte français**, avec des repères
nommés (`t('{n} titres', { n })`). Quand un même mot a deux sens, la clé porte un contexte, retiré à
l'affichage en français : `t('taille::Petite')`.

- `shell/langues/en.json` : anglais, livré avec le système ;
- `langues/<code>.json` (`de`, `it`, `es`, `pt`, `nl`, `zh`) : téléchargées par les TV, **jamais livrées
  dans l'image**. Une correction poussée sur `main` arrive sur les TV au rafraîchissement suivant (au plus
  une semaine, ou après une mise à jour). En mode dev, elles sont lues dans le dépôt.
- ordre de recherche : langue choisie, puis anglais, puis le français.

Dans le code : `t('…')` (ou `tx` pour du HTML, toujours échappé) avec un texte **littéral** ; `N_('…')` pour
marquer un texte rangé dans un tableau ou produit par le serveur, que l'interface traduit avec `tr()`. Les
messages de `chablais-install` et `chablais-update` restent en français dans les scripts : ajoutez-les à
`shell/js/core/messages.js`. Dates et nombres suivent `locale` (de `i18n.js`), jamais `'fr-FR'` en dur.

Pour ajouter ou corriger un texte, modifiez les 7 fichiers puis lancez `python build/verifier-langues.py` :
il signale les clés manquantes ou inutilisées et les repères différents (`--cles` liste les clés).
Les traductions sont affichées comme du texte : n'y mettez pas de HTML, sauf les `<b>` et `<br>` déjà
présents dans la clé.

## Ajouter une application

1. Créez `shell/js/apps/monapp.js` :

   ```js
   import { h } from '../core/dom.js';
   import { os } from '../core/os.js';
   import { api } from '../core/api.js';

   os.register({
     id: 'monapp', name: 'Mon app', icon: 'grid', order: 30,
     tile: 'linear-gradient(140deg,#5fd08f,#1d9152)', shadow: 'rgba(29,145,82,.3)',
     create(ctx) {
       ctx.setSub('Sous-titre');
       ctx.body.append(h('button.btn.f', { onclick: () => alert('OK') }, 'Bouton'));
       return {
         onShow(args) {},             // l'app passe au premier plan
         onArgs(args) {},             // relancée avec des arguments (ex. { tab: 'x' })
         onBack() { return ctx.pop(); },   // true = retour géré, false = retour à l'accueil
         onKey(action, el) { return false; }, // true = touche consommée (jeux)
         onHide() {},
       };
     },
   });
   ```

2. Ajoutez `import './apps/monapp.js';` dans `shell/js/main.js`. L'app apparaît sur l'accueil, à la suite des
   autres ; l'utilisateur peut la déplacer ou la masquer (Paramètres › Accueil).
3. Tout élément cliquable porte la classe **`.f`** (focusable) : la navigation spatiale le trouve seule.
   Un conteneur `data-group` regroupe une rangée (mémoire du focus).
4. `ctx.push(node, { title })` et `ctx.pop()` gèrent les sous-pages ; `ctx.slot` reçoit des boutons
   dans l'en-tête. Pour un onglet d'une autre app, déclarez `parent: 'media'` (l'app parente reçoit `{ tab }`).

Côté serveur, ajoutez la route dans `app.py` (décorateur `@routes.get` / `@routes.post`) et documentez-la
dans [API.md](API.md). Une route qui touche au système ou à la sécurité et n'a pas à être appelée depuis un
téléphone commence par `if not is_local(req): raise web.HTTPForbidden()`. Un nouveau réglage s'ajoute avec sa
valeur par défaut dans `DEFAULTS` (`config.py`) et s'enregistre avec `POST /api/config`.

## Conventions

- **Langue** : interface, commentaires et documentation en français.
- **Apparence** : couleurs, arrondis et durées viennent des variables de `theme.css` ; voir
  [DESIGN.md](DESIGN.md#identité-visuelle).
- **Pas de framework ni de dépendance de build** pour l'interface. Une nouvelle dépendance Python doit être
  disponible dans Debian 12 ou installable par pip sans compilation.
- **Performances** : animer seulement `transform` et `opacity` ; pas de grandes ombres floues ni de
  `backdrop-filter` en mode Économie (`.fx-eco`) ; pas de minuterie rapide quand rien n'est affiché.
- **Accessibilité télécommande** : chaque écran doit être utilisable avec flèches, OK et retour ; retour
  ferme toujours ce qui est ouvert avant de quitter l'app.
- **Sécurité** : toute route qui agit sur le système passe par les middlewares existants (`phone_guard`,
  `origin_guard`) ; aucun chemin de fichier venant du client n'est utilisé sans `Media.resolve`.
- Python : `python -m pyflakes server/chablais` doit être propre. JS : `node --check fichier.js`.
- Scripts shell : `bash -n` (ou `sh -n`) doit passer ; fins de ligne LF (voir `.gitattributes`).

## Tester

Il n'y a pas encore de suite de tests automatiques. Avant de proposer une modification :

1. vérifiez la syntaxe (`pyflakes`, `node --check`, `bash -n`) ;
2. testez en mode dev, **au clavier uniquement**, l'écran modifié et le retour à l'accueil ;
3. testez la télécommande du téléphone si la modification la concerne ;
4. passez en effets **Économie** (Paramètres › Affichage et lecture) pour vérifier le rendu de l'iMac ;
5. pour ce qui touche le système (installateur, systemd, AirPlay), construisez l'ISO et testez dans
   une machine virtuelle (VirtualBox, QEMU) ou sur le matériel. Le Wi-Fi, la mise en veille et
   l'accélération graphique ne se vérifient que sur une vraie machine.

## Construire l'image ISO

Il faut Docker (Docker Desktop sous Windows). L'image est écrite dans `build/out/`, avec son empreinte
`.sha256` et le journal `build.log`.

```powershell
.\build\build.ps1          # sous Linux, macOS ou WSL : ./build/build-docker.sh
```

La première construction crée l'image Docker `chablais-builder` et remplit le volume
`chablais-build-cache` ; les suivantes sont plus rapides. L'option `-Chrome` (ou `CHROME=1`) intègre Google
Chrome : cette image est réservée à un **usage personnel**, elle ne doit pas être redistribuée.

## Publier une version

1. Changez `__version__` dans `server/chablais/__init__.py` : c'est le seul endroit. Format : `1.2.3` ou `1.2.3-beta`.
2. Si la version modifie ce que la mise à jour normale ne remplace pas (noyau, GRUB, initramfs, fichiers de `/etc`
   hors services `chablais-*`), augmentez de 1 le numéro de `/etc/chablais/systeme`
   (`build/config/includes.chroot/etc/chablais/systeme`). Les TV proposeront alors la mise à jour complète.
3. Construisez l'ISO et testez-la.
4. Créez la release GitHub avec l'étiquette `v` + version, et joignez l'ISO et son `.sha256`. Le nom de l'ISO doit
   finir par `-amd64.iso` : c'est ainsi que les TV la trouvent.

Une TV en version stable ne reçoit que la release marquée « Latest ». Une TV en version bêta reçoit la plus récente,
bêta ou stable. Les brouillons ne sont vus par aucune TV, et le dépôt doit être public pour que les mises à jour
fonctionnent.

## Contributions

Le projet n'accepte pas de contributions extérieures (ni issues ni pull requests). La licence
**GNU GPL version 3** ([LICENSE](../LICENSE)) vous permet en revanche d'en faire votre propre copie
(fork) et de la modifier, à condition que toute version redistribuée reste sous GPL-3.0 avec son code source.
