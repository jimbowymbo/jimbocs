// Lógica de «¿Qué te apetece?» y de la despensa. Sin DOM: se puede probar en Node.

const strip = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Nombre único de cada ingrediente. A la izquierda el nombre que se muestra;
// a la derecha otras formas en que aparece escrito (recetas antiguas, cócteles
// propios, despensas guardadas). Todo se compara sin mayúsculas ni tildes.
export const INGREDIENT_NAMES = {
  'Sirope de azúcar': ['jarabe simple', 'jarabe de azucar', 'sirope simple', 'almibar', 'azucar liquido'],
  'Angostura bitters': ['angostura', 'amargo de angostura'],
  'Orange bitters': ['amargo de naranja', 'bitter de naranja'],
  'Zumo de lima': ['zumo de lima fresco', 'jugo de lima'],
  'Zumo de limón': ['zumo de limon fresco', 'jugo de limon'],
  'Menta fresca': ['hojas de menta', 'menta', 'hierbabuena', 'hojas de hierbabuena'],
  'Albahaca fresca': ['hojas de albahaca', 'albahaca'],
  'Champagne': ['champagne brut', 'champan', 'cava'],
  'Prosecco': ['prosecco aparte'],
  'Chartreuse amarilla': ['chartreuse amarillo'],
  'Licor marrasquino': ['marrasquino', 'maraschino'],
  'Whisky de centeno': ['rye whiskey', 'rye', 'whiskey de centeno'],
  'Vermouth rojo': ['vermouth dulce', 'vermut rojo', 'vermut dulce'],
  'Vermouth seco': ['vermut seco'],
  'Punt e Mes': ['vermouth rojo (punt e mes)'],
  'Orgeat': ['sirope de orgeat', 'jarabe de almendra'],
  'Curaçao naranja': ['curacao', 'curacao naranja'],
  'Granadina': ['sirope de granadina', 'grenadine'],
  'Tequila reposado': [],
  'Ron oscuro': ['ron negro'],
  'Licor de café': ['kahlua'],
  'Scotch whisky': ['scotch whisky blend'],
  'Whisky irlandés': ['irish whiskey'],
  'Calvados': ['apple brandy', 'calvados o apple brandy'],
  'Té negro': ['te negro frio', 'te negro concentrado'],
  'Triple Sec': ['triple seco'],
  'Zumo de naranja': ['jugo de naranja'],
  'Zumo de pomelo': ['jugo de pomelo'],
};
const strip2 = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const ALIAS = new Map();
for (const [name, aliases] of Object.entries(INGREDIENT_NAMES)) {
  ALIAS.set(strip2(name), name);
  for (const a of aliases) ALIAS.set(strip2(a), name);
}
// Nombre unificado para mostrar y guardar.
export function displayName(n) {
  const t = String(n ?? '').trim();
  return ALIAS.get(strip2(t)) || t;
}
// Siempre a mano: no hace falta marcarlos en la despensa.
const ALWAYS = new Set(['agua caliente', 'sal', 'sal y pimienta', 'hielo', 'agua']);

export function canon(name) {
  return strip2(displayName(name));
}

export function canMakeWith(c, pantry /* Set de nombres */) {
  if (!pantry || !pantry.size) return false;
  return missingWith(c, pantry).length === 0;
}
export function missingWith(c, pantry) {
  const have = new Set([...pantry].map(canon));
  return (c.ingredients || []).filter(i => { const k = canon(i.n); return k && !ALWAYS.has(k) && !have.has(k); }).map(i => i.n);
}

// --- Perfil de cada cóctel -------------------------------------------------
const BASES = {
  gin: /\bgin\b|ginebra|sloe gin/,
  vodka: /vodka/,
  rum: /\bron\b|\brum\b|cachaca/,
  whisky: /whisk|bourbon|\brye\b|scotch/,
  tequila: /tequila|mezcal/,
  brandy: /cognac|cognac|brandy|calvados|pisco|conac/,
};
const ALCOHOLIC = /gin\b|ginebra|vodka|\bron\b|\brum\b|cachaca|whisk|bourbon|\brye\b|scotch|tequila|mezcal|cognac|brandy|calvados|pisco|licor|liqueur|vermouth|amaro|campari|aperol|vino|cerveza|ipa|stout|sherry|champagne|prosecco|chartreuse|cynar|fernet|absenta|benedictine|cointreau|triple sec|curacao|marrasquino|port\b|lillet|cassis|kahlua|sidra|falernum|drambuie|italicus|malort|punsch|sambuca|heering|irish cream|cocchi|allspice dram|amer picon|crème|creme/;

export function isNonAlcoholic(c) {
  if (c.liquors && c.liquors.length) return false;
  const text = strip((c.ingredients || []).map(i => i.n).join(' | '));
  return !ALCOHOLIC.test(text);
}

export function basesOf(c) {
  const out = new Set((c.q?.base || []).filter(b => b && b !== 'otros' && b !== 'any'));
  const text = strip([...(c.liquors || []), ...(c.ingredients || []).map(i => i.n)].join(' | '));
  for (const [b, re] of Object.entries(BASES)) if (re.test(text)) out.add(b);
  // Bitters o licores como «base» no cuentan (Angostura en el Trinidad Sour, etc.).
  return out;
}

export function profileOf(c) {
  const na = (c.q?.alcohol || []).includes('cero') || isNonAlcoholic(c);
  return {
    sabor: c.q?.sabor?.length ? c.q.sabor : null,                    // null = desconocido (p. ej. cócteles propios)
    alcohol: na ? ['cero'] : (c.q?.alcohol?.length ? c.q.alcohol : null),
    bases: basesOf(c),
    na,
  };
}

// --- Ranking ---------------------------------------------------------------
// answers: {sabor, alcohol, base} con 'any' = sin preferencia.
// Devuelve [{c, fit, matched:[...], missing:[...]}] ordenado de mejor a peor.
export function rank(cocktails, answers, pantry, rnd = Math.random) {
  const wantNA = answers.alcohol === 'cero';
  let pool = cocktails.map(c => ({ c, p: profileOf(c) }));
  // Filtros duros: sin alcohol ⇒ solo sin alcohol; con alcohol ⇒ nunca sin alcohol.
  pool = pool.filter(x => (wantNA ? x.p.na : !x.p.na));
  let baseRelaxed = false;
  if (!wantNA && answers.base && answers.base !== 'any') {
    const withBase = pool.filter(x => x.p.bases.has(answers.base));
    if (withBase.length) pool = withBase; else baseRelaxed = true;
  }
  const hasPantry = pantry && pantry.size > 0;
  const scored = pool.map(({ c, p }) => {
    const matched = []; let fit = 0, max = 0;
    if (answers.sabor && answers.sabor !== 'any') {
      max += 3;
      if (p.sabor?.includes(answers.sabor)) { fit += 3; matched.push('sabor'); }
      else if (!p.sabor) fit += 1;              // desconocido: ni premio ni castigo total
    }
    if (!wantNA && answers.alcohol && answers.alcohol !== 'any') {
      max += 2;
      if (p.alcohol?.includes(answers.alcohol)) { fit += 2; matched.push('alcohol'); }
      else if (!p.alcohol) fit += 1;
    }
    if (!wantNA && answers.base && answers.base !== 'any' && p.bases.has(answers.base)) matched.push('base');
    const missing = hasPantry ? missingWith(c, pantry) : [];
    return { c, fit, max, perfect: fit === max, matched, missing, r: rnd() };
  });
  scored.sort((a, b) =>
    b.fit - a.fit ||                                            // 1º lo que pediste
    (hasPantry ? Math.min(a.missing.length, 3) - Math.min(b.missing.length, 3) : 0) || // 2º lo que puedes preparar
    a.r - b.r);                                                  // 3º variedad
  return { list: scored, baseRelaxed };
}
