# Installer Chablais OS TV Light


## 1. Préparer la clé usb

Clé de 8 Go minimum. Avec [balenaEtcher](https://etcher.balena.io/) : choisir l'ISO, la clé, « Flash ».
Avec [Rufus](https://rufus.ie) : choisir **mode DD** quand il le propose (pas le mode ISO).

## 2.1 Démarrer l'iMac sur la clé

1. Brancher la clé (de préférence directement sur l'iMac, pas sur le clavier).
2. Allumer en maintenant **Alt (⌥)** jusqu'à l'apparition du sélecteur de démarrage.
3. Choisir l'icône **« EFI Boot »** (orange).
4. Le **menu de démarrage Chablais** s'affiche :

| Entrée | Effet |
|---|---|
| **Démarrer Chablais OS** | session live (choisie seule après 6 s) |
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
4. Le **menu de démarrage Chablais** s'affiche :

| Entrée | Effet |
|---|---|
| **Démarrer Chablais OS** | session live (choisie seule après 6 s) |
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
| Résolution native | ✔ 1680×1050 (20") / 1920×1200 (24") | forcer dans `/etc/chablais/kiosk.conf` (`MODE=`) ou Paramètres → Affichage |
| Wi-Fi Atheros AR5418 | ✔ `ath9k` | réglage dans Paramètres → Réseau ou depuis la télécommande |
| Son ALC885 | ✔ `snd-hda-intel` | si muet : `/etc/modprobe.d/chablais-imac.conf`, décommenter `model=imac24` |
| Apple Remote | ✔ module `appleir` | dans les menus : + / − = ↑ ↓, ◀◀ ▶▶ = ← →, ▶‖ = OK, Menu = retour ; en lecture : volume, avance, pause (Paramètres → Personnalisation → Navigation Apple Remote) |
| Bluetooth | ✔ `btusb` | claviers et manettes Bluetooth |
| Caméra iSight | ✗ | inutile pour une TV |
| Veille / réveil | ✔ veille prolongée (hibernation) | mémoire écrite sur le disque, iMac éteint (ventilateurs et disque arrêtés) ; réveil par le bouton d'alimentation. Veille automatique dans Paramètres › Affichage |
| Recopie AirPlay | ✔ UxPlay 1.71.1 | décodage H.264 logiciel (`-avdec`), sortie X11 simple ; code demandé aux iPhone |

Décodage vidéo : mpv tente le décodage matériel (`hwdec=auto-safe`) et revient au logiciel s'il échoue.
Le lecteur intégré et mpv lisent YouTube jusqu'à la qualité choisie (720p par défaut, 1080p et 1440p possibles).
Le 1080p H.264 est jouable mais peut saccader ; le VP9 (seul format du 1440p) et l'AV1 sont trop lourds pour un
Core 2 Duo : jusqu'en 1080p, seul le H.264 (avc1) est utilisé.

## 8. Utilisation quotidienne

Le mode d'emploi complet est dans [GUIDE.md](GUIDE.md). L'essentiel :

- **Télécommande du téléphone** : même Wi-Fi que l'iMac, scanner le QR code de l'app « Téléphone »
  (onglet Télécommande) ou ouvrir `http://chablais.local:8080/remote`, puis saisir le **code** affiché sur la TV
  (inclus dans le QR code). Ajouter la page à l'écran d'accueil.
- **Recopie d'un iPhone** : Centre de contrôle › Recopie de l'écran › nom de la TV, puis le code (une fois).
- **Netflix, Disney+, Sunrise TV, Spotify** : au premier lancement, se connecter avec le clavier du téléphone.
  La session est conservée dans `~/.local/share/chablais/browser`. La touche Accueil ferme la fenêtre.
- **Médias locaux** : copier dans `/home/chablais/Vidéos`, `Musique`, `Images`, ou brancher une clé USB.
- **Mises à jour** : yt-dlp se met à jour chaque jour (timer systemd). Chablais OS : clé USB de la nouvelle
  version › « Installer Chablais OS sur ce Mac » › **Mettre à jour**. Debian : `sudo apt update && sudo apt upgrade`.
- **Accès SSH** (désactivé par défaut) : `sudo systemctl enable --now ssh`. Changez d'abord le mot de passe du
  compte `chablais` (`passwd`), qui vaut `chablais` par défaut.

## VirtualBox

Pour tester avant de toucher à l'iMac :

```powershell
.\build\vm\create-vm.ps1            # crée et démarre la VM avec la dernière ISO
.\build\vm\create-vm.ps1 -Force     # la recrée
.\build\vm\create-vm.ps1 -CpuCap 35 # ajuste le bridage CPU
```

| iMac mid-2007 | VM |
|---|---|
| Core 2 Duo T7300, 2 × 2 GHz | 2 vCPU, `cpu-execution-cap` 25 % (un cœur d'i5-12450HX ≈ 4 à 4,5× un cœur Merom) |
| 4 Go DDR2 | 4096 Mo |
| EFI 32 bits | `--firmware efi32` : démarre par `BOOTIA32.EFI`, exactement comme l'iMac |
| Radeon HD 2600 Pro 256 Mo | VMSVGA 128 Mo + 3D |
| SATA 7200 tr/min | AHCI, groupe de bande passante limité à 60 Mo/s |
| Écran 1680×1050 | indication de mode 1680×1050 |
| Wi-Fi | carte réseau en pont : la télécommande du téléphone fonctionne comme sur l'iMac |

Limites : VirtualBox ne sait pas brider la carte graphique, la 3D de la VM reste plus rapide que la HD 2600,
et le décodage vidéo matériel (UVD) n'existe pas dans la VM, où il est remplacé par du logiciel. La fluidité
de l'interface est donc un peu optimiste et la lecture vidéo un peu pessimiste. Le bridage CPU s'ajuste avec
`-CpuCap`. Pour un PC plus lent que l'i5-12450HX, montez-le (35–45).

Dans la VM : session live, ou entrée **« Installer Chablais OS sur ce Mac »** du menu de démarrage pour
l'installer sur le disque virtuel de 40 Go. Ensuite, retirer l'ISO (Périphériques → Lecteurs optiques) et
redémarrer.

## Dépannage

| Symptôme | Solution |
|---|---|
| La clé n'apparaît pas au sélecteur Alt | recréer la clé en mode DD, essayer un autre port USB, attendre 10 s au sélecteur |
| Écran noir après GRUB | au menu GRUB, `e` puis ajouter `nomodeset` à la ligne `linux` ; vérifier `firmware-amd-graphics` |
| Interface lente | Paramètres → Personnalisation → Effets « Économie » (désactive flous et animations coûteuses) |
| YouTube « Lecture impossible » | Paramètres → Système → « Mettre à jour le moteur YouTube » ; vérifier `deno --version` |
| Netflix, Disney+, Sunrise TV, Spotify chargent en boucle ou « pas de streaming possible » | Google Chrome absent (Chromium n'a pas Widevine) : ISO construite avec `-Chrome`, ou `sudo chablais-firstboot` (réseau requis). L'app du service affiche « Lecture protégée » si Chrome est là, « Google Chrome requis » sinon |
| Le téléphone redemande le code | le code a été changé sur la TV (« Nouveau code ») : saisir le nouveau, affiché dans Téléphone › Projection |
| L'iPhone ne voit pas la TV | même Wi-Fi ; Paramètres › Réseau › Recopie AirPlay activée ; `journalctl -u chablais-server -b \| grep -i uxplay` |
| La recopie reste dans un coin de l'écran | appuyer sur Plein écran ; vérifier que `xdotool` est installé |
| Pas de son | `wpctl status`, puis modèle ALC885 dans `/etc/modprobe.d/chablais-imac.conf` |
| Journaux | `journalctl -u chablais-server -u chablais-kiosk -b` |
