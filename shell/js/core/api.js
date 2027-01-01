// Accès au serveur embarqué : REST + WebSocket temps réel avec reconnexion.
import { t, tr } from './i18n.js';
const listeners = new Map();

export const bus = {
  on(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type).delete(fn);
  },
  emit(type, data) {
    for (const fn of listeners.get(type) || []) {
      try { fn(data); } catch (e) { console.error(e); }
    }
  },
};

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* vide */ }
  if (!res.ok) throw new Error(data && data.error ? tr(data.error) : t('Erreur {code}', { code: res.status }));
  return data;
}

export const api = {
  get: (url, params) => {
    if (params) url += (url.includes('?') ? '&' : '?') + new URLSearchParams(params).toString();
    return request('GET', url);
  },
  post: (url, body = {}) => request('POST', url, body),
  raw: (path) => `/api/files/raw?path=${encodeURIComponent(path)}`,
};

let ws = null;
let queue = [];
let retry = 0;

export function connect(role = 'shell') {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws?role=${role}`);
  ws.onopen = () => {
    retry = 0;
    bus.emit('ws:open');
    queue.forEach((m) => ws.send(m));
    queue = [];
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    bus.emit('ws:' + msg.type, msg);
  };
  ws.onclose = () => {
    bus.emit('ws:close');
    setTimeout(() => connect(role), Math.min(8000, 500 * 2 ** retry++));
  };
}

export function send(msg) {
  const s = JSON.stringify(msg);
  if (ws && ws.readyState === 1) ws.send(s);
  else queue.push(s);
}
