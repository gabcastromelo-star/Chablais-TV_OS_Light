// Téléphone : projection (AirPlay, photos, vidéos, liens) et télécommande (QR code
// d'appairage, personnalisation synchronisée en temps réel avec la page du téléphone).
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus, send } from '../core/api.js';
import { os } from '../core/os.js';
import { toggleRow, toast, button, tabs } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { pinBlock, castView, castBack } from './cast.js';
import { t } from '../core/i18n.js';

const SWATCHES = ['#2fb36b', '#ff8a3d', '#1d9152', '#3fb6a8', '#6a78e8', '#e04a2e', '#9a6bf0', '#18261e'];
const BUTTONS = [['home', t('Bouton Accueil'), 'home'], ['volume', t('Volume'), 'volume'], ['media', t('Lecture / pause / pistes'), 'play'], ['keyboard', t('Clavier texte'), 'keyboard'], ['apps', t('Raccourcis d\'apps'), 'grid'], ['power', t('Alimentation'), 'power'], ['numbers', t('Pavé numérique'), 'numbers']];

os.register({
  id: 'remote', name: t('Téléphone'), icon: 'phone', order: 1.95,
  tile: 'linear-gradient(140deg,#ffb070 0%,#ff8a3d 40%,#2fb36b 100%)', shadow: 'rgba(236,107,28,.28)',
  create(ctx) {
    const left = h('div.rc-pair.glass');
    const right = h('div.rc-custom');
    const remoteBox = h('div.rc-layout', {}, left, right);
    const holder = h('div');
    ctx.body.append(holder);
    let tab = 'cast';
    const cast = castView(() => { tab = 'remote'; tb.select('remote'); showTab(true); });
    const tb = tabs([{ id: 'cast', label: t('Projection'), icon: 'tv' }, { id: 'remote', label: t('Télécommande'), icon: 'remote' }], tab, (id) => { tab = id; showTab(); });
    ctx.slot.append(tb);
    function showTab(focusFirst) {
      if (tab !== 'cast') cast.hide();
      if (tab === 'cast') { ctx.setSub(t('Afficher votre téléphone sur la TV')); cast.show(holder, focusFirst); return; }
      ctx.setSub(t('Appairage et personnalisation'));
      holder.replaceChildren(remoteBox);
      renderPair(); renderCustom();
      if (focusFirst) { const f = remoteBox.querySelector('.f'); f && focus(f); }
    }
    let cfg = () => os.config.remote;

    const update = (patch) => {
      const merged = { ...cfg(), ...patch };
      os.config.remote = merged;
      send({ type: 'remote_config', config: patch });
      renderPreview();
    };

    function renderPair() {
      left.replaceChildren(
        h('div.badge.green', { text: os.state.remotes > 1 ? t('{n} téléphones connectés', { n: os.state.remotes }) : os.state.remotes ? t('{n} téléphone connecté', { n: os.state.remotes }) : t('Aucun téléphone connecté') }),
        h('h2', { text: t('Votre téléphone devient la télécommande') }),
        h('img.rc-qr', { src: '/api/qr.svg?ts=' + Date.now(), alt: 'QR code' }),
        h('div.rc-url', { text: os.state.remote_url }),
        pinBlock(renderPair),
        h('ol.rc-steps', {}, h('li', { text: t('Connectez le téléphone au même Wi-Fi que la TV.') }), h('li', { text: t('Scannez le QR code avec l\'appareil photo.') }), h('li', { text: t('Ajoutez la page à l\'écran d\'accueil pour un accès en un geste.') })),
        h('div.rc-preview-wrap', {}, h('div.rc-preview')));
      renderPreview();
    }

    function renderPreview() {
      const c = cfg();
      const p = left.querySelector('.rc-preview');
      if (!p) return;
      p.style.setProperty('--acc', c.accent);
      p.style.setProperty('--sec', c.secondary);
      p.className = 'rc-preview ' + (c.theme === 'dark' ? 'dark' : '');
      p.replaceChildren(
        c.layout === 'touchpad' ? h('div.pv-pad', {}, h('span', { text: t('Pavé tactile') })) : h('div.pv-dpad', {}, h('i.u'), h('i.l'), h('b'), h('i.r'), h('i.d')),
        h('div.pv-row', {}, c.buttons.home ? h('i.k', { html: icon('home') }) : null, h('i.k', { html: icon('back') }), c.buttons.media ? h('i.k.acc', { html: icon('play') }) : null),
        c.buttons.volume ? h('div.pv-row', {}, h('i.k', { html: icon('minus') }), h('i.k', { html: icon('volume') }), h('i.k', { html: icon('plus') })) : null,
        c.buttons.apps ? h('div.pv-apps', {}, (c.shortcuts || []).slice(0, 6).map((id) => { const a = os.app(id); return a ? h('i', { style: { background: a.tile }, html: icon(a.icon) }) : null; })) : null);
    }

    function renderCustom() {
      const c = cfg();
      const layoutCard = (id, title, sub, ico) => h('button.rc-opt.glass.f.lift' + (c.layout === id ? '.selected' : ''), { onclick: () => { update({ layout: id }); renderCustom(); toast(t('Disposition : {nom}', { nom: title }), { ico: 'phone' }); } },
        h('div.lead', { html: icon(ico) }), h('div', {}, h('b', { text: title }), h('div.muted', { text: sub })));
      const swatches = (key) => h('div.row.rc-sw', { 'data-group': '' }, SWATCHES.map((col) => h('button.swatch.f.scale' + (c[key] === col ? '.selected' : ''), { style: { background: col }, onclick: () => { update({ [key]: col }); renderCustom(); } })));
      right.replaceChildren(
        h('div.section', { text: t('Disposition') }),
        h('div.grid.c2', { style: { gridTemplateColumns: '1fr 1fr' }, 'data-group': '' }, layoutCard('dpad', t('Croix directionnelle'), t('Gros boutons ▲ ▼ ◀ ▶ et OK'), 'grid'), layoutCard('touchpad', t('Pavé tactile'), t('Glissez pour naviguer, touchez pour valider'), 'touch')),
        h('div.section', { text: t('Couleur principale') }), swatches('accent'),
        h('div.section', { text: t('Couleur secondaire') }), swatches('secondary'),
        h('div.section', { text: t('Boutons affichés') }),
        h('div.list', {},
          toggleRow({ title: t('Thème sombre'), sub: t('Pratique dans le noir'), ico: 'moon', value: c.theme === 'dark', onChange: (v) => update({ theme: v ? 'dark' : 'light' }) }),
          toggleRow({ title: t('Vibrations'), sub: t('Retour haptique à chaque appui'), ico: 'phone', value: c.haptics, onChange: (v) => update({ haptics: v }) }),
          ...BUTTONS.map(([k, label, ico]) => toggleRow({ title: label, ico, value: !!c.buttons[k], onChange: (v) => update({ buttons: { ...cfg().buttons, [k]: v } }) }))),
        h('div.section', {}, t('Raccourcis d\'apps'), h('small', { text: t('jusqu\'à 6') })),
        h('div.list', {}, os.apps().filter((a) => a.id !== 'remote').map((a) => toggleRow({ title: a.name, ico: a.icon, value: (c.shortcuts || []).includes(a.id), onChange: (v) => {
          let s = cfg().shortcuts || [];
          s = v ? [...s, a.id].slice(-6) : s.filter((x) => x !== a.id);
          update({ shortcuts: s });
        } }))),
        h('div.row', { style: { marginTop: '1.6rem' }, 'data-group': '' },
          button(t('Tester : vibrer les téléphones'), { ico: 'phone', onClick: () => { send({ type: 'buzz' }); toast(t('Signal envoyé aux téléphones'), { ico: 'phone' }); } }),
          button(t('Valeurs par défaut'), { ico: 'restart', onClick: async () => { const r = await api.post('/api/config/reset', { section: 'remote' }); os.config = r; renderCustom(); renderPreview(); toast(t('Télécommande réinitialisée')); } })));
    }

    bus.on('ws:remote_config', (m) => {
      os.config.remote = m.config;
      if (os.current === 'remote' && tab === 'remote') {
        const f = document.querySelector('.is-focused');
        const inRight = right.contains(f);
        const idx = inRight ? [...right.querySelectorAll('.f')].indexOf(f) : -1;
        renderCustom(); renderPreview();
        if (idx >= 0) { const n = right.querySelectorAll('.f')[idx]; n && focus(n); }
      }
    });
    bus.on('ws:remotes', () => os.current === 'remote' && tab === 'remote' && left.querySelector('.badge') && renderPair());
    showTab();
    return {
      onShow: () => showTab(),
      onHide: () => cast.hide(),
      // Retour : plein écran → cadre ; dans le cadre, Retour coupe la recopie (comme avant)
      onBack: () => {
        if (castBack()) return true;
        if (os.state.casting) { api.post('/api/cast/stop').catch(() => {}); return true; }
        return false;
      },
      onArgs: (a) => { if (a && (a.tab === 'cast' || a.tab === 'remote')) { tab = a.tab; tb.select(tab); showTab(true); } },
    };
  },
});
