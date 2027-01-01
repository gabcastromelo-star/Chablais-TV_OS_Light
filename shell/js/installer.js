// Assistant d'installation de Chablais OS : plein écran, piloté à la télécommande.
// Bienvenue → Wi-Fi → nom de la TV → disque → options → confirmation →
// progression en direct → terminé. Le serveur exécute chablais-install.
import { h, fmtBytes } from './core/dom.js';
import { icon, LOGO } from './core/icons.js';
import { api, bus } from './core/api.js';
import { pushLayer, popLayer, focus } from './core/nav.js';
import { toast, confirm, openKeyboard, spinner } from './core/ui.js';
import { os } from './core/os.js';
import { t, tr, N_, LANGUAGES, lang, chosen, words, setLang, fetchLang } from './core/i18n.js';

const STEPS = [N_('Bienvenue'), N_('Réseau'), N_('Nom'), N_('Disque'), N_('Options'), N_('Installation')];
const ico = (n) => h('span', { html: icon(n), style: { display: 'contents' } });

let open = false;

export function openInstaller({ fromBoot = false } = {}) {
  if (open) return;
  open = true;
  const s = { step: 0, hostname: os.config.device_name || 'Chablais TV', disk: null, disks: [], refind: false, update: false, status: null,
    language: chosen, langChosen: false, ui: sessionStorage.getItem('installUi') || (chosen === 'fr' ? 'fr' : 'en'),
    uiForced: !!sessionStorage.getItem('installUi'), focus: '', pack: null };
  // l'assistant n'existe qu'en français et en anglais ; la langue de l'interface revient à la fermeture
  const before = [lang, words()];
  async function setUi(code) {
    s.ui = code;
    const d = code === 'fr' ? null : await fetchLang('en').catch(() => null);
    if (code === s.ui) { setLang(code, d?.dict); render(); }
  }
  function pickLanguage(code) {
    s.language = code; s.langChosen = true; s.focus = 'tv-' + code; s.pack = null;
    if (!s.uiForced) setUi(code === 'fr' ? 'fr' : 'en'); else render();
  }
  // langue de la TV : téléchargée dès que le réseau est là ; un échec n'arrête pas l'installation
  function fetchPack() {
    const code = s.language;
    if (code === 'fr' || code === 'en') return Promise.resolve(true);
    s.pack = s.pack || api.post('/api/i18n/download', { lang: code }).then((r) => r.ok, () => false)
      .then((ok) => { if (!ok) s.pack = null; return ok; });
    return s.pack;
  }

  const dots = h('div.inst-steps');
  const body = h('div.inst-body');
  const foot = h('div.inst-foot', { 'data-group': '' });
  const card = h('div.inst-card.glass.glass-strong', {}, dots, body, foot);
  const root = h('div.inst-root', {},
    h('div.inst-brand', {}, h('span.inst-logo', { html: LOGO }), h('span')), card);
  document.getElementById('overlays').append(root);

  const layer = pushLayer({ root, onBack: () => back() });
  const offWs = bus.on('ws:install', (m) => { s.status = m.status; if (s.step >= 5) render(); });

  function close() {
    open = false;
    offWs();
    setLang(...before);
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

  // mise à jour complète sans clé : rien à choisir, l'écran de progression seul
  const auto = () => !!s.status?.auto;

  function render() {
    root.classList.toggle('inst-auto', auto());
    root.querySelector('.inst-brand span:last-child').textContent = s.status?.update ? t('Mise à jour de Chablais OS') : t('Installation de Chablais OS');
    dots.replaceChildren(...STEPS.map((label, i) => h('div.inst-dot' + (i < Math.min(s.step, 5) ? '.done' : i === Math.min(s.step, 5) ? '.on' : ''), {}, h('i', {}, i < Math.min(s.step, 5) ? ico('check') : String(i + 1)), h('span', { text: t(label) }))));
    body.replaceChildren(); foot.replaceChildren();
    [welcome, network, naming, disk, options, progress][Math.min(s.step, 5)]();
    const target = root.querySelector('[data-autofocus]') || body.querySelector('.f') || foot.querySelector('[data-default]') || foot.querySelector('.f');
    if (target) focus(target);
  }

  // ------------------------------------------------------------ 1. bienvenue
  function welcome() {
    const focusKey = s.focus || 'tv-' + s.language;
    const auto = (key) => (key === focusKey ? '' : null);
    body.append(
      h('div.inst-hero.inst-welcome', {}, h('div.inst-hero-logo', { html: LOGO }),
        h('h1', { text: t('Bienvenue') }),
        h('p', { text: t('Choisissez la langue de la TV') })),
      h('div.inst-langs', { 'data-group': '' }, LANGUAGES.map(([code, name]) => h('button.inst-row.inst-lang.f' + (s.language === code ? '.sel' : ''), {
        lang: code, 'data-autofocus': auto('tv-' + code), onclick: () => pickLanguage(code),
      }, h('b', { text: name }), ico('check')))),
      h('p.muted', { style: { textAlign: 'center' }, text: t('Chablais OS va transformer cet ordinateur en télévision. L\'installation prend environ 10 minutes.') }));
    const uiLang = h('div.inst-uilang', { 'data-group': '' }, h('span', { text: t('Installateur :') }), ...[['fr', 'Français'], ['en', 'English']].map(([code, name]) =>
      h('button.btn.f' + (s.ui === code ? '.sel' : ''), { 'data-autofocus': auto('ui-' + code), 'aria-pressed': String(s.ui === code),
        onclick: () => { s.uiForced = true; s.focus = 'ui-' + code; sessionStorage.setItem('installUi', code); setUi(code); } }, name)));
    foot.append(uiLang, ...(fromBoot ? [] : [btn(t('Annuler'), { onClick: close })]), btn(t('Commencer'), { cls: 'primary', onClick: next }));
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
    const cont = btn(t('Continuer'), { cls: 'primary', onClick: () => online ? next() : toast(t('Connectez-vous à Internet pour continuer'), { kind: 'warn', ico: 'wifiOff' }), auto: true });
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), cont);
    const refresh = async () => {
      const st = await api.get('/api/network/status').catch(() => ({}));
      online = !!st.connected;
      if (online) fetchPack();
      cont.classList.toggle('off', !online);
      return st;
    };
    // un câble branché ou un Wi-Fi rejoint est pris en compte sans rien toucher
    const poll = setInterval(() => { if (!status.isConnected) return clearInterval(poll); if (!online) load(); }, 4000);
    const load = async () => {
      const st = await refresh();
      status.replaceChildren(h('div.inst-pill' + (st.connected ? '.ok' : ''), {}, ico(st.connected ? 'wifi' : 'wifiOff'),
        st.connected ? t('Connecté') + (st.connection ? ' · ' + tr(st.connection) : '') : t('Pas de connexion')));
      note.textContent = st.connected ? t('Vous pouvez continuer.') : t('Branchez un câble ou choisissez un réseau ci-dessous.');
      const nets = await api.get('/api/network/wifi').catch(() => []);
      list.replaceChildren(...nets.slice(0, 8).map((n) => h('button.inst-row.f', { onclick: () => join(n) },
        ico(n.secure ? 'lock' : 'wifi'), h('b', { text: n.ssid }), n.active ? h('span.inst-tag', { text: t('connecté') }) : null, h('span.inst-sig', { text: `${n.signal} %` }))));
      if (!nets.length) list.append(h('p.muted', { text: st.connected ? t('Aucun réseau Wi-Fi détecté : la connexion filaire suffit.') : t('Aucun réseau Wi-Fi détecté. Branchez un câble réseau.') }));
    };
    const join = (n) => {
      const doJoin = async (pw) => {
        toast(t('Connexion à {nom}…', { nom: n.ssid }), { ico: 'wifi' });
        const r = await api.post('/api/network/connect', { ssid: n.ssid, password: pw || null }).catch((e) => ({ ok: false, message: e.message }));
        toast(r.ok ? t('Connecté') : t('Échec : {message}', { message: tr(r.message || '') }), { kind: r.ok ? 'ok' : 'warn', ico: 'wifi' });
        load();
      };
      if (!n.secure) return doJoin(null);
      const input = h('input', { type: 'password' });
      openKeyboard(input, { label: t('Mot de passe de « {nom} »', { nom: n.ssid }), onSubmit: (v) => doJoin(v) });
    };
    load();
  }

  // ------------------------------------------------------------ 3. nom
  function naming() {
    const input = h('input', { value: s.hostname });
    const field = h('button.inst-field.f', { 'data-autofocus': '', onclick: () => openKeyboard(input, { label: t('Nom de la TV'), onSubmit: (v) => { s.hostname = v.trim() || s.hostname; render(); } }) },
      ico('tv'), h('span', { text: s.hostname }), h('small', { text: t('OK pour modifier') }));
    body.append(h('h2', { text: t('Nom de cette TV') }),
      h('p.muted', { text: t('Il s\'affiche sur la télécommande du téléphone et sur le réseau (adresse {adresse}).', { adresse: slug(s.hostname) + '.local' }) }), field);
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
        h('div.inst-disk-txt', {}, h('b', {}, tr(d.model),
          d.chablais ? h('span.inst-badge', { text: t('Chablais OS installé') })
            : !d.removable && d.tran !== 'usb' ? h('span.inst-badge', { text: t('Recommandé') }) : null,
          (d.parts || []).some((p) => /hfs|apfs|Macintosh/i.test(p)) ? h('span.inst-badge.warn', { text: t('macOS sera effacé') }) : null), h('span', { text: `${fmtBytes(d.size)} · ${d.path}${d.tran ? ' · ' + d.tran.toUpperCase() : ''}` }),
          d.parts?.length ? h('small', { text: t('Contient : {liste}', { liste: d.parts.join(', ') }) }) : h('small', { text: t('Vide') })),
        h('div.inst-radio'))));
      focus(list.querySelector('.sel') || list.querySelector('.f'));
    }).catch((e) => list.replaceChildren(h('p.muted', { text: t('Impossible de lister les disques : {message}', { message: e.message }) })));
    const disk2 = () => list.querySelectorAll('.inst-disk').forEach((el, i) => el.classList.toggle('sel', s.disks[i].path === s.disk));
  }

  // ------------------------------------------------------------ 5. options + récapitulatif
  function options() {
    const d = s.disks.find((x) => x.path === s.disk) || {};
    const tg = h('div.toggle' + (s.refind ? '.on' : ''));
    const macos = (d.parts || []).some((p) => /hfs|apfs|Macintosh/i.test(p));
    if (!d.chablais) s.update = false;
    const mode = d.chablais ? h('div.inst-modes', { 'data-group': '' },
      [[true, 'refresh', t('Mettre à jour'), t('Vos réglages, le Wi-Fi, vos photos et préférences sont conservés')],
       [false, 'close', t('Effacer et réinstaller'), t('Repartir de zéro : tout le disque est effacé')]].map(([u, ic, title, sub]) =>
        h('button.inst-row.f' + (s.update === u ? '.sel' : ''), { 'data-autofocus': s.update === u ? '' : null, onclick: () => { s.update = u; render(); } },
          ico(ic), h('div', {}, h('b', { text: title }), h('small.muted', { text: sub })), h('div.grow'), h('div.inst-radio')))) : null;
    const disk = `${tr(d.model) || s.disk}`;
    body.append(...[h('h2', { text: s.update ? t('Mise à jour de Chablais OS') : t('Récapitulatif') }), mode,
      h('div.inst-summary', {}, s.update ? [
        sum('disk', t('Disque'), `${disk} (${fmtBytes(d.size || 0)})`),
        sum('check', t('Vos données'), t('Conservées (copie de sécurité incluse)')),
      ] : [
        sum('tv', t('Nom'), s.hostname),
        sum('disk', t('Disque'), `${disk} (${fmtBytes(d.size || 0)})`),
        sum('chip', t('Démarrage'), t('EFI 32 bits (iMac 2006-2008) + EFI 64 bits + BIOS'))]),
      s.update ? null : h('button.inst-row.f', { onclick: () => { s.refind = !s.refind; tg.classList.toggle('on', s.refind); } },
        ico('layout'), h('div', {}, h('b', { text: t('Menu de démarrage rEFInd') }), h('small.muted', { text: t('Utile seulement en double démarrage avec macOS (réseau requis)') })), h('div.grow'), tg),
      s.update ? null
        : h('div.inst-warn', {}, ico('info'), h('span', { text: macos ? t('Tout le contenu de {disque} sera effacé, y compris macOS. Cette opération est irréversible.', { disque: disk })
          : t('Tout le contenu de {disque} sera effacé. Cette opération est irréversible.', { disque: disk }) }))].filter(Boolean));
    foot.append(btn(t('Retour'), { onClick: back }), h('div.grow'), s.update
      ? btn(t('Mettre à jour'), { cls: 'primary', ic: 'refresh', onClick: go, auto: !d.chablais })
      : btn(t('Effacer et installer'), { cls: 'accent', ic: 'download', onClick: go, auto: !d.chablais }));
  }
  const sum = (i, k, v) => h('div.inst-sum', {}, ico(i), h('span.muted', { text: k }), h('b', { text: v }));

  async function go() {
    const d = s.disks.find((x) => x.path === s.disk) || {};
    const disk = tr(d.model) || s.disk;
    const ok = s.update
      ? await confirm(t('Mettre à jour Chablais OS ?'), t('Le système de {disque} sera remplacé par cette version. Vos données et réglages sont conservés.', { disque: disk }), { ok: t('Mettre à jour') })
      : await confirm(t('Effacer le disque ?'), t('{disque} ({taille}) sera entièrement effacé puis Chablais OS y sera installé.', { disque: disk, taille: fmtBytes(d.size || 0) }), { ok: t('Effacer et installer'), danger: true });
    if (!ok) return;
    // écran de progression tout de suite : l'utilisateur voit que ça démarre
    s.status = { state: 'running', pct: 0, step: N_('Préparation'), detail: N_('Lancement de l\'installation'), log: [], started: Date.now() / 1000 };
    s.step = 5; render();
    await Promise.race([fetchPack(), new Promise((done) => setTimeout(done, 20000))]);
    // mise à jour : la langue installée ne change que si on en a choisi une ici
    const language = !s.update || s.langChosen ? s.language : undefined;
    const r = await api.post('/api/install/start', { disk: s.disk, hostname: slug(s.hostname), refind: s.refind && !s.update, update: s.update, language }).catch((e) => ({ ok: false, message: e.message }));
    if (!r.ok) {
      s.status = { state: 'error', step: r.message || N_('Impossible de lancer l\'installation'), log: [] };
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
        h('h1', { text: auto() ? t('Chablais OS est à jour') : t('C\'est installé !') }),
        st.elapsed ? h('p.inst-time', {}, h('b', { text: t('Installé en {duree}', { duree: fmtMin(st.elapsed) }) })) : null,
        auto() ? h('p', { text: t('L\'ordinateur redémarre dans quelques secondes.') }) :
        h('p', { text: t('Éteignez l\'ordinateur. Une fois qu\'il est complètement éteint, retirez la clé USB, puis rallumez-le.') }),
        auto() ? null : h('p.muted', { text: t('Sur un Mac, si Chablais OS ne démarre pas tout seul : maintenez la touche Alt (⌥) au démarrage et choisissez « EFI Boot ».') })));
      if (auto()) return;
      foot.append(h('div.grow'), btn(t('Éteindre l\'ordinateur'), { cls: 'primary', ic: 'power', auto: true, onClick: () => api.post('/api/system/power', { action: 'poweroff' }) }));
      return;
    }
    if (st.state === 'error') {
      body.append(h('div.inst-hero', {}, h('div.inst-fail', {}, ico('close')), h('h1', { text: auto() ? t('La mise à jour a échoué') : t('L\'installation a échoué') }), h('p', { text: auto() ? t('{etape}. Redémarrez l\'ordinateur pour réessayer ; vos données sont conservées.', { etape: tr(st.step) }) : tr(st.step) })),
        h('pre.inst-log', { text: (st.log || []).map(tr).join('\n') }));
      // mode installation : pas d'interface derrière, on propose de redémarrer plutôt que de fermer
      foot.append(fromBoot ? btn(t('Redémarrer'), { ic: 'restart', onClick: () => api.post('/api/system/power', { action: 'reboot' }) }) : btn(t('Fermer'), { onClick: close }), h('div.grow'), auto() ? '' : btn(t('Réessayer'), { cls: 'primary', auto: true, onClick: () => { s.step = 4; render(); } }));
      return;
    }
    // étapes : faites ✓, en cours (animée), à venir
    const steps = st.steps || [];
    const list = h('ol.inst-checklist', {}, steps.map((label, i) => {
      const k = i + 1 < (st.n || 0) ? '.done' : i + 1 === st.n ? '.on' : '';
      return h('li' + k, {}, h('i', {}, k === '.done' ? ico('check') : k === '.on' ? h('span.inst-spin') : String(i + 1)), h('span', { text: tr(label) }));
    }));
    const timing = st.eta == null ? t('Calcul du temps restant…') : st.eta < 60 ? t('Moins d\'une minute restante') : t('Encore environ {duree}', { duree: fmtMin(st.eta) });
    body.append(h('div.inst-progress', {},
      h('div.inst-ring', { html: ring }, h('div.inst-pct', {}, h('b', { text: pct + ' %' }), h('small', { text: t('étape {n}/{total}', { n: st.n || 1, total: steps.length || 8 }) }))),
      h('div.inst-prog-main', {},
        h('h2', { text: tr(st.step) || t('Installation…') }),
        h('p.inst-detail', {}, h('span.inst-pulse'), h('span', { text: tr(st.detail) || t('En cours…') })),
        h('p.inst-time', {}, h('b', { text: timing }), h('span.muted', { text: ' · ' + t('commencé il y a {duree}', { duree: fmtMin(st.elapsed || 0) }) })),
        // aucune nouvelle depuis longtemps : le dire franchement plutôt que d'afficher un écran figé
        (st.quiet || 0) >= 120 ? h('p.inst-stall', { text: t('Aucune nouvelle activité depuis {duree}. Certaines étapes sont longues sur un disque dur ancien : patientez encore un peu avant de redémarrer.', { duree: fmtMin(st.quiet) }) }) : null,
        list,
        st.log?.length ? h('pre.inst-tail', { text: st.log.slice(-3).map(tr).join('\n') }) : null,
        h('p.muted.inst-note', { text: auto() ? t('N\'éteignez pas l\'ordinateur. L\'installation continue même si l\'écran se recharge.')
          : t('Ne débranchez pas la clé USB et n\'éteignez pas l\'ordinateur. L\'installation continue même si l\'écran se recharge.') }))));
  }

  // 125 → « 2 min », 40 → « moins d'une minute »
  const fmtMin = (sec) => (sec < 60 ? t('{n} s', { n: Math.max(1, Math.round(sec)) }) : t('{n} min', { n: Math.round(sec / 60) }));

  setUi(s.ui);
  // reprise si une installation tourne déjà (rechargement de l'interface)
  api.get('/api/install/status').then((st) => { if (st.state !== 'idle') { s.status = st; s.step = 5; render(); } }).catch(() => {});
}
