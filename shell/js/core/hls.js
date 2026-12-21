// hls.js (vendor/hls.min.js, ~600 Ko) n'est chargé qu'à la première lecture HLS :
// le démarrage du shell reste léger sur le Core 2 Duo.
let loading = null;

export const hlsPossible = () => !!window.MediaSource;

export function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/hls.min.js';
    s.onload = () => (window.Hls?.isSupported() ? resolve(window.Hls) : reject(new Error('hls.js non pris en charge')));
    s.onerror = () => { loading = null; s.remove(); reject(new Error('hls.js introuvable')); };
    document.head.append(s);
  });
  return loading;
}
