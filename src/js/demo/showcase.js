// Barra flotante del muestrario (solo en modo demo): cambia tema e imagen
// con un toque, sin entrar en Configuración.
import { THEMES } from '../themes.js';
import { ART_STYLES } from '../art.js';

export function mountShowcase() {
  const bar = document.createElement('div');
  bar.className = 'showcase';
  bar.innerHTML = `
    <div class="showcase-group" role="group" aria-label="Tema">${THEMES.map(t => `<button type="button" data-t="${t.id}" title="${t.desc}"><i style="background:linear-gradient(135deg,${t.sw[0]} 50%,${t.sw[2]} 50%)"></i>${t.label}</button>`).join('')}</div>
    <div class="showcase-group" role="group" aria-label="Imagen">${ART_STYLES.map(a => `<button type="button" data-a="${a.id}" title="${a.hint}">${a.label}</button>`).join('')}</div>`;
  document.body.appendChild(bar);
  const sync = () => {
    const t = document.documentElement.dataset.theme;
    bar.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
  };
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) { window.setTheme(b.dataset.t); sync(); }
    if (b.dataset.a) { window.setArtStyle(b.dataset.a); bar.querySelectorAll('[data-a]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  });
  sync();
  bar.querySelector('[data-a="ilustracion"]').setAttribute('aria-pressed', 'true');
}
