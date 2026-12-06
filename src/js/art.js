// Imágenes generadas para los cócteles que no tienen foto.
// Tres estilos seleccionables: 'ilustracion' (copa en SVG según el tipo de
// copa y color según ingredientes), 'emoji' y 'tipografia'.
// Si el cóctel tiene foto (c.img), la foto manda siempre.

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// --- Color del líquido ------------------------------------------------------
const COLOR_RULES = [
  [/curaçao azul|blue cura|curacao azul/, '#2F7FD8'],
  [/tomate/, '#C2362B'],
  [/campari|granadina|grenadine|cereza|frambuesa|fresa|arándano|cranberry|sandía/, '#C8243A'],
  [/aperol|naranja sanguina|pomelo rosa/, '#EC6A2C'],
  [/cassis|mora|violette|violeta|crème de mûre/, '#6B2C6F'],
  [/menta verde|crème de menthe|chartreuse verde|midori|melón|pandan/, '#3E9E5A'],
  [/café|espresso|kahlúa|kahlua|cacao|chocolate|cola|fernet/, '#4A2C1C'],
  [/nata|crema|leche|huevo|coco|baileys|advocaat/, '#EFE3CC'],
  [/maracuyá|mango|piña|melocotón|albaricoque/, '#F2B33D'],
  [/whisky|bourbon|rye|cognac|brandy|ron añejo|rum añejo|calvados|amaretto|vermouth dulce|jerez|oporto/, '#B8682A'],
  [/champagne|prosecco|cava|vino espumoso/, '#E9D58A'],
  [/lima|limón|jengibre|gin|vodka|tequila|pisco|cachaça|absenta|sake/, '#E8EDC8'],
];

const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) | 0; return Math.abs(h); };

export function liquidColor(c) {
  const ings = (c.ingredients || []).map(i => (i.n || '').toLowerCase());
  // La regla del ingrediente más "pintón" gana sobre la base clara.
  for (const [re, col] of COLOR_RULES) if (ings.some(n => re.test(n))) return col;
  return `hsl(${hash(c.name) % 360} 55% 60%)`;
}

export const hueOf = c => hash(c.name) % 360;

// --- Formas de copa ---------------------------------------------------------
// viewBox 0 0 120 140. bowl = zona que se rellena; top = nivel del líquido;
// rim = punto donde se pone la guarnición; stem = copa con tallo.
const SHAPES = {
  cocktail: { bowl: 'M20 30 L100 30 L60 76 Z', top: 40, rim: [92, 30], stem: 76 },
  coupe: { bowl: 'M22 42 Q22 74 60 76 Q98 74 98 42 Z', top: 48, rim: [92, 42], stem: 76 },
  flute: { bowl: 'M47 16 L73 16 Q76 58 65 82 L55 82 Q44 58 47 16 Z', top: 28, rim: [70, 16], stem: 82 },
  wine: { bowl: 'M32 22 L88 22 Q93 66 60 80 Q27 66 32 22 Z', top: 44, rim: [84, 24], stem: 80 },
  rocks: { bowl: 'M26 60 L94 60 L90 124 L30 124 Z', top: 74, rim: [88, 60], ice: [[36, 80], [58, 86]] },
  highball: { bowl: 'M37 20 L83 20 L80 124 L40 124 Z', top: 32, rim: [80, 20], ice: [[44, 50], [58, 74], [46, 96]], straw: true },
  mug: { bowl: 'M28 46 L86 46 L86 118 Q86 124 80 124 L34 124 Q28 124 28 118 Z', top: 56, rim: [80, 46], handle: 'M86 62 Q106 62 106 84 Q106 106 86 106', metal: true },
  irish: { bowl: 'M34 26 L86 26 L81 90 Q60 98 39 90 Z', top: 34, rim: [80, 26], stem: 95, handle: 'M84 40 Q98 42 96 58 Q94 72 82 74', cream: true },
  hurricane: { bowl: 'M41 16 L79 16 Q82 40 71 56 Q88 78 79 104 L41 104 Q32 78 49 56 Q38 40 41 16 Z', top: 30, rim: [76, 16], stem: 104 },
  julep: { bowl: 'M34 34 L86 34 L81 124 L39 124 Z', top: 38, rim: [74, 34], metal: true, crushed: true },
  punch: { bowl: 'M16 62 Q16 104 60 106 Q104 104 104 62 Z', top: 68, rim: [96, 62], stem: 108 },
};

export function shapeFor(glass = '') {
  const g = glass.toLowerCase();
  if (/martini|cóctel|coctel|cocktail/.test(g)) return 'cocktail';
  if (/flauta/.test(g)) return 'flute';
  if (/vino/.test(g)) return 'wine';
  if (/old fashioned|rocks|corta/.test(g)) return 'rocks';
  if (/highball|collins|tubo/.test(g)) return 'highball';
  if (/cobre|jarra|mule/.test(g)) return 'mug';
  if (/irish/.test(g)) return 'irish';
  if (/hurricane/.test(g)) return 'hurricane';
  if (/julep|plata/.test(g)) return 'julep';
  if (/ponche/.test(g)) return 'punch';
  return 'coupe'; // champagne, margarita, doble, "Copa"…
}

function garnishFor(c) {
  const ings = (c.ingredients || []).map(i => (i.n || '').toLowerCase()).join(' ') + ' ' + (c.instructions || '').toLowerCase();
  if (/aceituna/.test(ings)) return 'olive';
  if (/cereza|marrasquino/.test(ings)) return 'cherry';
  if (/menta|hierbabuena/.test(ings)) return 'mint';
  if (/naranja/.test(ings)) return 'orange';
  if (/lima|limón/.test(ings)) return 'lime';
  return null;
}

function garnishSvg(kind, [x, y]) {
  switch (kind) {
    case 'olive': return `<line x1="${x - 26}" y1="${y + 18}" x2="${x + 6}" y2="${y - 14}" class="g-pick"/><ellipse cx="${x - 12}" cy="${y + 4}" rx="7" ry="5.5" fill="#7C8F3A"/><circle cx="${x - 10}" cy="${y + 3}" r="2" fill="#C2402F"/>`;
    case 'cherry': return `<path d="M${x - 4} ${y - 2} Q${x} ${y - 20} ${x + 10} ${y - 22}" class="g-stalk"/><circle cx="${x - 4}" cy="${y}" r="7" fill="#B3122E"/><circle cx="${x - 6.5}" cy="${y - 2.5}" r="2" fill="#fff" opacity=".55"/>`;
    case 'mint': return `<path d="M${x - 6} ${y} q-6 -16 6 -24 q10 10 -6 24z" fill="#3E9E5A"/><path d="M${x - 2} ${y} q10 -10 22 -6 q-6 14 -22 6z" fill="#57B36E"/>`;
    case 'orange':
    case 'lime': {
      const peel = kind === 'orange' ? '#F08A24' : '#7DB33A', flesh = kind === 'orange' ? '#FBC46A' : '#CDE58A';
      const spokes = [0, 60, 120].map(a => { const r = a * Math.PI / 180; return `<line x1="${x - 9 * Math.cos(r)}" y1="${y - 9 * Math.sin(r)}" x2="${x + 9 * Math.cos(r)}" y2="${y + 9 * Math.sin(r)}"/>`; }).join('');
      return `<circle cx="${x}" cy="${y}" r="12" fill="${peel}"/><circle cx="${x}" cy="${y}" r="9.5" fill="${flesh}"/><g class="g-spokes">${spokes}</g>`;
    }
    default: return '';
  }
}

let _uid = 0;
function glassSvg(c) {
  const key = shapeFor(c.glass), s = SHAPES[key], col = liquidColor(c), id = `a${c.id}_${++_uid}`;
  const parts = [];
  parts.push(`<defs><clipPath id="${id}c"><path d="${s.bowl}"/></clipPath>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".95"/><stop offset="1" stop-color="${col}" stop-opacity=".7"/></linearGradient></defs>`);
  parts.push(`<ellipse cx="60" cy="129" rx="40" ry="4" class="g-shadow"/>`);
  if (s.straw) parts.push(`<line x1="70" y1="4" x2="62" y2="110" class="g-straw"/>`);
  parts.push(`<g clip-path="url(#${id}c)">
    <rect x="0" y="${s.top}" width="120" height="140" fill="url(#${id}g)"/>
    ${s.cream ? `<rect x="0" y="${s.top}" width="120" height="12" fill="#F4EAD5"/>` : ''}
    ${s.crushed ? Array.from({ length: 18 }, (_, i) => `<circle cx="${40 + (i * 37) % 44}" cy="${44 + (i * 23) % 76}" r="${3 + (i % 3)}" class="g-ice"/>`).join('') : ''}
    ${(s.ice || []).map(([x, y]) => `<rect x="${x}" y="${y}" width="20" height="18" rx="4" class="g-ice" transform="rotate(${(x + y) % 20 - 10} ${x + 10} ${y + 9})"/>`).join('')}
    <rect x="0" y="${s.top}" width="120" height="2" fill="#fff" opacity=".35"/>
    <path d="M30 0 L44 0 L34 140 L20 140 Z" fill="#fff" opacity=".12"/>
  </g>`);
  parts.push(`<path d="${s.bowl}" class="g-glass${s.metal ? ' g-metal' : ''}"/>`);
  if (s.handle) parts.push(`<path d="${s.handle}" class="g-line"/>`);
  if (s.stem) parts.push(`<line x1="60" y1="${s.stem}" x2="60" y2="124" class="g-line"/><path d="M40 125 Q60 120 80 125" class="g-line"/>`);
  const garn = garnishFor(c);
  if (garn) parts.push(garnishSvg(garn, s.rim));
  return `<svg viewBox="0 0 120 140" role="img" aria-label="${esc(c.glass || 'Copa')}">${parts.join('')}</svg>`;
}

// Devuelve el HTML de la imagen del cóctel según el estilo elegido.
// size: 'card' | 'modal' | 'thumb'
export function artHtml(c, style = 'ilustracion', size = 'card') {
  const cls = `art art--${size}`;
  if (c.photo) {
    // Foto guardada en la base de datos: se descarga al hacerse visible (photos.js).
    const want = size === 'modal' ? 'full' : 'thumb';
    return `<div class="${cls} art-photo art-lazy"><img data-pid="${esc(c.id)}" data-own="${c._own ? 1 : 0}" data-size="${want}" data-v="${esc(c.photo)}" alt="${esc(c.name)}" decoding="async"><span class="art-fallback">${esc(c.emoji || '🍸')}</span></div>`;
  }
  if (c.img) {
    return `<div class="${cls} art-photo"><img src="${esc(c.img)}" alt="${esc(c.name)}" loading="lazy" decoding="async"
      onerror="this.parentNode.classList.add('art-broken');this.remove()"><span class="art-fallback">${esc(c.emoji || '🍸')}</span></div>`;
  }
  const h = hueOf(c);
  if (style === 'emoji') return `<div class="${cls} art-emoji" style="--h:${h}"><span>${esc(c.emoji || '🍸')}</span></div>`;
  if (style === 'tipografia') {
    const initial = (c.name || '?').trim().charAt(0).toUpperCase();
    return `<div class="${cls} art-typo" style="--h:${h};--liq:${liquidColor(c)}"><span class="art-initial">${esc(initial)}</span><span class="art-glass">${esc(c.glass || '')}</span></div>`;
  }
  return `<div class="${cls} art-illu" style="--h:${h}">${glassSvg(c)}</div>`;
}

export const ART_STYLES = [
  { id: 'ilustracion', label: 'Ilustración', hint: 'Copa dibujada según el tipo de copa y el color de sus ingredientes' },
  { id: 'emoji', label: 'Emoji', hint: 'El emoji de cada cóctel sobre un degradado' },
  { id: 'tipografia', label: 'Tipográfico', hint: 'Inicial editorial con el color del cóctel' },
];
