// Lecture YouTube : lecteur officiel intégré (API IFrame de YouTube), avec ses annonces.
// Même habillage que notre lecteur (player.js). Nos commandes laissent passer la souris vers la vidéo
// (« Passer l'annonce ») et s'effacent seules pendant la lecture.
import { h, $, fmtDuration } from './dom.js';
import { icon } from './icons.js';
import { pushLayer, popLayer, focus } from './nav.js';
import { api, send } from './api.js';
import { choose } from './ui.js';
import { os } from './os.js';
import { claimPlayer, releasePlayer } from './player.js';

let apiReady = null;
function loadApi() {
  apiReady ||= new Promise((ok, ko) => {
    const lost = () => { apiReady = null; s.remove(); ko(new Error('YouTube ne répond pas. Vérifiez la connexion Internet.')); };
    const s = h('script', { src: 'https://www.youtube.com/iframe_api' });
    const t = setTimeout(lost, 15000);
    s.addEventListener('error', () => { clearTimeout(t); lost(); });
    window.onYouTubeIframeAPIReady = () => { clearTimeout(t); ok(window.YT); };
    document.head.append(s);
  });
  return apiReady;
}

const ERRORS = {
  2: 'L\'adresse de cette vidéo n\'est pas valable.',
  5: 'Le lecteur de YouTube n\'a pas pu lire cette vidéo.',
  100: 'Cette vidéo a été supprimée ou rendue privée.',
  101: 'Cette vidéo n\'est pas lisible ici : son auteur la réserve au site de YouTube, ou elle n\'existe plus.',
};
ERRORS[150] = ERRORS[101];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const fmtSpeed = (r) => String(r).replace('.', ',') + '×';
const LANGS = ['fr', 'en', 'de', 'it', 'es', 'pt'];

/**
 * playEmbed({ id, title, subtitle, start, onProgress(t, durée, fin), next, prev, vertical })
 * vertical : ▲ ▼ changent de vidéo (Shorts)
 */
export function playEmbed(opts) {
  const lbl = (ico, text) => [h('span', { html: icon(ico), style: { display: 'contents' } }), h('span.lbl', { text })];
  const pos = h('div.pos'), buf = h('div.buf'), knob = h('div.knob');
  const bar = h('div.bar.f.flat', { 'data-group': '' }, buf, pos, knob);
  const time = h('div.time', { text: 'Chargement…' });
  const title = h('div.ttl', { text: opts.title || '' }), by = h('div.sub', { text: opts.subtitle || '' });
  const tag = h('div.tag.hidden', { text: 'EN DIRECT' });
  const playBtn = h('button.btn.f.xl.icon.primary', { onclick: () => toggle(), html: icon('pause'), 'data-autofocus': '' });
  const subBtn = h('button.btn.f.lg.hidden', { onclick: () => pickSub() }, lbl('subtitles', 'Sous-titres'));
  const speedBtn = h('button.btn.f.lg', { onclick: () => pickSpeed() }, h('span.lbl', { text: 'Vitesse 1×' }));
  const ctrls = h('div.controls', { 'data-group': '' },
    h('button.btn.f.lg.icon', { onclick: () => seek(-10), html: icon('back10') }), playBtn,
    h('button.btn.f.lg.icon', { onclick: () => seek(30), html: icon('fwd10') }), time, h('div.grow'), subBtn, speedBtn,
    opts.next ? h('button.btn.f.lg', { onclick: () => go(opts.next) }, lbl('next', 'Suivant')) : null,
    h('button.btn.f.lg.icon', { onclick: () => close(), html: icon('close') }));
  const ui = h('div.ui', {}, h('div.top', {}, h('div.grow', {}, title, by), tag), h('div.bottom.glass', {}, bar, ctrls));
  const hint = h('div.seek-hint.glass.glass-strong');
  const mount = h('div');
  const box = h('div.yt-box', {}, mount);
  const spin = h('div.spin-center', {}, h('div.spinner'));
  const stage = h('div.yt-stage', {}, box, spin);
  const root = h('div.player.yt', {}, stage, ui, hint);
  $('#overlays').append(root);

  let yt = null, ready = false, closed = false, live = false, idleT, hintT, poll, waitT, refocusT, sub = -1, want = null, wantUntil = 0, mouseAt = 0, last = -1, introT = 0, aim = 0, aimAt = 0;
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

  // À chaque départ ou rechargement (avance, recul), YouTube montre environ 3 s son titre et son logo : nos commandes
  // s'effacent pendant ce temps, pour que les deux habillages ne se superposent jamais.
  const intro = () => {
    clearTimeout(introT);
    clearTimeout(idleT);
    root.classList.add('idle');
    introT = setTimeout(() => { introT = 0; }, 4000);
  };
  const wake = () => {
    if (introT) return;
    root.classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(() => { if (state() === 1) root.classList.add('idle'); }, 4200);
    update();
  };
  const showHint = (txt) => {
    hint.textContent = txt;
    hint.classList.add('show');
    clearTimeout(hintT);
    hintT = setTimeout(() => hint.classList.remove('show'), 1400);
  };
  const toggle = () => { if (ready) paused() || state() === 5 ? yt.playVideo() : yt.pauseVideo(); wake(); };
  const seek = (d) => {
    if (!ready || live || !length()) return;
    // appuis rapprochés : ils s'additionnent, sans attendre que YouTube annonce sa nouvelle position
    const from = Date.now() - aimAt < 1200 ? aim : now();
    aim = Math.max(0, Math.min(length() - 1, from + d));
    aimAt = Date.now();
    yt.seekTo(aim, true);
    showHint(`${d > 0 ? '+' : '−'}${Math.abs(d)} s · ${fmtDuration(aim)} / ${fmtDuration(length())}`);
    wake();
  };
  function update() {
    if (!ready) return;
    if (Date.now() < wantUntil) syncSubs();
    const t = now(), d = length();
    opts.onProgress && d && !live && opts.onProgress(t, d);
    if (root.classList.contains('idle')) return;
    const p = d && !live ? (t / d) * 100 : 0;
    pos.style.width = knob.style.left = p + '%';
    buf.style.width = (yt.getVideoLoadedFraction() || 0) * 100 + '%';
    time.textContent = live ? 'En direct' : `${fmtDuration(t)} / ${fmtDuration(d)}`;
  }
  const report = () => send({ type: 'shell_state', merge: true, state: { playing: { title: opts.title, paused: paused(), kind: 'video' } } });

  async function pickSpeed() {
    if (!ready) return;
    const v = await choose('Vitesse de lecture', SPEEDS.map((r) => ({ value: r, label: r === 1 ? 'Normale (1×)' : fmtSpeed(r) })), { current: yt.getPlaybackRate() });
    if (closed) return;
    focus(speedBtn);
    if (v == null) return;
    yt.setPlaybackRate(v);
    speedBtn.querySelector('.lbl').textContent = 'Vitesse ' + fmtSpeed(v);
    showHint('Vitesse ' + fmtSpeed(v));
  }
  const subTracks = () => {
    let list = [];
    try { list = yt.getOption('captions', 'tracklist') || []; } catch { /* vidéo sans sous-titres */ }
    const rank = (t) => { const i = LANGS.indexOf(t.languageCode.split('-')[0]); return i < 0 ? 99 : i; };
    return [...list].sort((a, b) => rank(a) - rank(b));
  };
  const subLabel = (t) => {
    // sous-titres affichés : l'image monte de la hauteur de la barre quand celle-ci est visible (sinon elle les cache)
    root.classList.toggle('subs', !!t);
    box.style.setProperty('--lift', `-${ui.querySelector('.bottom').offsetHeight * 1.2}px`);
    subBtn.querySelector('.lbl').textContent = t ? `Sous-titres · ${t.languageCode.split('-')[0]}` : 'Sous-titres'; };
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
    if (cur !== want && Date.now() < wantUntil) {
      yt.setOption('captions', 'track', want ? { languageCode: want } : {});
      cur = want;
    }
    const i = list.findIndex((t) => t.languageCode === cur);
    if (i !== sub || !subBtn.dataset.ok) { sub = i; subBtn.dataset.ok = '1'; subLabel(list[sub]); }
  }
  async function pickSub() {
    const list = subTracks();
    if (!list.length) return;
    const v = await choose('Sous-titres', [{ value: -1, label: 'Désactivés', icon: 'close' },
      ...list.map((t, i) => ({ value: i, label: t.displayName || t.languageName || t.languageCode, icon: 'subtitles' }))], { current: sub });
    if (closed) return;
    focus(subBtn);
    if (v == null) return;
    sub = v;
    want = v < 0 ? '' : list[v].languageCode;
    wantUntil = Date.now() + 3000;
    yt.setOption('captions', 'track', sub < 0 ? {} : { languageCode: list[sub].languageCode });
    subLabel(list[sub]);
    intro();                              // YouTube affiche le nom de la langue choisie en haut à gauche
  }

  function fail(reason, web) {
    if (closed || root.classList.contains('failed')) return;
    clearTimeout(waitT);
    root.classList.add('failed');
    root.classList.remove('idle');
    ready = false;
    const url = `https://www.youtube.com/watch?v=${opts.id}`;
    const row = h('div.row', { style: { justifyContent: 'center', marginTop: '1.2rem' }, 'data-group': '' },
      web ? h('button.btn.f.primary', { onclick: async () => {
        close();
        const r = await api.post('/api/browser/open', { url }).catch(() => ({}));
        if (!r.ok) window.open(url, '_blank');
      } }, lbl('external', 'Ouvrir sur YouTube')) : null,
      opts.next ? h('button.btn.f', { onclick: () => go(opts.next) }, lbl('next', 'Suivant')) : null,
      h('button.btn.f', { onclick: () => close() }, 'Fermer'));
    stage.replaceChildren(h('div.err', {}, h('div.box.glass.glass-strong', {},
      h('div', { style: { fontWeight: 700, fontSize: '1.5rem', marginBottom: '.5rem' }, text: 'Lecture impossible' }),
      h('div', { text: reason }), row)));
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
      if ((idle || el === bar) && (a === 'left' || a === 'right')) { seek(a === 'left' ? -10 : 10); return true; }
      if (a === 'next' || a === 'prev') { seek(a === 'next' ? 60 : -60); return true; }
      if (idle && (a === 'up' || a === 'down')) { wake(); focus(playBtn); return true; }
      wake();
      return false;
    },
  });
  bar.addEventListener('click', (e) => {
    if (!ready || live || !e.clientX || !length()) return;
    const r = bar.getBoundingClientRect();
    yt.seekTo(((e.clientX - r.left) / r.width) * length(), true);
    wake();
  });
  root.addEventListener('mousemove', wake);
  // un clic dans la vidéo (« Passer l'annonce ») montre l'habillage de YouTube, pas le nôtre, et donne le clavier à YouTube : la télécommande le reprend ensuite
  const onBlur = () => { mouseAt = Date.now(); intro(); clearTimeout(refocusT); refocusT = setTimeout(() => { if (!closed && stage.contains(document.activeElement)) { document.activeElement.blur(); window.focus(); } }, 1500); };
  window.addEventListener('blur', onBlur);

  function go(fn) { close(); fn(); }
  function close() {
    if (closed) return;
    closed = true;
    if (ready && opts.onProgress && length() && !live) opts.onProgress(now(), length(), true);
    clearInterval(poll); clearTimeout(idleT); clearTimeout(introT); clearTimeout(hintT); clearTimeout(waitT); clearTimeout(refocusT);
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
    waitT = setTimeout(() => fail('YouTube ne répond pas. Vérifiez la connexion Internet.'), 20000);
    yt = new YT.Player(mount, {
      width: '100%', height: '100%', videoId: opts.id,
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, hl: 'fr', origin: location.origin,
        start: Math.round(opts.start || 0), ...(LANGS.includes(pref) ? { cc_load_policy: 1, cc_lang_pref: pref } : {}) },
      events: {
        onReady: () => {
          if (closed) return;
          clearTimeout(waitT);
          ready = true;
          yt.playVideo();
          poll = setInterval(update, 500);
          setTimeout(() => spin.remove(), 5000);      // une annonce peut jouer sans que l'état change
          wake();
        },
        onStateChange: ({ data }) => {
          if (closed) return;
          if (data === 0) { if (opts.next) go(opts.next); else close(); return; }
          if (data === 3 || (data === 1 && last !== 1)) intro();
          if (data === 2 && Date.now() - mouseAt > 1500) { clearTimeout(introT); introT = 0; }
          last = data;
          if (data === 1) {
            spin.remove();
            const d = yt.getVideoData?.() || {};
            live = !!d.isLive;
            if (d.title && (!opts.title || opts.untitled)) { opts.title = d.title; title.textContent = d.title; by.textContent = d.author || ''; }
            speedBtn.classList.toggle('hidden', live);
            tag.classList.toggle('hidden', !live);
          }
          playBtn.innerHTML = icon(data === 2 ? 'play' : 'pause');
          report();
          wake();
        },
        onApiChange: syncSubs,
        onError: ({ data }) => fail(ERRORS[data] || 'YouTube refuse de lire cette vidéo ici.', data !== 2 && data !== 100),
      },
    });
  }).catch((e) => fail(e.message));
  wake();
  return player;
}
