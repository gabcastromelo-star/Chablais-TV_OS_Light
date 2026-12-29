#!/bin/bash
# Construit l'ISO Chablais OS (Debian 12 « bookworm », amd64) avec live-build.
#
# S'exécute dans un conteneur debian:bookworm privilégié (voir build.ps1 /
# build-docker.sh) ou sur une Debian/Ubuntu native en root.
#
# Image hybride : BIOS + EFI x64 + EFI ia32, tout en GRUB (menu « Chablais ») — l'iMac mid-2007
# a un firmware EFI 32 bits avec un processeur 64 bits : il démarre le
# bootia32.efi de GRUB qui charge un noyau amd64.
#
# Variables :
#   CHROME=1   intègre Google Chrome (Widevine) dans l'image — usage personnel ;
#              par défaut, Chrome est téléchargé chez Google au premier démarrage.
#   MIRROR=…   miroir Debian (défaut deb.debian.org)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "$HERE/.." && pwd)"
WORK="${WORK:-/tmp/chablais-build}"
OUT="$HERE/out"
VERSION="$(sed -n 's/^__version__ = "\(.*\)"/\1/p' "$SRC/server/chablais/__init__.py")"
# nom de volume ISO 9660 : majuscules, chiffres et _ seulement (0.8.2-beta → CHABLAIS_0_8_2_BETA)
VOLID="$(printf 'CHABLAIS_%s' "$VERSION" | tr 'a-z.-' 'A-Z__' | cut -c1-32)"
MIRROR="${MIRROR:-http://deb.debian.org/debian}"

log() { printf '\033[1;32m==> %s\033[0m\n' "$*"; }

if [ "$(id -u)" != 0 ]; then echo "À lancer en root (ou via build.ps1 / build-docker.sh)" >&2; exit 1; fi

T0=$(date +%s)
step() { log "$* (+$(( $(date +%s) - T0 )) s)"; }
export DEBIAN_FRONTEND=noninteractive
TOOLS="live-build debootstrap squashfs-tools xorriso mtools dosfstools grub-efi-amd64-bin grub-efi-ia32-bin grub-pc-bin syslinux syslinux-common isolinux librsvg2-bin grub-common fonts-dejavu-core rsync ca-certificates curl"
UXDEV="build-essential cmake pkg-config libssl-dev libplist-dev libavahi-compat-libdnssd-dev libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev libx11-dev"
# image « chablais-builder » (build.ps1) : outils déjà présents, rien à télécharger
if ! command -v lb >/dev/null || ! command -v cmake >/dev/null; then
  step "Outils de construction"
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends $TOOLS $UXDEV >/dev/null
fi

log "Préparation de l'arbre live-build dans $WORK"
mkdir -p "$WORK" "$OUT"
# on vide l'arbre de travail mais on garde le cache apt/debootstrap (volume Docker)
find "$WORK" -mindepth 1 -maxdepth 1 ! -name cache -exec rm -rf {} +
cp -a "$HERE/config" "$WORK/config"
# fins de ligne Unix et droits d'exécution (dépôt cloné sous Windows)
find "$WORK/config" -type f \( -name "*.chroot" -o -name "*.binary" -o -path "*/bin/*" -o -name "*.service" -o -name "*.conf" -o -name "*.rules" -o -name "*.list.chroot" -o -path "*/archives/*" -o -name "*.script" -o -name "*.plymouth" -o -name "*.timer" -o -path "*/etc/dpkg/*" -o -path "*/etc/initramfs-tools/*" -o -path "*/rootfs/*" \) -exec sed -i "s/\r$//" {} +
chmod 755 "$WORK"/config/hooks/*/*.chroot "$WORK"/config/hooks/*/*.binary "$WORK"/config/includes.chroot/usr/local/bin/*

# --- application : /opt/chablais (shell, serveur, télécommande)
APP="$WORK/config/includes.chroot/opt/chablais"
mkdir -p "$APP"
rsync -a --exclude '__pycache__' --exclude '.devstate' --exclude '*.pyc' \
  "$SRC/server" "$SRC/shell" "$SRC/remote" "$APP/"
echo "$VERSION" > "$APP/VERSION"
cp "$SRC/shell/assets/logo.svg" "$WORK/config/includes.chroot/usr/share/plymouth/themes/chablais/logo.svg"

# --- Plymouth : rendu du logo en PNG (le thème script ne lit pas le SVG)
rsvg-convert -w 256 -h 256 "$SRC/shell/assets/logo.svg" \
  -o "$WORK/config/includes.chroot/usr/share/plymouth/themes/chablais/logo.png"

# --- Menu de démarrage GRUB « Chablais » : fond, logo, cartes, icônes, polices
bash "$SRC/build/grub-theme.sh" "$WORK/config/bootloaders/grub-pc/live-theme" "$SRC/shell/assets/logo.svg"
find "$WORK/config/bootloaders" -name "*.cfg" -exec sed -i "s/\r$//" {} +

# --- UxPlay 1.71.1 (code à 4 chiffres pour AirPlay ; Debian 12 n'a que la 1.62) : compilé
# ici, une seule fois (binaire gardé dans le cache), puis copié dans l'image
UXPLAY_VER=1.71.1
UXBIN="$WORK/cache/uxplay-$UXPLAY_VER"
if [ ! -x "$UXBIN" ]; then
  step "Compilation d'UxPlay $UXPLAY_VER"
  mkdir -p "$WORK/cache"
  rm -rf /tmp/UxPlay-* /tmp/uxb
  if curl -fsSL "https://github.com/FDH2/UxPlay/archive/refs/tags/v$UXPLAY_VER.tar.gz" | tar xz -C /tmp \
     && cmake -S /tmp/UxPlay-$UXPLAY_VER -B /tmp/uxb -DNO_MARCH_NATIVE=ON -DCMAKE_BUILD_TYPE=Release >/dev/null \
     && make -C /tmp/uxb -j"$(nproc)" >/dev/null; then
    install -m 0755 /tmp/uxb/uxplay "$UXBIN"
  else
    echo "UxPlay $UXPLAY_VER indisponible : la version Debian (sans code) sera utilisée" >&2
  fi
fi
[ -x "$UXBIN" ] && install -D -m 0755 "$UXBIN" "$WORK/config/includes.chroot/usr/local/bin/uxplay"

# --- Chrome intégré à la demande
if [ "${CHROME:-0}" = 1 ]; then
  log "Google Chrome sera intégré à l'image (CHROME=1)"
  touch "$WORK/config/includes.chroot/etc/chablais/.bake-chrome"
fi

cd "$WORK"
step "lb config"
lb config \
  --mode debian --distribution bookworm --architectures amd64 \
  --archive-areas "main contrib non-free non-free-firmware" \
  --mirror-bootstrap "$MIRROR" --mirror-chroot "$MIRROR" --mirror-binary "$MIRROR" \
  --linux-flavours amd64 \
  --binary-images iso-hybrid \
  --bootloaders "grub-pc,grub-efi" \
  --uefi-secure-boot disable \
  --debian-installer none \
  --iso-application "Chablais OS" --iso-publisher "Chablais OS" \
  --iso-volume "$VOLID" \
  --bootappend-live "boot=live components quiet splash loglevel=3 vt.global_cursor_default=0 mitigations=off username=chablais hostname=chablais locales=fr_CH.UTF-8 keyboard-layouts=ch keyboard-variants=fr_mac keyboard-model=pc105 timezone=Europe/Zurich" \
  --memtest none \
  --chroot-squashfs-compression-type zstd --chroot-squashfs-compression-level 22 \
  --firmware-chroot false --firmware-binary false \
  --apt-recommends false \
  --cache true \
  --zsync false

step "lb build"
# blocs de 1 Mo : image plus petite, même vitesse de décompression
export MKSQUASHFS_OPTIONS="-b 1M"
# horodatage de chaque étape de live-build dans build.log (pour voir où passe le temps)
lb build 2>&1 | while IFS= read -r l; do
  case "$l" in P:*|"[chablais]"*) printf '[+%5ss] %s\n' "$(( $(date +%s) - T0 ))" "$l" ;; *) printf '%s\n' "$l" ;; esac
done | tee "$OUT/build.log"
[ "${PIPESTATUS[0]}" = 0 ] || exit 1

ISO="$(ls -1 "$WORK"/*.iso | head -1)"
DEST="$OUT/chablais-os-$VERSION-amd64.iso"
step "démarrage depuis une clé USB (BIOS et EFI)"
# image finie sur le disque local, puis copiée : écrite directement dans un dossier partagé avec
# Windows, elle échouait parfois (« Cannot allocate memory »)
LOCAL="$WORK/$(basename "$DEST")"
bash "$SRC/build/hybrid.sh" "$ISO" "$LOCAL"
for try in 1 2 3 4 5; do
  if cp "$LOCAL" "$DEST" && cmp -s "$LOCAL" "$DEST"; then break; fi
  [ "$try" -lt 5 ] || { echo "ERREUR : copie de l'ISO impossible" >&2; exit 1; }
  sleep 10
done
( cd "$OUT" && sha256sum "$(basename "$DEST")" > "$(basename "$DEST").sha256" )

# liste des logiciels de l'image, à publier avec l'ISO
cp "$WORK/chroot/usr/share/doc/chablais/paquets.txt" "$OUT/chablais-os-$VERSION-paquets.txt" \
  || echo "ATTENTION : liste des paquets introuvable" >&2

# contrôle : le chargeur EFI 32 bits doit être présent pour l'iMac
if xorriso -indev "$DEST" -find /EFI/boot -name 'bootia32.efi' 2>/dev/null | grep -qi bootia32; then
  log "EFI ia32 présent ✔"
else
  echo "ATTENTION : bootia32.efi absent de l'ISO — l'iMac mid-2007 ne démarrera pas en EFI." >&2
fi
step "ISO prête : $DEST"
