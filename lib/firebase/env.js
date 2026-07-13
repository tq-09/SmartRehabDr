const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCoigdHY7gHJ7ha_exSdxe8JUklH4yFbHk',
  authDomain: 'rehabmotiontracker.firebaseapp.com',
  projectId: 'rehabmotiontracker',
  storageBucket: 'rehabmotiontracker.firebasestorage.app',
  messagingSenderId: '708974244274',
  appId: '1:708974244274:web:d8e93786793ec23e0a74ab',
  measurementId: 'G-H0MZR4QRS6',
};

/**
 * إعداد Firebase من متغيرات البيئة مع fallback لبيانات مشروع SmartRehab.
 * Firebase Web config ليس كلمة سر، لكن يفضل وضعه في `.env` عند النشر.
 */
export function getFirebaseConfig() {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || DEFAULT_FIREBASE_CONFIG.storageBucket,
    messagingSenderId:
      process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_FIREBASE_CONFIG.messagingSenderId,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId,
    measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || DEFAULT_FIREBASE_CONFIG.measurementId,
  };
}

export function isFirebaseConfigured() {
  return getFirebaseConfig() !== null;
}
