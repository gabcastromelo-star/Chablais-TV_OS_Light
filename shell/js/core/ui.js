// Composants d'interface partagés : toasts, modales, clavier virtuel, OSD, etc.
import { h, $ } from './dom.js';
import { icon } from './icons.js';
import { pushLayer, popLayer, focus, focused } from './nav.js';
import { bus, api } from './api.js';
import { t } from './i18n.js';

const overlays = () => $('#overlays');

// ------------------------------------------------------------------ toasts
export function toast(text, { kind = 'ok', ico = 'check', ms = 3200 } = {}) {
  if ($('.player.yt:not(.failed)')) { bus.emit('player:note', text); return; }     // rien sur la vidéo de YouTube
  let box = $('.toasts');
  if (!box) { box = h('div.toasts'); overlays().append(box); }
  const t = h('div.toast.glass.glass-strong' + (kind === 'warn' ? '.warn' : ''), {},
    h('div.ti', { html: icon(kind === 'warn' ? 'info' : ico) }), h('span', { text }));
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

// ------------------------------------------------------------------ états
export const spinner = () => h('div.loading', {}, h('div.spinner'));
export function empty(ico, title, sub = '', ...extra) {
  return h('div.empty', {}, h('div', { html: icon(ico) }), h('div.t', { text: title }), sub ? h('div.s', { text: sub }) : null, ...extra);
}

export function button(label, { ico, cls = '', onClick, autofocus, title } = {}) {
  const b = h('button.btn.f' + (cls ? '.' + cls.split(' ').join('.') : ''), { onclick: onClick, 'data-autofocus': autofocus || null, title },
    ico ? h('span', { html: icon(ico), style: { display: 'contents' } }) : null, label ? h('span', { text: label }) : null);
  if (!label) b.classList.add('icon');
  return b;
}

export function tabs(items, selected, onSelect) {
  const wrap = h('div.tabs.glass', { 'data-group': '' });
  const render = (sel) => {
    [...wrap.children].forEach((c) => c.classList.toggle('selected', c.dataset.id === sel));
  };
  for (const it of items) {
    const b = h('button.tab.f', { dataset: { id: it.id }, onclick: () => { render(it.id); onSelect(it.id); } },
      it.icon ? h('span', { html: icon(it.icon), style: { display: 'contents' } }) : null, it.label);
    wrap.append(b);
  }
  render(selected);
  wrap.select = (id) => { render(id); };
  return wrap;
}

export function toggleRow({ title, sub, ico, value, onChange }) {
  const tg = h('div.toggle' + (value ? '.on' : ''));
  const row = h('button.item.f', {
    onclick: () => { value = !value; tg.classList.toggle('on', value); onChange(value); },
  }, ico ? h('div.lead', { html: icon(ico) }) : null, h('div.txt', {}, h('div.t', { text: title }), sub ? h('div.s', { text: sub }) : null), tg);
  return row;
}

// ------------------------------------------------------------------ modales
export function modal(content, { wide = false, onClose, cls = '' } = {}) {
  const box = h('div.modal.glass.glass-strong.blur' + (wide ? '.wide' : '') + (cls ? '.' + cls : ''), {}, content);
  const scrim = h('div.scrim', {}, box);
  overlays().append(scrim);
  let closed = false;
  const close = (val) => {
    if (closed) return;
    closed = true;
    scrim.remove();
    popLayer(layer);
    onClose && onClose(val);
  };
  const layer = pushLayer({ root: box, onBack: () => close(null) });
  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(null); });
  return { close, box, layer };
}

export function confirm(title, text, { ok = t('Confirmer'), cancel = t('Annuler'), danger = false } = {}) {
  return new Promise((resolve) => {
    let m;
    const content = h('div', {}, h('h2', { text: title }), text ? h('p', { text }) : null,
      h('div.actions', {},
        button(cancel, { onClick: () => m.close(false) }),
        button(ok, { cls: danger ? 'accent' : 'primary', autofocus: true, onClick: () => m.close(true) })));
    m = modal(content, { onClose: (v) => resolve(!!v) });
  });
}

export function choose(title, options, { current } = {}) {
  return new Promise((resolve) => {
    let m;
    const list = h('div.choices');
    for (const o of options) {
      const sel = o.value === current;
      list.append(h('button.item.f', { 'data-autofocus': sel || null, onclick: () => m.close(o.value) },
        o.icon ? h('div.lead', { html: icon(o.icon) }) : null,
        h('div.txt', {}, h('div.t', { text: o.label }), o.sub ? h('div.s', { text: o.sub }) : null),
        sel ? h('div.trail', { html: icon('check') }) : null));
    }
    m = modal(h('div', {}, h('h2', { text: title }), list), { onClose: (v) => resolve(v) });
  });
}

// ------------------------------------------------------------------ clavier virtuel
// clavier à l'écran : quatre rangées de 12 touches, en minuscules puis en majuscules
const DIGITS = ['1234567890\'?', '+"*%&()=$!_:'];
const ROWS = {
  // suisse romand : è é à à leur place, ü ö ä en majuscules comme sur le clavier
  qwertz: [['qwertzuiopè@', 'asdfghjkléà.', 'yxcvbnm,-êç/'], ['QWERTZUIOPü#', 'ASDFGHJKLöä,', 'YXCVBNM;ÉÈÀ€']],
  azerty: [['azertyuiopè@', 'qsdfghjklmé.', 'wxcvbn,-àêç/'], ['AZERTYUIOPÈ#', 'QSDFGHJKLMÉ,', 'WXCVBN;ùîôÀ€']],
  qwerty: [['qwertyuiopè@', 'asdfghjkléà.', 'zxcvbnm,-êç/'], ['QWERTYUIOPã#', 'ASDFGHJKLõá,', 'ZXCVBNM;ÉóÇ€']],
};
// Claviers physiques : nom, clavier à l'écran correspondant, et touches mortes d'après leur position
// (seule, avec Maj, avec Alt Gr, avec les deux), car « Dead » ne dit pas de quel accent il s'agit.
const CH = { Minus: '  ´', Equal: '^`~', BracketRight: '¨', Semicolon: '  ´' };
export const KEYBOARDS = {
  'ch-fr-mac': [t('Suisse romand (Mac)'), 'qwertz', { Equal: '^`´', BracketRight: '¨', KeyN: '  ~' }],
  'ch-fr': [t('Suisse romand (PC)'), 'qwertz', CH],
  'ch-de': [t('Suisse allemand'), 'qwertz', CH],
  'fr-mac': [t('Français AZERTY (Mac)'), 'azerty', { BracketLeft: '^¨', Backslash: '`', KeyN: '  ~', Digit1: '   ´' }],
  fr: [t('Français AZERTY (PC)'), 'azerty', { BracketLeft: '^¨¨', Quote: '  ^', Backslash: '  `', KeyM: '  ´' }],
  de: [t('Allemand'), 'qwertz', { Equal: '´`', BracketLeft: '  ¨', Quote: '  ^', Backquote: '^' }],
  pt: [t('Portugais'), 'qwerty', { BracketLeft: '  ¨', BracketRight: '´`~', Semicolon: '  ´', Quote: '  ^', Backslash: '~^`' }],
  es: [t('Espagnol'), 'qwerty', { BracketLeft: '`^', Semicolon: '  ~', Quote: '´¨' }],
  it: [t('Italien'), 'qwerty', { Digit3: '   ~', Equal: '   ^', Backslash: '  `', Comma: '  ´', Period: '   ¨' }],
  gb: [t('Anglais (Royaume-Uni)'), 'qwerty', { BracketLeft: '  ¨', BracketRight: '  ~', Semicolon: '  ´', Quote: '  ^', Backslash: '  `' }],
  us: [t('Anglais (États-Unis)'), 'qwerty', {}],
};
let kbd = {};
export const setKeyboard = (k) => { kbd = k || {}; };
const layout = () => KEYBOARDS[kbd.layout] || KEYBOARDS['ch-fr-mac'];
const ACCENT = { '^': '\u0302', '`': '\u0300', '¨': '\u0308', '´': '\u0301', '~': '\u0303' };
export function deadChar(e) {
  const c = layout()[2][e.code]?.[(e.shiftKey ? 1 : 0) + (e.getModifierState?.('AltGraph') || e.altKey ? 2 : 0)];
  return c && c !== ' ' ? c : null;
}
export function accented(dead, ch) {
  if (ch === ' ') return dead;
  const r = (ch + ACCENT[dead]).normalize('NFC');
  return r.length === 1 ? r : dead + ch;
}

export function openKeyboard(input, { label, onSubmit, suggest } = {}) {
  let upper = 0;
  const rows = ROWS[kbd.screen] || ROWS[layout()[1]];
  const val = h('div.val', { text: input.value });
  const sugBox = h('div.suggest', { 'data-group': '' });
  const keys = h('div.keys', { 'data-group': '' });
  const setVal = (v) => {
    input.value = v;
    val.textContent = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    refreshSuggest();
  };
  const refreshSuggest = async () => {
    if (!suggest) return;
    const list = await suggest(input.value);
    sugBox.replaceChildren(...(list || []).slice(0, 6).map((s) => h('button.chip.f', { onclick: () => { setVal(s); submit(); } }, s)));
  };
  const build = () => {
    keys.replaceChildren();
    for (const row of [DIGITS[upper], ...rows[upper]]) for (const ch of row) keys.append(h('button.key.f', { onclick: () => setVal(input.value + ch) }, ch));
    keys.append(
      h('button.key.f.mod.w2', { onclick: () => { upper = 1 - upper; build(); } , html: icon('shift') }),
      h('button.key.f.w4', { onclick: () => setVal(input.value + ' '), html: icon('space') }),
      h('button.key.f.mod.w2', { onclick: () => setVal(input.value.slice(0, -1)), html: icon('backspace') }),
      h('button.key.f.mod.w2', { onclick: () => setVal(''), text: t('Effacer') }),
      h('button.key.f.go.w2', { onclick: () => submit(), html: icon('check') }),
    );
  };
  build();
  const osk = h('div.osk.glass.glass-strong.blur', {},
    h('div.preview', {}, label ? h('span.label', { text: label }) : null, val), sugBox, keys);
  const wrap = h('div.osk-wrap', {}, osk);
  overlays().append(wrap);
  const prev = focused();
  const layer = pushLayer({
    root: osk,
    onBack: () => close(),
    onKey: (a) => {
      if (a === 'playpause') { setVal(input.value + ' '); return true; }
      return false;
    },
  });
  // Clavier physique : on peut taper directement, en même temps que le clavier à l'écran
  // (les flèches et OK continuent de naviguer sur les touches virtuelles).
  let typed = false, dead = null;
  const onPhys = (e) => {
    if (e.ctrlKey || e.metaKey || e.isComposing) return;
    let ch = null;
    if (e.key === 'Dead') { dead = deadChar(e); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.key.length === 1) {
      ch = e.key;
      if (dead) { ch = accented(dead, ch); dead = null; }
    } else if (e.key === 'Backspace' && input.value) {
      setVal(input.value.slice(0, -1));
    } else if (e.key === 'Delete') {
      setVal('');
    } else if (e.key === 'Enter' && typed) {
      submit();
    } else return;                                   // flèches, Échap, OK… : navigation normale
    if (ch !== null) { typed = true; setVal(input.value + ch); }
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onPhys, true);
  const onText = (m) => setVal(m.replace ? m.text : input.value + m.text);   // téléphone : le texte remplace la requête
  const onBs = () => setVal(input.value.slice(0, -1));
  const onEnter = () => submit();
  const offs = [bus.on('remote:text', onText), bus.on('remote:backspace', onBs), bus.on('remote:enter', onEnter)];
  // clic à côté du clavier (une vidéo des résultats, un autre onglet…) : le clavier s'en va
  const onDown = (e) => { if (!osk.contains(e.target)) close(true); };
  document.addEventListener('pointerdown', onDown, true);
  // une vidéo ou une autre fenêtre s'ouvre par-dessus : idem
  const watch = new MutationObserver(() => {
    if ([...overlays().children].some((n) => n !== wrap && n.matches('.player, .photo-viewer'))) close(true);
  });
  watch.observe(overlays(), { childList: true });
  let closed = false;
  function close(away = false) {
    if (closed) return;
    closed = true;
    offs.forEach((f) => f());
    document.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('keydown', onPhys, true);
    watch.disconnect();
    wrap.remove();
    popLayer(layer);
    if (!away && prev && prev.isConnected) focus(prev);
  }
  function submit() {
    close();
    input.dispatchEvent(new CustomEvent('submit', { bubbles: true }));
    onSubmit && onSubmit(input.value);
  }
  refreshSuggest();
  return { close };
}

bus.on('osk:open', (input) => openKeyboard(input, { label: input.dataset.label || input.placeholder, suggest: input._suggest }));

// ------------------------------------------------------------------ OSD volume
let osdTimer;
export function showVolume(vol) {
  if ($('.player.yt:not(.failed)')) { bus.emit('player:note', vol.muted ? t('Son coupé') : t('Volume {niveau}', { niveau: vol.level })); return; }
  let el = $('.osd-volume');
  if (!el) {
    el = h('div.osd-volume.glass.glass-strong', {}, h('div.ico'), h('div.track', {}, h('i')), h('div.v'));
    overlays().append(el);
  }
  el.querySelector('.ico').innerHTML = icon(vol.muted || vol.level === 0 ? 'mute' : vol.level < 45 ? 'volumeLow' : 'volume');
  el.querySelector('.track i').style.height = (vol.muted ? 0 : vol.level) + '%';
  el.querySelector('.v').textContent = vol.muted ? t('Muet') : vol.level;
  el.classList.add('show');
  clearTimeout(osdTimer);
  osdTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

// ------------------------------------------------------------------ alimentation
let powerOpen = null, suspendButton = true;
export function setSuspendButton(on) { suspendButton = on !== false; }
export function powerMenu() {
  if (powerOpen) return;                    // bouton d'alimentation pressé plusieurs fois
  let m;
  const suspend = suspendButton;
  const act = async (action, label) => {
    m.close();
    const r = await api.post('/api/system/power', { action });
    toast(r.simulated ? t('{action} (simulation en mode dev)', { action: label }) : label, { ico: 'power' });
  };
  const btn = (ico, label, action, off) => h('button.pbtn.f' + (off ? '.off' : ''), { onclick: () => act(action, label) },
    h('div.pi', { html: icon(ico) }), h('span', { text: label }));
  m = modal(h('div', {},
    h('h2', { text: t('Alimentation') }), h('p', { text: t('Que voulez-vous faire ?') }),
    h('div.power-grid' + (suspend ? '.five' : ''), { 'data-group': '' },
      btn('tv', t('Éteindre l\'écran'), 'screen_off'),
      suspend ? btn('moon', t('Mise en veille'), 'suspend') : null,
      btn('refresh', t('Relancer l\'interface'), 'restart_shell'),
      btn('restart', t('Redémarrer'), 'reboot', true),
      btn('power', t('Éteindre'), 'poweroff', true))), { wide: true, onClose: () => { powerOpen = null; } });
  powerOpen = m;
}
