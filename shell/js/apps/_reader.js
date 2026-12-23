// Lecture d'un article dans l'interface : partagée par le navigateur et 20 Minutes.
import { h, imgEl } from '../core/dom.js';
import { api } from '../core/api.js';
import { spinner, empty, button, toast } from '../core/ui.js';
import { focus } from '../core/nav.js';

export async function openExternal(url, name) {
  const r = await api.post('/api/browser/open', { url });
  if (r.ok) toast(`${name || 'Site'} ouvert en plein écran — Accueil pour revenir`, { ico: 'globe' });
  else {
    window.open(url, '_blank');
    toast('Mode dev : ouvert dans un nouvel onglet (fenêtre plein écran sur l\'iMac)', { ico: 'globe' });
  }
}

/** Ouvre l'article en mode lecture par-dessus la vue courante de l'app. */
export function pushArticle(ctx, url) {
  const el = h('div.reader', {}, spinner());
  ctx.push(el, { title: new URL(url).hostname });
  api.get('/api/browser/read', { url }).then((p) => {
    // le titre est déjà dans l'en-tête ; sous l'article de 20 Minutes, l'avis sur les commentaires est inutile
    const first = p.blocks.findIndex((b) => b.type === 'h1');
    const title = p.blocks[first]?.text || p.title;
    const end = p.blocks.findIndex((b) => /^Section commentaires/.test(b.text || ''));
    const blocks = p.blocks.slice(0, end < 0 ? undefined : end).filter((b, i) => i !== first)
      .map((b) => b.type === 'img' ? h('figure', {}, imgEl(b.src, b.alt)) : h(b.type === 'quote' ? 'blockquote' : b.type === 'li' ? 'p.li' : b.type, { text: b.text }));
    el.replaceChildren(
      h('div.reader-head', { 'data-group': '' },
        h('div.grow', {}, h('div.badge.green', { text: p.site }), h('h1', { text: title })),
        button('Web complet', { ico: 'external', cls: 'primary', autofocus: true, onClick: () => openExternal(p.url, p.site) })),
      p.image ? h('figure.hero-img', {}, imgEl(p.image)) : null,
      p.description ? h('p.lead', { text: p.description }) : null,
      ...blocks,
      blocks.length ? null : empty('reader', 'Page peu lisible en mode lecture', 'Essayez « Web complet ».'));
    if (el.isConnected) requestAnimationFrame(() => focus(el.querySelector('[data-autofocus]')));
  }).catch((e) => el.replaceChildren(empty('wifiOff', 'Page inaccessible', e.message, button('Web complet', { ico: 'external', cls: 'primary', onClick: () => openExternal(url) }))));
}

/** Haut/bas font défiler l'article ; tout en haut, « haut » remonte vers les boutons. */
export function readerKey(ctx, a) {
  if (!ctx.depth() || !ctx.body.lastElementChild?.classList.contains('reader') || !['up', 'down', 'pageup', 'pagedown'].includes(a)) return false;
  const sc = ctx.body;
  const dy = (a === 'up' || a === 'pageup' ? -1 : 1) * sc.clientHeight * (a.startsWith('page') ? 0.85 : 0.3);
  if (a === 'up' && sc.scrollTop < 10) return false;
  sc.scrollBy({ top: dy, behavior: document.documentElement.classList.contains('fx-eco') ? 'auto' : 'smooth' });
  return true;
}
