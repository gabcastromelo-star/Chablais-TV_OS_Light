// Lecture RTS : lecteur officiel à intégrer (rts.ch/play/embed), affiché tel quel. Il n'a pas d'API : la
// télécommande lui envoie de vraies touches par le serveur (xdotool), pendant l'instant où il a le clavier.
// Notre barre est rangée AU-DESSUS de la vidéo, comme pour YouTube : rien ne recouvre le lecteur.
import { h, $ } from './dom.js';
import { icon } from './icons.js';
import { pushLayer, popLayer, focus } from './nav.js';
import { api, bus, send } from './api.js';
import { os } from './os.js';
import { claimPlayer, releasePlayer } from './player.js';
import { t } from './i18n.js';

/** Ouvre la page Play RTS en plein écran (films, séries, directs protégés). */
export async function openRtsSite(url) {
  const r = await api.post('/api/browser/open', { url, name: 'Play RTS' }).catch(() => ({}));
  if (!r.ok) window.open(url, '_blank');
}

/** playRtsEmbed({ urn, title, live, web }) */
export function playRtsEmbed(opts) {
  const lbl = (ico, text) => [h('span', { html: icon(ico), style: { display: 'contents' } }), h('span.lbl', { text })];
  const note = h('div.yt-note');
  const closeBtn = h('button.btn.f', { onclick: () => close(), 'data-autofocus': '' }, lbl('close', t('Fermer')));
  const tools = h('div.yt-tools', { 'data-group': '' }, closeBtn, h('div.ttl', { text: opts.title || '' }), note,
    opts.web ? h('button.btn.f', { onclick: () => { close(); openRtsSite(opts.web); } }, lbl('external', t('Voir sur Play RTS'))) : null);
  // sandbox sans « allow-popups » : un clic sur le logo ouvrirait une fenêtre dont la TV ne saurait pas
  // revenir ; « Voir sur Play RTS », dans la barre, ouvre la même page
  const frame = h('iframe', { src: 'https://www.rts.ch/play/embed?' + new URLSearchParams({ urn: opts.urn, subdivisions: 'false', autoPlay: 'true' }),
    sandbox: 'allow-scripts allow-same-origin allow-presentation', allow: 'autoplay; encrypted-media',
    referrerpolicy: 'strict-origin-when-cross-origin', title: t('Lecteur Play RTS') });
  const box = h('div.yt-box', {}, frame);
  const stage = h('div.yt-stage', {}, box);
  const root = h('div.player.yt.idle', {}, tools, stage);
  $('#overlays').append(root);

  let closed = false, enter = 'first', idleT, noteT, refocusT, sending = Promise.resolve(), waiting = 0;

  // Le lecteur choisit la qualité d'après sa taille : on lui donne la hauteur réglée, agrandie à l'écran
  const fit = () => {
    const w = stage.clientWidth, H = stage.clientHeight, k = Math.max(1, H / (os.config.video_quality || 720));
    Object.assign(box.style, { width: w / k + 'px', height: H / k + 'px', transform: k > 1 ? `scale(${k})` : '' });
  };
  const sizer = new ResizeObserver(fit);
  sizer.observe(stage);
  fit();

  const rest = () => { clearTimeout(idleT); root.classList.add('idle'); };
  const wake = () => { root.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(rest, 6000); };
  const say = (text, ms = 2200) => {
    note.textContent = text;
    root.classList.add('noted');
    clearTimeout(noteT);
    noteT = setTimeout(() => { root.classList.remove('noted'); note.textContent = ''; }, ms);
  };
  const offNote = bus.on('player:note', (t) => say(t));
  const takeBack = () => { if (document.activeElement === frame) frame.blur(); window.focus(); };

  // Les touches partent une par une ; le lecteur n'a le clavier que le temps de les recevoir. Il n'écoute que si
  // l'un de ses boutons est choisi, et l'oublie dès qu'on lui reprend le clavier : on y rentre par Tab, une fois
  // en avant, une fois en arrière, pour rester sur « Pause » et « Sourdine ».
  function press(key) {
    if (waiting > 5) return;
    waiting++;
    sending = sending.then(async () => {
      if (closed) return;
      frame.focus();
      if (document.activeElement !== frame) return;   // la touche reviendrait à l'interface
      const r = await api.post('/api/embed/key', { key, enter }).catch(() => ({}));
      if (r.ok) enter = enter === 'next' ? 'prev' : 'next';
      await new Promise((ok) => setTimeout(ok, 60));
      if (closed) return;
      takeBack();
      if (!r.ok) say(t('Ici, utilisez la souris dans la vidéo'), 3500);
    }).catch(() => {}).finally(() => { waiting--; });
  }

  const layer = pushLayer({
    root, media: true,
    onBack: () => close(),
    onKey: (a) => {
      const idle = root.classList.contains('idle');
      if (a === 'stop') { close(); return true; }
      if (a === 'playpause') { press('toggle'); return true; }
      if (a === 'ok' && idle) { press('toggle'); return true; }
      if (a === 'next' || a === 'prev' || (idle && (a === 'left' || a === 'right'))) {
        if (!opts.live) press(a === 'left' || a === 'prev' ? 'left' : 'right');
        return true;
      }
      if (idle && (a === 'up' || a === 'down')) { wake(); focus(closeBtn); return true; }
      if (a === 'down') { rest(); return true; }
      if (!idle) wake();
      return idle && a !== 'back' && a !== 'home';
    },
  });
  tools.addEventListener('mouseenter', wake);
  tools.addEventListener('mousemove', wake);
  // un clic dans la vidéo donne le clavier au lecteur : on le reprend, sinon Échap ne répondrait plus
  const onBlur = () => {
    if (waiting) return;
    enter = 'next';                            // clic dans la vidéo : le lecteur repart de là
    clearTimeout(refocusT);
    refocusT = setTimeout(() => { if (!closed && !waiting) takeBack(); }, 1500);
  };
  window.addEventListener('blur', onBlur);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(idleT); clearTimeout(noteT); clearTimeout(refocusT);
    offNote();
    window.removeEventListener('blur', onBlur);
    sizer.disconnect();
    root.remove();
    popLayer(layer);
    releasePlayer(player);
    send({ type: 'shell_state', merge: true, state: { playing: null } });
  }
  const player = { close, toggle: () => press('toggle'), seek: (d) => press(d < 0 ? 'left' : 'right') };
  claimPlayer(player);
  send({ type: 'shell_state', merge: true, state: { playing: { title: opts.title, paused: false, kind: 'video' } } });
  return player;
}
