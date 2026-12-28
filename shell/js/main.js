// Point d'entrée du shell Chablais OS.
import { api, connect } from './core/api.js';
import { installKeyboard } from './core/nav.js';
import { bus } from './core/api.js';
import { boot, wakeUp } from './core/os.js';
import { buildHome } from './home.js';

// Applications (chaque module s'enregistre auprès de l'OS)
import './apps/youtube.js';
import './apps/rts.js';
import './apps/rtp.js';
import './apps/news20.js';
import './apps/streaming.js';
import './apps/videos.js';
import './apps/media.js';
import './apps/music.js';
import './apps/photos.js';
import './apps/tv.js';
import './apps/radio.js';
import './apps/weather.js';
import './apps/clock.js';
import './apps/browser.js';
import './apps/games.js';
import './apps/files.js';
import './apps/settings.js';
import './apps/remote.js';
import './apps/cast.js';
import './apps/sysinfo.js';

// l'interface est vraiment dessinée (deux images affichées) : chablais-session
// relance le moteur web si ce signal n'arrive pas (page d'erreur, rendu bloqué)
function ready() {
  requestAnimationFrame(() => requestAnimationFrame(() => api.post('/api/shell/ready').catch(() => {})));
}

// Page chargée juste avant l'extinction : l'accueil attend, prêt, sous un écran sombre avec le logo.
// Au rallumage le serveur prévient ; l'horloge qui a sauté suffit aussi (message perdu), et la page
// demande chaque seconde : si elle a fini de se charger après le rallumage, elle a manqué les deux.
function waitWake() {
  let last = Date.now(), t, ask, woken = false;
  const wake = () => {
    if (woken) return;
    woken = true;
    clearInterval(t);
    clearInterval(ask);
    off();
    document.getElementById('boot').classList.add('done', 'now');
    history.replaceState(null, '', '/');
    bus.emit('os:wake');
    wakeUp();
  };
  const off = bus.on('ws:wake', wake);
  const since = Date.now();
  t = setInterval(() => {
    const now = Date.now();
    if (now - last > 5000 || now - since > 60000) wake();
    last = now;
  }, 250);
  const check = () => api.get('/api/system/rest').then((r) => { if (!r.resting) wake(); }).catch(() => {});
  ask = setInterval(check, 1000);
  check();
}

async function start() {
  installKeyboard();
  connect('shell');
  try {
    await boot();
  } catch (e) {
    console.error(e);
    setTimeout(start, 2000); // serveur pas encore prêt au démarrage de l'iMac
    return;
  }
  const params = new URLSearchParams(location.search);
  const app = params.get('app');
  // entrée « Installer » du menu de démarrage (chablais.install=1) ou ?install en dev :
  // l'installateur seul, sans charger l'accueil ni les contenus (YouTube, météo…)
  const { os: osRef } = await import('./core/os.js');
  if (osRef.state.install_mode || params.has('install')) {
    document.body.classList.add('install-mode');
    const { openInstaller } = await import('./installer.js');
    openInstaller({ fromBoot: true });
    setTimeout(() => document.getElementById('boot').classList.add('done'), 300);
    ready();
    return;
  }
  buildHome();
  if (params.has('repos')) {
    waitWake();
    // l'extinction attend ce signal : jamais plus d'une demi-seconde après la construction de la page
    setTimeout(() => api.post('/api/shell/ready').catch(() => {}), 500);
  } else {
    wakeUp();
    document.getElementById('boot').classList.add('done');
  }
  ready();
  if (app) {
    const { os } = await import('./core/os.js');
    setTimeout(() => os.launch(app), 100);
  }
}

start();
