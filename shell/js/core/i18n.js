// Traductions : la phrase française sert de clé. t('Bonjour {nom}', { nom }) ; sans traduction, le français reste.
// Chaque module déclare ses textes avec addTexts([[fr, en, de, it, pt], …]).
const ORDER = ['en', 'de', 'it', 'pt'];
const DICT = { en: {}, de: {}, it: {}, pt: {} };
let lang = 'fr';

export const setLang = (l) => { lang = l === 'fr' || DICT[l] ? l : 'fr'; document.documentElement.lang = lang; };

export function addTexts(rows) {
  for (const [fr, ...tr] of rows) ORDER.forEach((l, i) => { DICT[l][fr] = tr[i]; });
}

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));

export const t = (fr, vars) => fill(DICT[lang]?.[fr] ?? fr, vars);

/** Texte venu du serveur, déjà complété en français : retrouve le modèle, puis le traduit. */
export function ts(text) {
  const d = DICT[lang];
  if (!d || !text) return text || '';
  if (d[text]) return d[text];
  for (const key of Object.keys(d)) {
    if (!key.includes('{')) continue;
    const names = [];
    const re = key.split(/\{(\w+)\}/).map((p, i) => (i % 2 ? (names.push(p), '(.+)') : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
    const m = new RegExp(`^${re}$`).exec(text);
    if (m) return fill(d[key], Object.fromEntries(names.map((n, i) => [n, ts(m[i + 1])])));
  }
  return text;
}
