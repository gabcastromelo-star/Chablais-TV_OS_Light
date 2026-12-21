// Services avec DRM (Netflix, Disney+, Sunrise TV, Spotify) : aucune API publique et des flux
// chiffrés Widevine, donc pas d'interface maison possible. La tuile ouvre le
// site officiel en plein écran dans Google Chrome (qui embarque Widevine),
// pilotable à la télécommande ; Accueil referme la fenêtre et revient au shell.
import { h } from '../core/dom.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { focus } from '../core/nav.js';
import { toast } from '../core/ui.js';
import { ico } from './_broadcast.js';

const SERVICES = [
  {
    id: 'netflix', name: 'Netflix', icon: 'film', order: 1.6, url: 'https://www.netflix.com/browse',
    tile: 'linear-gradient(140deg,#4a4a4a 0%,#1d1d1d 55%,#000 100%)', shadow: 'rgba(0,0,0,.35)', accent: '#e50914',
    blurb: 'Séries, films et documentaires. Connectez-vous une seule fois : la session est mémorisée.',
  },
  {
    id: 'disney', name: 'Disney+', icon: 'sparkle', order: 1.8, url: 'https://www.disneyplus.com/home',
    tile: 'linear-gradient(140deg,#3f6fd8 0%,#16348f 55%,#0a1650 100%)', shadow: 'rgba(22,52,143,.35)', accent: '#2fd0e6',
    blurb: 'Disney, Pixar, Marvel, Star Wars et National Geographic. La session est mémorisée.',
  },
  {
    id: 'sunrise', name: 'Sunrise TV', icon: 'tv', order: 1.5, url: 'https://www.sunrisetv.ch/',
    tile: 'linear-gradient(140deg,#ff8f8f 0%,#e3242b 50%,#9e0f1a 100%)', shadow: 'rgba(227,36,43,.32)', accent: '#ffb3b3',
    blurb: 'Vos chaînes Sunrise en direct, le replay 7 jours et les enregistrements. Connectez-vous avec votre compte Sunrise : la session est mémorisée.',
  },
  {
    id: 'spotify', name: 'Spotify', icon: 'music', order: 1.9, url: 'https://open.spotify.com/',
    tile: 'linear-gradient(140deg,#2a2a2a 0%,#141414 55%,#000 100%)', shadow: 'rgba(0,0,0,.35)', accent: '#1ed760',
    blurb: 'Musique, playlists et podcasts. Connectez-vous une seule fois : la session est mémorisée. Avec Spotify Connect, lancez aussi la musique depuis votre téléphone.',
  },
];

async function openService(s) {
  const r = await api.post('/api/browser/open', { url: s.url, name: s.name }).catch(() => ({}));
  if (r.ok) toast(`${s.name} en plein écran · souris en haut à gauche ou touche Accueil pour revenir`, { ico: 'tv' });
  else {
    window.open(s.url, '_blank');
    toast('Mode dev : ouvert dans un nouvel onglet (plein écran Chrome sur l\'iMac)', { ico: 'external' });
  }
}

for (const s of SERVICES) {
  os.register({
    id: s.id, name: s.name, icon: s.icon, order: s.order, tile: s.tile, shadow: s.shadow,
    create(ctx) {
      ctx.setSub('Application officielle · plein écran');
      const drmOk = os.state.drm || os.state.dev;
      const openBtn = h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => openService(s) }, ico('external'), `Ouvrir ${s.name}`);
      const el = h('div.stream-page', { style: { '--accent': s.accent } },
        h('div.stream-hero.glass', { style: { background: s.tile } },
          h('div.stream-mark', { text: s.name }),
          h('p', { text: s.blurb }),
          h('div.row', { 'data-group': '' }, openBtn)),
        h('div.stream-tips', {},
          tip('remote', 'À la télécommande', 'Flèches et OK pour naviguer, Lecture/Pause pendant un film, Retour pour revenir en arrière.'),
          tip('home', 'Revenir à Chablais', 'La touche Accueil (téléphone, clavier ou Apple Remote) ferme la fenêtre.'),
          tip(drmOk ? 'lock' : 'info', drmOk ? 'Lecture protégée' : 'Google Chrome requis',
            drmOk ? 'Chrome fournit le module Widevine exigé par le service (720p maximum sous Linux).'
              : 'Le service exige Widevine : installez google-chrome-stable (inclus dans l\'ISO Chablais).')));
      ctx.body.append(el);
      requestAnimationFrame(() => focus(openBtn));
      bus.on('browser:closed', () => { if (os.current === s.id) focus(openBtn); });
      // ouverture directe à chaque lancement ; la page reste en dessous comme repli
      return { onShow: () => { if (os.state.external_browser) openService(s); } };
    },
  });
}

function tip(i, title, text) {
  return h('div.stream-tip.glass', {}, h('div.ic', {}, ico(i)), h('div', {}, h('b', { text: title }), h('p.muted', { text })));
}
