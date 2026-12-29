/* =========================================================================
   foodbase.js — the food table that ships with the app: 7,140 foods of the German
   nutrient database (Bundeslebensmittelschlüssel 4.0, Max Rubner-Institut, CC BY 4.0),
   shortened by tools/build-foods.mjs to names, kcal and protein per 100 g.

   The file is loaded when somebody first types a food; nothing is asked from outside.
   The names are German and English – for every other language the table stays silent and
   the estimate works as before (own table, then Open Food Facts if switched on).

   DOM-free. Search = the person chooses; exactFood = the name says it unmistakably.
   ========================================================================= */

import { locale } from './i18n.js';
import { bare, fold } from './food.js';

const FILE = './assets/foods/bls.json';
const LANGS = ['de', 'en'];

/** Column of the current language in the table, or -1 (the table has no names in this language). */
const column = () => LANGS.indexOf(String(locale()).slice(0, 2));
/** Does the food table speak the person's language? */
export const foodTableAvailable = () => column() >= 0;

let rows = null, loading = null;
const indexes = new Map();   // column → index, built on first use

/** Hand over the rows directly (loader and tests); null forgets them. */
export function setFoods(list) { rows = list; loading = null; indexes.clear(); }

/** Load the table once; false if it cannot be reached (the next call tries again). */
export function loadFoods() {
  if (rows) return Promise.resolve(true);
  loading ||= fetch(FILE)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`foods: ${r.status}`))))
    // Something else than the table (a sign-in page of the network, an empty answer) counts as not reachable.
    .then((data) => { if (!Array.isArray(data && data.foods)) throw new Error('foods: no table'); setFoods(data.foods); return true; })
    .catch(() => { loading = null; return false; });
  return loading;
}

/* ---- Index ---- */

const plain = (s) => bare(s).replace(/ß/g, 'ss');
const wordsOf = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const squash = (s) => wordsOf(s).join('');
// The state in which a food is weighed is no part of its everyday name: “Aubergine” is “Aubergine roh”.
const RAW = [/,? roh$/, /,? raw$/], COOKED = ['gekocht', 'boiled'];

// Words that only say what is in, on or around a food (“Laugenbrezel mit Butter”, “Couscous with butter”) or that are the
// front part of a hyphenated name (“Quark-Plunder”): there the food is something else.
const JOIN = [new Set(['mit', 'in', 'aus', 'für', 'ohne', 'und', 'auf', 'von', 'überzogen', 'gefüllt']), new Set(['with', 'in', 'from', 'for', 'without', 'and', 'on', 'of', 'coated', 'filled'])];
const PREPARED = /^(raw|boiled|baked|grilled|stewed|poached|smoked|salted|fried|roasted|steamed|braised|canned|dried|deep|frozen|fresh|peeled|unpeeled|mature|red|white|mild|low|skimmed|half|min|max|dry|sweet|medium|whole)$/;
function sideWords(text, col) {
  let behind = false;
  return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => {
    if (JOIN[col].has(m[0]) || text[m.index - 1] === '(') behind = true;
    const after = text.slice(m.index + m[0].length);
    if (behind || /^-\p{L}/u.test(after)) return true;
    // English compounds: the food is the last noun (“Potato gratin” is no potato) – unless only the way it was prepared follows.
    const next = col === 1 && after.match(/^ (\p{L}+)/u);
    return !!next && !PREPARED.test(next[1]) && !JOIN[1].has(next[1]);
  });
}

function index() {
  const col = column();
  if (!rows || col < 0) return null;
  let ix = indexes.get(col);
  if (ix) return ix;
  const foods = [], exact = new Map();
  const key = (name, food, weak) => { const k = squash(fold(name)); if (k && (!exact.has(k) || (!weak && exact.get(k).weak))) exact.set(k, { food, weak }); };
  const kcal = new Map(rows.map((r) => [squash(fold(r[col])), r[2]]));
  // Maize, millet, rice noodles: dry they have two to four times the calories of the cooked food, so the bare name
  // says neither – the person chooses.
  const swells = (base, raw) => { const cooked = kcal.get(squash(fold(base)) + COOKED[col]); return cooked > 0 && raw > 1.7 * cooked; };
  for (const r of rows) {
    const name = r[col], food = { name, kcal100: r[2], protein100: r[3] };
    // Two spellings of every word: as written and without accents, so “doner” finds “Döner”
    // while “öl” does not find “Oliven”.
    const text = fold(name), written = wordsOf(text);
    foods.push({ food, written, plain: written.map(plain), side: sideWords(text, col), text, joined: written.join(''), joinedPlain: plain(written.join('')) });
    key(name, food, false);
    const base = name.replace(RAW[col], '');
    if (base !== name && !swells(base, r[2])) key(base, food, true);
    // “Eiweißbrot/Proteinbrot”: two names of one food.
    if (/^[^\s,()/]+\/[^\s,()/]+$/.test(base)) base.split('/').forEach((part) => key(part, food, true));
  }
  indexes.set(col, ix = { foods, exact });
  return ix;
}

/* ---- Search ---- */

// What everyday words mean in the table, alternatives separated by “|”. The singular is enough where a plural only adds
// letters (see forms). What swells while cooking comes cooked first: that is what people eat, and dry rice has three times
// the calories.
const PASTA = ['teigwaren gekocht|teigwaren roh', 'pasta boiled|pasta raw'];
const EVERYDAY = [
  {
    ei: 'hühnerei', eier: 'hühnerei', reis: 'reis gekocht|reis poliert roh', nudel: PASTA[0], pasta: PASTA[0], spaghetti: PASTA[0], penne: PASTA[0],
    makkaroni: PASTA[0], kartoffel: 'kartoffel gekocht|kartoffel roh', linse: 'linse gekocht|linse reif', kichererbse: 'kichererbse gekocht|kichererbse reif',
    mais: 'zuckermais|mais gekocht', paprika: 'gemüsepaprika', brokkoli: 'broccoli', zwiebel: 'speisezwiebel', blaubeere: 'heidelbeere', traube: 'weintraube',
    kirsche: 'süßkirsche|sauerkirsche', rosine: 'rosine sultanine', obstsalat: 'fruchtsalat', ingwer: 'ingwerwurzel',
    huhn: 'hähnchen', hühnchen: 'hähnchen', hühnerbrust: 'hähnchen brust', putenbrust: 'pute brust', gehacktes: 'hackfleisch', schinken: 'kochschinken',
    milch: 'vollmilch frisch|milch fettarm frisch', sojamilch: 'sojadrink', hafermilch: 'haferdrink', mandelmilch: 'mandeldrink', reismilch: 'reisdrink',
    sahne: 'schlagsahne|saure sahne', quark: 'magerquark|speisequark', käse: 'schnittkäse|gouda', hüttenkäse: 'körniger frischkäse',
    brot: 'mischbrot|vollkornbrot', brötchen: 'weizenbrötchen|roggenbrötchen', toast: 'toastbrot', mehl: 'weizen mehl|weizen vollkornmehl', granola: 'knuspermüsli',
    öl: 'olivenöl|rapsöl', marmelade: 'konfitüre|marmelade', eis: 'vanilleeis|schokoladeneis', gummibärchen: 'fruchtgummi gummibonbon|fruchtgummi',
    wasser: 'trinkwasser', tee: 'schwarztee|kräutertee', cola: 'colagetränk', wein: 'rotwein|weißwein',
  },
  {
    egg: 'chicken egg', eggs: 'chicken egg', cooked: 'boiled', rice: 'white rice boiled|white rice raw', pasta: PASTA[1], noodle: PASTA[1], spaghetti: PASTA[1], penne: PASTA[1], macaroni: PASTA[1],
    potato: 'potato peeled boiled|potato peeled raw', lentil: 'lentil boiled|lentil mature', chickpea: 'chick pea boiled|chick pea mature', pea: 'pea green', peas: 'pea green',
    corn: 'sweetcorn|maize', eggplant: 'aubergine', zucchini: 'courgette', cilantro: 'coriander', arugula: 'rocket', ginger: 'ginger root',
    chicken: 'chicken breast|chicken meat', turkey: 'turkey breast|turkey meat', duck: 'duck meat', mince: 'minced meat', ham: 'pork ham',
    milk: 'whole milk fresh|milk low fat fresh', 'soy milk': 'soya drink', 'oat milk': 'oat drink', 'almond milk': 'almond drink', 'rice milk': 'rice drink',
    cream: 'whipping cream', 'cream cheese': 'cream cheese preparation', cheese: 'semi hard cheese|gouda', yogurt: 'yoghurt', flour: 'wheat flour',
    oat: 'oat flakes', oats: 'oat flakes', oatmeal: 'oat flakes', oil: 'olive oil|rapeseed oil', sugar: 'sugar white|sugar brown', fries: 'french fries', crisps: 'potato crisps',
    water: 'drinking water', tea: 'black tea', coke: 'cola', wine: 'red wine|white wine',
  },
];
const SAID = /^(roh|gekocht|gebraten|gebacken|gegrillt|raw|boiled|cooked|fried|baked|grilled)/;
/** The words of the table for a typed everyday word or phrase: the queries to try, or null. */
function meanings(words, col) {
  const known = (w) => Object.hasOwn(EVERYDAY[col], w), phrase = words.join(' ');
  if (known(phrase)) return EVERYDAY[col][phrase].split('|');
  for (const [i, w] of words.entries()) {
    const form = forms(w, col).find(known);
    if (!form) continue;
    // “rohe Kartoffeln”: what the person says about it counts, not what usually comes first.
    const said = words.some((x, k) => k !== i && SAID.test(x));
    const kinds = EVERYDAY[col][form].split('|').map((kind) => (said ? kind.replace(/ (roh|gekocht|raw|boiled)$/, '') : kind));
    return [...new Set(kinds)].map((kind) => words.map((x, k) => (k === i ? kind : x)).join(' '));
  }
  return null;
}
// Ingredients, offal and stock forms nobody means who types only the main word: behind the food itself.
const ASIDE = [
  /mehl|stärke|kleie|griess|grieß|pulver|getrocknet|trockenprodukt|tiefgefroren|konserve|herz|leber|magen|lunge|niere|hirn|blut|zunge|innereien|knochen|fettgewebe|talg|muskelfleisch|mariniert|glutenfrei|laktosefrei|beikost/,
  /flour|starch|bran|semolina|powder|dried|frozen|canned|heart|liver|stomach|lung|kidney,|brain|blood|tongue|giblets|bone|fatty tissue|tallow|muscle meat|marinated|gluten-free|lactose-free|complementary/,
];
// How a food was prepared is what people choose by – it does not make a name “longer”.
// Neither do fat contents (“mind. 3,5 % Fett i. Tr.”).
const STATE = /^(roh|gekocht|raw|boiled|cooked|\d+|mind|max|bis|fett|i|tr|min|fat|dry|matter)$/;

const ENDINGS = [['en', 'er', 'es', 'n', 'e', 's'], ['es', 's']];
/** A typed word and its plain forms (“Bananen” → “Banane”, “gekochte” → “gekocht”). */
function forms(token, col) {
  const out = [token];
  if (/^roh(e|er|es|en)$/.test(token)) out.push('roh');
  for (const end of ENDINGS[col]) if (token.endsWith(end) && token.length - end.length >= 4) out.push(token.slice(0, -end.length));
  if (col === 1 && token.endsWith('ies') && token.length > 5) out.push(token.slice(0, -3) + 'y');
  // Plural by umlaut: “Äpfel” → “Apfel”. Short words stay as they are (“Öl”).
  if (col === 0 && token.length > 3) out.push(...out.filter((x) => plain(x) !== x).map(plain));
  return out;
}

/** How well a typed word fits a food: 0 the whole word … 4 somewhere inside; -1 not at all. `at` = position of the word. */
function fit(token, words) {
  let best = -1, at = 0;
  const take = (cost, i) => { if (best < 0 || cost < best) { best = cost; at = i; } };
  words.forEach((w, i) => {
    if (w === token) return take(0, i);
    // “Haferflocken” for “Hafer Flocken”: the table writes many compounds apart.
    if (token.length > w.length && w.length > 2 && token.startsWith(w)) {
      let joined = w;
      for (let k = i + 1; k < words.length && joined.length < token.length; k++) joined += words[k];
      if (joined.startsWith(token)) return take(joined === token ? 0 : 1, i);
    }
    if (w.startsWith(token)) return take(1.5, i);
    if (token.length >= 2 && w.endsWith(token)) return take(2, i);
    if (token.length >= 4 && w.includes(token)) return take(4, i);
    return undefined;
  });
  return best < 0 ? null : { cost: best, at };
}

function score(entry, tokens, aside) {
  // Cheap check first: most of the 7,140 names do not contain the letters at all.
  if (!tokens.every((variants) => variants.some((v) => entry.joined.includes(v) || entry.joinedPlain.includes(v)))) return null;
  let cost = 0, first = Infinity;
  const hitAt = new Set();
  for (const variants of tokens) {
    let best = null;
    for (const v of variants) {
      // Typed with an umlaut or accent → compare as written; typed without → accents do not matter.
      const hit = fit(v, plain(v) === v ? entry.plain : entry.written);
      if (hit && (!best || hit.cost < best.cost)) best = hit;
    }
    if (!best) return null;
    cost += best.cost + (entry.side[best.at] ? 1.5 : 0); first = Math.min(first, best.at); hitAt.add(best.at);
  }
  const rest = entry.written.filter((w, i) => !hitAt.has(i) && !STATE.test(w)).length;
  return cost * 6 + Math.min(first, 4) * 2 + rest * 1.5 + (aside.test(entry.text) ? 6 : 0) + entry.text.length / 200;
}

function find(query, ix, col) {
  const words = wordsOf(fold(query));
  if (!words.length || !words.some((w) => w.length >= 2)) return [];
  const tokens = words.map((w) => forms(w, col));
  const hits = [];
  ix.foods.forEach((entry, i) => { const s = score(entry, tokens, ASIDE[col]); if (s !== null) hits.push({ s, i, entry }); });
  return hits.sort((a, b) => a.s - b.s || a.i - b.i).map((h) => h.entry.food);
}

/**
 * Foods whose name contains every typed word, best first: [{ name, kcal100, protein100 }].
 * Empty while the table is not loaded or has no names in the current language.
 */
export function searchFoods(query, limit = 8) {
  const ix = index(), col = column();
  if (!ix) return [];
  const own = find(query, ix, col), kinds = meanings(wordsOf(fold(query)), col);
  if (!kinds) return own.slice(0, limit);
  // An everyday word: the foods it usually means first, then what carries the word itself.
  const share = Math.ceil((limit - 3) / kinds.length);
  const meant = [...new Set(kinds.flatMap((kind) => find(kind, ix, col).slice(0, share)))];
  return [...meant, ...own.filter((f) => !meant.includes(f))].slice(0, limit);
}

/**
 * The food a name means unmistakably – the full name of the table, the name without “roh”/“raw”, the same in
 * singular or plural – or null. For estimates without a choice; “Reis” or “Brot” alone is no such name.
 */
export function exactFood(name) {
  const ix = index(), col = column();
  if (!ix) return null;
  const k = squash(fold(name));
  if (!k) return null;
  for (const form of [k, ...forms(k, col).slice(1)]) if (ix.exact.has(form)) return ix.exact.get(form).food;
  // The other way round: typed in the singular, the table has the plural (“Reiswaffel” → “Reiswaffeln”).
  for (const end of ENDINGS[col]) if (k.length >= 4 && ix.exact.has(k + end)) return ix.exact.get(k + end).food;
  return null;
}

/** kcal and protein of a chosen amount in grams (0 kcal is a value: water, tea); null without a usable amount. */
export function foodPortion(food, grams) {
  const g = Number(String(grams).replace(',', '.'));
  if (!food || !(g > 0) || g > 5000) return null;
  return {
    kcal: Math.round((food.kcal100 * g) / 100),
    protein: food.protein100 == null ? null : Math.round((food.protein100 * g) / 10) / 10,
  };
}
