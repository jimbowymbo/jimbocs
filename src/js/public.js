// Vista pública de solo lectura para cartas compartidas (?carta=<id>).
// No requiere iniciar sesión: lee jimbo_shared/<id>, que las reglas dejan leer a cualquiera.
import { artHtml } from './art.js';
import { scaleAmount } from './ronda.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function newShareId() {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Copia limpia de un cóctel para compartir (sin notas personales ni fotos privadas).
export function shareable(c, serves = 1) {
  const o = { id: c.id, name: c.name, cat: c.cat || '', emoji: c.emoji || '🍸', taste: c.taste || '', glass: c.glass || '',
    instructions: c.instructions || '', historia: c.historia || '', serves,
    ingredients: (c.ingredients || []).map(i => ({ n: i.n, a: i.a || '' })) };
  if (c.author) o.author = c.author;
  if (c.origin) o.origin = c.origin;
  if (typeof c.img === 'string' && /^https:\/\//.test(c.img)) o.img = c.img;
  return o;
}

export function shareUrl(sid) {
  return `${location.origin}${location.pathname}?carta=${encodeURIComponent(sid)}`;
}

export function renderPublic(root, data, appUrl) {
  const items = data.items || [];
  root.innerHTML = `
    <div class="app-bg" aria-hidden="true"><div class="app-rays"></div><div class="us-lamp"></div><div class="us-grain"></div></div>
    <header class="pub-header">
      <a class="logo-wrap" href="${esc(appUrl)}">
        <svg class="logo-svg" width="30" height="36" viewBox="0 0 36 44" fill="none" aria-hidden="true"><polygon points="2,4 34,4 18,22" stroke="currentColor" stroke-width="1.2"/><line x1="18" y1="22" x2="18" y2="36" stroke="currentColor" stroke-width="1.2"/><line x1="10" y1="36" x2="26" y2="36" stroke="currentColor" stroke-width="1.2"/><circle cx="24" cy="9" r="2.5" class="logo-dot"/></svg>
        <div><div class="logo-jimbo">Jimbo</div><div class="logo-sub">Cocktail Society</div></div>
      </a>
    </header>
    <section class="carta-head pub-head"><div class="carta-title">
      <span class="kicker">${data.by ? `Compartida por ${esc(data.by)}` : 'Carta compartida'}</span>
      <h2>${esc(data.title || 'La carta')}</h2>
      <p class="carta-sub">${items.length} ${items.length === 1 ? 'cóctel' : 'cócteles'}</p>
    </div></section>
    <div class="pub-list">${items.map((c, i) => `
      <article class="pub-card">
        <div class="pub-art">${artHtml({ ...c, photo: null }, 'ilustracion', 'card')}</div>
        <div class="pub-body">
          <div class="card-cat">${esc(c.author || c.cat)}</div>
          <h3 class="card-name">${esc(c.name)}</h3>
          ${c.taste ? `<p class="card-taste">${esc(c.taste)}</p>` : ''}
          ${c.serves > 1 ? `<p class="pub-serves">Para ${c.serves} personas</p>` : ''}
          <ul class="ingredients">${(c.ingredients || []).map(x => `<li><span class="ing-name">${esc(x.n)}</span><span class="ing-leader" aria-hidden="true"></span><span class="ing-amount">${esc(scaleAmount(x.a, c.serves || 1))}</span></li>`).join('')}</ul>
          <details><summary>Preparación${c.historia ? ' e historia' : ''}</summary>
            <p class="instructions">${esc(c.instructions)}</p>
            ${c.glass ? `<p class="pub-glass">Copa: ${esc(c.glass)}</p>` : ''}
            ${c.historia ? `<p class="historia-text">${esc(c.historia)}</p>` : ''}
          </details>
        </div>
      </article>`).join('')}
    </div>
    <p class="pub-foot"><a class="btn btn-primary" href="${esc(appUrl)}">Abrir Jimbo Cocktail Society</a></p>
    <p class="us-foot pub-legal">Bebe con moderación</p>`;
}
