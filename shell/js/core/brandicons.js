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
  // sigle RTP sombre, pastille Play rouge
  rtp: {
    bg: '#ffffff',
    art: svg(`<text x="60" y="52" text-anchor="middle" ${SANS} font-size="36" font-weight="800" fill="#141414" letter-spacing="-1">RTP</text>
      <rect x="41" y="60" width="38" height="14" rx="7" fill="#e2001a"/>
      <text x="60" y="70.5" text-anchor="middle" ${SANS} font-size="9" font-weight="700" fill="#fff" letter-spacing="2.5">PLAY</text>`),
  },
  // mot « sunrise » en minuscules sur rouge, pastille TV
  sunrise: {
    bg: 'linear-gradient(150deg, #ff2b55 0%, #e4002b 55%, #b8001f 100%)',
    art: svg(`<text x="60" y="51" text-anchor="middle" ${SANS} font-size="27" font-weight="700" fill="#fff" letter-spacing="-.8">sunrise</text>
      <rect x="47" y="59" width="26" height="14" rx="7" fill="#fff"/>
      <text x="60" y="69.8" text-anchor="middle" ${SANS} font-size="9" font-weight="800" fill="#e4002b" letter-spacing="1.5">TV</text>`),
  },
};
