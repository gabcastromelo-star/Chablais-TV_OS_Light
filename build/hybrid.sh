#!/bin/bash
# Rend l'ISO démarrable depuis une clé USB écrite telle quelle (BIOS, EFI 32 et 64 bits).
#   build/hybrid.sh <iso d'origine> <iso à créer> [options xorriso en plus, ex. -map fichier /chemin]
# live-build ne le fait que pour syslinux : avec GRUB, l'ISO n'a ni secteur de démarrage ni table
# de partitions, et ne démarre de façon sûre que gravée sur un CD ou dans une machine virtuelle.
# Besoins : xorriso, grub-pc-bin.
set -euo pipefail
IN="$1"; OUT="$2"; shift 2
MBR=/usr/lib/grub/i386-pc/boot_hybrid.img
rm -f "$OUT"
xorriso -indev "$IN" -outdev "$OUT" "$@" \
  -boot_image any discard \
  -boot_image any cat_path=/boot.catalog \
  -boot_image grub bin_path=/boot/grub/grub_eltorito \
  -boot_image any boot_info_table=on \
  -boot_image grub grub2_boot_info=on \
  -boot_image grub grub2_mbr="$MBR" \
  -boot_image any next \
  -boot_image any efi_path=/boot/grub/efi.img \
  -boot_image any efi_boot_part=--efi-boot-image \
  -boot_image any partition_table=on \
  -commit
# contrôle : signature du secteur de démarrage et partition EFI dans la table GPT
[ "$(od -An -tx1 -j510 -N2 "$OUT" | tr -d ' ')" = 55aa ] || { echo "ERREUR : pas de secteur de démarrage" >&2; exit 1; }
[ "$(od -An -c -j512 -N8 "$OUT" | tr -d ' ')" = EFIPART ] || { echo "ERREUR : pas de table GPT" >&2; exit 1; }
