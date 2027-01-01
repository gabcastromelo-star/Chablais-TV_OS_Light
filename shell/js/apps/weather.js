// Météo (Open-Meteo) : conditions actuelles, heure par heure, 7 jours.
import { h } from '../core/dom.js';
import { icon, wicon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, empty, button, choose, openKeyboard, toast } from '../core/ui.js';
import { t, tr, locale } from '../core/i18n.js';

const day = (iso) => new Date(iso).toLocaleDateString(locale, { weekday: 'long' });
const hm = (iso) => iso ? iso.slice(11, 16) : '';

os.register({
  id: 'weather', name: t('Météo'), icon: 'sun', order: 8,
  tile: 'linear-gradient(140deg,#8fdcff 0%,#5bbcf0 45%,#2f95d6 100%)', shadow: 'rgba(47,149,214,.3)',
  create(ctx) {
    const content = h('div');
    ctx.body.append(content);
    const cityInput = h('input');
    ctx.slot.append(button(t('Changer de ville'), { ico: 'search', onClick: () => {
      cityInput.value = '';
      openKeyboard(cityInput, { label: t('Ville'), onSubmit: async (q) => {
        if (!q) return;
        const res = await api.get('/api/geocode', { q });
        if (!res.length) return toast(t('Ville introuvable'), { kind: 'warn' });
        const pick = await choose(t('Choisir la ville'), res.map((r, i) => ({ value: i, label: r.name, sub: [r.admin, r.country].filter(Boolean).join(', '), icon: 'globe' })));
        if (pick == null) return;
        const r = res[pick];
        await os.saveConfig({ location: { name: r.name, lat: r.lat, lon: r.lon, country: r.country } });
        content.replaceChildren(spinner());
        os.weather = await api.get('/api/weather');
        bus.emit('weather', os.weather);
      } });
    } }), button('', { ico: 'refresh', onClick: async () => { os.weather = await api.get('/api/weather'); bus.emit('weather', os.weather); } }));

    function render(w) {
      if (!w) { content.replaceChildren(spinner()); return; }
      const c = w.current, today = w.daily[0];
      ctx.setSub(`${w.location.name}${w.location.country ? ', ' + w.location.country : ''}${w.mock ? ' · ' + t('données de démonstration (hors ligne)') : ''}`);
      const tmin = Math.min(...w.daily.map((d) => d.min)), tmax = Math.max(...w.daily.map((d) => d.max));
      content.replaceChildren(
        h('div.wx-top', {},
          h('div.wx-now.glass' + (c.is_day ? '' : '.night'), {},
            h('div.wx-ico', { html: wicon(c.icon, !c.is_day) }),
            h('div', {}, h('div.wx-temp', { text: `${Math.round(c.temp)}°` }), h('div.wx-label', { text: tr(c.label) }),
              h('div.muted', { text: t('Ressenti {ressenti}° · Max {max}° Min {min}°', { ressenti: Math.round(c.feels), max: Math.round(today.max), min: Math.round(today.min) }) }))),
          h('div.wx-stats', {},
            stat('drop', t('Humidité'), `${c.humidity} %`), stat('wind', t('Vent'), `${Math.round(c.wind)} km/h`),
            stat('sunrise', t('Lever'), hm(today.sunrise)), stat('sunset', t('Coucher'), hm(today.sunset)),
            stat('sun', t('Indice UV'), today.uv != null ? Math.round(today.uv) : '—'), stat('drop', t('Pluie (jour)'), `${today.rain ?? 0} %`))),
        h('div.section', { text: t('Prochaines heures') }),
        h('div.hscroll.wx-hours', { 'data-group': '', style: { margin: '0 -4rem', padding: '1rem 4rem 1.6rem' } },
          w.hourly.map((x, i) => h('div.wx-hour.glass.f.flat', {}, h('div.muted', { text: i === 0 ? t('Maint.') : hm(x.time) }), h('div.wx-hi', { html: wicon(x.icon, +x.time.slice(11, 13) < 7 || +x.time.slice(11, 13) > 19) }), h('b', { text: `${Math.round(x.temp)}°` }), h('div.wx-rain', { text: x.rain ? `${x.rain} %` : '' })))),
        h('div.section', { text: t('7 jours') }),
        h('div.list.wx-days', {}, w.daily.map((d, i) => {
          const left = ((d.min - tmin) / (tmax - tmin || 1)) * 100, width = ((d.max - d.min) / (tmax - tmin || 1)) * 100;
          return h('div.item.f.flat', {}, h('div.wx-dname', { text: i === 0 ? t('Aujourd\'hui') : day(d.date) }), h('div.wx-di', { html: wicon(d.icon) }),
            h('div.wx-dlabel.muted', { text: tr(d.label) }), h('div.wx-rainb', { html: d.rain ? icon('drop') + `<span>${d.rain} %</span>` : '' }),
            h('b.wx-min', { text: `${Math.round(d.min)}°` }), h('div.wx-range', {}, h('i', { style: { left: left + '%', width: Math.max(width, 4) + '%' } })), h('b', { text: `${Math.round(d.max)}°` }));
        })));
    }
    const stat = (ico, label, val) => h('div.wx-stat.glass', {}, h('div.lead', { html: icon(ico) }), h('div', {}, h('div.muted', { text: label }), h('b', { text: String(val) })));
    bus.on('weather', render);
    render(os.weather);
    if (!os.weather) api.get('/api/weather').then((w) => { os.weather = w; bus.emit('weather', w); }).catch(() => content.replaceChildren(empty('wifiOff', t('Météo indisponible'))));
    return {};
  },
});
