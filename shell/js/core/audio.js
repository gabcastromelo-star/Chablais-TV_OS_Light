// Moteur audio global (musique, radio, podcasts) : une seule source à la fois,
// une file d'attente, et un indicateur « en cours » dans la barre du haut.
import { bus, send } from './api.js';
import { loadHls, hlsPossible } from './hls.js';

const el = new Audio();
el.preload = 'auto';

export const audio = {
  el,
  queue: [],
  index: -1,
  current: null,     // { title, artist, art, src, kind: music|radio|podcast, live }
  shuffle: false,
  repeat: false,

  play(track, queue = null, index = 0) {
    if (queue) { this.queue = queue; this.index = index; }
    else { this.queue = [track]; this.index = 0; }
    this._load(track);
  },
  _load(track) {
    bus.emit('player:close');        // radio/musique lancée pendant une vidéo : la vidéo s'arrête et disparaît
    this.current = track;
    if (this._hls) { this._hls.destroy(); this._hls = null; }
    const isHls = /\.m3u8($|\?)|\/hls\b/i.test(track.src) || track.hls;
    if (isHls && !el.canPlayType('application/vnd.apple.mpegurl') && hlsPossible()) {
      loadHls().then((Hls) => {
        if (this.current !== track) return;          // une autre piste a été lancée entre-temps
        this._hls = new Hls({ liveDurationInfinity: true });
        this._hls.loadSource(track.src);
        this._hls.attachMedia(el);
        el.play().catch((e) => bus.emit('audio:error', e));
      }).catch((e) => bus.emit('audio:error', e));
    } else {
      el.src = track.src;
      el.play().catch((e) => bus.emit('audio:error', e));
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new window.MediaMetadata({ title: track.title, artist: track.artist || '', artwork: track.art ? [{ src: track.art }] : [] });
    }
    this._emit();
  },
  toggle() {
    if (!this.current) return false;
    el.paused ? el.play().catch(() => {}) : el.pause();
    return true;
  },
  pause() { if (!el.paused) el.pause(); },
  stop() {
    el.pause();
    if (this._hls) { this._hls.destroy(); this._hls = null; }
    el.removeAttribute('src');
    el.load();
    this.current = null;
    this._emit();
  },
  next() {
    if (!this.queue.length || this.current?.live) return;
    if (this.shuffle) this.index = Math.floor(Math.random() * this.queue.length);
    else this.index = (this.index + 1) % this.queue.length;
    this._load(this.queue[this.index]);
  },
  prev() {
    if (el.currentTime > 4 || !this.queue.length) { el.currentTime = 0; return; }
    this.index = (this.index - 1 + this.queue.length) % this.queue.length;
    this._load(this.queue[this.index]);
  },
  seek(d) { if (!this.current?.live && isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + d)); },
  get playing() { return !!this.current && !el.paused; },
  _emit() {
    bus.emit('audio:state', this);
    send({ type: 'shell_state', merge: true, state: { playing: this.current ? { title: this.current.title, artist: this.current.artist, paused: el.paused, kind: this.current.kind } : null } });
  },
};

el.addEventListener('play', () => audio._emit());
el.addEventListener('pause', () => audio._emit());
el.addEventListener('timeupdate', () => bus.emit('audio:time', audio));
el.addEventListener('ended', () => {
  if (audio.repeat) { el.currentTime = 0; el.play(); return; }
  if (audio.queue.length > 1 && (audio.index < audio.queue.length - 1 || audio.shuffle)) audio.next();
  else audio._emit();
});
el.addEventListener('error', () => { if (audio.current) bus.emit('audio:error', 'Flux audio indisponible'); });
