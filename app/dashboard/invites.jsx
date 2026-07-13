import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, SHADOWS } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  createDoctorInvite,
  deactivateDoctorInvite,
  normalizeInviteCode,
  subscribeDoctorInvitesForDoctor,
} from '../../lib/firestore/queries';
import { isFirebaseConfigured } from '../../lib/firebase/env';

/** @param {unknown} value */
function asString(value) {
  return typeof value === 'string' ? value : '';
}

/** @param {Record<string, unknown> | null} profile */
function getClinicDefaults(profile) {
  const clinic = profile?.clinic && typeof profile.clinic === 'object' ? profile.clinic : {};
  return {
    doctorName: asString(profile?.fullName),
    clinicId: asString(profile?.clinicId) || asString(clinic.id) || asString(profile?.hospitalId),
    clinicName: asString(profile?.clinicName) || asString(clinic.name) || asString(profile?.hospital),
    city: asString(profile?.city) || asString(clinic.city),
  };
}

function generateInviteCode(doctorName, doctorUid) {
  const slug = doctorName.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase() || doctorUid.slice(0, 6).toUpperCase();
  const random = Math.floor(1000 + Math.random() * 9000);
  return normalizeInviteCode(`DR-${slug}-${random}`);
}

export default function DoctorInvitesScreen() {
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const defaults = useMemo(() => getClinicDefaults(profile), [profile]);
  const [inviteCode, setInviteCode] = useState('');
  const [clinicId, setClinicId] = useState(defaults.clinicId);
  const [clinicName, setClinicName] = useState(defaults.clinicName);
  const [city, setCity] = useState(defaults.city);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(/** @type {string | null} */ (null));
  const [error, setError] = useState(/** @type {string | null} */ (null));

  useEffect(() => {
    setClinicId((current) => current || defaults.clinicId);
    setClinicName((current) => current || defaults.clinicName);
    setCity((current) => current || defaults.city);
  }, [defaults]);

  useEffect(() => {
    if (!isFirebaseConfigured() || !user) return undefined;
    setLoading(true);
    const unsubscribe = subscribeDoctorInvitesForDoctor(
      user.uid,
      (list) => {
        setInvites(list);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err instanceof Error ? err.message : 'تعذر تحميل أكواد الدعوة');
        setLoading(false);
      }
    );
    return unsubscribe;
  }, [user]);

  const normalizedPreview = normalizeInviteCode(inviteCode);

  const handleGenerateCode = useCallback(() => {
    if (!user) return;
    setInviteCode(generateInviteCode(defaults.doctorName || 'DR', user.uid));
  }, [defaults.doctorName, user]);

  const handleCreateInvite = useCallback(async () => {
    if (!user) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const code = normalizedPreview || generateInviteCode(defaults.doctorName || 'DR', user.uid);
      const savedCode = await createDoctorInvite({
        inviteCode: code,
        doctorId: user.uid,
        doctorName: defaults.doctorName,
        clinicId,
        clinicName,
        city,
      });
      setInviteCode('');
      setMessage(`تم إنشاء كود الدعوة: ${savedCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء كود الدعوة');
    } finally {
      setSaving(false);
    }
  }, [city, clinicId, clinicName, defaults.doctorName, normalizedPreview, user]);

  const handleDeactivate = useCallback(
    async (code) => {
      if (!user) return;
      setMessage(null);
      setError(null);
      try {
        await deactivateDoctorInvite(code, user.uid);
        setMessage(`تم تعطيل الكود ${code}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر تعطيل كود الدعوة');
      }
    },
    [user]
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 400);
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <View>
          <Text style={styles.title}>{t('patientInviteCodes')}</Text>
          <Text style={styles.subtitle}>{t('createInviteSubtitle')}</Text>
        </View>
        <TouchableOpacity style={styles.generateBtn} onPress={handleGenerateCode}>
          <MaterialCommunityIcons name="ticket-confirmation-outline" size={20} color={COLORS.white} />
          <Text style={styles.generateBtnText}>{t('generateCode')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.formCard}>
        <View style={styles.formGrid}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('inviteCode')}</Text>
            <TextInput
              style={styles.input}
              placeholder="DR-AHMED-4821"
              placeholderTextColor={COLORS.textLight}
              value={inviteCode}
              autoCapitalize="characters"
              onChangeText={setInviteCode}
            />
            <Text style={styles.helperText}>
              {t('savedAsDocumentId')}: {normalizedPreview || t('autoGenerated')}
            </Text>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('doctorName')}</Text>
            <TextInput style={styles.inputDisabled} value={defaults.doctorName} editable={false} />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('clinicId')}</Text>
            <TextInput
              style={styles.input}
              placeholder="clinic_123"
              placeholderTextColor={COLORS.textLight}
              value={clinicId}
              onChangeText={setClinicId}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('clinicName')}</Text>
            <TextInput
              style={styles.input}
              placeholder="عيادة التأهيل الذكي"
              placeholderTextColor={COLORS.textLight}
              value={clinicName}
              onChangeText={setClinicName}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('city')}</Text>
            <TextInput
              style={styles.input}
              placeholder="Jazan"
              placeholderTextColor={COLORS.textLight}
              value={city}
              onChangeText={setCity}
            />
          </View>
        </View>

        {message ? <Text style={styles.successText}>{message}</Text> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.createBtn, saving && styles.disabledBtn]}
          onPress={handleCreateInvite}
          disabled={saving}
        >
          {saving ? <ActivityIndicator color={COLORS.white} /> : <Ionicons name="add" size={20} color={COLORS.white} />}
          <Text style={styles.createBtnText}>{t('createActiveInvite')}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.listCard}>
        <Text style={styles.sectionTitle}>{t('existingCodes')}</Text>
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        ) : null}
        <FlatList
          data={invites}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />}
          ListEmptyComponent={!loading ? <Text style={styles.emptyText}>{t('noInviteCodes')}</Text> : null}
          renderItem={({ item }) => (
            <View style={styles.inviteRow}>
              <View style={styles.inviteInfo}>
                <Text style={styles.inviteCode}>{item.inviteCode}</Text>
                <Text style={styles.inviteMeta}>
                  {item.clinicName} · {item.city}
                </Text>
              </View>
              <View style={[styles.statusBadge, item.isActive ? styles.activeBadge : styles.inactiveBadge]}>
                <Text style={[styles.statusText, item.isActive ? styles.activeText : styles.inactiveText]}>
                  {item.isActive ? t('active') : t('inactive')}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.deactivateBtn, !item.isActive && styles.disabledOutlineBtn]}
                onPress={() => handleDeactivate(item.inviteCode)}
                disabled={!item.isActive}
              >
                <Text style={[styles.deactivateText, !item.isActive && styles.disabledOutlineText]}>{t('disable')}</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 20, backgroundColor: COLORS.background },
  headerCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    justifyContent: 'space-between',
    gap: 16,
    ...SHADOWS.card,
  },
  title: { fontSize: 24, fontWeight: 'bold', color: COLORS.primary },
  subtitle: { color: COLORS.textLight, fontSize: 14, marginTop: 6, lineHeight: 20 },
  generateBtn: {
    height: 42,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  generateBtnText: { color: COLORS.white, fontWeight: '700' },
  formCard: { backgroundColor: COLORS.white, borderRadius: 12, padding: 24, ...SHADOWS.card },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  inputGroup: { width: Platform.OS === 'web' ? 'calc(50% - 8px)' : '100%', minWidth: 240 },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.textDark, marginBottom: 8 },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: COLORS.textDark,
    outlineStyle: 'none',
  },
  inputDisabled: {
    height: 44,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: COLORS.textLight,
    backgroundColor: '#F8FAFC',
    outlineStyle: 'none',
  },
  helperText: { color: COLORS.textLight, fontSize: 12, marginTop: 6 },
  createBtn: {
    height: 44,
    marginTop: 20,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  disabledBtn: { opacity: 0.7 },
  createBtnText: { color: COLORS.white, fontWeight: '700' },
  successText: { marginTop: 14, color: COLORS.success, fontWeight: '700' },
  errorText: { marginTop: 14, color: COLORS.danger, fontWeight: '700' },
  listCard: { flex: 1, backgroundColor: COLORS.white, borderRadius: 12, padding: 24, ...SHADOWS.card },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: COLORS.textDark, marginBottom: 16 },
  loadingBox: { paddingVertical: 24, alignItems: 'center' },
  emptyText: { color: COLORS.textLight, textAlign: 'center', paddingVertical: 28 },
  inviteRow: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  inviteInfo: { flex: 1 },
  inviteCode: { fontSize: 16, fontWeight: 'bold', color: COLORS.primary },
  inviteMeta: { color: COLORS.textLight, fontSize: 13, marginTop: 4 },
  statusBadge: { borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12, alignSelf: 'flex-start' },
  activeBadge: { backgroundColor: '#E8F8F5' },
  inactiveBadge: { backgroundColor: '#F2F3F4' },
  statusText: { fontSize: 12, fontWeight: '700' },
  activeText: { color: COLORS.success },
  inactiveText: { color: COLORS.textLight },
  deactivateBtn: {
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignSelf: 'flex-start',
  },
  deactivateText: { color: COLORS.danger, fontWeight: '700' },
  disabledOutlineBtn: { borderColor: COLORS.borderLight },
  disabledOutlineText: { color: COLORS.textLight },
});
