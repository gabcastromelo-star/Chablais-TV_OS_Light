// Lecture d'une page dans l'interface : partagée par le navigateur et 20 Minutes.
// Article : texte et images remis en forme. Accueil d'un site : ses titres, en cartes. Les liens s'ouvrent ici aussi.
import { h, imgEl } from '../core/dom.js';
import { api } from '../core/api.js';
import { spinner, empty, button, toast } from '../core/ui.js';
import { focus, focused } from '../core/nav.js';
import { t } from '../core/i18n.js';

export const favicon = (site) => imgEl(`https://www.google.com/s2/favicons?sz=64&domain=${site}`);

/** `bar` : barre « Retour à Chablais » en bas de l'écran, sous le site. */
export async function openExternal(url, name, bar = false) {
  const r = await api.post('/api/browser/open', { url, name, bar });
  if (r.ok) toast(t('{nom} ouvert en plein écran — Accueil pour revenir', { nom: name || t('Site') }), { ico: 'globe' });
  else {
    window.open(url, '_blank');
    toast(t('Mode dev : ouvert dans un nouvel onglet (fenêtre plein écran sur l\'iMac)'), { ico: 'globe' });
  }
}

/** Ouvre la page en mode lecture par-dessus la vue courante de l'app. */
export function pushArticle(ctx, url) {
  const el = h('div.reader', {}, spinner());
  const host = new URL(url).hostname.replace(/^www\./, '');
  ctx.push(el, { title: host });
  const linkCard = (l) => {
    const site = l.site || host;
    return h('button.rd-link.glass.f.lift', { onclick: () => pushArticle(ctx, l.url) },
      h('div.rd-pic', {}, l.image ? imgEl(l.image) : favicon(site)),
      h('div.t', { text: l.title }), l.site ? h('div.s.muted.ellipsis', { text: l.site }) : null);
  };
  api.get('/api/browser/read', { url }).then((p) => {
    // le titre est déjà dans l'en-tête ; sous l'article de 20 Minutes, l'avis sur les commentaires est inutile
    const links = p.links || [];
    const first = p.portal ? -1 : p.blocks.findIndex((b) => b.type === 'h1');
    const title = p.portal ? p.site : p.blocks[first]?.text || p.title;
    const end = p.blocks.findIndex((b) => /^Section commentaires/.test(b.text || ''));
    const blocks = p.portal ? [] : p.blocks.slice(0, end < 0 ? undefined : end).filter((b, i) => i !== first)
      .map((b) => b.type === 'img' ? h('figure', {}, imgEl(b.src, b.alt)) : h(b.type === 'quote' ? 'blockquote' : b.type === 'li' ? 'p.li' : b.type, { text: b.text }));
    el.classList.toggle('portal', p.portal);
    el.replaceChildren(
      h('div.reader-head', { 'data-group': '' },
        h('div.grow', {}, p.portal ? null : h('div.badge.green', { text: p.site }), h('h1', { text: title })),
        button(t('Page d\'origine'), { ico: 'external', autofocus: !p.portal, onClick: () => openExternal(p.url, p.site) })),
      p.image && !p.portal ? h('figure.hero-img', {}, imgEl(p.image)) : null,
      p.description && !p.portal ? h('p.lead', { text: p.description }) : null,
      ...blocks,
      links.length ? h('div.rd-more', {}, p.portal ? null : h('h2', { text: t('À voir aussi sur cette page') }), h('div.grid.c3', {}, links.map(linkCard))) : null,
      blocks.length || links.length ? null : empty('reader', t('Cette page ne peut pas être mise en forme'), t('Son contenu n\'apparaît que dans sa version d\'origine.')));
    if (el.isConnected && !el.classList.contains('hidden')) requestAnimationFrame(() => focus(el.querySelector(p.portal ? '.rd-link' : '[data-autofocus]')));
  }).catch((e) => el.replaceChildren(empty('wifiOff', t('Page inaccessible'), e.message, button(t('Page d\'origine'), { ico: 'external', cls: 'primary', onClick: () => openExternal(url) }))));
}

/** Haut/bas font défiler l'article ; tout en haut, « haut » remonte vers les boutons ; en bas, on passe aux liens. */
export function readerKey(ctx, a) {
  const el = ctx.body.lastElementChild;
  if (!ctx.depth() || !el?.classList.contains('reader') || !['up', 'down', 'pageup', 'pagedown'].includes(a)) return false;
  if (el.classList.contains('portal')) return false;
  const sc = ctx.body, cur = focused(), link = el.querySelector('.rd-link');
  if (cur?.classList.contains('rd-link')) {
    if (a !== 'up' || cur.offsetTop > link.offsetTop + 4) return false;    // première rangée de liens : retour au texte
    focus(el.querySelector('[data-autofocus]'), { noScroll: true });
  } else if (a === 'down' && link && link.getBoundingClientRect().top < sc.getBoundingClientRect().bottom - 60) {
    focus(link);
    return true;
  }
  const dy = (a === 'up' || a === 'pageup' ? -1 : 1) * sc.clientHeight * (a.startsWith('page') ? 0.85 : 0.3);
  if (a === 'up' && sc.scrollTop < 10) return false;
  sc.scrollBy({ top: dy, behavior: document.documentElement.classList.contains('fx-eco') ? 'auto' : 'smooth' });
  return true;
}
