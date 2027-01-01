// Navigateur de Chablais OS : recherche, résultats et pages sont affichés par l'interface elle-même
// (cartes, gros texte, télécommande). La page d'origine reste accessible, en plein écran, depuis la lecture.
import { h, imgEl } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, openKeyboard } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { favicon, pushArticle, readerKey } from './_reader.js';
import { t } from '../core/i18n.js';

const RECENT = 'browser.recent';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

os.register({
  id: 'browser', name: t('Navigateur'), icon: 'globe', order: 10,
  tile: 'linear-gradient(140deg,#7fd6c2 0%,#3fb6a8 45%,#23877d 100%)', shadow: 'rgba(35,135,125,.3)',
  create(ctx) {
    const input = h('input', { placeholder: t('Rechercher ou saisir une adresse') });
    const type = () => openKeyboard(input, { label: t('Recherche'), suggest: async (q) => (q ? [] : recent()) });
    // en-tête : seulement quand une recherche ou une page est ouverte (l'accueil a sa grande barre)
    ctx.slot.append(h('div.field.glass.f.br-field', { onclick: type }, h('span', { html: icon('search'), style: { display: 'contents' } }), input));

    const openReader = (url) => pushArticle(ctx, url);
    const go = (raw) => {
      raw = (raw || '').trim();
      if (!raw) return;
      if (/^https?:\/\//.test(raw)) return openReader(raw);
      if (/^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(raw)) return openReader('https://' + raw);
      openSearch(raw);
    };
    input.addEventListener('submit', () => go(input.value));

    const recents = h('div');
    function renderRecents() {
      const list = recent();
      recents.replaceChildren(...(list.length ? [h('div.section', { text: t('Recherches récentes') }),
        h('div.br-recent', { 'data-group': '' }, list.map((q) => h('button.chip.f', { onclick: () => openSearch(q) }, h('span', { html: icon('history'), style: { display: 'contents' } }), q)),
          h('button.chip.f', { onclick: () => { localStorage.removeItem(RECENT); renderRecents(); focus(home.querySelector('.f')); } }, h('span', { html: icon('close'), style: { display: 'contents' } }), t('Effacer')))] : []));
    }
    const home = h('div.br-home', {},
      h('div.br-hero', {}, h('h2', { text: t('Que cherchez-vous ?') }),
        h('button.br-search.f', { 'data-autofocus': '', onclick: () => { input.value = ''; type(); } }, h('span', { html: icon('search') }), h('span', { text: t('Rechercher ou saisir une adresse') }))),
      recents,
      h('div.section', { text: t('Favoris') }),
      h('div.grid.c4', {}, (os.config.bookmarks || []).map((b) => h('button.bm-card.glass.f.lift', { onclick: () => openReader(b.url) },
        h('div.bm-ico', {}, favicon(new URL(b.url).hostname), h('span', { text: b.title[0] })),
        h('div.t', { text: b.title }), h('div.s.muted.ellipsis', { text: new URL(b.url).hostname.replace(/^www\./, '') })))));
    renderRecents();
    ctx.body.append(home);

    // ce que Chablais OS sait faire lui-même avec cette recherche
    function shortcuts(q) {
      const words = plain(q).split(/[^\w+]+/);
      const app = os.apps().find((a) => a.id !== 'browser' && !a.hidden && plain(a.name).split(' ').every((w) => words.includes(w)));
      return [app ? h('button.item.f', { onclick: () => os.launch(app.id) }, h('div.lead', { html: icon(app.icon) }), h('div.txt', {}, h('div.t', { text: t('Ouvrir {nom}', { nom: app.name }) }), h('div.s', { text: t('Application Chablais OS') }))) : null,
        app?.id === 'youtube' ? null : h('button.item.f', { onclick: () => os.launch('youtube', { query: q }) }, h('div.lead.orange', { html: icon('film') }), h('div.txt', {}, h('div.t', { text: t('Voir les vidéos') }), h('div.s', { text: t('Dans YouTube') })))];
    }

    function openSearch(q) {
      input.value = q;
      localStorage.setItem(RECENT, JSON.stringify([q, ...recent().filter((x) => x !== q)].slice(0, 8)));
      renderRecents();
      ctx.reset();
      const el = h('div.search-res', {}, spinner());
      ctx.push(el, { title: t('Résultats pour « {recherche} »', { recherche: q }) });
      api.get('/api/browser/search', { q }).then((d) => {
        if (!el.isConnected) return;      // recherche quittée entre-temps
        const about = d.about;
        const main = h('div.sr-main', { 'data-group': '' },
          d.limited ? h('div.sr-note.glass', {}, h('div', { html: icon('info') }), h('div.grow', {}, h('b', { text: d.installing ? t('Le moteur de recherche s\'installe') : t('Recherche sur tout le web indisponible') }),
            h('div.muted', { text: d.installing ? t('Cela n\'arrive qu\'une fois, après une mise à jour. Refaites votre recherche dans une à deux minutes.') : t('Les moteurs ne répondent pas pour le moment : seuls les articles de Wikipédia sont affichés. Réessayez dans quelques minutes.') }))) : null,
          d.results.map((r) => h('button.sr-card.glass.f', { onclick: () => openReader(r.url) },
            h('div.sr-from', {}, favicon(r.site), h('span.ellipsis', { text: r.site })),
            h('div.t', { text: r.title }), r.snippet ? h('div.s', { text: r.snippet }) : null)),
          d.results.length || about ? null : empty('search', t('Aucun résultat'), t('Vérifiez la connexion ou essayez d\'autres mots.')));
        const side = h('div.sr-side', { 'data-group': '' },
          about ? h('button.sr-about.glass.f', { onclick: () => openReader(about.url) },
            about.image ? h('div.pic', {}, imgEl(about.image)) : null,
            h('div.txt', {}, h('div.t', { text: about.title }), h('div.s', { text: about.snippet }), h('div.more', { text: t('Lire l\'article · Wikipédia') }))) : null,
          h('div.list', {}, shortcuts(q)));
        el.replaceChildren(main, side);
        requestAnimationFrame(() => { const f = main.querySelector('.f') || side.querySelector('.f'); if (f && os.current === 'browser') focus(f); });
      }).catch((e) => el.replaceChildren(empty('wifiOff', t('Recherche impossible'), e.message, button(t('Réessayer'), { ico: 'refresh', cls: 'primary', onClick: () => openSearch(q) }))));
    }

    return {
      onShow: () => { api.post('/api/browser/prepare').catch(() => {}); },
      // ouverture d'un article depuis un widget (20 minutes…) : mode lecture directement
      onArgs: (a) => { if (a?.url) { ctx.reset(); openReader(a.url); } else if (a?.q) openSearch(a.q); },
      onBack: () => ctx.pop(),
      onKey: (a) => readerKey(ctx, a),
    };
  },
});
