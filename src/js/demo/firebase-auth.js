// Sustituto de 'firebase/auth' en modo demo: cuentas en localStorage, sin red.
// Usuario incluido: "demo" con PIN 1234.
const KEY = 'jimbo_demo_auth';
const err = code => Object.assign(new Error(code), { code });
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let users = load() || { 'demo@jimbococktails.firebaseapp.com': { uid: 'demo-uid', pw: 'jimbo-pin-1234' } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(users)); } catch {} };
const mkUser = (email, uid) => ({ uid, email, delete: async () => { delete users[email]; save(); } });
const state = { currentUser: null, languageCode: 'es' };
const listeners = new Set();
const emit = () => listeners.forEach(fn => fn(state.currentUser));

export const getAuth = () => state;
export const connectAuthEmulator = () => {};
export const browserLocalPersistence = 'local';
export const browserSessionPersistence = 'session';
export const setPersistence = async () => {};
export const onAuthStateChanged = (_a, fn) => { listeners.add(fn); queueMicrotask(() => fn(state.currentUser)); return () => listeners.delete(fn); };
export async function signInWithEmailAndPassword(_a, email, pw) {
  const u = users[email]; if (!u || u.pw !== pw) throw err('auth/invalid-credential');
  state.currentUser = mkUser(email, u.uid); emit(); return { user: state.currentUser };
}
export async function createUserWithEmailAndPassword(_a, email, pw) {
  if (users[email]) throw err('auth/email-already-in-use');
  users[email] = { uid: 'u' + Math.random().toString(36).slice(2), pw }; save();
  state.currentUser = mkUser(email, users[email].uid); emit(); return { user: state.currentUser };
}
export async function signOut() { state.currentUser = null; emit(); }
export const EmailAuthProvider = { credential: (email, pw) => ({ email, pw }) };
export async function reauthenticateWithCredential(user, cred) {
  const u = users[cred.email]; if (!u || u.uid !== user?.uid || u.pw !== cred.pw) throw err('auth/invalid-credential');
}
export async function updatePassword(user, pw) { const e = Object.keys(users).find(k => users[k].uid === user.uid); users[e].pw = pw; save(); }
