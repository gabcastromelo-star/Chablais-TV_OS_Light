// RTP Play natif : chaînes TV et radios en direct, programmes et épisodes.
// Les flux passent par le proxy du serveur (en-têtes RTP). Une partie du
// catalogue TV est réservée au Portugal : l'app le signale clairement.
import { h, imgEl } from '../core/dom.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { focus } from '../core/nav.js';
import { audio } from '../core/audio.js';
import { tabs, spinner, empty, toast, button, openKeyboard } from '../core/ui.js';
import { mediaCard, channelTile, row, playResolved, ico } from './_broadcast.js';

const proxied = (u) => `/api/hlsproxy?u=${encodeURIComponent(u)}`;
// état connu de chaque chaîne (géo-bloquée / chiffrée), mémorisé après un essai
const known = JSON.parse(localStorage.getItem('rtp.status') || '{}');
const NOTES = { geo: 'Portugal uniquement', drm: 'Protégée · RTP Play' };
const remember = (id, st) => { known[id] = st; localStorage.setItem('rtp.status', JSON.stringify(known)); };

export function playChannel(c, tileEl) {
  if (c.kind === 'radio') {
    api.get('/api/rtp/live', { id: c.id }).then((r) => {
      if (r.error) return toast(r.error, { ico: 'wifiOff' });
      audio.play({ title: c.name, artist: 'RTP · Rádio', src: proxied(r.hls), hls: true, kind: 'radio', live: true });
      toast(`${c.name} en direct`, { ico: 'radio' });
    }).catch((e) => toast(e.message, { ico: 'wifiOff' }));
    return;
  }
  playResolved({
    title: c.name, subtitle: 'RTP · Direct', live: true,
    resolve: async () => {
      const r = await api.get('/api/rtp/live', { id: c.id });
      const st = r.geo ? 'geo' : r.drm ? 'drm' : null;
      if (st) {
        remember(c.id, st);
        if (tileEl) { tileEl.classList.add('geo'); tileEl.lastElementChild.replaceWith(h('div.bc-chan-geo', {}, NOTES[st])); }
      } else if (known[c.id]) remember(c.id, undefined);
      return r.error ? { ...r, web: `https://www.rtp.pt/play/direto/${c.id}` } : { hls: proxied(r.hls), live: true };
    },
  });
}

function playEpisode(ep, prog) {
  playResolved({
    title: prog.title, subtitle: ep.title, poster: ep.thumb,
    resolve: async () => {
      const r = await api.get('/api/rtp/episode', { path: ep.path });
      return r.error ? r : { hls: proxied(r.hls), title: prog.title, subtitle: ep.title, subtitles: r.subtitles };
    },
  });
}

os.register({
  id: 'rtp', name: 'RTP Play', icon: 'live', order: 1.4,
  tile: 'linear-gradient(140deg,#5aa9ff 0%,#1f5fd1 50%,#0b2f86 100%)', shadow: 'rgba(31,95,209,.32)',
  create(ctx) {
    ctx.body.classList.add('flush');
    const views = {};
    let tab = 'live';
    const tabBar = tabs([
      { id: 'live', label: 'Em direto', icon: 'live' },
      { id: 'programs', label: 'Programas', icon: 'list' },
      { id: 'radio', label: 'Rádio', icon: 'radio' },
    ], tab, (id) => show(id));
    ctx.slot.append(tabBar);
    const container = h('div.yt-views');
    ctx.body.append(container);

    function show(id) {
      ctx.reset();
      tab = id;
      tabBar.select(id);
      for (const [k, v] of Object.entries(views)) v.classList.toggle('hidden', k !== id);
      if (!views[id]) { views[id] = builders[id](); container.append(views[id]); }
      ctx.setSub({ live: 'Rádio e Televisão de Portugal', programs: 'Programmes à la demande', radio: 'Antena 1, 2, 3 et plus' }[id]);
      requestAnimationFrame(() => { const f = views[id].querySelector('.f'); f && focus(f); });
    }

    let channels = null;
    const getChannels = async () => channels || (channels = await api.get('/api/rtp/channels'));
    const tilesFor = (list) => list.map((c) => {
      const el = channelTile({ ...c, note: NOTES[known[c.id]] }, () => playChannel(c, el));
      return el;
    });

    const builders = {
      live() {
        const el = h('div.yt-page', {}, spinner());
        getChannels().then((ch) => {
          el.replaceChildren(
            h('div.section', {}, 'Chaînes TV', h('small', { text: 'en direct' })),
            h('div.grid.c4.bc-chans', { 'data-group': '' }, tilesFor(ch.tv)),
            h('p.muted.bc-note', { text: 'Hors du Portugal, une partie des chaînes est géo-bloquée et certaines sont chiffrées (DRM) : l\'app l\'indique après le premier essai et propose RTP Play dans Chrome.' }));
          if (tab === 'live' && !ctx.depth()) focus(el.querySelector('.f'));
        }).catch((e) => el.replaceChildren(empty('wifiOff', 'RTP indisponible', e.message)));
        return el;
      },

      radio() {
        const el = h('div.yt-page', {}, spinner());
        getChannels().then((ch) => {
          el.replaceChildren(h('div.section', { text: 'Rádios RTP' }), h('div.grid.c4.bc-chans', { 'data-group': '' }, tilesFor(ch.radio)));
        }).catch((e) => el.replaceChildren(empty('wifiOff', 'RTP indisponible', e.message)));
        return el;
      },

      programs() {
        const el = h('div.yt-page', {}, spinner());
        const input = h('input', { placeholder: 'Filtrer les programmes…' });
        const field = h('div.field.glass.f', { onclick: () => openKeyboard(input, { label: 'RTP Play' }) }, ico('search'), input);
        const grid = h('div.grid.c5.bc-shows');
        let list = [];
        const render = () => {
          const q = input.value.trim().toLowerCase();
          const sel = q ? list.filter((p) => p.title.toLowerCase().includes(q)) : list;
          grid.replaceChildren(...sel.map((p) => mediaCard({ ...p }, openProgram, { sub: () => 'Programa' })));
        };
        input.addEventListener('submit', render);
        input.addEventListener('input', render);
        api.get('/api/rtp/programs').then((l) => {
          if (l.error) throw new Error(l.error);
          list = l;
          el.replaceChildren(h('div.row.yt-searchbar', { 'data-group': '' }, field), grid);
          render();
          if (tab === 'programs' && !ctx.depth()) focus(grid.querySelector('.f') || field);
        }).catch((e) => el.replaceChildren(empty('wifiOff', 'Programmes indisponibles', e.message, button('Réessayer', { ico: 'refresh', onClick: () => { delete views.programs; el.remove(); show('programs'); } }))));
        return el;
      },
    };

    function openProgram(p) {
      const el = h('div.yt-page', {}, spinner());
      ctx.push(el, { title: p.title });
      api.get('/api/rtp/program', { id: p.id, slug: p.slug }).then((d) => {
        if (d.error) throw new Error(d.error);
        el.replaceChildren(
          h('div.bc-banner.glass', {}, d.thumb ? imgEl(d.thumb) : null,
            h('div.bc-banner-txt', {}, h('h2', { text: d.title }), d.description ? h('p.clamp2', { text: d.description }) : null)),
          d.episodes.length
            ? h('div.grid.c4.yt-grid', { 'data-group': '' }, d.episodes.map((ep) => mediaCard({ ...ep }, () => playEpisode(ep, d), { sub: () => d.title })))
            : empty('film', 'Aucun épisode en ligne', 'Ce programme n\'a pas d\'épisode disponible.'));
        const f = el.querySelector('.grid .f'); f && focus(f);
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Programme indisponible', e.message)));
    }

    show('live');
    return {
      onBack: () => {
        if (ctx.pop()) return true;
        if (tab !== 'live') { show('live'); return true; }
        return false;
      },
    };
  },
});
