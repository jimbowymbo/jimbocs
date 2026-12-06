// Fotos ligeras sin Firebase Storage (que exige el plan Blaze).
//
// Cada foto se reduce en el navegador a dos versiones y se guarda en Realtime
// Database, fuera de las fichas, para descargarla solo cuando se ve:
//   miniatura (≈20-30 KB) → carta          …/photos/thumb/<id>
//   grande    (≈100-180 KB) → ficha        …/photos/full/<id>
// Fotos de la carta común: jimbo_photos/…  (solo las escribe el administrador)
// Fotos de cócteles propios: jimbo_data/<usuario>/photos/…

export const SIZES = { thumb: { side: 360, q: 0.72, max: 90000 }, full: { side: 1200, q: 0.8, max: 480000 } };
// max = longitud máxima del dataURL (las reglas de la base de datos admiten algo más).

function loadImage(src) {
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
}
const readFile = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(f); });

function encode(img, side, q) {
  const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
  let out = cv.toDataURL('image/webp', q);
  if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', q); // Safari antiguo
  return out;
}

// Baja calidad y, si hace falta, tamaño hasta que quepa en el presupuesto.
function fit(img, { side, q, max }) {
  let out = encode(img, side, q);
  while (out.length > max && (q > 0.45 || side > 240)) {
    if (q > 0.45) q -= 0.1; else side = Math.round(side * 0.8);
    out = encode(img, side, q);
  }
  return out;
}

// Acepta un File o un dataURL. Devuelve {thumb, full}.
export async function makeVersions(source) {
  const src = typeof source === 'string' ? source : await readFile(source);
  const img = await loadImage(src);
  return { thumb: fit(img, SIZES.thumb), full: fit(img, SIZES.full) };
}

// --- Carga perezosa ---------------------------------------------------------
const cache = new Map(); // "own|id|size|v" → dataURL
let fetcher = null;      // (own, id, size) => Promise<dataURL|null>
export function setPhotoFetcher(fn) { fetcher = fn; }
export function rememberPhoto(own, id, v, versions) {
  for (const size of ['thumb', 'full']) if (versions[size]) cache.set(`${own}|${id}|${size}|${v}`, versions[size]);
}

async function fill(img) {
  const { pid, own, size, v } = img.dataset;
  const key = `${own}|${pid}|${size}|${v}`;
  let data = cache.get(key);
  if (!data && fetcher) {
    data = await fetcher(own === '1', pid, size);
    if (!data && size === 'full') data = cache.get(`${own}|${pid}|thumb|${v}`) || await fetcher(own === '1', pid, 'thumb');
    if (data) cache.set(key, data);
  }
  if (data) { img.src = data; img.closest('.art')?.classList.add('art-loaded'); }
  else img.closest('.art')?.classList.add('art-broken');
}

const io = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: '400px' })
  : null;

export function observePhotos(root = document) {
  root.querySelectorAll('img[data-pid]:not([data-seen])').forEach(img => {
    img.dataset.seen = '1';
    if (io && img.dataset.size === 'thumb') io.observe(img); else fill(img);
  });
}
