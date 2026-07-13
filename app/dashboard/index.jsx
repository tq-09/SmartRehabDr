import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList, Modal, Platform,
  RefreshControl,
  StyleSheet,
  Text, TextInput, TouchableOpacity,
  View
} from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { COLORS, SHADOWS } from '../../constants/theme';
import { fetchPatientsFromApi, isApiConfigured } from '../../lib/api/patients';
import { useLanguage } from '../../contexts/LanguageContext';
import { isFirebaseConfigured } from '../../lib/firebase/env';
import {
  fetchPatientsForDoctor,
  subscribePatientsForDoctor,
} from '../../lib/firestore/queries';

// ==========================================
// 1. Mock Data for Patients Table
// ==========================================
const MOCK_PATIENTS = [
  { id: '1', name: 'Michael Smith', joint: 'Knee', condition: 'ACL Tear', date: '2026-05-01', status: 'Active' },
  { id: '2', name: 'Sarah Johnson', joint: 'Shoulder', condition: 'Rotator Cuff Tendinitis', date: '2026-04-15', status: 'Ongoing' },
  { id: '3', name: 'David Williams', joint: 'Elbow', condition: 'Tennis Elbow', date: '2026-03-10', status: 'Completed' },
  { id: '4', name: 'James Brown', joint: 'Wrist', condition: 'Carpal Tunnel Syndrome', date: '2026-05-05', status: 'Cancelled' },
];
const ONBOARDING_STORAGE_KEY = 'smartrehab_doctor_patients_onboarding_seen';

function initialPatientRows() {
  if (isFirebaseConfigured() || isApiConfigured()) return [];
  return MOCK_PATIENTS;
}

export default function PatientsListScreen() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  
  // حالة ظهور شاشة الترحيب (Onboarding)
  const [showWelcome, setShowWelcome] = useState(false);

  const [patients, setPatients] = useState(initialPatientRows);
  const [searchQuery, setSearchQuery] = useState('');
  const [jointFilter, setJointFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(/** @type {string | null} */ (null));

  const loadPatients = useCallback(async () => {
    if (isFirebaseConfigured()) {
      if (!user) return;
      setLoadError(null);
      try {
        const list = await fetchPatientsForDoctor(user.uid);
        setPatients(list);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'تعذر تحميل المرضى من Firestore';
        setLoadError(msg);
        setPatients([]);
      }
      return;
    }

    if (!isApiConfigured()) {
      setPatients(MOCK_PATIENTS);
      setLoadError(null);
      return;
    }
    setLoadError(null);
    const data = await fetchPatientsFromApi();
    setPatients(data);
  }, [user]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const seen = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY);
        if (mounted && seen !== 'true') setShowWelcome(true);
      } catch {
        if (mounted) setShowWelcome(true);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (isFirebaseConfigured()) {
      if (authLoading || !user) return () => {
        cancelled = true;
      };

      setLoading(true);
      const unsubscribe = subscribePatientsForDoctor(
        user.uid,
        (list) => {
          if (cancelled) return;
          setPatients(list);
          setLoadError(null);
          setLoading(false);
        },
        (error) => {
          if (cancelled) return;
          setLoadError(error instanceof Error ? error.message : 'تعذر تحميل المرضى من Firestore');
          setPatients([]);
          setLoading(false);
        }
      );

      return () => {
        cancelled = true;
        unsubscribe();
      };
    }

    (async () => {
      if (!isApiConfigured()) return;
      setLoading(true);
      try {
        await loadPatients();
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'تعذر تحميل المرضى';
          setLoadError(msg);
          setPatients(MOCK_PATIENTS);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPatients, authLoading, user]);

  const onRefresh = useCallback(async () => {
    if (isFirebaseConfigured()) {
      if (!user) return;
    } else if (!isApiConfigured()) {
      return;
    }
    setRefreshing(true);
    try {
      await loadPatients();
      setLoadError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'تعذر تحديث القائمة';
      setLoadError(msg);
    } finally {
      setRefreshing(false);
    }
  }, [loadPatients, user]);

  const jointOptions = useMemo(() => {
    const values = patients
      .map((patient) => String(patient.joint ?? '').trim())
      .filter((joint) => joint && joint !== '—');
    return ['All', ...Array.from(new Set(values)).sort()];
  }, [patients]);

  const statusOptions = useMemo(() => {
    const values = patients
      .map((patient) => String(patient.status ?? '').trim())
      .filter(Boolean);
    return ['All', ...Array.from(new Set(values)).sort()];
  }, [patients]);

  const filteredPatients = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return patients.filter((patient) => {
      const matchesSearch =
        !normalizedSearch ||
        [patient.name, patient.joint, patient.condition, patient.status]
          .map((value) => String(value ?? '').toLowerCase())
          .some((value) => value.includes(normalizedSearch));
      const matchesJoint = jointFilter === 'All' || patient.joint === jointFilter;
      const matchesStatus = statusFilter === 'All' || patient.status === statusFilter;
      return matchesSearch && matchesJoint && matchesStatus;
    });
  }, [jointFilter, patients, searchQuery, statusFilter]);

  const cycleFilter = (currentValue, options, setter) => {
    const currentIndex = options.indexOf(currentValue);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % options.length : 0;
    setter(options[nextIndex]);
  };

  const dismissOnboarding = async () => {
    setShowWelcome(false);
    try {
      await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    } catch {
      // Non-critical: the modal may show again if local storage is unavailable.
    }
  };
  
  // دالة تحديد لون الـ Status Badge
  const getStatusStyle = (status) => {
    switch(status) {
      case 'Active': return { bg: '#E8F8F5', text: COLORS.success };
      case 'Ongoing': return { bg: '#FEF9E7', text: COLORS.warning };
      case 'Completed': return { bg: '#F2F3F4', text: COLORS.textLight };
      case 'Cancelled': return { bg: '#FDEDEC', text: COLORS.danger };
      default: return { bg: '#FFF', text: COLORS.textDark };
    }
  };

  return (
    <View style={styles.container}>
      
      {/* ========================================== */}
      {/* شاشة الترحيب (Onboarding Modal) */}
      {/* ========================================== */}
      <Modal visible={showWelcome} transparent={true} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.onboardingCard}>
            
            <View style={styles.onboardingColumns}>
              {/* العمود الأول */}
              <View style={styles.onboardingCol}>
                <MaterialCommunityIcons name="remote-desktop" size={60} color={COLORS.primary} style={styles.onboardingIcon}/>
                <Text style={styles.onboardingTitle}>{t('remoteMonitoring')}</Text>
                <Text style={styles.onboardingDesc}>{t('remoteMonitoringDesc')}</Text>
              </View>

              {/* العمود الثاني */}
              <View style={styles.onboardingCol}>
                <MaterialCommunityIcons name="chart-bell-curve-cumulative" size={60} color={COLORS.primary} style={styles.onboardingIcon}/>
                <Text style={styles.onboardingTitle}>{t('dataDrivenDecisions')}</Text>
                <Text style={styles.onboardingDesc}>{t('dataDrivenDecisionsDesc')}</Text>
              </View>

              {/* العمود الثالث */}
              <View style={styles.onboardingCol}>
                <MaterialCommunityIcons name="rocket-launch" size={60} color={COLORS.primary} style={styles.onboardingIcon}/>
                <Text style={styles.onboardingTitle}>{t('readyToGo')}</Text>
                <Text style={styles.onboardingDesc}>{t('readyToGoDesc')}</Text>
              </View>
            </View>

            <TouchableOpacity style={styles.onboardingBtn} onPress={dismissOnboarding}>
              <Text style={styles.onboardingBtnText}>{t('goToDashboard')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* محتوى صفحة قائمة المرضى (Patients List) */}
      {/* ========================================== */}
      <View style={styles.contentCard}>
        
        {/* شريط البحث والفلاتر */}
        <View style={styles.filtersRow}>
          <View style={styles.searchContainer}>
            <Ionicons name="search" size={20} color={COLORS.textLight} style={styles.searchIcon} />
            <TextInput 
              style={styles.searchInput} 
              placeholder={t('searchPatients')}
              placeholderTextColor={COLORS.textLight}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
          
          <View style={styles.dropdownsContainer}>
            <TouchableOpacity style={styles.filterBtn} onPress={() => cycleFilter(jointFilter, jointOptions, setJointFilter)}>
              <Text style={styles.filterBtnText}>{t('joint')}: {jointFilter === 'All' ? t('all') : jointFilter}</Text>
              <Ionicons name="chevron-down" size={16} color={COLORS.textDark} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.filterBtn} onPress={() => cycleFilter(statusFilter, statusOptions, setStatusFilter)}>
              <Text style={styles.filterBtnText}>{t('status')}: {statusFilter === 'All' ? t('all') : statusFilter}</Text>
              <Ionicons name="chevron-down" size={16} color={COLORS.textDark} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.clearFilterBtn}
              onPress={() => {
                setSearchQuery('');
                setJointFilter('All');
                setStatusFilter('All');
              }}
            >
              <Text style={styles.clearFilterText}>{t('clear')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* الجدول (Table) */}
        <View style={styles.tableContainer}>
          {loadError ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>{loadError}</Text>
              <Text style={styles.bannerHint}>
                {isFirebaseConfigured()
                  ? t('firestoreHint')
                  : t('apiHint')}
              </Text>
            </View>
          ) : null}
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={COLORS.primary} />
            </View>
          ) : null}
          {/* رأس الجدول */}
          <View style={styles.tableHeader}>
            <Text style={[styles.th, { flex: 2 }]}>{t('patientName')}</Text>
            <Text style={[styles.th, { flex: 1.5 }]}>{t('affectedJoint')}</Text>
            <Text style={[styles.th, { flex: 2 }]}>{t('conditionType')}</Text>
            <Text style={[styles.th, { flex: 1.5 }]}>{t('startDate')}</Text>
            <Text style={[styles.th, { flex: 1, textAlign: 'center' }]}>{t('status')}</Text>
          </View>

          {/* صفوف الجدول */}
          <FlatList
            data={filteredPatients}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              !loading ? <Text style={styles.emptyTableText}>{t('noPatientMatches')}</Text> : null
            }
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
            }
            renderItem={({ item }) => {
              const statusStyle = getStatusStyle(item.status);
              return (
                <TouchableOpacity 
                  style={styles.tableRow}
                  // عند الضغط على المريض، ننتقل لصفحة التفاصيل (سنبرمجها لاحقاً)
                  onPress={() => router.push(`/dashboard/patient/${item.id}`)}
                >
                  <Text style={[styles.td, styles.tdBold, { flex: 2 }]}>{item.name}</Text>
                  <Text style={[styles.td, { flex: 1.5 }]}>{item.joint}</Text>
                  <Text style={[styles.td, { flex: 2 }]}>{item.condition}</Text>
                  <Text style={[styles.td, { flex: 1.5 }]}>{item.date}</Text>
                  
                  {/* Status Badge */}
                  <View style={[styles.td, { flex: 1, alignItems: 'center' }]}>
                    <View style={[styles.badge, { backgroundColor: statusStyle.bg }]}>
                      <Text style={[styles.badgeText, { color: statusStyle.text }]}>{item.status}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        </View>

      </View>
    </View>
  );
}

// ==========================================
// التنسيقات (StyleSheet) - Desktop First
// ==========================================
const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    padding: 24,
  },
  contentCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    ...SHADOWS.card,
  },
  
  // --- Search & Filters ---
  filtersRow: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
    marginBottom: 24,
    gap: 16,
  },
  searchContainer: {
    flex: 1,
    maxWidth: 400,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 40,
  },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, height: '100%', outlineStyle: 'none', color: COLORS.textDark },
  dropdownsContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 16,
    height: 40,
    gap: 8,
  },
  filterBtnText: { color: COLORS.textDark, fontSize: 14, fontWeight: '500' },
  clearFilterBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  clearFilterText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },

  // --- Table ---
  tableContainer: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    overflow: 'hidden',
  },
  banner: {
    padding: 12,
    backgroundColor: '#FEF9E7',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  bannerText: { color: COLORS.warning, fontWeight: '600', fontSize: 13 },
  bannerHint: { color: COLORS.textLight, fontSize: 12, marginTop: 4 },
  loadingBox: { paddingVertical: 24, alignItems: 'center', justifyContent: 'center' },
  emptyTableText: { color: COLORS.textLight, textAlign: 'center', paddingVertical: 28, fontSize: 14 },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  th: {
    color: COLORS.textLight,
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    transition: 'background-color 0.2s',
    cursor: 'pointer',
  },
  td: {
    color: COLORS.textDark,
    fontSize: 14,
  },
  tdBold: {
    fontWeight: '600',
    color: COLORS.primary,
  },
  
  // --- Badge ---
  badge: {
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // --- Onboarding Modal ---
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)', // خلفية معتمة
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  onboardingCard: {
    width: '100%',
    maxWidth: 850,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    ...SHADOWS.card,
  },
  onboardingColumns: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 40,
    gap: 30,
  },
  onboardingCol: {
    flex: 1,
    alignItems: 'center',
    textAlign: 'center',
  },
  onboardingIcon: {
    marginBottom: 20,
  },
  onboardingTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 10,
    textAlign: 'center',
  },
  onboardingDesc: {
    fontSize: 14,
    color: COLORS.textLight,
    textAlign: 'center',
    lineHeight: 22,
  },
  onboardingBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 8,
  },
  onboardingBtnText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  }
});