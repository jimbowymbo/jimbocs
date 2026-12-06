// Acceso con usuario + PIN respaldado por Firebase Authentication.
//
// Cada usuario es una cuenta de Firebase Auth con correo "sintético"
// (<usuario>@jimbococktails.firebaseapp.com) y contraseña derivada del PIN.
// La comprobación la hace el servidor de Firebase (que además limita los
// intentos), así que el PIN ya no se guarda en la base de datos.
//
// Migración automática: si alguien entra con un usuario antiguo (PIN guardado
// como SHA-256 en jimbo_users), se valida una última vez con ese hash, se crea
// su cuenta en Firebase Auth, se enlaza su nombre y se borra el hash.
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, setPersistence,
  browserLocalPersistence, browserSessionPersistence, reauthenticateWithCredential,
  EmailAuthProvider, updatePassword, onAuthStateChanged,
} from 'firebase/auth';
import { rememberName, nameFor } from './offline.js';
import { ref, get, set } from 'firebase/database';
import { auth, db } from './firebase.js';

export const normName = s => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
export const emailFor = name => `${name}@jimbococktails.firebaseapp.com`;
const pwFor = pin => `jimbo-pin-${pin}`; // Firebase exige 6+ caracteres

export class AuthError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const read = async path => { try { const s = await get(ref(db, path)); return s.exists() ? s.val() : null; } catch { return null; } };

const sha256 = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
const legacyMatches = async (pin, h) => {
  if (!Array.isArray(h)) return false;
  const a = await sha256(pin);
  return a.length === h.length && a.every((b, i) => b === h[i]);
};

const BAD_CREDENTIALS = new Set(['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email']);

function friendly(e) {
  if (e instanceof AuthError) return e;
  const c = e?.code || '';
  if (c === 'auth/too-many-requests') return new AuthError('rate', 'Demasiados intentos. Espera unos minutos.');
  if (c === 'auth/network-request-failed') return new AuthError('net', 'Sin conexión. Inténtalo de nuevo.');
  if (c === 'auth/operation-not-allowed') return new AuthError('config', 'El acceso con contraseña no está activado en Firebase.');
  if (c === 'auth/requires-recent-login') return new AuthError('recent', 'Vuelve a entrar para hacer este cambio.');
  if (BAD_CREDENTIALS.has(c)) return new AuthError('bad', 'Credenciales incorrectas.');
  console.error(e);
  return new AuthError('unknown', 'No se ha podido completar. Inténtalo de nuevo.');
}

// Enlaza nombre de usuario ↔ uid. Idempotente: las reglas dejan reescribir
// el nombre solo a su dueño, y lo rechazan si es de otra persona.
async function link(name, uid) {
  rememberName(uid, name);
  await set(ref(db, `jimbo_usernames/${name}`), uid);
  await set(ref(db, `jimbo_accounts/${uid}`), name);
}

// Borra el hash antiguo del PIN (si las reglas aún dejan verlo).
async function dropLegacy(name) {
  const legacy = await read(`jimbo_users/${name}`);
  if (legacy?.pinHash) { try { await set(ref(db, `jimbo_users/${name}`), { migrated: true }); } catch { /* reglas finales */ } }
}

const persistence = remember => setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);

export async function login(rawName, pin, remember = true) {
  const name = normName(rawName);
  if (!name || !/^\d{4}$/.test(pin)) throw new AuthError('bad', 'Credenciales incorrectas.');
  try {
    await persistence(remember);
    const cred = await signInWithEmailAndPassword(auth, emailFor(name), pwFor(pin));
    if ((await read(`jimbo_accounts/${cred.user.uid}`)) !== name) await link(name, cred.user.uid);
    await dropLegacy(name);
    return name;
  } catch (e) {
    if (!BAD_CREDENTIALS.has(e?.code)) throw friendly(e);
  }
  // ¿Usuario de antes de la migración?
  const legacy = await read(`jimbo_users/${name}`);
  if (!legacy?.pinHash || !(await legacyMatches(pin, legacy.pinHash))) throw new AuthError('bad', 'Credenciales incorrectas.');
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailFor(name), pwFor(pin));
    await link(name, cred.user.uid);
    await dropLegacy(name);
    return name;
  } catch (e) {
    if (e?.code === 'auth/email-already-in-use') throw new AuthError('bad', 'Credenciales incorrectas.');
    throw friendly(e);
  }
}

export async function register(rawName, pin, remember = true) {
  const name = normName(rawName);
  if (name.length < 2) throw new AuthError('name', 'Mínimo 2 caracteres.');
  if (!/^\d{4}$/.test(pin)) throw new AuthError('pin', 'El PIN debe tener exactamente 4 dígitos.');
  if (await read(`jimbo_users/${name}`)) throw new AuthError('taken', 'Ese nombre ya está en uso.');
  let cred;
  try {
    await persistence(remember);
    cred = await createUserWithEmailAndPassword(auth, emailFor(name), pwFor(pin));
  } catch (e) {
    if (e?.code === 'auth/email-already-in-use') throw new AuthError('taken', 'Ese nombre ya está en uso.');
    throw friendly(e);
  }
  try {
    await link(name, cred.user.uid);
  } catch {
    // El nombre lo tiene otra cuenta: deshacemos.
    try { await cred.user.delete(); } catch { await signOut(auth); }
    throw new AuthError('taken', 'Ese nombre ya está en uso.');
  }
  return name;
}

// Comprueba el PIN del usuario con sesión iniciada (p. ej. para abrir Configuración).
export async function verifyPin(name, pin) {
  try {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(emailFor(name), pwFor(pin)));
    return true;
  } catch (e) {
    if (BAD_CREDENTIALS.has(e?.code) || e?.code === 'auth/user-mismatch') return false;
    throw friendly(e);
  }
}

export async function changePin(name, oldPin, newPin) {
  if (!(await verifyPin(name, oldPin))) throw new AuthError('bad', 'El PIN actual es incorrecto.');
  try { await updatePassword(auth.currentUser, pwFor(newPin)); } catch (e) { throw friendly(e); }
}

export const logout = () => signOut(auth).catch(() => {});

// Resuelve con el nombre del usuario si hay una sesión guardada, o null.
export function restoreSession() {
  return new Promise(resolve => {
    const off = onAuthStateChanged(auth, async user => {
      off();
      if (!user) return resolve(null);
      let name = navigator.onLine ? await read(`jimbo_accounts/${user.uid}`) : null;
      // Sin conexión: el nombre guardado la última vez en este dispositivo.
      if (!name && !navigator.onLine) name = nameFor(user.uid);
      if (!name) { if (navigator.onLine) await logout(); return resolve(null); }
      rememberName(user.uid, name);
      resolve(name);
    }, () => resolve(null));
  });
}

export const lastUserKey = 'jimbo_last_user';
