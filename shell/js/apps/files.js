// Gestionnaire de fichiers (dossier personnel, clés USB) avec ouverture par type.
import { h, fmtBytes, fmtRelative } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, toast } from '../core/ui.js';
import { audio } from '../core/audio.js';
import { playFile } from './videos.js';
import { openViewer } from './photos.js';
import { t, tr } from '../core/i18n.js';

const KIND_ICON = { dir: 'folder', video: 'film', audio: 'music', image: 'image', file: 'file', root: 'folder' };

os.register({
  id: 'files', parent: 'media', name: t('Fichiers'), icon: 'folder', order: 12,
  tile: 'linear-gradient(140deg,#ffcf70 0%,#f5b041 50%,#d98e1c 100%)', shadow: 'rgba(217,142,28,.3)',
  create(ctx) {
    const content = h('div');
    ctx.body.append(content);
    const crumbs = h('div.row.muted', { style: { fontWeight: 600 } });
    ctx.slot.append(crumbs);

    const row = (it, list) => h('button.item.f', { onclick: () => open(it, list) },
      h('div.lead' + (it.kind === 'dir' || it.kind === 'root' ? '' : '.orange'), { html: icon(it.path?.startsWith('/media') && it.kind === 'root' ? 'usb' : KIND_ICON[it.kind] || 'file') }),
      h('div.txt', {}, h('div.t', { text: it.kind === 'root' ? tr(it.name) : it.name }), h('div.s', { text: it.kind === 'root' ? it.path : [it.size != null ? fmtBytes(it.size) : t('Dossier'), it.mtime ? fmtRelative(it.mtime * 1000) : ''].filter(Boolean).join(' · ') })),
      h('div.trail', { html: icon(it.kind === 'dir' || it.kind === 'root' ? 'arrowRight' : 'play') }));

    function open(it, list) {
      if (it.kind === 'dir' || it.kind === 'root') return browse(it.path, true);
      const name = it.name.replace(/\.[^.]+$/, '');
      if (it.kind === 'video') return playFile({ ...it, name, folder: it.path.split(/[\\/]/).slice(-2, -1)[0] });
      if (it.kind === 'audio') {
        const tracks = list.filter((x) => x.kind === 'audio').map((x) => ({ title: x.name.replace(/\.[^.]+$/, ''), artist: t('Fichiers'), src: api.raw(x.path), kind: 'music', path: x.path }));
        return audio.play(tracks.find((t) => t.path === it.path), tracks, tracks.findIndex((t) => t.path === it.path));
      }
      if (it.kind === 'image') {
        const imgs = list.filter((x) => x.kind === 'image').map((x) => ({ ...x, name: x.name.replace(/\.[^.]+$/, ''), folder: '' }));
        return openViewer(imgs, imgs.findIndex((x) => x.path === it.path));
      }
      toast(t('Ce type de fichier ne peut pas être ouvert sur la TV'), { kind: 'warn' });
    }

    async function browse(path, push) {
      const el = h('div', {}, spinner());
      if (push) ctx.push(el, { title: path.split(/[\\/]/).filter(Boolean).pop() });
      else content.replaceChildren(el);
      const d = await api.get('/api/files/list', { path }).catch((e) => ({ error: e.message }));
      if (d.error) { el.replaceChildren(empty('lock', t('Accès impossible'), tr(d.error))); return; }
      crumbs.textContent = d.path;
      el.replaceChildren(d.items.length ? h('div.list', {}, d.items.map((it) => row(it, d.items))) : empty('folder', t('Dossier vide')));
      const f = el.querySelector('.f'); f && requestAnimationFrame(() => f.classList.contains('is-focused') || import('../core/nav.js').then((n) => n.focus(f)));
    }

    (async () => {
      content.replaceChildren(spinner());
      const roots = await api.get('/api/files/roots').catch(() => []);
      ctx.setSub(t('Dossier personnel et supports amovibles'));
      content.replaceChildren(roots.length ? h('div.list', {}, roots.map((r) => row(r, roots))) : empty('usb', t('Aucun stockage')));
    })();
    return { onBack: () => { const r = ctx.pop(); if (!ctx.depth()) crumbs.textContent = ''; return r; } };
  },
});
