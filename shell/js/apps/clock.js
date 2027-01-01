// Horloge : cadran, fuseaux, minuteur, chronomètre, réveil.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { bus } from '../core/api.js';
import { os } from '../core/os.js';
import { tabs, button, toast, confirm } from '../core/ui.js';
import { t, tx, locale } from '../core/i18n.js';

const CITIES = { 'Europe/Paris': 'Paris', 'Europe/Zurich': t('Genève'), 'Europe/London': t('Londres'), 'America/New_York': 'New York', 'America/Los_Angeles': 'Los Angeles', 'Asia/Tokyo': 'Tokyo', 'Australia/Sydney': 'Sydney', 'America/Montreal': t('Montréal'), 'Africa/Dakar': 'Dakar' };
const pad = (n) => String(n).padStart(2, '0');

let ctxAudio;
function beep(times = 6) {
  ctxAudio ||= new AudioContext();
  for (let i = 0; i < times; i++) {
    const o = ctxAudio.createOscillator(), g = ctxAudio.createGain();
    o.frequency.value = i % 2 ? 1046 : 880;
    o.connect(g); g.connect(ctxAudio.destination);
    const t = ctxAudio.currentTime + i * 0.35;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.start(t); o.stop(t + 0.32);
  }
}

// état global (le minuteur et le réveil tournent même app fermée)
const timer = { total: 300, left: 300, running: false, end: 0 };
const sw = { start: 0, acc: 0, running: false, laps: [] };
const alarm = JSON.parse(localStorage.getItem('alarm') || '{"h":7,"m":30,"on":false}');
setInterval(() => {
  if (timer.running) {
    timer.left = Math.max(0, Math.round((timer.end - Date.now()) / 1000));
    if (!timer.left) { timer.running = false; beep(8); toast(t('Minuteur terminé !'), { ico: 'timer', ms: 6000 }); }
  }
  const d = new Date();
  if (alarm.on && d.getHours() === alarm.h && d.getMinutes() === alarm.m && d.getSeconds() < 1) {
    beep(12);
    confirm(t('Réveil'), t('Il est {heure}.', { heure: `${pad(alarm.h)}:${pad(alarm.m)}` }), { ok: t('Arrêter'), cancel: t('OK') });
  }
  bus.emit('clock:sec');
}, 1000);

os.register({
  id: 'clock', name: t('Horloge'), icon: 'clock', order: 9,
  tile: 'linear-gradient(140deg,#8c9dff 0%,#6a78e8 50%,#4b56c4 100%)', shadow: 'rgba(75,86,196,.28)',
  create(ctx) {
    let mode = 'clock';
    const content = h('div');
    ctx.body.append(content);
    ctx.slot.append(tabs([{ id: 'clock', label: t('Horloge'), icon: 'clock' }, { id: 'timer', label: t('Minuteur'), icon: 'timer' }, { id: 'stopwatch', label: t('Chrono'), icon: 'stopwatch' }, { id: 'alarm', label: t('Réveil'), icon: 'alarm' }], mode, (m) => { mode = m; render(); }));
    let update = () => {};

    function analog() {
      const marks = Array.from({ length: 12 }, (_, i) => `<line x1="100" y1="14" x2="100" y2="${i % 3 ? 22 : 28}" transform="rotate(${i * 30} 100 100)" stroke="${i % 3 ? '#a9b6ae' : '#18261e'}" stroke-width="${i % 3 ? 2 : 4}" stroke-linecap="round"/>`).join('');
      const svg = h('div.analog.glass', { html: `<svg viewBox="0 0 200 200">${marks}<line class="hh" x1="100" y1="100" x2="100" y2="55" stroke="#18261e" stroke-width="7" stroke-linecap="round"/><line class="mm" x1="100" y1="100" x2="100" y2="34" stroke="#1d9152" stroke-width="5" stroke-linecap="round"/><line class="ss" x1="100" y1="112" x2="100" y2="26" stroke="#ff8a3d" stroke-width="2.4" stroke-linecap="round"/><circle cx="100" cy="100" r="5" fill="#ff8a3d"/></svg>` });
      return svg;
    }

    function render() {
      if (mode === 'clock') {
        const an = analog(), big = h('div.clock-big.tabular'), dt = h('div.clock-date');
        const zones = h('div.grid.c3.clock-zones', {}, (os.config.world_clocks || []).map((z) => h('div.item.f.flat.zone', { dataset: { tz: z } }, h('div.lead', { html: icon('world') }), h('div.txt', {}, h('div.t', { text: CITIES[z] || z.split('/')[1] }), h('div.s')), h('b.tabular.ztime'))));
        content.replaceChildren(h('div.clock-main', {}, an, h('div', {}, big, dt)), h('div.section', { text: t('Autour du monde') }), zones);
        update = () => {
          const d = new Date();
          an.querySelector('.hh').setAttribute('transform', `rotate(${(d.getHours() % 12) * 30 + d.getMinutes() / 2} 100 100)`);
          an.querySelector('.mm').setAttribute('transform', `rotate(${d.getMinutes() * 6 + d.getSeconds() / 10} 100 100)`);
          an.querySelector('.ss').setAttribute('transform', `rotate(${d.getSeconds() * 6} 100 100)`);
          big.textContent = d.toLocaleTimeString(locale);
          dt.textContent = d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          zones.querySelectorAll('.zone').forEach((z) => {
            const tz = z.dataset.tz;
            z.querySelector('.ztime').textContent = d.toLocaleTimeString(locale, { timeZone: tz, hour: '2-digit', minute: '2-digit' });
            z.querySelector('.s').textContent = d.toLocaleDateString(locale, { timeZone: tz, weekday: 'long' });
          });
        };
      } else if (mode === 'timer') {
        const ring = h('div.ring', { html: '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" stroke="rgba(24,38,30,.08)" stroke-width="8" fill="none"/><circle class="arc" cx="60" cy="60" r="52" stroke="url(#tg)" stroke-width="8" fill="none" stroke-linecap="round" transform="rotate(-90 60 60)" stroke-dasharray="326.7"/><defs><linearGradient id="tg"><stop offset="0" stop-color="#2fb36b"/><stop offset="1" stop-color="#ff8a3d"/></linearGradient></defs></svg>' }, h('div.ring-t.tabular'));
        const startBtn = h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => {
          if (timer.running) { timer.running = false; } else { if (!timer.left) timer.left = timer.total; timer.end = Date.now() + timer.left * 1000; timer.running = true; }
          update();
        } });
        const set = (s) => { timer.total = timer.left = s; timer.running = false; update(); };
        content.replaceChildren(h('div.timer-main', {}, ring, h('div.col', {},
          h('div.row', { 'data-group': '' }, button('', { ico: 'minus', onClick: () => set(Math.max(60, timer.total - 60)) }), startBtn, button('', { ico: 'plus', onClick: () => set(timer.total + 60) }), button(t('Réinitialiser'), { ico: 'restart', onClick: () => set(timer.total) })),
          h('div.row', { 'data-group': '', style: { flexWrap: 'wrap' } }, [1, 3, 5, 10, 15, 30, 60].map((m) => h('button.chip.f', { onclick: () => set(m * 60) }, m < 60 ? `${m} min` : '1 h'))),
          h('div.muted', { text: t('Le minuteur continue si vous quittez l\'application.') }))));
        update = () => {
          const l = timer.left;
          ring.querySelector('.ring-t').textContent = `${l >= 3600 ? Math.floor(l / 3600) + ':' : ''}${pad(Math.floor(l / 60) % 60)}:${pad(l % 60)}`;
          ring.querySelector('.arc').setAttribute('stroke-dashoffset', 326.7 * (1 - l / timer.total));
          startBtn.innerHTML = icon(timer.running ? 'pause' : 'play') + `<span>${timer.running ? tx('Pause') : tx('Démarrer')}</span>`;
        };
      } else if (mode === 'stopwatch') {
        const disp = h('div.sw-time.tabular'), laps = h('div.list.sw-laps');
        const go = h('button.btn.f.lg.primary', { 'data-autofocus': '', onclick: () => {
          if (sw.running) { sw.acc += Date.now() - sw.start; sw.running = false; } else { sw.start = Date.now(); sw.running = true; }
          update();
        } });
        content.replaceChildren(h('div.sw-main', {}, disp, h('div.row', { 'data-group': '' }, go,
          button(t('Tour'), { ico: 'plus', onClick: () => { if (sw.running) { sw.laps.unshift(elapsed()); update(); } } }),
          button(t('Remettre à zéro'), { ico: 'restart', onClick: () => { Object.assign(sw, { start: 0, acc: 0, running: false, laps: [] }); update(); } }))), laps);
        const elapsed = () => sw.acc + (sw.running ? Date.now() - sw.start : 0);
        const fmt = (ms) => `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)},${pad(Math.floor(ms / 10) % 100)}`;
        let raf;
        update = () => {
          disp.textContent = fmt(elapsed());
          go.innerHTML = icon(sw.running ? 'pause' : 'play') + `<span>${sw.running ? tx('Pause') : tx('Démarrer')}</span>`;
          laps.replaceChildren(...sw.laps.map((l, i) => h('div.item', {}, h('div.txt', {}, h('div.t', { text: t('Tour {n}', { n: sw.laps.length - i }) })), h('b.tabular', { text: fmt(l) }))));
          cancelAnimationFrame(raf);
          const loop = () => { disp.textContent = fmt(elapsed()); if (sw.running && mode === 'stopwatch') raf = requestAnimationFrame(loop); };
          if (sw.running) loop();
        };
      } else {
        const hv = h('div.al-num.tabular'), mv = h('div.al-num.tabular');
        const save = () => { localStorage.setItem('alarm', JSON.stringify(alarm)); update(); };
        const spin = (key, max, el) => h('div.al-col', { 'data-group': '' },
          h('button.btn.f.icon', { html: icon('arrowUp'), onclick: () => { alarm[key] = (alarm[key] + 1) % max; save(); } }), el,
          h('button.btn.f.icon', { html: icon('arrowDown'), onclick: () => { alarm[key] = (alarm[key] - 1 + max) % max; save(); } }));
        const tg = h('div.toggle');
        content.replaceChildren(h('div.alarm-main.glass', {}, spin('h', 24, hv), h('div.al-num', { text: ':' }), spin('m', 60, mv),
          h('button.item.f', { style: { width: '24rem' }, onclick: () => { alarm.on = !alarm.on; save(); toast(alarm.on ? t('Réveil réglé à {heure}', { heure: `${pad(alarm.h)}:${pad(alarm.m)}` }) : t('Réveil désactivé'), { ico: 'alarm' }); } },
            h('div.lead.orange', { html: icon('alarm') }), h('div.txt', {}, h('div.t', { text: t('Réveil') }), h('div.s', { text: t('Sonnerie douce') })), tg)));
        update = () => { hv.textContent = pad(alarm.h); mv.textContent = pad(alarm.m); tg.classList.toggle('on', alarm.on); };
      }
      update();
    }
    bus.on('clock:sec', () => { if (os.current === 'clock' && mode !== 'stopwatch') update(); });
    render();
    return {};
  },
});
