// Copia local de los datos para usar la app sin conexión.
// La app (HTML, JS, CSS, fuentes) la guarda el service worker; aquí se guarda
// la última versión leída de la carta y de los datos del usuario, sin fotos.
const KEY = 'jimbo_offline_v1';
let store = null;
const load = () => { if (!store) { try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { store = {}; } } return store; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { console.warn('Copia sin conexión demasiado grande', e); } };

const cacheable = p => (p === 'jimbo_cocktails' || p.startsWith('jimbo_data/')) && !p.includes('/photos');
// Las fotos antiguas guardadas dentro de la ficha ocupan demasiado.
const slim = v => JSON.parse(JSON.stringify(v ?? null, (k, x) => typeof x === 'string' && x.startsWith('data:image/') ? undefined : x));

export function remember(path, val) { if (!cacheable(path)) return; load()[path] = slim(val); save(); }
export function recall(path) { const s = load(); return Object.prototype.hasOwnProperty.call(s, path) ? s[path] : null; }

// Una escritura actualiza también la copia (ruta exacta o dentro de una guardada).
export function patch(path, val) {
  if (!cacheable(path)) return;
  const s = load(); let hit = false;
  for (const k of Object.keys(s)) {
    if (k === path) { s[k] = slim(val); hit = true; continue; }
    if (!path.startsWith(k + '/')) continue;
    const parts = path.slice(k.length + 1).split('/');
    if (s[k] === null || typeof s[k] !== 'object') s[k] = {};
    let o = s[k];
    for (const p of parts.slice(0, -1)) { if (o[p] === null || typeof o[p] !== 'object') o[p] = {}; o = o[p]; }
    const last = parts.at(-1);
    if (val === null) delete o[last]; else o[last] = slim(val);
    hit = true;
  }
  if (hit) save();
}

// Aviso visible mientras se usa la copia guardada.
let usingCopy = false;
export function markOffline() { usingCopy = true; paint(); }
function paint() {
  let el = document.getElementById('offlineNote');
  const show = usingCopy || !navigator.onLine;
  if (!show) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'offlineNote'; el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = navigator.onLine
    ? 'Conexión recuperada. Recarga para ver los últimos cambios.'
    : 'Sin conexión: estás viendo la última copia guardada. Los cambios se enviarán al volver la conexión si no cierras la app.';
}
addEventListener('online', paint);
addEventListener('offline', paint);

const NAMES = 'jimbo_uid_names';
export function rememberName(uid, name) { try { const m = JSON.parse(localStorage.getItem(NAMES)) || {}; m[uid] = name; localStorage.setItem(NAMES, JSON.stringify(m)); } catch {} }
export function nameFor(uid) { try { return (JSON.parse(localStorage.getItem(NAMES)) || {})[uid] || null; } catch { return null; } }

// Una lectura de Firebase que no responde en unos segundos se da por fallida.
export const withTimeout = (pr, ms = 8000) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
