// Petits utilitaires DOM sans framework.
import { t, lang, locale, num } from './i18n.js';
export function h(tag, attrs = {}, ...children) {
  let id = null;
  const hashAt = tag.indexOf('#');
  if (hashAt >= 0) { id = tag.slice(hashAt + 1); tag = tag.slice(0, hashAt); }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ------------------------------------------------------------------ formats
export function fmtDuration(sec) {
  if (sec == null || isNaN(sec)) return '';
  sec = Math.max(0, Math.floor(sec));
  const hh = Math.floor(sec / 3600), mm = Math.floor(sec / 60) % 60, ss = sec % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}

export function fmtCount(n) {
  if (n == null) return '';
  if (lang !== 'fr') return t('{n} vues', { n: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n) });
  const count = n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} Md`
    : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')} M`
      : n >= 1e3 ? `${Math.round(n / 1e3)} k` : n;
  return t('{n} vues', { n: count });
}

export function fmtBytes(b) {
  if (b == null) return '';
  const u = lang === 'fr' ? ['o', 'Ko', 'Mo', 'Go', 'To'] : ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${num(b, b < 10 && i ? 1 : 0)} ${u[i]}`;
}

export function fmtRelative(date) {
  const d = typeof date === 'number' ? new Date(date) : new Date(date);
  if (isNaN(d)) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 3600) return t('il y a {n} min', { n: Math.max(1, Math.round(diff / 60)) });
  if (diff < 86400) return t('il y a {n} h', { n: Math.round(diff / 3600) });
  if (diff < 86400 * 30) return t('il y a {n} j', { n: Math.round(diff / 86400) });
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function imgEl(src, alt = '', cls = '') {
  const img = h('img', { alt, loading: 'lazy', decoding: 'async', class: cls });
  // image cassée : initiales du nom (logos de chaînes, pochettes) plutôt qu'un trou blanc
  img.onerror = () => {
    if (!alt || !img.parentNode) { img.style.visibility = 'hidden'; return; }
    const initials = alt.replace(/\(.*?\)|\[.*?\]/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    img.replaceWith(h('span.img-fallback', { text: initials || '•', title: alt }));
  };
  if (src) img.src = src;
  return img;
}
