// Navigateur intégré : mode lecture (rendu maison, idéal à la télécommande)
// et mode « web complet » (fenêtre Chromium plein écran sur l'iMac).
import { h, imgEl } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, openKeyboard } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { openExternal, pushArticle, readerKey } from './_reader.js';

os.register({
  id: 'browser', name: 'Navigateur', icon: 'globe', order: 10,
  tile: 'linear-gradient(140deg,#7fd6c2 0%,#3fb6a8 45%,#23877d 100%)', shadow: 'rgba(35,135,125,.3)',
  create(ctx) {
    const input = h('input', { placeholder: 'Adresse ou recherche…' });
    const field = h('div.field.glass.f', { style: { minWidth: '40rem' }, onclick: () => { closeWeb(); openKeyboard(input, { label: 'Adresse' }); } }, h('span', { html: icon('globe'), style: { display: 'contents' } }), input);
    ctx.slot.append(field);
    const go = (raw) => {
      closeWeb();
      raw = (raw || '').trim();
      if (!raw) return;
      if (/^https?:\/\//.test(raw)) return openReader(raw);
      if (/^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(raw)) return openReader('https://' + raw);
      openSearch(raw);
    };
    input.addEventListener('submit', () => go(input.value));

    const start = h('div', {},
      h('div.section', { text: 'Favoris' }),
      h('div.grid.c4', {}, (os.config.bookmarks || []).map((b) => h('button.bm-card.glass.f.lift', { onclick: () => openReader(b.url) },
        h('div.bm-ico', {}, imgEl(`https://www.google.com/s2/favicons?sz=64&domain=${new URL(b.url).hostname}`), h('span', { text: b.title[0] })),
        h('div.t', { text: b.title }), h('div.s.muted.ellipsis', { text: new URL(b.url).hostname })))),
      h('div.br-tip.glass', {}, h('div', { html: icon('reader') }),
        h('div', {}, h('b', { text: 'Mode lecture' }), h('div.muted', { text: 'Les pages sont remises en forme pour la TV : gros texte, images, défilement ↑ ↓ à la télécommande. Le bouton « Web complet » ouvre la vraie page dans une fenêtre plein écran.' }))));
    ctx.body.append(start);
    ctx.setSub('Mode lecture · web complet');

    // DuckDuckGo refuse les recherches envoyées par le serveur de l'OS : sa page de résultats s'affiche alors
    // avec le vrai navigateur, dans la zone de l'application (fenêtre posée sur `zone`). Ecosia en secours.
    let web = null;                 // vue ouverte
    function closeWeb() {
      if (!web) return;
      web = null;
      api.post('/api/browser/close').catch(() => {});
      ctx.pop();
    }
    const ENGINES = [['DuckDuckGo', 'https://duckduckgo.com/?kl=ch-fr&kad=fr_FR&q='], ['Ecosia', 'https://www.ecosia.org/search?q=']];
    async function openWeb(el, q, i = 0) {
      const [name, url] = ENGINES[i];
      const zone = h('div.web-zone', {}, spinner());
      el.replaceChildren(h('div.sr-head', { 'data-group': '' }, h('div.muted.sr-engine.grow', { text: `Résultats ${name}` }),
        button(ENGINES[1 - i][0], { ico: 'search', onClick: () => openWeb(el, q, 1 - i) }), button('Fermer', { ico: 'close', onClick: closeWeb })), zone);
      focus(el.querySelector('.f'));
      const r = zone.getBoundingClientRect(), k = devicePixelRatio;
      const bottom = ctx.body.getBoundingClientRect().bottom;
      zone.style.height = `${bottom - r.top - 12}px`;
      const res = await api.post('/api/browser/open', { url: url + encodeURIComponent(q), name, area: [r.left * k, r.top * k, r.width * k, (bottom - r.top - 12) * k] }).catch(() => ({}));
      if (!res.ok) return false;
      if (el.isConnected && os.current === 'browser') web = el;
      else api.post('/api/browser/close').catch(() => {});      // recherche quittée entre-temps
      return true;
    }

    // résultats de recherche en liste (titre, site, extrait) : un clic ouvre la page en mode lecture
    function openSearch(q) {
      input.value = q;
      const el = h('div.search-res', {}, spinner());
      ctx.push(el, { title: `Recherche : ${q}` });
      api.get('/api/browser/search', { q }).then(async (d) => {
        if (!el.isConnected) return;      // recherche quittée entre-temps
        if (d.blocked && await openWeb(el, q)) return;
        if (!d.results.length) {
          el.replaceChildren(empty('search', 'Aucun résultat', 'Vérifiez la connexion ou essayez d\'autres mots.',
            d.web ? button('Web complet', { ico: 'external', cls: 'primary', onClick: () => openExternal(d.web, 'DuckDuckGo') }) : null));
          requestAnimationFrame(() => { const f = el.querySelector('.f'); f && focus(f); });
          return;
        }
        el.replaceChildren(
          h('div.sr-head', {}, h('div.muted.sr-engine', { text: `${d.results.length} résultats · ${d.engine}` })),
          h('div.list', { 'data-group': '' }, d.results.map((r) => h('button.item.f.sr-item', { onclick: () => openReader(r.url) },
            h('div.lead', {}, imgEl(`https://www.google.com/s2/favicons?sz=64&domain=${r.site}`)),
            h('div.txt', {}, h('div.t', { text: r.title }), h('div.s.sr-site', { text: r.site }), r.snippet ? h('div.s', { text: r.snippet }) : null)))));
        requestAnimationFrame(() => { const f = el.querySelector('.f'); f && focus(f); });
      }).catch((e) => el.replaceChildren(empty('wifiOff', 'Recherche impossible', e.message)));
    }

    const openReader = (url) => { input.value = url; pushArticle(ctx, url); };
    bus.on('browser:closed', () => { if (web) { web = null; ctx.pop(); } });
    return {
      // ouverture d'un article depuis un widget (20 minutes…) : mode lecture directement
      onArgs: (a) => { closeWeb(); if (a?.url) { ctx.reset(); openReader(a.url); } else if (a?.q) { ctx.reset(); openSearch(a.q); } },
      onBack: () => { if (web) { closeWeb(); return true; } return ctx.pop(); },
      onHide: closeWeb,
      onKey: (a) => readerKey(ctx, a),
    };
  },
});
