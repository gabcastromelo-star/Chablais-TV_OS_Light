// Play RTS : directs, à la une, émissions, thèmes et recherche dans notre interface ; la vidéo passe par le
// lecteur officiel de la RTS. Celles que la RTS ne laisse pas intégrer (films, séries, RTS 1 et 2…)
// s'ouvrent sur Play RTS, dans Chrome en plein écran.
import { h, imgEl, fmtDuration } from '../core/dom.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { focus } from '../core/nav.js';
import { tabs, spinner, empty, button, openKeyboard, toast } from '../core/ui.js';
import { mediaCard, row, skeletonRow, historyStore, fmtDate, ico } from './_broadcast.js';
import { playRtsEmbed, openRtsSite } from '../core/rtsplayer.js';
import { t, tr, locale } from '../core/i18n.js';

const hist = historyStore('rts.history');

/** Lecteur officiel si la RTS l'autorise pour cette vidéo, sinon la page Play RTS en plein écran. */
export async function playRts(m, known) {
  let r = known;
  try { r ||= await api.get('/api/rts/resolve', { urn: m.urn }); }
  catch (e) { r = { error: e.message }; }
  if (r.error) { toast(tr(r.error), { kind: 'warn', ico: 'info' }); return; }
  if (!m.live) {
    hist.save({ id: m.urn, urn: m.urn, title: m.title, show: m.show, show_urn: m.show_urn, thumb: m.thumb, thumb_hq: m.thumb_hq,
      date: m.date, duration: m.duration });
  }
  if (r.embed) playRtsEmbed({ urn: m.urn, title: m.title, live: m.live || r.live, web: r.web });
  else { toast(t('Cette vidéo s\'ouvre sur Play RTS'), { ico: 'external' }); openRtsSite(r.web); }
}

os.register({
  id: 'rts', name: 'Play RTS', icon: 'tv', order: 1.2,
  tile: 'linear-gradient(140deg,#ff6b6b 0%,#e3001b 55%,#a30014 100%)', shadow: 'rgba(227,0,27,.32)',
  create(ctx) {
    ctx.body.classList.add('flush');
    const views = {};
    let tab = 'home';
    const tabBar = tabs([
      { id: 'home', label: t('Accueil'), icon: 'home' },
      { id: 'shows', label: t('Émissions'), icon: 'list' },
      { id: 'topics', label: t('Thèmes'), icon: 'grid' },
      { id: 'search', label: t('Rechercher'), icon: 'search' },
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
      ctx.setSub({ home: 'Radio Télévision Suisse', shows: t('Toutes les émissions'), topics: t('Par thème'), search: t('Recherche') }[id]);
      requestAnimationFrame(() => { const f = views[id].querySelector('.f[data-autofocus]') || views[id].querySelector('.f'); f && focus(f); });
    }

    const openMedia = (m) => (m.live ? playRts(m) : ctx.push(detail(m), { title: m.show || 'Play RTS' }));
    const openShow = (s) => ctx.push(showPage(s), { title: s.title || t('Émission') });
    const openTopic = (t) => ctx.push(topicPage(t), { title: t.title });

    const builders = {
      home() {
        const el = h('div.yt-page');
        const load = async () => {
          el.replaceChildren(skeletonRow(t('En direct'), 4), skeletonRow(t('À la une')));
          let d;
          try { d = await api.get('/api/rts/home'); }
          catch (e) { el.replaceChildren(empty('wifiOff', t('Play RTS indisponible'), e.message, button(t('Réessayer'), { ico: 'refresh', onClick: load }))); return; }
          el.replaceChildren();
          const seen = hist.list();
          if (d.live?.length) el.append(row(t('En direct'), d.live.map((m) => mediaCard({ ...m, live: true, locked: m.site }, openMedia, { sub: (x) => x.locked ? t('S\'ouvre sur Play RTS') : t('Direct') }))));
          if (seen.length) el.append(row(t('Vus récemment'), seen.slice(0, 12).map((m) => mediaCard({ ...m, position: 0 }, openMedia))));
          for (const r of d.rows) el.append(row(tr(r.title), r.items.map((m) => mediaCard(m, openMedia))));
          if (d.topics?.length) {
            el.append(h('section.yt-row', {}, h('div.section', { text: t('Thèmes') }),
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
          if (list.error) throw new Error(tr(list.error));
          const letters = [...new Set(list.map((s) => (s.title[0] || '#').toUpperCase().normalize('NFD')[0]))].filter((c) => /[A-Z0-9]/.test(c));
          const grid = h('div.grid.c5.bc-shows');
          const render = (letter) => {
            const sel = letter ? list.filter((s) => s.title.toUpperCase().normalize('NFD').startsWith(letter)) : list;
            grid.replaceChildren(...sel.map((s) => h('button.mcard.glass.f.lift', { onclick: () => openShow(s) },
              h('div.thumb', {}, imgEl(s.thumb)), h('div.body', {}, h('div.t.ellipsis', { text: s.title })))));
          };
          const chips = h('div.row.yt-chips.bc-letters', { 'data-group': '' },
            h('button.chip.f.active', { onclick: (e) => pick(e, null) }, t('Tout')),
            letters.map((l) => h('button.chip.f', { onclick: (e) => pick(e, l) }, l)));
          const pick = (e, l) => { chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === e.currentTarget)); render(l); };
          render(null);
          el.replaceChildren(chips, grid);
        }).catch((e) => el.replaceChildren(empty('wifiOff', t('Émissions indisponibles'), e.message)));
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
        }).catch((e) => el.replaceChildren(empty('wifiOff', t('Thèmes indisponibles'), e.message)));
        return el;
      },

      search() {
        const input = h('input', { placeholder: t('Émission, sujet, personnalité…') });
        const field = h('div.field.glass.f', { 'data-autofocus': '', onclick: () => openKeyboard(input, { label: 'Play RTS' }) }, ico('search'), input);
        const results = h('div.grid.c4.yt-grid');
        const ideas = ['19h30', 'Météo', 'Temps présent', 'Passe-moi les jumelles', 'Couleurs locales', 'Ski alpin'];
        const chips = h('div.row.yt-chips', { 'data-group': '' }, h('span.muted', { text: t('Idées') }), ideas.map((q) => h('button.chip.f', { onclick: () => run(q) }, q)));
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
            if (!list.length) { results.style.display = 'block'; results.replaceChildren(empty('search', t('Aucun résultat'), t('Rien trouvé pour « {recherche} »', { recherche: q }))); }
            const f = results.querySelector('.f'); f && focus(f);
          } catch (e) { results.replaceChildren(empty('wifiOff', t('Recherche impossible'), e.message)); }
        };
        input.addEventListener('submit', () => run());
        return h('div.yt-page', {}, h('div.row.yt-searchbar', { 'data-group': '' }, field), chips, results);
      },
    };

    // -------------------------------------------------------------- fiche
    function detail(m) {
      // où la vidéo va s'ouvrir : dit avant d'appuyer
      let how = null;
      const label = h('span', { text: t('Lire') });
      const where = h('div.muted', { style: { marginTop: '.8rem' } });
      api.get('/api/rts/resolve', { urn: m.urn }).then((r) => {
        how = r;
        if (r.error) where.textContent = tr(r.error);
        else if (!r.embed) { label.textContent = t('Regarder sur Play RTS'); where.textContent = t('La RTS réserve cette vidéo à son site : elle s\'ouvre en plein écran.'); }
      }).catch(() => {});
      return h('div.yt-detail', {},
        h('div.yt-hero', {},
          h('div.yt-poster.glass', {}, imgEl(m.thumb_hq || m.thumb), m.duration ? h('span.dur', { text: fmtDuration(m.duration) }) : null),
          h('div.yt-info', {},
            h('h2', { text: m.title }),
            h('div.yt-meta', {}, h('span.badge.red', { text: 'RTS' }), m.show ? h('span', { text: m.show }) : null,
              m.date ? h('span', { text: fmtDate(m.date) }) : null, m.valid_to ? h('span.muted', { text: t('jusqu\'au {date}', { date: new Date(m.valid_to).toLocaleDateString(locale) }) }) : null),
            h('div.row.yt-actions', { 'data-group': '' },
              h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => playRts(m, how) }, ico('play'), label),
              m.show_urn ? h('button.btn.f.lg', { onclick: () => openShow({ urn: m.show_urn, title: m.show }) }, ico('list'), t('Tous les épisodes')) : null),
            where,
            m.description ? h('div.yt-desc.clamp3.muted', { text: m.description }) : null)));
    }

    function showPage(s) {
      const el = h('div.yt-page', {}, spinner());
      api.get('/api/rts/show', { urn: s.urn }).then((d) => {
        if (d.error) throw new Error(tr(d.error));
        el.replaceChildren(
          h('div.bc-banner.glass', {}, d.banner ? imgEl(d.banner) : null,
            h('div.bc-banner-txt', {}, h('h2', { text: d.title }), d.description ? h('p.clamp2', { text: d.description }) : null)),
          d.items.length ? h('div.grid.c4.yt-grid', { 'data-group': '' }, d.items.map((m) => mediaCard(m, openMedia, { sub: (x) => fmtDate(x.date) })))
            : empty('film', t('Aucun épisode disponible'), t('Cette émission n\'a pas d\'épisode en ligne pour le moment.')));
        const f = el.querySelector('.grid .f'); f && focus(f);
      }).catch((e) => el.replaceChildren(empty('wifiOff', t('Émission indisponible'), e.message)));
      return el;
    }

    function topicPage(topic) {
      const el = h('div.yt-page', {}, spinner());
      api.get('/api/rts/topic', { id: topic.id }).then((items) => {
        el.replaceChildren(h('div.grid.c4.yt-grid', { 'data-group': '' }, items.map((m) => mediaCard(m, openMedia))));
        const f = el.querySelector('.f'); f && focus(f);
      }).catch((e) => el.replaceChildren(empty('wifiOff', t('Thème indisponible'), e.message)));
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
