// Inicialización de Firebase compartida por la app.
import { initializeApp } from 'firebase/app';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

const FB = {
  apiKey: 'AIzaSyCequ_IRHIuPfsceCEnKqgM29Nq9QEA6EY',
  authDomain: 'jimbococktails.firebaseapp.com',
  databaseURL: 'https://jimbococktails-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'jimbococktails',
  storageBucket: 'jimbococktails.firebasestorage.app',
  messagingSenderId: '81027495505',
  appId: '1:81027495505:web:ad0b49a3badea79909aa70',
};

const app = initializeApp(FB);
export const db = getDatabase(app);
export const auth = getAuth(app);
auth.languageCode = 'es';

// `npm run dev:emu` → usa los emuladores locales en vez de la base de datos real.
if (import.meta.env?.VITE_FIREBASE_EMULATOR === '1') {
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
