/* The food table inside the app (German nutrient database BLS 4.0): the file itself, the search
   with everyday words, the exact name for estimates, and choosing foods in both forms. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../js/storage.js';
import { setLocale, t } from '../js/i18n.js';
import { curatedNutrition, estimateNutrition } from '../js/energy.js';
import { exactFood, foodPortion, foodTableAvailable, loadFoods, searchFoods, setFoods } from '../js/foodbase.js';
import { tableLookup } from '../js/food-picker.js';
import { openQuickEaten, render, splitFoods } from '../js/nutrition.js';
import { NOTICE, fileText, value } from '../tools/build-foods.mjs';

const text = readFileSync(new URL('../assets/foods/bls.json', import.meta.url), 'utf8');
const file = JSON.parse(text);
const doc = globalThis.document;
const realFetch = globalThis.fetch;
const names = (query, n = 8) => searchFoods(query, n).map((f) => f.name);
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

beforeEach(async () => {
  localStorage.clear();
  store.clearActiveUser();
  store.saveFamily({ members: [{ id: 'u-1', name: 'Test', role: 'admin' }], settings: {}, pantry: [] });
  await store.login('u-1', '');
  setFoods(file.foods);
});
afterEach(async () => { globalThis.fetch = realFetch; setFoods(null); await setLocale('de'); });

function shell() {
  doc.body.childNodes = [];
  for (const id of ['modal-root', 'toast-root', 'header-title', 'header-subtitle', 'header-back', 'header-actions', 'view']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
  }
  return doc.getElementById('modal-root');
}
const type = async (field, value) => { field.value = value; field.dispatchEvent({ type: 'input', target: field }); await settle(); };
const button = (root, re) => root.querySelectorAll('button').find((b) => re.test(b.textContent));
const hitButtons = (root) => root.querySelectorAll('button').filter((b) => b.className === 'food-hit');

/* ---- The file ---- */

test('the file: 7,140 foods with both names, plausible values, source, licence and note about changes', () => {
  assert.equal(file.foods.length, 7140);
  for (const [de, en, kcal, protein] of file.foods) {
    assert.ok(de && en && de === de.trim() && en === en.trim(), de);
    assert.ok(Number.isInteger(kcal) && kcal >= 0 && kcal <= 905, `${de}: ${kcal} kcal`);
    assert.ok(protein === null || (protein >= 0 && protein <= 100), `${de}: ${protein} g`);
  }
  assert.equal(new Set(file.foods.map((f) => f[0])).size, 7140, 'every German name once');
  assert.match(file.source, /Max Rubner-Institut \(2025\).*DOI: 10\.25826\/Data20251217-134202-0/);
  assert.equal(file.license, 'CC BY 4.0');
  assert.match(file.changes, /Shortened/);
});

test('the file is what the build tool writes (not edited by hand)', () => {
  assert.equal(text, fileText(file.foods));
  assert.equal(file.source, NOTICE.source);
});

test('build tool: traces and values below the detection limit are 0, “no data” is not', () => {
  assert.equal(value('12.5'), 12.5);
  for (const x of ['TR', '<LOD', '<LOQ', '<LOD or <LOQ', '0']) assert.equal(value(x), 0, x);
  for (const x of ['-', '', undefined]) assert.equal(value(x), null, String(x));
  assert.throws(() => value('viel'), /unknown value/);
});

/* ---- Search ---- */

test('search: everyday words find the food itself first', () => {
  const first = {
    ei: 'Hühnerei roh', Eier: 'Hühnerei roh', Reis: 'Reis gekocht', Bananen: 'Banane roh', Äpfel: 'Apfel roh', Haferflocken: 'Hafer Flocken',
    Nudeln: 'Teigwaren eifrei, gekocht', Schokolade: 'Schokolade', Vollkornbrot: 'Vollkornbrot', Pommes: 'Pommes frites', Öl: 'Olivenöl', Lachs: 'Lachs roh',
    Milch: 'Vollmilch frisch, 3,5 % Fett, pasteurisiert', Cola: 'Colagetränk koffeinfrei', Kartoffeln: 'Kartoffel geschält, gekocht', Linsen: 'Linse reif, gekocht',
    Sahne: 'Schlagsahne mind. 36 % Fett', Brokkoli: 'Broccoli roh', Hafermilch: 'Haferdrink ungesüßt', Paprika: 'Gemüsepaprika rot, roh', Blaubeeren: 'Heidelbeere roh', Skyr: 'Skyr, Frischkäse < 10 % Fett i. Tr.',
  };
  for (const [query, want] of Object.entries(first)) assert.equal(names(query)[0], want, query);
  assert.ok(names('gekochte Kartoffeln').every((n) => /kartoffel/i.test(n) && /gekocht/.test(n)), 'every typed word counts');
  assert.deepEqual(names('doner'), names('Döner'), 'without the umlaut too');
  assert.ok(names('Ol', 500).some((n) => /^Oliven /.test(n)));
  assert.ok(!names('Öl', 500).some((n) => /^Oliven /.test(n)), 'with the umlaut it is no olive');
  assert.ok(names('Öl', 500).includes('Sojaöl'), 'but every oil');
});

test('search: what swells while cooking is offered cooked first and dry as well', () => {
  for (const q of ['Reis', 'Nudeln', 'Spaghetti', 'Linsen', 'Kichererbsen', 'Kartoffeln']) {
    const hits = searchFoods(q, 5);
    assert.match(hits[0].name, /gekocht/, q);
    assert.ok(hits.some((f) => !/gekocht|gebacken|gebraten/.test(f.name)), `${q}: the raw or dry one is there too (recipes)`);
  }
  assert.match(names('rohe Kartoffeln')[0], /^Kartoffel .*roh$/, 'what the person says about it counts');
});

test('search: letters inside other words do not come first (Preiselbeere, Limburger, eifrei)', () => {
  assert.ok(!names('reis').some((n) => /Preisel/.test(n)));
  assert.ok(!names('burger', 5).some((n) => /Limburger|Rauchfleisch/.test(n)));
  assert.ok(!names('ei', 5).some((n) => /eifrei|Brei/.test(n)));
});

test('search: a food comes before dishes that only contain it', () => {
  for (const q of ['Butter', 'Quark', 'Joghurt', 'Hackfleisch']) assert.doesNotMatch(names(q)[0], / mit |-/, q);
  for (const q of ['Speck', 'Rosinen', 'Sahne', 'Paprika']) assert.ok(!names(q, 3).some((n) => / mit \p{Lu}/u.test(n)), q);
  assert.doesNotMatch(names('Hähnchen')[0], /Herz|Leber|Magen/);
  assert.match(names('Hähnchen Leber')[0], /Leber/, 'unless it is asked for');
});

test('search in English: names, plurals and compounds (the food is the last noun)', async () => {
  await setLocale('en');
  const first = { egg: 'Chicken egg raw', eggs: 'Chicken egg raw', rice: 'White rice boiled', apple: 'Apple raw', strawberries: 'Strawberry raw', potato: 'Potato peeled, boiled', eggplant: 'Aubergine raw', oats: 'Oat flakes', 'oat milk': 'Oat drink unsweetened', 'cooked rice': 'Rice boiled' };
  for (const [query, want] of Object.entries(first)) assert.equal(names(query)[0], want, query);
  assert.ok(!names('chocolate', 4).some((n) => /rusk|sauce|pudding/.test(n)));
});

test('search: nothing for one letter, nonsense or before the table is there', () => {
  assert.deepEqual(names('e'), []);
  assert.deepEqual(names('xyzzy'), []);
  setFoods(null);
  assert.deepEqual(names('Reis'), []);
  assert.equal(exactFood('Banane'), null);
});

test('no names in the other languages: no search, nothing is loaded for an estimate', async () => {
  assert.equal(foodTableAvailable(), true);
  await setLocale('fr');
  assert.equal(foodTableAvailable(), false);
  assert.deepEqual(names('banane'), []);
  assert.equal(exactFood('banane'), null);
});

/* ---- Exact names and estimates ---- */

test('exact name: with or without “roh”, singular or plural, written together or apart', () => {
  for (const [typed, want] of [['Aubergine', 'Aubergine roh'], ['Auberginen', 'Aubergine roh'], ['aubergine roh', 'Aubergine roh'], ['Haferflocken', 'Hafer Flocken'],
    ['Reis poliert, roh', 'Reis poliert, roh'], ['Proteinbrot', 'Eiweißbrot/Proteinbrot'], ['Kartoffelstick', 'Kartoffelsticks']]) assert.equal(exactFood(typed)?.name, want, typed);
  for (const dry of ['Mais', 'Hirse', 'Reisnudeln', 'Wildreis', 'Buchweizen']) assert.equal(exactFood(dry), null, `“${dry}” dry or cooked? A factor of two to four`);
  assert.equal(exactFood('Mais roh').kcal100, 336, 'said clearly it counts');
  for (const vague of ['Reis', 'Brot', 'Kaffee', 'Käse', '']) assert.equal(exactFood(vague), null, `“${vague}” could be many things`);
});

test('estimate: an exact name brings the value of the table, without the check meant for search results', () => {
  assert.equal(estimateNutrition(['200 g Aubergine']).kcal, 240, 'before: the flat 1.2 kcal per g');
  assert.equal(estimateNutrition(['200 g Aubergine'], tableLookup).kcal, 40);
  assert.equal(estimateNutrition(['500 ml Kölsch']).kcal, 4400, 'before: “öl” inside a word');
  assert.equal(estimateNutrition(['500 ml Kölsch'], tableLookup).kcal, 190);
  assert.deepEqual(estimateNutrition(['100 g Hähnchen Flügel, mit Haut, roh'], tableLookup), { kcal: 200, protein: 18 });
});

test('estimate: the own table keeps its everyday words (dates are dried dates), spices still do not count', () => {
  for (const x of ['100 g Datteln', '100 g Haferflocken', '10 g Knoblauch', '5 g Curry', '2 Eier']) assert.deepEqual(estimateNutrition([x], tableLookup), estimateNutrition([x]), x);
  assert.equal(estimateNutrition(['150 g Curry-Bratwurst'], tableLookup).kcal > 250, true, 'a dish named after a spice does count');
});

test('eaten: what swells while cooking counts as cooked, as an ingredient it stays dry', () => {
  const eaten = (x) => estimateNutrition([x], tableLookup, { eaten: true });
  for (const [x, dry, cooked] of [['250 g Reis', 880, 300], ['200 g Nudeln', 720, 290], ['200 g Vollkornnudeln', 680, 260], ['100 g Quinoa', 360, 110],
    ['100 g Couscous', 350, 160], ['200 g Grießbrei', 700, 220], ['200 g Nudelsalat', 720, 290]]) {
    assert.equal(estimateNutrition([x], tableLookup).kcal, dry, x);
    assert.equal(eaten(x).kcal, cooked, x);
    assert.equal(eaten(x).cooked, true, `${x}: the form can say that this was assumed`);
  }
  assert.equal(eaten('250 g Reis').protein, 8);
  for (const x of ['100 g Linsen', '40 g Haferflocken', '100 g Mehl', '200 g Kartoffeln', '1 Banane']) assert.deepEqual(eaten(x), estimateNutrition([x], tableLookup), x);
  assert.equal(estimateNutrition(['200 g Skyr', '250 g Reis'], null, { eaten: true }).cooked, true, 'one of several');
});

test('eaten: the name decides when it says how the food was weighed or is a dry product', () => {
  const eaten = (x) => estimateNutrition([x], null, { eaten: true });
  for (const x of ['100 g Reis roh', '100 g ungekochter Reis', '100 g Trockennudeln', '100 g Reiswaffeln', '100 g Reismehl', '100 g Reiscracker', '100 g Puffreis']) {
    assert.deepEqual(eaten(x), estimateNutrition([x]), x);
    assert.ok(eaten(x).kcal >= 350, x);
  }
  // Said by the person: no assumption, and it counts in a recipe as well.
  for (const r of [eaten('250 g gekochter Reis'), estimateNutrition(['250 g gekochter Reis'])]) assert.deepEqual(r, { kcal: 300, protein: 8 });
});

test('eaten: cooked and raw in every language of the app', () => {
  const kcal = (x, eaten) => estimateNutrition([`250 g ${x}`], null, { eaten }).kcal;
  for (const [lang, bare, cooked, raw, product] of [
    ['de', 'Reis', 'gekochter Reis', 'roher Reis', 'Reiswaffeln'], ['en', 'rice', 'cooked rice', 'raw rice', 'rice cakes'], ['fr', 'riz', 'riz cuit', 'riz cru', 'galettes de riz'],
    ['es', 'arroz', 'arroz cocido', 'arroz crudo', 'tortitas de arroz'], ['it', 'riso', 'riso cotto', 'riso crudo', 'gallette di riso'],
    ['pt-BR', 'arroz', 'arroz cozido', 'arroz cru', 'biscoitos de arroz'], ['nl', 'rijst', 'gekookte rijst', 'ongekookte rijst', 'rijstwafels'],
  ]) {
    assert.deepEqual([kcal(bare, true), kcal(cooked, true), kcal(raw, true), kcal(product, true)], [300, 300, 880, 880], `${lang}: eaten`);
    assert.deepEqual([kcal(bare, false), kcal(cooked, false), kcal(raw, false)], [880, 300, 880], `${lang}: ingredient`);
  }
});

test('log what you ate: rice counts as cooked and the form says so; “raw” switches it off – in the words the form names', async () => {
  for (const [lang, text] of [['de', '250 g Reis'], ['en', '250 g rice'], ['fr', '250 g de riz'], ['es', '250 g de arroz'], ['it', '250 g di riso'], ['pt-BR', '250 g de arroz'], ['nl', '250 g rijst']]) {
    await setLocale(lang);
    const root = shell();
    openQuickEaten();
    const field = root.querySelectorAll('input')[0], note = t('nutrition.estCooked');
    await type(field, text);
    assert.match(root.textContent, /≈ 300\s*kcal/, lang);
    assert.ok(root.textContent.includes(note), `${lang}: says so`);
    await type(field, `${text} ${note.match(/[„“«]\s?([^„“”«»]+?)\s?[“”»]/)[1]}`);
    assert.match(root.textContent, /≈ 880\s*kcal/, `${lang}: ${field.value}`);
    assert.ok(!root.textContent.includes(note), lang);
  }
});

test('portion: grams, decimal comma, 0 kcal is a value, no portion without an amount', () => {
  assert.deepEqual(foodPortion({ kcal100: 117, protein100: 2.6 }, '250'), { kcal: 293, protein: 6.5 });
  assert.deepEqual(foodPortion({ kcal100: 0, protein100: null }, 300), { kcal: 0, protein: null });
  assert.equal(foodPortion({ kcal100: 50, protein100: 1 }, '12,5').kcal, 6);
  for (const g of ['', '0', '-5', 'x', 6000]) assert.equal(foodPortion({ kcal100: 50, protein100: 1 }, g), null, String(g));
});

test('a decimal comma does not separate foods (“0,5 l Milch” was 5 litres)', () => {
  assert.deepEqual(splitFoods('0,5 l Milch, 1 Banane'), ['0,5 l Milch', '1 Banane']);
  assert.deepEqual(splitFoods('200 g Skyr,1 Banane'), ['200 g Skyr', '1 Banane']);
  assert.equal(estimateNutrition(splitFoods('0,5 l Milch')).kcal, 320);
});

/* ---- Loading ---- */

test('loading: once from the own server; after a failure the next attempt tries again', async () => {
  setFoods(null);
  const calls = [];
  let answer = () => { throw new Error('offline'); };
  globalThis.fetch = async (url) => { if (/foods/.test(url)) calls.push(String(url)); return answer(); };   // the store may sync meanwhile
  assert.equal(await loadFoods(), false);
  answer = () => ({ ok: false, status: 404, json: async () => ({}) });
  assert.equal(await loadFoods(), false);
  answer = () => ({ ok: true, status: 200, json: async () => ({ hello: 'sign in' }) });
  assert.equal(await loadFoods(), false, 'a page that is not the table');
  answer = () => ({ ok: true, status: 200, json: async () => file });
  assert.deepEqual(await Promise.all([loadFoods(), loadFoods()]), [true, true]);
  assert.equal(await loadFoods(), true);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((u) => u === './assets/foods/bls.json'));
});

/* ---- “Log what you ate” ---- */

test('log what you ate: type, choose, set grams, save – exact and with a readable title', async () => {
  const root = shell();
  openQuickEaten();
  const field = root.querySelectorAll('input')[0];
  await type(field, '250 g Reis');
  const hit = hitButtons(root).find((b) => /^Reis poliert, gekocht/.test(b.textContent));
  assert.match(hit.textContent, /117\skcal je 100\sg/);
  assert.match(root.textContent, /Max Rubner-Institut \(CC BY 4\.0\)/, 'source at the values');
  hit.click();
  await settle();
  assert.equal(field.value, '', 'the typed food moved into the list');
  assert.equal(hitButtons(root).length, 0, 'the hits are gone');
  const grams = root.querySelectorAll('input').find((i) => /Menge in Gramm: Reis poliert/.test(i.getAttribute('aria-label') || ''));
  assert.equal(grams.value, '250', 'the typed amount is taken over');
  assert.match(root.textContent, /293 kcal/);
  assert.doesNotMatch(root.textContent, /≈/, 'chosen = not a rough estimate');
  await type(grams, '200');
  assert.match(root.textContent, /234 kcal/);
  await type(field, '1 Banane');
  assert.match(root.textContent, /≈ \d+ kcal/, 'free text next to it stays an estimate');
  button(root, /^Erfassen$/).click();
  const d = store.get('diary')[0];
  assert.equal(d.title, '200 g Reis poliert, gekocht, 1 Banane');
  assert.equal(d.kcal, 234 + estimateNutrition(['1 Banane'], tableLookup).kcal);
});

test('log what you ate: the last food of the line is chosen, the rest stays; removing works; an empty amount is not saved', async () => {
  const root = shell();
  openQuickEaten();
  const field = root.querySelectorAll('input')[0];
  await type(field, '200 g Skyr und Trinkwasser');
  hitButtons(root)[0].click();
  await settle();
  assert.equal(field.value, '200 g Skyr, ');
  const grams = root.querySelectorAll('input').find((i) => /Trinkwasser/.test(i.getAttribute('aria-label') || ''));
  assert.equal(grams.value, '100', 'no amount typed: 100 g to start with');
  await type(grams, '');
  button(root, /^Erfassen$/).click();
  assert.equal(store.get('diary').length, 0, 'nothing is saved without an amount');
  root.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Trinkwasser entfernen').click();
  button(root, /^Erfassen$/).click();
  assert.equal(store.get('diary')[0].title, '200 g Skyr');
});

test('log what you ate: hidden calorie numbers stay hidden in hits and choice', async () => {
  store.setSetting('hideCalorieNumbers', true);
  const root = shell();
  openQuickEaten();
  await type(root.querySelectorAll('input')[0], 'Banane');
  assert.ok(hitButtons(root).length > 0);
  assert.doesNotMatch(root.textContent, /kcal/);
  hitButtons(root)[0].click();
  await settle();
  assert.doesNotMatch(root.textContent, /kcal/);
  button(root, /^Erfassen$/).click();
  assert.equal(store.get('diary')[0].kcal, 79, 'the balance still knows');
});

test('log what you ate: table not reachable → says so, the estimate goes on', async () => {
  setFoods(null);
  globalThis.fetch = async () => { throw new Error('offline'); };
  const root = shell();
  openQuickEaten();
  await type(root.querySelectorAll('input')[0], '200 g Skyr');
  assert.match(root.textContent, /Tabelle ist gerade nicht erreichbar/);
  assert.match(root.textContent, /≈ \d+ kcal/);
});

test('log what you ate: an emptied field shows no hits, even when the table arrives late', async () => {
  setFoods(null);
  let arrive;
  globalThis.fetch = (url) => (/foods/.test(url) ? new Promise((ok) => { arrive = () => ok({ ok: true, status: 200, json: async () => file }); }) : realFetch(url));
  const root = shell();
  openQuickEaten();
  const field = root.querySelectorAll('input')[0];
  await type(field, 'Reis');
  await type(field, '');
  arrive();
  await settle();
  assert.equal(hitButtons(root).length, 0);
  await type(field, 'Reis');
  assert.ok(hitButtons(root).length > 0, 'now it is there');
});

test('log what you ate in a language without names: no hits, no request for the table', async () => {
  await setLocale('nl');
  setFoods(null);
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({}) }; };
  const root = shell();
  openQuickEaten();
  await type(root.querySelectorAll('input')[0], '200 g skyr');
  assert.equal(hitButtons(root).length, 0);
  assert.ok(!calls.some((u) => u.includes('bls.json')));
});

/* ---- Meal form ---- */

test('meal form: a choice completes the line with its amount; the estimate asks Open Food Facts only for the rest', async () => {
  store.setSetting('foodLookup', true);
  const asked = [];
  globalThis.fetch = async (url) => {
    if (String(url).includes('action=foodfacts')) asked.push(decodeURIComponent(String(url).match(/[?&]q=([^&]*)/)?.[1] || String(url)));
    return { ok: true, status: 200, json: async () => ({ ok: true, found: false }) };
  };
  const root = shell();
  render(doc.getElementById('view'));
  store.upsert('nutrition', { id: 'n1', title: 'Pfanne', category: 'mittag', ingredients: ['200 g Aubergine', '150 g Hähnchen Flügel'] });
  render(doc.getElementById('view'));
  doc.getElementById('view').querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Bearbeiten').click();
  const area = root.querySelectorAll('textarea')[0];
  await type(area, '200 g Aubergine\n150 g Hähnchen Flügel');
  hitButtons(root).find((b) => /^Hähnchen Flügel, mit Haut, roh/.test(b.textContent)).click();
  assert.equal(area.value, '200 g Aubergine\n150 g Hähnchen Flügel, mit Haut, roh');
  await type(area, `${area.value}\n50 g Wunderzeug\n100 g Skyr`);
  button(root, /^schätzen$/).click();
  await settle();
  const kcal = root.querySelectorAll('input').find((i) => i.getAttribute('placeholder') === 'kcal');
  assert.equal(Number(kcal.value), Math.round((38 + 298.5 + 60 + curatedNutrition('Skyr').kcal100) / 10) * 10);
  assert.equal(asked.length, 1, `only the unknown ingredient goes out: ${asked.join(' | ')}`);
  assert.match(asked[0], /Wunderzeug/);
});
