// Photos : grille, albums par dossier, visionneuse plein écran, diaporama.
import { h, $, imgEl, fmtRelative } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, tabs, button } from '../core/ui.js';
import { pushLayer, popLayer, focus } from '../core/nav.js';
import { t, tx } from '../core/i18n.js';

export function openViewer(list, index) {
  let i = index, slideshow = null, info = false;
  const img = h('img.pv-img');
  const cap = h('div.pv-cap.glass.glass-strong');
  const counter = h('span.badge');
  const ssBtn = h('button.btn.f', { onclick: () => toggleShow() });
  const bar = h('div.pv-bar', { 'data-group': '' },
    h('button.btn.f.icon', { html: icon('arrowLeft'), onclick: () => go(-1) }), ssBtn,
    h('button.btn.f.icon', { html: icon('arrowRight'), onclick: () => go(1), 'data-autofocus': '' }),
    h('button.btn.f.icon', { html: icon('close'), onclick: () => close() }));
  const root = h('div.photo-viewer', {}, img, h('div.pv-ui', {}, cap, bar));
  $('#overlays').append(root);
  const show = () => {
    const it = list[i];
    img.classList.remove('kb', 'in');
    void img.offsetWidth;
    img.src = api.raw(it.path);
    img.classList.add('in');
    if (slideshow) img.classList.add('kb');
    cap.replaceChildren(h('div.t', { text: it.name }), h('div.s', { text: `${it.folder} · ${fmtRelative(it.mtime * 1000)}` }), counter);
    counter.textContent = `${i + 1} / ${list.length}`;
  };
  const go = (d) => { i = (i + d + list.length) % list.length; show(); };
  const toggleShow = () => {
    if (slideshow) { clearInterval(slideshow); slideshow = null; root.classList.remove('ss'); }
    else { slideshow = setInterval(() => go(1), 6000); root.classList.add('ss'); show(); }
    ssBtn.innerHTML = icon(slideshow ? 'pause' : 'play') + `<span>${slideshow ? tx('Pause') : tx('Diaporama')}</span>`;
  };
  ssBtn.innerHTML = icon('play') + `<span>${tx('Diaporama')}</span>`;
  const layer = pushLayer({
    root, media: true,
    onBack: () => close(),
    onKey: (a, el) => {
      if (root.classList.contains('ss') && ['left', 'right', 'ok', 'up', 'down'].includes(a) && !info) {
        root.classList.remove('ss'); info = true; return true;
      }
      if (a === 'playpause') { toggleShow(); return true; }
      if ((a === 'left' || a === 'right') && !el?.closest('.pv-bar')) { go(a === 'left' ? -1 : 1); return true; }
      return false;
    },
  });
  function close() { clearInterval(slideshow); root.remove(); popLayer(layer); }
  show();
  return { toggleShow };
}

os.register({
  id: 'photos', parent: 'media', name: t('Photos'), icon: 'image', order: 4,
  tile: 'linear-gradient(140deg,#ffd36e 0%,#ffae42 45%,#f2852a 100%)', shadow: 'rgba(242,133,42,.3)',
  create(ctx) {
    let mode = 'all', items = [];
    const content = h('div');
    ctx.body.append(content);
    ctx.slot.append(tabs([{ id: 'all', label: t('Toutes'), icon: 'grid' }, { id: 'albums', label: t('Albums'), icon: 'folder' }], mode, (m) => { ctx.reset(); mode = m; render(); }),
      button(t('Diaporama'), { ico: 'play', cls: 'accent', onClick: () => items.length && openViewer(items, 0).toggleShow() }));
    const tile = (list, i) => h('button.photo-tile.f.scale', { onclick: () => openViewer(list, i) }, imgEl(api.raw(list[i].path), list[i].name));
    const render = () => {
      if (!items.length) { content.replaceChildren(empty('image', t('Aucune photo'), t('Déposez vos images dans « Images » ou branchez un appareil photo / une clé USB.'))); return; }
      ctx.setSub(items.length > 1 ? t('{n} photos', { n: items.length }) : t('{n} photo', { n: items.length }));
      if (mode === 'all') content.replaceChildren(h('div.photo-grid', {}, items.map((_, i) => tile(items, i))));
      else {
        const groups = {};
        items.forEach((it) => (groups[it.folder] ||= []).push(it));
        content.replaceChildren(h('div.grid.c4', {}, Object.entries(groups).map(([f, list]) => h('button.album-card.glass.f.lift', {
          onclick: () => ctx.push(h('div.photo-grid', {}, list.map((_, i) => tile(list, i))), { title: f }),
        }, h('div.stack', {}, list.slice(0, 3).reverse().map((p) => imgEl(api.raw(p.path)))), h('div.body', {}, h('div.t', { text: f }), h('div.s.muted', { text: t('{n} photos', { n: list.length }) }))))));
      }
    };
    (async () => {
      content.append(spinner());
      items = await api.get('/api/media/library', { kind: 'photos' }).catch(() => []);
      render();
      if (ctx.active ? ctx.active() : os.current === 'photos') { const f = content.querySelector('.f'); f && focus(f); }
    })();
    return { onBack: () => ctx.pop() };
  },
});
