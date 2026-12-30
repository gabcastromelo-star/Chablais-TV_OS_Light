// 20 Minutes : actualités romandes par rubrique (flux RSS public), articles en mode lecture.
import { h, imgEl, fmtRelative } from '../core/dom.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, tabs } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { pushArticle, readerKey } from './_reader.js';

const SECTIONS = [['', 'À la une'], ['suisse', 'Suisse'], ['monde', 'Monde'], ['economie', 'Économie'], ['sports', 'Sports'],
  ['hi-tech', 'Hi-Tech'], ['sante', 'Santé'], ['lifestyle', 'Lifestyle'], ['faits-divers', 'Faits divers']];

const MENTION = 'Pages de 20min.ch affichées dans l\'interface · application non officielle';

/** Carte d'article, commune à l'app et au widget de l'accueil. */
export const articleCard = (n, onOpen, cls = '') => h('button.wg-art.f' + cls, { onclick: () => onOpen(n) },
  h('div.wg-thumb', {}, n.image ? imgEl(n.image) : null),
  h('div.wg-txt', {}, h('div.t.clamp2', { text: n.title }), n.summary ? h('small.clamp2', { text: n.summary }) : null,
    n.date ? h('small.wg-date', { text: fmtRelative(n.date) }) : null));

os.register({
  id: 'news20', name: '20 Minutes', icon: 'list', order: 1.5,
  tile: 'linear-gradient(140deg,#6aa0ff 0%,#0151fe 55%,#002a81 100%)', shadow: 'rgba(1,81,254,.3)',
  create(ctx) {
    let section = '';
    const list = h('div');
    const bar = tabs(SECTIONS.map(([id, label]) => ({ id, label })), section, (id) => { ctx.reset(); load(id); });
    ctx.body.append(h('div.n20-bar', {}, bar), list);
    const open = (n) => pushArticle(ctx, n.url);

    function load(id) {
      section = id;
      ctx.setSub(MENTION);
      list.replaceChildren(spinner());
      api.get('/api/news/20min', { section: id, limit: 40 }).then(({ items }) => {
        if (section !== id) return;           // rubrique changée entre-temps
        list.replaceChildren(items.length
          ? h('div.n20-grid', { 'data-group': '' }, items.map((n, i) => articleCard(n, open, i ? '' : '.lead')))
          : empty('list', 'Aucun article', 'Cette rubrique est vide pour le moment.'));
        if (!ctx.depth() && !bar.querySelector('.is-focused')) focus(list.querySelector('.f'));
      }).catch((e) => section === id && list.replaceChildren(empty('wifiOff', '20 Minutes indisponible', e.message, button('Réessayer', { ico: 'refresh', cls: 'primary', onClick: () => load(id) }))));
    }
    load('');
    return {
      // article choisi dans le widget de l'accueil ; Retour ramène à la liste
      onArgs: (a) => { if (a?.url) { ctx.reset(); pushArticle(ctx, a.url); } },
      onBack: () => ctx.pop(),
      onKey: (a) => readerKey(ctx, a),
    };
  },
});
