# Installer Chablais OS sur l'iMac mid-2007

Matériel visé : **iMac7,1** (20" ou 24", aluminium, mi-2007). Core 2 Duo T7300/T7700, 4 Go max reconnus,
Radeon HD 2600 Pro, Wi-Fi Atheros AR5418, Bluetooth Broadcom, récepteur infrarouge Apple Remote.

## 1. Le point délicat : l'EFI 32 bits

Les iMac 2006–2008 ont un **processeur 64 bits mais un firmware EFI 32 bits**. La plupart des ISO Linux
64 bits ne contiennent qu'un chargeur EFI 64 bits (`BOOTX64.EFI`) et l'iMac ne les voit pas.

L'ISO Chablais OS contient les trois chemins de démarrage :

| Chemin | Fichier | Utilisé par |
|---|---|---|
| EFI ia32 | `/EFI/boot/bootia32.efi` (GRUB i386-efi) | **iMac 2006–2008**, VirtualBox `efi32` |
| EFI x64 | `/EFI/boot/bootx64.efi` | PC et Mac récents |
| BIOS | isolinux | PC anciens, mode Boot Camp/CSM |

GRUB 32 bits charge sans problème un noyau **amd64** : tout le système est en 64 bits.
Le script de construction vérifie à la fin que `bootia32.efi` est bien présent.

## 2. Construire l'ISO

Sous Windows, avec Docker Desktop (backend WSL 2) :

```powershell
.\build\build.ps1 -Chrome    # recommandé : Google Chrome intégré à l'ISO
.\build\build.ps1            # sans Chrome (installé au premier démarrage avec Internet)
```

Sous Linux, macOS ou WSL : `./build/build-docker.sh`. Sur une Debian native : `sudo ./build/build.sh`.

> **Pourquoi `-Chrome` ?** Netflix, Disney+, Sunrise TV, Spotify et les contenus protégés de Play RTS exigent le
> module Widevine, fourni par Google Chrome et absent de Chromium. Sans Chrome intégré, il s'installe au premier
> démarrage **seulement si la TV a Internet** ; en session live il disparaît à chaque redémarrage. En attendant,
> ces services chargent en boucle sans rien afficher.

Ce que fait la construction :
- une image Docker d'outils, `chablais-builder` (live-build, cmake, bibliothèques de développement), créée à la
  première construction puis réutilisée : plus d'installation d'outils à chaque fois
- **UxPlay 1.71.1** compilé une seule fois et gardé en cache (volume `chablais-build-cache`), puis copié dans
  `/usr/local/bin/uxplay` : c'est la version qui accepte un code (`-pin`). Le paquet Debian (1.62, sans code) reste
  installé pour ses bibliothèques et greffons GStreamer
- `live-build` dans un conteneur privilégié, amd64, dépôts `main contrib non-free non-free-firmware`
- firmware : `firmware-amd-graphics` (HD 2600), `firmware-atheros`, `firmware-misc-nonfree`, `intel-microcode`
- Xorg nu + Chromium en kiosque, mpv, PipeWire, NetworkManager, avahi (`chablais.local`)
- serveur Python dans `/opt/chablais` avec un venv (`yt-dlp` à jour) et **deno** (requis par yt-dlp pour YouTube)
- services systemd, thème Plymouth, montage automatique des clés USB, installateur sur disque
- dépôt Google Chrome configuré. Chrome est installé **au premier démarrage avec réseau** (`chablais-firstboot`),
  ou intégré à l'ISO avec `.\build\build.ps1 -Chrome`

- système de fichiers compressé en **zstd niveau 15** (80 s au lieu de 154 s au niveau 19, pour 6 Mo de plus),
  pas de fichier zsync (inutile pour une clé USB)

Résultat : `build\out\chablais-os-<version>-amd64.iso` (par exemple `chablais-os-1.0.0-stable-amd64.iso`,
≈ 1,3 Go sans Chrome, 1,5 Go avec) + `.sha256`. Durée : **≈ 12 min** une fois
l'image d'outils et le cache prêts. Les étapes sont horodatées dans `build\out\build.log` (`[+ 750s] P: …`) pour
repérer ce qui prend du temps. Les paquets Debian sont gardés dans le cache entre deux constructions.

## 3. Préparer la clé USB

Clé de 4 Go minimum. Avec [balenaEtcher](https://etcher.balena.io/) : choisir l'ISO, la clé, « Flash ».
Avec Rufus : choisir **mode DD** quand il le propose (pas le mode ISO).

## 4. Démarrer l'iMac sur la clé

1. Brancher la clé (de préférence directement sur l'iMac, pas sur le clavier).
2. Allumer en maintenant **Alt (⌥)** jusqu'à l'apparition du sélecteur de démarrage.
3. Choisir l'icône **« EFI Boot »** (orange).
4. Le **menu de démarrage Chablais** s'affiche (fond clair, logo, sélection verte) :

   | Entrée | Effet |
   |---|---|
   | **Démarrer Chablais OS** | session live (choisie seule après 6 s) |
   | **Installer Chablais OS sur ce Mac** | démarre directement sur l'assistant d'installation |
   | **Mode sans échec (affichage de base)** | `nomodeset`, si l'écran reste noir avec le pilote Radeon |
   | **Démarrer un autre système (macOS…)** | rend la main au firmware Apple |

   Puis le splash Chablais et l'interface (≈ 40 s).

Clavier USB non-Apple : la touche Alt correspond à ⌥. Clavier sans fil Bluetooth : il ne fonctionne pas au
sélecteur de démarrage sur ce modèle, utilisez un clavier filaire.

En session live, tout fonctionne mais rien n'est conservé à l'arrêt.

## 5. Installer sur le disque interne

Tout se fait à la télécommande, dans l'interface Chablais : aucun écran Debian. Deux façons d'ouvrir
l'assistant :

- choisir **« Installer Chablais OS sur ce Mac »** dans le menu de démarrage ;
- ou, en session live : **Réglages → Système → Installer Chablais OS sur ce Mac**.

Si le disque choisi contient déjà Chablais OS, l'assistant propose **Mettre à jour** (réglages, Wi-Fi,
fichiers et préférences conservés) ou **Réinstaller** (tout effacer).

L'assistant enchaîne six écrans :

1. **Bienvenue** et langue du système (français, português, english, deutsch, italiano)
2. **Réseau** : choix du Wi-Fi et mot de passe au clavier virtuel (étape facultative)
3. **Nom** de la TV : il s'affiche sur la télécommande du téléphone et sur le réseau (`nom.local`)
4. **Disque** : modèle, taille et contenu actuel de chaque disque. La clé USB d'installation n'apparaît pas dans la liste.
5. **Récapitulatif**, option rEFInd, avertissement d'effacement, puis une confirmation
6. **Installation** : anneau de progression en direct, puis « Redémarrer maintenant »

En coulisses, l'assistant lance `chablais-install --progress` : le serveur suit les étapes et la copie
(rsync) et transmet l'avancement à l'écran par WebSocket. En mode développement sous Windows,
`http://localhost:8080/?install` ouvre l'assistant avec des disques fictifs et une installation simulée.

Pour les dépanneurs, l'installateur reste utilisable en ligne de commande (Ctrl+Alt+F2, identifiant
`chablais`, mot de passe `chablais`) :

```bash
sudo chablais-install            # liste les disques et demande confirmation
sudo chablais-install /dev/sda   # disque explicite
sudo chablais-install --refind   # ajoute rEFInd (voir plus bas)
```

L'installateur :
1. efface le disque et crée une table GPT : 1 Mo BIOS boot, 512 Mo EFI (FAT32), le reste en ext4
2. copie le système de la clé (≈ 5 min)
3. reprend les réglages faits en session live (Wi-Fi, préférences)
4. retire live-boot et régénère l'initramfs
5. prépare la **veille prolongée** : un fichier d'échange de la taille de la mémoire (2 à 4 Go) sur le disque,
   paramètres `resume` de GRUB, bouton d'alimentation = hibernation
6. installe GRUB en **EFI 32 bits**, en EFI 64 bits et en BIOS, en mode « removable » (`/EFI/BOOT/BOOTIA32.EFI`) :
   aucune variable NVRAM n'est nécessaire, ce qui évite les soucis classiques des Mac

Retirer la clé, redémarrer : l'iMac démarre directement sur Chablais OS. S'il affiche un dossier avec un point
d'interrogation, maintenir Alt au démarrage une fois et choisir « EFI Boot ». Pour qu'il démarre ensuite seul,
choisir le disque dans le sélecteur en maintenant **Ctrl** au moment de cliquer.

> Garder macOS à côté : l'installateur prend le disque entier. Pour un double démarrage, partitionnez d'abord
> depuis l'Utilitaire de disque de macOS, puis installez rEFInd côté macOS (voir ci-dessous).

## 6. rEFInd (facultatif)

[rEFInd](https://www.rodsbooks.com/refind/) remplace le sélecteur Alt par un menu graphique. C'est utile en
double démarrage macOS / Chablais OS.

- **Installé par Chablais** : `sudo chablais-install --refind` (télécharge le paquet `refind`, réseau requis).
  `refind-install --usedefault` place la version 32 bits (`BOOTIA32.EFI`) dans la partition EFI.
- **Depuis macOS** (10.4 à 10.11 sur cet iMac) : télécharger le zip rEFInd, puis
  `sudo ./refind-install --alldrivers`. Sur El Capitan, SIP n'existe pas sur ce modèle (10.11 n'est pas
  supporté officiellement), donc aucune manipulation de csrutil n'est nécessaire.
- Pour démarrer Chablais OS sans menu, mettre `timeout 3` et `default_selection "Chablais"` dans `refind.conf`.

## 7. Matériel de l'iMac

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
