// Play RTS natif : directs, à la une, émissions, thèmes et recherche, au-dessus
// de l'API publique de la SRG. Les contenus protégés (films, RTS 1/2 en direct)
// s'ouvrent dans Play RTS via le navigateur plein écran (Chrome + Widevine).
import { h, imgEl, fmtDuration } from '../core/dom.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { focus } from '../core/nav.js';
import { tabs, spinner, empty, button, openKeyboard } from '../core/ui.js';
import { mediaCard, row, skeletonRow, playResolved, historyStore, fmtDate, ico } from './_broadcast.js';

const hist = historyStore('rts.history');

export function playRts(m, from) {
  const prev = hist.get(m.urn);
  const start = from ?? (prev && prev.position && (!prev.duration || prev.position < prev.duration - 20) ? prev.position : 0);
  let last = 0;
  playResolved({
    title: m.title, subtitle: m.show, poster: m.thumb_hq || m.thumb, live: m.live, start: m.live ? 0 : start,
    onProgress: (pos, dur, force) => {
      if (m.live || (!force && Date.now() - last < 15000)) return;
      last = Date.now();
      hist.save({ id: m.urn, urn: m.urn, title: m.title, show: m.show, show_urn: m.show_urn, thumb: m.thumb, thumb_hq: m.thumb_hq,
        date: m.date, duration: dur && isFinite(dur) ? Math.round(dur) : m.duration, position: pos && dur && pos > dur - 20 ? 0 : Math.round(pos || 0) });
    },
    resolve: async () => {
      const r = await api.get('/api/rts/resolve', { urn: m.urn });
      // HLS d'abord : lui seul porte les sous-titres, et il monte aussi en 1080p ; le MP4 en secours
      if (r.hls) return { ...r, src: null, fallbackSrc: r.src, maxHeight: os.config.video_quality || 720 };
      return r;
    },
  });
}

os.register({
  id: 'rts', name: 'Play RTS', icon: 'tv', order: 1.2,
  tile: 'linear-gradient(140deg,#ff6b6b 0%,#e3001b 55%,#a30014 100%)', shadow: 'rgba(227,0,27,.32)',
  create(ctx) {
    ctx.body.classList.add('flush');
    const views = {};
    let tab = 'home';
    const tabBar = tabs([
      { id: 'home', label: 'Accueil', icon: 'home' },
      { id: 'shows', label: 'Émissions', icon: 'list' },
      { id: 'topics', label: 'Thèmes', icon: 'grid' },
      { id: 'search', label: 'Rechercher', icon: 'search' },
    ], 'home', (id) => show(id));
    ctx.slot.append(tabBar);
    const container = h('div.yt-views');
    ctx.body.append(container);

    function show(id) {
      ctx.reset();
      tab = id;
      tabBar.select(id);
      for (const [k, v] of Object.entries(views)) v.classList.toggle('hidden', k !== id);
      if (!views[id]) { views[id] = builders[id](); container.append(views[id]); }
      else views[id].refresh?.();
      ctx.setSub({ home: 'Radio Télévision Suisse', shows: 'Toutes les émissions', topics: 'Par thème', search: 'Recherche' }[id]);
      requestAnimationFrame(() => { const f = views[id].querySelector('.f[data-autofocus]') || views[id].querySelector('.f'); f && focus(f); });
    }

    const openMedia = (m) => (m.live ? playRts(m) : ctx.push(detail(m), { title: m.show || 'Play RTS' }));
    const openShow = (s) => ctx.push(showPage(s), { title: s.title || 'Émission' });
    const openTopic = (t) => ctx.push(topicPage(t), { title: t.title });

    const builders = {
      home() {
        const el = h('div.yt-page');
        const load = async () => {
          el.replaceChildren(skeletonRow('En direct', 4), skeletonRow('À la une'));
          let d;
          try { d = await api.get('/api/rts/home'); }
          catch (e) { el.replaceChildren(empty('wifiOff', 'Play RTS indisponible', e.message, button('Réessayer', { ico: 'refresh', onClick: load }))); return; }
          el.replaceChildren();
          const resume = hist.list().filter((x) => x.position > 0);
          if (d.live?.length) el.append(row('En direct', d.live.map((m) => mediaCard({ ...m, live: true, locked: /^RTS [12]$/.test(m.title) }, openMedia, { sub: (x) => x.locked ? 'Protégé · s\'ouvre dans Play RTS' : 'Direct' }))));
          if (resume.length) el.append(row('Reprendre', resume.slice(0, 12).map((m) => mediaCard(m, openMedia))));
          for (const r of d.rows) el.append(row(r.title, r.items.map((m) => mediaCard(m, openMedia))));
          if (d.topics?.length) {
            el.append(h('section.yt-row', {}, h('div.section', { text: 'Thèmes' }),
              h('div.row.yt-chips', { 'data-group': '' }, d.topics.map((t) => h('button.chip.f', { onclick: () => openTopic(t) }, t.title)))));
          }
          if (!ctx.depth()) { const f = el.querySelector('.f'); f && focus(f); }
        };
        load();
        return el;
      },

      shows() {
        const el = h('div.yt-page', {}, spinner());
        api.get('/api/rts/shows').then((list) => {
          if (list.error) throw new Error(list.error);
          const letters = [...new Set(list.map((s) => (s.title[0] || '#').toUpperCase().normalize('NFD')[0]))].filter((c) => /[A-Z0-9]/.test(c));
          const grid = h('div.grid.c5.bc-shows');
          const render = (letter) => {
            const sel = letter ? list.filter((s) => s.title.toUpperCase().normalize('NFD').startsWith(letter)) : list;
            grid.replaceChildren(...sel.map((s) => h('button.mcard.glass.f.lift', { onclick: () => openShow(s) },
              h('div.thumb', {}, imgEl(s.thumb)), h('div.body', {}, h('div.t.ellipsis', { text: s.title })))));
          };
          const chips = h('div.row.yt-chips.bc-letters', { 'data-group': '' },
            h('button.chip.f.active', { onclick: (e) => pick(e, null) }, 'Tout'),
            letters.map((l) => h('button.chip.f', { onclick: (e) => pick(e, l) }, l)));
          const pick = (e, l) => { chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === e.currentTarget)); render(l); };
          render(null);
          el.replaceChildren(chips, grid);
        }).catch((e) => el.replaceChildren(empty('wifiOff', 'Émissions indisponibles', e.message)));
        return el;
      },

      topics() {
        const el = h('div.yt-page', {}, spinner());
        api.get('/api/rts/home').then((d) => {
          el.replaceChildren(h('div.grid.c4.bc-topics', { 'data-group': '' }, d.topics.map((t, i) =>
            h('button.bc-topic.glass.f.lift', { onclick: () => openTopic(t), style: { '--h': (i * 37) % 360 } }, h('span', { text: t.title })))));
          for (const t of d.topics.slice(0, 4)) {
            const holder = skeletonRow(t.title);
            el.append(holder);
            api.get('/api/rts/topic', { id: t.id }).then((items) => holder.replaceWith(row(t.title, items.slice(0, 16).map((m) => mediaCard(m, openMedia)))))
              .catch(() => holder.remove());
          }
        }).catch((e) => el.replaceChildren(empty('wifiOff', 'Thèmes indisponibles', e.message)));
        return el;
      },

      search() {
        const input = h('input', { placeholder: 'Émission, sujet, personnalité…' });
        const field = h('div.field.glass.f', { 'data-autofocus': '', onclick: () => openKeyboard(input, { label: 'Play RTS' }) }, ico('search'), input);
        const results = h('div.grid.c4.yt-grid');
        const ideas = ['19h30', 'Météo', 'Temps présent', 'Passe-moi les jumelles', 'Couleurs locales', 'Ski alpin'];
        const chips = h('div.row.yt-chips', { 'data-group': '' }, h('span.muted', { text: 'Idées' }), ideas.map((q) => h('button.chip.f', { onclick: () => run(q) }, q)));
        const run = async (q) => {
          q = (q ?? input.value).trim();
          if (!q) return;
          input.value = q;
          results.style.display = 'block';
          results.replaceChildren(spinner());
          try {
            const list = await api.get('/api/rts/search', { q });
            results.style.display = '';
            results.replaceChildren(...list.map((m) => mediaCard(m, openMedia)));
            if (!list.length) { results.style.display = 'block'; results.replaceChildren(empty('search', 'Aucun résultat', `Rien trouvé pour « ${q} »`)); }
            const f = results.querySelector('.f'); f && focus(f);
          } catch (e) { results.replaceChildren(empty('wifiOff', 'Recherche impossible', e.message)); }
        };
        input.addEventListener('submit', () => run());
        return h('div.yt-page', {}, h('div.row.yt-searchbar', { 'data-group': '' }, field), chips, results);
      },
    };

    // -------------------------------------------------------------- fiche
    function detail(m) {
      const prev = hist.get(m.urn);
      const resume = prev && prev.position > 0 ? prev : null;
      return h('div.yt-detail', {},
        h('div.yt-hero', {},
          h('div.yt-poster.glass', {}, imgEl(m.thumb_hq || m.thumb), m.duration ? h('span.dur', { text: fmtDuration(m.duration) }) : null),
          h('div.yt-info', {},
            h('h2', { text: m.title }),
            h('div.yt-meta', {}, h('span.badge.red', { text: 'RTS' }), m.show ? h('span', { text: m.show }) : null,
              m.date ? h('span', { text: fmtDate(m.date) }) : null, m.valid_to ? h('span.muted', { text: 'jusqu\'au ' + new Date(m.valid_to).toLocaleDateString('fr-FR') }) : null),
            h('div.row.yt-actions', { 'data-group': '' },
              h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => playRts(m) }, ico('play'), resume ? `Reprendre à ${fmtDuration(resume.position)}` : 'Lire'),
              resume ? h('button.btn.f.lg', { onclick: () => playRts(m, 0) }, ico('restart'), 'Depuis le début') : null,
              m.show_urn ? h('button.btn.f.lg', { onclick: () => openShow({ urn: m.show_urn, title: m.show }) }, ico('list'), 'Tous les épisodes') : null),
            m.description ? h('div.yt-desc.clamp3.muted', { text: m.description }) : null)));
    }

    function showPage(s) {
      const el = h('div.yt-page', {}, spinner());
      api.get('/api/rts/show', { urn: s.urn }).then((d) => {
        if (d.error) throw new Error(d.error);
        el.replaceChildren(
          h('div.bc-banner.glass', {}, d.banner ? imgEl(d.banner) : null,
            h('div.bc-banner-txt', {}, h('h2', { text: d.title }), d.description ? h('p.clamp2', { text: d.description }) : null)),
          d.items.length ? h('div.grid.c4.yt-grid', { 'data-group': '' }, d.items.map((m) => mediaCard(m, openMedia, { sub: (x) => fmtDate(x.date) })))
            : empty('film', 'Aucun épisode disponible', 'Cette émission n\'a pas d\'épisode en ligne pour le moment.'));
        const f = el.querySelector('.grid .f'); f && focus(f);
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Émission indisponible', e.message)));
      return el;
    }

    function topicPage(t) {
      const el = h('div.yt-page', {}, spinner());
      api.get('/api/rts/topic', { id: t.id }).then((items) => {
        el.replaceChildren(h('div.grid.c4.yt-grid', { 'data-group': '' }, items.map((m) => mediaCard(m, openMedia))));
        const f = el.querySelector('.f'); f && focus(f);
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Thème indisponible', e.message)));
      return el;
    }

    show('home');
    return {
      onBack: () => {
        if (ctx.pop()) return true;
        if (tab !== 'home') { show('home'); return true; }
        return false;
      },
      onKey: (a) => { if (a === 'search') { show('search'); return true; } return false; },
    };
  },
});
