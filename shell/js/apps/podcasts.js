// Podcasts (onglet de l'app Radio) : abonnements, classement, recherche (annuaire Apple + RSS).
import { h, imgEl, fmtDuration, fmtRelative } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, toast, button, openKeyboard } from '../core/ui.js';
import { audio } from '../core/audio.js';
import { focus } from '../core/nav.js';
import { t, tr, tx } from '../core/i18n.js';

export function podcastsView(ctx) {
    let mode = (os.config.podcast_subscriptions || []).length ? 'subs' : 'top';
    const content = h('div');
    const wrap = h('div.pod-view', {}, h('div.row.pod-modes', { 'data-group': '' }), content);
    const modes = wrap.querySelector('.pod-modes');
    const drawModes = () => modes.replaceChildren(...[['subs', t('Abonnements'), 'bookmark'], ['top', t('Classement'), 'trending'], ['search', t('Rechercher'), 'search']].map(([id, label, ico]) =>
      button(label, { ico, cls: mode === id ? 'primary' : '', onClick: () => { mode = id; drawModes(); render(); const f = modes.querySelector('.btn.primary'); f && focus(f); } })));
    const tb = { select: (m) => { mode = m; drawModes(); } };
    const subs = () => os.config.podcast_subscriptions || [];

    const podCard = (p) => h('button.mcard.square.glass.f.lift', { onclick: () => openPodcast(p) },
      h('div.thumb', {}, imgEl(p.image, p.title)), h('div.body', {}, h('div.t.clamp2', { text: p.title }), h('div.s.ellipsis', { text: p.author })));

    function openPodcast(p) {
      const el = h('div', {}, spinner());
      ctx.push(el, { title: p.title });
      api.get('/api/podcasts/feed', p.feed ? { url: p.feed } : { id: p.id }).then((feed) => {
        const isSub = () => subs().some((s) => s.feed === feed.feed);
        const sb = h('button.btn.f.lg');
        const rs = () => { sb.className = 'btn f lg ' + (isSub() ? 'active' : 'accent'); sb.innerHTML = icon(isSub() ? 'check' : 'plus') + `<span>${isSub() ? tx('Abonné') : tx('S\'abonner')}</span>`; };
        sb.onclick = async () => {
          const list = isSub() ? subs().filter((s) => s.feed !== feed.feed) : [{ title: feed.title, author: feed.author, image: feed.image || p.image, feed: feed.feed }, ...subs()];
          await os.saveConfig({ podcast_subscriptions: list });
          rs();
          toast(isSub() ? t('Abonnement ajouté') : t('Abonnement retiré'), { ico: 'bookmark' });
        };
        rs();
        const eps = feed.episodes.map((e) => ({ title: e.title, artist: feed.title, src: e.url, art: e.image || feed.image, kind: 'podcast' }));
        el.replaceChildren(
          h('div.pod-head.glass', {}, h('div.pod-art', {}, imgEl(feed.image || p.image)),
            h('div.grow', {}, h('h2', { text: feed.title }), h('div.muted', { text: feed.author }), h('p.clamp3.muted', { text: feed.description })),
            h('div.col', { 'data-group': '' }, feed.episodes.length ? button(t('Dernier épisode'), { ico: 'play', cls: 'primary', autofocus: true, onClick: () => audio.play(eps[0], eps, 0) }) : null, sb)),
          h('div.section', {}, t('Épisodes'), h('small', { text: `${feed.episodes.length}` })),
          h('div.list', {}, feed.episodes.map((e, i) => h('button.item.f', { onclick: () => { audio.play(eps[i], eps, i); toast(t('Lecture : {titre}', { titre: e.title }), { ico: 'podcast' }); } },
            h('div.lead', { html: icon('play') }),
            h('div.txt', {}, h('div.t', { text: e.title }), h('div.s', { text: e.description })),
            h('div.trail', {}, h('span', { text: e.date ? fmtRelative(e.date) : '' }), e.duration ? h('span.badge.green', { text: fmtDuration(e.duration) }) : null)))));
        requestAnimationFrame(() => { const f = el.querySelector('[data-autofocus]') || el.querySelector('.f'); f && focus(f); });
      }).catch((e) => el.replaceChildren(empty('wifiOff', t('Podcast indisponible'), tr(e.message))));
    }

    function render() {
      if (mode === 'subs') {
        ctx.setSub(t('Vos émissions'));
        content.replaceChildren(subs().length ? h('div.grid.c6', {}, subs().map(podCard)) : empty('podcast', t('Aucun abonnement'), t('Parcourez le classement ou cherchez une émission, puis « S\'abonner ».'), button(t('Voir le classement'), { ico: 'trending', cls: 'primary', onClick: () => { mode = 'top'; tb.select('top'); render(); } })));
      } else if (mode === 'top') {
        ctx.setSub(t('Les plus écoutés en France'));
        content.replaceChildren(spinner());
        api.get('/api/podcasts/top').then((list) => {
          content.replaceChildren(list.length ? h('div.grid.c6', {}, list.map(podCard)) : empty('wifiOff', t('Classement indisponible')));
          if (wrap.isConnected && !ctx.depth() && !wrap.contains(document.querySelector('.is-focused'))) { const f = content.querySelector('.f'); f && focus(f); }
        });
      } else {
        ctx.setSub(t('Rechercher'));
        const input = h('input', { placeholder: t('Émission, thème, animateur…') });
        const res = h('div');
        const field = h('div.field.glass.f', { onclick: () => openKeyboard(input, { label: t('Podcast') }) }, h('span', { html: icon('search'), style: { display: 'contents' } }), input);
        input.addEventListener('submit', async () => {
          res.replaceChildren(spinner());
          const list = await api.get('/api/podcasts/search', { q: input.value }).catch(() => []);
          res.replaceChildren(list.length ? h('div.grid.c6', {}, list.map(podCard)) : empty('search', t('Aucun résultat')));
        });
        content.replaceChildren(h('div.row', { style: { marginBottom: '1.6rem' } }, field), res);
      }
    }
    return {
      // dessine l'onglet dans le conteneur de l'app Radio
      show(target) { drawModes(); render(); target.replaceChildren(wrap); },
    };
}
