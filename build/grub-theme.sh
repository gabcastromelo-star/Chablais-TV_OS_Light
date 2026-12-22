#!/bin/bash
# Génère les images et les polices du thème GRUB « Chablais » (menu de la clé USB / de l'ISO).
#   build/grub-theme.sh <dossier du thème> <logo.svg>
# Besoins : rsvg-convert (librsvg2-bin), grub-mkfont (grub-common), polices DejaVu.
# Utilisé par build.sh, et utilisable seul pour prévisualiser le menu (QEMU).
set -euo pipefail
THEME="$1"; LOGO="$2"
cd "$THEME"

# fond (étiré à la taille de l'écran) et logo de l'application
rsvg-convert -o background.png background.svg && rm -f background.svg
rsvg-convert -w 80 -h 80 "$LOGO" -o logo.png

# découpe en 9 morceaux (nw n ne / w c e / sw s se) d'une image carrée : <préfixe> <taille> <coin> <svg>
slice() {
  local p="$1" n="$2" c="$3" src="$4"
  local m=$(( n - 2 * c ))
  local names=(nw n ne w c e sw s se) i=0 row col
  for row in "0 $c" "$c $m" "$((n - c)) $c"; do
    for col in "0 $c" "$c $m" "$((n - c)) $c"; do
      set -- $col $row          # x l y h
      printf '%s' "$src" | sed "s|viewBox=\"[^\"]*\"|width=\"$2\" height=\"$4\" viewBox=\"$1 $3 $2 $4\"|" \
        | rsvg-convert -o "${p}_${names[$i]}.png"
      i=$((i + 1))
    done
  done
}

# carte blanche opaque derrière le menu (comme les cartes de l'interface)
slice menu 96 28 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f5f9f4"/></linearGradient></defs><rect x=".75" y=".75" width="94.5" height="94.5" rx="26" fill="url(#f)" stroke="#e1eae4" stroke-width="1.5"/></svg>'
# entrée choisie : fond vert très clair et contour orange, comme le focus de l'interface
slice select 48 14 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="1.5" y="1.5" width="45" height="45" rx="12" fill="#eaf7ef" stroke="#ff8a3d" stroke-width="3"/></svg>'

# entrées non choisies : cadre invisible de la même taille (voir theme.txt)
slice item 48 14 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#ffffff" fill-opacity="0"/></svg>'

# icônes des entrées (--class dans grub.cfg) : tuiles comme les applications de l'accueil
mkdir -p icons
tile() {  # <classe> <couleur claire> <couleur foncée> <dessin blanc>
  printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="17" fill="url(#t)"/>%s<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#s)"/></svg>' "$2" "$3" "$4" \
    | rsvg-convert -w 36 -h 36 -o "icons/$1.png"
}
W='fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"'
tile chablais '#5ad694' '#1d9152' '<path d="M25 19.5v25l20-12.5z" fill="#fff"/>'
tile install  '#ffb070' '#ec6b1c' "<path d=\"M32 17v22M23 31l9 9 9-9M19 46h26\" $W/>"
tile safe     '#8a9e92' '#44574b' "<path d=\"M32 16l14 5v10c0 9-6 15-14 18-8-3-14-9-14-18V21z\" $W/><path d=\"M26 32l4.5 4.5L39 28\" $W/>"
tile other    '#4b5d52' '#18261e' "<rect x=\"16\" y=\"18\" width=\"32\" height=\"22\" rx=\"4\" $W/><path d=\"M26 47h12M32 40v7\" $W/>"

# polices (taille lisible depuis le canapé) : seulement le latin, la ponctuation et les flèches.
# Certains caractères DejaVu très larges dépassent la limite de GRUB en grande taille
# (« glyphs too large to fit on screen ») et feraient abandonner tout le thème.
DJ=/usr/share/fonts/truetype/dejavu
R="-r 0x20-0x7E,0xA0-0x17F,0x2010-0x2027,0x2030-0x203A,0x20AC-0x20AC,0x2190-0x2193,0x21B5-0x21B5,0x25CF-0x25CF"
for s in 16 18 22; do grub-mkfont $R -s $s -o "dejavu_r$s.pf2" "$DJ/DejaVuSans.ttf"; done
grub-mkfont $R -s 22 -o dejavu_b22.pf2 "$DJ/DejaVuSans-Bold.ttf"
grub-mkfont $R -s 44 -o dejavu_b44.pf2 "$DJ/DejaVuSans-Bold.ttf"
