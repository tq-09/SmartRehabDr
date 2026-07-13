import { isApiConfigured } from '../config';
import { apiRequest } from './http';

/** @param {unknown} payload */
function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object' && 'data' in payload && Array.isArray(payload.data)) {
    return payload.data;
  }
  if (payload && typeof payload === 'object' && 'patients' in payload && Array.isArray(payload.patients)) {
    return payload.patients;
  }
  return [];
}

/** @param {Record<string, unknown>} row */
export function normalizePatientRow(row) {
  if (!row || typeof row !== 'object') return null;
  const id = row.id ?? row.patient_id;
  if (id === undefined || id === null) return null;
  return {
    id: String(id),
    name: String(row.name ?? row.full_name ?? ''),
    joint: String(row.joint ?? row.affected_joint ?? ''),
    condition: String(row.condition ?? row.condition_type ?? ''),
    date: String(row.date ?? row.start_date ?? ''),
    status: String(row.status ?? 'Active'),
  };
}

/** @param {Record<string, unknown>} info */
export function normalizePatientInfo(info) {
  if (!info || typeof info !== 'object') {
    return { name: '', age: 0, condition: '', session: '' };
  }
  const ageRaw = info.age ?? info.age_years ?? 0;
  const age = typeof ageRaw === 'number' ? ageRaw : Number(ageRaw) || 0;
  return {
    name: String(info.name ?? info.full_name ?? ''),
    age,
    condition: String(info.condition ?? info.condition_type ?? ''),
    session: String(info.session ?? info.session_label ?? ''),
  };
}

/** @param {Record<string, unknown>} row */
export function normalizeExerciseRow(row) {
  if (!row || typeof row !== 'object') return null;
  const id = row.id;
  if (id === undefined || id === null) return null;
  return {
    id: String(id),
    name: String(row.name ?? ''),
    category: String(row.category ?? ''),
    dosage: String(row.dosage ?? ''),
    imageIcon: String(row.imageIcon ?? row.image_icon ?? 'human'),
  };
}

/** @param {unknown} payload */
function unwrapPatientDetail(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const p = /** @type {Record<string, unknown>} */ (payload);
  if (p.data && typeof p.data === 'object') {
    return /** @type {Record<string, unknown>} */ (p.data);
  }
  return p;
}

export async function fetchPatientsFromApi() {
  const data = await apiRequest('/patients', { method: 'GET' });
  return unwrapList(data)
    .map((row) => normalizePatientRow(/** @type {Record<string, unknown>} */ (row)))
    .filter(Boolean);
}

/**
 * يتوقع الـ API (مثال):
 * GET /patients/:id
 * { "patient": { "name", "age", "condition", "session" }, "exercises": [ { "id", "name", "category", "dosage", "imageIcon"|"image_icon" } ] }
 *
 * @param {string} patientId
 */
export async function fetchPatientDashboardFromApi(patientId) {
  const data = await apiRequest(`/patients/${encodeURIComponent(patientId)}`, { method: 'GET' });
  const raw = unwrapPatientDetail(data);
  if (!raw) {
    return { info: normalizePatientInfo({}), exercises: [] };
  }

  const patientRaw = raw.patient;
  const info = normalizePatientInfo(
    patientRaw && typeof patientRaw === 'object' ? /** @type {Record<string, unknown>} */ (patientRaw) : raw
  );

  const exercisesRaw = raw.exercises ?? raw.treatment_plan;
  const list = Array.isArray(exercisesRaw) ? exercisesRaw : [];
  const exercises = list
    .map((row) => normalizeExerciseRow(/** @type {Record<string, unknown>} */ (row)))
    .filter(Boolean);

  return { info, exercises };
}

/**
 * POST /patients/:id/exercises
 * جسم JSON مقترح: exercise_id, name, category, dosage, image_icon
 *
 * @param {string} patientId
 * @param {{ id: string, name: string, category: string, dosage: string, icon?: string, imageIcon?: string }} exercisePayload
 */
export async function createPatientExerciseApi(patientId, exercisePayload) {
  const body = {
    exercise_id: exercisePayload.id,
    name: exercisePayload.name,
    category: exercisePayload.category,
    dosage: exercisePayload.dosage,
    image_icon: exercisePayload.icon ?? exercisePayload.imageIcon,
  };
  const data = await apiRequest(`/patients/${encodeURIComponent(patientId)}/exercises`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  if (data && typeof data === 'object') {
    const o = /** @type {Record<string, unknown>} */ (data);
    const row = o.exercise ?? o.data ?? o;
    if (row && typeof row === 'object') {
      const normalized = normalizeExerciseRow(/** @type {Record<string, unknown>} */ (row));
      if (normalized) return normalized;
    }
    if ('id' in o && o.id !== undefined && o.id !== null) {
      const normalized = normalizeExerciseRow({
        id: o.id,
        name: exercisePayload.name,
        category: exercisePayload.category,
        dosage: exercisePayload.dosage,
        image_icon: exercisePayload.icon ?? exercisePayload.imageIcon,
      });
      if (normalized) return normalized;
    }
  }

  return normalizeExerciseRow({
    id: `local-${Date.now()}`,
    name: exercisePayload.name,
    category: exercisePayload.category,
    dosage: exercisePayload.dosage,
    image_icon: exercisePayload.icon ?? exercisePayload.imageIcon,
  });
}

export { isApiConfigured };
