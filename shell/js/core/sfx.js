// Sons des jeux, fabriqués à la volée : aucun fichier à charger.
// Le moteur audio n'existe que pendant une partie, pour ne rien coûter au reste de l'interface.
let ac = null, out = null, live = false;

export const soundOn = () => localStorage.getItem('games:sound') !== '0';
export const setSound = (on) => { localStorage.setItem('games:sound', on ? '1' : '0'); if (!on) close(); };
export const sfxStart = () => { live = true; };
export const sfxStop = () => { live = false; close(); };
function close() { ac?.close().catch(() => {}); ac = null; }

// joue des notes [fréquence, début, durée, volume, forme, fréquence d'arrivée] (en secondes)
export function tones(list) {
  if (!live || !soundOn()) return;
  try {
    if (!ac) {
      ac = new AudioContext({ latencyHint: 'interactive' });
      out = ac.createGain(); out.gain.value = 0.6; out.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const now = ac.currentTime + 0.01;
    for (const [f, at, len, vol, type = 'triangle', to] of list) {
      const o = ac.createOscillator(), v = ac.createGain(), t = now + at;
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.006);
      v.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(v).connect(out); o.start(t); o.stop(t + len);
    }
  } catch { /* sans son : le jeu reste jouable */ }
}

const SOUNDS = {
  tick: [[520, 0, 0.04, 0.12]],
  turn: [[420, 0, 0.07, 0.22, 'triangle', 640]],
  drop: [[190, 0, 0.12, 0.6, 'triangle', 80]],
  eat: [[620, 0, 0.07, 0.4], [930, 0.06, 0.11, 0.4]],
  line: [[523, 0, 0.12, 0.4], [659, 0.07, 0.12, 0.4], [784, 0.14, 0.2, 0.4]],
  four: [[523, 0, 0.12, 0.45], [659, 0.07, 0.12, 0.45], [784, 0.14, 0.12, 0.45], [1047, 0.21, 0.4, 0.45]],
  flip: [[700, 0, 0.05, 0.25, 'triangle', 1000]],
  card: [[340, 0, 0.05, 0.4, 'triangle', 220]],
  pair: [[660, 0, 0.12, 0.4], [990, 0.09, 0.24, 0.4]],
  miss: [[300, 0, 0.12, 0.3], [230, 0.11, 0.2, 0.3]],
  jump: [[330, 0, 0.15, 0.35, 'triangle', 700]],
  hop: [[440, 0, 0.09, 0.16, 'sine', 880]],
  duck: [[360, 0, 0.1, 0.3, 'triangle', 180]],
  bell: [[988, 0, 0.1, 0.25, 'sine'], [1319, 0.09, 0.28, 0.25, 'sine']],
  crash: [[220, 0, 0.35, 0.35, 'sawtooth', 45], [110, 0, 0.3, 0.6, 'triangle', 40]],
  lose: [[392, 0, 0.18, 0.4], [330, 0.16, 0.18, 0.4], [262, 0.32, 0.4, 0.4]],
  win: [[523, 0, 0.14, 0.4], [659, 0.12, 0.14, 0.4], [784, 0.24, 0.14, 0.4], [1047, 0.36, 0.5, 0.45]],
};
export const sfx = (name) => tones(SOUNDS[name]);
