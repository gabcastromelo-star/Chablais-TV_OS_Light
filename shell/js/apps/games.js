// Jeux pensés pour la télécommande : Serpent, Blocs, Memory, Solitaire, Bouquetin, Étincelle.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { os } from '../core/os.js';
import { send } from '../core/api.js';
import { button, toast } from '../core/ui.js';
import { focus } from '../core/nav.js';
import { sfx, sfxStart, sfxStop, soundOn, setSound } from '../core/sfx.js';
import { solitaire } from './solitaire.js';
import { bouquetin, etincelle } from './runner.js';
import { rich, t } from '../core/i18n.js';

const best = (k) => Number(localStorage.getItem('best:' + k) || 0);
const setBest = (k, v) => { if (v > best(k)) { localStorage.setItem('best:' + k, v); return true; } return false; };

// ------------------------------------------------------------------ Serpent
function snake(api) {
  const W = 28, H = 16, S = 40;
  const canvas = h('canvas.game-canvas', { width: W * S, height: H * S });
  const g = canvas.getContext('2d');
  let body, dir, next, food, score, timer, over, speed;
  const score$ = h('b'), best$ = h('b');
  const reset = () => {
    body = [[8, 8], [7, 8], [6, 8]]; dir = [1, 0]; next = dir; score = 0; over = false; speed = 140;
    placeFood(); clearInterval(timer); timer = setInterval(step, speed); draw();
  };
  const placeFood = () => { do { food = [Math.floor(Math.random() * W), Math.floor(Math.random() * H)]; } while (body.some((b) => b[0] === food[0] && b[1] === food[1])); };
  function step() {
    dir = next;
    const head = [(body[0][0] + dir[0] + W) % W, (body[0][1] + dir[1] + H) % H];
    if (body.some((b) => b[0] === head[0] && b[1] === head[1])) {
      over = true; clearInterval(timer);
      const rec = setBest('snake', score);
      sfx(rec ? 'win' : 'lose');
      if (rec) toast(t('Nouveau record : {score} !', { score }), { ico: 'trophy' });
      draw(); return;
    }
    body.unshift(head);
    if (head[0] === food[0] && head[1] === food[1]) {
      score += 10; placeFood(); sfx('eat');
      if (speed > 70) { speed -= 4; clearInterval(timer); timer = setInterval(step, speed); }
    } else body.pop();
    draw();
  }
  function rr(x, y, w, hh, r) { g.beginPath(); g.roundRect(x, y, w, hh, r); g.fill(); }
  function draw() {
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = 'rgba(47,179,107,.06)';
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if ((x + y) % 2) g.fillRect(x * S, y * S, S, S);
    g.fillStyle = '#ff8a3d'; rr(food[0] * S + 6, food[1] * S + 6, S - 12, S - 12, 14);
    body.forEach((b, i) => { g.fillStyle = i ? `hsl(148, 58%, ${42 + Math.min(i, 20)}%)` : '#1d9152'; rr(b[0] * S + 3, b[1] * S + 3, S - 6, S - 6, 10); });
    score$.textContent = score; best$.textContent = best('snake');
    if (over) {
      g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#18261e'; g.font = '700 64px Inter, Segoe UI, sans-serif'; g.textAlign = 'center';
      g.fillText(t('Partie terminée'), canvas.width / 2, canvas.height / 2 - 10);
      g.font = '500 30px Inter, Segoe UI, sans-serif'; g.fillText(t('OK pour rejouer'), canvas.width / 2, canvas.height / 2 + 44);
    }
  }
  reset();
  const el = h('div.game-wrap', {}, h('div.game-hud', {}, h('span', {}, t('Score') + ' ', score$), h('span', {}, t('Record') + ' ', best$), h('span.muted', { text: t('Flèches pour diriger') })), h('div.game-board.glass.f.flat', { 'data-autofocus': '' }, canvas));
  return {
    el,
    key(a) {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[a];
      if (d && !(d[0] === -dir[0] && d[1] === -dir[1])) { next = d; return true; }
      if (a === 'ok' && over) { reset(); return true; }
      if (a === 'playpause') { if (timer) { clearInterval(timer); timer = null; } else if (!over) timer = setInterval(step, speed); return true; }
      return !!d;
    },
    stop() { clearInterval(timer); },
  };
}

// ------------------------------------------------------------------ Blocs (pièces qui tombent)
function blocks() {
  const W = 10, H = 20, S = 36;
  // sept formes de 4 cases, chacune sa couleur de la palette Chablais
  const SHAPES = [
    { c: '#2fb36b', m: [[1, 1, 1, 1]] },
    { c: '#ff8a3d', m: [[1, 1], [1, 1]] },
    { c: '#8c6bf0', m: [[0, 1, 0], [1, 1, 1]] },
    { c: '#1d9152', m: [[0, 1, 1], [1, 1, 0]] },
    { c: '#e9573f', m: [[1, 1, 0], [0, 1, 1]] },
    { c: '#3f8ee9', m: [[1, 0, 0], [1, 1, 1]] },
    { c: '#f2b33d', m: [[0, 0, 1], [1, 1, 1]] },
  ];
  const canvas = h('canvas.blk-canvas', { width: W * S, height: H * S });
  const nextC = h('canvas.blk-next', { width: 4 * 28, height: 4 * 28 });
  const g = canvas.getContext('2d'), gn = nextC.getContext('2d');
  const score$ = h('b'), lines$ = h('b'), level$ = h('b'), best$ = h('b');
  let grid, cur, nxt, score, lines, level, timer, over, paused;
  let bag = [];
  const draw7 = () => { if (!bag.length) bag = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5); return bag.pop(); };
  const piece = (i) => { const s = SHAPES[i]; return { c: s.c, m: s.m.map((r) => [...r]), x: Math.floor((W - s.m[0].length) / 2), y: 0 }; };
  const fits = (m, x, y) => m.every((r, j) => r.every((v, i) => !v || (x + i >= 0 && x + i < W && y + j < H && (y + j < 0 || !grid[y + j][x + i]))));
  const rotate = (m) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
  const speed = () => Math.max(90, 800 - (level - 1) * 70);
  const restart = () => { clearInterval(timer); timer = setInterval(tick, speed()); };

  function reset() {
    grid = Array.from({ length: H }, () => Array(W).fill(null));
    score = 0; lines = 0; level = 1; over = false; paused = false; bag = [];
    cur = piece(draw7()); nxt = piece(draw7());
    restart(); draw();
  }
  function lock() {
    cur.m.forEach((r, j) => r.forEach((v, i) => { if (v && cur.y + j >= 0) grid[cur.y + j][cur.x + i] = cur.c; }));
    let n = 0;
    sfx('drop');
    for (let y = H - 1; y >= 0; y--) {
      if (grid[y].every(Boolean)) { grid.splice(y, 1); grid.unshift(Array(W).fill(null)); n++; y++; }
    }
    if (n) {
      sfx(n === 4 ? 'four' : 'line');
      score += [0, 100, 300, 500, 800][n] * level; lines += n;
      const lv = 1 + Math.floor(lines / 10);
      if (lv !== level) { level = lv; restart(); }
    }
    cur = nxt; nxt = piece(draw7());
    if (!fits(cur.m, cur.x, cur.y)) {
      over = true; clearInterval(timer); timer = null;
      const rec = setBest('blocks', score);
      sfx(rec ? 'win' : 'lose');
      if (rec) toast(t('Nouveau record : {score} !', { score }), { ico: 'trophy' });
    }
  }
  function tick() {
    if (over || paused) return;
    if (fits(cur.m, cur.x, cur.y + 1)) cur.y++;
    else lock();
    draw();
  }
  const cell = (ctx, x, y, s, c) => {
    ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x * s + 2, y * s + 2, s - 4, s - 4, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.roundRect(x * s + 5, y * s + 5, s - 10, (s - 10) / 2.4, 5); ctx.fill();
  };
  function draw() {
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = 'rgba(47,179,107,.06)';
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if ((x + y) % 2) g.fillRect(x * S, y * S, S, S);
    grid.forEach((r, y) => r.forEach((c, x) => c && cell(g, x, y, S, c)));
    if (!over) {
      let gy = cur.y;                                   // ombre : où la pièce va tomber
      while (fits(cur.m, cur.x, gy + 1)) gy++;
      g.globalAlpha = .22; cur.m.forEach((r, j) => r.forEach((v, i) => v && cell(g, cur.x + i, gy + j, S, cur.c))); g.globalAlpha = 1;
      cur.m.forEach((r, j) => r.forEach((v, i) => v && cur.y + j >= 0 && cell(g, cur.x + i, cur.y + j, S, cur.c)));
    }
    gn.clearRect(0, 0, nextC.width, nextC.height);
    const ox = (4 - nxt.m[0].length) / 2, oy = (4 - nxt.m.length) / 2;
    nxt.m.forEach((r, j) => r.forEach((v, i) => v && cell(gn, ox + i, oy + j, 28, nxt.c)));
    score$.textContent = score; lines$.textContent = lines; level$.textContent = level; best$.textContent = best('blocks') || '—';
    if (over || paused) {
      g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#18261e'; g.textAlign = 'center';
      g.font = '700 44px Inter, Segoe UI, sans-serif'; g.fillText(over ? t('Partie terminée') : t('Pause'), canvas.width / 2, canvas.height / 2 - 10);
      g.font = '500 24px Inter, Segoe UI, sans-serif'; g.fillText(over ? t('OK pour rejouer') : t('▶‖ pour reprendre'), canvas.width / 2, canvas.height / 2 + 34);
    }
  }
  const move = (dx, dy) => { if (fits(cur.m, cur.x + dx, cur.y + dy)) { cur.x += dx; cur.y += dy; return true; } return false; };
  reset();
  const stat = (label, el) => h('div.blk-stat', {}, h('small', { text: label }), el);
  return {
    el: h('div.game-wrap', {}, h('div.blk-layout', {},
      h('div.game-board.glass.f.flat', { 'data-autofocus': '' }, canvas),
      h('div.blk-side', {},
        h('div.blk-card.glass', {}, h('small', { text: t('Suivante') }), nextC),
        h('div.blk-card.glass', {}, stat(t('Score'), score$), stat(t('Lignes'), lines$), stat(t('Niveau'), level$), stat(t('Record'), best$)),
        h('div.blk-help.muted', {}, rich(t('← → déplacer<br>↑ tourner<br>↓ descendre<br>OK tout en bas<br>▶‖ pause')))))),
    key(a) {
      if (over) { if (a === 'ok') { reset(); return true; } return ['up', 'down', 'left', 'right'].includes(a); }
      if (a === 'playpause') { if (!timer) { paused = false; restart(); } else paused = !paused; draw(); return true; }
      if (paused) return ['up', 'down', 'left', 'right', 'ok'].includes(a);
      if (a === 'left' || a === 'right') { if (move(a === 'left' ? -1 : 1, 0)) sfx('tick'); }
      else if (a === 'down') { if (move(0, 1)) score += 1; }
      else if (a === 'up') {
        const m = rotate(cur.m);
        // si la rotation touche un bord ou une pièce, on décale un peu
        for (const dx of [0, -1, 1, -2, 2]) if (fits(m, cur.x + dx, cur.y)) { cur.m = m; cur.x += dx; sfx('turn'); break; }
      } else if (a === 'ok') { let n = 0; while (move(0, 1)) n++; score += n * 2; lock(); }
      else return false;
      draw();
      return true;
    },
    stop() { clearInterval(timer); timer = null; },
  };
}

// ------------------------------------------------------------------ Memory
function memory() {
  const ICONS = ['sun', 'music', 'heart', 'star', 'radio', 'film', 'globe', 'gamepad'];
  let cards, open, found, moves, lock;
  const grid = h('div.memory', { 'data-group': '' });
  const moves$ = h('b'), best$ = h('b');
  const reset = () => {
    cards = [...ICONS, ...ICONS].map((ic, i) => ({ ic, id: i })).sort(() => Math.random() - 0.5);
    open = []; found = new Set(); moves = 0; lock = false; draw();
    requestAnimationFrame(() => focus(grid.firstElementChild));
  };
  function flip(i) {
    if (lock || open.includes(i) || found.has(cards[i].ic)) return;
    open.push(i);
    sfx('flip');
    if (open.length === 2) {
      moves++;
      const [a, b] = open;
      if (cards[a].ic === cards[b].ic) { found.add(cards[a].ic); open = []; sfx(found.size === ICONS.length ? 'win' : 'pair'); if (found.size === ICONS.length) { const sc = Math.max(0, 200 - moves * 5); if (setBest('memory', sc)) toast(t('Record : {n} coups !', { n: moves }), { ico: 'trophy' }); else toast(t('Bravo, {n} coups !', { n: moves }), { ico: 'trophy' }); } }
      else { lock = true; setTimeout(() => { sfx('miss'); open = []; lock = false; draw(); }, 900); }
    }
    draw();
  }
  function draw() {
    const prev = [...grid.children].findIndex((c) => c.classList.contains('is-focused'));
    if (!grid.children.length) cards.forEach((_, i) => grid.append(h('button.mem-card.f.scale', { onclick: () => flip(i) }, h('div.face.back', { html: icon('sparkle') }), h('div.face.front'))));
    [...grid.children].forEach((el, i) => {
      el.querySelector('.front').innerHTML = icon(cards[i].ic);
      el.classList.toggle('open', open.includes(i) || found.has(cards[i].ic));
      el.classList.toggle('found', found.has(cards[i].ic));
    });
    moves$.textContent = moves; best$.textContent = best('memory') ? t('{n} pts', { n: best('memory') }) : '—';
    if (prev >= 0) grid.children[prev].classList.add('is-focused');
  }
  reset();
  return {
    el: h('div.game-wrap', {}, h('div.game-hud', {}, h('span', {}, t('Coups') + ' ', moves$), h('span', {}, t('Record') + ' ', best$), h('div.game-actions', { 'data-group': '' }, button(t('Nouvelle partie'), { ico: 'refresh', onClick: () => { grid.replaceChildren(); reset(); } }))), grid),
    key() { return false; },
    stop() {},
  };
}

const GAMES = [
  { id: 'snake', name: t('Serpent'), ico: 'snake', desc: t('Le classique, en vert et orange.'), make: snake, grad: 'var(--grad-green)', arrows: true },
  { id: 'blocks', name: t('Blocs'), ico: 'blocks', desc: t('Rangez les pièces, effacez les lignes.'), make: blocks, grad: 'linear-gradient(140deg,#7fc8ff,#3f6fd1)', arrows: true },
  { id: 'memory', name: t('Memory'), ico: 'sparkle', desc: t('Retrouvez les paires.'), make: memory, grad: 'linear-gradient(140deg,#8c9dff,#4b56c4)' },
  { id: 'solitaire', name: t('Solitaire'), ico: 'cards', desc: t('Le Klondike, carte par carte.'), make: () => solitaire({ best, setBest }), grad: 'var(--grad-orange)', arrows: true },
  { id: 'bouquetin', name: t('Bouquetin'), ico: 'mountain', desc: t('Courez dans la montagne, le plus loin possible.'), make: () => bouquetin({ best, setBest }), grad: 'linear-gradient(140deg,#9ed8e8,#3f8f73)', arrows: true },
  { id: 'etincelle', name: t('Étincelle'), ico: 'bolt', desc: t('Sautez en rythme, trois parcours en musique.'), make: () => etincelle({ best, setBest }), grad: 'linear-gradient(140deg,#ffb35c,#6b4aa0)', arrows: true },
];

os.register({
  id: 'games', name: t('Jeux'), icon: 'gamepad', order: 11,
  tile: 'linear-gradient(140deg,#c79bff 0%,#9a6bf0 45%,#6e44c9 100%)', shadow: 'rgba(110,68,201,.3)',
  create(ctx) {
    let game = null, gameArrows = false;
    // jeux aux flèches : le téléphone affiche les flèches même en mode pavé tactile
    const arrows = (on) => { if (!!os.state.arrows !== on) { os.state.arrows = on; send({ type: 'shell_state', merge: true, state: { arrows: on } }); } };
    ctx.setSub(t('Jouez avec la télécommande'));
    const soundBtn = h('button.btn.f', { onclick: () => { setSound(!soundOn()); soundLabel(); } });
    const soundLabel = () => { soundBtn.textContent = soundOn() ? t('Sons des jeux : activés') : t('Sons des jeux : coupés'); };
    soundLabel();
    // un seul bloc : ouvrir un jeu cache la vue précédente, pas ses voisines
    ctx.body.append(h('div', {}, h('div.grid.c3.games-menu', {}, GAMES.map((gm) => h('button.game-card.glass.f.lift', { onclick: () => {
      sfxStart();
      game = gm.make();
      ctx.push(game.el, { title: gm.name });
      gameArrows = !!gm.arrows;
      arrows(gameArrows);
    } }, h('div.gc-art', { style: { background: gm.grad }, html: icon(gm.ico) }), h('div.t', { text: gm.name }), h('div.s.muted', { text: gm.desc }),
    h('div.badge.green', { text: best(gm.id) ? t('Record : {score}', { score: best(gm.id) }) : t('Nouveau') })))),
    h('div.games-sound', {}, soundBtn)));
    return {
      onShow: () => { if (game && ctx.depth()) { sfxStart(); arrows(gameArrows); } },
      onBack: () => { if (game) { game.stop(); game = null; } sfxStop(); arrows(false); return ctx.pop(); },
      onKey: (a) => (game && ctx.depth() ? game.key(a) : false),
      onHide: () => { if (game) game.stop(); sfxStop(); arrows(false); },
    };
  },
});
