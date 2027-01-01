// Noyau du shell : registre des applications, calques, barre d'état,
// télécommande, volume, économiseur d'écran.
import { h, $ } from './dom.js';
import { icon, LOGO, wicon } from './icons.js';
import { api, bus, send } from './api.js';
import { pushLayer, popLayer, handle, focus, focused, top, keyState } from './nav.js';
import { showVolume, toast, modal, powerMenu, setKeyboard, setSuspendButton } from './ui.js';
import { audio } from './audio.js';
import { t, tr, chosen, locale } from './i18n.js';

const registry = new Map();
const instances = new Map();

// Effets « auto » : économie sur une machine modeste (iMac 2007 : 2 cœurs, 4 Go, Radeon HD 2600),
// où le flou et les fonds animés coûtent cher à la carte graphique ; équilibrés ailleurs.
export function effectsLevel(pref) {
  if (pref === 'balanced' || pref === 'eco') return pref;
  const cores = navigator.hardwareConcurrency || 2;
  const mem = navigator.deviceMemory || 4;
  return cores <= 2 || mem <= 4 ? 'eco' : 'balanced';
}

export const os = {
  config: {},
  state: {},
  current: null,      // id de l'app ouverte
  weather: null,
  apps: () => [...registry.values()].sort((a, b) => a.order - b.order),
  app: (id) => registry.get(id),

  // parent : partie d'une app à onglets (ex. Photos dans Médias) : absente de l'accueil,
  // et l'ouvrir ouvre l'app parente sur le bon onglet
  register(def) { registry.set(def.id, { order: 50, ...def, hidden: def.hidden || !!def.parent }); },

  shellState() {
    const a = this.current && registry.get(this.current);
    return { app: this.current, appName: a?.name || t('Accueil'), volume: this.state.volume, arrows: !!this.state.arrows,
      apps: this.apps().filter((x) => !x.hidden).map((x) => ({ id: x.id, name: x.name, icon: x.icon, tile: x.tile })) };
  },

  async launch(id, args) {
    const def = registry.get(id);
    if (!def) return;
    if (def.parent) return this.launch(def.parent, { ...(args || {}), tab: id });
    // une vidéo en cours recouvre tout : on la ferme pour que
    // l'app demandée (ex. la radio depuis la télécommande) soit visible tout de suite
    bus.emit('player:close');
    if (this.current === id) {
      const inst = instances.get(id);
      if (args && inst.hooks.onArgs) inst.hooks.onArgs(args);
      return;
    }
    if (this.current) this._hide(this.current);
    let inst = instances.get(id);
    if (!inst) inst = this._create(def);
    $('#home').classList.remove('active');
    $('#home').classList.add('behind');
    inst.layerEl.classList.add('active');
    this.current = id;
    inst.layer = pushLayer({
      root: inst.layerEl,
      onBack: () => {
        // recopie AirPlay en plein écran : Retour la remet dans le cadre de l'app Téléphone
        if (this.state.casting && this.state.castFull) { bus.emit('cast:back'); return; }
        if (!(inst.hooks.onBack && inst.hooks.onBack())) this.home();
      },
      onKey: (a, el) => inst.hooks.onKey ? inst.hooks.onKey(a, el) : false,
      autofocus: false,
    });
    const crumb = $('.topbar .crumb');
    crumb.textContent = def.name;
    crumb.classList.add('show');
    inst.hooks.onShow && inst.hooks.onShow(args);
    if (args && inst.hooks.onArgs) inst.hooks.onArgs(args);
    requestAnimationFrame(() => {
      const t = inst.layer.last && inst.layer.last.isConnected ? inst.layer.last : null;
      if (t) focus(t); else {
        const pref = inst.layerEl.querySelector('.f[data-autofocus]:not(.hidden *)') || inst.layerEl.querySelector('.app-body .f') || inst.layerEl.querySelector('.f');
        pref && focus(pref);
      }
    });
    send({ type: 'shell_state', state: this.shellState() });
  },

  _create(def) {
    const head = h('div.app-head', {},
      h('div.app-icon', { html: icon(def.icon), style: { '--tile': def.tile, '--tile-shadow': def.shadow } }),
      h('div', {}, h('h1', { text: def.name }), h('div.sub')),
      h('div.grow'), h('div.head-slot.row', { 'data-group': '' }));
    const body = h('div.app-body');
    const appEl = h('div.app', { dataset: { app: def.id } }, head, body);
    const layerEl = h('section.layer.app-layer', { id: 'app-' + def.id }, appEl);
    $('#stage').append(layerEl);
    const views = [];
    const ctx = {
      def, head, body, el: appEl,
      slot: head.querySelector('.head-slot'),
      setSub: (t) => { head.querySelector('.sub').textContent = t || ''; },
      hideHead: () => head.classList.add('hidden'),
      // pile de vues internes (sous-pages)
      push(node, { title } = {}) {
        const prev = body.lastElementChild;
        views.push({ node: prev, focus: focused(), scroll: body.scrollTop, sub: head.querySelector('.sub').textContent });
        prev && prev.classList.add('hidden');
        body.append(node);
        body.scrollTop = 0;
        if (title != null) ctx.setSub(title);
        requestAnimationFrame(() => { const f = node.querySelector('.f[data-autofocus]') || node.querySelector('.f'); f && focus(f); });
      },
      pop() {
        if (!views.length) return false;
        const v = views.pop();
        body.lastElementChild.remove();
        v.node && v.node.classList.remove('hidden');
        ctx.setSub(v.sub);
        body.scrollTop = v.scroll;
        if (v.focus && v.focus.isConnected) focus(v.focus);
        return true;
      },
      depth: () => views.length,
      reset() { while (ctx.pop()); },
      launch: (id, args) => os.launch(id, args),
      home: () => os.home(),
    };
    const hooks = def.create(ctx) || {};
    const inst = { def, ctx, hooks, layerEl };
    instances.set(def.id, inst);
    return inst;
  },

  _hide(id) {
    const inst = instances.get(id);
    if (!inst) return;
    inst.layerEl.classList.remove('active');
    inst.hooks.onHide && inst.hooks.onHide();
    if (inst.layer) popLayer(inst.layer);
  },

  home() {
    if (document.body.classList.contains('install-mode')) return;   // installateur seul : pas d'accueil
    // ferme tout ce qui est au-dessus de l'accueil
    bus.emit('player:close');
    const appRoot = this.current ? instances.get(this.current)?.layerEl : null;
    for (let guard = 0; guard < 20; guard++) {
      const t = top();
      if (!t || t.root.id === 'home' || t.root === appRoot) break;
      t.root.closest('.scrim, .osk-wrap, .player')?.remove();
      popLayer(t);
    }
    if (this.current) this._hide(this.current);
    this.current = null;
    $('#home').classList.remove('behind');
    $('#home').classList.add('active');
    $('.topbar .crumb').classList.remove('show');
    bus.emit('home:show');
    send({ type: 'shell_state', state: this.shellState() });
  },

  applyConfig(cfg) {
    this.config = cfg;
    if (cfg.language && cfg.language !== chosen) reloadForLanguage(false);
    setKeyboard(cfg.keyboard); setSuspendButton(os.config.suspend_button);
    const root = document.documentElement;
    root.classList.remove('fx-balanced', 'fx-eco');
    root.classList.add('fx-' + effectsLevel(cfg.effects));
    root.dataset.wallpaper = cfg.wallpaper && cfg.wallpaper !== 'photo' ? cfg.wallpaper : 'aurore';
    // sous-titres du lecteur : le style vient des attributs data-sub-* (components.css)
    for (const k of ['size', 'color', 'back']) root.dataset['sub' + k[0].toUpperCase() + k.slice(1)] = cfg.subtitles?.[k] || '';
    keyState.appleRemoteNav = cfg.apple_remote_nav ?? !this.state.dev;
    bus.emit('config', cfg);
  },

  async saveConfig(patch) {
    const cfg = await api.post('/api/config', patch);
    this.applyConfig(cfg);
    return cfg;
  },
};

// ------------------------------------------------------------------ barre du haut
function buildTopbar() {
  // chaque élément de l'en-tête est un raccourci (clic, OK de la télécommande)
  const pill = (cls, title, onclick, html = '') => h('button.pill.glass.blur.f' + cls, { title, onclick, html });
  const clock = pill('.clock', t('Horloge, minuteur et réveil'), () => os.launch('clock'));
  const wx = pill('.hidden', t('Météo'), () => os.launch('weather'));
  const net = pill('', t('Réseau'), () => os.launch('settings', { section: 'network' }), icon('wifi'));
  const remotes = pill('.remote-dot.hidden', t('Télécommande'), () => os.launch('remote', { tab: 'remote' }));
  const off = pill('.off-pill', t('Éteindre'), powerMenu, icon('power'));
  let npApp = 'music';   // app à ouvrir depuis « lecture en cours » (musique, radio, podcast)
  let npArgs;
  const np = pill('.np.hidden', t('Lecture en cours'), () => os.launch(npApp, npArgs));
  const bar = h('header.topbar', { 'data-group': '' },
    h('button.brand.f', { title: t('Accueil'), onclick: () => os.home(), html: LOGO + '<span>Chablais</span>' }),
    h('div.crumb'), h('div.spacer'), np, remotes, wx, net, clock, off);
  document.getElementById('os').append(bar);

  const tick = () => {
    if (document.body.classList.contains('media-on')) return;   // rien à redessiner pendant une vidéo
    const d = new Date();
    clock.textContent = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: !os.config.clock_24h });
    bus.emit('clock', d);
  };
  tick();
  setInterval(tick, 5000);

  bus.on('weather', (w) => {
    wx.classList.remove('hidden');
    wx.innerHTML = wicon(w.current.icon, !w.current.is_day) + `<span>${Math.round(w.current.temp)}°</span>`;
  });
  bus.on('ws:remotes', (m) => {
    remotes.classList.toggle('hidden', !m.count);
    remotes.innerHTML = icon('phone') + `<span>${m.count}</span>`;
    os.state.remotes = m.count;
  });
  bus.on('audio:state', (a) => {
    np.classList.toggle('hidden', !a.current);
    if (!a.current) return;
    // radio et podcasts sont dans l'app Radio
    npApp = a.current.kind === 'radio' || a.current.kind === 'podcast' ? 'radio' : 'music';
    npArgs = a.current.kind === 'podcast' ? { tab: 'podcasts' } : undefined;
    np.classList.toggle('paused', a.el.paused);
    np.innerHTML = '<div class="eq"><i></i><i></i><i></i></div>';
    np.append(h('span.ellipsis', { text: a.current.title }));
  });
  const refreshNet = async () => {
    try {
      const s = await api.get('/api/network/status');
      const wifi = s.connections.find((c) => c.type === 'wifi');
      net.innerHTML = icon(!s.connected ? 'wifiOff' : wifi ? 'wifi' : 'ethernet');
      net.title = s.connected ? s.connections.map((c) => tr(c.name)).join(', ') : t('Hors ligne');
    } catch { net.innerHTML = icon('wifiOff'); }
  };
  refreshNet();
  online().then(() => setTimeout(refreshNet, 500));
  setInterval(refreshNet, 30000);
}

async function refreshWeather() {
  try {
    os.weather = await api.get('/api/weather');
    bus.emit('weather', os.weather);
  } catch { /* hors ligne */ }
}

// ------------------------------------------------------------------ langue
// Toute l'interface est rechargée. Après un choix dans les réglages : tout de suite ; quand le fichier
// d'une langue manquante vient d'arriver : à un moment calme.
let reloading = null;
function reloadForLanguage(wait) {
  clearTimeout(reloading);
  const busy = document.querySelector('.inst-root')
    || (wait && (document.querySelector('.player, .photo-viewer, .osk-wrap, .scrim') || os.externalOpen || os.state.casting || (audio.el && !audio.el.paused)));
  if (busy) { reloading = setTimeout(() => reloadForLanguage(wait), 3000); return; }
  location.reload();
}

// ------------------------------------------------------------------ télécommande & actions globales
function installGlobalActions() {
  const vol = (body) => api.post('/api/system/volume', body).catch(() => {});
  bus.on('action:volup', () => vol({ delta: 5 }));
  bus.on('action:voldown', () => vol({ delta: -5 }));
  bus.on('action:mute', () => vol({ toggle_mute: true }));
  bus.on('action:home', () => os.home());
  bus.on('action:playpause', () => audio.toggle());
  bus.on('action:next', () => audio.next());
  bus.on('action:prev', () => audio.prev());
  bus.on('action:search', () => os.launch('youtube', { search: true }));

  bus.on('ws:language', (m) => { if (m.lang === chosen) reloadForLanguage(true); });
  bus.on('ws:volume', (m) => { os.state.volume = m.volume; showVolume(m.volume); });
  bus.on('ws:kbd_volume', () => { keyState.kbdVolumeAt = Date.now(); });
  bus.on('ws:key', (m) => {
    // pendant une recopie AirPlay : Retour en plein écran = retour au cadre ; sinon Retour / Menu la coupent
    if (os.state.casting && m.key === 'back' && os.state.castFull) { bus.emit('cast:back'); return; }
    if (os.state.casting && (m.key === 'back' || m.key === 'home')) { api.post('/api/cast/stop').catch(() => {}); return; }
    if (!wakeFromSaver()) handle(m.key, 'remote');
  });
  bus.on('ws:text', (m) => {
    if ($('.osk-wrap')) return bus.emit('remote:text', m);
    const el = focused();
    // replace : le téléphone envoie tout le texte saisi, qui remplace la requête en cours
    if (el && el.matches('input')) { el.value = m.replace ? m.text : el.value + m.text; el.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  bus.on('ws:backspace', () => {
    if ($('.osk-wrap')) return bus.emit('remote:backspace');
    const el = focused();
    if (el && el.matches('input')) { el.value = el.value.slice(0, -1); el.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  bus.on('ws:enter', () => {
    if ($('.osk-wrap')) return bus.emit('remote:enter');
    const el = focused();
    if (el && el.matches('input')) el.dispatchEvent(new CustomEvent('submit', { bubbles: true }));
    else handle('ok', 'remote');
  });
  bus.on('ws:launch', (m) => { wakeFromSaver(); os.launch(m.app, m.args); });
  bus.on('ws:search', (m) => os.launch(m.app || 'youtube', { query: m.q }));
  bus.on('ws:config', (m) => os.applyConfig(m.config));
  bus.on('ws:toast', (m) => toast(tr(m.text), { ico: m.icon || 'phone' }));

  // ---- code AirPlay, comme sur une Apple TV : un nouvel iPhone / iPad / Mac demande à se connecter,
  // la TV affiche un code tiré au hasard pour lui ; saisi une fois, l'appareil est mémorisé
  let pinBox = null;
  bus.on('ws:airplay_pin', (m) => {
    if (pinBox) { pinBox.close(); pinBox = null; }
    if (!m.pin) return;
    wakeFromSaver();
    pinBox = modal(h('div.ap-pin', {},
      h('div.ap-pin-ico', { html: icon('tv') }),
      h('h2', { text: t('Code AirPlay') }),
      h('div.ap-pin-code', {}, ...String(m.pin).split('').map((d) => h('b', { text: d }))),
      h('p.muted', { text: t('Saisissez ce code sur l\'iPhone, l\'iPad ou le Mac. Il ne sera demandé qu\'une seule fois pour cet appareil.') })),
      { onClose: () => { pinBox = null; } });
  });

  // ---- projection depuis le téléphone
  bus.on('ws:cast', (m) => {
    const was = os.state.casting;
    os.state.airplay = m.airplay;
    os.state.casting = !!m.airplay?.active;
    if (os.state.casting && !was) {
      // la recopie AirPlay s'affiche dans l'onglet Projection : on coupe ce qui joue ici
      wakeFromSaver();
      bus.emit('player:close');
      audio.pause();
      os.state.castFull = false;
      os.launch('remote', { tab: 'cast' });
    } else if (!os.state.casting && was) {
      toast(t('Recopie de l\'écran terminée'), { ico: 'phone' });
    }
  });
  bus.on('ws:cast_media', async (m) => {
    wakeFromSaver();
    const items = m.items || [];
    const video = items.find((i) => i.kind === 'video');
    if (video) {
      const { playVideo } = await import('./player.js');
      playVideo({ src: api.raw(video.path), title: video.name, subtitle: t('Envoyé depuis le téléphone') });
      return;
    }
    const { openViewer } = await import('../apps/photos.js');
    bus.emit('player:close');
    openViewer(items, 0);
    toast(items.length > 1 ? t('{n} photos reçues', { n: items.length }) : t('Photo reçue'), { ico: 'phone' });
  });
  bus.on('ws:cast_link', async (m) => {
    wakeFromSaver();
    const yt = m.url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
    if (yt) {
      const { playYouTube } = await import('../apps/youtube.js');
      playYouTube({ id: yt[1], title: t('Vidéo YouTube'), untitled: true, channel: t('Envoyée depuis le téléphone') });
      return;
    }
    const chan = m.url.match(/youtube\.com\/channel\/(UC[\w-]{22})/);
    if (chan) { os.launch('youtube', { channel: chan[1] }); return; }
    os.launch('browser', { url: m.url });
  });
  bus.on('ws:power', (m) => {
    if (m.action === 'poweroff') restScreen();
    if (m.action === 'reboot') toast(t('Redémarrage…'), { ico: 'restart', ms: 8000 });
  });
  bus.on('ws:power_menu', () => { wakeFromSaver(); powerMenu(); });      // bouton d'alimentation de l'ordinateur
  bus.on('ws:browser_opened', () => {
    os.externalOpen = true;
    // Netflix, Spotify… par-dessus l'interface : ce qui jouait ici se tait (la radio s'arrête, la musique reste en pause)
    bus.emit('player:close');
    if (audio.current?.live) audio.stop(); else audio.pause();
  });
  bus.on('ws:browser_closed', () => { os.externalOpen = false; idleSince = Date.now(); bus.emit('browser:closed'); });
  bus.on('audio:error', () => toast(t('Flux audio indisponible'), { kind: 'warn' }));
}

// ------------------------------------------------------------------ extinction et réseau
export function restScreen() {
  const b = document.getElementById('boot');
  b.classList.remove('done');
  b.classList.add('off');
}

// Réseau : au démarrage l'accueil s'affiche avant que la connexion soit établie.
export async function online() {
  if (navigator.onLine) return;
  await new Promise((ok) => {
    window.addEventListener('online', ok, { once: true });
    setTimeout(ok, 30000);
  });
}

// L'accueil s'affiche avant que la TV ait son adresse (démarrage) : le QR code de la
// télécommande est refait dès qu'elle est connue.
async function watchAddress() {
  for (;;) {
    const st = await api.get('/api/state').catch(() => null);
    if (st && !/\/\/127\./.test(st.remote_url)) {
      if (st.remote_url !== os.state.remote_url) { os.state.remote_url = st.remote_url; bus.emit('address'); }
      return;
    }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
}

// ------------------------------------------------------------------ économiseur d'écran
let saver, idleSince = Date.now();
function wakeFromSaver() {
  idleSince = Date.now();
  if (saver && saver.classList.contains('on')) { saver.classList.remove('on'); return true; }
  return false;
}
function installScreensaver() {
  const time = h('div.ss-time'), d = h('div.ss-date');
  saver = h('div.screensaver', {}, h('div.ss-blob'), h('div.ss-blob.o'), h('div.ss-clock', {}, time, d));
  document.body.append(saver);
  window.addEventListener('keydown', (e) => { if (wakeFromSaver()) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  saver.addEventListener('click', wakeFromSaver);
  bus.on('nav:activity', () => { idleSince = Date.now(); });
  let last = Date.now();
  setInterval(() => {
    // TV en veille entre-temps (l'horloge a sauté) : ce n'est pas de l'inactivité, sinon elle
    // s'éteindrait toute seule juste après son réveil
    const now = Date.now();
    if (now - last > 90000) wakeFromSaver();
    last = now;
    // extinction automatique : rien en lecture (vidéo, musique, app plein écran, installation)
    const sleepMin = os.config.sleep_minutes || 0;
    const busy = !!document.querySelector('.player, .inst-root') || os.externalOpen || os.state.casting || (audio.el && !audio.el.paused);
    if (sleepMin && !busy && Date.now() - idleSince > sleepMin * 60000) {
      idleSince = Date.now();
      api.post('/api/system/power', { action: 'poweroff' }).catch(() => {});
      return;
    }
    const mins = os.config.screensaver_minutes || 0;
    const videoPlaying = !!document.querySelector('.player, .inst-root');
    if (mins && !videoPlaying && Date.now() - idleSince > mins * 60000) {
      const now = new Date();
      time.textContent = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
      d.textContent = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
      saver.classList.add('on');
    }
  }, 5000);
}

export async function boot() {
  const st = await api.get('/api/state');
  os.state = st;
  keyState.serverVolumeKeys = !!st.media_keys;   // le serveur lit déjà les touches volume du clavier
  os.applyConfig(st.config);
  buildTopbar();
  installGlobalActions();
  installScreensaver();
  online().then(refreshWeather);
  watchAddress();
  setInterval(refreshWeather, 15 * 60000);
  bus.on('config', (c) => { if (c.location && os.weather && c.location.name !== os.weather.location?.name) refreshWeather(); });
  if (/kiosk/.test(location.search) || !st.dev) document.body.classList.add('kiosk');
  setTimeout(() => send({ type: 'shell_state', state: os.shellState() }), 500);
  bus.on('ws:open', () => send({ type: 'shell_state', state: os.shellState() }));
}
