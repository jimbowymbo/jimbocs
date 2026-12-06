// Escena de la pantalla de acceso: una copa coupe que se sirve, se decora y
// se "bebe" en bucle, presentando un clásico distinto cada vez.
// Solo corre mientras la pantalla de acceso está visible.

const DRINKS = [
  { name: 'Manhattan', recipe: 'Whisky de centeno · Vermut rojo · Angostura', liq: '#8E2F1C', garnish: 'cherry' },
  { name: 'Aviation', recipe: 'Gin · Marrasquino · Crème de violette · Limón', liq: '#A99AD8', garnish: 'cherry' },
  { name: 'Daiquiri', recipe: 'Ron blanco · Lima · Azúcar', liq: '#E4E9BE', garnish: 'wheel' },
  { name: 'Espresso Martini', recipe: 'Vodka · Café espresso · Licor de café', liq: '#3A2216', top: '#C9A27A', garnish: 'beans' },
  { name: 'Sidecar', recipe: 'Coñac · Triple seco · Limón', liq: '#D9A441', garnish: 'twist' },
  { name: 'Clover Club', recipe: 'Gin · Frambuesa · Limón · Clara de huevo', liq: '#E07A8C', top: '#F6D9DE', garnish: 'berries' },
  { name: 'Last Word', recipe: 'Gin · Chartreuse verde · Marrasquino · Lima', liq: '#A9C46A', garnish: 'wheel' },
];

const wait = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let runId = 0;

function buildRays() {
  const g = document.getElementById('usRays');
  if (!g || g.childElementCount) return;
  const n = 44, cx = 500, cy = 560, R = 900;
  let out = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = Math.PI / n * (i % 2 ? .35 : .6);
    const p = t => `${(cx + Math.cos(t) * R).toFixed(1)},${(cy + Math.sin(t) * R).toFixed(1)}`;
    out += `<polygon points="${cx},${cy} ${p(a - w)} ${p(a + w)}" class="${i % 2 ? 'ray-b' : 'ray-a'}"/>`;
  }
  g.innerHTML = out;
}

function show(d) {
  const glass = document.getElementById('usGlass');
  const scene = glass.closest('.us-scene');
  scene.style.setProperty('--liq', d.liq);
  scene.style.setProperty('--liq-top', d.top || `color-mix(in srgb, ${d.liq} 82%, #fff)`);
  glass.dataset.garnish = d.garnish;
  document.getElementById('usDrink').textContent = d.name;
  document.getElementById('usRecipe').textContent = d.recipe;
  return glass;
}

async function serve(d, id) {
  const glass = show(d), cap = document.getElementById('usTonight');
  cap.classList.add('show');
  glass.classList.remove('poured');
  glass.classList.add('pouring');
  await wait(250); if (runId !== id) return;
  glass.classList.add('full');
  await wait(1800); if (runId !== id) return;
  glass.classList.add('poured');               // el chorro se retira hacia abajo
  requestAnimationFrame(() => glass.classList.remove('pouring'));
  await wait(350); if (runId !== id) return;
  glass.classList.add('garnished');
  await wait(4600); if (runId !== id) return;
  cap.classList.remove('show');
  glass.classList.remove('garnished');
  await wait(450); if (runId !== id) return;
  glass.classList.remove('full');
  await wait(1400);
}

async function loop(id) {
  let i = Math.floor(Math.random() * DRINKS.length);
  while (runId === id) { await serve(DRINKS[i++ % DRINKS.length], id); }
}

function start() {
  buildRays();
  const id = ++runId;
  const glass = document.getElementById('usGlass');
  if (!glass) return;
  if (reduced()) {
    // Sin animación: copa servida y un clásico distinto en cada visita.
    show(DRINKS[Math.floor(Math.random() * DRINKS.length)]);
    glass.classList.add('full', 'garnished', 'poured');
    document.getElementById('usTonight').classList.add('show');
    return;
  }
  glass.classList.remove('full', 'garnished', 'pouring');
  loop(id);
}
const stop = () => { runId++; };

export function mountIntro() {
  const screen = document.getElementById('userScreen');
  if (!screen) return;
  let running = false;
  const sync = () => {
    const on = !screen.classList.contains('hidden') && !document.hidden;
    if (on !== running) { running = on; on ? start() : stop(); }
  };
  new MutationObserver(sync).observe(screen, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  sync();
}
