import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFirebaseConfig } from './env';

/** @type {import('firebase/app').FirebaseApp | null} */
let appSingleton = null;
/** @type {import('firebase/auth').Auth | null} */
let authSingleton = null;
/** @type {import('firebase/firestore').Firestore | null} */
let dbSingleton = null;

export function getFirebaseApp() {
  const cfg = getFirebaseConfig();
  if (!cfg) return null;
  if (!appSingleton) {
    appSingleton = getApps().length ? getApp() : initializeApp(cfg);
  }
  return appSingleton;
}

export function getFirebaseAuth() {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!authSingleton) {
    authSingleton = getAuth(app);
  }
  return authSingleton;
}

export function getFirestoreDb() {
  const app = getFirebaseApp();
  if (!app) return null;
  if (!dbSingleton) {
    dbSingleton = getFirestore(app);
  }
  return dbSingleton;
}
