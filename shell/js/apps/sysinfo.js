// Infos système : matériel, jauges en direct, historique CPU.
import { h, fmtBytes } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner } from '../core/ui.js';
import { t, tr } from '../core/i18n.js';

const fmtUptime = (s) => { const d = Math.floor(s / 86400), hh = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return `${d ? t('{n} j', { n: d }) + ' ' : ''}${hh} h ${String(m).padStart(2, '0')}`; };

os.register({
  id: 'sysinfo', name: t('Infos système'), icon: 'info', order: 15,
  tile: 'linear-gradient(140deg,#9ad46a 0%,#5fb84a 45%,#2f8a3a 100%)', shadow: 'rgba(47,138,58,.3)',
  create(ctx) {
    const content = h('div', {}, spinner());
    ctx.body.append(content);
    const hist = [];
    let timer;
    const gauge = (ico, label, cls = '') => {
      const v = h('b.tabular'), s = h('div.muted'), m = h('i');
      const el = h('div.si-gauge.glass.f.flat', {}, h('div.row', {}, h('div.lead', { html: icon(ico) }), h('div.grow', {}, h('div.muted', { text: label }), v)), h('div.meter' + cls, {}, m), s);
      el.set = (pct, val, sub) => { m.style.width = Math.min(100, pct) + '%'; v.textContent = val; s.textContent = sub || ''; };
      return el;
    };
    async function build() {
      const info = await api.get('/api/system/info');
      ctx.setSub(`${info.model} · ${info.hostname}`);
      const cpu = gauge('cpu', t('Processeur')), mem = gauge('memory', t('Mémoire')), tmp = gauge('thermo', t('Température'), '.orange'), dsk = gauge('disk', t('Stockage'));
      const canvas = h('canvas.si-chart', { width: 1200, height: 260 });
      const up = h('b');
      const { boot } = info.times || {};
      // compté depuis le menu de démarrage : ce que fait le Mac avant n'est pas mesurable
      const bootTxt = boot ? t('{n} s jusqu\'à l\'accueil', { n: boot.total ?? boot.system }) : null;
      const rows = [['chip', t('Processeur'), tr(info.cpu)], ['display', t('Carte graphique'), tr(info.gpu)], ['memory', t('Cœurs'), String(info.cores)], ['sparkle', t('Système'), info.os],
        ['settings', t('Noyau'), `${info.kernel} (${info.arch})`], ['power', t('Démarrage'), `EFI ${info.efi}`], ['wifi', t('Adresse IP'), info.ip],
        ['clock', t('Dernier démarrage'), bootTxt]];
      content.replaceChildren(
        h('div.grid.c4', { 'data-group': '' }, cpu, mem, tmp, dsk),
        h('div.si-split', {},
          h('div.glass.si-chart-card', {}, h('div.row', {}, h('b', { text: t('Charge du processeur') }), h('div.grow'), h('span.muted', {}, t('Allumé depuis') + ' ', up)), canvas),
          h('div.list', {}, rows.map(([ic, label, v]) => h('div.item.f.flat', {}, h('div.lead', { html: icon(ic) }), h('div.txt', {}, h('div.s', { text: label }), h('div.t', { text: v || '—' })))))));
      const g = canvas.getContext('2d');
      const tick = async () => {
        const s = await api.get('/api/system/stats').catch(() => null);
        if (!s) return;
        hist.push(s.cpu); if (hist.length > 60) hist.shift();
        cpu.set(s.cpu, `${Math.round(s.cpu)} %`, t('Charge {valeurs}', { valeurs: s.load.join(' · ') }));
        mem.set((s.mem_used / s.mem_total) * 100, fmtBytes(s.mem_used), t('sur {total}', { total: fmtBytes(s.mem_total) }));
        tmp.set(s.temp ? (s.temp / 100) * 100 : 0, s.temp ? `${Math.round(s.temp)} °C` : '—', s.temp > 80 ? t('Chaud !') : t('Normal'));
        dsk.set((s.disk_used / s.disk_total) * 100, fmtBytes(s.disk_used), t('sur {total}', { total: fmtBytes(s.disk_total) }));
        up.textContent = fmtUptime(s.uptime);
        const W = canvas.width, H = canvas.height;
        g.clearRect(0, 0, W, H);
        g.strokeStyle = 'rgba(24,38,30,.07)'; g.lineWidth = 1;
        for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (H / 4) * i); g.lineTo(W, (H / 4) * i); g.stroke(); }
        if (hist.length > 1) {
          // aligné à droite : la courbe défile, la mesure la plus récente au bord droit
          const pts = hist.map((v, i) => [W - ((hist.length - 1 - i) / 59) * W, H - (v / 100) * (H - 10) - 5]);
          const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, 'rgba(47,179,107,.35)'); grad.addColorStop(1, 'rgba(47,179,107,0)');
          g.beginPath(); g.moveTo(pts[0][0], H); pts.forEach((p) => g.lineTo(...p)); g.lineTo(pts[pts.length - 1][0], H); g.fillStyle = grad; g.fill();
          const lg = g.createLinearGradient(0, 0, W, 0); lg.addColorStop(0, '#2fb36b'); lg.addColorStop(1, '#ff8a3d');
          g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.strokeStyle = lg; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
        }
      };
      tick();
      timer = setInterval(() => os.current === 'sysinfo' && tick(), 2000);
    }
    build();
    return { onHide: () => {}, destroy: () => clearInterval(timer) };
  },
});
