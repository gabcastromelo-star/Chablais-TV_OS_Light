# Installer Chablais OS TV Light


## 1. Préparer la clé usb

Clé de 8 Go minimum. Avec [balenaEtcher](https://etcher.balena.io/) : choisir l'ISO, la clé, « Flash ».
Avec [Rufus](https://rufus.ie) : choisir **mode DD** quand il le propose (pas le mode ISO).

## 2.1 Démarrer l'iMac sur la clé

1. Brancher la clé (de préférence directement sur l'iMac, pas sur le clavier).
2. Allumer en maintenant **Alt (⌥)** jusqu'à l'apparition du sélecteur de démarrage.
3. Choisir l'icône **« EFI Boot »** (orange).
4. Le **menu de démarrage Chablais** s'affiche et attend votre choix :

| Entrée | Effet |
|---|---|
| **Démarrer Chablais OS** | session live, sans rien installer |
| $\color{#d73a49}{\textsf{\textbf{Installer Chablais OS}}}$ | démarre directement sur l'assistant d'installation |
| **Mode sans échec (affichage de base)** | `nomodeset`, si l'écran reste noir avec le pilote Radeon |
| **Démarrer un autre système (macOS…)** | rend la main au firmware Apple |

   Puis le splash Chablais et l'interface (≈ 40 s).

Clavier USB non-Apple : la touche Alt correspond à ⌥. Clavier sans fil Bluetooth : il ne fonctionne pas au
sélecteur de démarrage sur ce modèle, utilisez un clavier filaire.

En session live, tout fonctionne mais rien n'est conservé à l'arrêt.

## 2.2 Démarrer un PC sur la clé

1. Brancher la clé (de préférence directement sur un port USB de l'ordinateur, pas sur un hub).
2. Allumer et ouvrir le **menu de boot** : selon la marque, appuyer immédiatement sur la touche prévue — **F12** (Dell, Lenovo, Acer), **F9** (HP), **F8** (Asus), **Échap** (certains modèles), ou **F2/Suppr** pour entrer dans le BIOS/UEFI si le menu de boot n'apparaît pas.
3. Dans le menu de boot du firmware, choisir l'entrée correspondant à la clé USB (le nom de la clé apparaît, ex. « Chablais »).
4. Le **menu de démarrage Chablais** s'affiche et attend votre choix :

| Entrée | Effet |
|---|---|
| **Démarrer Chablais OS** | session live, sans rien installer |
| $\color{#d73a49}{\textsf{\textbf{Installer Chablais OS}}}$ | démarre directement sur l'assistant d'installation |
| **Mode sans échec (affichage de base)** | `nomodeset`, si l'écran reste noir (problème de pilote graphique) |
| **Démarrer un autre système** | rend la main au firmware (BIOS/UEFI) |

   Puis le splash Chablais et l'interface (≈ 40 s, parfois jusqu'à 5 minutes).

Clavier USB : la touche correspondante (F8, F9, F12…) doit être pressée dès l'allumage, plusieurs fois si besoin. Sur un ordinateur portable, le clavier intégré fonctionne dès le menu de boot.

En session live, tout fonctionne mais rien n'est conservé à l'arrêt.

## 3. Installer sur le disque interne

Suivez ensuite les instructions d'installation en passant par les étapes Réseau; Nom; Disque; Options puis assisté au statut d'installation: Installation. 

## 4. rEFInd (facultatif)

[rEFInd](https://www.rodsbooks.com/refind/) remplace le sélecteur Alt par un menu graphique. C'est utile en
double démarrage macOS / Chablais OS.

## 5. Matériel de l'iMac utilisé pour les tests

| Élément | État | Remarque |
|---|---|---|
| Radeon HD 2600 Pro | ✔ pilote `radeon` (KMS) + Mesa r600 | `firmware-amd-graphics` indispensable, sinon écran noir ou 1024×768 |
| Résolution native | ✔ 1680×1050 (20") / 1920×1200 (24") | forcer dans `/etc/chablais/kiosk.conf` (`MODE=`) ou Paramètres → Affichage et lecture |
| Wi-Fi Atheros ou Broadcom | ✔ `ath9k`, ou `b43` (micrologiciel téléchargé au premier démarrage relié par câble) | réglage dans Paramètres → Réseau ou depuis la télécommande |
| Son ALC885 | ✔ `snd-hda-intel` | si muet : `/etc/modprobe.d/chablais-imac.conf`, décommenter `model=imac24` |
| Apple Remote | ✔ module `appleir` | dans les menus : + / − = ↑ ↓, ◀◀ ▶▶ = ← →, ▶‖ = OK, Menu = retour ; en lecture : volume, avance, pause (Paramètres → Personnalisation → Navigation Apple Remote) |
| Bluetooth | ✔ `btusb` | claviers et manettes Bluetooth |
| Caméra iSight | ✗ | inutile pour une TV |
| Éteindre / rallumer | ✔ extinction et démarrage complets | rallumage par le bouton d'alimentation. Extinction automatique dans Paramètres › Affichage |
| Recopie AirPlay | ✔ UxPlay 1.71.1 | décodage H.264 logiciel (`-avdec`), sortie X11 simple ; code demandé aux iPhone |

YouTube passe par son lecteur officiel, affiché en 720p par défaut (Paramètres › Affichage et lecture).
Si les vidéos saccadent sur un ordinateur ancien, choisissez 480p.

## 6. Utilisation quotidienne

Le mode d'emploi complet est dans [GUIDE.pdf](GUIDE.pdf). L'essentiel :

- **Télécommande du téléphone** : même Wi-Fi que l'iMac, scanner le QR code de l'app « Téléphone »
  (onglet Télécommande) ou ouvrir `http://chablais.local:8080/remote`, puis saisir le **code** affiché sur la TV
  (inclus dans le QR code). Ajouter la page à l'écran d'accueil.
- **Recopie d'un iPhone** : Centre de contrôle › Recopie de l'écran › nom de la TV, puis le code (une fois).
- **Netflix, Disney+, Sunrise TV, Spotify** : au premier lancement, se connecter avec le clavier du téléphone.
  La session est conservée dans `~/.local/share/chablais/browser`. La touche Accueil ferme la fenêtre.
- **Médias locaux** : copier dans `/home/chablais/Vidéos`, `Musique`, `Images`, ou brancher une clé USB.
- **Mises à jour** : Chablais OS et Debian, avec le bouton de mise à jour (Paramètres › Système).

## Dépannage

| Symptôme | Solution |
|---|---|
| Interface lente | Paramètres → Affichage et lecture → Effets visuels « Économie » (désactive flous et animations coûteuses) |
| YouTube : une recherche ne trouve rien | Elle porte sur les vidéos récentes de vos chaînes ; « Chercher sur youtube.com » cherche partout |
