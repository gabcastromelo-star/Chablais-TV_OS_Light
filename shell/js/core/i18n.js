// Traductions de l'interface (TV et téléphone). La clé est le texte français, avec des repères
// nommés : t('Connexion à {nom}…', { nom }). « contexte::Texte » distingue deux sens d'un même mot.
// Le fichier de la langue est chargé avant tout le reste (await au premier niveau) : les modules
// peuvent appeler t() dès leur chargement.

export const LANGUAGES = [['fr', 'Français'], ['en', 'English'], ['de', 'Deutsch'], ['it', 'Italiano'],
  ['es', 'Español'], ['pt', 'Português'], ['nl', 'Nederlands'], ['zh', '中文']];
const LOCALES = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE', it: 'it-IT', es: 'es-ES', pt: 'pt-PT', nl: 'nl-NL', zh: 'zh-CN' };

export let lang = 'fr';          // langue affichée
export let chosen = 'fr';        // langue réglée (différente tant qu'elle n'est pas téléchargée)
export let locale = 'fr-FR';     // dates, nombres, tri
export let localeCH = 'fr-CH';   // dates « à la suisse » en français
let dict = {};
let patterns = null;

// marque un texte d'un tableau, traduit plus tard avec t() ou tr()
export const N_ = (key) => key;

const source = (key) => key.replace(/^[^:{}]*::/, '');
const fill = (text, params) => (params ? text.replace(/\{(\w+)\}/g, (m, n) => (n in params ? params[n] : m)) : text);

export function t(key, params) {
  return fill(Object.hasOwn(dict, key) ? dict[key] : source(key), params);
}

// une traduction n'est jamais lue comme du HTML : tx() l'échappe avant un innerHTML
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const tx = (key, params) => esc(t(key, params));

// mise en forme limitée à <b>gras</b> et <br>, construite élément par élément
export function rich(text) {
  let bold = false;
  return String(text).split(/(<\/?b>|<br>)/).map((part) => {
    if (part === '<br>') return document.createElement('br');
    if (part === '<b>' || part === '</b>') { bold = part === '<b>'; return ''; }
    if (!bold) return part;
    const b = document.createElement('b');
    b.textContent = part;
    return b;
  });
}

// message reçu en français (serveur, scripts d'installation et de mise à jour) : traduit s'il est connu,
// y compris avec une partie variable (« Échec à l'étape « Formatage » »)
export function tr(msg) {
  if (lang === 'fr' || typeof msg !== 'string' || !msg) return msg;
  if (Object.hasOwn(dict, msg)) return dict[msg];
  patterns = patterns || Object.keys(dict)
    .filter((k) => k.includes('{') && k.replace(/\{\w+\}/g, '').replace(/[^\p{L}]/gu, '').length >= 3)
    .sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
    .map((key) => {
      const names = [];
      const re = source(key).split(/\{(\w+)\}/).map((part, i) => {
        if (i % 2) { names.push(part); return '(.+?)'; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }).join('');
      return [new RegExp(`^${re}$`, 's'), names, key];
    });
  for (const [re, names, key] of patterns) {
    const m = msg.match(re);
    if (m) return t(key, Object.fromEntries(names.map((n, i) => [n, tr(m[i + 1])])));
  }
  return msg;
}

// décimales et séparateurs de la langue
export const num = (n, digits = 0) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });

export function setLang(code, table = {}) {
  lang = LOCALES[code] ? code : 'fr';
  locale = LOCALES[lang];
  localeCH = lang === 'fr' ? 'fr-CH' : locale;
  dict = table;
  patterns = null;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang === 'pt' ? 'pt-PT' : lang;
}

export const words = () => dict;

// code absent : la langue réglée sur la TV
export async function fetchLang(code) {
  const r = await fetch('/api/i18n' + (code ? `?lang=${code}` : ''));
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

try {
  const d = await fetchLang();
  chosen = d.lang;
  setLang(d.shown, d.dict);
} catch { /* serveur pas prêt : français */ }
