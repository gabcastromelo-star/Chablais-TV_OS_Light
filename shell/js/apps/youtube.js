// YouTube natif : interface 100 % maison au-dessus de yt-dlp (serveur).
// Accueil (rangées thématiques), recherche avec suggestions, chaînes,
// abonnements locaux, historique avec reprise, fiche vidéo, lecteur intégré.
import { h, imgEl, fmtDuration, fmtCount, debounce } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { focus, focused } from '../core/nav.js';
import { tabs, spinner, empty, toast, button, openKeyboard } from '../core/ui.js';
import { playVideo } from '../core/player.js';

const store = { subs: [], history: [] };

// ------------------------------------------------------------------ lecture
export function playYouTube(v, extra = {}) {
  let lastSave = 0;
  const save = (pos, dur, force) => {
    if (!force && Date.now() - lastSave < 15000) return;
    lastSave = Date.now();
    const entry = { id: v.id, title: v.title, channel: v.channel, channel_id: v.channel_id, thumb: v.thumb || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, thumb_hq: v.thumb_hq, duration: dur && isFinite(dur) ? Math.round(dur) : v.duration, position: pos && dur && pos > dur - 20 ? 0 : Math.round(pos || 0) };
    store.history = [entry, ...store.history.filter((x) => x.id !== v.id)];
    api.post('/api/yt/history', entry).catch(() => {});
  };
  const common = {
    title: v.title, subtitle: v.channel, poster: v.thumb_hq || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    start: v.position && v.duration && v.position < v.duration - 20 ? v.position : 0,
    onProgress: save, ...extra,
  };
  return playVideo({
    ...common,
    resolve: async () => {
      const info = await api.get('/api/yt/video', { id: v.id });
      extra.ready?.();
      // le flux passe par le serveur : même IP que l'extraction, en-têtes maîtrisés
      // MP4 « tout-en-un » d'abord : les segments HLS de YouTube exigent désormais un jeton (403) ;
      // le HLS ne sert que de secours (directs).
      const px = (u) => `/api/hlsproxy?u=${encodeURIComponent(u)}`;
      // qualité choisie dans Paramètres › Lecture (le serveur choisit le flux) : au-delà de 360p,
      // vidéo et son séparés, lus ensemble ; le MP4 « tout-en-un » (360p) en secours
      const hd = !info.live && info.video_hd && info.audio_hd && (info.hd_height || 0) > (info.stream_height || 0);
      return { src: hd ? px(info.video_hd) : info.live || !info.stream ? null : px(info.stream),
        audioSrc: hd ? px(info.audio_hd) : null, videoOnly: info.video_hd ? px(info.video_hd) : null,
        audioTracks: info.live ? [] : (info.audio_tracks || []).map((t) => ({ ...t, src: px(t.url) })), fallbackSrc: hd && info.stream ? px(info.stream) : null,
        hls: info.hls ? `/api/yt/hls?id=${v.id}` : null,
        maxHeight: os.config.video_quality || 720, live: info.live, chapters: info.chapters, title: info.title, subtitle: info.channel, subtitles: info.subtitles || [] };
    },
  });
}

// Shorts : ▲ ▼ (ou piste suivante / précédente) passent d'un Short à l'autre, le suivant part tout seul.
// Ils ne vont pas dans l'historique, qui sert à reprendre les vidéos longues.
function playShort(cards, i) {
  const v = cards[i]?._short;
  if (!v) return;
  focus(cards[i]);                      // au retour, la carte du dernier Short vu est choisie
  const go = (n) => (cards[n] ? () => playShort(cards, n) : null);
  playYouTube(v, { vertical: true, onProgress: null, start: 0, next: go(i + 1), prev: go(i - 1),
    // liens du suivant demandés d'avance : le passage n'attend pas
    ready: () => { const n = cards[i + 1]?._short; n && api.get('/api/yt/video', { id: n.id }).catch(() => {}); } });
}

// ------------------------------------------------------------------ cartes
function shortCards(items) {
  const cards = items.map((v, i) => {
    const el = h('button.mcard.yt-short.glass.f.lift', { onclick: () => playShort(cards, i) },
      h('div.thumb', {}, imgEl(v.thumb)), v.title ? h('div.body', {}, h('div.t.clamp2', { text: v.title })) : null);
    el._short = v;
    return el;
  });
  return cards;
}

function videoCard(v, onOpen) {
  const pct = v.position && v.duration ? Math.min(100, (v.position / v.duration) * 100) : 0;
  return h('button.mcard.glass.f.lift', { onclick: () => onOpen(v) },
    h('div.thumb', {}, imgEl(v.thumb || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`),
      v.live ? h('span.live', { text: 'EN DIRECT' }) : v.duration ? h('span.dur', { text: fmtDuration(v.duration) }) : null,
      pct ? h('div.progress', {}, h('i', { style: { width: pct + '%' } })) : null),
    h('div.body', {}, h('div.t.clamp2', { text: v.title }),
      h('div.s.ellipsis', { text: [v.channel, v.views != null ? fmtCount(v.views) : null].filter(Boolean).join(' · ') })));
}

// photo ou bannière de chaîne : à la taille utile, et sans dire d'où vient la demande (Google la refuse parfois sinon)
function avatarImg(url, size = 's240') {
  const img = imgEl('');
  img.referrerPolicy = 'no-referrer';
  img.src = url.replace(/=s0$/, '=' + size);
  return img;
}

function listCard(p, onOpen) {
  return h('button.mcard.yt-list.glass.f.lift', { onclick: () => onOpen(p) },
    h('div.thumb', {}, p.thumb ? imgEl(p.thumb) : null, h('span.yt-list-ico', { html: icon('list') })),
    h('div.body', {}, h('div.t.clamp2', { text: p.title })));
}

function channelBubble(c, onOpen) {
  return h('button.yt-chan.f.flat', { onclick: () => onOpen(c) },
    h('div.yt-avatar', {}, c.avatar ? avatarImg(c.avatar) : h('span', { text: (c.title || '?')[0] })),
    h('div.name.ellipsis', { text: c.title }));
}

function row(title, items, sub) {
  return h('section.yt-row', {}, h('div.section', {}, title, sub ? h('small', { text: sub }) : null),
    h('div.hscroll.yt-hs', { 'data-group': '' }, items));
}

// ------------------------------------------------------------------ app
os.register({
  id: 'youtube', name: 'YouTube', icon: 'play', order: 1,
  tile: 'linear-gradient(140deg,#ff7a6b 0%,#f2453d 55%,#c92a2a 100%)', shadow: 'rgba(214,48,49,.32)',
  create(ctx) {
    ctx.body.classList.add('flush');
    let tab = 'home';
    const views = {};
    const tabBar = tabs([
      { id: 'home', label: 'Accueil', icon: 'home' },
      { id: 'shorts', label: 'Shorts', icon: 'bolt' },
      { id: 'search', label: 'Rechercher', icon: 'search' },
      { id: 'subs', label: 'Abonnements', icon: 'subscriptions' },
      { id: 'history', label: 'Historique', icon: 'history' },
    ], tab, (id) => show(id));
    ctx.slot.append(tabBar);
    const container = h('div.yt-views');
    ctx.body.append(container);

    function show(id, opts = {}) {
      ctx.reset();
      tab = id;
      tabBar.select(id);
      for (const [k, v] of Object.entries(views)) v.classList.toggle('hidden', k !== id);
      if (!views[id]) { views[id] = builders[id](); container.append(views[id]); }
      else if (views[id].refresh) views[id].refresh();
      ctx.setSub({ home: 'Tendances de la semaine', shorts: '▲ ▼ pour passer d\'un Short à l\'autre', search: 'Recherche', subs: 'Vos chaînes', history: 'Reprendre où vous en étiez' }[id]);
      if (opts.focus !== false) requestAnimationFrame(() => {
        const f = views[id].querySelector('.f[data-autofocus]') || views[id].querySelector('.f');
        f && focus(f);
      });
      return views[id];
    }

    const openVideo = (v) => ctx.push(detail(v), { title: v.channel || 'Vidéo' });
    const openList = (p) => ctx.push(listPage(p), { title: p.title || 'Playlist' });
    const openChannel = (c) => ctx.push(channelPage(c), { title: c.title || 'Chaîne' });

    const builders = {
      home() {
        const el = h('div.yt-page');
        const load = async () => {
          el.replaceChildren(spinner());
          let home;
          try { home = await api.get('/api/yt/home'); }
          catch (e) { el.replaceChildren(empty('wifiOff', 'YouTube indisponible', e.message, button('Réessayer', { ico: 'refresh', onClick: load }))); return; }
          store.subs = home.subscriptions; store.history = home.history;
          el.replaceChildren();
          const resume = home.history.filter((v) => v.position > 0);
          if (resume.length) el.append(row('Reprendre', resume.slice(0, 12).map((v) => videoCard(v, playYouTube))));
          if (home.subscriptions.length) el.append(row('Vos chaînes', home.subscriptions.map((c) => channelBubble(c, openChannel))));
          // les rangées se remplissent une par une (yt-dlp est séquentiel)
          for (const s of home.shelves) {
            const hs = h('div.hscroll.yt-hs', { 'data-group': '' }, ...Array.from({ length: 5 }, () => h('div.mcard.skeleton', { style: { height: '17rem' } })));
            el.append(h('section.yt-row', {}, h('div.section', {}, s.title, h('small', { text: 'cette semaine' })), hs));
          }
          const rows = el.querySelectorAll('.yt-row .hscroll');
          let i = home.history.filter((v) => v.position > 0).length ? 1 : 0;
          if (home.subscriptions.length) i++;
          for (const s of home.shelves) {
            const target = rows[i++];
            api.get('/api/yt/shelf', { id: s.id }).then((r) => {
              target.replaceChildren(...r.items.map((v) => videoCard(v, openVideo)));
              if (!r.items.length) target.closest('.yt-row').remove();
            }).catch(() => target.closest('.yt-row').remove());
          }
          if (!el.querySelector('.f')) setTimeout(() => { const f = el.querySelector('.f'); f && tab === 'home' && !ctx.depth() && focus(f); }, 2500);
        };
        load();
        return el;
      },

      shorts() {
        const chips = h('div.row.yt-chips', { 'data-group': '' });
        const grid = h('div.yt-shorts');
        let cur = 'shorts', tok = 0;
        const load = async (topic) => {
          cur = topic;
          const t = ++tok;
          for (const c of chips.children) c.classList.toggle('selected', c.dataset.id === cur);
          grid.replaceChildren(spinner());
          try {
            const r = await api.get('/api/yt/shorts', { topic });
            if (t !== tok) return;
            if (!chips.children.length) chips.replaceChildren(...r.topics.map((x) => h('button.chip.f' + (x.id === cur ? '.selected' : ''), { 'data-id': x.id, onclick: () => load(x.id) }, x.title)));
            grid.replaceChildren(...(r.items.length ? shortCards(r.items) : [empty('bolt', 'Aucun Short', 'Essayez un autre thème.')]));
            if (tab === 'shorts' && !ctx.depth() && (!focused() || tabBar.contains(focused()))) focus(chips.querySelector('.selected') || chips.firstChild);
          } catch (e) {
            if (t === tok) grid.replaceChildren(empty('wifiOff', 'Shorts indisponibles', e.message, button('Réessayer', { ico: 'refresh', onClick: () => load(topic) })));
          }
        };
        load(cur);
        return h('div.yt-page', {}, chips, grid);
      },

      search() {
        const input = h('input', { placeholder: 'Rechercher des vidéos, des chaînes…', 'data-label': 'YouTube' });
        input._suggest = (q) => api.get('/api/yt/suggest', { q }).catch(() => []);
        const field = h('div.field.glass.f', { 'data-autofocus': '' }, h('span', { html: icon('search'), style: { display: 'contents' } }), input);
        // le champ entier est focusable : OK ouvre le clavier virtuel
        field.addEventListener('click', () => openKeyboard(input, { label: 'YouTube', suggest: input._suggest }));
        const chips = h('div.row.yt-chips', { 'data-group': '' });
        const results = h('div.grid.c4.yt-grid');
        const el = h('div.yt-page', {}, h('div.row.yt-searchbar', { 'data-group': '' }, field, button('', { ico: 'mic', title: 'Dictée depuis le téléphone', onClick: () => toast('Utilisez le clavier de la télécommande sur votre téléphone', { ico: 'phone' }) })), chips, results);
        const loadChips = async () => {
          const recent = await api.get('/api/yt/suggest', { q: '' }).catch(() => []);
          const base = recent.length ? recent : ['Musique lofi', 'Documentaire nature', 'Recettes', 'Lac Léman', 'Ski Portes du Soleil'];
          chips.replaceChildren(h('span.muted', { text: recent.length ? 'Récentes' : 'Idées' }), ...base.slice(0, 8).map((q) => h('button.chip.f', { onclick: () => run(q) }, q)));
        };
        const run = async (q) => {
          q = (q ?? input.value).trim();
          if (!q) return;
          input.value = q;
          results.replaceChildren(spinner());
          results.style.display = 'block';
          try {
            const list = await api.get('/api/yt/search', { q });
            results.style.display = '';
            results.replaceChildren(...list.map((v) => videoCard(v, openVideo)));
            if (!list.length) results.replaceChildren(empty('search', 'Aucun résultat', `Rien trouvé pour « ${q} »`));
            const f = results.querySelector('.f');
            f && focus(f);
            loadChips();
          } catch (e) {
            results.style.display = 'block';
            results.replaceChildren(empty('wifiOff', 'Recherche impossible', e.message));
          }
        };
        input.addEventListener('submit', () => run());
        el.run = run;
        el.focusInput = () => focus(field);
        loadChips();
        return el;
      },

      subs() {
        const el = h('div.yt-page');
        el.refresh = async () => {
          const home = await api.get('/api/yt/home').catch(() => null);
          if (home) store.subs = home.subscriptions;
          if (!store.subs.length) {
            el.replaceChildren(empty('subscriptions', 'Aucun abonnement', 'Ouvrez une chaîne et choisissez « S\'abonner » : vos chaînes apparaîtront ici, sans compte Google.'));
            return;
          }
          el.replaceChildren(h('div.yt-chan-grid', { 'data-group': '' }, store.subs.map((c) => channelBubble(c, openChannel))), h('div.yt-feed'));
          // fil des dernières vidéos des 4 premières chaînes
          const feed = el.querySelector('.yt-feed');
          for (const c of store.subs.slice(0, 4)) {
            api.get('/api/yt/channel', { id: c.id }).then((ch) => {
              feed.append(row(ch.title, ch.items.slice(0, 12).map((v) => videoCard({ ...v, channel: v.channel || ch.title }, openVideo)), 'dernières vidéos'));
            }).catch(() => {});
          }
        };
        el.refresh();
        return el;
      },

      history() {
        const el = h('div.yt-page');
        el.refresh = async () => {
          const home = await api.get('/api/yt/home').catch(() => null);
          if (home) store.history = home.history;
          el.replaceChildren(store.history.length
            ? h('div.grid.c4.yt-grid', {}, store.history.map((v) => videoCard(v, openVideo)))
            : empty('history', 'Historique vide', 'Les vidéos regardées apparaîtront ici, avec la reprise automatique.'));
        };
        el.refresh();
        return el;
      },
    };

    // ---------------------------------------------------------------- fiche vidéo
    function detail(v) {
      const subBtn = h('button.btn.f.lg');
      const isSub = () => store.subs.some((s) => s.id === v.channel_id);
      const renderSub = () => {
        subBtn.className = 'btn f lg' + (isSub() ? ' active' : '');
        subBtn.innerHTML = icon(isSub() ? 'check' : 'plus') + `<span>${isSub() ? 'Abonné' : 'S\'abonner'}</span>`;
      };
      const hist = store.history.find((x) => x.id === v.id);
      const resume = hist && hist.position > 0 ? hist : null;
      const desc = h('div.yt-desc.clamp3.muted');
      const meta = h('div.yt-meta');
      const more = h('div');
      const el = h('div.yt-detail', {},
        h('div.yt-hero', {},
          h('div.yt-poster.glass', {}, imgEl(v.thumb_hq || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`), v.duration ? h('span.dur', { text: fmtDuration(v.duration) }) : null),
          h('div.yt-info', {},
            h('h2', { text: v.title }), meta,
            h('div.row.yt-actions', { 'data-group': '' },
              h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => playYouTube({ ...v, ...(resume || {}) }) },
                h('span', { html: icon('play'), style: { display: 'contents' } }), resume ? `Reprendre à ${fmtDuration(resume.position)}` : 'Lire'),
              resume ? h('button.btn.f.lg', { onclick: () => playYouTube({ ...v, position: 0 }) }, h('span', { html: icon('restart'), style: { display: 'contents' } }), 'Depuis le début') : null,
              v.channel_id ? subBtn : null,
              v.channel_id ? h('button.btn.f.lg', { onclick: () => openChannel({ id: v.channel_id, title: v.channel }) }, h('span', { html: icon('user'), style: { display: 'contents' } }), 'Chaîne') : null),
            desc)),
        more);
      meta.append(h('span.badge.green', { text: v.channel || 'YouTube' }), v.views != null ? h('span', { text: fmtCount(v.views) }) : null);
      subBtn.onclick = async () => {
        const subscribe = !isSub();
        store.subs = await api.post('/api/yt/subscribe', { id: v.channel_id, title: v.channel, avatar: v.avatar, subscribe });
        renderSub();
        toast(subscribe ? `Abonné à ${v.channel}` : `Désabonné de ${v.channel}`, { ico: subscribe ? 'bell' : 'check' });
      };
      renderSub();
      api.get('/api/yt/video', { id: v.id }).then((info) => {
        v.channel_id = v.channel_id || info.channel_id;
        meta.replaceChildren(h('span.badge.green', { text: info.channel }),
          info.views != null ? h('span', { text: fmtCount(info.views) }) : null,
          info.likes ? h('span', { text: fmtCount(info.likes, 'j\'aime') }) : null,
          info.upload_date ? h('span', { text: new Date(info.upload_date.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) }) : null,
          h('span.badge', { text: `jusqu'à ${os.config.video_quality || 720}p` }));
        desc.textContent = info.description || '';
        if (info.channel_id) {
          api.get('/api/yt/channel', { id: info.channel_id }).then((ch) => {
            v.avatar = ch.avatar;
            const others = ch.items.filter((x) => x.id !== v.id).slice(0, 14);
            if (others.length) more.append(row(`Plus de ${ch.title}`, others.map((x) => videoCard({ ...x, channel: x.channel || ch.title }, openVideo))));
          }).catch(() => {});
        }
      }).catch((e) => { desc.textContent = 'Détails indisponibles : ' + e.message; });
      return el;
    }

    // ---------------------------------------------------------------- chaîne
    function channelPage(c) {
      const el = h('div.yt-channel', {}, spinner());
      api.get('/api/yt/channel', { id: c.id }).then((ch) => {
        const isSub = () => store.subs.some((s) => s.id === ch.id);
        const sb = h('button.btn.f.lg' + (isSub() ? '.active' : '.accent'), { 'data-autofocus': '' });
        const render = () => {
          sb.className = 'btn f lg ' + (isSub() ? 'active' : 'accent');
          sb.innerHTML = icon(isSub() ? 'check' : 'bell') + `<span>${isSub() ? 'Abonné' : 'S\'abonner'}</span>`;
        };
        sb.onclick = async () => {
          const subscribe = !isSub();
          store.subs = await api.post('/api/yt/subscribe', { id: ch.id, title: ch.title, avatar: ch.avatar, subscribe });
          render();
          toast(subscribe ? `Abonné à ${ch.title}` : `Désabonné`, { ico: 'bell' });
        };
        render();
        // onglets de la chaîne : chacun est chargé au premier passage, puis gardé
        const video = (v) => videoCard({ ...v, channel: v.channel || ch.title }, openVideo);
        const grid = (items, empt) => (items.length ? h('div.grid.c4.yt-grid', {}, items) : empty(...empt));
        const lists = (id, empt) => async () => grid((await api.get('/api/yt/channel/tab', { id: ch.id, tab: id })).items.map((p) => listCard(p, openList)), empt);
        const TABS = {
          videos: ['Vidéos', 'film', () => grid(ch.items.map(video), ['film', 'Aucune vidéo', 'Cette chaîne n\'en a pas publié.'])],
          shorts: ['Shorts', 'bolt', async () => {
            const { items } = await api.get('/api/yt/shorts', { channel: ch.id });
            return items.length ? h('div.yt-shorts', {}, shortCards(items)) : empty('bolt', 'Aucun Short', 'Cette chaîne n\'en a pas publié.');
          }],
          streams: ['En direct', 'live', async () => grid((await api.get('/api/yt/channel/tab', { id: ch.id, tab: 'streams' })).items.map(video), ['live', 'Aucun direct', 'Rien à regarder pour le moment.'])],
          releases: ['Sorties', 'music', lists('releases', ['music', 'Aucune sortie', ''])],
          podcasts: ['Podcasts', 'podcast', lists('podcasts', ['podcast', 'Aucun podcast', ''])],
          playlists: ['Playlists', 'list', lists('playlists', ['list', 'Aucune playlist', 'Cette chaîne n\'en a pas créé.'])],
        };
        const panels = {}, content = h('div');
        const open = async (id) => {
          for (const [k, p] of Object.entries(panels)) p.classList.toggle('hidden', k !== id);
          if (panels[id]) return;
          const p = panels[id] = h('div', {}, spinner());
          content.append(p);
          try { p.replaceChildren(await TABS[id][2]()); }
          catch (e) { p.replaceChildren(empty('wifiOff', 'Onglet indisponible', e.message, button('Réessayer', { ico: 'refresh', onClick: () => { p.remove(); delete panels[id]; open(id); focus(bar.querySelector(`[data-id="${id}"]`)); } }))); }
        };
        const bar = tabs((ch.tabs || ['videos']).filter((id) => TABS[id]).map((id) => ({ id, label: TABS[id][0], icon: TABS[id][1] })), 'videos', open);
        bar.classList.add('yt-tabs');
        bar.dataset.band = '';
        open('videos');
        el.replaceChildren(
          h('div.yt-banner', {}, ch.banner ? avatarImg(ch.banner, 'w1707') : null),
          h('div.yt-chan-head.glass', {},
            h('div.yt-avatar.big', {}, ch.avatar ? avatarImg(ch.avatar) : h('span', { text: ch.title[0] })),
            h('div.grow', {}, h('h2', { text: ch.title }), h('div.muted', { text: [ch.subscribers ? fmtCount(ch.subscribers, 'abonnés') : null, `${ch.items.length} vidéos récentes`].filter(Boolean).join(' · ') }),
              ch.description ? h('div.muted.clamp2', { text: ch.description, style: { marginTop: '.5rem', maxWidth: '70rem' } }) : null),
            h('div.row', { 'data-group': '', 'data-band': '' }, sb)),
          bar, content);
        requestAnimationFrame(() => focus(sb));
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Chaîne indisponible', e.message)));
      return el;
    }

    // ---------------------------------------------------------------- playlist
    function listPage(p) {
      const el = h('div.yt-page', {}, spinner());
      api.get('/api/yt/playlist', { id: p.id }).then((r) => {
        if (!r.items.length) { el.replaceChildren(empty('list', 'Playlist vide', 'Aucune vidéo disponible.')); return; }
        // « Tout lire » : les vidéos s'enchaînent
        const play = (i) => playYouTube(r.items[i], { next: r.items[i + 1] ? () => play(i + 1) : null });
        const all = button('Tout lire', { ico: 'play', cls: 'lg primary', onClick: () => play(0) });
        el.replaceChildren(
          h('div.yt-list-head', { 'data-group': '' }, h('div.grow', {}, h('h2', { text: r.title || p.title }), h('div.muted', { text: `${r.items.length} vidéo${r.items.length > 1 ? 's' : ''}` })), all),
          h('div.grid.c4.yt-grid', {}, r.items.map((v) => videoCard(v, openVideo))));
        requestAnimationFrame(() => el.isConnected && focus(all));
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Playlist indisponible', e.message)));
      return el;
    }

    show('home', { focus: false });

    return {
      onBack: () => {
        if (ctx.pop()) return true;
        if (tab !== 'home') { show('home'); return true; }
        return false;
      },
      onArgs: (args) => {
        if (args.search || args.query) {
          const v = show('search');
          if (args.query) v.run(args.query); else v.focusInput();
        }
      },
      onKey: (a) => {
        if (a === 'search') { show('search').focusInput(); return true; }
        return false;
      },
    };
  },
});

