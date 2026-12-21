// Lecteur vidéo plein écran intégré au thème (HTML5) avec repli sur mpv.
import { h, $, fmtDuration } from './dom.js';
import { icon } from './icons.js';
import { pushLayer, popLayer, focus } from './nav.js';
import { api, bus, send } from './api.js';
import { audio } from './audio.js';
import { toast, choose } from './ui.js';
import { os } from './os.js';
import { loadHls, hlsPossible } from './hls.js';

let active = null;

/**
 * play({ src, hls, title, subtitle, poster, kind, live, chapters, start,
 *        mpvUrl, ytdl, onEnd, onProgress, next })
 */
export function playVideo(opts) {
  if (active) active.close(true);
  audio.pause();
  const backend = opts.forceHtml5 ? 'html5' : chooseBackend(opts);
  if (backend === 'mpv') return playMpv(opts);
  return playHtml5(opts);
}

function chooseBackend(opts) {
  const pref = os.config.player_backend || 'auto';
  if (!os.state.mpv) return 'html5';
  if (opts.resolve && !opts.mpvUrl) return 'html5'; // source connue seulement après résolution
  if (pref === 'mpv') return 'mpv';
  if (pref === 'html5') return opts.src || opts.hls || opts.resolve ? 'html5' : 'mpv';
  // auto : mpv dès que la qualité ou le format le justifie
  if (!opts.src && !opts.resolve && !canHls(opts.hls)) return 'mpv';
  if (opts.preferMpv) return 'mpv';
  return 'html5';
}

function canHls(url) {
  if (!url) return false;
  const v = document.createElement('video');
  return !!(hlsPossible() || v.canPlayType('application/vnd.apple.mpegurl'));
}

function playHtml5(opts) {
  const video = h('video', { playsinline: true, preload: 'auto' });
  const poster = h('div.poster', { style: opts.poster ? { backgroundImage: `url("${opts.poster}")` } : {} });
  const spin = h('div.spin-center', {}, h('div.spinner'));
  const pos = h('div.pos'), buf = h('div.buf'), knob = h('div.knob');
  const chapters = h('div.chapters');
  const bar = h('div.bar.f.flat', { 'data-group': '' }, buf, pos, chapters, knob);
  const time = h('div.time');
  const playBtn = h('button.btn.f.xl.icon.primary', { onclick: () => toggle(), html: icon('pause'), 'data-autofocus': '' });
  const hint = h('div.seek-hint.glass.glass-strong');
  // sous-titres (pistes fournies par l'app ou intégrées au flux HLS) et vitesse de lecture
  const subBtn = h('button.btn.f.lg', { onclick: () => pickSubs() }, h('span', { html: icon('subtitles'), style: { display: 'contents' } }), h('span.lbl', { text: 'Sous-titres' }));
  const speedBtn = h('button.btn.f.lg', { onclick: () => pickSpeed() }, h('span.lbl', { text: 'Vitesse 1×' }));
  const ctrls = h('div.controls', { 'data-group': '' },
    h('button.btn.f.lg.icon', { onclick: () => seek(-10), html: icon('back10') }),
    playBtn,
    h('button.btn.f.lg.icon', { onclick: () => seek(30), html: icon('fwd10') }),
    time,
    h('div.grow'),
    subBtn, speedBtn,
    opts.next ? h('button.btn.f.lg', { onclick: () => { close(); opts.next(); } }, h('span', { html: icon('next'), style: { display: 'contents' } }), 'Suivant') : null,
    opts.mpvUrl && os.state.mpv && os.config.html5_hd !== false ? h('button.btn.f.lg', { onclick: () => { const t = video.currentTime; close(); playMpv({ ...opts, start: t }); } }, h('span', { html: icon('hd'), style: { display: 'contents' } }), 'Haute qualité') : null,
    h('button.btn.f.lg.icon', { onclick: () => close(), html: icon('close') }),
  );
  const top = h('div.top', {},
    h('div.grow', {}, h('div.ttl', { text: opts.title || '' }), opts.subtitle ? h('div.sub', { text: opts.subtitle }) : null),
    opts.live ? h('div.tag', { text: 'EN DIRECT' }) : null);
  const ui = h('div.ui', {}, top, h('div.bottom.glass', {}, bar, ctrls));
  const root = h('div.player', {}, video, poster, spin, ui, hint);
  $('#overlays').append(root);

  let idleT, hintT, closed = false, hlsjs = null;
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(() => { if (!video.paused) root.classList.add('idle'); }, 4200);
  };
  const showHint = (txt) => {
    hint.textContent = txt;
    hint.classList.add('show');
    clearTimeout(hintT);
    hintT = setTimeout(() => hint.classList.remove('show'), 900);
  };
  const toggle = () => { video.paused ? video.play().catch(() => {}) : video.pause(); wake(); };
  const seek = (d) => {
    if (opts.live || !isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration - 1, video.currentTime + d));
    showHint((d > 0 ? '+' : '−') + Math.abs(d) + ' s');
    wake();
  };
  const update = () => {
    const d = video.duration, t = video.currentTime;
    // commandes cachées : on ne touche pas au DOM (chaque changement repeint la barre en verre)
    if (root.classList.contains('idle')) { opts.onProgress && opts.onProgress(t, d); return; }
    const p = isFinite(d) && d > 0 ? (t / d) * 100 : 0;
    pos.style.width = p + '%';
    knob.style.left = p + '%';
    if (video.buffered.length && isFinite(d)) buf.style.width = (video.buffered.end(video.buffered.length - 1) / d) * 100 + '%';
    time.textContent = opts.live ? 'En direct' : `${fmtDuration(t)} / ${fmtDuration(d)}`;
    opts.onProgress && opts.onProgress(t, d);
  };
  video.addEventListener('timeupdate', update);
  video.addEventListener('loadedmetadata', () => {
    update();
    if (opts.chapters?.length && isFinite(video.duration)) {
      chapters.replaceChildren(...opts.chapters.filter((c) => c.start > 0).map((c) => h('i', { style: { left: (c.start / video.duration) * 100 + '%' } })));
    }
    if (opts.start) video.currentTime = opts.start;
  });
  video.addEventListener('playing', () => { spin.classList.add('hidden'); poster.classList.add('gone'); playBtn.innerHTML = icon('pause'); wake(); report(); });
  video.addEventListener('pause', () => { playBtn.innerHTML = icon('play'); wake(); report(); });
  video.addEventListener('waiting', () => spin.classList.remove('hidden'));
  video.addEventListener('ended', () => { report(); if (opts.next) { close(); opts.next(); } else close(); opts.onEnd && opts.onEnd(); });
  video.addEventListener('error', () => {
    // 720p (vidéo + son séparés) refusé : on retente avec le MP4 « tout-en-un »
    if (opts.audioSrc && opts.fallbackSrc) { detachAudio(); opts.src = opts.fallbackSrc; opts.audioSrc = opts.fallbackSrc = null; setSource(); return; }
    if (video.getAttribute('src') || opts.hls) fail();
  });
  root.addEventListener('mousemove', wake);

  function fail(reason, extra = {}) {
    if (closed || root.querySelector('.err')) return;
    spin.classList.add('hidden');
    const actions = h('div.row', { style: { justifyContent: 'center', marginTop: '1.2rem' }, 'data-group': '' },
      h('button.btn.f', { onclick: () => close(), 'data-autofocus': '' }, 'Fermer'));
    if (extra.web) {
      actions.prepend(h('button.btn.f.primary', { onclick: async () => {
        close();
        const r = await api.post('/api/browser/open', { url: extra.web }).catch(() => ({}));
        if (!r.ok) window.open(extra.web, '_blank');
      } }, h('span', { html: icon('external'), style: { display: 'contents' } }), 'Ouvrir sur le site'));
    }
    if (extra.plain) {
      time.textContent = '';
      root.classList.add('failed');
      root.append(h('div.err', {}, h('div.box.glass.glass-strong', {},
        h('div', { style: { fontWeight: 700, fontSize: '1.5rem', marginBottom: '.5rem' }, text: extra.heading || 'Indisponible' }),
        h('div', { text: reason }), actions)));
      requestAnimationFrame(() => focus(actions.querySelector('.btn')));
      return;
    }
    if (os.state.mpv && (opts.mpvUrl || opts.src || opts.hls)) {
      actions.prepend(h('button.btn.f.primary', { onclick: () => { close(); playMpv(opts); } }, 'Lire avec mpv'));
    }
    root.append(h('div.err', {}, h('div.box.glass.glass-strong', {},
      h('div', { style: { fontWeight: 700, fontSize: '1.5rem', marginBottom: '.5rem' }, text: 'Lecture impossible' }),
      h('div', { text: (typeof reason === 'string' ? reason + ' — ' : '') + 'Ce flux n\'est pas lisible par le lecteur intégré.' + (os.state.mpv ? '' : ' Sur l\'iMac, mpv prendra le relais automatiquement.') }),
      actions)));
    requestAnimationFrame(() => focus(actions.querySelector('[data-autofocus]')));
  }

  // ---- sous-titres
  const tracks = () => [...video.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  function addSubtitles(list) {
    for (const s of list || []) {
      video.append(h('track', { kind: 'subtitles', srclang: s.lang, label: s.label, src: s.src || `/api/sub?u=${encodeURIComponent(s.url)}` }));
    }
    requestAnimationFrame(() => tracks().forEach((t) => { t.mode = 'disabled'; }));
  }
  async function pickSubs() {
    const list = tracks();
    if (hlsjs && hlsjs.subtitleTracks?.length && !list.length) {
      const cur = hlsjs.subtitleTrack;
      const v = await choose('Sous-titres', [{ value: -1, label: 'Désactivés', icon: 'close' },
        ...hlsjs.subtitleTracks.map((t, i) => ({ value: i, label: t.name || t.lang || `Piste ${i + 1}`, icon: 'subtitles' }))], { current: cur });
      if (v != null) { hlsjs.subtitleTrack = v; hlsjs.subtitleDisplay = v >= 0; subBtn.querySelector('.lbl').textContent = v >= 0 ? 'Sous-titres ✓' : 'Sous-titres'; }
      focus(subBtn); return;
    }
    if (!list.length) { showHint('Aucun sous-titre pour cette vidéo'); return; }
    const cur = list.findIndex((t) => t.mode === 'showing');
    const v = await choose('Sous-titres', [{ value: -1, label: 'Désactivés', icon: 'close' },
      ...list.map((t, i) => ({ value: i, label: t.label || t.language || `Piste ${i + 1}`, icon: 'subtitles' }))], { current: cur });
    if (v != null) {
      list.forEach((t, i) => { t.mode = i === v ? 'showing' : 'disabled'; });
      subBtn.querySelector('.lbl').textContent = v >= 0 ? `Sous-titres · ${list[v].language || list[v].label}` : 'Sous-titres';
    }
    focus(subBtn);
  }
  // ---- vitesse
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const fmtSpeed = (r) => String(r).replace('.', ',') + '×';
  async function pickSpeed() {
    const v = await choose('Vitesse de lecture', SPEEDS.map((r) => ({ value: r, label: r === 1 ? 'Normale (1×)' : fmtSpeed(r) })), { current: video.playbackRate });
    if (v != null) setSpeed(v);
    focus(speedBtn);
  }
  function setSpeed(r) {
    video.playbackRate = r;
    video.preservesPitch = true;
    speedBtn.querySelector('.lbl').textContent = 'Vitesse ' + fmtSpeed(r);
    showHint('Vitesse ' + fmtSpeed(r));
  }
  if (opts.live) speedBtn.classList.add('hidden');

  function report() {
    send({ type: 'shell_state', merge: true, state: { playing: { title: opts.title, paused: video.paused, kind: 'video' } } });
  }

  bar.addEventListener('click', (e) => {
    if (e.clientX && isFinite(video.duration)) {
      const r = bar.getBoundingClientRect();
      video.currentTime = ((e.clientX - r.left) / r.width) * video.duration;
    }
  });

  const layer = pushLayer({
    root, media: true,
    // Retour / Échap : on quitte le lecteur et on revient à l'écran précédent
    onBack: () => close(),
    onKey: (a, el) => {
      const idle = root.classList.contains('idle');
      if (a === 'playpause' || (a === 'ok' && idle)) { toggle(); return true; }
      if (a === 'stop') { close(); return true; }
      if (idle && (a === 'left' || a === 'right')) { seek(a === 'left' ? -10 : 10); return true; }
      if (el === bar && (a === 'left' || a === 'right')) { seek(a === 'left' ? -10 : 10); return true; }
      if (a === 'next') { seek(60); return true; }
      if (a === 'prev') { seek(-60); return true; }
      if (idle && (a === 'up' || a === 'down' || a === 'ok')) { wake(); focus(playBtn); return true; }
      wake();
      return false;
    },
  });

  function close(silent) {
    if (closed) return;
    closed = true;
    try { video.pause(); } catch { /* */ }
    detachAudio();
    opts.onProgress && opts.onProgress(video.currentTime, video.duration, true);
    if (hlsjs) hlsjs.destroy();
    video.removeAttribute('src');
    video.load();
    root.remove();
    popLayer(layer);
    active = null;
    send({ type: 'shell_state', merge: true, state: { playing: null } });
  }

  // Son séparé (YouTube 720p) : un <audio> suit la vidéo, qui donne le tempo.
  // Lecture, pause, saut et vitesse sont recopiés ; l'écart est corrigé en douceur
  // (vitesse ±3 %) ou d'un coup au-delà de 0,3 s ; si le son manque, la vidéo attend.
  let snd = null, syncT = null, waitSnd = false, selfPause = false;
  function attachAudio(src) {
    snd = h('audio', { preload: 'auto' });
    snd.src = src;
    root.append(snd);
    // recaler le son seulement s'il s'est écarté : un recalage inutile le remet en attente
    const realign = () => { if (snd && isFinite(video.currentTime) && Math.abs(snd.currentTime - video.currentTime) > 0.3) snd.currentTime = video.currentTime; };
    video.addEventListener('play', () => { snd && snd.play().catch(() => {}); });
    // pause demandée par l'utilisateur (et non par nous, le temps que le son arrive)
    video.addEventListener('pause', () => { if (selfPause) { selfPause = false; return; } waitSnd = false; snd && snd.pause(); });
    video.addEventListener('waiting', () => snd && snd.pause());
    video.addEventListener('playing', () => { if (snd) { realign(); snd.play().catch(() => {}); } });
    video.addEventListener('seeking', realign);
    video.addEventListener('ratechange', () => { if (snd) snd.playbackRate = video.playbackRate; });
    snd.addEventListener('waiting', () => { if (!video.paused) { waitSnd = true; selfPause = true; video.pause(); spin.classList.remove('hidden'); } });
    const resume = () => { if (waitSnd && snd && snd.readyState >= 3) { waitSnd = false; video.play().catch(() => {}); } };
    snd.addEventListener('canplay', resume);
    snd.addEventListener('seeked', resume);
    snd.addEventListener('error', () => {
      if (closed || !opts.fallbackSrc) return;
      const t = video.currentTime;
      detachAudio(); opts.src = opts.fallbackSrc; opts.audioSrc = opts.fallbackSrc = null; opts.start = t; setSource();
    });
    syncT = setInterval(() => {
      resume();
      if (!snd || video.paused || video.seeking || snd.seeking) return;
      const drift = snd.currentTime - video.currentTime;
      const base = video.playbackRate;
      if (Math.abs(drift) > 0.3) { realign(); snd.playbackRate = base; }
      else if (Math.abs(drift) > 0.04) snd.playbackRate = base * (drift > 0 ? 0.97 : 1.03);
      else snd.playbackRate = base;
    }, 500);
  }
  function detachAudio() {
    clearInterval(syncT); syncT = null;
    if (snd) { snd.pause(); snd.removeAttribute('src'); snd.load(); snd.remove(); snd = null; }
  }

  // source : progressive (+ son séparé) > HLS natif > hls.js
  function setSource() {
    if (opts.src) { video.src = opts.src; if (opts.audioSrc && !snd) attachAudio(opts.audioSrc); }
    else if (opts.hls && hlsPossible()) {
      // hls.js d'abord : gère les pistes audio séparées (YouTube) que le HLS natif refuse
      loadHls().then((Hls) => {
        if (!root.isConnected) return;                 // lecteur fermé pendant le chargement
        // backBufferLength 60 : avec 15 s, hls.js purgeait le tampon à chaque segment (~6 s), d'où un à-coup régulier ;
        // décodage/transmux dans un worker, jamais sur le fil de l'interface
        hlsjs = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 60, capLevelToPlayerSize: true,
          enableWorker: true, startLevel: -1, abrEwmaDefaultEstimate: 3_000_000, startFragPrefetch: true });
        hlsjs.loadSource(opts.hls);
        hlsjs.attachMedia(video);
        hlsjs.on(Hls.Events.ERROR, (_, d) => d.fatal && fail());
        // plafond : qualité choisie dans Réglages (720p par défaut), et 30 i/s de préférence au-delà de 720p :
        // tout est décodé par le processeur sur l'iMac, le 1080p50 le saturerait
        const maxH = opts.maxHeight || os.config.video_quality || 720;
        hlsjs.on(Hls.Events.MANIFEST_PARSED, (_, d) => {
          let cap = -1;
          d.levels.forEach((l, i) => {
            const fps = parseFloat(l.attrs?.['FRAME-RATE'] || l.frameRate || 0);
            const ok = (!l.height || l.height <= maxH) && !(l.height > 720 && fps > 31);
            if (ok) cap = i;
          });
          if (cap >= 0) hlsjs.autoLevelCapping = cap;
        });
        video.play().catch(() => {});
      }).catch(() => fail());
      return;
    } else if (opts.hls && video.canPlayType('application/vnd.apple.mpegurl')) video.src = opts.hls;
    else {
      setTimeout(fail, 50);
      return;
    }
    video.play().catch(() => {});
  }
  if (opts.resolve) {
    time.textContent = 'Préparation de la vidéo…';
    opts.resolve().then((r) => {
      if (closed) return;
      Object.assign(opts, r);
      if (opts.live) speedBtn.classList.add('hidden');
      addSubtitles(opts.subtitles);
      top.querySelector('.ttl').textContent = opts.title || '';
      setSource();
    }).catch((e) => { if (!closed) { opts.src = opts.hls = null; fail(e.message, { plain: !!e.plain, web: e.web, heading: e.heading }); } });
  } else { addSubtitles(opts.subtitles); setSource(); }
  wake();
  active = { close, toggle, seek, video };
  return active;
}

// ------------------------------------------------------------------ mpv
function playMpv(opts) {
  const url = opts.mpvUrl || opts.src || opts.hls;
  const state = h('div.sub');
  const root = h('div.player', {},
    h('div.poster', { style: opts.poster ? { backgroundImage: `url("${opts.poster}")`, filter: 'blur(6px) brightness(.4)' } : {} }),
    h('div.mpv-note', {}, h('div', {}, h('div.spinner', { style: { margin: '0 auto 1.4rem' } }),
      h('div.big', { text: opts.title || 'Lecture' }), state)));
  $('#overlays').append(root);
  api.post('/api/player/play', { url, title: opts.title, kind: opts.kind || 'video', ytdl: !!opts.ytdl, quality: os.config.video_quality, start: opts.start || 0 })
    .then((r) => { if (r.simulated) state.textContent = 'mpv simulé (mode dev) — ◀ ▶ chercher, OK pause, ▲ sous-titres, ▼ vitesse, Retour pour quitter'; });
  const off = bus.on('ws:player', (m) => {
    const st = m.state;
    if (!st.active && st.error) {
      // mpv n'a rien pu lire : repli sur le lecteur intégré si la source le permet
      close(true, true);
      const html5 = opts.src || opts.hls || opts.resolve;
      toast(html5 ? 'mpv indisponible : lecture avec le lecteur intégré' : 'Lecture impossible : ' + st.error, { kind: 'warn' });
      if (html5) playVideo({ ...opts, forceHtml5: true });
      return;
    }
    if (!st.active) { close(true); return; }
    last = st;
    state.textContent = `${st.paused ? 'En pause' : 'Lecture'} · ${fmtDuration(st.pos)}${st.duration ? ' / ' + fmtDuration(st.duration) : ''}`;
    opts.onProgress && st.pos && opts.onProgress(st.pos, st.duration);
  });
  const cmd = (c, v) => api.post('/api/player/cmd', { cmd: c, value: v });
  const layer = pushLayer({
    root, media: true, autofocus: false,
    onBack: () => { cmd('stop'); close(); },
    onKey: (a) => {
      const map = { ok: ['toggle'], playpause: ['toggle'], left: ['seek', -10], right: ['seek', 10], up: ['sub_cycle'], down: ['speed_cycle'], next: ['seek', 60], prev: ['seek', -60], stop: ['stop'] };
      if (map[a]) { cmd(...map[a]); return true; }
      return false;
    },
  });
  let closed = false, last = null;
  function close(fromServer, failed) {
    if (closed) return;
    closed = true;
    off();
    if (!fromServer) cmd('stop');
    root.remove();
    popLayer(layer);
    active = null;
    // fin de la vidéo seulement (pas Échap dans mpv) : « à la suite » éventuel ; sinon retour à l'écran précédent
    const ended = last && last.duration && last.pos >= last.duration - 4;
    opts.onEnd && fromServer && !failed && ended && opts.onEnd();
  }
  active = { close, toggle: () => cmd('toggle'), seek: (d) => cmd('seek', d) };
  return active;
}

bus.on('ws:power', (m) => { if (m.action !== 'screen_off' && active) active.close(); });
bus.on('player:close', () => { if (active) active.close(); });
bus.on('player:error', (e) => toast(e, { kind: 'warn' }));

// Pendant une lecture, l'interface (barre en verre flouté, accueil, widgets) est masquée :
// sinon chaque petite mise à jour en dessous (horloge…) force Chromium à la redessiner
// et la vidéo saccade un instant sur la Radeon HD 2600.
const overlays = document.getElementById('overlays');
if (overlays) {
  new MutationObserver(() => {
    document.body.classList.toggle('media-on', !!overlays.querySelector(':scope > .player'));
  }).observe(overlays, { childList: true });
}
