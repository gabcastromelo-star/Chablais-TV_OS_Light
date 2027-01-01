// Radio : stations populaires (Radio Browser), genres, recherche, favoris, et podcasts.
import { h, imgEl } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, tabs, toast, openKeyboard } from '../core/ui.js';
import { audio } from '../core/audio.js';
import { focus } from '../core/nav.js';
import { podcastsView } from './podcasts.js';
import { t } from '../core/i18n.js';

const GENRES = [['pop', 'Pop'], ['rock', 'Rock'], ['jazz', 'Jazz'], ['classical', t('Classique')], ['electronic', t('Électro')], ['news', t('Info')], ['chillout', 'Chill'], ['hip-hop', 'Hip-hop'], ['80s', t('Années 80')], ['country', 'Country']];

os.register({
  id: 'radio', name: t('Radio'), icon: 'radio', order: 6,
  tile: 'linear-gradient(140deg,#ff9f6b 0%,#ff6f4a 50%,#e04a2e 100%)', shadow: 'rgba(224,74,46,.3)',
  create(ctx) {
    let mode = 'top', genre = 'jazz';
    const hero = h('div.radio-hero.glass.hidden');
    const content = h('div');
    ctx.body.append(hero, content);
    const tb = tabs([
      { id: 'top', label: t('Populaires'), icon: 'trending' }, { id: 'favs', label: t('Favoris'), icon: 'heart' },
      { id: 'genres', label: t('Genres'), icon: 'grid' }, { id: 'search', label: t('Rechercher'), icon: 'search' },
      { id: 'podcasts', label: t('Podcasts'), icon: 'podcast' },
    ], mode, (m) => { ctx.reset(); mode = m; render(); });
    ctx.slot.append(tb);
    const pods = podcastsView(ctx);

    const favs = () => os.config.radio_favorites || [];
    const isFav = (s) => favs().some((f) => f.url === s.url);
    const toggleFav = async (s) => {
      const was = isFav(s);
      await os.saveConfig({ radio_favorites: was ? favs().filter((f) => f.url !== s.url) : [...favs(), { id: s.id, name: s.name, url: s.url, favicon: s.favicon, tags: s.tags }] });
      toast(was ? t('{nom} retirée des favoris', { nom: s.name }) : t('{nom} ajoutée aux favoris', { nom: s.name }), { ico: 'heart' });
      renderHero();
      if (mode === 'favs') render();
    };
    const play = (s) => { audio.play({ title: s.name, artist: s.tags || t('Radio'), src: s.url, art: s.favicon, kind: 'radio', live: true, station: s }); };

    const card = (s) => h('button.radio-card.glass.f.lift' + (audio.current?.src === s.url ? '.playing' : ''), { onclick: () => play(s) },
      h('div.rlogo', {}, s.favicon ? imgEl(s.favicon, s.name) : null, h('div.rfb', { html: icon('radio') })),
      h('div.t.ellipsis', { text: s.name }), h('div.s.ellipsis.muted', { text: s.tags || s.country || '' }),
      isFav(s) ? h('div.rheart', { html: icon('heartFill') }) : null);

    function renderHero() {
      const c = audio.current;
      if (!c || c.kind !== 'radio') { hero.classList.add('hidden'); return; }
      hero.classList.remove('hidden');
      const s = c.station || { name: c.title, url: c.src, favicon: c.art, tags: c.artist };
      hero.replaceChildren(
        h('div.rh-logo', {}, s.favicon ? imgEl(s.favicon) : null, h('div.rfb', { html: icon('radio') })),
        h('div.grow', {}, h('div.badge', { text: audio.el.paused ? t('EN PAUSE') : t('● EN DIRECT') }), h('div.rh-name', { text: s.name }), h('div.muted', { text: s.tags || '' })),
        h('div.row', { 'data-group': '' },
          h('button.btn.f.lg.icon.primary', { html: icon(audio.el.paused ? 'play' : 'pause'), onclick: () => audio.toggle() }),
          h('button.btn.f.lg' + (isFav(s) ? '.active' : ''), { onclick: () => toggleFav(s) }, h('span', { html: icon(isFav(s) ? 'heartFill' : 'heart'), style: { display: 'contents' } }), isFav(s) ? t('Favori') : t('Ajouter')),
          h('button.btn.f.lg.icon', { html: icon('stop'), onclick: () => audio.stop() })));
    }

    async function grid(promise) {
      content.replaceChildren(spinner());
      const was = mode;
      const list = await promise.catch(() => []);
      if (mode !== was) return;          // onglet changé pendant le chargement
      content.replaceChildren(list.length ? h('div.grid.c6', {}, list.map(card)) : empty('radio', t('Aucune station'), t('Vérifiez la connexion Internet.')));
      if (os.current === 'radio') { const f = content.querySelector('.f'); f && !hero.contains(document.querySelector('.is-focused')) && focus(f); }
    }

    function render() {
      if (mode === 'podcasts') { ctx.setSub(t('Podcasts')); pods.show(content); return; }
      if (mode === 'top') { ctx.setSub(t('Stations populaires · {pays}', { pays: os.config.radio_country })); grid(api.get('/api/radio/top')); }
      else if (mode === 'favs') {
        ctx.setSub(t('Vos stations'));
        content.replaceChildren(favs().length ? h('div.grid.c6', {}, favs().map(card)) : empty('heart', t('Pas encore de favoris'), t('Lancez une station puis « Ajouter » pour la retrouver ici et sur l\'accueil.')));
      } else if (mode === 'genres') {
        ctx.setSub(t('Par genre'));
        const chips = h('div.row', { 'data-group': '', style: { flexWrap: 'wrap', marginBottom: '1.4rem' } }, GENRES.map(([id, l]) => h('button.chip.f' + (genre === id ? '.selected' : ''), { onclick: () => { genre = id; render(); } }, l)));
        const holder = h('div');
        content.replaceChildren(chips, holder);
        holder.append(spinner());
        api.get('/api/radio/tag', { tag: genre }).then((list) => holder.replaceChildren(h('div.grid.c6', {}, list.map(card)))).catch(() => holder.replaceChildren());
      } else {
        ctx.setSub(t('Rechercher une station'));
        const input = h('input', { placeholder: t('Nom de la station…') });
        const res = h('div');
        const field = h('div.field.glass.f', { 'data-autofocus': '', onclick: () => openKeyboard(input, { label: t('Station') }) }, h('span', { html: icon('search'), style: { display: 'contents' } }), input);
        input.addEventListener('submit', async () => {
          res.replaceChildren(spinner());
          const list = await api.get('/api/radio/search', { q: input.value }).catch(() => []);
          res.replaceChildren(list.length ? h('div.grid.c6', {}, list.map(card)) : empty('search', t('Aucun résultat')));
        });
        content.replaceChildren(h('div.row', { style: { marginBottom: '1.6rem' } }, field), res);
        requestAnimationFrame(() => focus(field));
      }
    }
    bus.on('audio:state', () => { renderHero(); content.querySelectorAll('.radio-card').forEach((c) => c.classList.remove('playing')); });
    render();
    return {
      onShow: renderHero,
      onBack: () => ctx.pop(),
      onArgs: (a) => { if (a && a.tab === 'podcasts' && mode !== 'podcasts') { mode = 'podcasts'; tb.select('podcasts'); render(); } },
    };
  },
});
