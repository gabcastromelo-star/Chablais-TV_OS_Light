// Paramètres : réseau, son, affichage, personnalisation, lecture, région, système.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { api, bus } from '../core/api.js';
import { os } from '../core/os.js';
import { spinner, toast, modal, toggleRow, choose, confirm, openKeyboard, powerMenu, button, KEYBOARDS } from '../core/ui.js';
import { focus, focused } from '../core/nav.js';
import { WIDGETS, homeWidgets, homeApps } from '../home.js';

const WALLPAPERS = [['aurore', 'Aurore', 'Vert et orange, l\'original'], ['prairie', 'Prairie', 'Verts tendres et soleil'], ['agrume', 'Agrume', 'Orange vitaminé'], ['lac', 'Lac', 'Bleu-vert du Léman'], ['brume', 'Brume', 'Discret et lumineux']];
const EFFECTS = [['auto', 'Automatiques', 'Économie sur l\'iMac 2007, équilibrés sur une machine plus puissante — recommandé'], ['balanced', 'Équilibrés', 'Verre simulé, flou sur la barre et les dialogues'], ['eco', 'Économie', 'Aucun flou, animations minimales']];

// sous-titres du lecteur : valeur, libellé, précision
const SUBS = {
  auto: ['Affichage automatique', 'subtitles', [['auto', 'Selon la vidéo', 'RTS : affichés quand ils existent ; YouTube : à activer dans le lecteur'], ['off', 'Jamais', 'À activer dans le lecteur'],
    ['fr', 'Français'], ['en', 'English'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['es', 'Español']]],
  size: ['Taille', 'subtitles', [['small', 'Petite'], ['normal', 'Normale'], ['large', 'Grande'], ['xl', 'Très grande']]],
  color: ['Couleur', 'sparkle', [['white', 'Blanc'], ['yellow', 'Jaune']]],
  back: ['Fond', 'display', [['none', 'Aucun', 'Texte ombré, sans bande'], ['soft', 'Transparent'], ['solid', 'Noir']]],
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

// Mise à jour du système : vérification, confirmation, puis suivi. Le serveur redémarre en route :
// une requête sans réponse est normale, on continue d'interroger. Fermer la fenêtre n'arrête rien.
let updOpen = false;
async function updateSystem(redo = false) {
  if (updOpen) return;
  updOpen = true;
  try {
    let st = await api.get('/api/system/update').catch(() => ({}));
    if (st.state !== 'running') {
      toast('Recherche de mises à jour…', { ico: 'download' });
      const c = await api.get('/api/system/update/check');
      const full = redo || c.full;
      if (redo && c.error) { toast(c.error, { kind: 'warn' }); return; }
      const title = full ? `Mise à jour complète vers Chablais OS ${c.latest}` : c.available ? `Chablais OS ${c.latest} est disponible` : 'Mettre à jour le système ?';
      const now = full ? `${redo ? '' : 'Cette version change aussi le démarrage. '}L'image complète (environ 800 Mo) est téléchargée, puis l'ordinateur redémarre et l'installe tout seul, sans clé USB. La durée dépend de votre connexion.` : c.available ? `Version installée : ${c.current}. Les logiciels Debian seront aussi mis à jour.`
        : c.error ? `${c.error} : seuls les logiciels Debian seront mis à jour.`
          : `Chablais OS ${c.current} est à jour. Les logiciels Debian seront vérifiés et mis à jour.`;
      if (!await confirm(title, `${now} Vos réglages et vos fichiers sont conservés. ${full ? 'N\'éteignez pas l\'ordinateur avant de revoir l\'accueil.' : 'L\'ordinateur redémarre à la fin ; ne l\'éteignez pas.'}`, { ok: 'Mettre à jour' })) return;
      const r = await api.post('/api/system/update', { full });
      if (!r.ok) { toast(r.message, { kind: 'warn' }); return; }
    }
    await followUpdate();
  } catch (e) {
    toast('Mise à jour impossible : ' + e.message, { kind: 'warn' });
  } finally {
    updOpen = false;
  }
}

function followUpdate() {
  return new Promise((resolve) => {
    const title = h('h2', { text: 'Mise à jour du système' });
    const step = h('p.upd-step', { text: 'Préparation' });
    const fill = h('i');
    const bar = h('div.upd-bar', {}, fill);
    const note = h('p.muted', { text: 'N\'éteignez pas l\'ordinateur. Vous pouvez fermer cette fenêtre : la mise à jour continue, puis l\'ordinateur redémarre.' });
    let timer = null;
    const m = modal(h('div.upd', {}, title, step, bar, note, h('div.actions', {}, button('Fermer', { autofocus: true, onClick: () => m.close() }))),
      { onClose: () => { clearTimeout(timer); timer = -1; resolve(); } });
    const tick = async () => {
      const st = await api.get('/api/system/update').catch(() => null);
      if (timer === -1) return;
      if (st) {
        step.textContent = st.step || '';
        fill.style.width = (st.pct || 0) + '%';
        if (st.state === 'done' && st.full) {
          title.textContent = 'Prêt à installer';
          step.textContent = `Chablais OS ${st.version} est téléchargé.`;
          note.textContent = 'L\'ordinateur redémarre et s\'installe tout seul. Ne l\'éteignez pas avant de revoir l\'accueil.';
          return;
        }
        if (st.state === 'done') {
          const did = [st.version && `Chablais OS ${st.version} installé`, st.packages && `${st.packages} logiciel${st.packages > 1 ? 's' : ''} Debian mis à jour`].filter(Boolean);
          title.textContent = 'Système à jour';
          step.textContent = did.length ? did.join(', ') + '.' : 'Rien à installer : tout était déjà à jour.';
          note.textContent = did.length ? 'L\'ordinateur redémarre dans quelques secondes.' : '';
          return;
        }
        if (st.state === 'error' || st.state === 'idle') {
          title.textContent = 'Mise à jour interrompue';
          step.textContent = st.step || 'La mise à jour n\'a pas démarré';
          bar.remove();
          note.textContent = 'Vous pouvez réessayer plus tard.';
          return;
        }
      }
      timer = setTimeout(tick, 1000);
    };
    tick();
  });
}

os.register({
  id: 'settings', name: 'Paramètres', icon: 'settings', order: 13,
  tile: 'linear-gradient(140deg,#a7b6ad 0%,#7d8f85 50%,#56675e 100%)', shadow: 'rgba(70,90,80,.28)',
  create(ctx) {
    const sections = [
      ['network', 'Réseau', 'wifi'], ['sound', 'Son', 'volume'], ['display', 'Affichage et lecture', 'display'],
      ['look', 'Personnalisation', 'palette'], ['region', 'Région et clavier', 'globe'],
      ['home', 'Accueil', 'home'], ['system', 'Système', 'chip'],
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
            h('div.grow', {}, h('b', { text: st.connected ? st.connections.map((c) => c.name).join(', ') : 'Non connecté' }), h('div.muted', { text: st.connected ? `Adresse IP ${st.ip}${st.signal ? ' · signal ' + st.signal + ' %' : ''}` : 'Choisissez un réseau ci-dessous' }))),
          h('div.section', {}, 'Projection depuis le téléphone'),
          h('div.list', {},
            item('tv', 'Recopie de l\'écran AirPlay', os.config.airplay === false ? 'Désactivée'
              : `iPhone, iPad, Mac : Centre de contrôle › Recopie de l'écran › « ${os.config.device_name} »${os.state.airplay && !os.state.airplay.available ? ' (récepteur absent en mode développement)' : ''}`,
              h('div.toggle' + (os.config.airplay === false ? '' : '.on')),
              async () => { await save({ airplay: os.config.airplay === false }, os.config.airplay === false ? 'AirPlay activé' : 'AirPlay désactivé'); select('network'); }),
            item('phone', 'Envoyer photos, vidéos et liens', 'Tous les téléphones : télécommande › « Projeter sur la TV »', h('span')), ),
          h('div.section', {}, 'Réseaux Wi-Fi', button('', { ico: 'refresh', onClick: () => scan() })), list);
        const scan = async () => {
          list.replaceChildren(spinner());
          const nets = await api.get('/api/network/wifi').catch(() => []);
          if (!nets.length) {
            const { wifi } = await api.get('/api/network/status').catch(() => ({}));
            const [t, s] = {
              none: ['Pas de carte Wi-Fi reconnue', 'Branchez un câble Ethernet, ou une clé USB Wi-Fi'],
              firmware: ['Carte Wi-Fi à terminer d\'installer', 'Branchez un câble Ethernet et laissez la TV allumée quelques minutes, puis redémarrez'],
              off: ['Wi-Fi coupé', 'Vérifiez l\'interrupteur ou la touche avion de l\'ordinateur, puis actualisez'],
            }[wifi] || ['Aucun réseau trouvé', 'Vérifiez que la box est allumée, puis actualisez'];
            list.replaceChildren(item('wifiOff', t, s, null, () => scan()));
            return;
          }
          list.replaceChildren(...nets.map((n) => item(n.secure ? 'lock' : 'wifi', n.ssid, `${n.signal} %${n.secure ? ' · sécurisé' : ' · ouvert'}`,
            n.active ? h('span.badge.green', { text: 'Connecté' }) : null, () => connect(n))));
        };
        const connect = (n) => {
          const doIt = async (pw) => {
            toast(`Connexion à ${n.ssid}…`, { ico: 'wifi' });
            const r = await api.post('/api/network/connect', { ssid: n.ssid, password: pw });
            toast(r.ok ? r.message || 'Connecté' : 'Échec : ' + r.message, { kind: r.ok ? 'ok' : 'warn', ico: 'wifi' });
            if (r.ok) select('network');
          };
          if (!n.secure) return doIt(null);
          const input = h('input', { type: 'text' });
          openKeyboard(input, { label: `Mot de passe « ${n.ssid} »`, onSubmit: (v) => v && doIt(v) });
        };
        scan();
        return wrap;
      },
      async sound() {
        let a = await api.get('/api/system/audio');
        const v = a.volume;
        const meter = h('i', { style: { width: (v.muted ? 0 : v.level) + '%' } }), val = h('b.tabular', { text: v.muted ? 'Muet' : v.level + ' %' });
        const show = (r) => { meter.style.width = (r.muted ? 0 : r.level) + '%'; val.textContent = r.muted ? 'Muet' : r.level + ' %'; };
        const setV = async (body) => show(await api.post('/api/system/volume', body));
        const off = bus.on('ws:volume', (m) => (meter.isConnected ? show(m.volume) : off()));
        const col = h('div.col', {},
          h('div.set-card.glass', {}, h('div.lead', { html: icon('volume') }), h('div.grow.slider', {}, h('div.meter', {}, meter), val)),
          h('div.row', { 'data-group': '' }, button('Moins fort', { ico: 'minus', onClick: () => setV({ delta: -5 }) }), button('Plus fort', { ico: 'plus', onClick: () => setV({ delta: 5 }) }), button('Muet', { ico: 'mute', onClick: () => setV({ toggle_mute: true }) })));
        if (!a.available) return col;

        const set = async (body) => {
          const r = await api.post('/api/system/audio', body).catch((e) => ({ ok: false, message: e.message }));
          if (!r.ok) { toast(r.message, { kind: 'warn' }); return false; }
          a = r; show(r.volume);
          return true;
        };

        // sorties : une ligne par prise ou carte ; en changer remplace aussi l'équilibre et les haut-parleurs
        const outs = h('div.list', { 'data-group': '' });
        const drawOuts = () => outs.replaceChildren(...(a.outputs.length ? a.outputs.map((o) => item(o.current ? 'volume' : 'speaker', o.name, o.sub + (o.plugged ? '' : ' · non branché'),
          o.current ? h('span', { html: icon('check'), style: { display: 'contents' } }) : h('span'), async () => {
            if (o.current) return;
            const at = a.outputs.indexOf(o);
            if (await set({ output: o.id })) { toast('Sortie : ' + o.name, { ico: 'volume' }); drawOuts(); drawBalance(); drawSpeakers(); focus(outs.children[at]); }
          }, o.current ? '.aud-cur' : '')) : [h('p.muted', { text: 'Aucune sortie audio détectée.' })]));

        // équilibre : repère entre gauche et droite, au centre par défaut
        const dot = h('i'), bal = h('b.tabular');
        const balance = h('div.col', {},
          h('div.section', { text: 'Équilibre' }),
          h('div.set-card.glass', {}, h('span', { text: 'Gauche' }), h('div.aud-bal.grow', {}, dot), h('span', { text: 'Droite' }), bal),
          h('div.row', { 'data-group': '' },
            button('Vers la gauche', { ico: 'arrowLeft', onClick: () => move(-10) }),
            button('Centrer', { onClick: () => move(0) }),
            button('Vers la droite', { ico: 'arrowRight', onClick: () => move(10) })));
        const drawBalance = () => {
          balance.style.display = a.stereo ? '' : 'none';
          dot.style.left = (a.balance + 100) / 2 + '%';
          bal.textContent = a.balance ? `${Math.abs(a.balance)} % ${a.balance < 0 ? 'à gauche' : 'à droite'}` : 'Centré';
        };
        const move = async (d) => { if (await set({ balance: d ? Math.max(-100, Math.min(100, a.balance + d)) : 0 })) drawBalance(); };

        // haut-parleurs : un interrupteur par canal, et un son d'essai à gauche ou à droite
        const spk = h('div.list', { 'data-group': '' });
        const speakers = h('div.col', {}, h('div.section', { text: 'Haut-parleurs' }), spk,
          h('div.row.aud-test', { 'data-group': '' }, button('Tester à gauche', { ico: 'play', onClick: () => testTone(-1) }), button('Tester à droite', { ico: 'play', onClick: () => testTone(1) })));
        const drawSpeakers = () => {
          speakers.style.display = a.channels.length ? '' : 'none';
          speakers.querySelector('.aud-test').style.display = a.stereo ? '' : 'none';
          spk.replaceChildren(...a.channels.map((c, i) => item('speaker', c.name, c.on ? 'Activé' : 'Désactivé', h('div.toggle' + (c.on ? '.on' : '')), async () => {
            if (await set({ channel: c.id, on: !c.on })) { drawSpeakers(); focus(spk.children[i]); }
          })));
        };
        drawOuts(); drawBalance(); drawSpeakers();
        col.append(h('div.section', { text: 'Sortie' }), outs, balance, speakers);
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
        return h('div', {}, h('div.section', { text: 'Écran' }), h('div.list', {},
          item('display', 'Résolution', m.current || 'Inconnue', null, async () => {
            const pick = await choose('Résolution', m.modes.map((x) => ({ value: x, label: x.replace('x', ' × '), sub: x === '1920x1200' ? 'Native (iMac 24")' : x === '1680x1050' ? 'Native (iMac 20")' : '' })), { current: m.current });
            if (pick) { const r = await api.post('/api/display/mode', { mode: pick }); toast(r.message || 'Résolution modifiée'); select('display'); }
          }),
          item('sparkle', 'Effets visuels', EFFECTS.find((e) => e[0] === (os.config.effects || 'auto'))?.[1], null, async () => {
            const pick = await choose('Effets visuels', EFFECTS.map(([value, label, sub]) => ({ value, label, sub })), { current: os.config.effects || 'auto' });
            if (pick) { await save({ effects: pick }, 'Effets mis à jour'); select('display'); }
          }),
          item('moon', 'Économiseur d\'écran', os.config.screensaver_minutes ? `Après ${os.config.screensaver_minutes} min` : 'Désactivé', null, async () => {
            const pick = await choose('Économiseur d\'écran', [0, 5, 10, 20, 30, 60].map((n) => ({ value: n, label: n ? `Après ${n} minutes` : 'Jamais' })), { current: os.config.screensaver_minutes });
            if (pick != null) { await save({ screensaver_minutes: pick }); select('display'); }
          }),
          item('power', 'Extinction automatique', os.config.sleep_minutes ? `Après ${os.config.sleep_minutes >= 60 ? os.config.sleep_minutes / 60 + ' h' : os.config.sleep_minutes + ' min'} sans activité` : 'Désactivée', null, async () => {
            const pick = await choose('Extinction automatique', [0, 30, 60, 120, 240].map((n) => ({ value: n, label: n ? `Après ${n >= 60 ? n / 60 + ' h' : n + ' minutes'} sans activité` : 'Jamais', sub: n ? 'Sauf pendant une lecture. Rallumage par le bouton d\'alimentation.' : '' })), { current: os.config.sleep_minutes || 0 });
            if (pick != null) { await save({ sleep_minutes: pick }); select('display'); }
          }),
          toggleRow({ title: 'Bouton « Mise en veille »', sub: 'Dans le menu Alimentation : l\'ordinateur reste allumé au ralenti, ventilateurs arrêtés', ico: 'moon', value: os.config.suspend_button !== false, onChange: (v) => save({ suspend_button: v }) })),
          h('div.section', { text: 'Sous-titres' }),
          h('div.sub-preview', {}, h('span', { text: 'Voici un exemple de sous-titre' })), subs,
          h('div.section', { text: 'Lecture vidéo' }),
          h('div.list', {},
          item('hd', 'Qualité YouTube maximale', os.config.video_quality + 'p', null, async () => {
            const pick = await choose('Qualité maximale', [360, 480, 720, 1080, 1440].map((q) => ({ value: q, label: q + 'p', sub: q === 720 ? 'Recommandé pour le Core 2 Duo' : q === 1080 ? 'Peut saccader sur l\'iMac 2007 (souvent 60 images/s)' : q === 1440 ? 'VP9 seulement : trop lourd pour l\'iMac 2007, pour un ordinateur plus récent' : '' })), { current: os.config.video_quality });
            if (pick) { await save({ video_quality: pick }); select('display'); }
          }),
          item('external', 'Ouverture rapide de Netflix, Disney+…', os.config.browser_warm === false ? 'Désactivée : Google Chrome démarre à chaque ouverture'
            : 'Google Chrome reste prêt en arrière-plan (environ 150 Mo de mémoire)', h('div.toggle' + (os.config.browser_warm === false ? '' : '.on')),
            async () => { await save({ browser_warm: os.config.browser_warm === false }); select('display'); })),
          h('div.section', { text: 'TV, radio et recherche' }),
          h('div.list', {},
          item('tv', 'Liste de chaînes TV (M3U)', os.config.iptv_playlist || 'Aucune : ajoutez l\'adresse de votre liste', null, () => {
            const input = h('input', { value: os.config.iptv_playlist });
            openKeyboard(input, { label: 'Adresse de la liste M3U', onSubmit: async (v) => { await save({ iptv_playlist: v.trim() }, v.trim() ? 'Liste enregistrée' : 'Liste retirée'); select('display'); } });
          }),
          item('search', 'Recherche web du Navigateur', `${local ? 'Moteur intégré SearXNG' : 'Moteur intégré absent'} · ${key ? 'secours Tavily actif' : 'secours facultatif : clé gratuite de tavily.com'}`, null, async () => {
            if (key && !(await confirm('Remplacer la clé ?', 'La clé enregistrée sera remplacée par celle que vous saisissez.'))) return;
            openKeyboard(h('input'), { label: 'Clé Tavily', onSubmit: async (v) => {
              if (!v) return;
              const r = await api.post('/api/browser/key', { key: v }).catch((e) => ({ message: e.message }));
              toast(r.ok ? 'Clé enregistrée : la recherche web est active' : r.message, { ico: r.ok ? 'check' : 'info' });
              if (r.ok) select('display');
            } });
          }),
          item('radio', 'Pays des radios', os.config.radio_country, null, async () => {
            const pick = await choose('Pays des radios', [['FR', 'France'], ['CH', 'Suisse'], ['BE', 'Belgique'], ['CA', 'Canada'], ['PT', 'Portugal'], ['GB', 'Royaume-Uni'], ['US', 'États-Unis']].map(([value, label]) => ({ value, label })), { current: os.config.radio_country });
            if (pick) { await save({ radio_country: pick }); select('display'); }
          })));
      },
      look() {
        return h('div', {},
          h('div.section', { text: 'Fond d\'écran' }),
          h('div.grid.c5.wp-grid', {}, WALLPAPERS.map(([id, name, sub]) => h('button.wp-card.f.lift' + (os.config.wallpaper === id ? '.selected' : ''), { onclick: async () => { await save({ wallpaper: id }); select('look'); } },
            h('div.wp-prev', { dataset: { wp: id } }, h('i.a'), h('i.b')), h('div.t', { text: name }), h('div.s.muted', { text: sub })))),
          h('div.section', { text: 'Interface' }),
          h('div.list', {}, toggleRow({ title: 'Horloge 24 heures', ico: 'clock', value: os.config.clock_24h, onChange: (v) => save({ clock_24h: v }) }),
            toggleRow({ title: 'Navigation Apple Remote', sub: 'Dans les menus : + / − = ↑ ↓, ◀◀ ▶▶ = ← →, ▶‖ = OK, Menu = retour', ico: 'remote', value: os.config.apple_remote_nav ?? !os.state.dev, onChange: (v) => save({ apple_remote_nav: v }) })));
      },
      region() {
        const k = os.config.keyboard, name = KEYBOARDS[k.layout]?.[0];
        const pick = async (title, field, opts) => {
          const v = await choose(title, opts.map(([value, label, sub]) => ({ value, label, sub })), { current: k[field] });
          if (v) { await save({ keyboard: { [field]: v } }); select('region'); }
        };
        const label = (opts, v) => opts.find((o) => o[0] === v)?.[1];
        const auto = { qwertz: 'QWERTZ', azerty: 'AZERTY', qwerty: 'QWERTY' }[KEYBOARDS[k.layout]?.[1]];
        const screens = [['auto', 'Automatique', `Comme le clavier physique : ${auto}`], ['qwertz', 'QWERTZ', 'Suisse'], ['azerty', 'AZERTY', 'Français'], ['qwerty', 'QWERTY', 'International, avec ã et õ']];
        const repeats = [['fast', 'Rapide'], ['normal', 'Normale'], ['slow', 'Lente', 'Laisse plus de temps avant de répéter'], ['off', 'Désactivée', 'Une touche maintenue ne compte qu\'une fois']];
        return h('div', {},
          h('div.section', { text: 'Région et heure' }),
          h('div.list', {},
            item('globe', 'Ville (météo)', os.config.location.name, null, () => os.launch('weather')),
            item('world', 'Horloges du monde', (os.config.world_clocks || []).map((z) => z.split('/')[1].replace('_', ' ')).join(', '), null, async () => {
              const zones = ['Europe/Paris', 'Europe/Zurich', 'Europe/London', 'America/New_York', 'America/Montreal', 'America/Los_Angeles', 'Asia/Tokyo', 'Australia/Sydney', 'Africa/Dakar'];
              const pick = await choose('Ajouter / retirer une ville', zones.map((z) => ({ value: z, label: z.split('/')[1].replace('_', ' '), sub: os.config.world_clocks.includes(z) ? 'Affichée — choisir pour retirer' : 'Choisir pour ajouter' })));
              if (pick) {
                const list = os.config.world_clocks.includes(pick) ? os.config.world_clocks.filter((z) => z !== pick) : [...os.config.world_clocks, pick];
                await save({ world_clocks: list }); select('region');
              }
            }),
            item('user', 'Nom de l\'appareil', os.config.device_name, null, () => {
              const input = h('input', { value: os.config.device_name });
              openKeyboard(input, { label: 'Nom', onSubmit: async (v) => { if (v) { await save({ device_name: v }, 'Nom enregistré'); select('region'); } } });
            })),
          h('div.section', { text: 'Clavier physique' }),
          h('div.list', {},
            item('keyboard', 'Disposition', name, null, () => pick('Disposition du clavier', 'layout', Object.entries(KEYBOARDS).map(([id, [n]]) => [id, n]))),
            item('refresh', 'Répétition des touches', label(repeats, k.repeat), null, () => pick('Répétition des touches', 'repeat', repeats))),
          h('div.section', { text: 'Clavier à l\'écran' }),
          h('div.list', {},
            item('tv', 'Disposition à l\'écran', k.screen === 'auto' ? `Automatique (${auto})` : label(screens, k.screen), null, () => pick('Clavier à l\'écran', 'screen', screens)),
            item('check', 'Essayer', 'Tapez avec le clavier physique ou à l\'écran', null, () => openKeyboard(h('input'), { label: 'Essai' }))));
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
            a.id === 'settings' ? null : h('button.btn.f', { 'data-k': `ashow-${a.id}`, onclick: () => saveH({ hidden_apps: hidden ? off.filter((x) => x !== a.id) : [...off, a.id] }, `[data-k="ashow-${a.id}"]`) }, hidden ? 'Masqué' : 'Affiché'),
            h('button.btn.f.icon', { 'data-k': `aup-${a.id}`, disabled: i === 0 || null, html: icon('arrowUp'), title: 'Monter', onclick: () => saveH(move(-1), `[data-k="${i === 1 ? 'adn' : 'aup'}-${a.id}"]`) }),
            h('button.btn.f.icon', { 'data-k': `adn-${a.id}`, disabled: i === apps.length - 1 || null, html: icon('arrowDown'), title: 'Descendre', onclick: () => saveH(move(1), `[data-k="${i === apps.length - 2 ? 'aup' : 'adn'}-${a.id}"]`) }));
        });
        const wRows = list.map((w, i) => {
          const [, name, sub] = WIDGETS.find(([id]) => id === w.id);
          const upd = (patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
          const move = (d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; };
          return h('div.item.wg-set' + (w.show ? '' : '.off'), { 'data-group': '' },
            h('div.txt', {}, h('div.t', { text: name }), h('div.s', { text: sub })),
            h('button.btn.f', { 'data-k': `show-${w.id}`, onclick: () => saveW(upd({ show: !w.show }), `[data-k="show-${w.id}"]`) }, w.show ? 'Affiché' : 'Masqué'),
            h('button.btn.f', { 'data-k': `place-${w.id}`, onclick: () => saveW(upd({ place: w.place === 'bottom' ? 'top' : 'bottom' }), `[data-k="place-${w.id}"]`) }, w.place === 'bottom' ? 'Tout en bas' : 'En haut'),
            h('button.btn.f.icon', { 'data-k': `up-${w.id}`, disabled: i === 0 || null, html: icon('arrowUp'), title: 'Monter', onclick: () => saveW(move(-1), `[data-k="up-${w.id}"]`) }),
            h('button.btn.f.icon', { 'data-k': `dn-${w.id}`, disabled: i === list.length - 1 || null, html: icon('arrowDown'), title: 'Descendre', onclick: () => saveW(move(1), `[data-k="dn-${w.id}"]`) }));
        });
        return h('div', {},
          h('div.section', { text: 'Applications' }),
          h('p.muted', { text: 'L\'ordre de la liste est celui de l\'écran. Une application masquée n\'apparaît plus sur l\'accueil.' }),
          h('div.list', {}, aRows),
          h('div.row', {}, button('Ordre d\'origine', { ico: 'refresh', onClick: async () => {
            if (!await confirm('Remettre l\'ordre d\'origine ?', 'Votre rangement des applications sera perdu, et toutes seront affichées.')) return;
            await api.post('/api/config/reset', { section: 'hidden_apps' });
            os.config = await api.post('/api/config/reset', { section: 'favorite_apps' }); toast('Ordre d\'origine remis'); select('home');
          } })),
          h('div.section', { text: 'Widgets' }),
          h('p.muted', { text: '« En haut » : sous les applications. « Tout en bas » : à la fin de l\'accueil. L\'ordre de la liste est celui de l\'écran.' }),
          h('div.list', {}, wRows));
      },
      system() {
        return h('div.list', {},
          os.state.live ? item('download', 'Installer Chablais OS sur ce Mac', 'Vous êtes sur la clé USB : installez le système sur le disque interne', null, async () => (await import('../installer.js')).openInstaller()) : null,
          item('info', 'Infos système', 'Processeur, mémoire, température', null, () => os.launch('sysinfo')),
          os.state.live && !os.state.dev ? null : item('restart', 'Mettre à jour le système', 'Chablais OS et logiciels Debian', null, () => updateSystem()),
          // version bêta : essayer la mise à jour sans clé même quand tout est déjà à jour
          /-beta/.test(os.state.version) && (!os.state.live || os.state.dev) ? item('download', 'Refaire la mise à jour complète', 'Version bêta : télécharge et réinstalle cette version sans clé USB, réglages conservés', null, () => updateSystem(true)) : null,
          item('download', 'Mettre à jour le moteur YouTube', 'yt-dlp — à faire si les vidéos ne se lancent plus', null, async () => {
            toast('Mise à jour de yt-dlp…', { ico: 'download' });
            const r = await api.post('/api/system/update-ytdlp');
            toast(r.ok ? 'yt-dlp à jour' : 'Échec : ' + r.message, { kind: r.ok ? 'ok' : 'warn' });
          }),
          os.state.sleep_test?.available ? item('moon', 'Tester la mise en veille', 'À faire si l\'image est rouge au réveil : la TV cherche la bonne correction', null, async () => (await import('../sleeptest.js')).startSleepTest()) : null,
          item('restart', 'Réinitialiser la télécommande', 'Disposition et couleurs par défaut', null, async () => {
            if (await confirm('Réinitialiser ?', 'La personnalisation de la télécommande sera perdue.')) { await api.post('/api/config/reset', { section: 'remote' }); toast('Télécommande réinitialisée'); }
          }),
          item('restart', 'Réinitialiser la TV', 'Efface les réglages, l\'historique et les comptes connectés', null, async () => {
            if (!await confirm('Réinitialiser la TV ?', 'Vos réglages, votre historique, vos abonnements YouTube, les scores des jeux, les téléphones reliés et les comptes connectés (Netflix, Disney+…) seront effacés. Vos photos, musiques et vidéos restent, ainsi que le Wi-Fi. La TV redémarre ensuite.', { ok: 'Réinitialiser' })) return;
            const r = await api.post('/api/system/reset').catch((e) => ({ message: e.message }));
            if (!r.ok) toast('Réinitialisation impossible : ' + (r.message || 'erreur'), { kind: 'warn' });
          }),
          item('power', 'Alimentation', 'Éteindre, mettre en veille, redémarrer, éteindre l\'écran', null, powerMenu),
          h('div.set-card.glass', { style: { marginTop: '1rem' } }, h('div.lead', { html: icon('sparkle') }),
            h('div.grow', {}, h('b', { text: `Chablais OS ${os.state.version}` }), h('div.muted', { text: `${os.state.dev ? 'Mode développement · système simulé' : 'Debian 12 · ' + os.state.hostname} · télécommande ${os.state.remote_url}` }))));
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
