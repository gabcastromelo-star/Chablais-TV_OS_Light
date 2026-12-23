// Rangement des applications de l'accueil (Paramètres › Accueil).
// Souris : glisser-déposer. Télécommande : OK prend l'application, les flèches la déplacent, OK la pose,
// Retour annule. onSave reçoit la liste des identifiants dans le nouvel ordre.
import { h } from '../core/dom.js';
import { focus } from '../core/nav.js';
import { appTile, homeApps } from '../home.js';

export function appSorter(onSave) {
  // copie des tuiles de l'accueil, sans leur action (ouvrir l'application)
  const el = h('div.app-grid', { 'data-group': '' }, homeApps().map((a) => appTile(a).cloneNode(true)));
  const tiles = () => [...el.children];
  const ids = () => tiles().map((t) => t.dataset.app);
  let before = ids();
  const commit = () => { const now = ids(); if (now.join() !== before.join()) { before = now; onSave(now); } };
  const restore = () => el.append(...before.map((id) => tiles().find((t) => t.dataset.app === id)));

  // place la tuile au rang i, les autres se décalent
  const place = (tile, i) => {
    const others = tiles().filter((t) => t !== tile);
    el.insertBefore(tile, others[Math.max(0, Math.min(others.length, i))] || null);
  };

  // ---------------------------------------------------------------- télécommande
  let held = null;
  const release = () => { held.classList.remove('held'); held = null; };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('.app-tile');
    if (!t || e.detail) return;       // clic de souris : la souris fait glisser, elle ne « prend » pas
    held = t;
    t.classList.add('held');
  });
  const onKey = (action) => {
    if (drag) { if (action === 'back') endDrag(false); return true; }
    if (!held) return false;
    if (!held.isConnected) { held = null; return false; }
    const all = tiles(), i = all.indexOf(held);
    const cols = all.filter((t) => t.offsetTop === all[0].offsetTop).length;
    const d = { left: -1, right: 1, up: -cols, down: cols }[action];
    if (d) {
      const to = Math.min(i + d, all.length - 1);
      if (to >= 0) place(held, to);
      focus(held);
      return true;
    }
    const tile = held;
    release();
    if (action === 'back') restore(); else commit();
    focus(tile);
    return action === 'ok' || action === 'back';
  };

  // ---------------------------------------------------------------- souris
  let drag = null;
  const follow = () => {
    drag.ghost.style.left = `${drag.x - drag.dx}px`;
    drag.ghost.style.top = `${drag.y - drag.dy}px`;
    const over = document.elementFromPoint(drag.x, drag.y)?.closest('.app-tile');
    if (over && over !== drag.tile && over.parentElement === el) place(drag.tile, tiles().indexOf(over));
  };
  // près du haut ou du bas de la page : elle défile
  const edge = () => {
    if (!drag?.ghost) return;
    if (!el.isConnected) { endDrag(false); return; }
    const box = el.closest('.app-body'), r = box.getBoundingClientRect(), m = 70;
    const v = drag.y < r.top + m ? drag.y - r.top - m : drag.y > r.bottom - m ? drag.y - r.bottom + m : 0;
    if (v) { box.scrollTo({ top: box.scrollTop + v / 5, behavior: 'instant' }); follow(); }
    requestAnimationFrame(edge);
  };
  function endDrag(ok) {
    const d = drag;
    drag = null;
    if (!d.ghost) return;
    d.ghost.remove();
    d.tile.classList.remove('dragging');
    document.body.classList.remove('grabbing');
    if (ok) commit(); else restore();
    if (d.tile.isConnected) focus(d.tile, { noScroll: true });
  }
  el.addEventListener('pointerdown', (e) => {
    const tile = e.target.closest('.app-tile');
    if (!tile || e.button !== 0 || e.pointerType === 'touch' || drag) return;
    if (held) { release(); commit(); }
    const r = tile.getBoundingClientRect();
    drag = { tile, id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, ghost: null };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6) return;
      const g = drag.ghost = drag.tile.cloneNode(true);
      g.classList.remove('is-focused');
      g.classList.add('app-ghost');
      g.style.width = `${drag.tile.offsetWidth}px`;
      document.body.append(g);
      document.body.classList.add('grabbing');
      drag.tile.classList.add('dragging');
      requestAnimationFrame(edge);
    }
    follow();
  });
  el.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) endDrag(true); });
  el.addEventListener('pointercancel', () => drag && endDrag(false));

  return { el, onKey };
}
