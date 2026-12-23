// Logos des services pour les tuiles de l'accueil, dessinés en SVG :
// nets à toute taille, sans réseau, cadrés pour la tuile 4:3 (Play RTS : image locale).
// Chaque entrée : couleur de fond de la tuile + dessin dans un cadre 120×90 (4:3).
const SANS = 'font-family="Inter, DejaVu Sans, Helvetica, Arial, sans-serif"';
const SERIF = 'font-family="Georgia, DejaVu Serif, serif"';
import { hoistDefs } from './icons.js';
const svg = (inner) => hoistDefs(`<svg class="brand" viewBox="0 0 120 90" aria-hidden="true">${inner}</svg>`);

export const BRANDS = {
  // bouton lecture rouge arrondi
  youtube: {
    bg: '#ffffff',
    art: svg(`<rect x="27" y="22" width="66" height="46" rx="13" fill="#ff0033"/>
      <path d="M52.5 33.5v23L71 45z" fill="#fff"/>`),
  },
  // « N » en ruban : deux jambages sombres, diagonale vive
  netflix: {
    bg: '#000000',
    art: svg(`<defs><linearGradient id="nf-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b1060f"/><stop offset="1" stop-color="#7e0309"/></linearGradient></defs>
      <path d="M44 14h11v62l-11-1.6z" fill="url(#nf-l)"/>
      <path d="M65 14h11v60.4L65 76z" fill="url(#nf-l)"/>
      <path d="M44 14h11l21 60.4L65 76z" fill="#e50914"/>`),
  },
  // arc lumineux au-dessus du mot, « + » à droite
  disney: {
    bg: 'radial-gradient(120% 90% at 50% 10%, #1f4cb3 0%, #0e2a73 45%, #071447 100%)',
    art: svg(`<defs><linearGradient id="dp-arc" x1="0" x2="1"><stop offset="0" stop-color="#5fd3f3" stop-opacity="0"/><stop offset=".4" stop-color="#8ee6f8"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
      <path d="M16 56C30 22 82 14 104 40" fill="none" stroke="url(#dp-arc)" stroke-width="2.4" stroke-linecap="round"/>
      <text x="49" y="58" text-anchor="middle" ${SERIF} font-size="25" font-style="italic" font-weight="700" fill="#fff">Disney</text>
      <path d="M102 45v17M93.5 53.5h17" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>`),
  },
  // pastille verte et trois ondes
  spotify: {
    bg: '#121212',
    art: svg(`<circle cx="60" cy="45" r="27" fill="#1ed760"/>
      <path d="M44.5 37.5c10.5-3.2 22-2.2 31.5 2.8" fill="none" stroke="#121212" stroke-width="4.6" stroke-linecap="round"/>
      <path d="M46.5 46c8.6-2.4 17.6-1.6 25.4 2.4" fill="none" stroke="#121212" stroke-width="3.8" stroke-linecap="round"/>
      <path d="M48.5 54c6.8-1.7 13.6-1.1 19.6 1.9" fill="none" stroke="#121212" stroke-width="3.1" stroke-linecap="round"/>`),
  },
  // logo officiel de Play RTS (Wikimedia Commons, 615×215), recomposé pour la tuile : « PLAY » en haut sur
  // blanc, « RTS » en bas sur son rouge pleine largeur. La même image sert deux fois, découpée (inset).
  rts: {
    bg: '#ffffff',
    art: svg(`<rect y="45" width="120" height="46" fill="#af001e"/>
      <image href="/assets/brands/play-rts.png" x="22.8" y="-4.3" width="161.1" height="56.3" style="clip-path:inset(0 53% 0 0)"/>
      <image href="/assets/brands/play-rts.png" x="-60.4" y="38.2" width="161.1" height="56.3" style="clip-path:inset(24% 5% 24% 54%)"/>`),
  },
  // logo RTS seul (widget RTS de l'accueil), lettres tracées d'après le logo
  rtsLogo: {
    bg: '#af001e',
    art: svg('<path transform="translate(-.8 4.7) scale(.1685)" fill="#fff" d="M546 123L531 125L523 127L512 131L498 139L491 145L486 151L483 155L479 163L477 168L475 177L474 189L475 201L476 207L480 219L485 228L493 237L504 245L511 249L521 253L560 263L569 266L578 271L582 276L585 283L585 291L584 297L582 301L578 305L571 308L561 310L551 310L531 310L489 307L483 308L480 311L478 314L473 346L474 349L476 350L479 351L484 352L532 355L556 354L575 352L592 348L604 343L616 335L626 325L629 320L633 312L637 298L638 284L636 267L633 257L631 253L627 247L620 238L607 229L594 223L578 218L553 212L538 207L532 203L528 199L526 195L526 191L526 183L528 178L531 175L535 171L542 168L547 167L557 166L592 167L614 169L618 169L621 168L623 166L624 164L628 138L628 133L628 130L626 128L624 126L607 124L591 123L571 123zM89 126L85 129L84 131L84 135L84 343L84 348L85 350L88 352L91 352L128 352L132 351L134 348L134 342L134 169L136 168L172 168L181 169L187 171L192 174L196 180L198 185L199 191L199 202L198 208L195 214L191 218L187 221L182 223L172 226L170 228L167 232L161 257L162 263L164 266L207 345L212 350L216 352L219 352L262 352L264 352L267 350L268 347L267 343L214 256L215 254L227 246L237 236L243 227L248 215L250 204L250 195L250 185L248 172L246 166L243 159L236 149L226 139L215 133L207 130L200 128L182 126zM274 126L270 129L269 131L269 134L269 162L269 165L272 168L275 169L279 169L338 170L338 343L338 347L339 350L342 352L348 353L380 353L385 352L387 350L388 349L389 344L389 289L389 170L449 169L453 169L455 168L457 166L458 162L458 135L457 129L454 126L449 126z"/>'),
  },
  // sigle RTP sombre, pastille Play rouge
  rtp: {
    bg: '#ffffff',
    art: svg(`<text x="60" y="52" text-anchor="middle" ${SANS} font-size="36" font-weight="800" fill="#141414" letter-spacing="-1">RTP</text>
      <rect x="41" y="60" width="38" height="14" rx="7" fill="#e2001a"/>
      <text x="60" y="70.5" text-anchor="middle" ${SANS} font-size="9" font-weight="700" fill="#fff" letter-spacing="2.5">PLAY</text>`),
  },
  // logo Sunrise (soleil sur l'horizon) au-dessus de « Sunrise TV » : lettres tracées d'après le logo,
  // « TV » ajouté dans la même graisse
  sunrise: {
    bg: '#ffffff',
    art: svg(`<g fill="#da281b" fill-rule="evenodd">
      <path d="M40 34a20 20 0 1 1 40 0a20 20 0 1 1-40 0zM45.57 40.67A15.89 15.89 0 1 1 74.43 40.67z"/>
      <path transform="translate(9.4 58.6) scale(.081)" d="M569 8L560 12L553 20L550 29L551 39L556 48L564 53L571 55L582 55L592 50L598 43L600 36L600 26L596 17L588 10L578 8zM78 20L64 22L51 26L41 31L30 40L23 50L18 62L17 73L17 86L21 98L32 111L50 122L92 138L99 146L100 151L99 156L95 161L90 164L82 166L71 166L52 161L35 149L8 179L11 182L20 189L35 197L56 203L71 204L90 204L102 202L117 197L126 191L134 184L141 174L145 162L146 150L145 138L142 129L137 120L131 113L114 102L71 85L63 79L62 74L63 68L67 63L74 60L82 59L91 59L102 62L117 72L142 42L128 31L111 24L98 21zM377 62L367 65L360 69L353 75L348 82L347 66L303 67L304 200L348 200L348 125L351 110L358 102L366 100L377 102L383 110L385 125L386 200L430 200L430 113L426 90L419 77L407 66L393 62zM659 62L646 65L636 69L623 80L617 89L615 96L614 103L615 116L620 128L629 137L642 144L675 155L679 160L679 164L676 167L671 169L658 169L644 165L632 158L610 185L621 193L636 200L654 204L670 205L680 204L693 201L704 196L711 190L716 184L720 176L722 167L722 156L718 142L708 129L692 120L662 111L657 108L657 103L662 98L676 97L687 99L699 105L720 80L711 72L695 65L679 62zM791 62L775 66L761 73L748 84L738 99L732 117L731 136L733 154L738 169L748 182L762 194L778 201L803 205L826 203L836 200L851 193L861 185L852 172L841 158L830 165L822 168L806 169L795 168L788 165L778 155L776 144L864 144L865 143L866 123L863 107L858 93L849 80L836 70L825 65L810 62zM523 63L514 65L505 70L498 77L492 88L491 66L448 67L448 200L492 200L492 135L496 117L503 109L510 105L521 104L538 106L539 105L539 66zM159 66L158 153L159 168L163 181L167 189L175 196L183 201L193 204L201 205L217 203L230 197L240 185L242 200L285 200L285 67L241 66L240 144L239 152L236 159L229 165L222 166L213 165L206 158L202 146L202 67zM554 66L553 200L598 200L598 67zM793 95L800 94L809 95L815 100L819 106L821 116L821 118L775 118L777 109L781 103L787 97zM925 24h142v40h-48v136h-46v-136h-48zM1072 24h50l36 118 36-118h48l-60 176h-50z"/></g>`),
  },
};
