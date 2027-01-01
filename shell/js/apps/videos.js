// Vidéos locales (disque interne, clés USB).
import { h, fmtBytes, fmtRelative } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, tabs } from '../core/ui.js';
import { playVideo } from '../core/player.js';
import { focus } from '../core/nav.js';
import { t } from '../core/i18n.js';

const HUES = [['#4fd08a', '#1d9152'], ['#ffb070', '#ec6b1c'], ['#7fd6c2', '#2a9d8f'], ['#f6c26b', '#e0892b'], ['#9ad46a', '#4f9b2f']];

export function playFile(item) {
  const key = 'pos:' + item.path;
  playVideo({
    // tous les fichiers sont essayés dans le lecteur intégré (Chromium lit aussi beaucoup de MKV en H.264) ;
    // un format qu'il ne connaît pas affiche « Ce format n'est pas pris en charge par le lecteur »
    src: api.raw(item.path),
    title: item.name, subtitle: item.folder,
    start: Number(localStorage.getItem(key) || 0),
    onProgress: (t, d, end) => { if (d && t > d - 15) localStorage.removeItem(key); else if (t > 5) localStorage.setItem(key, Math.floor(t)); },
  });
}

function card(item, i) {
  const [a, b] = HUES[i % HUES.length];
  const pos = Number(localStorage.getItem('pos:' + item.path) || 0);
  return h('button.mcard.glass.f.lift', { onclick: () => playFile(item) },
    h('div.thumb', { style: { background: `linear-gradient(140deg, ${a}, ${b})`, display: 'grid', placeItems: 'center' } },
      h('div', { html: icon('film'), style: { width: '4.5rem', color: 'rgba(255,255,255,.9)' } }),
      h('span.dur', { text: item.path.split('.').pop().toUpperCase() }),
      pos ? h('div.progress', {}, h('i', { style: { width: '40%' } })) : null),
    h('div.body', {}, h('div.t.clamp2', { text: item.name }), h('div.s.ellipsis', { text: `${item.folder} · ${fmtBytes(item.size)} · ${fmtRelative(item.mtime * 1000)}` })));
}

os.register({
  id: 'videos', parent: 'media', name: t('Vidéos'), icon: 'film', order: 2,
  tile: 'linear-gradient(140deg,#7fd6c2 0%,#2fb3a0 50%,#1d8a7a 100%)', shadow: 'rgba(30,140,120,.3)',
  create(ctx) {
    let mode = 'recent';
    let items = [];
    const content = h('div');
    ctx.body.append(content);
    ctx.slot.append(tabs([{ id: 'recent', label: t('Récentes'), icon: 'clock' }, { id: 'folders', label: t('Dossiers'), icon: 'folder' }], mode, (m) => { ctx.reset(); mode = m; render(); }),
      button('', { ico: 'refresh', onClick: () => load() }));
    const render = () => {
      if (!items.length) {
        content.replaceChildren(empty('film', t('Aucune vidéo'), t('Copiez vos films dans le dossier « Vidéos » ou branchez une clé USB : ils apparaîtront ici automatiquement.'),
          button(t('Ouvrir Fichiers'), { ico: 'folder', cls: 'primary', onClick: () => os.launch('files') })));
        return;
      }
      if (mode === 'recent') content.replaceChildren(h('div.grid.c4', {}, items.map(card)));
      else {
        const groups = {};
        items.forEach((it) => (groups[it.folder] ||= []).push(it));
        content.replaceChildren(...Object.entries(groups).map(([f, list]) => h('div', {}, h('div.section', {}, f, h('small', { text: list.length > 1 ? t('{n} vidéos', { n: list.length }) : t('{n} vidéo', { n: list.length }) })), h('div.hscroll', { 'data-group': '', style: { margin: '0 -4rem', padding: '1rem 4rem 2rem' } }, list.map(card)))));
      }
      ctx.setSub(items.length > 1 ? t('{n} vidéos', { n: items.length }) : t('{n} vidéo', { n: items.length }));
    };
    const load = async () => {
      content.replaceChildren(spinner());
      items = await api.get('/api/media/library', { kind: 'videos' }).catch(() => []);
      render();
      const f = content.querySelector('.f');
      f && focus(f);
    };
    load();
    return { onShow: () => {} };
  },
});
