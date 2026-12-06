// Lógica de «¿Qué te apetece?» y de la despensa. Sin DOM: se puede probar en Node.

const strip = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Distintas formas de escribir el mismo ingrediente → una sola clave, para que
// marcar «Sirope de azúcar» en la despensa sirva también a «Jarabe simple».
const SYNONYMS = [
  [/^(jarabe simple|jarabe de azucar|sirope de azucar|sirope simple)$/, 'sirope de azucar'],
  [/^angostura( bitters)?$/, 'angostura bitters'],
  [/^(amargo de naranja|orange bitters)$/, 'orange bitters'],
  [/^(zumo de lima( fresco)?|lima)$/, 'zumo de lima'],
  [/^(hojas de menta|menta fresca|menta|hierbabuena)$/, 'menta'],
  [/^(hojas de albahaca|albahaca fresca|albahaca)$/, 'albahaca'],
  [/^champagne( brut)?$/, 'champagne'],
  [/^chartreuse amarill[ao]$/, 'chartreuse amarilla'],
  [/^(licor )?marrasquino$/, 'marrasquino'],
  [/^(rye whiskey|whisky de centeno)$/, 'whisky de centeno'],
  [/^(vermouth dulce|vermouth rojo)$/, 'vermouth rojo'],
  [/^(sirope de )?orgeat$/, 'orgeat'],
  [/^curacao( naranja)?$/, 'curacao naranja'],
  [/^(sirope de )?granadina$/, 'granadina'],
];
// Siempre a mano: no hace falta marcarlos en la despensa.
const ALWAYS = new Set(['agua caliente', 'sal', 'sal y pimienta', 'hielo', 'agua']);

export function canon(name) {
  const s = strip(name);
  for (const [re, key] of SYNONYMS) if (re.test(s)) return key;
  return s;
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
