// Télécommande Chablais OS pour téléphone : navigation, médias, volume, texte,
// lancement d'apps, alimentation, personnalisation synchronisée avec la TV.
import { icon } from '/js/core/icons.js';
import { t, tx, rich, esc, chosen } from '/js/core/i18n.js';

const $ = (s) => document.querySelector(s);
let ws, cfg = null, shell = {}, retry = 0, vol = null;

const ALL_APPS = [
  ['youtube', 'YouTube', 'play', 'linear-gradient(140deg,#ff7a6b,#c92a2a)'], ['tv', 'TV', 'tv', 'linear-gradient(140deg,#6fdca0,#16804a)'],
  ['radio', t('Radio'), 'radio', 'linear-gradient(140deg,#ff9f6b,#e04a2e)'], ['music', t('Musique'), 'music', 'linear-gradient(140deg,#ffb070,#e2601a)'],
  ['photos', t('Photos'), 'image', 'linear-gradient(140deg,#ffd36e,#f2852a)'], ['weather', t('Météo'), 'sun', 'linear-gradient(140deg,#8fdcff,#2f95d6)'],
];
const apps = () => (shell.apps && shell.apps.length ? shell.apps : ALL_APPS.map(([id, name, ic, tile]) => ({ id, name, icon: ic, tile })));

// ------------------------------------------------------------------ réseau
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=remote&name=${encodeURIComponent(navigator.userAgent.slice(0, 40))}`);
  ws.onopen = () => { retry = 0; setStatus(true); };
  ws.onclose = async () => {
    setStatus(false);
    // code changé sur la TV : on le redemande au lieu de réessayer en boucle
    try { const st = await (await fetch('/api/pair/status')).json(); if (!st.paired) { if (!document.querySelector('.pin-screen')) askPin(t('Le code de la TV a changé. Saisissez le nouveau code.')); return; } } catch { /* hors ligne */ }
    setTimeout(connect, Math.min(6000, 400 * 2 ** retry++));
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    // langue changée sur la TV (ou son fichier enfin arrivé) : le téléphone suit
    if (((m.type === 'hello' || m.type === 'config') && m.config.language && m.config.language !== chosen) || (m.type === 'language' && m.lang === chosen)) { location.reload(); return; }
    if (m.type === 'hello') { cfg = m.config.remote; canSuspend = m.config.suspend_button !== false; $('#device').textContent = m.config.device_name; shell = m.shell || {}; if (m.volume) vol = m.volume; render(); updateNp(); }
    if (m.type === 'remote_config') { cfg = m.config; render(); refreshEditor(); }
    if (m.type === 'config') { $('#device').textContent = m.config.device_name; canSuspend = m.config.suspend_button !== false; }
    if (m.type === 'shell_state') {
      const appsBefore = (shell.apps || []).length, arrowsBefore = !!shell.arrows;
      shell = { ...shell, ...m.state }; updateNp();
      // jeu (Serpent, Blocs, Solitaire) ouvert ou fermé : la croix remplace ou rend le pavé tactile
      if ((shell.apps || []).length !== appsBefore || (!!shell.arrows !== arrowsBefore && cfg?.layout === 'touchpad')) render();
    }
    if (m.type === 'volume') updateVol(m.volume);
    if (m.type === 'cast') { const was = casting; casting = !!(m.airplay && m.airplay.active); if (was !== casting) render(); }
    // QR code de l'app Projection : ouvre directement la feuille « Projeter sur la TV »
    if (m.type === 'hello' && wantCast) { wantCast = false; openCast(); }
    if (m.type === 'hello') fetch('/api/cast/status').then((r) => r.json()).then((s) => { casting = !!(s.airplay && s.airplay.active); render(); }).catch(() => {});
    if (m.type === 'buzz') { buzz(200); toastMsg(t('Signal reçu depuis la TV 👋')); }
  };
}
const send = (msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
function setStatus(ok) { $('#status').innerHTML = `<span class="dot ${ok ? 'on' : ''}"></span> ${ok ? tx('Connecté') : tx('Reconnexion…')}`; }
function buzz(ms = 12) { if (cfg?.haptics && navigator.vibrate) navigator.vibrate(ms); }
function key(k) { buzz(); send({ type: 'key', key: k }); }

function updateNp() {
  const p = shell.playing;
  $('#np').classList.toggle('hidden', !p);
  if (p) { $('#np-title').textContent = p.title || ''; $('#np-sub').textContent = p.paused ? t('En pause') : (p.artist || shell.appName || t('Lecture')); $('#np').classList.toggle('paused', !!p.paused); }
}
function volText(v) { return !v ? '–' : v.muted ? t('Muet') : v.level; }
function updateVol(v) { vol = v; const el = $('#vol-val'); if (el) el.textContent = volText(v); }

// ------------------------------------------------------------------ rendu
const btn = (cls, inner, onTap, label) => {
  const b = document.createElement('button');
  b.className = 'b ' + cls;
  b.innerHTML = inner;
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onTap);
  return b;
};
const section = (cls, ...kids) => { const s = document.createElement('section'); s.className = 'card ' + cls; kids.forEach((k) => k && s.append(k)); return s; };
const row = (...kids) => { const d = document.createElement('div'); d.className = 'row'; kids.forEach((k) => k && d.append(k)); return d; };

function navSection() {
  const wrap = section('nav');
  if (cfg.layout === 'touchpad' && shell.arrows) {
    // jeu en cours sur la TV : la souris ne sert à rien, on affiche les flèches
    const note = document.createElement('div');
    note.className = 'game-note';
    note.textContent = t('Jeu en cours : flèches et OK');
    wrap.append(note, dpad());
  } else if (cfg.layout === 'touchpad') {
    // pavé tactile = vraie souris de la TV : glisser déplace le pointeur, toucher clique,
    // glisser à deux doigts fait défiler ; bouton OK en bas à gauche = clic
    const pad = document.createElement('div');
    pad.className = 'pad mouse';
    pad.innerHTML = `<span>${tx('Glissez pour déplacer la souris · touchez pour cliquer · deux doigts pour défiler')}</span>`;
    let lx = 0, ly = 0, st = 0, moved = 0, fingers = 0, accX = 0, accY = 0, scrollAcc = 0, raf = 0;
    const flush = () => {
      raf = 0;
      if (accX || accY) { send({ type: 'mouse', dx: Math.round(accX), dy: Math.round(accY) }); accX = accY = 0; }
    };
    const queue = (dx, dy) => { accX += dx; accY += dy; if (!raf) raf = setTimeout(flush, 33); };
    // accélération : lent = précis, rapide = traverse l'écran
    const accel = (d) => d * (1.6 + Math.min(Math.abs(d) / 6, 2.4));
    pad.addEventListener('touchstart', (e) => {
      if (e.target.closest('.pad-ok')) return;
      const p = e.touches[0]; lx = p.clientX; ly = p.clientY; st = Date.now(); moved = 0;
      fingers = Math.max(fingers, e.touches.length);
      if (e.touches.length === 1) fingers = 1;
    }, { passive: true });
    pad.addEventListener('touchmove', (e) => {
      if (e.target.closest('.pad-ok')) return;
      e.preventDefault();
      const p = e.touches[0], dx = p.clientX - lx, dy = p.clientY - ly;
      lx = p.clientX; ly = p.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (e.touches.length >= 2) {
        fingers = 2; scrollAcc += dy;
        if (Math.abs(scrollAcc) > 24) { send({ type: 'mouse', scroll: scrollAcc > 0 ? -1 : 1 }); scrollAcc = 0; }
      } else queue(accel(dx), accel(dy));
    }, { passive: false });
    pad.addEventListener('touchend', (e) => {
      if (e.target.closest('.pad-ok')) return;
      if (e.touches.length) return;
      if (moved < 8 && Date.now() - st < 300) { buzz(); send({ type: 'mouse', click: fingers >= 2 ? 3 : 1 }); }
      fingers = 0; scrollAcc = 0;
    });
    // souris sur ordinateur (tests) : glisser avec le bouton enfoncé
    let drag = false;
    pad.addEventListener('mousedown', (e) => { if (!e.target.closest('.pad-ok')) { drag = true; lx = e.clientX; ly = e.clientY; moved = 0; } });
    window.addEventListener('mouseup', (e) => { if (drag && moved < 4 && !e.target.closest('.pad-ok')) send({ type: 'mouse', click: 1 }); drag = false; });
    pad.addEventListener('mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      queue(accel(dx), accel(dy));
    });
    const ok = btn('pad-ok', 'OK', () => { buzz(); send({ type: 'mouse', click: 1 }); }, t('Clic'));
    pad.append(ok);
    wrap.append(pad);
  } else wrap.append(dpad());
  wrap.append(row(
    btn('round', icon('back'), () => key('back'), t('Retour')),
    cfg.buttons.home ? btn('round', icon('home'), () => key('home'), t('Accueil')) : null,
    btn('round', icon('search'), () => { send({ type: 'launch', app: 'youtube', args: { search: true } }); openKeyboard(); }, t('Rechercher'))));
  return wrap;
}

function dpad() {
    const d = document.createElement('div');
    d.className = 'dpad';
    for (const [dir, ic] of [['up', 'arrowUp'], ['left', 'arrowLeft'], ['right', 'arrowRight'], ['down', 'arrowDown']]) {
      const b = btn('arrow ' + dir, icon(ic), () => {}, dir);
      let timer, iv;
      const start = (e) => { e.preventDefault(); key(dir); b.classList.add('pressed'); timer = setTimeout(() => { iv = setInterval(() => key(dir), 110); }, 380); };
      const stop = () => { clearTimeout(timer); clearInterval(iv); b.classList.remove('pressed'); };
      b.addEventListener('touchstart', start, { passive: false });
      b.addEventListener('touchend', stop); b.addEventListener('touchcancel', stop);
      b.addEventListener('mousedown', start); b.addEventListener('mouseup', stop); b.addEventListener('mouseleave', stop);
      d.append(b);
    }
    d.append(btn('ok', 'OK', () => key('ok'), 'OK'));
    return d;
}

function mediaSection() {
  if (!cfg.buttons.media) return null;
  return section('media', row(
    btn('round', icon('prev'), () => key('prev'), t('Précédent')),
    btn('round big accent', icon('play') + icon('pause'), () => key('playpause'), t('Lecture/pause')),
    btn('round', icon('next'), () => key('next'), t('Suivant'))));
}

function volumeSection() {
  if (!cfg.buttons.volume) return null;
  const val = document.createElement('b'); val.id = 'vol-val'; val.textContent = volText(vol);
  return section('volume', row(
    btn('round', icon('minus'), () => { buzz(); send({ type: 'volume', delta: -5 }); }, t('Volume moins')),
    (() => { const d = document.createElement('div'); d.className = 'vol'; d.innerHTML = icon('volume'); d.append(val); return d; })(),
    btn('round', icon('mute'), () => { buzz(); send({ type: 'volume', toggle_mute: true }); }, t('Muet')),
    btn('round', icon('plus'), () => { buzz(); send({ type: 'volume', delta: 5 }); }, t('Volume plus'))));
}

function appsSection() {
  if (!cfg.buttons.apps) return null;
  const grid = document.createElement('div'); grid.className = 'apps';
  const map = Object.fromEntries(apps().map((a) => [a.id, a]));
  for (const id of cfg.shortcuts || []) {
    const a = map[id]; if (!a) continue;
    const b = btn('app', `<span class="ai" style="background:${a.tile}">${icon(a.icon)}</span><small>${esc(a.name)}</small>`, () => { buzz(); send({ type: 'launch', app: a.id }); }, a.name);
    grid.append(b);
  }
  return section('apps-card', grid);
}

function keyboardSection() {
  if (!cfg.buttons.keyboard) return null;
  return section('kbd', btn('wide', icon('keyboard') + `<span>${tx('Écrire sur la TV')}</span>`, openKeyboard));
}

let casting = false;   // recopie AirPlay en cours sur la TV
function castSection() {
  const go = btn('wide', icon('tv') + `<span>${tx('Projeter sur la TV')}</span>`, openCast);
  if (!casting) return section('cast', go);
  const box = document.createElement('div'); box.className = 'cast-stack';
  box.append(btn('wide danger', icon('close') + `<span>${tx('Arrêter la recopie sur la TV')}</span>`, async () => {
    buzz();
    await fetch('/api/cast/stop', { method: 'POST' }).catch(() => null);
  }), go);
  return section('cast', box);
}

function numbersSection() {
  if (!cfg.buttons.numbers) return null;
  const g = document.createElement('div'); g.className = 'nums';
  '123456789'.split('').concat(['', '0', '']).forEach((n) => g.append(n ? btn('num', n, () => { buzz(); send({ type: 'text', text: n }); }) : document.createElement('i')));
  return section('numbers', g);
}

function powerSection() {
  if (!cfg.buttons.power) return null;
  return section('power', btn('wide danger', icon('power') + `<span>${tx('Alimentation')}</span>`, openPower));
}

function render() {
  if (!cfg) return;
  const root = document.documentElement;
  root.style.setProperty('--acc', cfg.accent);
  root.style.setProperty('--sec', cfg.secondary);
  root.dataset.theme = cfg.theme;
  document.querySelector('meta[name=theme-color]').content = cfg.theme === 'dark' ? '#0f1a14' : cfg.accent;
  $('#edit').innerHTML = icon('palette');
  const builders = { nav: navSection, media: mediaSection, volume: volumeSection, apps: appsSection, keyboard: keyboardSection };
  const order = [...new Set([...(cfg.order || []), 'nav', 'media', 'volume', 'apps', 'keyboard'])];
  const main = $('#sections');
  main.replaceChildren();
  order.forEach((id) => { const s = builders[id] && builders[id](); s && main.append(s); });
  [castSection(), numbersSection(), powerSection()].forEach((s) => s && main.append(s));
}

// ------------------------------------------------------------------ feuilles
function openSheet(html, onMount) {
  const sh = $('#sheet');
  sh.innerHTML = '<div class="grab"></div>' + html;
  sh.classList.remove('hidden'); $('#scrim').classList.remove('hidden');
  requestAnimationFrame(() => sh.classList.add('open'));
  onMount && onMount(sh);
}
function closeSheet() {
  const sh = $('#sheet');
  sh.classList.remove('open');
  $('#scrim').classList.add('hidden');
  setTimeout(() => sh.classList.add('hidden'), 250);
}
$('#scrim').addEventListener('click', closeSheet);

function openKeyboard() {
  openSheet(`<h3>${tx('Écrire sur la TV')}</h3><p class="muted">${tx('Le texte apparaît en direct dans le champ sélectionné.')}</p>
    <input id="kb" autocomplete="off" autocapitalize="off" placeholder="${tx('Tapez ici…')}" enterkeyhint="send">
    <div class="row"><button class="b wide" id="kb-bs">${icon('backspace')}<span>${tx('Effacer')}</span></button><button class="b wide accent" id="kb-go">${icon('check')}<span>${tx('Valider')}</span></button></div>`, (sh) => {
    const inp = sh.querySelector('#kb');
    // tout le texte est envoyé à chaque frappe et remplace la requête de la TV (pas d'ajout à l'ancienne)
    const push = () => send({ type: 'text', text: inp.value, replace: true });
    inp.addEventListener('input', push);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { if (inp.value) push(); send({ type: 'enter' }); inp.value = ''; closeSheet(); } });
    sh.querySelector('#kb-bs').onclick = () => { inp.value = inp.value.slice(0, -1); push(); };
    sh.querySelector('#kb-go').onclick = () => { if (inp.value) push(); send({ type: 'enter' }); inp.value = ''; closeSheet(); };
    setTimeout(() => inp.focus(), 250);
  });
}

// ------------------------------------------------------------------ projection
async function openCast() {
  let st = {};
  try { st = await (await fetch('/api/cast/status')).json(); } catch { /* hors ligne */ }
  const ap = st.airplay || {};
  const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  const airplay = ap.available && st.enabled
    ? `<div class="cast-air ${apple ? 'hl' : ''}">${icon('tv')}<div><b>${tx('iPhone, iPad ou Mac : recopie de l\'écran')}</b>
        <small>${tx('Centre de contrôle › Recopie de l\'écran › « {nom} »', { nom: ap.name || 'Chablais TV' })}</small></div></div>`
    : '';
  openSheet(`<h3>${tx('Projeter sur la TV')}</h3>${airplay}
    <label class="b wide accent cast-pick">${icon('image')}<span>${tx('Envoyer des photos ou une vidéo')}</span>
      <input type="file" accept="image/*,video/*" multiple hidden></label>
    <div class="cast-prog hidden"><div class="bar"><i></i></div><small></small></div>
    <p class="muted">${tx('Les fichiers s\'affichent tout de suite et restent dans Photos › Téléphone.')}</p>
    <div class="cast-link"><input type="url" placeholder="${tx('Coller un lien (YouTube, article…)')}" enterkeyhint="send">
      <button class="b round accent">${icon('external')}</button></div>`, (sh) => {
    const input = sh.querySelector('input[type=file]');
    const prog = sh.querySelector('.cast-prog'), bar = prog.querySelector('i'), txt = prog.querySelector('small');
    input.onchange = () => {
      const files = [...input.files];
      if (!files.length) return;
      const fd = new FormData();
      files.forEach((f) => fd.append('file', f, f.name));
      const xhr = new XMLHttpRequest();
      prog.classList.remove('hidden');
      txt.textContent = files.length > 1 ? t('Envoi de {n} fichiers…', { n: files.length }) : t('Envoi…');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) bar.style.width = (e.loaded / e.total * 100) + '%'; };
      xhr.onload = () => {
        const ok = xhr.status === 200;
        buzz(ok ? 40 : 200);
        toastMsg(ok ? t('Affiché sur la TV') : t('Fichier non reconnu'));
        if (ok) closeSheet(); else prog.classList.add('hidden');
      };
      xhr.onerror = () => { toastMsg(t('Envoi interrompu')); prog.classList.add('hidden'); };
      xhr.open('POST', '/api/cast/upload');
      xhr.send(fd);
    };
    const link = sh.querySelector('.cast-link input');
    const sendLink = async () => {
      const url = link.value.trim();
      if (!url) return;
      const r = await fetch('/api/cast/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }).catch(() => null);
      buzz(40); toastMsg(r && r.ok ? t('Ouvert sur la TV') : t('Lien invalide'));
      if (r && r.ok) closeSheet();
    };
    sh.querySelector('.cast-link button').onclick = sendLink;
    link.onkeydown = (e) => { if (e.key === 'Enter') sendLink(); };
  });
}

let canSuspend = true;             // réglage « Bouton Mise en veille » de la TV
function openPower() {
  openSheet(`<h3>${tx('Alimentation')}</h3><div class="pgrid">
    <button class="b tile" data-a="restart_shell">${icon('refresh')}<span>${tx('Relancer l\'interface')}</span></button>
    ${canSuspend ? `<button class="b tile" data-a="suspend">${icon('moon')}<span>${tx('Mise en veille')}</span></button>` : ''}
    <button class="b tile warn" data-a="reboot">${icon('restart')}<span>${tx('Redémarrer')}</span></button>
    <button class="b tile warn" data-a="poweroff">${icon('power')}<span>${tx('Éteindre')}</span></button></div>`, (sh) => {
    sh.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
      const a = b.dataset.a;
      if ((a === 'poweroff' || a === 'reboot') && !confirm(a === 'poweroff' ? t('Éteindre la TV ?') : t('Redémarrer la TV ?'))) return;
      send({ type: 'power', action: a }); buzz(40); closeSheet(); toastMsg(t('Commande envoyée'));
    });
  });
}

const SW = ['#2fb36b', '#ff8a3d', '#1d9152', '#3fb6a8', '#6a78e8', '#e04a2e', '#9a6bf0', '#18261e'];
const BTN = [['home', t('Bouton Accueil')], ['volume', t('Volume')], ['media', t('Lecture / pistes')], ['keyboard', t('Clavier texte')], ['apps', t('Raccourcis d\'apps')], ['power', t('Alimentation')], ['numbers', t('Pavé numérique')]];
const SECTION_NAMES = { nav: t('Navigation'), media: t('Médias'), volume: t('Volume'), apps: t('Applications'), keyboard: t('Clavier') };

function update(patch) { cfg = { ...cfg, ...patch }; send({ type: 'remote_config', config: patch }); render(); }

function openEditor() {
  const tog = (on) => `<span class="tg ${on ? 'on' : ''}"></span>`;
  const order = [...new Set([...(cfg.order || []), 'nav', 'media', 'volume', 'apps', 'keyboard'])];
  openSheet(`<h3>${tx('Personnaliser')}</h3><p class="muted">${tx('Synchronisé avec l\'app « Télécommande » de la TV.')}</p>
    <h4>${tx('Disposition')}</h4><div class="seg"><button data-l="dpad" class="${cfg.layout === 'dpad' ? 'on' : ''}">${tx('Croix')}</button><button data-l="touchpad" class="${cfg.layout === 'touchpad' ? 'on' : ''}">${tx('Pavé tactile')}</button></div>
    <h4>${tx('Couleur principale')}</h4><div class="sw" data-k="accent">${SW.map((c) => `<button style="background:${c}" data-c="${c}" class="${cfg.accent === c ? 'on' : ''}"></button>`).join('')}</div>
    <h4>${tx('Couleur secondaire')}</h4><div class="sw" data-k="secondary">${SW.map((c) => `<button style="background:${c}" data-c="${c}" class="${cfg.secondary === c ? 'on' : ''}"></button>`).join('')}</div>
    <h4>${tx('Options')}</h4>
    <button class="opt" data-t="theme">${tx('Thème sombre')} ${tog(cfg.theme === 'dark')}</button>
    <button class="opt" data-t="haptics">${tx('Vibrations')} ${tog(cfg.haptics)}</button>
    ${BTN.map(([k, l]) => `<button class="opt" data-b="${k}">${esc(l)} ${tog(cfg.buttons[k])}</button>`).join('')}
    <h4>${tx('Ordre des blocs')}</h4>
    ${order.map((id, i) => `<div class="opt ord"><span>${esc(SECTION_NAMES[id])}</span><span><button data-up="${i}" ${i ? '' : 'disabled'}>${icon('arrowUp')}</button><button data-dn="${i}" ${i < order.length - 1 ? '' : 'disabled'}>${icon('arrowDown')}</button></span></div>`).join('')}
    <h4>${tx('Raccourcis (6 max)')}</h4>
    <div class="appsel">${apps().filter((a) => a.id !== 'remote').map((a) => `<button data-app="${a.id}" class="${(cfg.shortcuts || []).includes(a.id) ? 'on' : ''}"><span class="ai" style="background:${a.tile}">${icon(a.icon)}</span><small>${esc(a.name)}</small></button>`).join('')}</div>
    <button class="b wide" id="done">${icon('check')}<span>${tx('Terminé')}</span></button>`, (sh) => {
    const re = () => { const y = sh.scrollTop; openEditor(); $('#sheet').scrollTop = y; };
    sh.querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { update({ layout: b.dataset.l }); re(); });
    sh.querySelectorAll('.sw button').forEach((b) => b.onclick = () => { update({ [b.parentElement.dataset.k]: b.dataset.c }); re(); });
    sh.querySelector('[data-t=theme]').onclick = () => { update({ theme: cfg.theme === 'dark' ? 'light' : 'dark' }); re(); };
    sh.querySelector('[data-t=haptics]').onclick = () => { update({ haptics: !cfg.haptics }); re(); };
    sh.querySelectorAll('[data-b]').forEach((b) => b.onclick = () => { update({ buttons: { ...cfg.buttons, [b.dataset.b]: !cfg.buttons[b.dataset.b] } }); re(); });
    const mv = (i, d) => { const o = [...order]; [o[i], o[i + d]] = [o[i + d], o[i]]; update({ order: o }); re(); };
    sh.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => mv(+b.dataset.up, -1));
    sh.querySelectorAll('[data-dn]').forEach((b) => b.onclick = () => mv(+b.dataset.dn, 1));
    sh.querySelectorAll('[data-app]').forEach((b) => b.onclick = () => {
      let s = cfg.shortcuts || [];
      s = s.includes(b.dataset.app) ? s.filter((x) => x !== b.dataset.app) : [...s, b.dataset.app].slice(-6);
      update({ shortcuts: s }); re();
    });
    sh.querySelector('#done').onclick = closeSheet;
  });
}
function refreshEditor() {
  const sh = $('#sheet');
  if (!sh.classList.contains('open') || !sh.querySelector('[data-t=theme]')) return;
  const y = sh.scrollTop; openEditor(); sh.scrollTop = y;
}
$('#edit').addEventListener('click', openEditor);

function toastMsg(text) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = text;
  document.body.append(d); setTimeout(() => d.remove(), 2200);
}

// ------------------------------------------------------------------ code de la TV
// Le QR code de la TV contient le code (#pin=1234) : scanner suffit. Sinon, on le demande.
const hashArgs = new Set(location.hash.slice(1).split('&'));
let wantCast = hashArgs.has('projeter');
const hashPin = [...hashArgs].find((a) => a.startsWith('pin='))?.slice(4);
if (location.hash) history.replaceState(null, '', location.pathname);

async function pairThenConnect() {
  let st = { paired: true };
  try { st = await (await fetch('/api/pair/status')).json(); } catch { /* hors ligne : on tente quand même */ }
  if (st.paired) return start();
  if (hashPin && await tryPin(hashPin) === true) return start();
  askPin();
}
function start() {
  connect();
  fetch('/api/system/volume').then((r) => r.json()).then(updateVol).catch(() => {});
}
async function tryPin(pin) {
  try {
    const r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
    return r.ok ? true : r.status === 429 ? 'wait' : false;
  } catch { return false; }
}
function askPin(msg) {
  const box = document.createElement('div');
  box.className = 'pin-screen';
  box.innerHTML = `<div class="pin-card"><div class="pin-ico">${icon('lock')}</div><h2>${tx('Code de la TV')}</h2>
    <p class="muted"></p>
    <div class="pin-dots"><i></i><i></i><i></i><i></i></div>
    <div class="nums pin-pad"></div></div>`;
  box.querySelector('p').replaceChildren(...rich(msg || t('Saisissez le code à 4 chiffres affiché sur la TV, dans <b>Télécommande</b> ou <b>Projection</b>.')));
  document.body.append(box);
  let code = '';
  const dots = box.querySelectorAll('.pin-dots i');
  const pad = box.querySelector('.pin-pad');
  const show = () => dots.forEach((d, i) => d.classList.toggle('on', i < code.length));
  const press = async (k) => {
    buzz();
    if (k === '⌫') code = code.slice(0, -1);
    else if (code.length < 4) code += k;
    show();
    if (code.length === 4) {
      const ok = await tryPin(code);
      if (ok === true) { box.remove(); start(); return; }
      box.querySelector('p').textContent = ok === 'wait' ? t('Trop d\'essais. Patientez une minute.') : t('Code incorrect, réessayez.');
      box.querySelector('.pin-card').classList.add('shake');
      setTimeout(() => box.querySelector('.pin-card').classList.remove('shake'), 500);
      code = ''; show();
    }
  };
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].forEach((k) => {
    if (!k) { pad.append(document.createElement('i')); return; }
    const b = document.createElement('button'); b.className = 'b num'; b.textContent = k;
    b.onclick = () => press(k);
    pad.append(b);
  });
}
document.title = t('Télécommande Chablais');
$('#status').innerHTML = `<span class="dot"></span> ${tx('Connexion…')}`;
$('#edit').setAttribute('aria-label', t('Personnaliser'));
pairThenConnect();
