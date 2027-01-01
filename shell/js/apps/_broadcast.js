// Cartes, rangées et historique local (RTS).
import { h, imgEl, fmtDuration } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t, locale } from '../core/i18n.js';

export const ico = (name) => h('span', { html: icon(name), style: { display: 'contents' } });

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const days = Math.round((Date.now() - d) / 86400000);
  if (days <= 0) return t('Aujourd\'hui');
  if (days === 1) return t('Hier');
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined });
}

// ------------------------------------------------------------ reprise locale
export function historyStore(key) {
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
  return {
    list: read,
    get: (id) => read().find((x) => x.id === id),
    save(entry) {
      const list = [entry, ...read().filter((x) => x.id !== entry.id)].slice(0, 40);
      localStorage.setItem(key, JSON.stringify(list));
    },
  };
}

// ------------------------------------------------------------ cartes
export function mediaCard(m, onOpen, opts = {}) {
  const pct = m.position && m.duration ? Math.min(100, (m.position / m.duration) * 100) : 0;
  return h('button.mcard.glass.f.lift', { onclick: () => onOpen(m) },
    h('div.thumb', { style: m.color && !m.thumb ? { background: m.color } : {} },
      m.thumb ? imgEl(m.thumb) : h('div.bc-logo', { text: m.title || m.name }),
      m.live ? h('span.live', { text: t('EN DIRECT') }) : m.duration ? h('span.dur', { text: fmtDuration(m.duration) }) : null,
      m.locked ? h('span.bc-lock', { html: icon('lock') }) : null,
      pct ? h('div.progress', {}, h('i', { style: { width: pct + '%' } })) : null),
    h('div.body', {}, h('div.t.clamp2', { text: m.title || m.name }),
      h('div.s.ellipsis', { text: opts.sub ? opts.sub(m) : [m.show, fmtDate(m.date)].filter(Boolean).join(' · ') })));
}

export function row(title, items, sub) {
  return h('section.yt-row', {}, h('div.section', {}, title, sub ? h('small', { text: sub }) : null),
    h('div.hscroll.yt-hs', { 'data-group': '' }, items));
}

export function skeletonRow(title, n = 5) {
  return row(title, Array.from({ length: n }, () => h('div.mcard.skeleton', { style: { height: '17rem' } })));
}
