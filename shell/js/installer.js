// Assistant d'installation de Chablais OS : plein écran, piloté à la télécommande.
// Bienvenue/langue → Wi-Fi → nom de la TV → disque → options → confirmation →
// progression en direct → terminé. Le serveur exécute chablais-install.
import { h, fmtBytes as frBytes } from './core/dom.js';
import { icon, LOGO } from './core/icons.js';
import { api, bus } from './core/api.js';
import { pushLayer, popLayer, focus } from './core/nav.js';
import { toast, confirm, openKeyboard, spinner } from './core/ui.js';
import { os } from './core/os.js';
import { t, ts, setLang, addTexts } from './core/i18n.js';
import TEXTS from './installer.texts.js';

addTexts(TEXTS);

const LANGS = [['fr', 'Français', 'Suisse romande'], ['pt', 'Português', 'Portugal'], ['en', 'English', 'International'],
  ['de', 'Deutsch', 'Schweiz'], ['it', 'Italiano', 'Svizzera']];
const STEPS = ['Bienvenue', 'Réseau', 'Nom', 'Disque', 'Options', 'Installation'];
const ico = (n) => h('span', { html: icon(n), style: { display: 'contents' } });

// unités : Go et Mo ne se disent qu'en français
const fmtBytes = (n) => (document.documentElement.lang === 'fr' ? frBytes(n) : frBytes(n).replace(/o$/, 'B'));

let open = false;

export function openInstaller({ fromBoot = false } = {}) {
  if (open) return;
  open = true;
  setLang('fr');
  const s = { step: 0, lang: 'fr', hostname: os.config.device_name || 'Chablais TV', disk: null, disks: [], refind: false, update: false, status: null };

  const dots = h('div.inst-steps');
  const body = h('div.inst-body');
  const foot = h('div.inst-foot', { 'data-group': '' });
  const card = h('div.inst-card.glass.glass-strong', {}, dots, body, foot);
  const brand = h('span');
  const root = h('div.inst-root', {},
    h('div.inst-brand', {}, h('span.inst-logo', { html: LOGO }), brand), card);
  document.getElementById('overlays').append(root);

  const layer = pushLayer({ root, onBack: () => back() });
  const offWs = bus.on('ws:install', (m) => { s.status = m.status; if (s.step >= 5) render(); });

  function close() {
    open = false;
    setLang('fr');
    offWs();
    root.remove();
    popLayer(layer);
  }
  function back() {
    if (s.step === 0) { if (!fromBoot) close(); return; }   // mode installation : pas de sortie
    if (s.step >= 5 && s.status?.state === 'running') return;   // impossible d'interrompre
    s.step = s.step >= 5 ? 4 : s.step - 1;
    render();
  }
  const next = () => { s.step++; render(); };
  const btn = (label, { cls = '', ic, onClick, auto } = {}) => h('button.btn.f.lg' + (cls ? '.' + cls : ''), { onclick: onClick, 'data-autofocus': auto ? '' : null, 'data-default': /primary|accent/.test(cls) ? '' : null }, ic ? ico(ic) : null, label);

  function render() {
    brand.textContent = t('Installation de Chablais OS');
    dots.replaceChildren(...STEPS.map((name, i) => h('div.inst-dot' + (i < Math.min(s.step, 5) ? '.done' : i === Math.min(s.step, 5) ? '.on' : ''), {}, h('i', {}, i < Math.min(s.step, 5) ? ico('check') : String(i + 1)), h('span', { text: t(name) }))));
    body.replaceChildren(); foot.replaceChildren();
    [welcome, network, naming, disk, options, progress][Math.min(s.step, 5)]();
    const target = root.querySelector('[data-autofocus]') || body.querySelector('.f') || foot.querySelector('[data-default]') || foot.querySelector('.f');
    if (target) focus(target);
  }

  // ------------------------------------------------------------ 1. bienvenue + langue
  function welcome() {
    body.append(
      h('div.inst-hero', {}, h('div.inst-hero-logo', { html: LOGO }),
        h('h1', { text: t('Bienvenue') }),
        h('p', { text: t('Chablais OS va transformer cet ordinateur en télévision. L\'installation prend environ 10 minutes.') })),
      h('div.inst-label', { text: t('Langue du système') }),
      h('div.inst-langs', { 'data-group': '' }, LANGS.map(([id, name, sub]) =>
        h('button.inst-opt.f' + (s.lang === id ? '.sel' : ''), { 'data-autofocus': s.lang === id ? '' : null, onclick: () => { s.lang = id; setLang(id); render(); const go = foot.querySelector('[data-default]'); go && focus(go); } },
          h('b', { text: name }), h('small', { text: sub })))),
      s.lang === 'fr' ? '' : h('p.muted.inst-lang-note', { text: t('Installateur, système et sites web dans cette langue. L\'interface de la TV reste en français pour l\'instant.') }));
    foot.append(...(fromBoot ? [] : [btn(t('Annuler'), { onClick: close })]), h('div.grow'), btn(t('Commencer'), { cls: 'primary', onClick: next }));
  }

  // ------------------------------------------------------------ 2. réseau
  function network() {
    const status = h('div.inst-net-status', {}, spinner());
    const note = h('span.muted');
    const list = h('div.inst-list', { 'data-group': '' });
    const wifiLabel = h('div.inst-label', { text: t('Réseaux Wi-Fi') });
    body.append(h('h2', { text: t('Connexion à Internet') }),
      h('p.muted', { text: t('Obligatoire : Google Chrome (Netflix, Disney+, Sunrise TV) et les mises à jour se téléchargent au premier démarrage. Branchez un câble réseau ou choisissez un réseau Wi-Fi.') }),
      h('div.inst-net-head', {}, status, note), wifiLabel, list);
    // connexion obligatoire : « Continuer » n'avance qu'une fois l'ordinateur connecté
    let online = false;
    const cont = btn(t('Continuer'), { cls: 'primary', onClick: () => online ? next() : toast('Connectez-vous à Internet pour continuer', { kind: 'warn', ico: 'wifiOff' }), auto: true });
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), cont);
    const refresh = async () => {
      const st = await api.get('/api/network/status').catch(() => ({}));
      online = !!st.connected;
      cont.classList.toggle('off', !online);
      return st;
    };
    // un câble branché ou un Wi-Fi rejoint est pris en compte sans rien toucher
    const poll = setInterval(() => { if (!status.isConnected) return clearInterval(poll); if (!online) load(); }, 4000);
    const load = async () => {
      const st = await refresh();
      status.replaceChildren(h('div.inst-pill' + (st.connected ? '.ok' : ''), {}, ico(st.connected ? 'wifi' : 'wifiOff'),
        st.connected ? `Connecté${st.connection ? ' · ' + st.connection : ''}` : t('Pas de connexion')));
      note.textContent = st.connected ? t('Vous pouvez continuer.') : t('Branchez un câble ou choisissez un réseau ci-dessous.');
      const nets = await api.get('/api/network/wifi').catch(() => []);
      list.replaceChildren(...nets.slice(0, 8).map((n) => h('button.inst-row.f', { onclick: () => join(n) },
        ico(n.secure ? 'lock' : 'wifi'), h('b', { text: n.ssid }), n.active ? h('span.inst-tag', { text: t('connecté') }) : null, h('span.inst-sig', { text: `${n.signal} %` }))));
      if (!nets.length) list.append(h('p.muted', { text: st.connected ? t('Aucun réseau Wi-Fi détecté : la connexion filaire suffit.') : t('Aucun réseau Wi-Fi détecté. Branchez un câble réseau.') }));
    };
    const join = (n) => {
      const doJoin = async (pw) => {
        toast(t('Connexion à {ssid}…', { ssid: n.ssid }), { ico: 'wifi' });
        const r = await api.post('/api/network/connect', { ssid: n.ssid, password: pw || null }).catch((e) => ({ ok: false, message: e.message }));
        toast(r.ok ? t('Connecté') : t('Échec : {msg}', { msg: r.message || '' }), { kind: r.ok ? 'ok' : 'warn', ico: 'wifi' });
        load();
      };
      if (!n.secure) return doJoin(null);
      const input = h('input', { type: 'password' });
      openKeyboard(input, { label: t('Mot de passe de « {ssid} »', { ssid: n.ssid }), onSubmit: (v) => doJoin(v) });
    };
    load();
  }

  // ------------------------------------------------------------ 3. nom
  function naming() {
    const input = h('input', { value: s.hostname });
    const field = h('button.inst-field.f', { 'data-autofocus': '', onclick: () => openKeyboard(input, { label: t('Nom de la TV'), onSubmit: (v) => { s.hostname = v.trim() || s.hostname; render(); } }) },
      ico('tv'), h('span', { text: s.hostname }), h('small', { text: t('OK pour modifier') }));
    body.append(h('h2', { text: t('Nom de cette TV') }),
      h('p.muted', { text: t('Il s\'affiche sur la télécommande du téléphone et sur le réseau (adresse {host}.local).', { host: slug(s.hostname) }) }), field);
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), btn(t('Continuer'), { cls: 'primary', onClick: next }));
  }
  const slug = (v) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chablais';

  // ------------------------------------------------------------ 4. disque
  function disk() {
    const list = h('div.inst-disks', { 'data-group': '' }, spinner());
    body.append(h('h2', { text: t('Où installer Chablais OS ?') }),
      h('p.muted', { text: t('Si Chablais OS est déjà installé, vous pourrez le mettre à jour sans perdre vos données. La clé USB d\'installation n\'apparaît pas dans la liste.') }), list);
    const nextBtn = btn(t('Continuer'), { cls: 'primary', onClick: () => s.disk && next() });
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), nextBtn);
    api.get('/api/install/disks').then((disks) => {
      s.disks = disks;
      if (!disks.length) { list.replaceChildren(h('p.muted', { text: t('Aucun disque utilisable (8 Go minimum).') })); return; }
      if (!s.disk) {
        const pick = disks.find((d) => d.chablais) || disks.find((d) => !d.removable) || disks[0];
        s.disk = pick.path; s.update = !!pick.chablais;
      }
      list.replaceChildren(...disks.map((d) => h('button.inst-disk.f' + (s.disk === d.path ? '.sel' : ''), {
        'data-autofocus': s.disk === d.path ? '' : null, onclick: () => { s.disk = d.path; s.update = !!d.chablais; disk2(); },
      },
        h('div.inst-disk-ic', {}, ico(d.tran === 'usb' ? 'usb' : 'disk')),
        h('div.inst-disk-txt', {}, h('b', {}, d.model,
          d.chablais ? h('span.inst-badge', { text: t('Chablais OS installé') })
            : !d.removable && d.tran !== 'usb' ? h('span.inst-badge', { text: t('Recommandé') }) : null,
          (d.parts || []).some((p) => /hfs|apfs|Macintosh/i.test(p)) ? h('span.inst-badge.warn', { text: t('macOS sera effacé') }) : null), h('span', { text: `${fmtBytes(d.size)} · ${d.path}${d.tran ? ' · ' + d.tran.toUpperCase() : ''}` }),
          d.parts?.length ? h('small', { text: t('Contient : {parts}', { parts: d.parts.join(', ') }) }) : h('small', { text: t('Vide') })),
        h('div.inst-radio'))));
      focus(list.querySelector('.sel') || list.querySelector('.f'));
    }).catch((e) => list.replaceChildren(h('p.muted', { text: t('Impossible de lister les disques : {msg}', { msg: e.message }) })));
    const disk2 = () => list.querySelectorAll('.inst-disk').forEach((el, i) => el.classList.toggle('sel', s.disks[i].path === s.disk));
  }

  // ------------------------------------------------------------ 5. options + récapitulatif
  function options() {
    const d = s.disks.find((x) => x.path === s.disk) || {};
    const tg = h('div.toggle' + (s.refind ? '.on' : ''));
    const macos = (d.parts || []).some((p) => /hfs|apfs|Macintosh/i.test(p));
    if (!d.chablais) s.update = false;
    const mode = d.chablais ? h('div.inst-modes', { 'data-group': '' },
      [[true, 'refresh', 'Mettre à jour', 'Vos réglages, le Wi-Fi, vos photos et préférences sont conservés'],
       [false, 'close', 'Effacer et réinstaller', 'Repartir de zéro : tout le disque est effacé']].map(([u, ic, title, sub]) =>
        h('button.inst-row.f' + (s.update === u ? '.sel' : ''), { 'data-autofocus': s.update === u ? '' : null, onclick: () => { s.update = u; render(); } },
          ico(ic), h('div', {}, h('b', { text: t(title) }), h('small.muted', { text: t(sub) })), h('div.grow'), h('div.inst-radio')))) : null;
    body.append(...[h('h2', { text: s.update ? t('Mise à jour de Chablais OS') : t('Récapitulatif') }), mode,
      h('div.inst-summary', {}, s.update ? [
        sum('disk', t('Disque'), `${d.model || s.disk} (${fmtBytes(d.size || 0)})`),
        sum('check', t('Vos données'), t('Conservées (copie de sécurité incluse)')),
      ] : [
        sum('globe', t('Langue'), LANGS.find((l) => l[0] === s.lang)[1]),
        sum('tv', t('Nom'), s.hostname),
        sum('disk', t('Disque'), `${d.model || s.disk} (${fmtBytes(d.size || 0)})`),
        sum('chip', t('Démarrage'), t('EFI 32 bits (iMac 2006-2008) + EFI 64 bits + BIOS'))]),
      s.update ? null : h('button.inst-row.f', { onclick: () => { s.refind = !s.refind; tg.classList.toggle('on', s.refind); } },
        ico('layout'), h('div', {}, h('b', { text: t('Menu de démarrage rEFInd') }), h('small.muted', { text: t('Utile seulement en double démarrage avec macOS (réseau requis)') })), h('div.grow'), tg),
      s.update ? null
        : h('div.inst-warn', {}, ico('info'), h('span', { text: t(macos ? 'Tout le contenu de {disk} sera effacé, y compris macOS. Cette opération est irréversible.' : 'Tout le contenu de {disk} sera effacé. Cette opération est irréversible.', { disk: d.model || s.disk }) }))].filter(Boolean));
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), s.update
      ? btn(t('Mettre à jour'), { cls: 'primary', ic: 'refresh', onClick: go, auto: !d.chablais })
      : btn(t('Effacer et installer'), { cls: 'accent', ic: 'download', onClick: go, auto: !d.chablais }));
  }
  const sum = (i, k, v) => h('div.inst-sum', {}, ico(i), h('span.muted', { text: k }), h('b', { text: v }));

  async function go() {
    const d = s.disks.find((x) => x.path === s.disk) || {};
    const ok = s.update
      ? await confirm(t('Mettre à jour Chablais OS ?'), t('Le système de {disk} sera remplacé par cette version. Vos données et réglages sont conservés.', { disk: d.model || s.disk }), { ok: t('Mettre à jour') })
      : await confirm(t('Effacer le disque ?'), t('{disk} sera entièrement effacé puis Chablais OS y sera installé.', { disk: `${d.model || s.disk} (${fmtBytes(d.size || 0)})` }), { ok: t('Effacer et installer'), danger: true });
    if (!ok) return;
    // écran de progression tout de suite : l'utilisateur voit que ça démarre
    s.status = { state: 'running', pct: 0, step: 'Préparation', detail: 'Lancement de l\'installation', log: [], started: Date.now() / 1000 };
    s.step = 5; render();
    // avant le lancement : la configuration de la session est recopiée sur le disque
    if (!s.update) await api.post('/api/config', { language: s.lang }).catch(() => {});
    const r = await api.post('/api/install/start', { disk: s.disk, lang: s.lang, hostname: slug(s.hostname), refind: s.refind && !s.update, update: s.update }).catch((e) => ({ ok: false, message: e.message }));
    if (!r.ok) {
      s.status = { state: 'error', step: r.message || 'Impossible de lancer l\'installation', log: [] };
      render(); return;
    }
    if (s.update) return;
    os.config.device_name = s.hostname;
    api.post('/api/config', { device_name: s.hostname }).catch(() => {});
  }

  // ------------------------------------------------------------ 6. progression / fin
  function progress() {
    const st = s.status || { state: 'running', pct: 0, step: '' };
    const pct = Math.max(0, Math.min(100, st.pct || 0));
    const R = 88, C = 2 * Math.PI * R;
    const ring = `<svg viewBox="0 0 200 200"><defs><linearGradient id="ig" x1="0" x2="1"><stop offset="0" stop-color="#2fb36b"/><stop offset="1" stop-color="#ff8a3d"/></linearGradient></defs>
      <circle cx="100" cy="100" r="${R}" fill="none" stroke="rgba(24,38,30,.1)" stroke-width="12"/>
      <circle cx="100" cy="100" r="${R}" fill="none" stroke="url(#ig)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}" transform="rotate(-90 100 100)" style="transition:stroke-dashoffset .6s"/></svg>`;
    if (st.state === 'done') {
      body.append(h('div.inst-hero', {}, h('div.inst-done', {}, ico('check')),
        h('h1', { text: t('C\'est installé !') }),
        st.elapsed ? h('p.inst-time', {}, h('b', { text: t('Installé en {time}', { time: fmtMin(st.elapsed) }) })) : null,
        h('p', { text: t('Retirez la clé USB, puis redémarrez. Si le Mac ne démarre pas tout seul sur Chablais OS, maintenez la touche Alt (⌥) au démarrage et choisissez « EFI Boot ».') })));
      foot.append(h('div.grow'), btn(t('Redémarrer maintenant'), { cls: 'primary', ic: 'restart', auto: true, onClick: () => api.post('/api/system/power', { action: 'reboot' }) }));
      return;
    }
    if (st.state === 'error') {
      body.append(h('div.inst-hero', {}, h('div.inst-fail', {}, ico('close')), h('h1', { text: t('L\'installation a échoué') }), h('p', { text: ts(st.step) })),
        h('pre.inst-log', { text: (st.log || []).join('\n') }));
      // mode installation : pas d'interface derrière, on propose de redémarrer plutôt que de fermer
      foot.append(fromBoot ? btn(t('Redémarrer'), { ic: 'restart', onClick: () => api.post('/api/system/power', { action: 'reboot' }) }) : btn(t('Fermer'), { onClick: close }), h('div.grow'), btn(t('Réessayer'), { cls: 'primary', auto: true, onClick: () => { s.step = 4; render(); } }));
      return;
    }
    // étapes : faites ✓, en cours (animée), à venir
    const steps = st.steps || [];
    const list = h('ol.inst-checklist', {}, steps.map((name, i) => {
      const k = i + 1 < (st.n || 0) ? '.done' : i + 1 === st.n ? '.on' : '';
      return h('li' + k, {}, h('i', {}, k === '.done' ? ico('check') : k === '.on' ? h('span.inst-spin') : String(i + 1)), h('span', { text: ts(name) }));
    }));
    const timing = st.eta == null ? t('Calcul du temps restant…') : st.eta < 60 ? t('Moins d\'une minute restante') : t('Encore environ {time}', { time: fmtMin(st.eta) });
    body.append(h('div.inst-progress', {},
      h('div.inst-ring', { html: ring }, h('div.inst-pct', {}, h('b', { text: pct + ' %' }), h('small', { text: t('étape {n}/{total}', { n: st.n || 1, total: steps.length || 8 }) }))),
      h('div.inst-prog-main', {},
        h('h2', { text: ts(st.step) || t('Installation…') }),
        h('p.inst-detail', {}, h('span.inst-pulse'), h('span', { text: ts(st.detail) || t('En cours…') })),
        h('p.inst-time', {}, h('b', { text: timing }), h('span.muted', { text: ' · ' + t('commencé il y a {time}', { time: fmtMin(st.elapsed || 0) }) })),
        // aucune nouvelle depuis longtemps : le dire franchement plutôt que d'afficher un écran figé
        (st.quiet || 0) >= 120 ? h('p.inst-stall', { text: t('Aucune nouvelle activité depuis {time}. Certaines étapes sont longues sur un disque dur ancien : patientez encore un peu avant de redémarrer.', { time: fmtMin(st.quiet) }) }) : null,
        list,
        st.log?.length ? h('pre.inst-tail', { text: st.log.slice(-3).join('\n') }) : null,
        h('p.muted.inst-note', { text: t('Ne débranchez pas la clé USB et n\'éteignez pas l\'ordinateur. L\'installation continue même si l\'écran se recharge.') }))));
  }

  // 125 → « 2 min », 40 → « moins d'une minute »
  const fmtMin = (sec) => (sec < 60 ? `${Math.max(1, Math.round(sec))} s` : `${Math.round(sec / 60)} min`);

  render();
  // reprise si une installation tourne déjà (rechargement de l'interface)
  api.get('/api/install/status').then((st) => { if (st.state !== 'idle') { s.status = st; s.step = 5; render(); } }).catch(() => {});
}
