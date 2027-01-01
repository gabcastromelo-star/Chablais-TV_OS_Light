// « Tester la mise en veille » : l'ordinateur s'endort et se réveille avec une correction d'image différente
// à chaque essai, jusqu'à trouver celle qui rend les bonnes couleurs (serveur : sleeptest.py).
import { h } from './core/dom.js';
import { api } from './core/api.js';
import { modal, button, toast } from './core/ui.js';
import { t, tr, locale } from './core/i18n.js';

const WAIT = 60;        // sans réponse (écran illisible), l'essai est compté comme raté
const BARS = ['#fff', '#f2d600', '#00b8d4', '#1fa34a', '#c2189b', '#d8232a', '#1f4fd8', '#111'];
const sec = (s) => (s == null ? t('durée inconnue') : s.toLocaleString(locale) + ' s');
const send = (action, more) => api.post('/api/system/sleep-test', { action, ...more });

// boîte à deux réponses ; Retour ou un clic à côté donne `back`
function ask(title, body, { yes, no, back = false }) {
  return new Promise((resolve) => {
    let m;
    m = modal(h('div', {}, h('h2', { text: title }), ...body,
      h('div.actions', {},
        no ? button(no, { onClick: () => m.close(false) }) : null,
        button(yes, { cls: 'primary', autofocus: true, onClick: () => m.close(true) }))),
    { wide: true, onClose: (v) => resolve(v === null ? back : v) });
  });
}
const p = (text) => h('p', { text });

async function question() {
  const left = h('b', { text: WAIT });
  let n = WAIT, timer;
  const late = new Promise((r) => { timer = setInterval(() => { left.textContent = --n; if (n <= 0) r('late'); }, 1000); });
  const seen = ask(t('Les couleurs sont-elles bonnes ?'), [
    h('div.sleep-bars', {}, BARS.map((c) => h('i', { style: { background: c } }))),
    p(t('De gauche à droite : blanc, jaune, bleu clair, vert, violet, rouge, bleu, noir. L\'image doit être nette, sans traînées.')),
    h('p', {}, t('Sans réponse dans') + ' ', left, ' ' + t('s, la TV redémarre et passe à la suite.'))],
  { yes: t('Oui, tout est normal'), no: t('Non'), back: null });
  const r = await Promise.race([seen, late]);
  clearInterval(timer);
  return r === null ? question() : r === true;
}

async function round(st) {
  const veil = modal(h('div', {}, h('h2', { text: t('Essai {n} sur {total}', { n: st.test.step + 1, total: st.total }) }),
    p(st.test.fix === 'legere' ? t('La TV s\'endort. Quand l\'écran est noir, attendez une dizaine de secondes, puis appuyez brièvement sur son bouton d\'alimentation.')
      : t('La TV s\'endort, puis se réveille toute seule après une vingtaine de secondes. Si elle reste éteinte une minute, appuyez sur son bouton d\'alimentation.'))), { wide: true });
  await new Promise((r) => setTimeout(r, st.test.fix === 'legere' ? 9000 : 4000));
  try { st = await send('sleep'); } catch { st = await api.get('/api/system/sleep-test'); }
  veil.close();
  const { seconds, slept } = st.test;
  if (!slept) toast(t('L\'ordinateur ne s\'est pas endormi'), { kind: 'warn' });
  const good = slept ? await question() : false;
  const r = await send('answer', { good });
  if (r.kept) {
    await ask(t('Correction trouvée'), [p(t('« {nom} » : couleurs normales, réveil en {duree} environ. « Mise en veille » l\'utilise désormais.', { nom: tr(r.fix), duree: sec(seconds) }))], { yes: t('Terminer'), back: true });
    return;
  }
  toast(t('La TV redémarre avant la suite'), { ico: 'restart' });
  await api.post('/api/system/power', { action: 'reboot' });
}

export async function startSleepTest() {
  const st = await api.get('/api/system/sleep-test');
  if (!await ask(t('Tester la mise en veille ?'), [
    p(t('La TV s\'endort et se réveille avec {total} corrections, l\'une après l\'autre, et garde la première qui rend de bonnes couleurs en {max} secondes au plus. Elle redémarre entre deux essais : comptez plusieurs minutes.', { total: st.total, max: st.max })),
    p(t('Si l\'écran reste noir ou bloqué, gardez le bouton d\'alimentation appuyé 5 secondes, puis rallumez : le test reprend à la correction suivante.')),
    st.fix ? p(t('Correction utilisée aujourd\'hui : « {nom} ».', { nom: tr(st.fix) })) : null].filter(Boolean),
  { yes: t('Commencer'), no: t('Annuler') })) return;
  const r = await send('start');
  if (!r.ok) { toast(tr(r.message), { kind: 'warn' }); return; }
  await round(r);
}

// au démarrage, quand un test est en cours
export async function resumeSleepTest() {
  const st = await api.get('/api/system/sleep-test');
  const test = st.test;
  if (!test) return;
  const list = h('div.sleep-results', {}, test.results.map((r) => h('div', {}, h('b', { text: tr(r.name) }),
    h('span', { text: r.good ? t('couleurs bonnes, {duree}', { duree: sec(r.seconds) }) : tr(r.note) || t('couleurs fausses') }))));
  if (test.phase === 'ready') {
    if (await ask(t('Test de la mise en veille'), [list, p(st.total - test.step > 1 ? t('Il reste {n} essais.', { n: st.total - test.step }) : t('Il reste {n} essai.', { n: st.total - test.step }))], { yes: t('Continuer'), no: t('Arrêter le test') })) await round(st);
    else await send('stop');
    return;
  }
  if (test.phase !== 'done') return;
  const slow = test.results.filter((r) => r.good).sort((a, b) => (a.seconds ?? 99) - (b.seconds ?? 99))[0];
  if (slow) {
    const keep = await ask(t('Test terminé'), [list, p(t('« {nom} » rend de bonnes couleurs, mais le réveil dépasse {max} secondes ({duree}).', { nom: tr(slow.name), max: st.max, duree: sec(slow.seconds) }))], { yes: t('La garder quand même'), no: t('Ne rien changer') });
    await send(keep ? 'keep' : 'stop', keep ? { fix: slow.fix } : {});
    return;
  }
  // rien n'a marché : les réglages modifiés par la veille, à photographier pour chercher plus loin
  const changes = test.results.find((r) => r.changes.length)?.changes || [];
  await ask(t('Aucune correction n\'a marché'), [list,
    p(changes.length ? t('Prenez cette page en photo : ces réglages de l\'écran ont changé pendant la veille.') : t('Les réglages de l\'écran n\'ont pas pu être relevés.')),
    changes.length ? h('div.sleep-changes', {}, changes.slice(0, 72).map((c) => h('code', { text: c }))) : null].filter(Boolean), { yes: t('Fermer'), back: true });
  await send('stop');
}
