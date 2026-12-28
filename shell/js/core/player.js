// Lecteur vidéo plein écran intégré au thème (HTML5) : YouTube, TV et fichiers passent tous par lui.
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
 *        onEnd, onProgress, next, prev, vertical })   vertical : ▲ ▼ changent de vidéo (Shorts)
 */
export function playVideo(opts) {
  if (active) active.close(true);
  audio.pause();
  return playHtml5(opts);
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
  // sous-titres (pistes fournies par l'app ou intégrées au flux HLS ; bouton caché s'il n'y en a pas) et vitesse de lecture
  const subBtn = h('button.btn.f.lg.hidden', { onclick: () => pickSubs() }, h('span', { html: icon('subtitles'), style: { display: 'contents' } }), h('span.lbl', { text: 'Sous-titres' }));
  // langue du son : vidéos YouTube doublées, ou pistes audio du flux HLS (bouton caché s'il n'y a pas le choix)
  const audBtn = h('button.btn.f.lg.hidden', { onclick: () => pickAudio() }, h('span', { html: icon('volume'), style: { display: 'contents' } }), h('span.lbl', { text: 'Audio' }));
  const speedBtn = h('button.btn.f.lg', { onclick: () => pickSpeed() }, h('span.lbl', { text: 'Vitesse 1×' }));
  const ctrls = h('div.controls', { 'data-group': '' },
    h('button.btn.f.lg.icon', { onclick: () => seek(-10), html: icon('back10') }),
    playBtn,
    h('button.btn.f.lg.icon', { onclick: () => seek(30), html: icon('fwd10') }),
    time,
    h('div.grow'),
    audBtn, subBtn, speedBtn,
    opts.next ? h('button.btn.f.lg', { onclick: () => { close(); opts.next(); } }, h('span', { html: icon('next'), style: { display: 'contents' } }), 'Suivant') : null,
    h('button.btn.f.lg.icon', { onclick: () => close(), html: icon('close') }),
  );
  const top = h('div.top', {},
    h('div.grow', {}, h('div.ttl', { text: opts.title || '' }), opts.subtitle ? h('div.sub', { text: opts.subtitle }) : null),
    opts.live ? h('div.tag', { text: 'EN DIRECT' }) : null);
  const ui = h('div.ui', {}, top, h('div.bottom.glass', {}, bar, ctrls));
  const cues = h('div.cues');
  const root = h('div.player', {}, video, poster, spin, cues, ui, hint);
  $('#overlays').append(root);

  let idleT, hintT, closed = false, hlsjs = null;
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(() => { if (!video.paused) root.classList.add('idle'); }, 4200);
  };
  const showHint = (txt, ms = 900) => {
    hint.textContent = txt;
    hint.classList.add('show');
    clearTimeout(hintT);
    hintT = setTimeout(() => hint.classList.remove('show'), ms);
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
    if (opts.audioSrc && opts.fallbackSrc) { useFallback(); return; }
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
    root.append(h('div.err', {}, h('div.box.glass.glass-strong', {},
      h('div', { style: { fontWeight: 700, fontSize: '1.5rem', marginBottom: '.5rem' }, text: 'Lecture impossible' }),
      h('div', { text: (typeof reason === 'string' ? reason + ' — ' : '') + 'Ce format n\'est pas pris en charge par le lecteur.' }),
      actions)));
    requestAnimationFrame(() => focus(actions.querySelector('[data-autofocus]')));
  }

  // ---- sous-titres
  const tracks = () => [...video.textTracks].filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
  function addSubtitles(list) {
    for (const s of list || []) {
      video.append(h('track', { kind: 'subtitles', srclang: s.lang, label: /^( |$)/.test(s.label) ? langName(s.lang) + s.label : s.label, src: s.src || `/api/sub?u=${encodeURIComponent(s.url)}` }));
    }
    requestAnimationFrame(() => {
      tracks().forEach((t) => { t.mode = 'disabled'; });
      // langue choisie dans Paramètres › Affichage › Sous-titres
      const i = tracks().findIndex((t) => t.language === subPref());
      if (i >= 0) showSub(i, true);
    });
  }
  const subPref = () => os.config.subtitles?.auto || 'auto';
  /** Affiche la piste i (-1 : aucune) ; quiet : ne rien dire si elle est refusée. */
  async function showSub(i, quiet) {
    const list = tracks();
    // on vérifie que le fichier arrive avant de l'activer : YouTube refuse souvent les traductions automatiques
    const el = i >= 0 && [...video.querySelectorAll('track')].find((e) => e.track === list[i]);
    if (el && el.readyState !== 2) {
      const ok = await fetch(el.src).then((r) => r.ok, () => false);
      if (closed) return;
      if (!ok) {
        if (!quiet) showHint(/traduction/.test(el.label) ? 'YouTube refuse cette traduction pour l\'instant' : 'Sous-titres indisponibles pour l\'instant', 3500);
        return;
      }
    }
    list.forEach((t, n) => { t.mode = n === i ? 'hidden' : 'disabled'; });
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
    if (!list.length) return;
    const cur = list.findIndex((t) => t.mode !== 'disabled');
    const v = await choose('Sous-titres', [{ value: -1, label: 'Désactivés', icon: 'close' },
      ...list.map((t, i) => ({ value: i, label: t.label || t.language || `Piste ${i + 1}`, icon: 'subtitles' }))], { current: cur });
    focus(subBtn);
    if (v != null) showSub(v);
  }
  // Le texte est dessiné ici et non par le navigateur (piste en mode « hidden ») : taille, couleur, fond
  // et position suivent nos réglages partout. Vaut aussi pour la piste que le flux active seul (RTS).
  let subTrack = null;
  const drawCues = () => cues.replaceChildren(...[...(subTrack?.activeCues || [])].map((c) => h('div', {}, h('span', {}, c.getCueAsHTML()))));
  const syncSubs = () => {
    const t = tracks().find((x) => x.mode !== 'disabled') || null;
    if (t?.mode === 'showing') t.mode = 'hidden';
    if (t !== subTrack) {
      subTrack?.removeEventListener('cuechange', drawCues);
      subTrack = t;
      t?.addEventListener('cuechange', drawCues);
      drawCues();
    }
    subBtn.classList.toggle('hidden', !tracks().length && !hlsjs?.subtitleTracks?.length);
    subBtn.querySelector('.lbl').textContent = t ? `Sous-titres · ${t.language || t.label}` : 'Sous-titres';
  };
  video.textTracks.addEventListener('change', syncSubs);
  video.textTracks.addEventListener('addtrack', syncSubs);
  // ---- langue du son
  let audCur = 0;
  const langName = (code) => {
    const c = String(code || '').replace(/-desc$/, '');
    let n = c;
    try { n = new Intl.DisplayNames(['fr'], { type: 'language' }).of(c) || c; } catch { /* code inconnu */ }
    return (n ? n[0].toUpperCase() + n.slice(1) : 'Piste') + (/-desc$/.test(code) ? ' (audiodescription)' : '');
  };
  const audioList = () => (hlsjs
    ? hlsjs.audioTracks.map((t, i) => ({ value: i, lang: t.lang, label: t.name || langName(t.lang) }))
    : (opts.audioTracks || []).map((t, i) => ({ value: i, lang: t.lang, label: langName(t.lang) + (t.original ? ' (original)' : ''), original: t.original })));
  function syncAudio() {
    const list = audioList(), cur = list[hlsjs ? hlsjs.audioTrack : audCur];
    audBtn.classList.toggle('hidden', list.length < 2);
    audBtn.querySelector('.lbl').textContent = cur?.lang ? `Audio · ${cur.lang.split('-')[0]}` : 'Audio';
  }
  async function pickAudio() {
    // l'originale, puis le français, puis l'ordre alphabétique
    const rank = (t) => (t.original ? 0 : /^fr/.test(t.lang || '') ? 1 : 2);
    const list = audioList().sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, 'fr'));
    const cur = hlsjs ? hlsjs.audioTrack : audCur;
    const v = await choose('Langue du son', list.map((t) => ({ value: t.value, label: t.label, icon: 'volume' })), { current: cur });
    focus(audBtn);
    if (v == null || v === cur || closed) return;
    if (hlsjs) hlsjs.audioTrack = v;
    else {
      audCur = v;
      const src = opts.audioTracks[v].src;
      if (snd) {
        // la vidéo continue ; le son repart au même endroit dans la nouvelle langue
        snd.src = src;
        snd.currentTime = video.currentTime;
        snd.playbackRate = video.playbackRate;
        if (!video.paused) snd.play().catch(() => {});
      } else {
        // lecture en MP4 « tout-en-un » : on passe à la vidéo seule + la piste choisie
        opts.fallbackSrc = opts.src; opts.start = video.currentTime;
        opts.src = opts.videoOnly; opts.audioSrc = src;
        setSource();
      }
    }
    syncAudio();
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
      if (opts.vertical && ['up', 'down', 'next', 'prev'].includes(a)) {
        const go = a === 'down' || a === 'next' ? opts.next : opts.prev;
        if (go) { close(); go(); }
        return true;
      }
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
      useFallback();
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
  // MP4 « tout-en-un » de secours, repris au même endroit (son d'origine)
  function useFallback() {
    opts.start = video.currentTime || opts.start;
    detachAudio();
    if (hlsjs) { hlsjs.destroy(); hlsjs = null; }
    opts.src = opts.fallbackSrc; opts.audioSrc = opts.fallbackSrc = null;
    if (audCur) { audCur = 0; showHint('Cette langue est indisponible pour l\'instant', 3500); }
    syncAudio();
    setSource();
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
        hlsjs.subtitleDisplay = false;      // dessinés par le lecteur (syncSubs)
        hlsjs.loadSource(opts.hls);
        hlsjs.attachMedia(video);
        hlsjs.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) opts.fallbackSrc ? useFallback() : fail(); });
        // le flux active seul ses sous-titres : le réglage de l'utilisateur passe avant (une fois, au départ)
        let subsSet = subPref() === 'auto';
        hlsjs.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_, d) => {
          syncSubs();
          if (subsSet || !d.subtitleTracks.length) return;
          subsSet = true;
          setTimeout(() => {
            if (!hlsjs) return;
            const i = hlsjs.subtitleTracks.findIndex((t) => (t.lang || '').split('-')[0] === subPref());
            hlsjs.subtitleTrack = i;
          });
        });
        hlsjs.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncAudio);
        hlsjs.on(Hls.Events.AUDIO_TRACK_SWITCHED, syncAudio);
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
      syncAudio();
      top.querySelector('.ttl').textContent = opts.title || '';
      setSource();
    }).catch((e) => { if (!closed) { opts.src = opts.hls = null; fail(e.message, { plain: !!e.plain, web: e.web, heading: e.heading }); } });
  } else { addSubtitles(opts.subtitles); setSource(); }
  wake();
  active = { close, toggle, seek, video };
  return active;
}

bus.on('ws:power', (m) => { if (m.action === 'screen_off') return; active?.close(); if (m.action === 'suspend') audio.pause(); });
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
