// Escalar cantidades y lista de la compra de «la ronda». Sin DOM.
import { canon } from './match.js';

const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NUM = /(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+(?:[.,]\d+)?|[½¼¾⅓⅔])/g;

const toNum = t => {
  if (FRAC[t] != null) return FRAC[t];
  if (t.includes('/')) { const [a, b] = t.split('/').map(x => parseFloat(x.replace(',', '.'))); return a / b; }
  return parseFloat(t.replace(',', '.'));
};
export function fmt(v, isMl) {
  let r;
  if (isMl) r = v >= 20 ? Math.round(v) : Math.round(v * 2) / 2;
  else r = Math.round(v * 2) / 2;
  if (!isMl && Math.abs(r - Math.round(r)) === 0.5 && r < 1) return '½';
  return String(r).replace('.', ',');
}

// «22,5 ml» ×2 → «45 ml»; «1-2 golpes» ×3 → «3-6 golpes»; «para completar» ×2 → igual.
export function scaleAmount(a, k) {
  if (!a || k === 1) return a || '';
  const isMl = /\bml\b/i.test(a);
  let found = false;
  const out = a.replace(NUM, t => { found = true; return fmt(toNum(t) * k, isMl); });
  return found ? out : `${a} (×${k})`;
}

// Cantidad en ml si es una cifra sencilla («22,5 ml», «45 ml»); si no, null.
export function mlOf(a) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*ml\b/i.exec(a || '');
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

// ronda: {id: personas}. Devuelve [{name, key, ml, other:[...], uses:[cóctel], have}]
export function shoppingList(ronda, cocktails, haveFn) {
  const byKey = new Map();
  for (const [id, n] of Object.entries(ronda || {})) {
    const c = cocktails.find(x => String(x.id) === String(id)); if (!c) continue;
    for (const ing of c.ingredients || []) {
      const key = canon(ing.n); if (!key) continue;
      const e = byKey.get(key) || { name: ing.n, key, ml: 0, other: [], uses: new Set(), have: haveFn(ing.n) };
      const ml = mlOf(ing.a);
      if (ml != null) e.ml += ml * n; else if (ing.a) e.other.push(scaleAmount(ing.a, n));
      e.uses.add(c.name);
      byKey.set(key, e);
    }
  }
  return [...byKey.values()].map(e => ({ ...e, uses: [...e.uses] }))
    .sort((a, b) => (a.have - b.have) || a.name.localeCompare(b.name, 'es'));
}

export const amountText = e => [e.ml ? `${fmt(e.ml, true)} ml` : '', ...e.other].filter(Boolean).join(' + ');
