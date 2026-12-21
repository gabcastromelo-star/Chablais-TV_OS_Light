# Développer Chablais OS

Ce guide explique comment travailler sur le projet sans iMac, comment il est organisé et quelles règles
le code respecte.

## Le principe à garder en tête

Chablais OS vise un **iMac mid-2007** : Core 2 Duo 2 GHz, 4 Go de RAM, Radeon HD 2600 sans décodage vidéo
utilisable, EFI 32 bits. Tout doit rester **fluide sur ce matériel** et **pilotable avec six touches**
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
| <http://localhost:8080/?install> | l'assistant d'installation (simulé) |

Le mode `--dev` remplace le système par `MockSystem` (volume, Wi-Fi, écran, alimentation simulés), fournit
une bibliothèque de démonstration et enregistre son état dans `server/.devstate/` (ignoré par git).
YouTube, la radio, la météo, les podcasts, RTS et RTP sont réels si le PC a Internet. mpv, Google Chrome et
AirPlay n'existent pas en mode dev : les services s'ouvrent dans un nouvel onglet.

Clavier : flèches · Entrée = OK · Échap ou Retour arrière = retour · Origine ou F1 = accueil ·
Espace = lecture/pause. La souris fonctionne aussi.

Après une modification Python, relancez le serveur. Après une modification JS ou CSS, rechargez la page.

## Organisation du code

```
shell/                    interface TV (servie telle quelle, sans compilation)
  index.html              point d'entrée
  css/                    theme.css → shell.css → components.css → apps.css (dans cet ordre)
  js/main.js              importe le cœur puis chaque application
  js/core/                os.js (registre d'apps, calques), nav.js (navigation spatiale, clavier),
                          api.js (REST + WebSocket, bus d'événements), ui.js (dialogues, clavier virtuel,
                          toasts), player.js (lecteur vidéo), dom.js (fonction h), icons.js
  js/apps/                une application par fichier
  vendor/                 hls.js (Apache-2.0)
remote/                   télécommande du téléphone (index.html, remote.js, remote.css, manifeste PWA)
server/chablais/
  app.py                  routes REST, WebSocket, middlewares de sécurité
  system.py               Linux réel (PipeWire, nmcli, xrandr, systemctl) et MockSystem
  youtube.py              yt-dlp : recherche, chaînes, flux
  broadcasters.py         RTS (SRG) et RTP
  feeds.py                météo, radio, podcasts, sport, actualités
  media.py                bibliothèque locale et fichiers
  player.py               mpv (IPC JSON) et Google Chrome (CDP)
  cast.py                 AirPlay (UxPlay)
  hotkeys.py              touches multimédia lues dans /dev/input
  installer.py            pilotage de chablais-install
  config.py               réglages persistants
  mpv/                    OSC Lua et raccourcis de mpv
build/
  build.ps1, build-docker.sh, build.sh   construction de l'ISO
  config/                 arborescence live-build : paquets, hooks, fichiers copiés dans le système
  vm/create-vm.ps1        VM VirtualBox bridée comme l'iMac
docs/                     GUIDE, INSTALL, DESIGN, API
```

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

2. Ajoutez `import './apps/monapp.js';` dans `shell/js/main.js`.
3. Tout élément cliquable porte la classe **`.f`** (focusable) : la navigation spatiale le trouve seule.
   Un conteneur `data-group` regroupe une rangée (mémoire du focus).
4. `ctx.push(node, { title })` et `ctx.pop()` gèrent les sous-pages ; `ctx.slot` reçoit des boutons
   dans l'en-tête. Pour un onglet d'une autre app, déclarez `parent: 'media'` (l'app parente reçoit `{ tab }`).

Côté serveur, ajoutez la route dans `app.py` (décorateur `@routes.get` / `@routes.post`) et documentez-la
dans [API.md](API.md).

## Conventions

- **Langue** : interface, commentaires et documentation en français.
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
4. passez en effets **Économie** (Paramètres › Affichage) pour vérifier le rendu de l'iMac ;
5. pour ce qui touche le système (installateur, systemd, AirPlay, mpv), construisez l'ISO et testez dans
   VirtualBox (`build/vm/create-vm.ps1`) ou sur le matériel.

## Contributions

Le projet n'accepte pas de contributions extérieures (ni issues ni pull requests). La licence
**GNU GPL version 3** ([LICENSE](../LICENSE)) vous permet en revanche d'en faire votre propre copie
(fork) et de la modifier, à condition que toute version redistribuée reste sous GPL-3.0 avec son code source.
