// TV en direct (IPTV, playlists M3U) : catégories, favoris, zapping.
import { h, imgEl } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, toast, openKeyboard } from '../core/ui.js';
import { playVideo } from '../core/player.js';
import { focus } from '../core/nav.js';
import { t, tr, locale } from '../core/i18n.js';

os.register({
  id: 'tv', name: t('TV'), icon: 'tv', order: 5,
  tile: 'linear-gradient(140deg,#6fdca0 0%,#2fb36b 45%,#16804a 100%)', shadow: 'rgba(29,145,82,.32)',
  create(ctx) {
    let chans = [], group = '★', filter = '';
    const cats = h('div.tv-cats.glass', { 'data-group': '' });
    const grid = h('div.grid.c5.tv-grid');
    const layout = h('div.tv-layout', {}, cats, h('div.tv-main', {}, grid));
    ctx.body.append(layout);
    const search = h('input', { placeholder: t('Chercher une chaîne'), 'data-label': t('Chaîne') });
    search.addEventListener('input', () => { filter = search.value.toLowerCase(); renderGrid(); });
    ctx.slot.append(h('div.field.glass.f', { style: { minWidth: '22rem' }, onclick: () => openKeyboard(search, { label: t('Chaîne') }) }, h('span', { html: icon('search'), style: { display: 'contents' } }), search),
      button('', { ico: 'refresh', onClick: () => load() }));

    const favs = () => os.config.iptv_favorites || [];
    const isFav = (c) => favs().includes(c.url);
    const toggleFav = async (c) => {
      const list = isFav(c) ? favs().filter((u) => u !== c.url) : [...favs(), c.url];
      await os.saveConfig({ iptv_favorites: list });
      toast(isFav(c) ? t('{nom} ajoutée aux favoris', { nom: c.name }) : t('{nom} retirée des favoris', { nom: c.name }), { ico: 'star' });
      renderGrid();
    };
    const visible = () => chans.filter((c) => (group === '★' ? isFav(c) : group === '∗' || c.group === group) && (!filter || c.name.toLowerCase().includes(filter)));

    const play = (c) => {
      const list = visible();
      const i = list.indexOf(c);
      playVideo({ hls: c.url, src: /\.(mp4|webm)(\?|$)/.test(c.url) ? c.url : null, live: true, title: c.name, subtitle: c.group, poster: null,
        next: list.length > 1 ? () => play(list[(i + 1) % list.length]) : null });
    };

    const chanCard = (c) => {
      const b = h('button.tv-card.glass.f.lift', { onclick: () => play(c) },
        h('div.tv-logo', {}, c.logo ? imgEl(c.logo, c.name) : h('span', { text: c.name.slice(0, 2).toUpperCase() })),
        h('div.t.ellipsis', { text: c.name }), h('div.s.ellipsis.muted', { text: c.group }),
        isFav(c) ? h('div.tv-star', { html: icon('star') }) : null);
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); toggleFav(c); });
      return b;
    };

    function renderCats() {
      const groups = [...new Set(chans.map((c) => c.group))].sort((a, b) => a.localeCompare(b, locale));
      const mk = (id, label, ico) => h('button.tv-cat.f' + (group === id ? '.selected' : ''), { onclick: () => { group = id; renderCats(); renderGrid(); } },
        ico ? h('span', { html: icon(ico), style: { display: 'contents' } }) : null, h('span.ellipsis', { text: tr(label) }));
      cats.replaceChildren(mk('★', t('Favoris'), 'star'), mk('∗', t('Toutes'), 'grid'), ...groups.map((g) => mk(g, g)));
    }
    function renderGrid() {
      if (!os.config.iptv_playlist) {
        ctx.setSub(t('Aucune liste de chaînes'));
        grid.replaceChildren(h('div', { style: { gridColumn: '1 / -1' } }, empty('tv', t('Ajoutez votre liste de chaînes'),
          t('Aucune liste n\'est fournie. Indiquez l\'adresse d\'une liste M3U que vous avez le droit d\'utiliser, par exemple celle de votre opérateur.'),
          button(t('Ajouter une liste'), { ico: 'plus', cls: 'primary', onClick: addList }))));
        return;
      }
      const list = visible();
      ctx.setSub(list.length > 1 ? t('{n} chaînes · ▶❚❚ sur une chaîne : favori', { n: list.length }) : t('{n} chaîne · ▶❚❚ sur une chaîne : favori', { n: list.length }));
      grid.replaceChildren(...(list.length ? list.slice(0, 300).map(chanCard)
        : [h('div', { style: { gridColumn: '1 / -1' } }, empty('star', group === '★' ? t('Pas encore de favoris') : t('Aucune chaîne'), group === '★' ? t('Sur une chaîne, appuyez sur Lecture/Pause pour l\'ajouter aux favoris.') : t('Vérifiez la liste M3U dans Paramètres › Affichage et lecture.')))]));
    }
    function addList() {
      openKeyboard(h('input'), { label: t('Adresse de la liste M3U'), onSubmit: async (v) => {
        if (!v.trim()) return;
        await os.saveConfig({ iptv_playlist: v.trim() });
        load();
      } });
    }
    async function load() {
      grid.replaceChildren(spinner());
      chans = await api.get('/api/iptv/channels').catch(() => []);
      if (!favs().length) group = '∗';
      renderCats(); renderGrid();
      if (os.current === 'tv') { const f = grid.querySelector('.f'); f && focus(f); }
    }
    load();
    return {
      onKey: (a, el) => {
        if (a === 'playpause' && el?.classList.contains('tv-card')) {
          const name = el.querySelector('.t').textContent;
          const c = visible().find((x) => x.name === name);
          if (c) toggleFav(c);
          return true;
        }
        return false;
      },
    };
  },
});
