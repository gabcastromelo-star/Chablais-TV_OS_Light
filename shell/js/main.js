// Point d'entrée du shell Chablais OS.
import { api, connect } from './core/api.js';
import { installKeyboard } from './core/nav.js';
import { bus } from './core/api.js';
import { boot } from './core/os.js';
import { buildHome } from './home.js';
import { t } from './core/i18n.js';

// Applications (chaque module s'enregistre auprès de l'OS)
import './apps/youtube.js';
import './apps/rts.js';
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

async function start() {
  document.title = 'Chablais OS';
  const off = document.querySelector('#boot .off-msg');
  if (off) off.textContent = t('Extinction…');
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
  document.getElementById('boot').classList.add('done');
  ready();
  if (osRef.state.sleep_test?.pending) import('./sleeptest.js').then((m) => m.resumeSleepTest());
  // retour dans les réglages après un changement de langue
  const section = sessionStorage.getItem('reopen');
  if (section) { sessionStorage.removeItem('reopen'); setTimeout(() => osRef.launch('settings', { section }), 100); }
  if (app && !section) {
    const { os } = await import('./core/os.js');
    setTimeout(() => os.launch(app), 100);
  }
}

start();
