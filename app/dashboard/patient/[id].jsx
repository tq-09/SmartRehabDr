import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AddExerciseModal from '../../../components/exercises/AddExerciseModal';
import { WeekSelector } from '../../../components/WeekSelector';
import { COLORS, SHADOWS } from '../../../constants/theme';
import { useAuth } from '../../../contexts/AuthContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import {
  createPatientExerciseApi,
  fetchPatientDashboardFromApi,
  isApiConfigured,
} from '../../../lib/api/patients';
import { isFirebaseConfigured } from '../../../lib/firebase/env';
import {
  buildPatientAnalytics,
  createExercisePlanEntry,
  deactivateExercisePlan,
  fetchExercisesLibraryList,
  fetchPatientUser,
  fetchTreatmentPlansWithLibrary,
  subscribeExercisesLibraryList,
  subscribePatientAnalytics,
  subscribePatientUser,
  subscribeTreatmentPlansWithLibrary,
  updateExercisePlanTargetAngle,
  updatePatientMedicalCondition,
} from '../../../lib/firestore/queries';
import {
  buildWeekOptions,
  filterSessionsByWeek,
  getRehabAnchorMs,
  timestampToMs,
} from '../../../lib/rehabWeeks';

const MOCK_PATIENT_INFO = {
  name: 'Michael Smith',
  age: 34,
  condition: 'ACL Tear',
  session: 'Week 4 / 12',
};



const MOCK_EXERCISES = [
  { id: '1', name: 'Knee Extension', category: 'Strengthening', dosage: '3 Sets x 10 Reps', imageIcon: 'human-handsdown' },
  { id: '2', name: 'Heel Slides', category: 'Flexibility', dosage: '5 Minutes', imageIcon: 'human-handsup' },
  { id: '3', name: 'Straight Leg Raise', category: 'Strengthening', dosage: '3 Sets x 12 Reps', imageIcon: 'human' },
];

const EMPTY_ANALYTICS = {
  sessions: [],
  summary: {
    sessionCount: 0,
    latestRom: 0,
    latestPain: 0,
    latestAccuracy: 0,
    averageAccuracy: 0,
    totalAchievedReps: 0,
  },
};
const CHART_PLOT_HEIGHT = 180;
const CHART_TOP_MARGIN = 40;
const CHART_BOTTOM_MARGIN = 10;
const CHART_TOTAL_HEIGHT = CHART_TOP_MARGIN + CHART_PLOT_HEIGHT + CHART_BOTTOM_MARGIN;
const CHART_PADDING_X = 12;
const POINT_SPACING = 78;

function formatSessionDate(value) {
  if (!value || typeof value.toDate !== 'function') return '—';
  try {
    return value.toDate().toISOString().slice(5, 10);
  } catch {
    return '—';
  }
}

function buildWeekExerciseStatus(exercises, sessions, weekIndex, anchorMs) {
  const weekSessions = filterSessionsByWeek(sessions, weekIndex, anchorMs);
  const completedPlanIds = new Set(
    weekSessions.map((session) => String(session.planId ?? '')).filter(Boolean)
  );
  const rows = exercises.map((exercise) => ({
    planId: String(exercise.planId ?? exercise.id),
    name: exercise.name,
    isCompleted: completedPlanIds.has(String(exercise.planId ?? exercise.id)),
  }));
  const completedCount = rows.filter((exercise) => exercise.isCompleted).length;
  const totalActivePlans = rows.length;

  return {
    completedCount,
    totalActivePlans,
    status: totalActivePlans > 0 && completedCount === totalActivePlans ? 'Completed' : 'Pending',
    exercises: rows,
  };
}

function buildSessionPoints(sessions, metric) {
  const recent = sessions.slice(-8);
  const offset = sessions.length - recent.length;
  return recent.map((session, index) => {
    const performance = session.performance ?? {};
    const rawValue =
      metric === 'pain'
        ? session.painLevel
        : metric === 'accuracy'
          ? session.accuracyScore ?? performance.accuracyScore
          : performance.maxAngleReached;
    return {
      value: Number(rawValue) || 0,
      sessionLabel: `S${offset + index + 1}`,
      dateLabel: formatSessionDate(session.date),
    };
  });
}

function getPointY(value, minValue, range) {
  const maxValue = minValue + range;
  const clampedValue = Math.max(minValue, Math.min(value, maxValue));
  return CHART_TOP_MARGIN + (1 - (clampedValue - minValue) / range) * CHART_PLOT_HEIGHT;
}

function LineSegment({ from, to, color, minValue, range }) {
  const x1 = from.x;
  const y1 = getPointY(from.value, minValue, range);
  const x2 = to.x;
  const y2 = getPointY(to.value, minValue, range);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = `${Math.atan2(dy, dx)}rad`;

  return (
    <View
      style={[
        styles.lineSegment,
        {
          left: x1,
          top: y1,
          width: length,
          backgroundColor: color,
          transform: [{ rotate: angle }],
        },
      ]}
    />
  );
}

function buildCumulativeAveragePoints(points) {
  let total = 0;
  return points.map((point, index) => {
    total += point.value;
    return {
      ...point,
      value: Math.round(total / (index + 1)),
    };
  });
}

function LineChart({ title, points, color, suffix = '', minValue = 0, maxValue = null, ticks = null, averageLine = false }) {
  const { t } = useLanguage();
  const [plotWidth, setPlotWidth] = useState(0);
  const values = points.map((point) => point.value);
  const safeMax = maxValue ?? Math.max(...values, 1);
  const yLabels = ticks ? [...ticks].reverse() : Array.from({ length: 5 }, (_, index) => {
    const value = safeMax - ((safeMax - minValue) / 4) * index;
    return Math.round(value);
  });
  const range = Math.max(safeMax - minValue, 1);
  const minimumDataWidth = (Math.max(points.length, 1) - 1) * POINT_SPACING + CHART_PADDING_X * 2;
  const chartWidth = Math.max(plotWidth || 0, minimumDataWidth, 280);
  const withPositions = (sourcePoints) =>
    sourcePoints.map((point, index) => ({
      ...point,
      x:
        sourcePoints.length === 1
          ? chartWidth / 2
          : CHART_PADDING_X + index * ((chartWidth - CHART_PADDING_X * 2) / (sourcePoints.length - 1)),
      y: getPointY(point.value, minValue, range),
    }));
  const positionedPoints = withPositions(points);
  const positionedAveragePoints = withPositions(buildCumulativeAveragePoints(points));

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>{title}</Text>
      <View style={styles.pointChartBody}>
        <View style={styles.yAxis}>
          {yLabels.map((label) => (
            <Text key={label} style={[styles.yAxisLabel, { top: getPointY(label, minValue, range) - 8 }]}>
              {label}
            </Text>
          ))}
        </View>
        <View
          style={styles.pointChartMain}
          onLayout={(event) => setPlotWidth(Math.floor(event.nativeEvent.layout.width))}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View>
          <View style={[styles.pointPlot, { width: chartWidth }]}>
            {yLabels.map((label) => (
              <View key={label} style={[styles.gridLine, { top: getPointY(label, minValue, range) }]} />
            ))}
            {averageLine && points.length ? (
              positionedAveragePoints.slice(0, -1).map((point, index) => (
                <LineSegment
                  key={`${point.sessionLabel}-avg-line-${index}`}
                  from={point}
                  to={positionedAveragePoints[index + 1]}
                  color={COLORS.primary}
                  minValue={minValue}
                  range={range}
                />
              ))
            ) : null}
            {points.length ? (
              <>
                {positionedPoints.slice(0, -1).map((point, index) => (
                  <LineSegment
                    key={`${point.sessionLabel}-line-${index}`}
                    from={point}
                    to={positionedPoints[index + 1]}
                    color={color}
                    minValue={minValue}
                    range={range}
                  />
                ))}
                {positionedPoints.map((point, index) => (
                  <View
                    key={`${point.sessionLabel}-${index}`}
                    style={[styles.chartPoint, { left: point.x, top: point.y, backgroundColor: color }]}
                  >
                    <Text style={styles.pointValue}>
                      {point.value}
                      {suffix}
                    </Text>
                  </View>
                ))}
                {averageLine ? (
                  positionedAveragePoints.map((point, index) => (
                    <View
                      key={`${point.sessionLabel}-avg-${index}`}
                      style={[styles.averagePoint, { left: point.x, top: point.y }]}
                    />
                  ))
                ) : null}
              </>
            ) : (
              <Text style={styles.emptyChartText}>{t('noSessionData')}</Text>
            )}
          </View>
          {averageLine && points.length ? (
            <View style={styles.chartLegend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: color }]} />
                <Text style={styles.legendText}>{t('sessionAccuracy')}</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: COLORS.primary }]} />
                <Text style={styles.legendText}>{t('cumulativeAverage')}</Text>
              </View>
            </View>
          ) : null}
          <View style={[styles.xAxis, { width: chartWidth }]}>
            {positionedPoints.map((point, index) => (
              <View key={`${point.sessionLabel}-${index}`} style={[styles.xAxisItem, { left: point.x - 24 }]}>
                <Text style={styles.xSessionLabel}>{point.sessionLabel}</Text>
                <Text style={styles.xDateLabel}>{point.dateLabel}</Text>
              </View>
            ))}
          </View>
          </View>
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

export default function PatientDashboardScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const [deleteMode, setDeleteMode] = useState(false);
  const [isModalVisible, setModalVisible] = useState(false);
  const [patientInfo, setPatientInfo] = useState(() =>
    isFirebaseConfigured() ? { name: '', age: 0, condition: '', session: '' } : MOCK_PATIENT_INFO
  );
  const [exercises, setExercises] = useState(() => (isFirebaseConfigured() ? [] : MOCK_EXERCISES));
  const [libraryItems, setLibraryItems] = useState(/** @type {Array<{id: string, name: string, category: string, icon: string, defaultTargetAngle?: unknown, defaultDurationSec?: unknown}>} */ ([]));
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [medicalForm, setMedicalForm] = useState({ condition: '', diagnosis: '', joint: '', side: '' });
  const [isEditingMedical, setIsEditingMedical] = useState(false);
  const [savingMedical, setSavingMedical] = useState(false);
  const [successMessage, setSuccessMessage] = useState(/** @type {string | null} */ (null));
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(/** @type {string | null} */ (null));
  const [editingPlanId, setEditingPlanId] = useState(/** @type {string | null} */ (null));
  const [targetAngleDraft, setTargetAngleDraft] = useState('');
  const [savingPlanId, setSavingPlanId] = useState(/** @type {string | null} */ (null));
  const [selectedWeekKey, setSelectedWeekKey] = useState('current');
  const [patientCreatedAtMs, setPatientCreatedAtMs] = useState(0);

  const loadFirebasePatient = useCallback(async () => {
    const patientId = id ? String(id) : '';
    if (!patientId || !user) return;

    setDetailLoading(true);
    setDetailError(null);
    try {
      const u = await fetchPatientUser(patientId);
      if (u && typeof u === 'object') {
        if (u.doctorId && u.doctorId !== user.uid) {
          throw new Error('هذا المريض غير مرتبط بحساب الطبيب الحالي.');
        }
        const med =
          u.medicalCondition && typeof u.medicalCondition === 'object'
            ? /** @type {Record<string, string>} */ (u.medicalCondition)
            : {};
        setPatientInfo({
          name: String(u.fullName ?? ''),
          age: 0,
          condition: String(med.diagnosis ?? '—'),
          session: [med.joint, med.side].filter(Boolean).join(' · ') || '—',
        });
        setPatientCreatedAtMs(timestampToMs(u.createdAt));
        if (!isEditingMedical) {
          setMedicalForm({
            condition: String(med.condition ?? ''),
            diagnosis: String(med.diagnosis ?? ''),
            joint: String(med.joint ?? ''),
            side: String(med.side ?? ''),
          });
        }
      } else {
        setPatientInfo({ name: '', age: 0, condition: '—', session: '—' });
        setPatientCreatedAtMs(0);
      }

      const plans = await fetchTreatmentPlansWithLibrary(patientId, user.uid);
      setExercises(plans);

      const lib = await fetchExercisesLibraryList();
      setLibraryItems(lib);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'تعذر تحميل بيانات المريض';
      setDetailError(msg);
      setPatientInfo(MOCK_PATIENT_INFO);
      setExercises(MOCK_EXERCISES);
    } finally {
      setDetailLoading(false);
    }
  }, [id, user, isEditingMedical]);

  useEffect(() => {
    let cancelled = false;
    const patientId = id ? String(id) : '';

    if (isFirebaseConfigured()) {
      if (!patientId || !user) {
        setPatientInfo(MOCK_PATIENT_INFO);
        setExercises(MOCK_EXERCISES);
        setDetailError(null);
        setDetailLoading(false);
        return () => {
          cancelled = true;
        };
      }
      setDetailLoading(true);
      setDetailError(null);

      const unsubPatient = subscribePatientUser(
        patientId,
        (u) => {
          if (cancelled) return;
          if (u && typeof u === 'object') {
            if (u.doctorId && u.doctorId !== user.uid) {
              setDetailError('هذا المريض غير مرتبط بحساب الطبيب الحالي.');
              setPatientInfo({ name: '', age: 0, condition: '—', session: '—' });
              setDetailLoading(false);
              return;
            }
            const med =
              u.medicalCondition && typeof u.medicalCondition === 'object'
                ? /** @type {Record<string, string>} */ (u.medicalCondition)
                : {};
            setPatientInfo({
              name: String(u.fullName ?? ''),
              age: 0,
              condition: String(med.diagnosis ?? med.condition ?? '—'),
              session: [med.joint, med.side].filter(Boolean).join(' · ') || '—',
            });
            setPatientCreatedAtMs(timestampToMs(u.createdAt));
            if (!isEditingMedical) {
              setMedicalForm({
                condition: String(med.condition ?? ''),
                diagnosis: String(med.diagnosis ?? ''),
                joint: String(med.joint ?? ''),
                side: String(med.side ?? ''),
              });
            }
          } else {
            setPatientInfo({ name: '', age: 0, condition: '—', session: '—' });
            setPatientCreatedAtMs(0);
          }
          setDetailLoading(false);
        },
        (error) => {
          if (cancelled) return;
          setDetailError(error instanceof Error ? error.message : 'تعذر تحميل بيانات المريض');
          setDetailLoading(false);
        }
      );

      const unsubPlans = subscribeTreatmentPlansWithLibrary(
        patientId,
        user.uid,
        (plans) => {
          if (cancelled) return;
          setExercises(plans);
        },
        (error) => {
          if (cancelled) return;
          setDetailError(error instanceof Error ? error.message : 'تعذر تحميل الخطة العلاجية');
          setExercises([]);
        }
      );

      const unsubAnalytics = subscribePatientAnalytics(
        patientId,
        async (analytics) => { // 👈 تأكد من إضافة كلمة async هنا
          if (cancelled) return;
          
          // 👇 الإضافة هنا: جلب وقت الوصول العالمي وطباعته
          if (analytics && analytics.sessions && analytics.sessions.length > 0) {
            const receiveTime = Date.now();
            console.log(`result of receiving time(doctor side): ${receiveTime}`);
          }

          setAnalytics(analytics);
        },
        (error) => {
          if (cancelled) return;
          setDetailError(error instanceof Error ? error.message : 'تعذر تحميل التحليلات');
          setAnalytics(EMPTY_ANALYTICS);
        }
      );

      const unsubLibrary = subscribeExercisesLibraryList(
        (lib) => {
          if (cancelled) return;
          setLibraryItems(lib);
        },
        (error) => {
          if (cancelled) return;
          setDetailError(error instanceof Error ? error.message : 'تعذر تحميل مكتبة التمارين');
          setLibraryItems([]);
        }
      );

      return () => {
        cancelled = true;
        unsubPatient();
        unsubPlans();
        unsubAnalytics();
        unsubLibrary();
      };
    }

    if (!isApiConfigured() || !patientId) {
      setPatientInfo(MOCK_PATIENT_INFO);
      setExercises(MOCK_EXERCISES);
      setDetailError(null);
      setDetailLoading(false);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const { info, exercises: list } = await fetchPatientDashboardFromApi(patientId);
        if (cancelled) return;
        setPatientInfo(info.name ? info : MOCK_PATIENT_INFO);
        setExercises(list.length ? list : []);
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : 'تعذر تحميل بيانات المريض';
        setDetailError(msg);
        setPatientInfo(MOCK_PATIENT_INFO);
        setExercises(MOCK_EXERCISES);
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, user, loadFirebasePatient, isEditingMedical]);

  const handleDelete = async (exId) => {
    if (isFirebaseConfigured() && user) {
      try {
        await deactivateExercisePlan(exId, user.uid);
      } catch (error) {
        setDetailError(error instanceof Error ? error.message : 'تعذر حذف التمرين من الخطة');
      }
      return;
    }
    setExercises((prev) => prev.filter((ex) => ex.id !== exId));
  };

  const startEditingPlan = (exercise) => {
    const planId = String(exercise.planId ?? exercise.id);
    setEditingPlanId(planId);
    setTargetAngleDraft(
      exercise.customTargetAngle != null && Number.isFinite(Number(exercise.customTargetAngle))
        ? String(Number(exercise.customTargetAngle))
        : ''
    );
    setDetailError(null);
    setSuccessMessage(null);
  };

  const handleSavePlanTargetAngle = async (exercise) => {
    const planId = String(exercise.planId ?? exercise.id);
    const targetAngle = Number(targetAngleDraft);
    setDetailError(null);
    setSuccessMessage(null);

    if (!Number.isFinite(targetAngle) || targetAngle <= 0) {
      setDetailError('زاوية الهدف مطلوبة ويجب أن تكون رقماً أكبر من صفر.');
      return;
    }

    setSavingPlanId(planId);
    try {
      if (isFirebaseConfigured() && user) {
        await updateExercisePlanTargetAngle(planId, user.uid, targetAngle);
      } else {
        setExercises((prev) =>
          prev.map((item) =>
            String(item.planId ?? item.id) === planId ? { ...item, customTargetAngle: targetAngle } : item
          )
        );
      }
      setEditingPlanId(null);
      setTargetAngleDraft('');
      setSuccessMessage('تم تحديث زاوية الهدف في الخطة العلاجية.');
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'تعذر تحديث زاوية الهدف');
    } finally {
      setSavingPlanId(null);
    }
  };

  const handleSaveMedicalCondition = async () => {
    const patientId = id ? String(id) : '';
    if (!patientId) return;
    setSavingMedical(true);
    setDetailError(null);
    setSuccessMessage(null);
    try {
      await updatePatientMedicalCondition(patientId, medicalForm);
      setSuccessMessage('تم تحديث معلومات الحالة الطبية.');
      setIsEditingMedical(false);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'تعذر تحديث معلومات الحالة الطبية');
    } finally {
      setSavingMedical(false);
    }
  };

  const anchorMs = useMemo(() => {
    const sessionTimes = analytics.sessions
      .map((session) => timestampToMs(session.date))
      .filter((ms) => ms > 0);
    const firstSessionMs = sessionTimes.length ? Math.min(...sessionTimes) : 0;
    return getRehabAnchorMs(patientCreatedAtMs, firstSessionMs);
  }, [patientCreatedAtMs, analytics.sessions]);

  const weekOptions = useMemo(
    () => buildWeekOptions(anchorMs, t, language),
    [anchorMs, t, language]
  );

  const selectedWeek = useMemo(() => {
    if (selectedWeekKey === 'current') {
      return weekOptions.find((option) => option.key === 'current') ?? weekOptions[0] ?? null;
    }
    return weekOptions.find((option) => option.key === selectedWeekKey) ?? weekOptions[0] ?? null;
  }, [weekOptions, selectedWeekKey]);

  const weekFilteredSessions = useMemo(() => {
    if (!selectedWeek) return [];
    return filterSessionsByWeek(analytics.sessions, selectedWeek.weekIndex, anchorMs);
  }, [analytics.sessions, selectedWeek, anchorMs]);

  const weekAnalytics = useMemo(
    () => buildPatientAnalytics(weekFilteredSessions),
    [weekFilteredSessions]
  );

  const weekStatus = useMemo(() => {
    if (!selectedWeek) {
      return { completedCount: 0, totalActivePlans: 0, status: 'Pending', exercises: [] };
    }
    return buildWeekExerciseStatus(exercises, analytics.sessions, selectedWeek.weekIndex, anchorMs);
  }, [exercises, analytics.sessions, selectedWeek, anchorMs]);

  const displayedExercises = useMemo(() => {
    if (!selectedWeek || selectedWeek.key === 'current') return exercises;
    const activePlanIds = new Set(
      weekFilteredSessions.map((session) => String(session.planId ?? '')).filter(Boolean)
    );
    if (!activePlanIds.size) return [];
    return exercises.filter((exercise) => activePlanIds.has(String(exercise.planId ?? exercise.id)));
  }, [exercises, selectedWeek, weekFilteredSessions]);

  const hasRealSessions = weekFilteredSessions.length > 0;
  const romPoints = buildSessionPoints(weekFilteredSessions, 'rom');
  const painPoints = buildSessionPoints(weekFilteredSessions, 'pain');
  const accuracyPoints = buildSessionPoints(weekFilteredSessions, 'accuracy');
  const isWeekCompleted = weekStatus.status === 'Completed';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
      <View style={styles.headerCard}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.textDark} />
        </TouchableOpacity>

        <View style={styles.patientInfo}>
          <Text style={styles.patientName}>
            {patientInfo.name} <Text style={styles.idText}>({t('id')}: {id})</Text>
          </Text>
          {detailError ? <Text style={styles.detailErrorText}>{detailError}</Text> : null}
          {successMessage ? <Text style={styles.successText}>{successMessage}</Text> : null}
          {detailLoading ? (
            <View style={styles.detailLoadingRow}>
              <ActivityIndicator size="small" color={COLORS.primary} />
            </View>
          ) : null}
          <View style={styles.tagsRow}>
            {patientInfo.age ? (
              <View style={styles.tag}>
                <Text style={styles.tagText}>{t('age')}: {patientInfo.age}</Text>
              </View>
            ) : null}
            <View style={styles.tag}>
              <Text style={styles.tagText}>{t('condition')}: {patientInfo.condition}</Text>
            </View>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{patientInfo.session}</Text>
            </View>
          </View>
        </View>
      </View>

      <WeekSelector
        title={t('weekFilterTitle')}
        options={weekOptions}
        selectedKey={selectedWeekKey}
        onSelect={setSelectedWeekKey}
      />

      <View style={styles.medicalCard}>
        <View style={styles.medicalHeader}>
          <View>
            <Text style={styles.sectionTitle}>{t('medicalCondition')}</Text>
            <Text style={styles.sectionSubtitle}>{t('medicalConditionSubtitle')}</Text>
          </View>
          {isEditingMedical ? (
            <TouchableOpacity
              style={[styles.saveMedicalBtn, savingMedical && { opacity: 0.7 }]}
              onPress={handleSaveMedicalCondition}
              disabled={savingMedical}
            >
              {savingMedical ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.saveMedicalText}>{t('save')}</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.editMedicalBtn} onPress={() => setIsEditingMedical(true)}>
              <MaterialCommunityIcons name="pencil-outline" size={18} color={COLORS.primary} />
              <Text style={styles.editMedicalText}>{t('edit')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.medicalGrid}>
          <View style={styles.medicalInputGroup}>
            <Text style={styles.inputLabel}>{t('condition')}</Text>
            <TextInput
              style={[styles.medicalInput, !isEditingMedical && styles.medicalInputDisabled]}
              placeholder="ACL Tear"
              placeholderTextColor={COLORS.textLight}
              value={medicalForm.condition}
              editable={isEditingMedical}
              onChangeText={(value) => setMedicalForm((prev) => ({ ...prev, condition: value }))}
            />
          </View>
          <View style={styles.medicalInputGroup}>
            <Text style={styles.inputLabel}>{t('diagnosis')}</Text>
            <TextInput
              style={[styles.medicalInput, !isEditingMedical && styles.medicalInputDisabled]}
              placeholder="Anterior Cruciate Ligament Tear"
              placeholderTextColor={COLORS.textLight}
              value={medicalForm.diagnosis}
              editable={isEditingMedical}
              onChangeText={(value) => setMedicalForm((prev) => ({ ...prev, diagnosis: value }))}
            />
          </View>
          <View style={styles.medicalInputGroup}>
            <Text style={styles.inputLabel}>{t('joint')}</Text>
            <TextInput
              style={[styles.medicalInput, !isEditingMedical && styles.medicalInputDisabled]}
              placeholder="Knee"
              placeholderTextColor={COLORS.textLight}
              value={medicalForm.joint}
              editable={isEditingMedical}
              onChangeText={(value) => setMedicalForm((prev) => ({ ...prev, joint: value }))}
            />
          </View>
          <View style={styles.medicalInputGroup}>
            <Text style={styles.inputLabel}>{t('side')}</Text>
            <TextInput
              style={[styles.medicalInput, !isEditingMedical && styles.medicalInputDisabled]}
              placeholder="Right"
              placeholderTextColor={COLORS.textLight}
              value={medicalForm.side}
              editable={isEditingMedical}
              onChangeText={(value) => setMedicalForm((prev) => ({ ...prev, side: value }))}
            />
          </View>
        </View>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>{t('sessions')}</Text>
          <Text style={styles.statValue}>{weekAnalytics.summary.sessionCount}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>{t('latestRom')}</Text>
          <Text style={styles.statValue}>{weekAnalytics.summary.latestRom}°</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>{t('latestPain')}</Text>
          <Text style={styles.statValue}>{weekAnalytics.summary.latestPain}/10</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>{t('avgAccuracy')}</Text>
          <Text style={styles.statValue}>{weekAnalytics.summary.averageAccuracy}%</Text>
        </View>
      </View>

      <View style={styles.todayStatusCard}>
        <View style={styles.todayStatusHeader}>
          <View>
            <Text style={styles.sectionTitle}>{t('weeklyExerciseStatus')}</Text>
            <Text style={styles.sectionSubtitle}>{t('weeklyExerciseSubtitle')}</Text>
          </View>
          <View style={[styles.todayStatusBadge, isWeekCompleted ? styles.todayStatusDone : styles.todayStatusPending]}>
            <Text style={[styles.todayStatusText, isWeekCompleted ? styles.todayStatusTextDone : styles.todayStatusTextPending]}>
              {isWeekCompleted ? t('completedToday') : t('pending')}
            </Text>
          </View>
        </View>

        <Text style={styles.todayCompletionCount}>
          {weekStatus.completedCount}/{weekStatus.totalActivePlans} {t('exercisesCompletedInWeek')}
        </Text>

        <View style={styles.todayExerciseList}>
          {weekStatus.exercises.length ? (
            weekStatus.exercises.map((exercise) => (
              <View key={exercise.planId} style={styles.todayExerciseRow}>
                <MaterialCommunityIcons
                  name={exercise.isCompleted ? 'check-circle' : 'clock-outline'}
                  size={18}
                  color={exercise.isCompleted ? COLORS.success : COLORS.warning}
                />
                <Text style={styles.todayExerciseName}>{exercise.name}</Text>
                <Text style={[styles.todayExerciseState, exercise.isCompleted ? styles.todayDoneText : styles.todayPendingText]}>
                  {exercise.isCompleted ? t('completedToday') : t('pending')}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.todayEmptyText}>{t('noActiveExercises')}</Text>
          )}
        </View>
      </View>

      <View style={styles.chartsRow}>
        <LineChart
          title={t('romProgress')}
          points={romPoints}
          color={COLORS.primary}
          suffix="°"
          maxValue={180}
          ticks={[0, 45, 90, 135, 180]}
        />
        <LineChart
          title={t('painTracking')}
          points={painPoints}
          color={COLORS.warning}
          maxValue={10}
          ticks={[0, 2, 4, 6, 8, 10]}
        />
      </View>

      <View style={styles.chartsRow}>
        <LineChart
          title={t('accuracyProgress')}
          points={accuracyPoints}
          color={COLORS.success}
          suffix="%"
          maxValue={100}
          ticks={[0, 25, 50, 75, 100]}
          averageLine
        />
      </View>

      <View style={styles.sessionsCard}>
        <View style={styles.sessionsHeader}>
          <Text style={styles.sectionTitle}>{t('weekSessionsTitle')}</Text>
          {!hasRealSessions ? <Text style={styles.noSessionsText}>{t('noSessionsInWeek')}</Text> : null}
        </View>
        {hasRealSessions ? (
          [...weekFilteredSessions].reverse().map((session, index) => (
            <View key={session.id} style={styles.sessionRow}>
              <View style={styles.sessionTitleWrap}>
                <Text style={styles.sessionTitle}>{t('session')} {weekFilteredSessions.length - index}</Text>
                <Text style={styles.sessionDate}>{formatSessionDate(session.date)}</Text>
              </View>
              <Text style={styles.sessionMetric}>ROM: {session.performance?.maxAngleReached ?? 0}°</Text>
              <Text style={styles.sessionMetric}>{t('pain')}: {session.painLevel ?? 0}/10</Text>
              <Text style={styles.sessionMetric}>{t('accuracy')}: {session.accuracyScore ?? session.performance?.accuracyScore ?? 0}%</Text>
              <Text style={styles.sessionMetric}>
                {t('reps')}: {session.performance?.achievedReps ?? 0}/{session.performance?.targetReps ?? 0}
              </Text>
            </View>
          ))
        ) : (
          <Text style={styles.emptySessionsText}>{t('noSessionsInWeek')}</Text>
        )}
      </View>

      <View style={styles.planSection}>
        <View style={styles.planHeader}>
          <Text style={styles.sectionTitle}>{t('treatmentPlan')}</Text>
          <View style={styles.planActions}>
            <TouchableOpacity
              style={[styles.actionBtn, deleteMode && styles.activeDeleteBtn]}
              onPress={() => setDeleteMode(!deleteMode)}
            >
              <MaterialCommunityIcons name="delete-outline" size={20} color={deleteMode ? COLORS.white : COLORS.danger} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
              <Ionicons name="add" size={20} color={COLORS.white} />
              <Text style={styles.addBtnText}>{t('addExercise')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <AddExerciseModal
          visible={isModalVisible}
          onClose={() => setModalVisible(false)}
          exerciseLibrary={isFirebaseConfigured() && libraryItems.length ? libraryItems : null}
          onAdd={async (newExercise) => {
            const icon = newExercise.icon ?? 'human';
            const fallback = {
              id: `local-${Date.now()}`,
              name: newExercise.name,
              category: newExercise.category,
              dosage: newExercise.dosage,
              imageIcon: icon,
              customTargetAngle:
                newExercise.targetAngle != null && Number.isFinite(Number(newExercise.targetAngle))
                  ? Number(newExercise.targetAngle)
                  : undefined,
            };

            if (isFirebaseConfigured() && user && id) {
              try {
                const sets = Number(newExercise.sets) || 3;
                const reps = Number(newExercise.reps) || 10;
                const targetAngle =
                  newExercise.targetAngle != null
                    ? Number(newExercise.targetAngle)
                    : newExercise.defaultTargetAngle != null
                      ? Number(newExercise.defaultTargetAngle)
                      : null;
                const durFromTime =
                  newExercise.dosageType === 'time' && newExercise.minutes
                    ? newExercise.minutes * 60
                    : null;
                const dur =
                  durFromTime != null
                    ? durFromTime
                    : newExercise.defaultDurationSec != null
                      ? Number(newExercise.defaultDurationSec)
                      : null;

                await createExercisePlanEntry({
                  patientId: String(id),
                  doctorId: user.uid,
                  exerciseRefId: newExercise.id,
                  customSets: sets,
                  customReps: reps,
                  customTargetAngle: Number.isFinite(targetAngle) ? targetAngle : undefined,
                  customDurationSec: dur != null && !Number.isNaN(dur) ? dur : undefined,
                });
              } catch (err) {
                console.warn('createExercisePlanEntry', err);
                setExercises((prev) => [...prev, fallback]);
              }
              return;
            }

            if (isApiConfigured() && id) {
              try {
                const saved = await createPatientExerciseApi(String(id), newExercise);
                setExercises((prev) => [...prev, saved ?? fallback]);
              } catch (err) {
                console.warn('createPatientExerciseApi', err);
                setExercises((prev) => [...prev, fallback]);
              }
            } else {
              setExercises((prev) => [...prev, fallback]);
            }
          }}
        />

        <View style={styles.gridContainer}>
          {displayedExercises.length ? null : (
            <Text style={styles.todayEmptyText}>{t('noSessionsInWeek')}</Text>
          )}
          {displayedExercises.map((ex) => (
            <View key={ex.id} style={styles.exerciseCard}>
              <View style={styles.exImagePlaceholder}>
                {ex.gifUrl ? (
                  <Image
                    source={{ uri: ex.gifUrl }}
                    style={styles.exGif}
                    contentFit="cover"
                  />
                ) : (
                  <MaterialCommunityIcons name={ex.imageIcon} size={40} color={COLORS.primary} />
                )}
              </View>

              <View style={styles.exDetails}>
                <Text style={styles.exName}>{ex.name}</Text>
                <Text style={styles.exCategory}>{ex.category}</Text>
                <View style={styles.dosageBadge}>
                  <Text style={styles.dosageText}>{ex.dosage}</Text>
                </View>
                <View style={styles.targetAngleBadge}>
                  <Text style={styles.targetAngleText}>
                    {t('targetAngleLabel')}: {ex.customTargetAngle != null ? `${Number(ex.customTargetAngle)}°` : '—'}
                  </Text>
                </View>
                {editingPlanId === String(ex.planId ?? ex.id) ? (
                  <View style={styles.targetEditBox}>
                    <TextInput
                      style={styles.targetAngleInput}
                      value={targetAngleDraft}
                      onChangeText={setTargetAngleDraft}
                      keyboardType="numeric"
                      placeholder={t('targetAngle')}
                      placeholderTextColor={COLORS.textLight}
                    />
                    <View style={styles.targetEditActions}>
                      <TouchableOpacity
                        style={styles.targetCancelBtn}
                        onPress={() => {
                          setEditingPlanId(null);
                          setTargetAngleDraft('');
                        }}
                        disabled={savingPlanId === String(ex.planId ?? ex.id)}
                      >
                        <Text style={styles.targetCancelText}>{t('cancel')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.targetSaveBtn}
                        onPress={() => handleSavePlanTargetAngle(ex)}
                        disabled={savingPlanId === String(ex.planId ?? ex.id)}
                      >
                        {savingPlanId === String(ex.planId ?? ex.id) ? (
                          <ActivityIndicator color={COLORS.white} size="small" />
                        ) : (
                          <Text style={styles.targetSaveText}>{t('save')}</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>

              <View style={styles.cardActions}>
                {deleteMode ? (
                  <TouchableOpacity onPress={() => handleDelete(ex.id)}>
                    <MaterialCommunityIcons name="minus-circle" size={24} color={COLORS.danger} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => startEditingPlan(ex)}>
                    <MaterialCommunityIcons name="pencil-outline" size={20} color={COLORS.textLight} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  contentContainer: { padding: 24, gap: 24 },

  headerCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    flexDirection: 'row',
    alignItems: 'center',
    ...SHADOWS.card,
  },
  backBtn: { marginRight: 20, padding: 8, backgroundColor: '#F8FAFC', borderRadius: 8 },
  patientInfo: { flex: 1 },
  patientName: { fontSize: 24, fontWeight: 'bold', color: COLORS.primary, marginBottom: 8 },
  detailErrorText: { fontSize: 13, color: COLORS.warning, marginBottom: 8 },
  successText: { fontSize: 13, color: COLORS.success, fontWeight: '700', marginBottom: 8 },
  detailLoadingRow: { alignSelf: 'flex-start', marginBottom: 8 },
  idText: { fontSize: 14, color: COLORS.textLight, fontWeight: 'normal' },
  tagsRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  tag: { backgroundColor: '#E8EEF5', paddingVertical: 4, paddingHorizontal: 12, borderRadius: 12 },
  tagText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },

  medicalCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    ...SHADOWS.card,
  },
  medicalHeader: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 18,
  },
  sectionSubtitle: { color: COLORS.textLight, fontSize: 13, marginTop: 4 },
  medicalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  medicalInputGroup: { width: Platform.OS === 'web' ? 'calc(50% - 8px)' : '100%', minWidth: 220 },
  inputLabel: { color: COLORS.textDark, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  medicalInput: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: COLORS.textDark,
    outlineStyle: 'none',
  },
  medicalInputDisabled: {
    backgroundColor: '#F8FAFC',
    color: COLORS.textLight,
  },
  editMedicalBtn: {
    height: 40,
    minWidth: 100,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  editMedicalText: { color: COLORS.primary, fontWeight: '700' },
  saveMedicalBtn: {
    height: 40,
    minWidth: 100,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  saveMedicalText: { color: COLORS.white, fontWeight: '700' },

  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  statCard: {
    flex: 1,
    minWidth: 160,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 18,
    ...SHADOWS.card,
  },
  statLabel: { color: COLORS.textLight, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  statValue: { color: COLORS.primary, fontSize: 26, fontWeight: 'bold', marginTop: 8 },

  todayStatusCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    ...SHADOWS.card,
  },
  todayStatusHeader: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  todayStatusBadge: { alignSelf: 'flex-start', borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12 },
  todayStatusDone: { backgroundColor: '#E8F8F5' },
  todayStatusPending: { backgroundColor: '#FEF9E7' },
  todayStatusText: { fontSize: 12, fontWeight: '800' },
  todayStatusTextDone: { color: COLORS.success },
  todayStatusTextPending: { color: COLORS.warning },
  todayCompletionCount: { color: COLORS.primary, fontSize: 14, fontWeight: '800', marginBottom: 14 },
  todayExerciseList: { gap: 10 },
  todayExerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  todayExerciseName: { flex: 1, color: COLORS.textDark, fontSize: 14, fontWeight: '600' },
  todayExerciseState: { fontSize: 12, fontWeight: '800' },
  todayDoneText: { color: COLORS.success },
  todayPendingText: { color: COLORS.warning },
  todayEmptyText: { color: COLORS.textLight, fontSize: 13 },

  chartsRow: { flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 24 },
  chartCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    ...SHADOWS.card,
    minHeight: 320,
  },
  chartTitle: { fontSize: 16, fontWeight: '600', color: COLORS.textDark, marginBottom: 20 },
  pointChartBody: { flexDirection: 'row', minHeight: 280 },
  yAxis: { width: 42, height: CHART_TOTAL_HEIGHT, position: 'relative', paddingRight: 8 },
  yAxisLabel: {
    position: 'absolute',
    right: 8,
    color: COLORS.textLight,
    fontSize: 11,
    fontWeight: '600',
  },
  pointChartMain: { flex: 1 },
  pointPlot: {
    height: CHART_TOTAL_HEIGHT,
    position: 'relative',
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.borderLight,
    marginRight: 8,
  },
  lineSegment: {
    position: 'absolute',
    height: 3,
    borderRadius: 2,
    transformOrigin: '0px 1.5px',
    zIndex: 2,
  },
  averageLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: COLORS.primary,
    opacity: 0.45,
    zIndex: 1,
  },
  averageLabel: {
    position: 'absolute',
    right: 6,
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: COLORS.white,
    paddingHorizontal: 4,
    zIndex: 4,
  },
  averagePoint: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    marginLeft: -5,
    marginTop: -5,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: COLORS.white,
    zIndex: 4,
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#EEF2F6',
  },
  chartPoint: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    marginTop: -6,
    borderWidth: 2,
    borderColor: COLORS.white,
    zIndex: 3,
  },
  pointValue: {
    position: 'absolute',
    top: -22,
    left: -20,
    width: 52,
    textAlign: 'center',
    color: COLORS.textDark,
    fontSize: 11,
    fontWeight: '700',
  },
  emptyChartText: {
    color: COLORS.textLight,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 75,
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 10,
    marginRight: 8,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendLine: { width: 22, height: 3, borderRadius: 2 },
  legendText: { color: COLORS.textLight, fontSize: 11, fontWeight: '600' },
  xAxis: { height: 36, marginTop: 10, marginRight: 8, position: 'relative' },
  xAxisItem: { position: 'absolute', width: 48, alignItems: 'center' },
  xSessionLabel: { color: COLORS.textDark, fontSize: 11, fontWeight: '700' },
  xDateLabel: { color: COLORS.textLight, fontSize: 10, marginTop: 2 },

  sessionsCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    ...SHADOWS.card,
  },
  sessionsHeader: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  noSessionsText: { color: COLORS.warning, fontSize: 13, fontWeight: '700' },
  emptySessionsText: { color: COLORS.textLight, fontSize: 13, lineHeight: 20 },
  sessionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sessionTitleWrap: { minWidth: 150, flex: 1 },
  sessionTitle: { color: COLORS.textDark, fontWeight: '700', fontSize: 14 },
  sessionDate: { color: COLORS.textLight, fontSize: 12, marginTop: 3 },
  sessionMetric: { color: COLORS.textDark, fontSize: 13, minWidth: 90 },

  planSection: { flex: 1 },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { fontSize: 20, fontWeight: 'bold', color: COLORS.textDark },
  planActions: { flexDirection: 'row', gap: 12 },
  actionBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.danger,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeDeleteBtn: { backgroundColor: COLORS.danger },
  addBtn: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: 8,
    height: 40,
    gap: 8,
  },
  addBtnText: { color: COLORS.white, fontWeight: '600', fontSize: 14 },

  gridContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  exerciseCard: {
    width: Platform.OS === 'web' ? 'calc(33.333% - 14px)' : '100%',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    ...SHADOWS.card,
    minWidth: 280,
  },
  exImagePlaceholder: {
    width: 70,
    height: 70,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    overflow: 'hidden',
  },
  exGif: { width: 70, height: 70, borderRadius: 8 },
  exDetails: { flex: 1 },
  exName: { fontSize: 16, fontWeight: 'bold', color: COLORS.textDark, marginBottom: 4 },
  exCategory: { fontSize: 13, color: COLORS.textLight, marginBottom: 10 },
  dosageBadge: {
    backgroundColor: '#F0FDF4',
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  dosageText: { fontSize: 12, fontWeight: '600', color: COLORS.success },
  targetAngleBadge: {
    backgroundColor: '#EEF2FF',
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    marginTop: 8,
  },
  targetAngleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  targetEditBox: { marginTop: 10, gap: 8 },
  targetAngleInput: {
    height: 38,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 10,
    color: COLORS.textDark,
    backgroundColor: COLORS.white,
    outlineStyle: 'none',
  },
  targetEditActions: { flexDirection: 'row', gap: 8 },
  targetCancelBtn: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetCancelText: { color: COLORS.textDark, fontSize: 12, fontWeight: '700' },
  targetSaveBtn: {
    height: 34,
    minWidth: 58,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetSaveText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  cardActions: { justifyContent: 'flex-start', height: '100%', paddingTop: 5 },
});
