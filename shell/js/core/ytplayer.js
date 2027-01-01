// Lecture YouTube : lecteur officiel intégré (API IFrame de YouTube), avec ses annonces.
// L'interface affichée est celle de YouTube : rien ne la recouvre. La télécommande la pilote par l'API ; ce qu'elle
// ne peut pas atteindre (sous-titres, vitesse, fermer) est dans une barre rangée AU-DESSUS de la vidéo, qui se
// décale pour lui laisser la place (▲, ou la souris tout en haut de l'écran).
import { h, $ } from './dom.js';
import { icon } from './icons.js';
import { pushLayer, popLayer, focus } from './nav.js';
import { api, bus, send } from './api.js';
import { choose } from './ui.js';
import { os } from './os.js';
import { claimPlayer, releasePlayer } from './player.js';
import { t, tr, lang, locale } from './i18n.js';

let apiReady = null;
function loadApi() {
  apiReady ||= new Promise((ok, ko) => {
    const lost = () => { apiReady = null; s.remove(); ko(new Error(t('YouTube ne répond pas. Vérifiez la connexion Internet.'))); };
    const s = h('script', { src: 'https://www.youtube.com/iframe_api' });
    const timer = setTimeout(lost, 15000);
    s.addEventListener('error', () => { clearTimeout(timer); lost(); });
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); ok(window.YT); };
    document.head.append(s);
  });
  return apiReady;
}

const ERRORS = {
  2: t('L\'adresse de cette vidéo n\'est pas valable.'),
  5: t('Le lecteur de YouTube n\'a pas pu lire cette vidéo.'),
  100: t('Cette vidéo a été supprimée ou rendue privée.'),
  101: t('Cette vidéo n\'est pas lisible ici : son auteur la réserve au site de YouTube, ou elle n\'existe plus.'),
};
ERRORS[150] = ERRORS[101];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const fmtSpeed = (r) => r.toLocaleString(locale) + '×';
const LANGS = ['fr', 'en', 'de', 'it', 'es', 'pt'];

/**
 * playEmbed({ id, title, subtitle, start, onProgress(t, durée, fin), next, prev, vertical })
 * vertical : ▲ ▼ changent de vidéo (Shorts)
 */
export function playEmbed(opts) {
  const lbl = (ico, text) => [h('span', { html: icon(ico), style: { display: 'contents' } }), h('span.lbl', { text })];
  const title = h('div.ttl', { text: opts.title || '' });
  const subBtn = h('button.btn.f.hidden', { onclick: () => pickSub() }, lbl('subtitles', t('Sous-titres')));
  const speedBtn = h('button.btn.f', { onclick: () => pickSpeed() }, h('span.lbl', { text: t('Vitesse {vitesse}', { vitesse: '1×' }) }));
  const closeBtn = h('button.btn.f', { onclick: () => close(), 'data-autofocus': '' }, lbl('close', t('Fermer')));
  const relBtn = opts.related && !opts.vertical ? h('button.btn.f', { onclick: () => showRelated() }, lbl('list', t('De la même chaîne'))) : null;
  const rel = h('div.yt-rel.hscroll.hidden', { 'data-group': '' });
  const note = h('div.yt-note');
  const tools = h('div.yt-tools', { 'data-group': '' }, closeBtn, title, note, relBtn, subBtn, speedBtn,
    opts.next ? h('button.btn.f', { onclick: () => go(opts.next) }, lbl('next', t('Suivant'))) : null);
  const vars = { enablejsapi: 1, autoplay: 1, controls: 1, disablekb: 1, fs: 0, rel: 0, playsinline: 1, hl: lang === 'zh' ? 'zh-CN' : lang === 'pt' ? 'pt-PT' : lang, origin: location.origin,
    start: Math.round(opts.start || 0), ...(LANGS.includes(os.config.subtitles?.auto) ? { cc_load_policy: 1, cc_lang_pref: os.config.subtitles.auto } : {}) };
  // sandbox sans « allow-popups » ni « allow-top-navigation » : un clic sur le logo, le titre ou une annonce
  // n'ouvre rien, sinon on sortirait de la TV sans moyen simple d'y revenir
  const mount = h('iframe', { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(opts.id)}?${new URLSearchParams(vars)}`,
    sandbox: 'allow-scripts allow-same-origin allow-presentation', allow: 'autoplay; encrypted-media; picture-in-picture',
    referrerpolicy: 'strict-origin-when-cross-origin', title: t('Lecteur YouTube') });
  const box = h('div.yt-box', {}, mount);
  const stage = h('div.yt-stage', {}, box);
  const root = h('div.player.yt.idle', {}, tools, rel, stage);
  $('#overlays').append(root);

  let yt = null, ready = false, closed = false, live = false, idleT, poll, waitT, refocusT, sub = -1, want = null, applied = null, wantUntil = 0, aim = 0, aimAt = 0;
  const pref = os.config.subtitles?.auto || 'auto';
  const state = () => (ready ? yt.getPlayerState() : -1);
  const paused = () => state() === 2;
  const now = () => (ready ? yt.getCurrentTime() || 0 : 0);
  const length = () => (ready ? yt.getDuration() || 0 : 0);

  // YouTube choisit la qualité d'après la taille du lecteur : on lui donne la hauteur choisie dans les
  // réglages, agrandie ensuite à l'écran (le 1080p est trop lourd pour l'iMac 2007)
  const fit = () => {
    const w = stage.clientWidth, H = stage.clientHeight;
    const k = Math.max(1, H / (os.config.video_quality || 720));
    Object.assign(box.style, { width: w / k + 'px', height: H / k + 'px', transform: k > 1 ? `scale(${k})` : '' });
  };
  const sizer = new ResizeObserver(fit);
  sizer.observe(stage);
  fit();

  // .idle : barre rangée
  const rest = () => { clearTimeout(idleT); root.classList.add('idle'); rel.classList.add('hidden'); };
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(rest, rel.classList.contains('hidden') ? 6000 : 30000);
  };
  // Les dernières vidéos de la même chaîne, lues sur la TV
  async function showRelated() {
    if (!rel.classList.contains('hidden')) { rel.classList.add('hidden'); focus(relBtn); return; }
    rel.replaceChildren(h('div.spinner'));
    rel.classList.remove('hidden');
    wake();
    const cards = await opts.related((fn) => go(fn)).catch(() => []);
    if (closed || rel.classList.contains('hidden')) return;
    rel.replaceChildren(...(cards.length ? cards : [h('div', { text: t('Aucune vidéo proposée pour le moment.') })]));
    if (cards.length) focus(cards[0]);
  }
  // volume et messages : dans la barre, jamais sur la vidéo
  let noteT;
  const offNote = bus.on('player:note', (text) => {
    note.textContent = text;
    root.classList.add('noted');
    clearTimeout(noteT);
    noteT = setTimeout(() => { root.classList.remove('noted'); note.textContent = ''; }, 2200);
  });
  const toggle = () => { if (ready) paused() || state() === 5 ? yt.playVideo() : yt.pauseVideo(); };
  const seek = (d) => {
    if (!ready || live || !length()) return;
    // appuis rapprochés : ils s'additionnent, sans attendre que YouTube annonce sa nouvelle position
    const from = Date.now() - aimAt < 1200 ? aim : now();
    aim = Math.max(0, Math.min(length() - 1, from + d));
    aimAt = Date.now();
    yt.seekTo(aim, true);
  };
  function update() {
    if (!ready) return;
    if (Date.now() < wantUntil) syncSubs();
    const d = length();
    if (opts.onProgress && d && !live) opts.onProgress(now(), d);
  }
  const report = () => send({ type: 'shell_state', merge: true, state: { playing: { title: opts.title, paused: paused(), kind: 'video' } } });

  async function pickSpeed() {
    if (!ready) return;
    const v = await choose(t('Vitesse de lecture'), SPEEDS.map((r) => ({ value: r, label: r === 1 ? t('Normale (1×)') : fmtSpeed(r) })), { current: yt.getPlaybackRate() });
    if (closed) return;
    focus(speedBtn);
    if (v == null) return;
    yt.setPlaybackRate(v);
    speedBtn.querySelector('.lbl').textContent = t('Vitesse {vitesse}', { vitesse: fmtSpeed(v) });
  }
  const subTracks = () => {
    let list = [];
    try { list = yt.getOption('captions', 'tracklist') || []; } catch { /* vidéo sans sous-titres */ }
    const rank = (t) => { const i = LANGS.indexOf(t.languageCode.split('-')[0]); return i < 0 ? 99 : i; };
    return [...list].sort((a, b) => rank(a) - rank(b));
  };
  const subLabel = (s) => { subBtn.querySelector('.lbl').textContent = s ? `${t('Sous-titres')} · ${s.languageCode.split('-')[0]}` : t('Sous-titres'); };
  function syncSubs() {
    const list = subTracks();
    subBtn.classList.toggle('hidden', !list.length);
    if (!list.length) return;
    // YouTube remet parfois de lui-même les sous-titres de la vidéo précédente : au départ, c'est le
    // réglage de la TV qui décide ; ensuite, le choix fait dans la liste
    if (want === null) {
      want = list.find((t) => t.languageCode.split('-')[0] === pref)?.languageCode || '';
      wantUntil = Date.now() + 8000;
    }
    let cur = '';
    try { cur = yt.getOption('captions', 'track')?.languageCode || ''; } catch { /* aucun */ }
    // (l'API ne dit pas toujours quelle langue est affichée : on ne renvoie donc pas le même choix en boucle)
    if ((applied !== want || (cur && cur !== want)) && Date.now() < wantUntil) {
      applied = want;
      yt.setOption('captions', 'track', want ? { languageCode: want } : {});
      cur = want;
    }
    cur ||= want;
    const i = list.findIndex((t) => t.languageCode === cur);
    if (i !== sub || !subBtn.dataset.ok) { sub = i; subBtn.dataset.ok = '1'; subLabel(list[sub]); }
  }
  async function pickSub() {
    const list = subTracks();
    if (!list.length) return;
    const v = await choose(t('Sous-titres'), [{ value: -1, label: t('Désactivés'), icon: 'close' },
      ...list.map((s, i) => ({ value: i, label: s.displayName || s.languageName || s.languageCode, icon: 'subtitles' }))], { current: sub });
    if (closed) return;
    focus(subBtn);
    if (v == null) return;
    sub = v;
    applied = want = v < 0 ? '' : list[v].languageCode;
    wantUntil = Date.now() + 3000;
    yt.setOption('captions', 'track', sub < 0 ? {} : { languageCode: list[sub].languageCode });
    subLabel(list[sub]);
  }

  function fail(reason, web) {
    if (closed || root.classList.contains('failed')) return;
    clearTimeout(waitT);
    root.classList.add('failed');
    rest();
    ready = false;
    const url = `https://www.youtube.com/watch?v=${opts.id}`;
    const row = h('div.row', { style: { justifyContent: 'center', marginTop: '1.2rem' }, 'data-group': '' },
      web ? h('button.btn.f.primary', { onclick: async () => {
        close();
        const r = await api.post('/api/browser/open', { url }).catch(() => ({}));
        if (!r.ok) window.open(url, '_blank');
      } }, lbl('external', t('Ouvrir sur YouTube'))) : null,
      opts.next ? h('button.btn.f', { onclick: () => go(opts.next) }, lbl('next', t('Suivant'))) : null,
      h('button.btn.f', { onclick: () => close() }, t('Fermer')));
    stage.replaceChildren(h('div.err', {}, h('div.box.glass.glass-strong', {},
      h('div', { style: { fontWeight: 700, fontSize: '1.5rem', marginBottom: '.5rem' }, text: t('Lecture impossible') }),
      h('div', { text: tr(reason) }), row)));
    requestAnimationFrame(() => focus(row.querySelector('.btn')));
  }

  const layer = pushLayer({
    root, media: true,
    onBack: () => close(),
    onKey: (a, el) => {
      if (root.classList.contains('failed')) return false;
      const idle = root.classList.contains('idle');
      if (a === 'playpause' || (a === 'ok' && idle)) { toggle(); return true; }
      if (a === 'stop') { close(); return true; }
      if (opts.vertical && ['up', 'down', 'next', 'prev'].includes(a)) {
        const to = a === 'down' || a === 'next' ? opts.next : opts.prev;
        if (to) go(to);
        return true;
      }
      if (idle && (a === 'left' || a === 'right')) { seek(a === 'left' ? -10 : 10); return true; }
      if (a === 'next' || a === 'prev') { seek(a === 'next' ? 60 : -60); return true; }
      if (idle && (a === 'up' || a === 'down')) { wake(); focus(closeBtn); return true; }
      if (a === 'down' && (rel.classList.contains('hidden') || rel.contains(el))) { rest(); return true; }
      if (!idle) wake();
      return idle && a !== 'back';
    },
  });
  tools.addEventListener('mouseenter', wake);
  tools.addEventListener('mousemove', wake);
  rel.addEventListener('mousemove', wake);
  // un clic dans la vidéo donne le clavier à YouTube : on le reprend ensuite, sinon Échap ne répondrait plus
  const onBlur = () => { clearTimeout(refocusT); refocusT = setTimeout(() => { if (!closed && stage.contains(document.activeElement)) { document.activeElement.blur(); window.focus(); } }, 1500); };
  window.addEventListener('blur', onBlur);

  function go(fn) { close(); fn(); }
  function close() {
    if (closed) return;
    closed = true;
    if (ready && opts.onProgress && length() && !live) opts.onProgress(now(), length(), true);
    clearInterval(poll); clearTimeout(idleT); clearTimeout(waitT); clearTimeout(refocusT); clearTimeout(noteT);
    offNote();
    window.removeEventListener('blur', onBlur);
    sizer.disconnect();
    try { yt?.destroy(); } catch { /* lecteur pas encore prêt */ }
    root.remove();
    popLayer(layer);
    releasePlayer(player);
    send({ type: 'shell_state', merge: true, state: { playing: null } });
  }
  const player = { close, toggle, seek };
  claimPlayer(player);

  loadApi().then((YT) => {
    if (closed) return;
    waitT = setTimeout(() => fail(t('YouTube ne répond pas. Vérifiez la connexion Internet.')), 20000);
    yt = new YT.Player(mount, {
      events: {
        onReady: () => {
          if (closed) return;
          clearTimeout(waitT);
          ready = true;
          yt.playVideo();
          poll = setInterval(update, 500);
        },
        onStateChange: ({ data }) => {
          if (closed) return;
          if (data === 0) { if (opts.next) go(opts.next); else close(); return; }
          if (data === 1) {
            const d = yt.getVideoData?.() || {};
            live = !!d.isLive;
            if (d.title && (!opts.title || opts.untitled)) { opts.title = d.title; title.textContent = d.title; }
            speedBtn.classList.toggle('hidden', live);
          }
          report();
        },
        onApiChange: syncSubs,
        onError: ({ data }) => fail(ERRORS[data] || t('YouTube refuse de lire cette vidéo ici.'), data !== 2 && data !== 100),
      },
    });
  }).catch((e) => fail(e.message));
  return player;
}
