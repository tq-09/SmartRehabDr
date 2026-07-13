import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getFirestoreDb } from './init';
import { notifyDoctorSessionCompleted, notifyPatientExerciseAdded } from './NotificationService';

const EMPTY_UNSUBSCRIBE = () => {};
const DEFAULT_ROM_SERIES = [40, 55, 70, 85, 95, 110, 120];
const DEFAULT_PAIN_SERIES = [8, 7, 5, 4, 4, 2, 1];

/** @param {import('firebase/firestore').Timestamp | import('firebase/firestore').FieldValue | Date | undefined | null} ts */
function timestampToMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  return 0;
}

function isTimestampToday(ts) {
  const ms = timestampToMs(ts);
  if (!ms) return false;
  const date = new Date(ms);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/** @param {unknown} value */
function toNumberOrNull(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** @param {string} inviteCode */
export function normalizeInviteCode(inviteCode) {
  return inviteCode.trim().toUpperCase().replace(/\s+/g, '');
}

/** @param {import('firebase/firestore').Timestamp | import('firebase/firestore').FieldValue | Date | undefined | null} ts */
export function formatDocDate(ts) {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  try {
    return ts.toDate().toISOString().slice(0, 10);
  } catch {
    return '—';
  }
}

/** @param {import('firebase/firestore').QueryDocumentSnapshot} d */
function mapPatientDoc(d) {
  const data = d.data();
  const med = data.medicalCondition && typeof data.medicalCondition === 'object' ? data.medicalCondition : {};
  return {
    id: d.id,
    name: String(data.fullName ?? ''),
    joint: String(med.joint ?? '—'),
    condition: String(med.diagnosis ?? med.condition ?? '—'),
    date: formatDocDate(data.createdAt),
    status: String(data.status ?? 'Active'),
  };
}

/** @param {import('firebase/firestore').QueryDocumentSnapshot | import('firebase/firestore').DocumentSnapshot} d */
function mapLibraryDoc(d) {
  const data = d.data() || {};
  return {
    id: d.id,
    name: String(data.title ?? data.name ?? ''),
    title: String(data.title ?? data.name ?? ''),
    category: String(data.category ?? 'Library'),
    icon: String(data.icon ?? data.iconName ?? 'human-handsup'),
    gifUrl: data.gifUrl ? String(data.gifUrl) : '',
    defaultTargetAngle: data.defaultTargetAngle,
    defaultDurationSec: data.defaultDurationSec,
  };
}

/** @param {import('firebase/firestore').QueryDocumentSnapshot | import('firebase/firestore').DocumentSnapshot} d */
function mapDoctorInviteDoc(d) {
  const data = d.data() || {};
  return {
    id: d.id,
    inviteCode: d.id,
    doctorId: String(data.doctorId ?? ''),
    doctorName: String(data.doctorName ?? ''),
    clinicId: String(data.clinicId ?? ''),
    clinicName: String(data.clinicName ?? ''),
    city: String(data.city ?? ''),
    isActive: data.isActive === true,
    expiresAt: data.expiresAt,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

/** @param {Record<string, unknown>} plan */
function isPlanActive(plan) {
  return plan.isActive !== false && plan.status !== 'inactive';
}

/**
 * @param {Record<string, unknown>} plan
 * @param {Record<string, unknown> | null} lib
 */
function mapPlanWithLibrary(plan, lib) {
  const sets = Number(plan.customSets ?? 0) || 0;
  const reps = Number(plan.customReps ?? 0) || 0;
  const dur = Number(plan.customDurationSec ?? 0) || 0;
  const targetAngle = toNumberOrNull(plan.customTargetAngle) ?? 0;
  let dosage = '—';
  if (sets && reps) dosage = `${sets} Sets × ${reps} Reps`;
  else if (dur) dosage = `${dur} sec`;

  return {
    id: String(plan.planId),
    planId: String(plan.planId),
    name: String(lib?.title ?? lib?.name ?? 'Exercise'),
    category: String(lib?.category ?? 'Treatment'),
    dosage,
    imageIcon: String(lib?.icon ?? 'dumbbell'),
    gifUrl: lib?.gifUrl ? String(lib.gifUrl) : '',
    exerciseRefId: plan.exerciseRefId ? String(plan.exerciseRefId) : '',
    customTargetAngle: targetAngle,
    customSets: plan.customSets,
    customReps: plan.customReps,
    customDurationSec: plan.customDurationSec,
  };
}

/**
 * @param {Record<string, unknown>} plan
 * @param {Record<string, unknown> | null} lib
 */
function mapTodayPlan(plan, lib) {
  return {
    planId: String(plan.planId),
    exerciseRefId: plan.exerciseRefId ? String(plan.exerciseRefId) : '',
    name: String(lib?.title ?? lib?.name ?? plan.exerciseRefId ?? 'Exercise'),
  };
}

function buildTodayExerciseStatus(patientState) {
  const completedPlanIds = new Set(
    patientState.sessions
      .filter((session) => isTimestampToday(session.date ?? session.createdAt))
      .map((session) => (session.planId ? String(session.planId) : ''))
      .filter(Boolean)
  );
  const exercises = patientState.plans.map((plan) => ({
    ...plan,
    isCompleted: completedPlanIds.has(plan.planId),
  }));
  const completedCount = exercises.filter((plan) => plan.isCompleted).length;
  const totalActivePlans = exercises.length;

  return {
    patientId: patientState.patient.id,
    patientName: patientState.patient.name || 'Patient',
    completedCount,
    totalActivePlans,
    status: totalActivePlans > 0 && completedCount === totalActivePlans ? 'Completed Today' : 'Pending',
    exercises,
  };
}

/**
 * مستخدمون تحت إشراف الطبيب (doctorId == معرف الطبيب في Auth).
 * @param {string} doctorUid
 */
export async function fetchPatientsForDoctor(doctorUid) {
  const db = getFirestoreDb();
  if (!db || !doctorUid) return [];

  const q = query(
    collection(db, 'users'),
    where('doctorId', '==', doctorUid),
    where('role', '==', 'patient')
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapPatientDoc);
}

/**
 * @param {string} doctorUid
 * @param {(patients: ReturnType<typeof mapPatientDoc>[]) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribePatientsForDoctor(doctorUid, onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db || !doctorUid) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const q = query(
    collection(db, 'users'),
    where('doctorId', '==', doctorUid),
    where('role', '==', 'patient')
  );
  return onSnapshot(q, (snap) => onNext(snap.docs.map(mapPatientDoc)), onError);
}

/**
 * @param {string} patientUid
 */
export async function fetchPatientUser(patientUid) {
  const db = getFirestoreDb();
  if (!db || !patientUid) return null;
  const ref = doc(db, 'users', patientUid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * @param {string} patientUid
 * @param {(patient: Record<string, unknown> | null) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribePatientUser(patientUid, onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db || !patientUid) {
    onNext(null);
    return EMPTY_UNSUBSCRIBE;
  }

  return onSnapshot(
    doc(db, 'users', patientUid),
    (snap) => onNext(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    onError
  );
}

/**
 * تحديث بيانات الحالة الطبية التي يحددها الطبيب لمريضه.
 * @param {string} patientUid
 * @param {{ condition?: string, diagnosis?: string, joint?: string, side?: string }} medicalCondition
 */
export async function updatePatientMedicalCondition(patientUid, medicalCondition) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');
  if (!patientUid) throw new Error('معرف المريض مطلوب');

  await updateDoc(doc(db, 'users', patientUid), {
    medicalCondition: {
      condition: medicalCondition.condition?.trim() || '',
      diagnosis: medicalCondition.diagnosis?.trim() || '',
      joint: medicalCondition.joint?.trim() || '',
      side: medicalCondition.side?.trim() || '',
    },
  });
}

/**
 * @param {string} exerciseRefId
 */
export async function fetchExerciseLibraryEntry(exerciseRefId) {
  const db = getFirestoreDb();
  if (!db || !exerciseRefId) return null;
  const ref = doc(db, 'exercises_library', exerciseRefId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return mapLibraryDoc(snap);
}

/**
 * خطط المريض + دمج عناوين التمارين من المكتبة.
 * @param {string} patientUid
 * @param {string} doctorUid
 */
export async function fetchTreatmentPlansWithLibrary(patientUid, doctorUid) {
  const db = getFirestoreDb();
  if (!db || !patientUid || !doctorUid) return [];

  const q = query(
    collection(db, 'exercise_plans'),
    where('patientId', '==', patientUid),
    where('doctorId', '==', doctorUid)
  );
  const snap = await getDocs(q);
  const plans = snap.docs.map((d) => ({ planId: d.id, ...d.data() })).filter(isPlanActive);

  return Promise.all(
    plans.map(async (p) => {
      const lib = p.exerciseRefId ? await fetchExerciseLibraryEntry(String(p.exerciseRefId)) : null;
      return mapPlanWithLibrary(p, lib);
    })
  );
}

/**
 * @param {string} patientUid
 * @param {string} doctorUid
 * @param {(plans: ReturnType<typeof mapPlanWithLibrary>[]) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribeTreatmentPlansWithLibrary(patientUid, doctorUid, onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db || !patientUid || !doctorUid) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const q = query(
    collection(db, 'exercise_plans'),
    where('patientId', '==', patientUid),
    where('doctorId', '==', doctorUid)
  );

  return onSnapshot(
    q,
    async (snap) => {
      try {
        const plans = snap.docs.map((d) => ({ planId: d.id, ...d.data() })).filter(isPlanActive);
        const rows = await Promise.all(
          plans.map(async (p) => {
            const lib = p.exerciseRefId ? await fetchExerciseLibraryEntry(String(p.exerciseRefId)) : null;
            return mapPlanWithLibrary(p, lib);
          })
        );
        onNext(rows);
      } catch (error) {
        onError(error);
      }
    },
    onError
  );
}

/**
 * حالة تمارين اليوم لكل مرضى الطبيب.
 * @param {string} doctorUid
 * @param {(rows: Array<{ patientId: string, patientName: string, completedCount: number, totalActivePlans: number, status: string, exercises: Array<{ planId: string, exerciseRefId: string, name: string, isCompleted: boolean }> }>) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribeTodayExerciseStatusForDoctor(doctorUid, onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db || !doctorUid) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const patientStates = new Map();
  const childUnsubscribers = new Map();

  const emit = () => {
    const rows = Array.from(patientStates.values()).map(buildTodayExerciseStatus);
    rows.sort((a, b) => a.patientName.localeCompare(b.patientName));
    onNext(rows);
  };

  const clearPatientSubscriptions = (patientId) => {
    const unsubs = childUnsubscribers.get(patientId) ?? [];
    unsubs.forEach((unsubscribe) => unsubscribe());
    childUnsubscribers.delete(patientId);
  };

  const patientsQuery = query(
    collection(db, 'users'),
    where('role', '==', 'patient'),
    where('doctorId', '==', doctorUid)
  );

  const unsubscribePatients = onSnapshot(
    patientsQuery,
    (patientsSnap) => {
      const activePatientIds = new Set(patientsSnap.docs.map((d) => d.id));

      Array.from(patientStates.keys()).forEach((patientId) => {
        if (!activePatientIds.has(patientId)) {
          patientStates.delete(patientId);
          clearPatientSubscriptions(patientId);
        }
      });

      patientsSnap.docs.forEach((patientDoc) => {
        const patient = mapPatientDoc(patientDoc);
        const existing = patientStates.get(patient.id);
        patientStates.set(patient.id, existing ?? { patient, plans: [], sessions: [] });
        patientStates.get(patient.id).patient = patient;

        if (childUnsubscribers.has(patient.id)) return;

        const plansQuery = query(
          collection(db, 'exercise_plans'),
          where('patientId', '==', patient.id),
          where('isActive', '==', true)
        );
        const sessionsQuery = query(
          collection(db, 'therapy_sessions'),
          where('patientId', '==', patient.id),
          orderBy('date', 'desc')
        );

        const unsubscribePlans = onSnapshot(
          plansQuery,
          async (plansSnap) => {
            try {
              const plans = await Promise.all(
                plansSnap.docs.map(async (d) => {
                  const plan = { planId: d.id, ...d.data() };
                  const lib = plan.exerciseRefId ? await fetchExerciseLibraryEntry(String(plan.exerciseRefId)) : null;
                  return mapTodayPlan(plan, lib);
                })
              );
              const state = patientStates.get(patient.id);
              if (!state) return;
              state.plans = plans;
              emit();
            } catch (error) {
              onError(error);
            }
          },
          onError
        );

        const unsubscribeSessions = onSnapshot(
          sessionsQuery,
          (sessionsSnap) => {
            const state = patientStates.get(patient.id);
            if (!state) return;
            state.sessions = sessionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
            emit();
          },
          onError
        );

        childUnsubscribers.set(patient.id, [unsubscribePlans, unsubscribeSessions]);
      });

      emit();
    },
    onError
  );

  return () => {
    unsubscribePatients();
    Array.from(childUnsubscribers.keys()).forEach(clearPatientSubscriptions);
    patientStates.clear();
  };
}

/**
 * @param {string} patientUid
 * @param {number} [maxSessions]
 */
export async function fetchTherapySessionsForPatient(patientUid, maxSessions = 14) {
  const db = getFirestoreDb();
  if (!db || !patientUid) return [];

  const q = query(collection(db, 'therapy_sessions'), where('patientId', '==', patientUid));
  const snap = await getDocs(q);
  return normalizeSessionDocs(snap.docs, maxSessions);
}

/**
 * @param {import('firebase/firestore').QueryDocumentSnapshot[]} docs
 * @param {number} maxSessions
 */
function normalizeSessionDocs(docs, maxSessions) {
  const rows = docs.map((d) => {
    const data = d.data();
    const performance = data.performance && typeof data.performance === 'object' ? data.performance : {};
    return {
      id: d.id,
      date: data.date ?? data.createdAt,
      planId: data.planId ? String(data.planId) : '',
      exerciseRefId: data.exerciseRefId ? String(data.exerciseRefId) : '',
      performance: {
        achievedReps: toNumberOrNull(performance.achievedReps ?? data.achievedReps) ?? 0,
        targetReps: toNumberOrNull(performance.targetReps ?? data.targetReps) ?? 0,
        achievedSets: toNumberOrNull(performance.achievedSets ?? data.achievedSets) ?? 0,
        targetSets: toNumberOrNull(performance.targetSets ?? data.targetSets) ?? 0,
        maxAngleReached: toNumberOrNull(performance.maxAngleReached ?? data.maxAngleReached) ?? 0,
        durationSeconds: toNumberOrNull(performance.durationSeconds ?? data.durationSeconds) ?? 0,
        accuracyScore: toNumberOrNull(performance.accuracyScore ?? data.accuracyScore) ?? 0,
      },
      painLevel: toNumberOrNull(data.painLevel),
      accuracyScore: toNumberOrNull(data.accuracyScore ?? performance.accuracyScore),
    };
  });

  rows.sort((a, b) => timestampToMs(b.date) - timestampToMs(a.date));
  if (maxSessions > 0) {
    return rows.slice(0, maxSessions).reverse();
  }
  return rows.reverse();
}

/**
 * @param {string} patientUid
 * @param {(sessions: ReturnType<typeof normalizeSessionDocs>) => void} onNext
 * @param {(error: Error) => void} [onError]
 * @param {number} [maxSessions]
 */
export function subscribeTherapySessionsForPatient(patientUid, onNext, onError = console.error, maxSessions = 14) {
  const db = getFirestoreDb();
  if (!db || !patientUid) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const q = query(collection(db, 'therapy_sessions'), where('patientId', '==', patientUid));
  return onSnapshot(q, (snap) => onNext(normalizeSessionDocs(snap.docs, maxSessions)), onError);
}

/** @param {Awaited<ReturnType<typeof fetchTherapySessionsForPatient>>} sessions */
export function buildPatientAnalytics(sessions) {
  const rom = sessions.map((s) => {
    const value = toNumberOrNull(s.performance?.maxAngleReached);
    return value ?? 0;
  });
  const pain = sessions.map((s) => s.painLevel ?? 0);
  const accuracy = sessions.map((s) => s.accuracyScore ?? s.performance?.accuracyScore ?? 0);
  const latestSession = sessions[sessions.length - 1] ?? null;
  const averageAccuracy =
    accuracy.length > 0 ? Math.round(accuracy.reduce((sum, value) => sum + value, 0) / accuracy.length) : 0;
  const totalAchievedReps = sessions.reduce((sum, s) => sum + (toNumberOrNull(s.performance?.achievedReps) ?? 0), 0);

  return {
    rom,
    pain,
    accuracy,
    sessions,
    summary: {
      sessionCount: sessions.length,
      latestRom: latestSession ? toNumberOrNull(latestSession.performance?.maxAngleReached) ?? 0 : 0,
      latestPain: latestSession ? latestSession.painLevel ?? 0 : 0,
      latestAccuracy: latestSession ? latestSession.accuracyScore ?? latestSession.performance?.accuracyScore ?? 0 : 0,
      averageAccuracy,
      totalAchievedReps,
    },
  };
}

/**
 * @param {string} patientUid
 */
export async function fetchPatientAnalytics(patientUid) {
  const sessions = await fetchTherapySessionsForPatient(patientUid, 14);
  return buildPatientAnalytics(sessions);
}

/**
 * @returns {Promise<{ rom: number[], pain: number[] }>}
 */
export async function fetchChartSeriesForPatient(patientUid) {
  const analytics = await fetchPatientAnalytics(patientUid);
  if (analytics.rom.length === 0) {
    return {
      rom: DEFAULT_ROM_SERIES,
      pain: DEFAULT_PAIN_SERIES,
    };
  }
  return { rom: analytics.rom, pain: analytics.pain };
}

/**
 * @param {string} patientUid
 * @param {(analytics: ReturnType<typeof buildPatientAnalytics>) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribePatientAnalytics(patientUid, onNext, onError = console.error, maxSessions = 0) {
  return subscribeTherapySessionsForPatient(
    patientUid,
    (sessions) => onNext(buildPatientAnalytics(sessions)),
    onError,
    maxSessions
  );
}

/**
 * قائمة مكتبة التمارين (للاختيار عند إضافة خطة).
 */
export async function fetchExercisesLibraryList() {
  const db = getFirestoreDb();
  if (!db) return [];
  const snap = await getDocs(collection(db, 'exercises_library'));
  return snap.docs.map(mapLibraryDoc);
}

/**
 * @param {(library: ReturnType<typeof mapLibraryDoc>[]) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribeExercisesLibraryList(onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  return onSnapshot(collection(db, 'exercises_library'), (snap) => onNext(snap.docs.map(mapLibraryDoc)), onError);
}

/**
 * @param {string} doctorUid
 * @param {(invites: ReturnType<typeof mapDoctorInviteDoc>[]) => void} onNext
 * @param {(error: Error) => void} [onError]
 */
export function subscribeDoctorInvitesForDoctor(doctorUid, onNext, onError = console.error) {
  const db = getFirestoreDb();
  if (!db || !doctorUid) {
    onNext([]);
    return EMPTY_UNSUBSCRIBE;
  }

  const q = query(collection(db, 'doctor_invites'), where('doctorId', '==', doctorUid));
  return onSnapshot(q, (snap) => onNext(snap.docs.map(mapDoctorInviteDoc)), onError);
}

/**
 * @param {object} params
 * @param {string} params.inviteCode
 * @param {string} params.doctorId
 * @param {string} params.doctorName
 * @param {string} params.clinicId
 * @param {string} params.clinicName
 * @param {string} params.city
 * @param {import('firebase/firestore').Timestamp | Date} [params.expiresAt]
 */
export async function createDoctorInvite(params) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');

  const inviteCode = normalizeInviteCode(params.inviteCode);
  if (!inviteCode) throw new Error('كود الدعوة مطلوب');
  if (!params.doctorId || !params.doctorName || !params.clinicId || !params.clinicName || !params.city) {
    throw new Error('بيانات الطبيب والعيادة مطلوبة لإنشاء كود الدعوة');
  }

  /** @type {Record<string, unknown>} */
  const docBody = {
    doctorId: params.doctorId,
    doctorName: params.doctorName.trim(),
    clinicId: params.clinicId.trim(),
    clinicName: params.clinicName.trim(),
    city: params.city.trim(),
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.expiresAt) docBody.expiresAt = params.expiresAt;

  await setDoc(doc(db, 'doctor_invites', inviteCode), docBody);
  return inviteCode;
}

/**
 * @param {string} inviteCode
 * @param {string} doctorId
 */
export async function deactivateDoctorInvite(inviteCode, doctorId) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');

  const normalizedCode = normalizeInviteCode(inviteCode);
  if (!normalizedCode) throw new Error('كود الدعوة مطلوب');

  await updateDoc(doc(db, 'doctor_invites', normalizedCode), {
    isActive: false,
    updatedAt: serverTimestamp(),
    updatedBy: doctorId,
  });
}

/**
 * إنشاء خطة تمرين للمريض.
 * @param {object} params
 * @param {string} params.patientId
 * @param {string} params.doctorId
 * @param {string} params.exerciseRefId
 * @param {number} params.customSets
 * @param {number} params.customReps
 * @param {number} [params.customTargetAngle]
 * @param {number} [params.customDurationSec]
 */
export async function addExerciseToPlan(params) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');
  if (!params.patientId || !params.doctorId || !params.exerciseRefId) {
    throw new Error('بيانات خطة التمرين غير مكتملة');
  }

  const customTargetAngle = toNumberOrNull(params.customTargetAngle);
  const customDurationSec = toNumberOrNull(params.customDurationSec) ?? 0;
  if (customTargetAngle == null || customTargetAngle <= 0) {
    throw new Error('زاوية الهدف مطلوبة ويجب أن تكون رقماً أكبر من صفر.');
  }

  /** @type {Record<string, unknown>} */
  const docBody = {
    patientId: params.patientId,
    doctorId: params.doctorId,
    exerciseRefId: params.exerciseRefId,
    customReps: Number(params.customReps) || 0,
    customSets: Number(params.customSets) || 0,
    customTargetAngle,
    customDurationSec,
    isActive: true,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const planRef = await addDoc(collection(db, 'exercise_plans'), docBody);

  try {
    await notifyPatientExerciseAdded({
      patientId: params.patientId,
      doctorId: params.doctorId,
      exerciseRefId: params.exerciseRefId,
      planId: planRef.id,
    });
  } catch (error) {
    console.warn('notifyPatientExerciseAdded', error);
  }
}

export const createExercisePlanEntry = addExerciseToPlan;

/**
 * تحديث زاوية الهدف داخل مستند الخطة نفسه حتى يستخدمها تطبيق المريض في حساب العدات.
 * @param {string} planId
 * @param {string} doctorId
 * @param {number} customTargetAngle
 */
export async function updateExercisePlanTargetAngle(planId, doctorId, customTargetAngle) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');
  if (!planId) throw new Error('معرف الخطة مطلوب');

  const targetAngle = toNumberOrNull(customTargetAngle);
  if (targetAngle == null || targetAngle <= 0) {
    throw new Error('زاوية الهدف مطلوبة ويجب أن تكون رقماً أكبر من صفر.');
  }

  await updateDoc(doc(db, 'exercise_plans', planId), {
    customTargetAngle: targetAngle,
    updatedAt: serverTimestamp(),
    updatedBy: doctorId,
  });
}

/**
 * تعطيل خطة بدون حذفها حتى تبقى نتائج الجلسات قابلة للتتبع.
 * @param {string} planId
 * @param {string} doctorId
 */
export async function deactivateExercisePlan(planId, doctorId) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');
  if (!planId) throw new Error('معرف الخطة مطلوب');

  await updateDoc(doc(db, 'exercise_plans', planId), {
    isActive: false,
    status: 'inactive',
    updatedAt: serverTimestamp(),
    updatedBy: doctorId,
  });
}

/**
 * تسجيل نتيجة جلسة من تطبيق المريض.
 * @param {object} params
 * @param {string} params.patientId
 * @param {string} [params.planId]
 * @param {string} [params.exerciseRefId]
 * @param {number} [params.painLevel]
 * @param {number} [params.accuracyScore]
 * @param {number} [params.achievedReps]
 * @param {number} [params.targetReps]
 * @param {number} [params.achievedSets]
 * @param {number} [params.targetSets]
 * @param {number} [params.completedReps]
 * @param {number} [params.maxAngleReached]
 * @param {number} [params.durationSeconds]
 * @param {Record<string, unknown>} [params.performance]
 */
export async function submitSessionResult(params) {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore غير جاهز');
  if (!params.patientId) throw new Error('معرف المريض مطلوب');
  if (!params.planId) throw new Error('معرف الخطة مطلوب لتسجيل الجلسة');

  const inputPerformance = params.performance ?? {};
  const painLevel = Math.max(0, Math.min(10, toNumberOrNull(params.painLevel) ?? 0));
  const achievedReps =
    toNumberOrNull(inputPerformance.achievedReps) ??
    toNumberOrNull(params.achievedReps) ??
    toNumberOrNull(params.completedReps) ??
    0;
  const targetReps = toNumberOrNull(inputPerformance.targetReps) ?? toNumberOrNull(params.targetReps) ?? 0;
  const achievedSets = toNumberOrNull(inputPerformance.achievedSets) ?? toNumberOrNull(params.achievedSets) ?? 0;
  const targetSets = toNumberOrNull(inputPerformance.targetSets) ?? toNumberOrNull(params.targetSets) ?? 0;
  const maxAngleReached =
    toNumberOrNull(inputPerformance.maxAngleReached) ?? toNumberOrNull(params.maxAngleReached) ?? 0;
  const durationSeconds =
    toNumberOrNull(inputPerformance.durationSeconds) ?? toNumberOrNull(params.durationSeconds) ?? 0;
  const accuracyScore =
    toNumberOrNull(inputPerformance.accuracyScore) ?? toNumberOrNull(params.accuracyScore) ?? 0;

  const performance = {
    achievedReps,
    targetReps,
    achievedSets,
    targetSets,
    maxAngleReached,
    durationSeconds,
    accuracyScore,
  };

  /** @type {Record<string, unknown>} */
  const docBody = {
    patientId: params.patientId,
    planId: params.planId,
    date: serverTimestamp(),
    createdAt: serverTimestamp(),
    performance,
    painLevel,
    accuracyScore,
  };
  if (params.exerciseRefId) docBody.exerciseRefId = params.exerciseRefId;

  const sessionRef = await addDoc(collection(db, 'therapy_sessions'), docBody);

  try {
    const patientSnap = await getDoc(doc(db, 'users', params.patientId));
    const patientData = patientSnap.exists() ? patientSnap.data() : null;
    const doctorId = patientData?.doctorId ? String(patientData.doctorId) : '';
    if (doctorId) {
      await notifyDoctorSessionCompleted({
        patientId: params.patientId,
        doctorId,
        patientName: String(patientData?.fullName ?? ''),
        sessionId: sessionRef.id,
        completedAt: new Date(),
      });
    }
  } catch (error) {
    console.warn('notifyDoctorSessionCompleted', error);
  }
}
