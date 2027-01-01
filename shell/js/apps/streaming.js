// Netflix, Disney+, Sunrise TV, Spotify (flux chiffrés Widevine) et RTP Play (pas de lecteur officiel à
// intégrer) : aucune API publique, donc pas d'interface maison. La tuile ouvre le
// site officiel en plein écran dans Google Chrome (qui embarque Widevine),
// pilotable à la télécommande ; Accueil referme la fenêtre et revient au shell.
import { h } from '../core/dom.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { focus } from '../core/nav.js';
import { toast } from '../core/ui.js';
import { ico } from './_broadcast.js';
import { t } from '../core/i18n.js';

const SERVICES = [
  {
    id: 'netflix', name: 'Netflix', icon: 'film', order: 1.6, url: 'https://www.netflix.com/browse',
    tile: 'linear-gradient(140deg,#4a4a4a 0%,#1d1d1d 55%,#000 100%)', shadow: 'rgba(0,0,0,.35)', accent: '#e50914',
    blurb: t('Séries, films et documentaires. Connectez-vous une seule fois : la session est mémorisée.'),
  },
  {
    id: 'disney', name: 'Disney+', icon: 'sparkle', order: 1.8, url: 'https://www.disneyplus.com/home',
    tile: 'linear-gradient(172deg,#032438 0%,#0a7f93 72%,#0db3c0 100%)', shadow: 'rgba(8,110,130,.35)', accent: '#2fd0e6',
    blurb: t('Disney, Pixar, Marvel, Star Wars et National Geographic. La session est mémorisée.'),
  },
  {
    id: 'sunrise', name: 'Sunrise TV', icon: 'tv', order: 1.5, url: 'https://www.sunrisetv.ch/',
    tile: 'linear-gradient(140deg,#ff8f8f 0%,#e3242b 50%,#9e0f1a 100%)', shadow: 'rgba(227,36,43,.32)', accent: '#ffb3b3',
    blurb: t('Vos chaînes Sunrise en direct, le replay 7 jours et les enregistrements. Connectez-vous avec votre compte Sunrise : la session est mémorisée.'),
  },
  {
    id: 'spotify', name: 'Spotify', icon: 'music', order: 1.9, url: 'https://open.spotify.com/',
    tile: 'linear-gradient(140deg,#2a2a2a 0%,#141414 55%,#000 100%)', shadow: 'rgba(0,0,0,.35)', accent: '#1ed760',
    blurb: t('Musique, playlists et podcasts. Connectez-vous une seule fois : la session est mémorisée. Avec Spotify Connect, lancez aussi la musique depuis votre téléphone.'),
  },
  {
    id: 'rtp', name: 'RTP Play', icon: 'live', order: 1.4, url: 'https://www.rtp.pt/play/',
    tile: 'linear-gradient(140deg,#5aa9ff 0%,#1f5fd1 50%,#0b2f86 100%)', shadow: 'rgba(31,95,209,.32)', accent: '#a9d0ff',
    blurb: t('Chaînes, radios et programmes de la télévision publique portugaise, sur son site officiel. Une partie est réservée au Portugal.'),
  },
];

/** Page « direct » d'une chaîne ou d'une radio, sur RTP Play. */
export const openRtpLive = (id, name) => openService({ url: `https://www.rtp.pt/play/direto/${id}`, name: 'RTP Play', title: name });

async function openService(s) {
  const r = await api.post('/api/browser/open', { url: s.url, name: s.name }).catch(() => ({}));
  if (r.ok) toast(t('{nom} en plein écran · souris en haut à gauche ou touche Accueil pour revenir', { nom: s.title || s.name }), { ico: 'tv' });
  else {
    window.open(s.url, '_blank');
    toast(t('Mode dev : ouvert dans un nouvel onglet (plein écran Chrome sur l\'iMac)'), { ico: 'external' });
  }
}

for (const s of SERVICES) {
  os.register({
    id: s.id, name: s.name, icon: s.icon, order: s.order, tile: s.tile, shadow: s.shadow,
    create(ctx) {
      ctx.setSub(t('Application officielle · plein écran'));
      const openBtn = h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => openService(s) }, ico('external'), t('Ouvrir {nom}', { nom: s.name }));
      const el = h('div.stream-page', { style: { '--accent': s.accent } },
        h('div.stream-hero.glass', { style: { background: s.tile } },
          h('div.stream-mark', { text: s.name }),
          h('p', { text: s.blurb }),
          h('div.row', { 'data-group': '' }, openBtn)),
        h('div.stream-tips', {},
          tip('remote', t('À la télécommande'), t('Flèches et OK pour naviguer, Lecture/Pause pendant un film, Retour pour revenir en arrière.')),
          tip('home', t('Revenir à Chablais'), t('La touche Accueil (téléphone, clavier ou Apple Remote) ferme la fenêtre.')),
          drmTip()));
      ctx.body.append(el);
      requestAnimationFrame(() => focus(openBtn));
      bus.on('browser:closed', () => { if (os.current === s.id) focus(openBtn); });
      // ouverture directe à chaque lancement ; la page reste en dessous comme repli
      return {
        onShow: async () => {
          if (!os.state.external_browser) return;
          // Chrome s'installe en arrière-plan après l'installation du système : on redemande tant
          // qu'il manque, et on n'ouvre pas le site dans Chromium, qui ne lirait rien
          if (!os.state.drm) {
            const st = await api.get('/api/state').catch(() => null);
            if (st) os.state.drm = st.drm;
            if (!os.state.drm) { toast(t('Google Chrome s\'installe : réessayez dans quelques minutes'), { ico: 'info' }); return; }
            el.querySelector('.stream-tips').lastChild.replaceWith(drmTip());
            if (os.current !== s.id) return;
          }
          openService(s);
        },
      };
    },
  });
}

function drmTip() {
  return os.state.drm || os.state.dev
    ? tip('lock', t('Lecture protégée'), t('Chrome fournit le module Widevine exigé par le service (720p maximum sous Linux).'))
    : tip('info', t('Google Chrome s\'installe'), t('Ce service en a besoin. L\'installation est automatique et demande une connexion Internet : laissez la TV allumée quelques minutes.'));
}

function tip(i, title, text) {
  return h('div.stream-tip.glass', {}, h('div.ic', {}, ico(i)), h('div', {}, h('b', { text: title }), h('p.muted', { text })));
}
