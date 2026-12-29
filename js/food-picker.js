/* =========================================================================
   food-picker.js — choosing foods from the table that ships with the app
   (foodbase.js): the list of hits below a text field and the chosen foods with
   their amount in grams. Used by “Log what you ate” and by the meal form.
   ========================================================================= */

import { append, clear, el, fmtDec, icon, input } from './ui.js';
import { exactFood, foodPortion, loadFoods, searchFoods } from './foodbase.js';
import { t } from './i18n.js';

/** For estimateNutrition: the value of the food table when the name fits unmistakably, otherwise null. */
export function tableLookup(name) {
  const food = exactFood(name);
  return food ? { ...food, exact: true } : null;
}

/**
 * Hits below a text field. `show(query)` loads the table on first use and lists what fits; an empty query
 * hides the list. `hide`: no calories (see eligibility.js). → { node, show }
 */
export function foodHits({ hide = false, limit = 8, onPick }) {
  const node = el('div', { class: 'food-hits', role: 'group', 'aria-label': t('nutrition.hitsLabel'), hidden: true });
  let latest = 0;
  const show = async (query) => {
    const mine = ++latest, text = String(query || '').trim();
    if (text.length < 2) { node.hidden = true; clear(node); return; }
    const loaded = await loadFoods();
    if (mine !== latest) return;   // somebody kept typing while the table was loading
    const foods = loaded ? searchFoods(text, limit) : [];
    clear(node);
    append(node, foods.map((food) => el('button', {
      class: 'food-hit', type: 'button', onclick: () => { show(''); onPick(food); },
    }, [
      el('span', { class: 'food-hit__name', text: food.name }),
      hide ? null : el('span', { class: 'food-hit__kcal num', text: t('nutrition.kcalPer100', { kcal: fmtDec(food.kcal100) }) }),
    ])));
    append(node, el('div', { class: 'food-hits__source', text: loaded ? t('nutrition.tableCredit') : t('nutrition.tableOffline') }));
    node.hidden = loaded && !foods.length;
  };
  return { node, show };
}

/**
 * The chosen foods, each with grams and a remove button. → { node, add(food, grams), title(), total() }
 * total(): null without a choice, { kcal, protein, complete } otherwise; complete = every amount is usable.
 */
export function pickedFoods({ hide = false, onChange = () => {} } = {}) {
  const node = el('div', { class: 'food-picks' });
  const picks = [];
  const add = (food, grams) => {
    const gramsI = input({ type: 'number', value: String(grams), inputmode: 'decimal', min: '1', max: '5000', 'aria-label': `${t('nutrition.gramsAria')}: ${food.name}` });
    const kcal = hide ? null : el('span', { class: 'food-pick__kcal num' });
    const pick = { food, get grams() { return gramsI.value; } };
    const update = () => {
      const p = foodPortion(food, gramsI.value);
      if (kcal) kcal.textContent = p ? `${fmtDec(p.kcal)} kcal` : '–';
      onChange();
    };
    const row = el('div', { class: 'food-pick' }, [
      el('span', { class: 'food-pick__name', text: food.name }),
      el('span', { class: 'food-pick__amount' }, [
        gramsI, el('span', { class: 'dim', text: 'g' }), kcal,
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': t('nutrition.removeFood', { name: food.name }), onclick: () => {
          picks.splice(picks.indexOf(pick), 1); row.remove(); onChange();
        } }, icon('x')),
      ]),
    ]);
    gramsI.addEventListener('input', update);
    picks.push(pick); node.appendChild(row);
    update();
    gramsI.focus();
    if (typeof gramsI.select === 'function') gramsI.select();
  };
  return {
    node, add,
    title: () => picks.map((p) => `${fmtDec(Number(String(p.grams).replace(',', '.')))} g ${p.food.name}`).join(', '),
    total() {
      if (!picks.length) return null;
      const portions = picks.map((p) => foodPortion(p.food, p.grams)), known = portions.filter(Boolean);
      const proteins = known.map((p) => p.protein).filter((v) => v != null);
      return {
        kcal: known.reduce((sum, p) => sum + p.kcal, 0),
        protein: proteins.length ? Math.round(proteins.reduce((a, b) => a + b, 0) * 10) / 10 : null,
        complete: known.length === picks.length,
      };
    },
  };
}
