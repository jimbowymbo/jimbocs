// Sustituto de 'firebase/database' en modo demo: guarda todo en localStorage,
// sin red. Incluye un usuario "demo" con PIN 1234.
const KEY = 'jimbo_demo_db';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let tree = load();
if (!tree) {
  // SHA-256("1234")
  const pinHash = [3,172,103,66,22,243,225,92,118,30,225,165,226,85,240,103,149,54,35,200,179,136,180,69,158,19,249,120,215,200,70,244];
  tree = { jimbo_users: { demo: { pinHash, createdAt: Date.now() } } };
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch {} };
const parts = p => String(p).split('/').filter(Boolean);
export const getDatabase = () => ({});
export const ref = (_db, path = '') => ({ path });
export const child = (r, path) => ({ path: [r.path, path].filter(Boolean).join('/') });
export async function get(r) {
  let n = tree; for (const k of parts(r.path)) { n = n?.[k]; }
  const v = n === undefined ? null : structuredClone(n);
  return { exists: () => v !== null, val: () => v };
}
export async function set(r, v) {
  const ks = parts(r.path), last = ks.pop(); let n = tree;
  for (const k of ks) { n[k] ??= {}; n = n[k]; }
  if (v === null || v === undefined) delete n[last]; else n[last] = structuredClone(v);
  save();
}
