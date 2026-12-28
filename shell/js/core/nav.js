// Navigation spatiale pour télécommande : flèches / OK / retour.
// Chaque « calque » (accueil, app, lecteur, modale) délimite la zone focusable ;
// seul le calque du dessus reçoit les touches.
import { bus } from './api.js';

const layers = [];
let current = null;
// mode éco : défilement instantané (une seule image à peindre au lieu d'une animation)
const scrollMode = () => (document.documentElement.classList.contains('fx-eco') ? 'auto' : 'smooth');

export const keyState = { appleRemoteNav: false, serverVolumeKeys: false, kbdVolumeAt: 0 };

function visible(el) {
  if (!el.isConnected || el.disabled || el.closest('.hidden,[inert]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

// l'en-tête (logo, météo, réseau, horloge…) est atteignable depuis l'accueil et les apps,
// pas depuis les fenêtres modales
const withTopbar = (root) => root.id === 'home' || root.classList.contains('app-layer');
function candidates(root) {
  const els = [...root.querySelectorAll('.f')];
  if (withTopbar(root)) els.push(...document.querySelectorAll('.topbar .f'));
  return els.filter((el) => visible(el) && !el.closest('[data-nav-skip]'));
}
function inScope(layer, el) {
  return layer.root.contains(el) || (withTopbar(layer.root) && !!el.closest('.topbar'));
}

export function top() { return layers[layers.length - 1]; }

export function pushLayer(layer) {
  if (current) layerOf(current)?.remember(current);
  layer.last = null;
  layer.remember = (el) => { layer.last = el; };
  layers.push(layer);
  requestAnimationFrame(() => layer.autofocus !== false && focusFirst(layer));
  return layer;
}

export function popLayer(layer) {
  const i = layers.indexOf(layer);
  if (i >= 0) layers.splice(i, 1);
  const t = top();
  if (t) {
    const target = t.last && visible(t.last) ? t.last : null;
    target ? focus(target, { noScroll: false }) : focusFirst(t);
  }
}

function layerOf(el) {
  for (let i = layers.length - 1; i >= 0; i--) if (layers[i].root.contains(el)) return layers[i];
  return null;
}

export function focusFirst(layer = top()) {
  if (!layer) return;
  const pref = layer.root.querySelector('.f[data-autofocus]');
  const list = candidates(layer.root);
  const el = pref && visible(pref) ? pref : list[0];
  if (el) focus(el);
}

export function focus(el, { noScroll = false } = {}) {
  if (!el) return;
  if (current && current !== el) {
    current.classList.remove('is-focused');
    current.dispatchEvent(new CustomEvent('blurred'));
  }
  current = el;
  el.classList.add('is-focused');
  const t = layerOf(el);
  if (t) t.last = el;
  const group = el.closest('[data-group]');
  if (group) group._last = el;
  if (el.matches('input,textarea')) el.focus({ preventScroll: true });
  else if (document.activeElement && document.activeElement !== document.body && document.activeElement.matches('input,textarea')) document.activeElement.blur();
  if (!noScroll) reveal(el);
  el.dispatchEvent(new CustomEvent('focused'));
  bus.emit('nav:focus', el);
}

export function focused() { return current && current.isConnected ? current : null; }

// ------------------------------------------------------------------ défilement
function reveal(el) {
  let p = el.parentElement;
  const r = el.getBoundingClientRect();
  while (p && p !== document.body) {
    const cs = getComputedStyle(p);
    if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 2) {
      const pr = p.getBoundingClientRect();
      const m = Math.min(pr.width * 0.2, 160);
      if (r.left < pr.left + m) p.scrollBy({ left: r.left - pr.left - m, behavior: scrollMode() });
      else if (r.right > pr.right - m) p.scrollBy({ left: r.right - pr.right + m, behavior: scrollMode() });
    }
    if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 2) {
      const pr = p.getBoundingClientRect();
      const m = Math.min(pr.height * 0.22, 220);
      if (r.top < pr.top + m) p.scrollBy({ top: r.top - pr.top - m, behavior: scrollMode() });
      else if (r.bottom > pr.bottom - m * 0.6) p.scrollBy({ top: r.bottom - pr.bottom + m * 0.6, behavior: scrollMode() });
    }
    p = p.parentElement;
  }
}

// ------------------------------------------------------------------ déplacement
export function move(dir) {
  const layer = top();
  if (!layer) return false;
  let list = candidates(layer.root);
  // dans l'en-tête, ← → se déplacent le long de la barre ; ↓ redescend dans la page
  if (current && current.closest('.topbar') && (dir === 'left' || dir === 'right')) {
    list = list.filter((el) => el.closest('.topbar'));
  }
  if (!current || !visible(current) || !inScope(layer, current)) {
    if (list[0]) focus(list[0]);
    return true;
  }
  const a = current.getBoundingClientRect();
  const ac = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === current) continue;
    const b = el.getBoundingClientRect();
    const bc = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    let primary, secondary, overlap;
    if (dir === 'right' || dir === 'left') {
      const ok = dir === 'right' ? bc.x > ac.x + 2 && b.right > a.right - 1 : bc.x < ac.x - 2 && b.left < a.left + 1;
      if (!ok) continue;
      primary = dir === 'right' ? Math.max(0, b.left - a.right) : Math.max(0, a.left - b.right);
      overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      secondary = overlap > 0 ? 0 : Math.abs(bc.y - ac.y);
    } else {
      const ok = dir === 'down' ? bc.y > ac.y + 2 && b.bottom > a.bottom - 1 : bc.y < ac.y - 2 && b.top < a.top + 1;
      if (!ok) continue;
      primary = dir === 'down' ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom);
      overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      secondary = overlap > 0 ? Math.abs(bc.x - ac.x) * 0.15 : Math.abs(bc.x - ac.x);
      // bande au milieu d'une page (onglets, bouton seul) : ↑ ↓ s'y arrêtent toujours, même depuis l'autre bord
      if (el.closest('[data-band]')) secondary *= 0.01;
    }
    const score = primary + secondary * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (!best) return false;
  // mémoire de focus par rangée : on revient là où on était
  const g = best.closest('[data-group]');
  if (g && g !== current.closest('[data-group]')) {
    const def = g.querySelector('[data-default]');
    const tab = 'band' in g.dataset && g.querySelector('.selected');
    if (tab && visible(tab)) best = tab;
    else if (g._last && g.contains(g._last) && visible(g._last)) best = g._last;
    else if (def && visible(def)) best = def;   // bouton par défaut du groupe (ex. « Continuer »)
  }
  focus(best);
  return true;
}

// ------------------------------------------------------------------ actions
const KEYMAP = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Select: 'ok',
  Escape: 'back', BrowserBack: 'back', GoBack: 'back', ContextMenu: 'back',  // ⌫ (Suppr) n'est pas « retour » : il ne sert qu'à effacer
  Home: 'home', BrowserHome: 'home', F1: 'home',
  MediaPlayPause: 'playpause', MediaPlay: 'playpause', MediaPause: 'playpause', MediaStop: 'stop',
  MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaFastForward: 'next', MediaRewind: 'prev',
  AudioVolumeUp: 'volup', AudioVolumeDown: 'voldown', AudioVolumeMute: 'mute',
  F2: 'search', BrowserSearch: 'search', PageUp: 'pageup', PageDown: 'pagedown',
};

export function handle(action, source = 'key') {
  const layer = top();
  bus.emit('nav:activity');
  if (!layer) return;
  const el = focused();
  // l'Apple Remote blanche n'a que ◀ ▶ + − et ▶❚❚ : on les utilise pour naviguer
  if (source === 'key' && keyState.appleRemoteNav && !layer.media) {
    action = { volup: 'up', voldown: 'down', prev: 'left', next: 'right', playpause: 'ok' }[action] || action;
  }
  if (layer.onKey && layer.onKey(action, el) === true) return;
  switch (action) {
    case 'up': case 'down': case 'left': case 'right':
      if (!move(action) && layer.onEdge) layer.onEdge(action);
      break;
    case 'ok':
      if (el) {
        if (el.matches('input')) bus.emit('osk:open', el);
        else el.click();
      }
      break;
    case 'back':
      if (layer.onBack) layer.onBack();
      break;
    default:
      bus.emit('action:' + action);
  }
}

// molette de la souris : au-dessus d'une rangée horizontale (Applications, vidéos…),
// elle fait défiler la rangée de gauche à droite au lieu de la page ; arrivée au
// bout, elle s'arrête (la page ne part pas) : on sort de la rangée pour défiler la page.
// Seulement pour une souris : avec un trackpad, glisser vers le bas fait défiler la page
// (et glisser de côté fait défiler la rangée, nativement).
// Une molette avance par crans : multiples de 120 (wheelDelta) ou en lignes. Un trackpad
// envoie de petites valeurs quelconques, souvent avec un peu de deltaX ; on retient
// qu'un trackpad est en cours d'usage pendant 600 ms pour ne pas se tromper sur un cran.
let padUntil = 0;
function fromMouseWheel(e) {
  const now = performance.now();
  const wd = e.wheelDeltaY || 0;
  const notched = e.deltaMode === 1 || e.deltaMode === 2 || (wd !== 0 && wd % 120 === 0 && e.deltaX === 0);
  if (!notched) { padUntil = now + 600; return false; }
  return now > padUntil;
}

function installWheel() {
  window.addEventListener('wheel', (e) => {
    const row = e.target.closest && e.target.closest('.hscroll, .wg-chips, [data-hwheel]');
    if (!fromMouseWheel(e)) return;
    if (!row || Math.abs(e.deltaX) > Math.abs(e.deltaY) || row.scrollWidth <= row.clientWidth + 2) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
    row.scrollBy({ left: step * 2.2, behavior: scrollMode() });
  }, { passive: false });
}

export function installKeyboard() {
  installWheel();
  window.addEventListener('keydown', (e) => {
    document.body.classList.add('kbd');
    const inInput = e.target.matches && e.target.matches('input,textarea');
    let action = KEYMAP[e.key];
    // volume du clavier déjà appliqué par le serveur (sinon il compterait double)
    if (e.key.startsWith('AudioVolume') && keyState.serverVolumeKeys) {
      e.preventDefault();
      if (!keyState.appleRemoteNav) return;
      // + / − de l'Apple Remote (↑ ↓ dans les menus) ou touches volume du clavier ? Seul le
      // serveur le sait : il signale celles du clavier (kbd_volume). On attend un instant ce
      // signal ; s'il arrive, le volume est déjà réglé et la sélection ne bouge pas.
      const t = Date.now();
      setTimeout(() => { if (keyState.kbdVolumeAt < t - 150) handle(action, 'key'); }, 90);
      return;
    }
    if (e.key === ' ' && !inInput) action = 'playpause';
    if (!action) return;
    if (inInput) {
      const t = e.target;
      if (e.key === 'Backspace') return; // effacement natif
      if (e.key === 'ArrowLeft' && t.selectionStart > 0) return;
      if (e.key === 'ArrowRight' && t.selectionEnd < t.value.length) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        t.dispatchEvent(new CustomEvent('submit', { bubbles: true }));
        return;
      }
    }
    e.preventDefault();
    handle(action, 'key');
  });
  // la souris reste utilisable (développement)
  document.addEventListener('mouseover', (e) => {
    const f = e.target.closest && e.target.closest('.f');
    if (f && f !== current && top() && inScope(top(), f)) {
      focus(f, { noScroll: true });
    }
  });
  // pointeur de souris : affiché au mouvement, masqué après 3 s ou dès qu'on utilise la télécommande
  let cursorTimer = 0;
  const hideCursor = () => document.body.classList.add('no-cursor');
  document.addEventListener('mousemove', () => {
    bus.emit('nav:activity');
    document.body.classList.remove('no-cursor', 'kbd');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(hideCursor, 3000);
  }, { passive: true });
  window.addEventListener('keydown', hideCursor, true);
  bus.on('ws:key', hideCursor);
}

