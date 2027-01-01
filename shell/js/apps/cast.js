// Projection : tout ce qui permet d'afficher le contenu d'un téléphone sur la TV,
// réuni dans une seule app (recopie AirPlay, envoi de photos, vidéos et liens).
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { button, toast } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { rich, t } from '../core/i18n.js';

// code d'accès des téléphones (télécommande, projection) : affichage et réglages communs
export function pinBlock(onChange) {
  const locked = os.config.remote_lock !== false;
  return h('div.pin-block', {},
    locked ? h('div.pin-code', {}, h('small', { text: t('Code de la TV') }), h('b', { text: String(os.config.remote_pin || '----').split('').join(' ') }))
      : h('div.pin-code.off', {}, h('small', { text: t('Code de la TV') }), h('b', { text: t('Désactivé') })),
    h('div.row', { 'data-group': '' },
      locked ? button(t('Nouveau code'), { ico: 'restart', onClick: async () => {
        const cfg = await api.post('/api/pair/reset', {});
        os.applyConfig(cfg);
        toast(t('Nouveau code : les téléphones devront le saisir à nouveau'), { ico: 'lock' });
        onChange && onChange();
      } }) : null,
      button(locked ? t('Ne plus demander de code') : t('Demander un code'), { ico: 'lock', onClick: async () => {
        await os.saveConfig({ remote_lock: !locked });
        toast(locked ? t('Code désactivé : tout appareil du Wi-Fi peut se connecter') : t('Code activé'), { ico: 'lock' });
        onChange && onChange();
      } })));
}

// ---- recopie AirPlay : la fenêtre UxPlay (placée par le serveur) s'affiche dans le cadre
// de l'onglet Projection, ou en plein écran. Retour en plein écran = retour au cadre.
let stage = null;                 // cadre de l'onglet Projection quand il est affiché
let lastRect = '';

export async function castFullscreen() {
  os.state.castFull = true;
  lastRect = 'full';
  await api.post('/api/cast/layout', { full: true }).catch(() => {});
}

export function castPlace() {
  if (!os.state.casting || os.state.castFull) return;
  if (!stage || !stage.isConnected || !stage.offsetWidth) { castFullscreen(); return; }
  const r = stage.getBoundingClientRect();
  const k = window.devicePixelRatio || 1;
  const rect = { full: false, x: Math.round((r.left + window.screenX) * k), y: Math.round((r.top + window.screenY) * k),
    w: Math.round(r.width * k), h: Math.round(r.height * k) };
  const key = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  if (key === lastRect) return;
  lastRect = key;
  api.post('/api/cast/layout', rect).catch(() => {});
}

// Retour pendant une recopie : en plein écran on revient au cadre (true) ; sinon false
export function castBack() {
  if (!os.state.casting || !os.state.castFull) return false;
  os.state.castFull = false;
  lastRect = '';
  os.launch('remote', { tab: 'cast' });
  return true;
}

// la recopie commence : elle s'ouvre dans l'onglet Projection ; elle finit : on oublie le cadre
bus.on('ws:cast', (m) => {
  if (!m.airplay?.active) { os.state.castFull = false; lastRect = ''; }
});
window.addEventListener('resize', () => { lastRect = ''; castPlace(); });
bus.on('cast:back', () => castBack());

// onglet « Projection » de l'app Téléphone (remote.js)
export function castView(onRemoteTab) {
    const root = h('div.cs-layout');

    const step = (n, text) => h('li', {}, h('b.cs-n', { text: n }), h('span', {}, rich(text)));

    async function render() {
      const st = await api.get('/api/cast/status').catch(() => ({ airplay: os.state.airplay || {}, enabled: os.config.airplay !== false }));
      const ap = st.airplay || {};
      const name = ap.name || os.config.device_name || 'Chablais TV';
      const enabled = st.enabled !== false;
      const pinOn = os.config.remote_lock !== false;

      // ---- recopie en cours : l'écran du téléphone dans un cadre, avec ses commandes
      if (ap.active) {
        if (!root.isConnected) return;
        const had = root.contains(document.querySelector('.is-focused')) || wantFocus;
        wantFocus = false;
        stage = h('div.cs-stage', {}, h('div.cs-stage-wait', {}, h('span', { html: icon('phone') }), h('b', { text: t('Écran du téléphone') }),
          h('small', { text: ap.available === false ? t('Aperçu : la recopie s\'affiche ici sur la TV') : t('Connexion de la recopie…') })));
        root.replaceChildren(h('div.cs-live', {},
          stage,
          h('div.cs-live-bar.glass', {},
            h('div.lead', { html: icon('tv') }),
            h('div.grow', {}, h('b', { text: t('Recopie de l\'écran en cours') }),
              h('div.muted', { text: t('Plein écran : Retour revient ici · Arrêt : ce bouton ou le téléphone') })),
            h('div.row', { 'data-group': '' },
              button(t('Plein écran'), { ico: 'expand', cls: 'primary', onClick: () => castFullscreen() }),
              button(t('Arrêter la recopie'), { ico: 'close', onClick: async () => { await api.post('/api/cast/stop').catch(() => {}); toast(t('Recopie arrêtée'), { ico: 'tv' }); } })))));
        if (had) { const f = root.querySelector('.cs-live-bar .f'); f && focus(f); }
        lastRect = '';
        requestAnimationFrame(() => requestAnimationFrame(castPlace));
        return;
      }
      stage = null;

      // ---- état : en attente
      const status = h('div.cs-status.glass', {},
          h('div.lead', { html: icon(enabled && ap.available !== false ? 'wifi' : 'wifiOff') }),
          h('div.grow', {},
            h('b', { text: enabled ? t('Prête à recevoir · « {nom} »', { nom: name }) : t('Recopie AirPlay désactivée') }),
            h('div.muted', { text: os.state.remote_url ? t('Même Wi-Fi que la TV · {adresse}', { adresse: os.state.remote_url.replace(/^https?:\/\//, '').replace(/\/.*$/, '') }) : t('Le téléphone doit être sur le même Wi-Fi que la TV') })),
          h('span.badge' + (enabled ? '.green' : ''), { text: enabled ? t('En attente') : t('Désactivée') }));

      // ---- iPhone, iPad, Mac : recopie AirPlay
      const air = h('div.cs-card.glass', {},
        h('div.cs-head', {}, h('div.cs-ico.apple', { html: icon('tv') }), h('div', {}, h('h2', { text: t('Recopier l\'écran') }), h('div.muted', { text: t('iPhone, iPad et Mac') }))),
        enabled
          ? h('ol.cs-steps', {},
            step('1', t('Ouvrez le <b>Centre de contrôle</b> (glissez depuis le coin en haut à droite).')),
            step('2', t('Touchez <b>Recopie de l\'écran</b>.')),
            step('3', pinOn && ap.pin
              ? t('Choisissez <b>« {nom} »</b>, puis saisissez le <b>code qui s\'affiche sur la TV</b> : il est propre à chaque appareil et demandé une seule fois. L\'écran du téléphone apparaît sur la TV, avec le son.', { nom: name.replace(/[<>&]/g, '') })
              : t('Choisissez <b>« {nom} »</b>. L\'écran du téléphone apparaît sur la TV, avec le son.', { nom: name.replace(/[<>&]/g, '') })))
          : h('p.muted', { text: t('Activez la recopie pour que la TV apparaisse dans la liste de l\'iPhone.') }),
        h('div.row', { 'data-group': '' },
          // la liste des appareils autorisés n'est jamais affichée : on peut seulement l'effacer
          enabled && pinOn && ap.pin ? button(t('Oublier les appareils'), { ico: 'close', onClick: async () => {
            await api.post('/api/cast/forget', {});
            toast(t('Appareils oubliés : chacun recevra un nouveau code'), { ico: 'lock' });
          } }) : null,
          button(enabled ? t('Désactiver la recopie') : t('Activer la recopie'), { ico: enabled ? 'wifiOff' : 'wifi', cls: enabled ? '' : 'primary', onClick: async () => {
            await os.saveConfig({ airplay: !enabled });
            toast(enabled ? t('Recopie AirPlay désactivée') : t('Recopie AirPlay activée'), { ico: 'tv' });
            setTimeout(render, 600);
          } })),
        ap.available === false && enabled ? h('p.muted.cs-note', { text: t('Récepteur AirPlay absent (mode développement).') }) : null);

      // ---- tous les téléphones : envoyer photos, vidéos et liens
      const { url } = await api.get('/api/pair/url', { view: 'projeter' }).catch(() => ({ url: os.state.remote_url || '' }));
      const send = h('div.cs-card.glass', {},
        h('div.cs-head', {}, h('div.cs-ico', { html: icon('image') }), h('div', {}, h('h2', { text: t('Envoyer photos, vidéos et liens') }), h('div.muted', { text: t('Tous les téléphones : iPhone et Android') }))),
        h('div.cs-send', {},
          h('img.cs-qr', { src: '/api/qr.svg?data=' + encodeURIComponent(url) + '&ts=' + Date.now(), alt: 'QR code' }),
          h('ol.cs-steps', {},
            step('1', pinOn ? t('Scannez le QR code avec l\'appareil photo : le code de la TV est inclus.') : t('Scannez le QR code avec l\'appareil photo.')),
            step('2', t('Choisissez des <b>photos</b> ou une <b>vidéo</b>, ou collez un <b>lien</b> (YouTube, article…).')),
            step('3', t('Tout s\'affiche aussitôt sur la TV. Les fichiers restent dans <b>Photos › Téléphone</b>.')))),
        h('div.row', { 'data-group': '' },
          button(t('Photos reçues'), { ico: 'image', onClick: () => os.launch('photos') }),
          button(t('Télécommande'), { ico: 'remote', onClick: () => onRemoteTab && onRemoteTab() })));

      if (!root.isConnected) return;
      const had = root.contains(document.querySelector('.is-focused')) || wantFocus;
      wantFocus = false;
      root.replaceChildren(status, h('div.cs-grid', {}, air, send), h('div.cs-pin.glass', {},
        h('div.grow', {}, h('b', { text: t('Code d\'accès') }), h('div.muted', { text: t('Demandé aux téléphones pour la télécommande et l\'envoi de photos (il est inclus dans le QR code). Pour la recopie AirPlay, chaque iPhone, iPad ou Mac reçoit son propre code, affiché sur la TV. Chaque appareil ne saisit son code qu\'une fois.') })),
        pinBlock(render)));
      if (had) { const f = root.querySelector('.f'); f && focus(f); }
    }

    let wantFocus = false;
    let wasActive = false;
    bus.on('ws:cast', (m) => {
      const active = !!m.airplay?.active;
      // le placement (cadre / plein écran) ne change pas l'affichage : pas de rendu inutile
      if (root.isConnected && active !== wasActive) render();
      wasActive = active;
    });
    return {
      show(target, focusFirst) { target.replaceChildren(root); wantFocus = !!focusFirst; render(); },
      // onglet ou app quittés pendant la recopie : elle passe en plein écran au lieu de flotter
      hide() { if (os.state.casting && !os.state.castFull) castFullscreen(); },
      refresh: () => render(),
    };
}
