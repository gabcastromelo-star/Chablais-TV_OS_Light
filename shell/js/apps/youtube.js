// YouTube par ses voies officielles, sans clé : flux publics des chaînes, et lecteur officiel pour la vidéo.
// L'interface est la nôtre partout, sauf dans la vidéo, qui appartient entièrement à YouTube.
import { h, imgEl, fmtDuration, fmtCount, fmtRelative } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { focus, focused } from '../core/nav.js';
import { tabs, spinner, empty, toast, button, modal, openKeyboard } from '../core/ui.js';
import { playEmbed } from '../core/ytplayer.js';
import { t, tr, tx, locale } from '../core/i18n.js';

const store = { subs: [], history: [] };

// ------------------------------------------------------------------ page de confidentialité
export const openSite = async (url) => {
  const r = await api.post('/api/browser/open', { url, name: 'YouTube' }).catch(() => ({}));
  if (!r.ok) window.open(url, '_blank', 'noopener');
};
let accepted = null;

/** Page à accepter avant tout contact avec YouTube. Dans Paramètres (review), elle permet de retirer l'accord. */
export function privacyPage({ review = false } = {}) {
  return new Promise((done) => {
    let m;
    const answer = async (ok) => {
      try { accepted = (await api.post('/api/yt/consent', { ok })).ok; }
      catch (e) { toast(tr(e.message), { kind: 'warn' }); return; }
      if (!ok) { store.subs = []; store.history = []; }
      m.close(ok);
    };
    const li = (ico, text) => h('div.yt-priv-li', {}, h('span', { html: icon(ico) }), h('span', { text }));
    m = modal(h('div.yt-priv', {}, h('h2', { text: review ? t('YouTube et vos données') : t('Avant d\'utiliser YouTube') }),
      li('globe', t('Cette application utilise les services de YouTube. Google reçoit votre adresse IP dès que les listes et les images s\'affichent, et peut déposer des cookies quand une vidéo se lance.')),
      li('history', t('Vos chaînes, vos recherches et votre historique restent sur cette TV. Une recherche n\'est envoyée à YouTube que si vous choisissez « Chercher sur youtube.com ».')),
      li('info', t('En continuant, vous acceptez aussi les conditions d\'utilisation de YouTube.')),
      h('div.row.yt-priv-links', { 'data-group': '' },
        button(t('Conditions de YouTube'), { ico: 'external', onClick: () => openSite('https://www.youtube.com/t/terms') }),
        button(t('Confidentialité de Google'), { ico: 'external', onClick: () => openSite('https://policies.google.com/privacy') })),
      h('div.actions', {}, ...(review
        ? [button(t('Retirer mon accord et tout effacer'), { onClick: () => answer(false) }), button(t('Fermer'), { cls: 'primary', autofocus: true, onClick: () => m.close(null) })]
        : [button(t('Refuser'), { onClick: () => m.close(false) }), button(t('Accepter'), { cls: 'primary', autofocus: true, onClick: () => answer(true) })]))),
    { wide: true, onClose: done });
  });
}

async function allowed() {
  accepted ??= (await api.get('/api/yt/consent').catch(() => ({}))).ok ?? null;
  return accepted || !!(await privacyPage());
}

// ------------------------------------------------------------------ lecture
export async function playYouTube(v, extra = {}) {
  if (!(await allowed())) return null;
  let lastSave = 0;
  const save = (pos, dur, force) => {
    if (!force && Date.now() - lastSave < 15000) return;
    lastSave = Date.now();
    const entry = { id: v.id, title: v.title, channel: v.channel, channel_id: v.channel_id, thumb: v.thumb || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, thumb_hq: v.thumb_hq, duration: dur && isFinite(dur) ? Math.round(dur) : v.duration, position: pos && dur && pos > dur - 20 ? 0 : Math.round(pos || 0) };
    store.history = [entry, ...store.history.filter((x) => x.id !== v.id)];
    api.post('/api/yt/history', entry).catch(() => {});
  };
  return playEmbed({
    id: v.id, title: v.title, subtitle: v.channel, untitled: v.untitled,
    start: v.position && v.duration && v.position < v.duration - 20 ? v.position : 0,
    onProgress: save,
    related: v.channel_id ? async (open) => (await api.get('/api/yt/channel', { id: v.channel_id })).items.filter((x) => x.id !== v.id && !x.short)
      .map((x) => videoCard(x, () => open(() => playYouTube(x)))) : null,
    ...extra,
  });
}

// Shorts : ▲ ▼ (ou piste suivante / précédente) passent d'un Short à l'autre, le suivant part tout seul.
// Ils ne vont pas dans l'historique, qui sert à reprendre les vidéos longues.
function playShort(cards, i) {
  const v = cards[i]?._short;
  if (!v) return;
  focus(cards[i]);                      // au retour, la carte du dernier Short vu est choisie
  const go = (n) => (cards[n] ? () => playShort(cards, n) : null);
  playYouTube(v, { vertical: true, onProgress: null, start: 0, next: go(i + 1), prev: go(i - 1) });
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
      v.live ? h('span.live', { text: t('EN DIRECT') }) : v.duration ? h('span.dur', { text: fmtDuration(v.duration) }) : null,
      pct ? h('div.progress', {}, h('i', { style: { width: pct + '%' } })) : null),
    h('div.body', {}, h('div.t.clamp2', { text: v.title }),
      h('div.s.ellipsis', { text: [v.channel, v.views != null ? fmtCount(v.views) : null, v.published ? fmtRelative(v.published) : null].filter(Boolean).join(' · ') })));
}

// photo ou bannière de chaîne : à la taille utile, et sans dire d'où vient la demande (Google la refuse parfois sinon)
function avatarImg(url, size = 's240') {
  const img = imgEl('');
  img.referrerPolicy = 'no-referrer';
  img.src = url.replace(/=s0$/, '=' + size);
  return img;
}

// le flux ne donne ni photo ni bannière de chaîne : l'image de sa dernière vidéo les remplace
const lastVideo = (ch) => ch.items.find((v) => !v.short) || ch.items[0];
function fillAvatar(box, c, ch) {
  const put = (v) => { if (!v) return; const img = imgEl(''); img.loading = 'eager'; img.addEventListener('load', () => box.replaceChildren(img), { once: true }); img.src = v.thumb; };
  if (c.avatar) box.replaceChildren(avatarImg(c.avatar));
  else if (ch) put(lastVideo(ch));
  else api.get('/api/yt/channel', { id: c.id }).then((r) => put(lastVideo(r))).catch(() => {});
  return box;
}
function banner(ch) {
  const v = lastVideo(ch), box = h('div.yt-banner');
  if (!v) return box;
  const img = imgEl(`https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg`);
  // grande image absente : YouTube renvoie une vignette grise de 120 pixels
  img.addEventListener('load', () => { if (img.naturalWidth <= 120) img.src = v.thumb_hq; });
  box.append(img);
  return box;
}

function channelBubble(c, onOpen) {
  return h('button.yt-chan.f.flat', { onclick: () => onOpen(c) },
    fillAvatar(h('div.yt-avatar', {}, h('span', { text: (c.title || '?')[0] })), c),
    h('div.name.ellipsis', { text: c.title }));
}

// mention demandée à côté des contenus venus de YouTube
const source = () => h('div.yt-source.muted', { text: t('Vidéos et titres fournis par YouTube') });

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
      { id: 'home', label: t('Accueil'), icon: 'home' },
      { id: 'shorts', label: t('Shorts'), icon: 'bolt' },
      { id: 'search', label: t('Rechercher'), icon: 'search' },
      { id: 'subs', label: t('Abonnements'), icon: 'subscriptions' },
      { id: 'history', label: t('Historique'), icon: 'history' },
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
      ctx.setSub({ home: t('Les nouveautés de vos chaînes'), shorts: t('▲ ▼ pour passer d\'un Short à l\'autre'), search: t('Recherche'), subs: t('Vos chaînes'), history: t('Reprendre où vous en étiez') }[id]);
      if (opts.focus !== false) requestAnimationFrame(() => {
        const f = views[id].querySelector('.f[data-autofocus]') || views[id].querySelector('.f');
        f && focus(f);
      });
      return views[id];
    }

    const openVideo = (v) => ctx.push(detail(v), { title: v.channel || t('Vidéo') });
    const openChannel = (c) => ctx.push(channelPage(c), { title: c.title || t('Chaîne') });

    // « Ajouter une chaîne » : un lien ou un identifiant, tapé ici ou envoyé depuis le téléphone
    const addChannel = () => openKeyboard(h('input'), { label: t('Lien ou identifiant de la chaîne (UC…)'), onSubmit: (v) => v.trim() && openChannel({ id: v.trim() }) });
    const addBubble = () => h('button.yt-chan.f.flat', { onclick: addChannel }, h('div.yt-avatar', {}, h('span.yt-add', { html: icon('plus') })), h('div.name.ellipsis', { text: t('Ajouter') }));

    const builders = {
      home() {
        const el = h('div.yt-page');
        el.refresh = async () => {
          if (!el.children.length) el.replaceChildren(spinner());
          let home;
          try { home = await api.get('/api/yt/home'); }
          catch (e) { el.replaceChildren(empty('wifiOff', t('YouTube indisponible'), tr(e.message), button(t('Réessayer'), { ico: 'refresh', onClick: el.refresh }))); return; }
          store.subs = home.subscriptions; store.history = home.history;
          const mine = store.subs.length > 0, list = mine ? store.subs : home.suggested;
          const first = !el.dataset.key;
          const key = JSON.stringify([store.subs.map((s) => s.id), store.history.map((v) => v.id + v.position)]);
          if (el.dataset.key === key) return;
          el.dataset.key = key;
          el.replaceChildren();
          const resume = store.history.filter((v) => v.position > 0);
          if (resume.length) el.append(row(t('Reprendre'), resume.slice(0, 12).map((v) => videoCard(v, playYouTube))));
          el.append(row(mine ? t('Vos chaînes') : t('Pour commencer'), [addBubble(), ...list.map((c) => channelBubble(c, openChannel))], mine ? '' : t('ouvrez une chaîne et abonnez-vous')));
          const fill = (title, sub, load) => {
            const hs = h('div.hscroll.yt-hs', { 'data-group': '' }, ...Array.from({ length: 5 }, () => h('div.mcard.skeleton', { style: { height: '17rem' } })));
            const sec = h('section.yt-row', {}, h('div.section', {}, title, h('small', { text: sub })), hs);
            el.append(sec);
            load().then((items) => (items.length ? hs.replaceChildren(...items.map((v) => videoCard(v, openVideo))) : sec.remove())).catch(() => sec.remove());
          };
          fill(t('Nouveautés'), mine ? t('de vos chaînes') : t('des chaînes proposées'), async () => (await api.get('/api/yt/latest')).items.slice(0, 20));
          for (const c of list.slice(0, 8)) fill(c.title, t('dernières vidéos'), async () => (await api.get('/api/yt/channel', { id: c.id })).items.filter((v) => !v.short));
          el.append(source());
          if (tab === 'home' && !ctx.depth() && (!focused()?.isConnected || (first && tabBar.contains(focused())))) focus(el.querySelector('.f'));
        };
        el.refresh();
        return el;
      },

      shorts() {
        const grid = h('div.yt-shorts');
        const el = h('div.yt-page', {}, grid);
        const load = async () => {
          grid.replaceChildren(spinner());
          try {
            const { items } = await api.get('/api/yt/latest', { shorts: 1 });
            grid.replaceChildren(...(items.length ? shortCards(items) : [empty('bolt', t('Aucun Short'), t('Vos chaînes n\'en ont pas publié récemment.'))]));
            if (tab === 'shorts' && !ctx.depth() && items.length) focus(grid.querySelector('.f'));
          } catch (e) {
            grid.replaceChildren(empty('wifiOff', t('Shorts indisponibles'), e.message, button(t('Réessayer'), { ico: 'refresh', onClick: load })));
          }
        };
        load();
        return el;
      },

      search() {
        const input = h('input', { placeholder: t('Rechercher dans vos chaînes'), 'data-label': 'YouTube' });
        input._suggest = (q) => api.get('/api/yt/suggest', { q }).catch(() => []);
        const field = h('div.field.glass.f', { 'data-autofocus': '' }, h('span', { html: icon('search'), style: { display: 'contents' } }), input);
        // le champ entier est focusable : OK ouvre le clavier virtuel
        field.addEventListener('click', () => openKeyboard(input, { label: 'YouTube', suggest: input._suggest }));
        const chips = h('div.row.yt-chips', { 'data-group': '' });
        const results = h('div.grid.c4.yt-grid');
        const el = h('div.yt-page', {}, h('div.row.yt-searchbar', { 'data-group': '' }, field, button('', { ico: 'mic', title: t('Dictée depuis le téléphone'), onClick: () => toast(t('Utilisez le clavier de la télécommande sur votre téléphone'), { ico: 'phone' }) })), chips, results);
        const loadChips = async () => {
          const recent = await api.get('/api/yt/suggest', { q: '' }).catch(() => []);
          const base = recent.length ? recent : [t('nature'), t('histoire'), t('espace'), t('science'), t('musique')];
          chips.replaceChildren(h('span.muted', { text: recent.length ? t('Récentes') : t('Idées') }), ...base.slice(0, 8).map((q) => h('button.chip.f', { onclick: () => run(q) }, q)));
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
            // YouTube ne propose pas de recherche sans clé : le reste se cherche sur son site
            const site = () => button(t('Chercher sur youtube.com'), { ico: 'external', cls: 'lg', onClick: () => openSite('https://www.youtube.com/results?' + new URLSearchParams({ search_query: q })) });
            if (list.length) results.replaceChildren(...list.map((v) => (v.short ? videoCard(v, playYouTube) : videoCard(v, openVideo))), h('div.yt-more', {}, site()));
            else { results.style.display = 'block'; results.replaceChildren(empty('search', t('Rien dans vos chaînes'), t('Aucune vidéo récente pour « {recherche} »', { recherche: q }), site())); }
            const f = results.querySelector('.f');
            f && focus(f);
            loadChips();
          } catch (e) {
            results.style.display = 'block';
            results.replaceChildren(empty('wifiOff', t('Recherche impossible'), e.message));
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
            el.replaceChildren(empty('subscriptions', t('Aucun abonnement'), t('Ouvrez une chaîne et choisissez « S\'abonner » : vos chaînes apparaîtront ici, sans compte Google.'), button(t('Ajouter une chaîne'), { ico: 'plus', cls: 'primary', onClick: addChannel })));
            return;
          }
          el.replaceChildren(h('div.yt-chan-grid', { 'data-group': '' }, addBubble(), store.subs.map((c) => channelBubble(c, openChannel))), h('div.yt-feed'));
          // fil des dernières vidéos des 4 premières chaînes
          const feed = el.querySelector('.yt-feed');
          for (const c of store.subs.slice(0, 4)) {
            api.get('/api/yt/channel', { id: c.id }).then((ch) => {
              feed.append(row(ch.title, ch.items.filter((v) => !v.short).map((v) => videoCard(v, openVideo)), t('dernières vidéos')));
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
            : empty('history', t('Historique vide'), t('Les vidéos regardées apparaîtront ici, avec la reprise automatique.')));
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
        subBtn.innerHTML = icon(isSub() ? 'check' : 'plus') + `<span>${isSub() ? tx('Abonné') : tx('S\'abonner')}</span>`;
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
                h('span', { html: icon('play'), style: { display: 'contents' } }), resume ? t('Reprendre à {position}', { position: fmtDuration(resume.position) }) : t('Lire')),
              resume ? h('button.btn.f.lg', { onclick: () => playYouTube({ ...v, position: 0 }) }, h('span', { html: icon('restart'), style: { display: 'contents' } }), t('Depuis le début')) : null,
              v.channel_id ? subBtn : null,
              v.channel_id ? h('button.btn.f.lg', { onclick: () => openChannel({ id: v.channel_id, title: v.channel }) }, h('span', { html: icon('user'), style: { display: 'contents' } }), t('Chaîne')) : null),
            desc)),
        more, source());
      meta.append(h('span.badge.green', { text: v.channel || 'YouTube' }), v.views != null ? h('span', { text: fmtCount(v.views) }) : null);
      subBtn.onclick = async () => {
        const subscribe = !isSub();
        store.subs = await api.post('/api/yt/subscribe', { id: v.channel_id, title: v.channel, avatar: v.avatar, subscribe });
        renderSub();
        toast(subscribe ? t('Abonné à {chaine}', { chaine: v.channel }) : t('Désabonné de {chaine}', { chaine: v.channel }), { ico: subscribe ? 'bell' : 'check' });
      };
      renderSub();
      api.get('/api/yt/video', { id: v.id }).then((info) => {
        v.channel_id = v.channel_id || info.channel_id;
        meta.replaceChildren(h('span.badge.green', { text: info.channel }),
          info.views != null ? h('span', { text: fmtCount(info.views) }) : null,
          info.published ? h('span', { text: new Date(info.published).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) }) : null);
        desc.textContent = info.description || '';
        if (info.channel_id) {
          api.get('/api/yt/channel', { id: info.channel_id }).then((ch) => {
            const others = ch.items.filter((x) => x.id !== v.id && !x.short);
            if (others.length) more.append(row(t('Plus de {chaine}', { chaine: ch.title }), others.map((x) => videoCard(x, openVideo))));
          }).catch(() => {});
        }
      }).catch((e) => { desc.textContent = t('Détails indisponibles : {message}', { message: tr(e.message) }); });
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
          sb.innerHTML = icon(isSub() ? 'check' : 'bell') + `<span>${isSub() ? tx('Abonné') : tx('S\'abonner')}</span>`;
        };
        sb.onclick = async () => {
          const subscribe = !isSub();
          store.subs = await api.post('/api/yt/subscribe', { id: ch.id, title: ch.title, avatar: c.avatar, subscribe });
          render();
          toast(subscribe ? t('Abonné à {chaine}', { chaine: ch.title }) : t('Désabonné'), { ico: 'bell' });
        };
        render();
        // le flux mélange vidéos et Shorts : un onglet pour chacun
        const videos = ch.items.filter((v) => !v.short), shorts = ch.items.filter((v) => v.short);
        const play = (i) => playYouTube(videos[i], { next: videos[i + 1] ? () => play(i + 1) : null });
        const TABS = {
          videos: [t('Vidéos'), 'film', () => (videos.length ? h('div.grid.c4.yt-grid', {}, videos.map((v) => videoCard(v, openVideo))) : empty('film', t('Aucune vidéo récente'), ''))],
          shorts: [t('Shorts'), 'bolt', () => h('div.yt-shorts', {}, shortCards(shorts))],
        };
        const panels = {}, content = h('div');
        const open = async (id) => {
          for (const [k, p] of Object.entries(panels)) p.classList.toggle('hidden', k !== id);
          if (panels[id]) return;
          const p = panels[id] = h('div', {}, spinner());
          content.append(p);
          try { p.replaceChildren(await TABS[id][2]()); }
          catch (e) { p.replaceChildren(empty('wifiOff', t('Onglet indisponible'), e.message, button(t('Réessayer'), { ico: 'refresh', onClick: () => { p.remove(); delete panels[id]; open(id); focus(bar.querySelector(`[data-id="${id}"]`)); } }))); }
        };
        const bar = tabs((shorts.length ? ['videos', 'shorts'] : ['videos']).map((id) => ({ id, label: TABS[id][0], icon: TABS[id][1] })), 'videos', open);
        bar.classList.add('yt-tabs');
        bar.dataset.band = '';
        open('videos');
        el.replaceChildren(
          banner(ch),
          h('div.yt-chan-head.glass', {},
            fillAvatar(h('div.yt-avatar.big', {}, h('span', { text: ch.title[0] })), c, ch),
            h('div.grow', {}, h('h2', { text: ch.title }), h('div.muted', { text: t('{n} dernières publications', { n: ch.items.length }) })),
            h('div.row', { 'data-group': '', 'data-band': '' }, sb, videos.length ? button(t('Tout lire'), { ico: 'play', cls: 'lg primary', onClick: () => play(0) }) : null,
              button(t('Voir sur YouTube'), { ico: 'external', cls: 'lg', onClick: () => openSite(`https://www.youtube.com/channel/${ch.id}`) }))),
          bar, content, source());
        requestAnimationFrame(() => focus(sb));
      }).catch((e) => el.replaceChildren(empty('wifiOff', t('Chaîne indisponible'), e.message)));
      return el;
    }

    // rien n'est demandé à YouTube avant l'accord
    const start = (async () => {
      if (await allowed()) { show('home', { focus: false }); return true; }
      const again = async () => { if (await allowed()) { tabBar.classList.remove('hidden'); container.replaceChildren(); show('home'); } };
      container.replaceChildren(empty('info', t('YouTube n\'est pas activé'), t('Rien n\'a été envoyé à YouTube.'), button(t('Relire et accepter'), { ico: 'play', cls: 'primary', onClick: again })));
      tabBar.classList.add('hidden');
      focus(container.querySelector('.f'));
      return false;
    })();

    return {
      onBack: () => {
        if (ctx.pop()) return true;
        if (accepted && tab !== 'home') { show('home'); return true; }
        return false;
      },
      onArgs: async (args) => {
        if (!(await start) && !accepted) return;
        if (args.channel) { openChannel({ id: args.channel }); return; }
        if (args.search || args.query) {
          const v = show('search');
          if (args.query) v.run(args.query); else v.focusInput();
        }
      },
      onKey: (a) => {
        if (a === 'search' && accepted) { show('search').focusInput(); return true; }
        return false;
      },
    };
  },
});

