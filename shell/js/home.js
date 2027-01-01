// Écran d'accueil : horloge héroïque, carte « à la une », carrousel d'apps,
// rangées de contenus (reprendre, radios favorites, tendances).
import { h, $, imgEl, fmtDuration } from './core/dom.js';
import { icon, wicon } from './core/icons.js';
import { BRANDS } from './core/brandicons.js';
import { api, bus } from './core/api.js';
import { os, online } from './core/os.js';
import { pushLayer, focus } from './core/nav.js';
import { powerMenu } from './core/ui.js';
import { audio } from './core/audio.js';
import { playYouTube } from './apps/youtube.js';
import { playRts } from './apps/rts.js';
import { openRtpLive } from './apps/streaming.js';
import { articleCard, openArticle } from './apps/news20.js';
import { t, tr, tx, locale, localeCH } from './core/i18n.js';

// Widgets de l'accueil : ordre, visibilité et position (en haut « En direct » ou tout en bas)
// raccourcis RTP : chacun ouvre sa page sur RTP Play
const RTP_TV = [['rtp1', 'RTP 1', '#1b6fd8'], ['rtp2', 'RTP 2', '#6b3fd1'], ['rtpnoticias', 'RTP Notícias', '#d6402f'],
  ['rtpmemoria', 'RTP Memória', '#8a6d3b'], ['rtpmundo', 'RTP Internacional', '#0e9f8a'], ['rtpafrica', 'RTP África', '#e08a1e']];
const RTP_RADIO = [['antena1', 'Antena 1', '#2fb36b'], ['antena2', 'Antena 2', '#7a5af0'], ['antena3', 'Antena 3', '#ff8a3d'], ['antena1fado', 'Antena 1 Fado', '#a8325e']];

export const WIDGETS = [['rts', 'RTS', t('Chaînes en direct et sujets à la une')], ['rtp', 'RTP', t('Télévision et radio portugaises')],
  ['sport', t('Sport'), t('Derniers résultats de football')], ['news20', '20 Minutes', t('Dernières actualités de 20min.ch')]];
export function homeWidgets(cfg) {
  const saved = Array.isArray(cfg?.home_widgets) ? cfg.home_widgets.filter((w) => WIDGETS.some(([id]) => id === w.id)) : [];
  const missing = WIDGETS.filter(([id]) => !saved.some((w) => w.id === id)).map(([id]) => ({ id, show: true, place: id === 'news20' ? 'bottom' : 'top' }));
  return [...saved, ...missing];
}

// Applications dans l'ordre de l'accueil : ordre choisi (favorite_apps), puis celles qui n'y sont pas encore.
// Celles masquées dans Paramètres › Accueil (hidden_apps) n'y sont pas, sauf avec `all`.
export function homeApps(all = false) {
  const fav = os.config.favorite_apps || [];
  const rank = (a) => (fav.includes(a.id) ? fav.indexOf(a.id) : 99 + a.order);
  const off = all ? [] : os.config.hidden_apps || [];
  return os.apps().filter((a) => !a.hidden && !off.includes(a.id)).sort((a, b) => rank(a) - rank(b));
}

// Services : logo dessiné en SVG (core/brandicons.js), net à toute taille et sans réseau.
function appTile(def) {
  const brand = BRANDS[def.id];
  const card = h('div.icon' + (brand ? '.has-brand' : ''), { html: brand ? brand.art : icon(def.icon) });
  if (brand) card.style.setProperty('--logo-bg', brand.bg);
  return h('button.app-tile.f', {
    style: { '--tile': def.tile, '--tile-shadow': def.shadow },
    onclick: () => os.launch(def.id), dataset: { app: def.id },
  }, card, h('div.name', { text: def.name }));
}

function greeting(d) {
  const hr = d.getHours();
  return hr < 5 ? t('Bonne nuit') : hr < 12 ? t('Bonjour') : hr < 18 ? t('Bon après-midi') : t('Bonsoir');
}

export function buildHome() {
  const hello = h('div.hello');
  const bigTime = h('div.big-time');
  const date = h('div.date');
  const wx = h('button.wx.glass.f.flat', { onclick: () => os.launch('weather') });
  wx.classList.add('hidden');
  const feature = h('button.feature.glass.f.lift', { onclick: () => {} });
  const hero = h('div.hero', { 'data-group': '' }, h('div.greet', {}, hello, bigTime, date, wx), feature);

  const appsRow = h('div.hscroll', { 'data-group': '' });
  const rows = h('div');
  const widgets = h('div.widgets', { 'data-group': '' });
  const widgetsBottom = h('div.widgets', { 'data-group': '' });
  const topShelf = h('section.shelf', {}, h('div.shelf-title', {}, t('En direct'), h('small', { text: t('Vos widgets · ordre réglable dans Paramètres › Accueil') })), widgets);
  const bottomShelf = h('section.shelf', {}, h('div.shelf-title', {}, t('À lire'), h('small', { text: t('Actualités') })), widgetsBottom);
  const scroll = h('div.home-scroll', {}, hero,
    h('section.shelf', {}, h('div.shelf-title', {}, t('Applications'), h('small', { text: t('Ordre réglable dans Paramètres › Accueil') })), appsRow),
    topShelf, rows, bottomShelf);
  const root = h('section.layer.active#home', {}, scroll);
  $('#stage').append(root);

  const renderApps = () => {
    appsRow.replaceChildren(...homeApps().map(appTile),
      h('button.app-tile.f', { onclick: powerMenu, style: { '--tile': 'linear-gradient(140deg,#8a9a90,#5d6e64)', '--tile-shadow': 'rgba(60,80,70,.25)' } },
        h('div.icon', { html: icon('power') }), h('div.name', { text: t('Éteindre') })));
  };

  const tick = (d) => {
    hello.textContent = greeting(d);
    bigTime.textContent = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: !os.config.clock_24h });
    date.textContent = d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  };
  bus.on('clock', tick);
  tick(new Date());

  bus.on('weather', (w) => {
    wx.classList.remove('hidden');
    wx.innerHTML = wicon(w.current.icon, !w.current.is_day) +
      `<span><b>${Math.round(w.current.temp)}°</b> · ${tx('{temps} à {lieu}', { temps: tr(w.current.label), lieu: w.location.name })}</span>`;
  });

  // carte « à la une » : lecture en cours > dernière vidéo YouTube > invitation
  const renderFeature = (history) => {
    const wasF = feature.classList.contains('is-focused');
    feature.className = 'feature glass f lift' + (wasF ? ' is-focused' : '');
    feature.replaceChildren();
    if (audio.current) {
      feature.onclick = () => os.launch(audio.current.kind === 'radio' ? 'radio' : audio.current.kind === 'podcast' ? 'radio' : 'music', audio.current.kind === 'podcast' ? { tab: 'podcasts' } : undefined);
      feature.append(h('div.bg', { style: { backgroundImage: audio.current.art ? `url("${audio.current.art}")` : 'none', background: audio.current.art ? undefined : 'var(--grad-mix)' } }),
        h('div.play', { html: icon(audio.el.paused ? 'play' : 'pause') }),
        h('div.kicker', { text: t('En cours de lecture') }), h('div.ttl.ellipsis', { text: audio.current.title }),
        h('div.meta', { text: audio.current.artist || '' }));
      return;
    }
    const last = history && history[0];
    if (last) {
      feature.onclick = () => playYouTube(last);
      const pct = last.position && last.duration ? Math.min(100, (last.position / last.duration) * 100) : 0;
      feature.append(h('div.bg', { style: { backgroundImage: `url("${last.thumb_hq || last.thumb}")` } }),
        h('div.play', { html: icon('play') }),
        h('div.kicker', { text: t('Reprendre sur YouTube') }), h('div.ttl.clamp2', { text: last.title }),
        h('div.meta', { text: `${last.channel || ''}${last.duration ? ' · ' + fmtDuration(last.duration) : ''}` }),
        pct ? h('div.meter.orange', { style: { marginTop: '.8rem', flex: 'none' } }, h('i', { style: { width: pct + '%' } })) : null);
      return;
    }
    feature.classList.add('empty');
    feature.onclick = () => os.launch('remote');
    feature.append(h('div.bg'),
      h('div.row', {}, h('img', { src: '/api/qr.svg?ts=' + Date.now(), style: { width: '9rem', height: '9rem', borderRadius: '1rem', background: '#fff', padding: '.5rem' } }),
        h('div', {}, h('div.kicker', { text: t('Télécommande'), style: { color: 'var(--orange-d)' } }),
          h('div.ttl', { text: t('Pilotez avec votre téléphone'), style: { textShadow: 'none' } }),
          h('div.meta', { text: os.state.remote_url }))));
  };

  const shelf = (title, sub, items) => h('section.shelf', {}, h('div.shelf-title', {}, title, sub ? h('small', { text: sub }) : null),
    h('div.hscroll', { 'data-group': '' }, items));

  const ytCard = (v) => {
    const pct = v.position && v.duration ? Math.min(100, (v.position / v.duration) * 100) : 0;
    return h('button.mcard.glass.f.lift', { onclick: () => playYouTube(v) },
      h('div.thumb', {}, imgEl(v.thumb), v.duration ? h('span.dur', { text: fmtDuration(v.duration) }) : null,
        pct ? h('div.progress', {}, h('i', { style: { width: pct + '%' } })) : null),
      h('div.body', {}, h('div.t.clamp2', { text: v.title }), h('div.s.ellipsis', { text: v.channel })));
  };

  const radioCard = (s) => h('button.mcard.small.square.glass.f.lift', {
    onclick: () => audio.play({ title: s.name, artist: s.tags, src: s.url, art: s.favicon, kind: 'radio', live: true }),
  }, h('div.thumb', { style: { display: 'grid', placeItems: 'center', background: 'var(--grad-orange)' } },
    s.favicon ? imgEl(s.favicon) : h('div', { html: icon('radio'), style: { width: '4rem', color: '#fff' } })),
  h('div.body', {}, h('div.t.ellipsis', { text: s.name }), h('div.s.ellipsis', { text: s.tags || t('Radio') })));

  let lastKey = null, lastHistory = [], trendsLoaded = false;
  async function renderRows() {
    let ytHome = null;
    try { ytHome = await api.get('/api/yt/home'); } catch { /* yt indisponible */ }
    const history = ytHome?.history || [];
    lastHistory = history;
    renderFeature(history);
    const favs0 = os.config.radio_favorites || [];
    const key = JSON.stringify([history.slice(0, 12).map((v) => v.id + ':' + Math.round((v.position || 0) / 30)), favs0.map((f) => f.id)]);
    if (key === lastKey) return;
    lastKey = key;
    rows.querySelectorAll('.shelf:not(.trends)').forEach((n) => n.remove());
    const parts = [];
    if (history.length > 1) parts.push(shelf(t('Reprendre'), t('Vos dernières vidéos'), history.slice(0, 12).map(ytCard)));
    const favs = os.config.radio_favorites || [];
    if (favs.length) parts.push(shelf(t('Radios favorites'), '', favs.map(radioCard)));
    rows.prepend(...parts);
    if (trendsLoaded) return;
    trendsLoaded = true;
    // tendances chargées en différé pour un démarrage rapide
    setTimeout(async () => {
      await online();
      try {
        const s = await api.get('/api/yt/latest');
        if (s.items?.length) {
          const sh = shelf(t('Nouveautés YouTube'), t('Vos chaînes'), s.items.slice(0, 14).map(ytCard));
          sh.classList.add('trends');
          rows.append(sh);
        }
      } catch { trendsLoaded = false; }
    }, 1500);
  }

  // ------------------------------------------------------------ widgets RTS / RTP
  const chip = (label, color, onclick, sub) => h('button.wg-chip.f', { onclick, style: { '--c': color } },
    h('i.wg-live'), h('span', {}, h('b', { text: label }), sub ? h('small', { text: sub }) : null));
  const wgHead = (brand, title, onclick) => h('button.wg-head.f.flat', { onclick },
    h('span.wg-logo', { html: BRANDS[brand]?.art || '', style: { background: BRANDS[brand]?.bg } }), h('b', { text: title }), h('span.wg-more', { html: icon('arrowLeft') }));
  const newsItem = (m) => h('button.wg-news.f', { onclick: () => playRts(m) },
    h('div.wg-thumb', {}, imgEl(m.thumb), m.duration ? h('span.dur', { text: fmtDuration(m.duration) }) : null),
    h('div.wg-txt', {}, h('div.t.clamp2', { text: m.title }), h('small.ellipsis', { text: m.show || '' })));

  // ------------------------------------------------------------ widgets (ordre et position : Paramètres > Accueil)
  const cardOf = (cls, head) => h('div.widget.glass.' + cls, {}, head, h('div.wg-body', {}, h('div.wg-skel')));
  const plainHead = (ico, title, sub) => h('div.wg-head', {}, h('span.wg-ico', { html: icon(ico) }), h('b', { text: title }), sub ? h('small.wg-sub', { text: sub }) : null);
  const errMsg = (t) => h('p.muted.wg-err', { text: t });
  const BUILDERS = {
    async rts() {
      const card = cardOf('wg-rts', wgHead('rts', 'RTS', () => os.launch('rts')));
      api.get('/api/rts/home').then((d) => {
        const top = (d.rows?.find((r) => r.id === 'trending') || d.rows?.[0])?.items || [];
        card.lastChild.replaceChildren(
          h('div.wg-chips', {}, (d.live || []).slice(0, 4).map((c) => chip(c.title, '#e3001b', () => playRts({ ...c, live: true })))),
          h('div.wg-list', {}, top.slice(0, 3).map(newsItem)));
      }).catch(() => card.lastChild.replaceChildren(errMsg(t('RTS indisponible pour le moment'))));
      return card;
    },
    async rtp() {
      const card = cardOf('wg-rtp', wgHead('rtp', 'RTP', () => os.launch('rtp')));
      card.lastChild.replaceChildren(
        h('div.wg-label', { text: t('Télévision') }),
        h('div.wg-chips', {}, RTP_TV.map(([id, name, color]) => chip(name, color, () => openRtpLive(id, name)))),
        h('div.wg-label', { text: 'Rádio' }),
        h('div.wg-chips', {}, RTP_RADIO.map(([id, name, color]) => chip(name, color, () => openRtpLive(id, name)))));
      return card;
    },
    async sport() {
      const card = cardOf('wg-sport', plainHead('trophy', t('Sport'), t('Derniers résultats')));
      let league = 0, data = null;
      const team = (name, logo) => h('span.wg-team', {}, logo ? imgEl(logo) : null, h('span.ellipsis', { text: name }));
      const when = (m) => m.state === 'in' ? tr(m.detail) : m.state === 'pre'
        ? new Date(m.date).toLocaleString(localeCH, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
        : new Date(m.date).toLocaleDateString(localeCH, { day: 'numeric', month: 'short' });
      const match = (m) => h('div.wg-match' + (m.state === 'in' ? '.live' : ''), {},
        team(m.home, m.home_logo),
        h('b.wg-score', { text: m.state === 'pre' ? t('vs') : `${m.hs ?? '-'} – ${m.as ?? '-'}` }),
        team(m.away, m.away_logo), h('small.wg-when', { text: when(m) }));
      const draw = () => {
        const L = data.leagues[league];
        card.lastChild.replaceChildren(
          h('div.wg-chips', { 'data-group': '' }, data.leagues.map((l, i) => h('button.wg-tab.f' + (i === league ? '.on' : ''), { onclick: () => { league = i; draw(); focus(card.querySelector('.wg-tab.on')); } }, tr(l.name)))),
          h('div.wg-matches', {}, [...L.live, ...L.results].slice(0, 5).map(match),
            !L.live.length && !L.results.length ? L.next.map(match) : null));
      };
      api.get('/api/sports').then((d) => { data = d; if (!d.leagues?.length) throw new Error(); draw(); })
        .catch(() => card.lastChild.replaceChildren(errMsg(t('Résultats indisponibles pour le moment'))));
      return card;
    },
    async news20() {
      const card = cardOf('wg-20min', wgHead('news20', '20 Minutes', () => os.launch('news20')));
      api.get('/api/news/20min').then((d) => card.lastChild.replaceChildren(h('div.wg-news20', { 'data-group': '' },
        d.items.slice(0, 6).map((n) => articleCard(n, openArticle)))))
        .catch(() => card.lastChild.replaceChildren(errMsg(t('20 Minutes indisponible pour le moment'))));
      return card;
    },
  };

  async function renderWidgets() {
    const conf = homeWidgets(os.config);
    const top = [], bottom = [];
    for (const w of conf) {
      if (!w.show || !BUILDERS[w.id]) continue;
      const card = await BUILDERS[w.id]();
      (w.place === 'bottom' ? bottom : top).push(card);
    }
    widgets.replaceChildren(...top);
    widgetsBottom.replaceChildren(...bottom);
    topShelf.classList.toggle('hidden', !top.length);
    bottomShelf.classList.toggle('hidden', !bottom.length);
  }
  // l'accueil d'abord : les widgets viennent d'Internet
  online().then(() => setTimeout(renderWidgets, 300));
  setInterval(() => { if (document.visibilityState === 'visible' && $('#home.active')) renderWidgets(); }, 15 * 60 * 1000);

  bus.on('config', renderApps);
  let lastWidgets = JSON.stringify(homeWidgets(os.config));
  bus.on('config', (c) => { const k = JSON.stringify(homeWidgets(c)); if (k !== lastWidgets) { lastWidgets = k; renderWidgets(); } });
  bus.on('audio:state', () => {
    renderFeature(lastHistory);
  });
  let refreshT;
  const refreshFeatureLater = () => { clearTimeout(refreshT); refreshT = setTimeout(renderRows, 300); };
  bus.on('home:show', refreshFeatureLater);
  bus.on('address', refreshFeatureLater);

  renderApps();
  renderRows();
  const layer = pushLayer({ root, autofocus: false, onBack: () => {} });
  requestAnimationFrame(() => focus(appsRow.firstElementChild));
  return layer;
}
