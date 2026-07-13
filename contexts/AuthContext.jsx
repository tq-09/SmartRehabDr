import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword as firebaseUpdatePassword,
  updateProfile,
} from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getFirebaseAuth, getFirestoreDb } from '../lib/firebase/init';
import { isFirebaseConfigured } from '../lib/firebase/env';

const AuthContext = createContext(
  /** @type {{
   *   user: import('firebase/auth').User | null,
   *   profile: Record<string, unknown> | null,
   *   loading: boolean,
   *   signIn: (email: string, password: string) => Promise<void>,
   *   requestDoctorAccount: (params: { email: string, password: string, fullName: string, specialty?: string, hospital?: string, phone?: string, license?: string }) => Promise<void>,
   *   changePassword: (params: { currentPassword: string, newPassword: string }) => Promise<void>,
   *   updateProfileImage: (profileImage: string) => Promise<void>,
   *   signOut: () => Promise<void>,
   * }} */ (null)
);

async function fetchUserProfile(uid) {
  const db = getFirestoreDb();
  if (!db) return null;
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(/** @type {import('firebase/auth').User | null} */ (null));
  const [profile, setProfile] = useState(/** @type {Record<string, unknown> | null} */ (null));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setLoading(false);
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          setProfile(await fetchUserProfile(u.uid));
        } catch {
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return unsub;
  }, []);

  const signIn = useCallback(async (email, password) => {
    const auth = getFirebaseAuth();
    if (!auth) throw new Error('Firebase Auth غير مهيأ. تحقق من ملف .env');

    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);

    const data = await fetchUserProfile(cred.user.uid);
    if (!data) {
      await firebaseSignOut(auth);
      throw new Error('لا يوجد مستند في users لهذا الحساب. أنشئه من Console.');
    }
    if (data.role !== 'doctor') {
      await firebaseSignOut(auth);
      throw new Error('هذه البوابة مخصصة لحسابات الأطباء فقط.');
    }
    if (data.status !== 'Active') {
      await firebaseSignOut(auth);
      throw new Error('حسابك بانتظار موافقة الأدمن. ستتمكن من الدخول بعد تفعيل الحساب.');
    }
    setProfile(data);
  }, []);

  const requestDoctorAccount = useCallback(async ({ email, password, fullName, specialty, hospital, phone, license }) => {
    const auth = getFirebaseAuth();
    const db = getFirestoreDb();
    if (!auth || !db) throw new Error('Firebase غير مهيأ. تحقق من الإعدادات.');

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    if (!trimmedName) throw new Error('اكتب اسم الطبيب.');

    const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
    await updateProfile(cred.user, { displayName: trimmedName });

    await setDoc(doc(db, 'users', cred.user.uid), {
      uid: cred.user.uid,
      fullName: trimmedName,
      email: trimmedEmail,
      role: 'doctor',
      status: 'pendingApproval',
      specialty: specialty?.trim() || '',
      hospital: hospital?.trim() || '',
      phone: phone?.trim() || '',
      license: license?.trim() || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
  }, []);

  const updateProfileImage = useCallback(async (profileImage) => {
    const auth = getFirebaseAuth();
    const db = getFirestoreDb();
    const currentUser = auth?.currentUser;
    if (!auth || !db || !currentUser) throw new Error('يجب تسجيل الدخول أولاً.');

    const trimmed = typeof profileImage === 'string' ? profileImage.trim() : '';
    await updateDoc(doc(db, 'users', currentUser.uid), {
      profileImage: trimmed,
      updatedAt: serverTimestamp(),
    });

    setProfile((prev) => (prev ? { ...prev, profileImage: trimmed } : prev));
  }, []);

  const changePassword = useCallback(async ({ currentPassword, newPassword }) => {
    const auth = getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!auth || !currentUser) throw new Error('يجب تسجيل الدخول أولاً.');
    if (!currentUser.email) throw new Error('لا يمكن تغيير كلمة المرور لهذا الحساب بدون بريد إلكتروني.');

    const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
    await reauthenticateWithCredential(currentUser, credential);
    await firebaseUpdatePassword(currentUser, newPassword);
  }, []);

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) await firebaseSignOut(auth);
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      signIn,
      requestDoctorAccount,
      changePassword,
      updateProfileImage,
      signOut,
    }),
    [user, profile, loading, signIn, requestDoctorAccount, changePassword, updateProfileImage, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth يجب أن يُستدعى داخل AuthProvider');
  }
  return ctx;
}
