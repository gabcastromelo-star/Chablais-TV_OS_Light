// Paramètres : réseau, son, affichage, personnalisation, lecture, région, système.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, toast, modal, toggleRow, choose, confirm, openKeyboard, powerMenu, button, KEYBOARDS } from '../core/ui.js';
import { focus, focused } from '../core/nav.js';
import { WIDGETS, homeWidgets, homeApps } from '../home.js';
import { t, tr, LANGUAGES, chosen } from '../core/i18n.js';

const WALLPAPERS = [['aurore', t('Aurore'), t('Vert et orange, l\'original')], ['prairie', t('Prairie'), t('Verts tendres et soleil')], ['agrume', t('Agrume'), t('Orange vitaminé')], ['lac', t('Lac'), t('Bleu-vert du Léman')], ['brume', t('Brume'), t('Discret et lumineux')]];
const EFFECTS = [['auto', t('Automatiques'), t('Économie sur l\'iMac 2007, équilibrés sur une machine plus puissante — recommandé')], ['balanced', t('Équilibrés'), t('Verre simulé, flou sur la barre et les dialogues')], ['eco', t('Économie'), t('Aucun flou, animations minimales')]];

// sous-titres du lecteur : valeur, libellé, précision
const SUBS = {
  auto: [t('Affichage automatique'), 'subtitles', [['auto', t('Selon la vidéo'), t('RTS : affichés quand ils existent ; YouTube : à activer dans le lecteur')], ['off', t('Jamais'), t('À activer dans le lecteur')],
    ['fr', 'Français'], ['en', 'English'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['es', 'Español']]],
  size: [t('Taille'), 'subtitles', [['small', t('taille::Petite')], ['normal', t('taille::Normale')], ['large', t('taille::Grande')], ['xl', t('Très grande')]]],
  color: [t('Couleur'), 'sparkle', [['white', t('Blanc')], ['yellow', t('Jaune')]]],
  back: [t('fond::Fond'), 'display', [['none', t('fond::Aucun'), t('Texte ombré, sans bande')], ['soft', t('Transparent')], ['solid', t('Noir')]]],
};

function item(ico, title, sub, trail, onclick, cls = '') {
  return h('button.item.f' + cls, { onclick }, h('div.lead', { html: icon(ico) }),
    h('div.txt', {}, h('div.t', { text: title }), sub ? h('div.s', { text: sub }) : null),
    h('div.trail', {}, trail ?? h('span', { html: icon('arrowRight'), style: { display: 'contents' } })));
}

// son d'essai (deux notes) joué d'un seul côté
let toneCtx = null;
function testTone(pan) {
  toneCtx = toneCtx || new AudioContext();
  toneCtx.resume();
  const t0 = toneCtx.currentTime + 0.05;
  const p = new StereoPannerNode(toneCtx, { pan });
  p.connect(toneCtx.destination);
  [523, 784].forEach((f, i) => {
    const o = new OscillatorNode(toneCtx, { frequency: f }), g = new GainNode(toneCtx, { gain: 0 });
    const t = t0 + i * 0.28;
    g.gain.linearRampToValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.26);
    o.connect(g).connect(p); o.start(t); o.stop(t + 0.27);
  });
}

// Changement de langue : le serveur télécharge le fichier au besoin ; en cas d'échec, la langue actuelle
// reste. Sinon l'interface est rechargée et revient sur cette page.
async function changeLanguage(code) {
  toast(t('Téléchargement de la langue…'), { ico: 'download' });
  sessionStorage.setItem('reopen', 'region');
  const r = await api.post('/api/language', { lang: code }).catch((e) => ({ ok: false, message: e.message }));
  if (r.ok) { location.reload(); return; }
  sessionStorage.removeItem('reopen');
  toast(tr(r.message), { kind: 'warn', ms: 8000 });
}

// Mise à jour du système : vérification, confirmation, puis suivi. Le serveur redémarre en route :
// une requête sans réponse est normale, on continue d'interroger. Fermer la fenêtre n'arrête rien.
let updOpen = false;
async function updateSystem(redo = false) {
  if (updOpen) return;
  updOpen = true;
  try {
    let st = await api.get('/api/system/update').catch(() => ({}));
    if (st.state !== 'running') {
      toast(t('Recherche de mises à jour…'), { ico: 'download' });
      const c = await api.get('/api/system/update/check');
      const full = redo || c.full;
      if (redo && c.error) { toast(tr(c.error), { kind: 'warn' }); return; }
      const title = full ? t('Mise à jour complète vers Chablais OS {version}', { version: c.latest }) : c.available ? t('Chablais OS {version} est disponible', { version: c.latest }) : t('Mettre à jour le système ?');
      const full1 = t('L\'image complète (environ 800 Mo) est téléchargée, puis l\'ordinateur redémarre et l\'installe tout seul, sans clé USB. La durée dépend de votre connexion.');
      const now = full ? (redo ? full1 : t('Cette version change aussi le démarrage.') + ' ' + full1) : c.available ? t('Version installée : {version}. Les logiciels Debian seront aussi mis à jour.', { version: c.current })
        : c.error ? t('{erreur} : seuls les logiciels Debian seront mis à jour.', { erreur: tr(c.error) })
          : t('Chablais OS {version} est à jour. Les logiciels Debian seront vérifiés et mis à jour.', { version: c.current });
      if (!await confirm(title, `${now} ${t('Vos réglages et vos fichiers sont conservés.')} ${full ? t('N\'éteignez pas l\'ordinateur avant de revoir l\'accueil.') : t('L\'ordinateur redémarre à la fin ; ne l\'éteignez pas.')}`, { ok: t('Mettre à jour') })) return;
      const r = await api.post('/api/system/update', { full });
      if (!r.ok) { toast(tr(r.message), { kind: 'warn' }); return; }
    }
    await followUpdate();
  } catch (e) {
    toast(t('Mise à jour impossible : {message}', { message: tr(e.message) }), { kind: 'warn' });
  } finally {
    updOpen = false;
  }
}

function followUpdate() {
  return new Promise((resolve) => {
    const title = h('h2', { text: t('Mise à jour du système') });
    const step = h('p.upd-step', { text: t('Préparation') });
    const fill = h('i');
    const bar = h('div.upd-bar', {}, fill);
    const note = h('p.muted', { text: t('N\'éteignez pas l\'ordinateur. Vous pouvez fermer cette fenêtre : la mise à jour continue, puis l\'ordinateur redémarre.') });
    let timer = null;
    const m = modal(h('div.upd', {}, title, step, bar, note, h('div.actions', {}, button(t('Fermer'), { autofocus: true, onClick: () => m.close() }))),
      { onClose: () => { clearTimeout(timer); timer = -1; resolve(); } });
    const tick = async () => {
      const st = await api.get('/api/system/update').catch(() => null);
      if (timer === -1) return;
      if (st) {
        step.textContent = tr(st.step) || '';
        fill.style.width = (st.pct || 0) + '%';
        if (st.state === 'done' && st.full) {
          title.textContent = t('Prêt à installer');
          step.textContent = t('Chablais OS {version} est téléchargé.', { version: st.version });
          note.textContent = t('L\'ordinateur redémarre et s\'installe tout seul. Ne l\'éteignez pas avant de revoir l\'accueil.');
          return;
        }
        if (st.state === 'done') {
          const did = [st.version && t('Chablais OS {version} installé', { version: st.version }), st.packages && (st.packages > 1 ? t('{n} logiciels Debian mis à jour', { n: st.packages }) : t('{n} logiciel Debian mis à jour', { n: st.packages }))].filter(Boolean);
          title.textContent = t('Système à jour');
          step.textContent = did.length ? did.join(', ') + '.' : t('Rien à installer : tout était déjà à jour.');
          note.textContent = did.length ? t('L\'ordinateur redémarre dans quelques secondes.') : '';
          return;
        }
        if (st.state === 'error' || st.state === 'idle') {
          title.textContent = t('Mise à jour interrompue');
          step.textContent = tr(st.step) || t('La mise à jour n\'a pas démarré');
          bar.remove();
          note.textContent = t('Vous pouvez réessayer plus tard.');
          return;
        }
      }
      timer = setTimeout(tick, 1000);
    };
    tick();
  });
}

os.register({
  id: 'settings', name: t('Paramètres'), icon: 'settings', order: 13,
  tile: 'linear-gradient(140deg,#a7b6ad 0%,#7d8f85 50%,#56675e 100%)', shadow: 'rgba(70,90,80,.28)',
  create(ctx) {
    const sections = [
      ['network', t('Réseau'), 'wifi'], ['sound', t('Son'), 'volume'], ['display', t('Affichage et lecture'), 'display'],
      ['look', t('Personnalisation'), 'palette'], ['region', t('Région et clavier'), 'globe'],
      ['home', t('Accueil'), 'home'], ['system', t('Système'), 'chip'],
    ];
    let cur = 'network';
    const nav = h('div.set-nav.glass', { 'data-group': '' });
    const panel = h('div.set-panel');
    ctx.body.append(h('div.set-layout', {}, nav, panel));
    const renderNav = () => nav.replaceChildren(...sections.map(([id, label, ico]) => h('button.set-link.f' + (id === cur ? '.selected' : ''), { onclick: () => select(id, true) }, h('span', { html: icon(ico), style: { display: 'contents' } }), label)));
    let selTok = 0;
    const select = (id, moveFocus) => {
      // même page relue après un réglage : on garde l'affichage et la ligne choisie
      const row = id === cur && !moveFocus ? [...panel.querySelectorAll('.f')].indexOf(focused()) : -1;
      cur = id; renderNav();
      if (row < 0) panel.replaceChildren(spinner());
      const tok = ++selTok;           // une section plus lente (Réseau) ne doit pas écraser celle demandée ensuite
      Promise.resolve(builders[id]()).then((content) => {
        if (tok !== selTok) return;
        panel.replaceChildren(h('h2.set-title', { text: sections.find((s) => s[0] === id)[1] }), content);
        if (moveFocus || row >= 0) { const f = panel.querySelectorAll('.f')[Math.max(0, row)]; f && focus(f); }
      });
    };
    const save = (patch, msg) => os.saveConfig(patch).then(() => msg && toast(msg));

    const builders = {
      async network() {
        const st = await api.get('/api/network/status').catch(() => ({ connected: false, connections: [] }));
        const list = h('div.list', {}, spinner());
        const wrap = h('div.col', {},
          h('div.set-card.glass', {}, h('div.lead', { html: icon(st.connected ? 'wifi' : 'wifiOff') }),
            h('div.grow', {}, h('b', { text: st.connected ? st.connections.map((c) => tr(c.name)).join(', ') : t('Non connecté') }), h('div.muted', { text: st.connected ? t('Adresse IP {ip}', { ip: st.ip }) + (st.signal ? ' · ' + t('signal {n} %', { n: st.signal }) : '') : t('Choisissez un réseau ci-dessous') }))),
          h('div.section', {}, t('Projection depuis le téléphone')),
          h('div.list', {},
            item('tv', t('Recopie de l\'écran AirPlay'), os.config.airplay === false ? t('Désactivée')
              : t('iPhone, iPad, Mac : Centre de contrôle › Recopie de l\'écran › « {nom} »', { nom: os.config.device_name }) + (os.state.airplay && !os.state.airplay.available ? ' ' + t('(récepteur absent en mode développement)') : ''),
              h('div.toggle' + (os.config.airplay === false ? '' : '.on')),
              async () => { await save({ airplay: os.config.airplay === false }, os.config.airplay === false ? t('AirPlay activé') : t('AirPlay désactivé')); select('network'); }),
            item('phone', t('Envoyer photos, vidéos et liens'), t('Tous les téléphones : télécommande › « Projeter sur la TV »'), h('span')), ),
          h('div.section', {}, t('Réseaux Wi-Fi'), button('', { ico: 'refresh', onClick: () => scan() })), list);
        const scan = async () => {
          list.replaceChildren(spinner());
          const nets = await api.get('/api/network/wifi').catch(() => []);
          if (!nets.length) {
            const { wifi } = await api.get('/api/network/status').catch(() => ({}));
            const [title, why] = {
              none: [t('Pas de carte Wi-Fi reconnue'), t('Branchez un câble Ethernet, ou une clé USB Wi-Fi')],
              firmware: [t('Carte Wi-Fi à terminer d\'installer'), t('Branchez un câble Ethernet et laissez la TV allumée quelques minutes, puis redémarrez')],
              off: [t('Wi-Fi coupé'), t('Vérifiez l\'interrupteur ou la touche avion de l\'ordinateur, puis actualisez')],
            }[wifi] || [t('Aucun réseau trouvé'), t('Vérifiez que la box est allumée, puis actualisez')];
            list.replaceChildren(item('wifiOff', title, why, null, () => scan()));
            return;
          }
          list.replaceChildren(...nets.map((n) => item(n.secure ? 'lock' : 'wifi', n.ssid, `${n.signal} % · ${n.secure ? t('sécurisé') : t('ouvert')}`,
            n.active ? h('span.badge.green', { text: t('Connecté') }) : null, () => connect(n))));
        };
        const connect = (n) => {
          const doIt = async (pw) => {
            toast(t('Connexion à {nom}…', { nom: n.ssid }), { ico: 'wifi' });
            const r = await api.post('/api/network/connect', { ssid: n.ssid, password: pw });
            toast(r.ok ? tr(r.message) || t('Connecté') : t('Échec : {message}', { message: tr(r.message) }), { kind: r.ok ? 'ok' : 'warn', ico: 'wifi' });
            if (r.ok) select('network');
          };
          if (!n.secure) return doIt(null);
          const input = h('input', { type: 'text' });
          openKeyboard(input, { label: t('Mot de passe « {nom} »', { nom: n.ssid }), onSubmit: (v) => v && doIt(v) });
        };
        scan();
        return wrap;
      },
      async sound() {
        let a = await api.get('/api/system/audio');
        const v = a.volume;
        const meter = h('i', { style: { width: (v.muted ? 0 : v.level) + '%' } }), val = h('b.tabular', { text: v.muted ? t('Muet') : v.level + ' %' });
        const show = (r) => { meter.style.width = (r.muted ? 0 : r.level) + '%'; val.textContent = r.muted ? t('Muet') : r.level + ' %'; };
        const setV = async (body) => show(await api.post('/api/system/volume', body));
        const off = bus.on('ws:volume', (m) => (meter.isConnected ? show(m.volume) : off()));
        const col = h('div.col', {},
          h('div.set-card.glass', {}, h('div.lead', { html: icon('volume') }), h('div.grow.slider', {}, h('div.meter', {}, meter), val)),
          h('div.row', { 'data-group': '' }, button(t('Moins fort'), { ico: 'minus', onClick: () => setV({ delta: -5 }) }), button(t('Plus fort'), { ico: 'plus', onClick: () => setV({ delta: 5 }) }), button(t('Muet'), { ico: 'mute', onClick: () => setV({ toggle_mute: true }) })));
        if (!a.available) return col;

        const set = async (body) => {
          const r = await api.post('/api/system/audio', body).catch((e) => ({ ok: false, message: e.message }));
          if (!r.ok) { toast(tr(r.message), { kind: 'warn' }); return false; }
          a = r; show(r.volume);
          return true;
        };

        // sorties : une ligne par prise ou carte ; en changer remplace aussi l'équilibre et les haut-parleurs
        const outs = h('div.list', { 'data-group': '' });
        const drawOuts = () => outs.replaceChildren(...(a.outputs.length ? a.outputs.map((o) => item(o.current ? 'volume' : 'speaker', tr(o.name), tr(o.sub) + (o.plugged ? '' : ' · ' + t('non branché')),
          o.current ? h('span', { html: icon('check'), style: { display: 'contents' } }) : h('span'), async () => {
            if (o.current) return;
            const at = a.outputs.indexOf(o);
            if (await set({ output: o.id })) { toast(t('Sortie : {nom}', { nom: tr(o.name) }), { ico: 'volume' }); drawOuts(); drawBalance(); drawSpeakers(); focus(outs.children[at]); }
          }, o.current ? '.aud-cur' : '')) : [h('p.muted', { text: t('Aucune sortie audio détectée.') })]));

        // équilibre : repère entre gauche et droite, au centre par défaut
        const dot = h('i'), bal = h('b.tabular');
        const balance = h('div.col', {},
          h('div.section', { text: t('Équilibre') }),
          h('div.set-card.glass', {}, h('span', { text: t('Gauche') }), h('div.aud-bal.grow', {}, dot), h('span', { text: t('Droite') }), bal),
          h('div.row', { 'data-group': '' },
            button(t('Vers la gauche'), { ico: 'arrowLeft', onClick: () => move(-10) }),
            button(t('Centrer'), { onClick: () => move(0) }),
            button(t('Vers la droite'), { ico: 'arrowRight', onClick: () => move(10) })));
        const drawBalance = () => {
          balance.style.display = a.stereo ? '' : 'none';
          dot.style.left = (a.balance + 100) / 2 + '%';
          bal.textContent = !a.balance ? t('Centré') : a.balance < 0 ? t('{n} % à gauche', { n: Math.abs(a.balance) }) : t('{n} % à droite', { n: Math.abs(a.balance) });
        };
        const move = async (d) => { if (await set({ balance: d ? Math.max(-100, Math.min(100, a.balance + d)) : 0 })) drawBalance(); };

        // haut-parleurs : un interrupteur par canal, et un son d'essai à gauche ou à droite
        const spk = h('div.list', { 'data-group': '' });
        const speakers = h('div.col', {}, h('div.section', { text: t('Haut-parleurs') }), spk,
          h('div.row.aud-test', { 'data-group': '' }, button(t('Tester à gauche'), { ico: 'play', onClick: () => testTone(-1) }), button(t('Tester à droite'), { ico: 'play', onClick: () => testTone(1) })));
        const drawSpeakers = () => {
          speakers.style.display = a.channels.length ? '' : 'none';
          speakers.querySelector('.aud-test').style.display = a.stereo ? '' : 'none';
          spk.replaceChildren(...a.channels.map((c, i) => item('speaker', tr(c.name), c.on ? t('Activé') : t('Désactivé'), h('div.toggle' + (c.on ? '.on' : '')), async () => {
            if (await set({ channel: c.id, on: !c.on })) { drawSpeakers(); focus(spk.children[i]); }
          })));
        };
        drawOuts(); drawBalance(); drawSpeakers();
        col.append(h('div.section', { text: t('Sortie') }), outs, balance, speakers);
        return col;
      },
      async display() {
        const [m, { set: key, local }] = await Promise.all([api.get('/api/display/modes').catch(() => ({ modes: [], current: null })), api.get('/api/browser/key').catch(() => ({}))]);
        const subs = h('div.list', { 'data-group': '' });
        const drawSubs = () => subs.replaceChildren(...Object.entries(SUBS).map(([key, [title, ico, opts]], i) => {
          const cur = os.config.subtitles?.[key];
          return item(ico, title, opts.find((o) => o[0] === cur)?.[1], null, async () => {
            const pick = await choose(title, opts.map(([value, label, sub]) => ({ value, label, sub })), { current: cur });
            if (pick) { await save({ subtitles: { [key]: pick } }); drawSubs(); }
            focus(subs.children[i]);
          });
        }));
        drawSubs();
        return h('div', {}, h('div.section', { text: t('Écran') }), h('div.list', {},
          item('display', t('Résolution'), m.current || t('Inconnue'), null, async () => {
            const pick = await choose(t('Résolution'), m.modes.map((x) => ({ value: x, label: x.replace('x', ' × '), sub: x === '1920x1200' ? t('Native (iMac 24")') : x === '1680x1050' ? t('Native (iMac 20")') : '' })), { current: m.current });
            if (pick) { const r = await api.post('/api/display/mode', { mode: pick }); toast(tr(r.message) || t('Résolution modifiée')); select('display'); }
          }),
          item('sparkle', t('Effets visuels'), EFFECTS.find((e) => e[0] === (os.config.effects || 'auto'))?.[1], null, async () => {
            const pick = await choose(t('Effets visuels'), EFFECTS.map(([value, label, sub]) => ({ value, label, sub })), { current: os.config.effects || 'auto' });
            if (pick) { await save({ effects: pick }, t('Effets mis à jour')); select('display'); }
          }),
          item('moon', t('Économiseur d\'écran'), os.config.screensaver_minutes ? t('Après {n} min', { n: os.config.screensaver_minutes }) : t('Désactivé'), null, async () => {
            const pick = await choose(t('Économiseur d\'écran'), [0, 5, 10, 20, 30, 60].map((n) => ({ value: n, label: n ? t('Après {n} minutes', { n }) : t('Jamais') })), { current: os.config.screensaver_minutes });
            if (pick != null) { await save({ screensaver_minutes: pick }); select('display'); }
          }),
          item('power', t('Extinction automatique'), os.config.sleep_minutes ? t('Après {duree} sans activité', { duree: os.config.sleep_minutes >= 60 ? os.config.sleep_minutes / 60 + ' h' : os.config.sleep_minutes + ' min' }) : t('Désactivée'), null, async () => {
            const pick = await choose(t('Extinction automatique'), [0, 30, 60, 120, 240].map((n) => ({ value: n, label: n ? t('Après {duree} sans activité', { duree: n >= 60 ? n / 60 + ' h' : t('{n} minutes', { n }) }) : t('Jamais'), sub: n ? t('Sauf pendant une lecture. Rallumage par le bouton d\'alimentation.') : '' })), { current: os.config.sleep_minutes || 0 });
            if (pick != null) { await save({ sleep_minutes: pick }); select('display'); }
          }),
          toggleRow({ title: t('Bouton « Mise en veille »'), sub: t('Dans le menu Alimentation : l\'ordinateur reste allumé au ralenti, ventilateurs arrêtés'), ico: 'moon', value: os.config.suspend_button !== false, onChange: (v) => save({ suspend_button: v }) })),
          h('div.section', { text: t('Sous-titres') }),
          h('div.sub-preview', {}, h('span', { text: t('Voici un exemple de sous-titre') })), subs,
          h('div.section', { text: t('Lecture vidéo') }),
          h('div.list', {},
          item('hd', t('Qualité YouTube maximale'), os.config.video_quality + 'p', null, async () => {
            const pick = await choose(t('Qualité maximale'), [360, 480, 720, 1080, 1440].map((q) => ({ value: q, label: q + 'p', sub: q <= 480 ? t('Plus léger, si les vidéos saccadent') : q === 720 ? t('Recommandé pour le Core 2 Duo') : t('Pour un ordinateur plus récent que l\'iMac 2007') })), { current: os.config.video_quality });
            if (pick) { await save({ video_quality: pick }); select('display'); }
          }),
          item('external', t('Ouverture rapide de Netflix, Disney+…'), os.config.browser_warm === false ? t('Désactivée : Google Chrome démarre à chaque ouverture')
            : t('Google Chrome reste prêt en arrière-plan (environ 150 Mo de mémoire)'), h('div.toggle' + (os.config.browser_warm === false ? '' : '.on')),
            async () => { await save({ browser_warm: os.config.browser_warm === false }); select('display'); })),
          h('div.section', { text: t('TV, radio et recherche') }),
          h('div.list', {},
          item('tv', t('Liste de chaînes TV (M3U)'), os.config.iptv_playlist || t('Aucune : ajoutez l\'adresse de votre liste'), null, () => {
            const input = h('input', { value: os.config.iptv_playlist });
            openKeyboard(input, { label: t('Adresse de la liste M3U'), onSubmit: async (v) => { await save({ iptv_playlist: v.trim() }, v.trim() ? t('Liste enregistrée') : t('Liste retirée')); select('display'); } });
          }),
          item('search', t('Recherche web du Navigateur'), `${local ? t('Moteur intégré SearXNG') : t('Moteur intégré absent')} · ${key ? t('secours Tavily actif') : t('secours facultatif : clé gratuite de tavily.com')}`, null, async () => {
            if (key && !(await confirm(t('Remplacer la clé ?'), t('La clé enregistrée sera remplacée par celle que vous saisissez.')))) return;
            openKeyboard(h('input'), { label: t('Clé Tavily'), onSubmit: async (v) => {
              if (!v) return;
              const r = await api.post('/api/browser/key', { key: v }).catch((e) => ({ message: e.message }));
              toast(r.ok ? t('Clé enregistrée : la recherche web est active') : tr(r.message), { ico: r.ok ? 'check' : 'info' });
              if (r.ok) select('display');
            } });
          }),
          item('radio', t('Pays des radios'), os.config.radio_country, null, async () => {
            const pick = await choose(t('Pays des radios'), [['FR', t('France')], ['CH', t('Suisse')], ['BE', t('Belgique')], ['CA', t('Canada')], ['PT', t('Portugal')], ['GB', t('Royaume-Uni')], ['US', t('États-Unis')]].map(([value, label]) => ({ value, label })), { current: os.config.radio_country });
            if (pick) { await save({ radio_country: pick }); select('display'); }
          })));
      },
      look() {
        return h('div', {},
          h('div.section', { text: t('Fond d\'écran') }),
          h('div.grid.c5.wp-grid', {}, WALLPAPERS.map(([id, name, sub]) => h('button.wp-card.f.lift' + (os.config.wallpaper === id ? '.selected' : ''), { onclick: async () => { await save({ wallpaper: id }); select('look'); } },
            h('div.wp-prev', { dataset: { wp: id } }, h('i.a'), h('i.b')), h('div.t', { text: name }), h('div.s.muted', { text: sub })))),
          h('div.section', { text: t('Interface') }),
          h('div.list', {}, toggleRow({ title: t('Horloge 24 heures'), ico: 'clock', value: os.config.clock_24h, onChange: (v) => save({ clock_24h: v }) }),
            toggleRow({ title: t('Navigation Apple Remote'), sub: t('Dans les menus : + / − = ↑ ↓, ◀◀ ▶▶ = ← →, ▶‖ = OK, Menu = retour'), ico: 'remote', value: os.config.apple_remote_nav ?? !os.state.dev, onChange: (v) => save({ apple_remote_nav: v }) })));
      },
      region() {
        const k = os.config.keyboard, name = KEYBOARDS[k.layout]?.[0];
        const pick = async (title, field, opts) => {
          const v = await choose(title, opts.map(([value, label, sub]) => ({ value, label, sub })), { current: k[field] });
          if (v) { await save({ keyboard: { [field]: v } }); select('region'); }
        };
        const label = (opts, v) => opts.find((o) => o[0] === v)?.[1];
        const auto = { qwertz: 'QWERTZ', azerty: 'AZERTY', qwerty: 'QWERTY' }[KEYBOARDS[k.layout]?.[1]];
        const screens = [['auto', t('Automatique'), t('Comme le clavier physique : {disposition}', { disposition: auto })], ['qwertz', 'QWERTZ', t('Suisse')], ['azerty', 'AZERTY', t('Français')], ['qwerty', 'QWERTY', t('International, avec ã et õ')]];
        const repeats = [['fast', t('Rapide')], ['normal', t('Normale')], ['slow', t('Lente'), t('Laisse plus de temps avant de répéter')], ['off', t('Désactivée'), t('Une touche maintenue ne compte qu\'une fois')]];
        return h('div', {},
          h('div.section', { text: t('Région et heure') }),
          h('div.list', {},
            item('globe', t('Langue'), LANGUAGES.find(([code]) => code === chosen)?.[1], null, async () => {
              const pick = await choose(t('Langue'), LANGUAGES.map(([value, label]) => ({ value, label })), { current: chosen });
              if (pick && pick !== chosen) await changeLanguage(pick);
            }),
            item('globe', t('Ville (météo)'), os.config.location.name, null, () => os.launch('weather')),
            item('world', t('Horloges du monde'), (os.config.world_clocks || []).map((z) => z.split('/')[1].replace('_', ' ')).join(', '), null, async () => {
              const zones = ['Europe/Paris', 'Europe/Zurich', 'Europe/London', 'America/New_York', 'America/Montreal', 'America/Los_Angeles', 'Asia/Tokyo', 'Australia/Sydney', 'Africa/Dakar'];
              const pick = await choose(t('Ajouter / retirer une ville'), zones.map((z) => ({ value: z, label: z.split('/')[1].replace('_', ' '), sub: os.config.world_clocks.includes(z) ? t('Affichée — choisir pour retirer') : t('Choisir pour ajouter') })));
              if (pick) {
                const list = os.config.world_clocks.includes(pick) ? os.config.world_clocks.filter((z) => z !== pick) : [...os.config.world_clocks, pick];
                await save({ world_clocks: list }); select('region');
              }
            }),
            item('user', t('Nom de l\'appareil'), os.config.device_name, null, () => {
              const input = h('input', { value: os.config.device_name });
              openKeyboard(input, { label: t('Nom'), onSubmit: async (v) => { if (v) { await save({ device_name: v }, t('Nom enregistré')); select('region'); } } });
            })),
          h('div.section', { text: t('Clavier physique') }),
          h('div.list', {},
            item('keyboard', t('Disposition'), name, null, () => pick(t('Disposition du clavier'), 'layout', Object.entries(KEYBOARDS).map(([id, [n]]) => [id, n]))),
            item('refresh', t('Répétition des touches'), label(repeats, k.repeat), null, () => pick(t('Répétition des touches'), 'repeat', repeats))),
          h('div.section', { text: t('Clavier à l\'écran') }),
          h('div.list', {},
            item('tv', t('Disposition à l\'écran'), k.screen === 'auto' ? t('Automatique ({disposition})', { disposition: auto }) : label(screens, k.screen), null, () => pick(t('Clavier à l\'écran'), 'screen', screens)),
            item('check', t('Essayer'), t('Tapez avec le clavier physique ou à l\'écran'), null, () => openKeyboard(h('input'), { label: t('Essai') }))));
      },
      home() {
        // applications et widgets : même liste (afficher/masquer, monter, descendre) ; les widgets ont en plus
        // leur position (en haut ou tout en bas)
        const list = homeWidgets(os.config);
        const saveH = async (patch, refocus) => { await save(patch); await select('home'); requestAnimationFrame(() => { const f = panel.querySelector(refocus); f && focus(f); }); };
        const saveW = (next, refocus) => saveH({ home_widgets: next }, refocus);
        const apps = homeApps(true).map((a) => ({ id: a.id, name: a.name }));
        const off = os.config.hidden_apps || [];
        const aRows = apps.map((a, i) => {
          const hidden = off.includes(a.id);
          const move = (d) => { const n = apps.map((x) => x.id); [n[i], n[i + d]] = [n[i + d], n[i]]; return { favorite_apps: n }; };
          return h('div.item.wg-set' + (hidden ? '.off' : ''), { 'data-group': '' },
            h('div.txt', {}, h('div.t', { text: a.name })),
            // Paramètres reste toujours affiché : sans lui, on ne pourrait plus rien remettre
            a.id === 'settings' ? null : h('button.btn.f', { 'data-k': `ashow-${a.id}`, onclick: () => saveH({ hidden_apps: hidden ? off.filter((x) => x !== a.id) : [...off, a.id] }, `[data-k="ashow-${a.id}"]`) }, hidden ? t('Masqué') : t('Affiché')),
            h('button.btn.f.icon', { 'data-k': `aup-${a.id}`, disabled: i === 0 || null, html: icon('arrowUp'), title: t('Monter'), onclick: () => saveH(move(-1), `[data-k="${i === 1 ? 'adn' : 'aup'}-${a.id}"]`) }),
            h('button.btn.f.icon', { 'data-k': `adn-${a.id}`, disabled: i === apps.length - 1 || null, html: icon('arrowDown'), title: t('Descendre'), onclick: () => saveH(move(1), `[data-k="${i === apps.length - 2 ? 'aup' : 'adn'}-${a.id}"]`) }));
        });
        const wRows = list.map((w, i) => {
          const [, name, sub] = WIDGETS.find(([id]) => id === w.id);
          const upd = (patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
          const move = (d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; };
          return h('div.item.wg-set' + (w.show ? '' : '.off'), { 'data-group': '' },
            h('div.txt', {}, h('div.t', { text: name }), h('div.s', { text: sub })),
            h('button.btn.f', { 'data-k': `show-${w.id}`, onclick: () => saveW(upd({ show: !w.show }), `[data-k="show-${w.id}"]`) }, w.show ? t('Affiché') : t('Masqué')),
            h('button.btn.f', { 'data-k': `place-${w.id}`, onclick: () => saveW(upd({ place: w.place === 'bottom' ? 'top' : 'bottom' }), `[data-k="place-${w.id}"]`) }, w.place === 'bottom' ? t('Tout en bas') : t('En haut')),
            h('button.btn.f.icon', { 'data-k': `up-${w.id}`, disabled: i === 0 || null, html: icon('arrowUp'), title: t('Monter'), onclick: () => saveW(move(-1), `[data-k="up-${w.id}"]`) }),
            h('button.btn.f.icon', { 'data-k': `dn-${w.id}`, disabled: i === list.length - 1 || null, html: icon('arrowDown'), title: t('Descendre'), onclick: () => saveW(move(1), `[data-k="dn-${w.id}"]`) }));
        });
        return h('div', {},
          h('div.section', { text: t('Applications') }),
          h('p.muted', { text: t('L\'ordre de la liste est celui de l\'écran. Une application masquée n\'apparaît plus sur l\'accueil.') }),
          h('div.list', {}, aRows),
          h('div.row', {}, button(t('Ordre d\'origine'), { ico: 'refresh', onClick: async () => {
            if (!await confirm(t('Remettre l\'ordre d\'origine ?'), t('Votre rangement des applications sera perdu, et toutes seront affichées.'))) return;
            await api.post('/api/config/reset', { section: 'hidden_apps' });
            os.config = await api.post('/api/config/reset', { section: 'favorite_apps' }); toast(t('Ordre d\'origine remis')); select('home');
          } })),
          h('div.section', { text: t('Widgets') }),
          h('p.muted', { text: t('« En haut » : sous les applications. « Tout en bas » : à la fin de l\'accueil. L\'ordre de la liste est celui de l\'écran.') }),
          h('div.list', {}, wRows));
      },
      system() {
        return h('div.list', {},
          os.state.live ? item('download', t('Installer Chablais OS sur ce Mac'), t('Vous êtes sur la clé USB : installez le système sur le disque interne'), null, async () => (await import('../installer.js')).openInstaller()) : null,
          item('info', t('Infos système'), t('Processeur, mémoire, température'), null, () => os.launch('sysinfo')),
          os.state.live && !os.state.dev ? null : item('restart', t('Mettre à jour le système'), t('Chablais OS et logiciels Debian'), null, () => updateSystem()),
          // version bêta : essayer la mise à jour sans clé même quand tout est déjà à jour
          /-beta/.test(os.state.version) && (!os.state.live || os.state.dev) ? item('download', t('Refaire la mise à jour complète'), t('Version bêta : télécharge et réinstalle cette version sans clé USB, réglages conservés'), null, () => updateSystem(true)) : null,
          item('info', t('YouTube et vos données'), t('Ce qui est envoyé à Google, et retrait de votre accord'), null, async () => (await import('./youtube.js')).privacyPage({ review: true })),
          os.state.sleep_test?.available ? item('moon', t('Tester la mise en veille'), t('À faire si l\'image est rouge au réveil : la TV cherche la bonne correction'), null, async () => (await import('../sleeptest.js')).startSleepTest()) : null,
          item('restart', t('Réinitialiser la télécommande'), t('Disposition et couleurs par défaut'), null, async () => {
            if (await confirm(t('Réinitialiser ?'), t('La personnalisation de la télécommande sera perdue.'))) { await api.post('/api/config/reset', { section: 'remote' }); toast(t('Télécommande réinitialisée')); }
          }),
          item('restart', t('Réinitialiser la TV'), t('Efface les réglages, l\'historique et les comptes connectés'), null, async () => {
            if (!await confirm(t('Réinitialiser la TV ?'), t('Vos réglages, votre historique, vos abonnements YouTube, les scores des jeux, les téléphones reliés et les comptes connectés (Netflix, Disney+…) seront effacés. Vos photos, musiques et vidéos restent, ainsi que le Wi-Fi. La TV redémarre ensuite.'), { ok: t('Réinitialiser') })) return;
            const r = await api.post('/api/system/reset').catch((e) => ({ message: e.message }));
            if (!r.ok) toast(t('Réinitialisation impossible : {message}', { message: tr(r.message) || t('erreur') }), { kind: 'warn' });
          }),
          item('power', t('Alimentation'), t('Éteindre, mettre en veille, redémarrer, éteindre l\'écran'), null, powerMenu),
          h('div.set-card.glass', { style: { marginTop: '1rem' } }, h('div.lead', { html: icon('sparkle') }),
            h('div.grow', {}, h('b', { text: `Chablais OS ${os.state.version}` }), h('div.muted', { text: `${os.state.dev ? t('Mode développement · système simulé') : 'Debian 12 · ' + os.state.hostname} · ${t('télécommande {adresse}', { adresse: os.state.remote_url })}` }))));
      },
    };
    renderNav();
    select(cur, false);
    bus.on('config', () => { if (os.current !== 'settings') return; });
    return {
      // Retour / Échap : quitter d'abord la sous-page (bibliothèque de photos…), puis l'app
      onBack: () => ctx.pop(),
      onArgs: (a) => { if (a && a.section && builders[a.section]) { ctx.reset(); select(a.section, true); } },
    };
  },
});
