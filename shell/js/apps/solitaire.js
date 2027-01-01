// Solitaire (Klondike, une carte à la fois), jouable à la télécommande ou à la souris.
//
//   Souris : glisser-déposer les cartes · clic sur la pioche : retourner une carte
//            double-clic sur une carte : l'envoyer vers les fondations
//
//   ← →   changer de pile            ↑ ↓   monter / descendre dans une colonne
//   OK    prendre / poser · sur la pioche : retourner une carte
//   ▶‖    envoyer la carte vers les fondations     ⏮  annuler le dernier coup
//   Retour  lâcher la carte prise
//
// Le fichier est en trois parties : les règles (pures), l'état de la partie
// avec ses actions, puis l'affichage et les touches.
import { h } from '../core/dom.js';
import { button, toast } from '../core/ui.js';
import { sfx } from '../core/sfx.js';
import { t } from '../core/i18n.js';

// ------------------------------------------------------------------ règles
const SUITS = [{ s: '♠', red: false }, { s: '♥', red: true }, { s: '♦', red: true }, { s: '♣', red: false }];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
const FOUND = ['f0', 'f1', 'f2', 'f3'];
const COLS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6'];
const TOP = ['stock', 'waste', null, ...FOUND];        // rangée du haut, alignée sur les 7 colonnes

const isRed = (c) => SUITS[c.si].red;
const isFound = (id) => id[0] === 'f';
const isCol = (id) => id[0] === 't';
const last = (a) => a[a.length - 1];

function newDeal() {
  const deck = [];
  for (let si = 0; si < 4; si++) for (let r = 0; r < 13; r++) deck.push({ si, r, up: false });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const piles = { stock: [], waste: [] };
  FOUND.forEach((f) => { piles[f] = []; });
  COLS.forEach((t, c) => { piles[t] = deck.splice(0, c + 1); last(piles[t]).up = true; });
  piles.stock = deck;
  return piles;
}

// index de la première carte visible d'une colonne
function firstUp(pile) {
  const i = pile.findIndex((c) => c.up);
  return i < 0 ? pile.length : i;
}

function canPlace(piles, cards, to) {
  const c = cards[0], t = last(piles[to]);
  if (isFound(to)) return cards.length === 1 && (t ? t.si === c.si && c.r === t.r + 1 : c.r === 0);
  if (isCol(to)) return t ? t.up && isRed(t) !== isRed(c) && c.r === t.r - 1 : c.r === 12;
  return false;
}

// ------------------------------------------------------------------ partie
export function solitaire({ best, setBest }) {
  let piles, held, moves, started, won, history, timer, finishing;
  const cur = { row: 1, col: 0, depth: 0 };            // row 0 : rangée du haut, row 1 : colonnes

  const pileAt = () => (cur.row === 0 ? TOP[cur.col] : COLS[cur.col]);

  // cartes que le curseur désigne sur une pile : { from, idx } ou null
  function selection(id = pileAt()) {
    const a = piles[id];
    if (!a.length || id === 'stock') return null;
    if (!isCol(id)) return { from: id, idx: a.length - 1 };
    const idx = Math.max(firstUp(a), a.length - 1 - cur.depth);
    return a[idx].up ? { from: id, idx } : null;
  }

  function snapshot() {
    history.push(JSON.stringify({ piles, moves }));
    if (history.length > 100) history.shift();
  }

  function move(sel, to) {
    const cards = piles[sel.from].slice(sel.idx);
    if (!canPlace(piles, cards, to)) return false;
    snapshot();
    piles[sel.from].length = sel.idx;
    piles[to].push(...cards);
    const t = last(piles[sel.from]);
    if (t && isCol(sel.from)) t.up = true;
    moves++;
    sfx(isFound(to) ? 'pair' : 'card');
    afterMove();
    return true;
  }

  function drawStock() {
    if (!piles.stock.length && !piles.waste.length) return;
    snapshot();
    sfx('flip');
    if (piles.stock.length) { const c = piles.stock.pop(); c.up = true; piles.waste.push(c); }
    else { piles.stock = piles.waste.reverse().map((c) => ({ ...c, up: false })); piles.waste = []; }
    moves++;
  }

  function sendToFoundation(sel) {
    if (!sel || sel.idx !== piles[sel.from].length - 1) return false;
    return FOUND.some((f) => move(sel, f));
  }

  function afterMove() {
    if (FOUND.every((f) => piles[f].length === 13)) { win(); return; }
    // plus rien de caché : on termine la partie tout seul
    const allUp = !piles.stock.length && !piles.waste.length && COLS.every((t) => piles[t].every((c) => c.up));
    if (allUp && !finishing) autoFinish();
  }

  function autoFinish() {
    finishing = true;
    const step = () => {
      if (won) { finishing = false; return; }
      const from = COLS.filter((t) => piles[t].length).sort((a, b) => last(piles[a]).r - last(piles[b]).r)[0];
      if (!from || !sendToFoundation({ from, idx: piles[from].length - 1 })) { finishing = false; return; }
      render();
      setTimeout(step, 110);
    };
    setTimeout(step, 250);
  }

  function win() {
    sfx('win');
    won = true; finishing = false; clearInterval(timer); timer = null;
    const secs = Math.round((Date.now() - started) / 1000);
    const score = Math.max(1, 1000 - moves * 2 - secs);
    toast(setBest('solitaire', score) ? t('Nouveau record : {score} points !', { score }) : t('Gagné en {n} coups !', { n: moves }), { ico: 'trophy' });
  }

  function deal() {
    piles = newDeal();
    held = null; moves = 0; won = false; finishing = false; history = [];
    started = Date.now();
    Object.assign(cur, { row: 1, col: 0, depth: 0 });
    startClock();
    render();
  }

  function undo() {
    if (finishing || !history.length) return;
    ({ piles, moves } = JSON.parse(history.pop()));
    sfx('card');
    held = null; won = false; cur.depth = 0;
    startClock();
    render();
  }

  // OK sur la pile courante
  function activate() {
    if (won) { deal(); return; }
    if (finishing) return;
    const id = pileAt();
    if (!id) return;
    if (id === 'stock' && !held) { drawStock(); render(); return; }
    if (!held) { held = selection(id); if (held) sfx('tick'); render(); return; }
    if (held.from === id) { held = null; render(); return; }
    if (!move(held, id)) { sfx('miss'); toast(t('Coup impossible'), { kind: 'warn', ico: 'info', ms: 1200 }); }
    held = null; cur.depth = 0; render();
  }

  // ---------------------------------------------------------------- affichage
  const board = h('div.sol-board');
  const moves$ = h('b'), time$ = h('b'), best$ = h('b');

  function startClock() { if (!timer && !won) timer = setInterval(hud, 1000); hud(); }

  function hud() {
    const s = Math.round((Date.now() - started) / 1000);
    moves$.textContent = moves;
    time$.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    best$.textContent = best('solitaire') ? t('{n} pts', { n: best('solitaire') }) : '—';
  }

  function cardEl(c) {
    if (!c.up) return h('div.sol-card.down');
    const rank = RANKS[c.r], suit = SUITS[c.si].s;
    return h('div.sol-card' + (isRed(c) ? '.red' : ''), {},
      h('span.corner', {}, h('b', { text: rank }), h('i', { text: suit })),
      h('span.pip', { text: suit }),
      h('span.corner.flip', {}, h('b', { text: rank }), h('i', { text: suit })));
  }

  function pileEl(id) {
    const a = piles[id];
    const here = pileAt() === id;
    const el = h('div.sol-pile' + (isCol(id) ? '.col' : '') + (here ? '.cur' : ''));
    el.dataset.pile = id;
    const sel = here && !held ? selection(id) : null;
    const mark = (card, i) => {
      if (held && held.from === id && i >= held.idx) card.classList.add('lift');
      else if (sel && i >= sel.idx) card.classList.add('sel');
      return card;
    };
    if (!a.length) {
      el.append(h('div.sol-empty', { text: id === 'stock' ? '↻' : isFound(id) ? SUITS[+id[1]].s : isCol(id) ? 'R' : '' }));
      return el;
    }
    if (!isCol(id)) {
      const card = mark(cardEl(last(a)), a.length - 1);
      card.dataset.idx = a.length - 1;
      el.append(card);
      return el;
    }

    // éventail : cartes cachées serrées, visibles espacées, le tout tassé si la colonne est longue
    const gaps = a.slice(0, -1).map((c) => (c.up ? 2.6 : 1));
    const k = Math.min(1, 15 / (gaps.reduce((s, g) => s + g, 0) || 1));
    let y = 0;
    a.forEach((c, i) => {
      const card = mark(cardEl(c), i);
      card.style.top = `${y}rem`;
      card.dataset.idx = i;
      el.append(card);
      y += (gaps[i] || 0) * k;
    });
    return el;
  }

  function render() {
    hud();
    const top = h('div.sol-row', {}, TOP.map((id) => (id ? pileEl(id) : h('div'))));
    const cols = h('div.sol-row', {}, COLS.map((id) => pileEl(id)));
    board.replaceChildren(top, cols);
    if (won) board.append(h('div.sol-won.glass', {}, h('b', { text: t('Bravo !') }), h('span', { text: t('Cliquez ou OK pour une nouvelle partie') })));
  }

  // ---------------------------------------------------------------- souris : glisser-déposer
  // On prend une carte (et celles posées dessus), on la promène, on la lâche sur
  // une pile : posée si le coup est permis, sinon elle revient à sa place.
  let drag = null, lastClick = { id: null, t: 0 };

  function pointOf(id) {                       // curseur télécommande sur cette pile
    const top = TOP.indexOf(id);
    if (top >= 0) Object.assign(cur, { row: 0, col: top, depth: 0 });
    else Object.assign(cur, { row: 1, col: COLS.indexOf(id), depth: 0 });
  }

  function startDrag(d) {
    const pileNode = board.querySelector(`[data-pile="${d.from}"]`);
    const nodes = [...pileNode.querySelectorAll('.sol-card')].filter((n) => +n.dataset.idx >= d.idx);
    if (!nodes.length) return false;
    const b = board.getBoundingClientRect(), r0 = nodes[0].getBoundingClientRect();
    const ghost = h('div.sol-ghost');
    nodes.forEach((n) => {
      const r = n.getBoundingClientRect();
      const c = n.cloneNode(true);
      c.classList.remove('sel', 'lift');
      c.style.top = `${r.top - r0.top}px`;
      ghost.append(c);
      n.classList.add('dragging');
    });
    ghost.style.left = `${r0.left - b.left}px`;
    ghost.style.top = `${r0.top - b.top}px`;
    board.append(ghost);
    Object.assign(d, { ghost, nodes, ox: d.x - r0.left, oy: d.y - r0.top, bx: b.left, by: b.top, w: r0.width, h: r0.height });
    held = null;
    return true;
  }

  // pile visée : celle que la carte tenue recouvre le plus, parmi les coups permis
  function dropTarget(d, x, y) {
    const cards = piles[d.from].slice(d.idx);
    const L = x - d.ox, T = y - d.oy, R = L + d.w, B = T + d.h;
    let best = null, bestArea = 0;
    board.querySelectorAll('[data-pile]').forEach((n) => {
      const id = n.dataset.pile;
      if (id === d.from || id === 'stock' || id === 'waste' || !canPlace(piles, cards, id)) return;
      const r = n.getBoundingClientRect();
      const area = Math.max(0, Math.min(R, r.right) - Math.max(L, r.left)) * Math.max(0, Math.min(B, r.bottom) - Math.max(T, r.top));
      if (area > bestArea) { bestArea = area; best = id; }
    });
    return best;
  }

  function endDrag(d, e) {
    const to = dropTarget(d, e.clientX, e.clientY);
    const back = () => {
      d.ghost.remove();
      d.nodes.forEach((n) => n.classList.remove('dragging'));
    };
    if (to) {
      d.ghost.remove();
      move({ from: d.from, idx: d.idx }, to);
      pointOf(to); cur.depth = 0;
      render();
      return;
    }
    // retour en douceur à la place d'origine
    const r0 = d.nodes[0].getBoundingClientRect();
    d.ghost.classList.add('back');
    d.ghost.style.left = `${r0.left - d.bx}px`;
    d.ghost.style.top = `${r0.top - d.by}px`;
    setTimeout(back, 180);
  }

  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    if (piles) startClock();
    if (won) { deal(); return; }
    if (finishing) return;
    const pileNode = e.target.closest('[data-pile]');
    if (!pileNode) return;
    const id = pileNode.dataset.pile;
    const cardNode = e.target.closest('.sol-card');
    const idx = cardNode ? +cardNode.dataset.idx : -1;
    const card = idx >= 0 ? piles[id][idx] : null;
    drag = { from: id, idx, x: e.clientX, y: e.clientY, active: false, id: e.pointerId,
      can: !!card && card.up && id !== 'stock' && (isCol(id) || idx === piles[id].length - 1) };
    board.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  board.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.active) {
      if (!drag.can || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      if (!startDrag(drag)) { drag.can = false; return; }
      drag.active = true;
    }
    drag.ghost.style.left = `${e.clientX - drag.ox - drag.bx}px`;
    drag.ghost.style.top = `${e.clientY - drag.oy - drag.by}px`;
  });

  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (board.hasPointerCapture(e.pointerId)) board.releasePointerCapture(e.pointerId);
    if (d.active) { endDrag(d, e); return; }
    if (e.type === 'pointercancel') return;
    // simple clic : la pioche se retourne, ailleurs le curseur se place sur la pile ;
    // double-clic : la carte du dessus part vers les fondations
    if (d.from === 'stock') { pointOf('stock'); held = null; drawStock(); render(); return; }
    const now = Date.now(), dbl = lastClick.id === d.from && now - lastClick.t < 450;
    lastClick = { id: dbl ? null : d.from, t: now };
    held = null;
    if (dbl && piles[d.from].length && sendToFoundation({ from: d.from, idx: piles[d.from].length - 1 })) {
      cur.depth = 0; render(); return;
    }
    pointOf(d.from);
    if (isCol(d.from) && d.idx >= 0) cur.depth = Math.max(0, piles[d.from].length - 1 - d.idx);
    held = null;
    render();
  };
  board.addEventListener('pointerup', release);
  board.addEventListener('pointercancel', release);

  // ---------------------------------------------------------------- touches
  function moveCursor(a) {
    if (a === 'left' || a === 'right') {
      const d = a === 'right' ? 1 : -1;
      let c = cur.col;
      do c += d; while (cur.row === 0 && c >= 0 && c < 7 && !TOP[c]);
      if (c >= 0 && c < 7) { cur.col = c; cur.depth = 0; }
    } else if (a === 'up') {
      if (cur.row === 1) {
        const p = piles[pileAt()];
        const maxDepth = Math.max(0, p.length - 1 - firstUp(p));
        if (!held && cur.depth < maxDepth) cur.depth++;
        else { cur.row = 0; cur.depth = 0; if (!TOP[cur.col]) cur.col = 1; }
      }
    } else if (a === 'down') {
      if (cur.row === 0) cur.row = 1;
      else if (cur.depth > 0) cur.depth--;
    }
    render();
  }

  function key(a) {
    if (piles) startClock();
    switch (a) {
      case 'left': case 'right': case 'up': case 'down': moveCursor(a); return true;
      case 'ok': activate(); return true;
      case 'playpause':
        if (!finishing && sendToFoundation(held || selection())) { held = null; cur.depth = 0; render(); }
        return true;
      case 'prev': undo(); return true;
      case 'back': if (held) { held = null; render(); return true; } return false;
      default: return false;
    }
  }

  deal();
  return {
    el: h('div.game-wrap', {},
      h('div.game-hud', {},
        h('span', {}, t('Coups') + ' ', moves$), h('span', {}, t('Temps') + ' ', time$), h('span', {}, t('Record') + ' ', best$),
        h('div.game-actions', { 'data-group': '' },
          button(t('Annuler'), { ico: 'back', onClick: undo }),
          button(t('Nouvelle partie'), { ico: 'refresh', onClick: deal }))),
      board,
      h('div.sol-help.muted', { text: t('Souris : glisser-déposer · double-clic vers les fondations — Télécommande : ← → ↑ ↓ · OK prendre / poser · ▶‖ fondations · ⏮ annuler') })),
    key,
    stop() { clearInterval(timer); timer = null; },
  };
}
