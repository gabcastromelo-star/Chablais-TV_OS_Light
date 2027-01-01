// Musique locale : titres, albums, artistes, écran « en cours ».
import { h, imgEl, fmtDuration } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, tabs, button } from '../core/ui.js';
import { audio } from '../core/audio.js';
import { focus } from '../core/nav.js';
import { t, tr } from '../core/i18n.js';

const GRADS = ['var(--grad-green)', 'var(--grad-orange)', 'linear-gradient(140deg,#7fd6c2,#2a9d8f)', 'linear-gradient(140deg,#f6c26b,#e0892b)', 'var(--grad-mix)'];
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

function cover(t, cls = '') {
  const el = h('div.cover' + cls, { style: { background: GRADS[hash(t.album || t.title) % GRADS.length] } }, h('div.ci', { html: icon('note') }));
  if (t.has_cover) el.append(imgEl(`/api/media/cover?path=${encodeURIComponent(t.path)}`));
  return el;
}

const toTrack = (t) => ({ title: t.title, artist: t.artist, src: api.raw(t.path), art: t.has_cover ? `/api/media/cover?path=${encodeURIComponent(t.path)}` : null, kind: 'music', path: t.path, album: t.album, duration: t.duration });

os.register({
  id: 'music', parent: 'media', name: t('Musique'), icon: 'music', order: 3,
  tile: 'linear-gradient(140deg,#ffb070 0%,#ff8a3d 50%,#e2601a 100%)', shadow: 'rgba(236,107,28,.32)',
  create(ctx) {
    let mode = 'tracks', lib = [];
    const content = h('div');
    ctx.body.append(content);
    const tb = tabs([
      { id: 'tracks', label: t('Titres'), icon: 'list' }, { id: 'albums', label: t('Albums'), icon: 'grid' },
      { id: 'artists', label: t('Artistes'), icon: 'user' }, { id: 'now', label: t('En cours'), icon: 'play' },
    ], mode, (m) => { ctx.reset(); mode = m; render(); });
    ctx.slot.append(tb);

    const playList = (list, i) => { audio.play(toTrack(list[i]), list.map(toTrack), i); mode = 'now'; tb.select('now'); render(); };

    const trackRow = (t, i, list) => h('button.item.f' + (audio.current?.path === t.path ? '.playing' : ''), { onclick: () => playList(list, i) },
      h('div.lead', { style: { background: 'transparent', color: 'var(--ink-3)', fontWeight: 700 } }, audio.current?.path === t.path ? h('span', { html: icon('volume') }) : String(i + 1)),
      cover(t, '.sm'),
      h('div.txt', {}, h('div.t', { text: t.title }), h('div.s', { text: `${tr(t.artist)} · ${t.album}` })),
      h('div.trail', { text: fmtDuration(t.duration) }));

    function nowPlaying() {
      const c = audio.current;
      if (!c) return empty('music', t('Rien en lecture'), t('Choisissez un titre dans votre bibliothèque.'));
      const pos = h('i'), cur = h('span.tabular'), dur = h('span.tabular');
      const playBtn = h('button.btn.f.xl.icon.primary', { 'data-autofocus': '', onclick: () => audio.toggle(), html: icon(audio.el.paused ? 'play' : 'pause') });
      const shuf = h('button.btn.f.lg.icon' + (audio.shuffle ? '.active' : ''), { html: icon('shuffle'), onclick: () => { audio.shuffle = !audio.shuffle; shuf.classList.toggle('active', audio.shuffle); } });
      const rep = h('button.btn.f.lg.icon' + (audio.repeat ? '.active' : ''), { html: icon('repeat'), onclick: () => { audio.repeat = !audio.repeat; rep.classList.toggle('active', audio.repeat); } });
      const el = h('div.music-now', {},
        h('div.mn-art', {}, c.art ? imgEl(c.art) : h('div.cover.xl', { style: { background: GRADS[hash(c.album || c.title) % GRADS.length] } }, h('div.ci', { html: icon('note') }))),
        h('div.mn-info', {},
          h('div.badge.green', { text: c.kind === 'music' ? (c.album || t('Bibliothèque')) : t('En direct') }),
          h('h2', { text: c.title }), h('div.mn-artist', { text: tr(c.artist) || '' }),
          h('div.mn-progress', {}, cur, h('div.meter', {}, pos), dur),
          h('div.row.mn-ctrls', { 'data-group': '' }, shuf,
            h('button.btn.f.lg.icon', { html: icon('prev'), onclick: () => audio.prev() }), playBtn,
            h('button.btn.f.lg.icon', { html: icon('next'), onclick: () => audio.next() }), rep),
          audio.queue.length > 1 ? h('div.section', { text: t('À suivre') }) : null,
          audio.queue.length > 1 ? h('div.list.mn-queue', {}, audio.queue.slice(audio.index + 1, audio.index + 6).map((t, k) => h('button.item.f', { onclick: () => { audio.index = audio.index + k; audio.next(); } },
            h('div.txt', {}, h('div.t', { text: t.title }), h('div.s', { text: tr(t.artist) }))))) : null));
      const upd = () => {
        const d = audio.el.duration, t = audio.el.currentTime;
        pos.style.width = (isFinite(d) && d ? (t / d) * 100 : 0) + '%';
        cur.textContent = fmtDuration(t);
        dur.textContent = isFinite(d) ? fmtDuration(d) : '';
      };
      upd();
      el._upd = upd;
      el._play = playBtn;
      return el;
    }

    function render() {
      if (mode === 'now') { content.replaceChildren(nowPlaying()); ctx.setSub(t('En cours de lecture')); return; }
      if (!lib.length) { content.replaceChildren(empty('music', t('Bibliothèque vide'), t('Ajoutez des fichiers audio (MP3, FLAC, OGG…) dans le dossier « Musique » ou sur une clé USB.'))); return; }
      ctx.setSub(t('{n} titres', { n: lib.length }));
      if (mode === 'tracks') content.replaceChildren(h('div.list', {}, lib.map((t, i) => trackRow(t, i, lib))));
      else if (mode === 'albums') {
        const albums = {};
        lib.forEach((t) => (albums[t.album + '|' + t.artist] ||= []).push(t));
        content.replaceChildren(h('div.grid.c5', {}, Object.values(albums).map((list) => h('button.mcard.square.glass.f.lift', {
          onclick: () => ctx.push(h('div', {}, h('div.row', { style: { marginBottom: '1.4rem' }, 'data-group': '' }, button(t('Tout lire'), { ico: 'play', cls: 'primary', autofocus: true, onClick: () => playList(list, 0) }), button(t('Aléatoire'), { ico: 'shuffle', onClick: () => { audio.shuffle = true; playList(list, Math.floor(Math.random() * list.length)); } })), h('div.list', {}, list.map((t, i) => trackRow(t, i, list)))), { title: list[0].album }),
        }, h('div.thumb', {}, cover(list[0], '.fill')), h('div.body', {}, h('div.t.ellipsis', { text: list[0].album }), h('div.s.ellipsis', { text: `${tr(list[0].artist)} · ${t('{n} titres', { n: list.length })}` }))))));
      } else {
        const artists = {};
        lib.forEach((t) => (artists[t.artist] ||= []).push(t));
        content.replaceChildren(h('div.list', {}, Object.entries(artists).map(([a, list]) => h('button.item.f', { onclick: () => ctx.push(h('div.list', {}, list.map((t, i) => trackRow(t, i, list))), { title: a }) },
          h('div.lead.orange', { html: icon('user') }), h('div.txt', {}, h('div.t', { text: tr(a) }), h('div.s', { text: list.length > 1 ? t('{n} titres', { n: list.length }) : t('{n} titre', { n: list.length }) })), h('div.trail', { html: icon('arrowRight') })))));
      }
    }

    bus.on('audio:time', () => { const n = content.querySelector('.music-now'); n && n._upd(); });
    bus.on('audio:state', () => {
      const n = content.querySelector('.music-now');
      if (n && mode === 'now') {
        if (n.querySelector('h2')?.textContent !== audio.current?.title) render();
        else n._play.innerHTML = icon(audio.el.paused ? 'play' : 'pause');
      }
    });

    (async () => {
      content.append(spinner());
      lib = await api.get('/api/media/library', { kind: 'music' }).catch(() => []);
      render();
      if (ctx.active ? ctx.active() : os.current === 'music') { const f = content.querySelector('.f'); f && focus(f); }
    })();
    return {
      onBack: () => ctx.pop(),
      onShow: () => { if (audio.current && audio.current.kind === 'music') { mode = 'now'; tb.select('now'); render(); } },
    };
  },
});
