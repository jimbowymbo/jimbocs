// Sustituto de 'firebase/database' en modo demo: guarda todo en localStorage,
// sin red. Las cuentas están en demo/firebase-auth.js.
const KEY = 'jimbo_demo_db_v2';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let tree = load();
if (!tree) tree = { jimbo_usernames: { demo: 'demo-uid' }, jimbo_accounts: { 'demo-uid': 'demo' } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch {} };
const parts = p => String(p).split('/').filter(Boolean);
export const getDatabase = () => ({});
export const connectDatabaseEmulator = () => {};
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
