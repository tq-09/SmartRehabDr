import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getFirestoreDb } from './init';

const NOTIFICATIONS_COLLECTION = 'notifications';

/** @typedef {'exercise_added' | 'daily_reminder' | 'session_completed'} NotificationType */
/** @typedef {'doctor' | 'patient'} NotificationRecipientRole */

const EMPTY_UNSUBSCRIBE = () => {};

/**
 * @param {Date} [date]
 */
export function formatNotificationTimeHHmm(date = new Date()) {
  return date.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * @param {string} todayKey YYYY-MM-DD
 */
function getTodayDateKey(todayKey = new Date().toISOString().slice(0, 10)) {
  return todayKey;
}

/**
 * @param {object} params
 * @param {string} params.recipientId
 * @param {NotificationRecipientRole} params.recipientRole
 * @param {NotificationType} params.type
 * @param {string} params.title
 * @param {string} params.body
 * @param {string} params.createdBy
 * @param {string} [params.patientId]
 * @param {string} [params.doctorId]
 * @param {string} [params.planId]
 * @param {string} [params.sessionId]
 * @param {Record<string, unknown>} [params.meta]
 */
export async function createNotification(params) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');

  const docBody = {
    recipientId: params.recipientId,
    recipientRole: params.recipientRole,
    type: params.type,
    title: params.title.trim(),
    body: params.body.trim(),
    read: false,
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
  };

  if (params.patientId) docBody.patientId = params.patientId;
  if (params.doctorId) docBody.doctorId = params.doctorId;
  if (params.planId) docBody.planId = params.planId;
  if (params.sessionId) docBody.sessionId = params.sessionId;
  if (params.meta && typeof params.meta === 'object') docBody.meta = params.meta;

  const ref = await addDoc(collection(db, NOTIFICATIONS_COLLECTION), docBody);
  return ref.id;
}

/**
 * @param {string} exerciseRefId
 */
async function fetchExerciseLibraryName(exerciseRefId) {
  const db = getFirestoreDb();
  if (!db || !exerciseRefId) return 'تمرين';
  try {
    const snap = await getDoc(doc(db, 'exercises_library', exerciseRefId));
    if (!snap.exists()) return 'تمرين';
    return String(snap.data().name ?? 'تمرين');
  } catch {
    return 'تمرين';
  }
}

/**
 * إشعار للمريض عند إضافة الطبيب تمريناً جديداً.
 * @param {object} params
 * @param {string} params.patientId
 * @param {string} params.doctorId
 * @param {string} params.exerciseRefId
 * @param {string} [params.planId]
 */
export async function notifyPatientExerciseAdded(params) {
  const exerciseName = await fetchExerciseLibraryName(params.exerciseRefId);
  await createNotification({
    recipientId: params.patientId,
    recipientRole: 'patient',
    type: 'exercise_added',
    title: 'تمرين جديد',
    body: `أضاف طبيبك تمريناً جديداً: ${exerciseName}. افتح التطبيق لبدء التمرين.`,
    createdBy: params.doctorId,
    patientId: params.patientId,
    doctorId: params.doctorId,
    planId: params.planId,
    meta: { exerciseName },
  });
}

/**
 * إشعار للطبيب عند إكمال المريض جلسة.
 * @param {object} params
 * @param {string} params.patientId
 * @param {string} params.doctorId
 * @param {string} params.patientName
 * @param {string} [params.sessionId]
 * @param {Date} [params.completedAt]
 */
export async function notifyDoctorSessionCompleted(params) {
  const timeLabel = formatNotificationTimeHHmm(params.completedAt ?? new Date());
  const patientName = params.patientName?.trim() || 'المريض';

  await createNotification({
    recipientId: params.doctorId,
    recipientRole: 'doctor',
    type: 'session_completed',
    title: 'إكمال تمرين',
    body: `أنهى المريض ${patientName} التمرين في الساعة ${timeLabel}`,
    createdBy: params.patientId,
    patientId: params.patientId,
    doctorId: params.doctorId,
    sessionId: params.sessionId,
    meta: { patientName, completedAtLabel: timeLabel },
  });
}

/**
 * تذكير يومي للمريض — يُستدعى من تطبيق المريض عند فتح التطبيق في يوم جديد.
 * @param {string} patientId
 * @returns {Promise<boolean>} true إذا تم إنشاء إشعار جديد
 */
export async function ensureDailyExerciseReminder(patientId) {
  const db = getFirestoreDb();
  if (!db || !patientId) return false;

  const userRef = doc(db, 'users', patientId);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists() || userSnap.data().role !== 'patient') return false;

  const todayKey = getTodayDateKey();
  if (userSnap.data().lastDailyReminderDate === todayKey) return false;

  const plansSnap = await getDocs(
    query(
      collection(db, 'exercise_plans'),
      where('patientId', '==', patientId),
      where('isActive', '==', true),
      limit(1)
    )
  );
  if (plansSnap.empty) return false;

  await createNotification({
    recipientId: patientId,
    recipientRole: 'patient',
    type: 'daily_reminder',
    title: 'تمارين اليوم',
    body: 'تم تجديد تمارين اليوم. ابدأ تمارينك الجديدة الآن!',
    createdBy: patientId,
    patientId,
    meta: { reminderDate: todayKey },
  });

  await updateDoc(userRef, {
    lastDailyReminderDate: todayKey,
    updatedAt: serverTimestamp(),
  });

  return true;
}

/**
 * @param {string} recipientId
 * @param {(notifications: Array<Record<string, unknown> & { id: string }>) => void} onNext
 * @param {(error: Error) => void} [onError]
 * @param {number} [maxItems]
 */
export function subscribeNotificationsForRecipient(recipientId, onNext, onError = console.error, maxItems = 50) {
  const db = getFirestoreDb();
  if (!db || !recipientId) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const q = query(
    collection(db, NOTIFICATIONS_COLLECTION),
    where('recipientId', '==', recipientId),
    orderBy('createdAt', 'desc'),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    (snap) => {
      onNext(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError
  );
}

/**
 * @param {string} notificationId
 */
export async function markNotificationRead(notificationId) {
  const db = getFirestoreDb();
  if (!db || !notificationId) return;

  await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notificationId), {
    read: true,
    readAt: serverTimestamp(),
  });
}

/**
 * @param {string} notificationId
 */
export async function markNotificationUnread(notificationId) {
  const db = getFirestoreDb();
  if (!db || !notificationId) return;

  await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notificationId), {
    read: false,
    readAt: null,
  });
}
