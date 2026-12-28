// Deux jeux de course à un bouton : Bouquetin (course sans fin en montagne) et Étincelle (parcours en musique).
// Le mouvement est calculé par pas fixes de 1/120 s : identique sur un ordinateur lent, seul l'affichage saute.
import { h } from '../core/dom.js';

const W = 980, H = 560, GROUND = 440, DT = 1 / 120, X = 170;
const FONT = 'Inter, Segoe UI, sans-serif';

// cadre commun : boucle, pause, message au centre
function stage({ step, draw, hud, onKey, message }) {
  const canvas = h('canvas.game-canvas', { width: W, height: H });
  const g = canvas.getContext('2d', { alpha: false });
  let raf = 0, last = 0, acc = 0;
  const paint = () => {
    draw(g);
    const m = !raf && message();
    if (!m) return;
    g.fillStyle = 'rgba(12,20,30,.55)'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = `700 58px ${FONT}`; g.fillText(m[0], W / 2, H / 2 - 14);
    g.font = `500 27px ${FONT}`; m.slice(1).forEach((t, i) => g.fillText(t, W / 2, H / 2 + 34 + i * 38));
  };
  const loop = (now) => {
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    let go = true;
    while (acc >= DT && go) { acc -= DT; go = step(); }
    raf = go ? requestAnimationFrame(loop) : 0;
    paint();
  };
  const run = () => { if (!raf) { last = performance.now(); acc = 0; raf = requestAnimationFrame(loop); } };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; paint(); };
  const el = h('div.game-wrap', {}, h('div.game-hud', {}, hud), h('div.game-board.glass.f.flat', { 'data-autofocus': '', onclick: () => onKey('ok') }, canvas));
  return { el, run, halt, paint, running: () => !!raf };
}

// ------------------------------------------------------------------ Bouquetin
const GOAT = { w: 74, h: 62, low: 34, jump: 930, g: 2700 };
export const goatAir = (2 * GOAT.jump) / GOAT.g;       // durée d'un saut

export function goatNew(rnd = Math.random) {
  return { rnd, y: 0, vy: 0, duck: 0, t: 0, dist: 0, speed: 430, next: 900, obs: [], dead: false };
}
const goatDuck = (s) => { if (s.y > 0) s.vy = Math.min(s.vy, -1100); s.duck = 0.55; };
export function goatJump(s) { if (s.y <= 0) { s.vy = GOAT.jump; s.duck = 0; return true; } return false; }
export function goatStep(s) {
  s.t += DT; s.speed = Math.min(900, 430 + s.t * 7);
  const dx = s.speed * DT;
  s.dist += dx; s.next -= dx;
  s.vy -= GOAT.g * DT; s.y += s.vy * DT;
  if (s.y <= 0) { s.y = 0; s.vy = 0; }
  if (s.duck > 0) s.duck -= DT;
  for (const o of s.obs) o.x -= dx * (o.fly ? 1.12 : 1);
  if (s.obs.length && s.obs[0].x + s.obs[0].w < -60) s.obs.shift();
  if (s.next <= 0) {
    const r = s.rnd();
    s.obs.push(s.t > 18 && r > 0.75 ? { fly: true, x: W + 40, w: 66, h: 34, b: s.rnd() < 0.5 ? 44 : 8 }
      : r > 0.45 ? { tree: true, x: W + 40, w: 44, h: 84, b: 0 }
        : { x: W + 40, w: r > 0.2 ? 58 : 104, h: 46, b: 0 });
    s.next = s.speed * (goatAir + 0.42 + s.rnd() * 0.75) + 60;
  }
  const top = s.y + (s.duck > 0 && s.y <= 0 ? GOAT.low : GOAT.h);
  s.dead = s.obs.some((o) => o.x < X + GOAT.w - 14 && o.x + o.w > X + 14 && s.y < o.b + o.h - 8 && top > o.b + 6);
  return !s.dead;
}

function drawGoat(g, s) {
  const low = s.duck > 0 && s.y <= 0, y = GROUND - s.y, run = s.y <= 0 ? Math.sin(s.dist / 26) : 0.7;
  const b = y - (low ? 16 : 26);
  g.strokeStyle = '#4a3527'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath();
  for (const [x, k] of [[18, 1], [28, -1], [50, 1], [58, -1]]) { g.moveTo(X + x, b - 2); g.lineTo(X + x + run * k * 10, y - 2); }
  g.stroke();
  g.fillStyle = '#8a6242'; g.beginPath(); g.ellipse(X + 37, b - 10, 32, 15, 0, 0, 7); g.fill();
  const hx = X + 70, hy = b - (low ? 14 : 30);
  g.beginPath(); g.moveTo(X + 50, b - 18); g.lineTo(hx - 6, hy - 6); g.lineTo(hx + 4, hy + 8); g.lineTo(X + 62, b - 2); g.fill();
  g.beginPath(); g.ellipse(hx + 2, hy, 13, 8, 0.35, 0, 7); g.fill();
  g.strokeStyle = '#d9c7a4'; g.lineWidth = 5; g.beginPath(); g.moveTo(hx - 1, hy - 6); g.quadraticCurveTo(hx - 3, hy - 36, hx - 32, hy - 24); g.stroke();   // grandes cornes
  g.fillStyle = '#1b1410'; g.beginPath(); g.arc(hx + 4, hy - 2, 2.2, 0, 7); g.fill();
}

export function bouquetin({ best, setBest }) {
  let s = goatNew(), over = false, started = false, record = false;
  const score = () => Math.floor(s.dist / 40);
  const score$ = h('b'), best$ = h('b');
  const ridge = (g, color, base, amp, k, step) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, GROUND);
    const off = (s.dist * k) % (step * 2);
    for (let x = -off, i = 0; x < W + step * 2; x += step, i++) g.lineTo(x, base - (i % 2 ? amp : 0));
    g.lineTo(W, GROUND); g.fill();
  };
  const st = stage({
    hud: [h('span', {}, 'Mètres ', score$), h('span', {}, 'Record ', best$), h('span.muted', { text: 'OK ou ↑ sauter · ↓ se baisser' })],
    step() {
      if (goatStep(s)) return true;
      over = true; record = setBest('bouquetin', score());
      return false;
    },
    draw(g) {
      g.fillStyle = '#cfe8f3'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffd9a0'; g.beginPath(); g.arc(790, 110, 42, 0, 7); g.fill();
      ridge(g, '#b4d0de', 330, 190, 0.08, 190); ridge(g, '#8fb7a8', 385, 90, 0.2, 130);
      g.fillStyle = '#5fa873'; g.fillRect(0, GROUND, W, H - GROUND);
      g.fillStyle = '#4b8f5f';
      for (let x = -(s.dist % 90); x < W; x += 90) g.fillRect(x, GROUND + 26, 38, 6);
      for (const o of s.obs) {
        const y = GROUND - o.b;
        if (o.fly) {
          const f = Math.sin(s.t * 14) * 16;
          g.fillStyle = '#3c3a45'; g.beginPath(); g.ellipse(o.x + 33, y - 16, 30, 9, 0, 0, 7); g.fill();
          g.beginPath(); g.moveTo(o.x + 22, y - 18); g.lineTo(o.x + 36, y - 22 - f); g.lineTo(o.x + 50, y - 18); g.fill();
          g.fillStyle = '#ff8a3d'; g.beginPath(); g.moveTo(o.x + 6, y - 20); g.lineTo(o.x - 8, y - 14); g.lineTo(o.x + 6, y - 11); g.fill();
        } else if (o.tree) {
          g.fillStyle = '#6d4c33'; g.fillRect(o.x + 17, y - 16, 10, 16);
          g.fillStyle = '#1f6b45';
          for (const [a, b] of [[12, 44], [34, 64], [58, 86]]) { const w = 24 - a / 6; g.beginPath(); g.moveTo(o.x + 22 - w, y - a); g.lineTo(o.x + 22, y - b); g.lineTo(o.x + 22 + w, y - a); g.fill(); }
        } else {
          g.fillStyle = '#7b8790'; g.beginPath(); g.moveTo(o.x, y); g.lineTo(o.x + 10, y - 34); g.lineTo(o.x + o.w * 0.45, y - o.h); g.lineTo(o.x + o.w - 10, y - 30); g.lineTo(o.x + o.w, y); g.fill();
        }
      }
      drawGoat(g, s);
      score$.textContent = score(); best$.textContent = best('bouquetin') || '—';
    },
    message: () => (over ? [record ? 'Nouveau record !' : 'Aïe !', `${score()} mètres`, 'OK pour rejouer'] : started ? ['Pause', 'OK pour reprendre'] : ['Bouquetin', 'Sautez les rochers et les sapins, évitez les aigles', 'OK pour commencer']),
    onKey: (a) => key(a),
  });
  function key(a) {
    if (a === 'playpause') { if (st.running()) st.halt(); else if (started && !over) st.run(); return true; }
    if (!st.running()) {
      if (a !== 'ok') return ['up', 'down', 'left', 'right'].includes(a);
      if (over || !started) s = goatNew();
      over = false; started = true; st.run(); return true;
    }
    if (a === 'ok' || a === 'up') goatJump(s);
    else if (a === 'down') goatDuck(s);
    return ['ok', 'up', 'down', 'left', 'right'].includes(a);
  }
  st.paint();
  return { el: st.el, key, stop: () => st.halt() };
}

// ------------------------------------------------------------------ Étincelle
// Un caractère par temps de la musique : . rien · c cristal · C grand cristal · o trou · m marche
// (plusieurs m = une longue plateforme) · M plateforme avec un cristal dessus
export const LEVELS = [
  { name: 'Lac', bpm: 112, sky: ['#14324a', '#2b6f7f'], c: '#7fe3d0', map: '....c...c...c.c...o...c...mm..c...mmm...c.c...o...o...mm..mm...c.C...c...mmMmm...c.c.c...o.c...mm....' },
  { name: 'Forêt', bpm: 124, sky: ['#1b2a1f', '#3f6b45'], c: '#ffd166', map: '...c..c.c..o..c.c..mm.c..mmMm..c.o.c..C..c..mmm.c.c..o.o..mmMmMmm..c.C.c..o.c..mm..mm..c.c.c..o.C.c..mmMm..c.o.c....' },
  { name: 'Glacier', bpm: 138, sky: ['#241a45', '#6b4aa0'], c: '#ff8fb8', map: '...c.c.o.c..mmMm.c.C.c.o.o.c..mmMmMm..c.c.c.o.C..mm.c.mm.c.o.c.C.c..mmMmMmMm..o.c.o.c.C.c.c..mm.o.mm.c.o.C.c.c..mmMmm.c.o.c....' },
];
const SP = 370, R = 20, STEP_H = 46;
const beatPx = (lv) => (SP * 60) / lv.bpm;
// saut un peu plus court qu'un temps : on retombe toujours avant le temps suivant
const air = (lv) => (60 / lv.bpm) * 0.88;
const APEX = 104;

export function build(lv) {
  const B = beatPx(lv), out = { len: lv.map.length * B, spikes: [], holes: [], steps: [] };
  [...lv.map].forEach((c, i) => {
    const x = i * B, mid = x + B / 2;
    if (c === 'c') out.spikes.push({ x: mid - 15, w: 30, h: 44, b: 0 });
    if (c === 'C') out.spikes.push({ x: mid - 32, w: 64, h: 44, b: 0 });
    if (c === 'M') out.spikes.push({ x: mid - 15, w: 30, h: 44, b: STEP_H });
    if (c === 'o') out.holes.push({ x: mid - 42, w: 84 });
    if (c === 'm' || c === 'M') { const l = out.steps.at(-1); if (l && Math.abs(l.x + l.w - x) < 1) l.w += B; else out.steps.push({ x, w: B }); }
  });
  return out;
}
export function sparkNew(lv) { const T = air(lv); return { lv, map: build(lv), x: 0, y: 0, vy: 0, g: (8 * APEX) / (T * T), floor: true, dead: false, won: false }; }
export function sparkJump(s) { if (!s.floor) return false; s.vy = Math.sqrt(2 * s.g * APEX); s.floor = false; return true; }
export function sparkStep(s) {
  const y0 = s.y;
  s.x += SP * DT;
  s.vy -= s.g * DT; s.y += s.vy * DT;
  const st = s.map.steps.find((p) => s.x + R * 0.6 > p.x && s.x - R * 0.6 < p.x + p.w);
  const hole = !st && s.map.holes.some((p) => s.x > p.x && s.x < p.x + p.w);
  const base = st ? STEP_H : hole ? -400 : 0;
  s.floor = false;
  if (s.y <= base && s.vy <= 0) {
    if (y0 >= base - 12) { s.y = base; s.vy = 0; s.floor = true; }     // posé (petite tolérance sur l'arête)
    else s.dead = true;                                                  // contre la marche ou le bord du trou
  } else if (st && s.y < base - 12) s.dead = true;
  if (s.y < -60) s.dead = true;
  if (s.map.spikes.some((p) => s.x + 11 > p.x + 6 && s.x - 11 < p.x + p.w - 6 && s.y < p.b + p.h - 8 && s.y + 2 * R > p.b)) s.dead = true;
  s.won = !s.dead && s.x >= s.map.len;
  return !s.dead && !s.won;
}

// petite musique originale, jouée note à note sur les temps du parcours
function band() {
  let ac = null, out = null;
  const SCALE = [0, 3, 5, 7, 10, 12, 15], ROOT = [110, 130.8, 98, 87.3];
  const note = (f, t, len, type, vol) => {
    const o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.value = f; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(v).connect(out); o.start(t); o.stop(t + len);
  };
  return {
    beat(i, bpm) {
      try {
        if (!ac) { ac = new AudioContext(); out = ac.createGain(); out.gain.value = 0.35; out.connect(ac.destination); }
        const t = ac.currentTime + 0.02, half = 30 / bpm, r = ROOT[Math.floor(i / 8) % 4];
        note(r / 2, t, half * 1.6, 'triangle', 0.5);
        for (const k of [0, 1]) note(r * 2 * 2 ** (SCALE[(i * 3 + k * 2 + Math.floor(i / 4)) % 7] / 12), t + k * half, half * 0.9, 'square', 0.09);
      } catch { /* sans son : le jeu reste jouable */ }
    },
    close() { ac?.close().catch(() => {}); ac = null; },
  };
}

export function etincelle({ best, setBest }) {
  let n = 0, s = sparkNew(LEVELS[0]), started = false, record = false, beat = -1, tries = 1;
  const music = band();
  const pct = () => Math.min(100, Math.floor((s.x / s.map.len) * 100));
  const rec = (i) => best('etincelle-' + (i + 1));
  const lvl$ = h('b'), pct$ = h('b'), best$ = h('b'), try$ = h('b');
  const load = (i) => { n = (i + LEVELS.length) % LEVELS.length; s = sparkNew(LEVELS[n]); started = false; tries = 1; st.paint(); };
  const st = stage({
    hud: [h('span', {}, 'Parcours ', lvl$), h('span', {}, 'Avancée ', pct$), h('span', {}, 'Record ', best$), h('span', {}, 'Essai ', try$), h('span.muted', { text: 'OK ou ↑ sauter' })],
    step() {
      const go = sparkStep(s), b = Math.floor(s.x / beatPx(s.lv));
      if (b !== beat) { beat = b; if (go) music.beat(b, s.lv.bpm); }
      if (!go) {
        record = setBest('etincelle-' + (n + 1), pct());
        setBest('etincelle', LEVELS.reduce((a, _, i) => a + rec(i), 0));
      }
      return go;
    },
    draw(g) {
      const { lv, map } = s, cam = s.x - X, pulse = 1 - ((s.x / beatPx(lv)) % 1);
      g.fillStyle = lv.sky[0]; g.fillRect(0, 0, W, H);
      g.fillStyle = lv.sky[1]; g.beginPath(); g.moveTo(0, GROUND);
      const off = (s.x * 0.15) % 320;
      for (let x = -off, i = 0; x < W + 320; x += 160, i++) g.lineTo(x, i % 2 ? 210 : 350);
      g.lineTo(W, GROUND); g.fill();
      g.fillStyle = '#0d141b'; g.fillRect(0, GROUND, W, H - GROUND);
      g.fillStyle = lv.c; g.fillRect(0, GROUND, W, 4);
      g.fillStyle = lv.sky[0];
      for (const p of map.holes) if (p.x - cam < W && p.x + p.w > cam) g.fillRect(p.x - cam, GROUND, p.w, H - GROUND);
      for (const p of map.steps) if (p.x - cam < W && p.x + p.w > cam) {
        g.fillStyle = '#0d141b'; g.fillRect(p.x - cam, GROUND - STEP_H, p.w, STEP_H);
        g.fillStyle = lv.c; g.fillRect(p.x - cam, GROUND - STEP_H, p.w, 4);
      }
      for (const p of map.spikes) if (p.x - cam < W && p.x + p.w > cam) {   // cristaux : grappes de losanges
        const k = Math.round(p.w / 32) || 1, w = p.w / k, y = GROUND - p.b;
        for (let i = 0; i < k; i++) {
          const x = p.x - cam + i * w;
          g.fillStyle = lv.c; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + w / 2, y - p.h); g.lineTo(x + w, y - 14); g.lineTo(x + w / 2, y); g.fill();
          g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.moveTo(x + 4, y - 14); g.lineTo(x + w / 2, y - p.h + 6); g.lineTo(x + w / 2, y - 6); g.fill();
        }
      }
      const cy = GROUND - s.y - R;
      for (let i = 5; i; i--) { g.globalAlpha = 0.09 * (6 - i); g.fillStyle = '#ffb35c'; g.beginPath(); g.arc(X - i * 15, cy + i * s.vy * 0.004 * 3, R - i * 2.6, 0, 7); g.fill(); }
      g.globalAlpha = 0.25; g.beginPath(); g.arc(X, cy, R + 5 + pulse * 7, 0, 7); g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#ffb35c'; g.beginPath(); g.arc(X, cy, R, 0, 7); g.fill();
      g.fillStyle = '#fff6df'; g.beginPath(); g.arc(X, cy, R * 0.55, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(190, 24, W - 380, 8);
      g.fillStyle = lv.c; g.fillRect(190, 24, (W - 380) * Math.min(1, s.x / map.len), 8);
      lvl$.textContent = `${n + 1}/${LEVELS.length} ${lv.name}`; pct$.textContent = pct() + ' %'; best$.textContent = rec(n) + ' %'; try$.textContent = tries;
    },
    message: () => (s.won ? ['Parcours réussi !', n + 1 < LEVELS.length ? 'OK pour le suivant' : 'Bravo, les trois parcours sont finis', '← → changer de parcours']
      : s.dead ? [`${pct()} %`, record ? 'Nouveau record ! OK pour réessayer' : 'OK pour réessayer', '← → changer de parcours']
        : started ? ['Pause', 'OK pour reprendre'] : [LEVELS[n].name, 'Sautez en rythme : OK pour commencer', '← → changer de parcours']),
    onKey: (a) => key(a),
  });
  function key(a) {
    if (a === 'playpause') { if (st.running()) st.halt(); else if (started && !s.dead && !s.won) st.run(); return true; }
    if (st.running()) { if (a === 'ok' || a === 'up') sparkJump(s); return ['ok', 'up', 'down', 'left', 'right'].includes(a); }
    if (a === 'left' || a === 'right') { load(n + (a === 'left' ? -1 : 1)); return true; }
    if (a !== 'ok') return a === 'up' || a === 'down';
    if (s.won) { load(n + 1); return true; }
    if (s.dead) { s = sparkNew(LEVELS[n]); tries++; }
    if (!started || s.x === 0) beat = -1;
    started = true; st.run(); return true;
  }
  st.paint();
  return { el: st.el, key, stop: () => { st.halt(); music.close(); } };
}
