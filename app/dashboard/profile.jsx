import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ProfileAvatar } from '../../components/ProfileAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { isFirebaseConfigured } from '../../lib/firebase/env';
import { pickCompressProfileImageBase64 } from '../../lib/profileImage';
import { COLORS, SHADOWS } from '../../constants/theme';

// بيانات الطبيب (Mock Data) عند عدم وجود حقول إضافية في Firestore
const DOCTOR_INFO = {
  name: 'Dr. Tariq Hatemi',
  specialty: 'Orthopedic & Rehabilitation Specialist',
  hospital: 'Gümüşhane Research Hospital',
  email: 'tariq.hatemi@smartrehab.com',
  phone: '+90 555 000 0000',
  license: 'MED-2026-8945'
};

export default function ProfileScreen() {
  const router = useRouter();
  const { user, profile, changePassword, updateProfileImage, signOut } = useAuth();
  const { t } = useLanguage();
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState(/** @type {string | null} */ (null));
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState(/** @type {string | null} */ (null));
  const [passwordError, setPasswordError] = useState(/** @type {string | null} */ (null));

  const doctor = useMemo(() => {
    const p = profile && typeof profile === 'object' ? profile : {};
    const fullName = typeof p.fullName === 'string' ? p.fullName : '';
    return {
      name: fullName ? (fullName.startsWith('Dr.') ? fullName : `Dr. ${fullName}`) : DOCTOR_INFO.name,
      specialty: typeof p.specialty === 'string' ? p.specialty : DOCTOR_INFO.specialty,
      hospital: typeof p.hospital === 'string' ? p.hospital : DOCTOR_INFO.hospital,
      email: (isFirebaseConfigured() && user?.email) ? user.email : DOCTOR_INFO.email,
      phone: typeof p.phone === 'string' ? p.phone : DOCTOR_INFO.phone,
      license: typeof p.license === 'string' ? p.license : DOCTOR_INFO.license,
    };
  }, [user, profile]);

  const initials = useMemo(() => {
    const n = doctor.name.replace(/^Dr\.\s*/i, '');
    return n
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'DR';
  }, [doctor.name]);

  const resetPasswordForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handlePickProfileImage = async () => {
    setAvatarError(null);
    if (!isFirebaseConfigured()) {
      setAvatarError(t('profileImageFirebaseRequired'));
      return;
    }

    setAvatarSaving(true);
    try {
      const base64 = await pickCompressProfileImageBase64();
      if (!base64) return;
      await updateProfileImage(base64);
    } catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
      if (code === 'PERMISSION_DENIED') {
        setAvatarError(t('profileImagePermissionDenied'));
      } else if (code === 'TOO_LARGE') {
        setAvatarError(t('profileImageTooLarge'));
      } else {
        setAvatarError(t('profileImageUploadError'));
      }
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordError(null);
    setPasswordMessage(null);
    if (!isFirebaseConfigured()) {
      setPasswordError('تغيير كلمة المرور متاح عند تفعيل Firebase فقط.');
      return;
    }
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('اكتب كلمة المرور الحالية والجديدة وتأكيدها.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('تأكيد كلمة المرور غير مطابق.');
      return;
    }

    setPasswordSaving(true);
    try {
      await changePassword({ currentPassword, newPassword });
      resetPasswordForm();
      setPasswordMessage('تم تغيير كلمة المرور بنجاح.');
    } catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
      if (code.includes('wrong-password') || code.includes('invalid-credential')) {
        setPasswordError('كلمة المرور الحالية غير صحيحة.');
      } else if (code.includes('weak-password')) {
        setPasswordError('كلمة المرور الجديدة ضعيفة.');
      } else if (code.includes('too-many-requests')) {
        setPasswordError('محاولات كثيرة. حاول مرة أخرى لاحقاً.');
      } else {
        setPasswordError(error instanceof Error ? error.message : 'تعذر تغيير كلمة المرور.');
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
      
      {/* ========================================== */}
      {/* 1. رأس الملف الشخصي (Profile Header) */}
      {/* ========================================== */}
      <View style={styles.headerCard}>
        <View style={styles.avatarContainer}>
          <ProfileAvatar profile={profile} initials={initials} size={100} textStyle={styles.avatarText} />
          {avatarSaving ? (
            <View style={styles.avatarLoadingOverlay}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : null}
          <TouchableOpacity
            style={styles.editAvatarBtn}
            onPress={handlePickProfileImage}
            disabled={avatarSaving}
            accessibilityLabel={t('changeProfilePhoto')}
          >
            <Ionicons name="camera" size={16} color={COLORS.white} />
          </TouchableOpacity>
        </View>
        
        <View style={styles.headerInfo}>
          {avatarError ? <Text style={styles.avatarError}>{avatarError}</Text> : null}
          <Text style={styles.doctorName}>{doctor.name}</Text>
          <Text style={styles.specialty}>{doctor.specialty}</Text>
          <View style={styles.hospitalBadge}>
            <MaterialCommunityIcons name="hospital-building" size={16} color={COLORS.primary} />
            <Text style={styles.hospitalText}>{doctor.hospital}</Text>
          </View>
        </View>
      </View>

      {/* ========================================== */}
      {/* 2. قسم المعلومات والإعدادات (قسمين بجانب بعض في الويب) */}
      {/* ========================================== */}
      <View style={styles.columnsRow}>
        
        {/* العمود الأول: المعلومات الشخصية */}
        <View style={styles.detailsCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{t('personalInformation')}</Text>
            <TouchableOpacity>
              <Text style={styles.editText}>{t('edit')}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.infoGroup}>
            <Text style={styles.infoLabel}>{t('emailAddress')}</Text>
            <TextInput style={styles.inputDisabled} value={doctor.email} editable={false} />
          </View>

          <View style={styles.infoGroup}>
            <Text style={styles.infoLabel}>{t('phoneNumber')}</Text>
            <TextInput style={styles.inputDisabled} value={doctor.phone} editable={false} />
          </View>

          <View style={styles.infoGroup}>
            <Text style={styles.infoLabel}>{t('medicalLicenseNumber')}</Text>
            <TextInput style={styles.inputDisabled} value={doctor.license} editable={false} />
          </View>
        </View>

        {/* العمود الثاني: إعدادات الحساب */}
        <View style={styles.detailsCard}>
          <Text style={styles.cardTitle}>{t('accountSettings')}</Text>

          <TouchableOpacity style={styles.settingItem} onPress={() => router.push('/dashboard/notifications')}>
            <View style={styles.settingIconBg}>
              <Ionicons name="notifications-outline" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.settingText}>{t('notificationPreferences')}</Text>
            <Ionicons name="chevron-forward" size={20} color={COLORS.textLight} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => {
              setShowPasswordForm((visible) => !visible);
              setPasswordError(null);
              setPasswordMessage(null);
            }}
          >
            <View style={styles.settingIconBg}>
              <Ionicons name="lock-closed-outline" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.settingText}>{t('changePassword')}</Text>
            <Ionicons name={showPasswordForm ? 'chevron-up' : 'chevron-forward'} size={20} color={COLORS.textLight} />
          </TouchableOpacity>

          {showPasswordForm ? (
            <View style={styles.passwordSection}>
              <Text style={styles.passwordHint}>{t('passwordHint')}</Text>
              <TextInput
                style={styles.passwordInput}
                placeholder={t('currentPassword')}
                placeholderTextColor={COLORS.textLight}
                secureTextEntry
                value={currentPassword}
                onChangeText={setCurrentPassword}
              />
              <TextInput
                style={styles.passwordInput}
                placeholder={t('newPassword')}
                placeholderTextColor={COLORS.textLight}
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <TextInput
                style={styles.passwordInput}
                placeholder={t('confirmNewPassword')}
                placeholderTextColor={COLORS.textLight}
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
              {passwordError ? <Text style={styles.passwordError}>{passwordError}</Text> : null}
              {passwordMessage ? <Text style={styles.passwordMessage}>{passwordMessage}</Text> : null}
              <View style={styles.passwordActions}>
                <TouchableOpacity
                  style={styles.cancelPasswordBtn}
                  onPress={() => {
                    resetPasswordForm();
                    setPasswordError(null);
                    setPasswordMessage(null);
                    setShowPasswordForm(false);
                  }}
                  disabled={passwordSaving}
                >
                  <Text style={styles.cancelPasswordText}>{t('cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.savePasswordBtn, passwordSaving && { opacity: 0.7 }]}
                  onPress={handleChangePassword}
                  disabled={passwordSaving}
                >
                  {passwordSaving ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <Text style={styles.savePasswordText}>{t('savePassword')}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          <TouchableOpacity style={styles.settingItem}>
            <View style={styles.settingIconBg}>
              <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.settingText}>{t('privacySecurity')}</Text>
            <Ionicons name="chevron-forward" size={20} color={COLORS.textLight} />
          </TouchableOpacity>

          {/* زر تسجيل الخروج */}
          <TouchableOpacity 
            style={styles.logoutBtn}
            onPress={async () => {
              if (isFirebaseConfigured()) await signOut();
              router.replace('/');
            }}
          >
            <Ionicons name="log-out-outline" size={20} color={COLORS.danger} />
            <Text style={styles.logoutText}>{t('logout')}</Text>
          </TouchableOpacity>
        </View>

      </View>

    </ScrollView>
  );
}

// ==========================================
// التنسيقات (StyleSheet)
// ==========================================
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  contentContainer: { padding: 24, gap: 24 },

  // Header Card
  headerCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, borderRadius: 12, padding: 30, ...SHADOWS.card, gap: 24 },
  avatarContainer: { width: 100, height: 100, borderRadius: 50, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  avatarText: { fontSize: 36, fontWeight: 'bold', color: COLORS.primary },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarError: { fontSize: 13, color: COLORS.danger, fontWeight: '600', marginBottom: 8 },
  editAvatarBtn: { position: 'absolute', bottom: 0, right: 0, backgroundColor: COLORS.primary, width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: COLORS.white },
  headerInfo: { flex: 1 },
  doctorName: { fontSize: 28, fontWeight: 'bold', color: COLORS.textDark, marginBottom: 4 },
  specialty: { fontSize: 16, color: COLORS.textLight, marginBottom: 12 },
  hospitalBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0F4F8', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, alignSelf: 'flex-start', gap: 6 },
  hospitalText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },

  // Columns Layout
  columnsRow: { flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 24 },
  
  // Details Card
  detailsCard: { flex: 1, backgroundColor: COLORS.white, borderRadius: 12, padding: 24, ...SHADOWS.card, minHeight: 400 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: COLORS.textDark, marginBottom: Platform.OS === 'web' ? 0 : 20 },
  editText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
  
  // Info Groups
  infoGroup: { marginBottom: 20 },
  infoLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textDark, marginBottom: 8 },
  inputDisabled: { height: 44, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 8, paddingHorizontal: 12, fontSize: 15, color: COLORS.textLight, outlineStyle: 'none' },

  // Settings Items
  settingItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight, gap: 16, cursor: 'pointer' },
  settingIconBg: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#F0F4F8', justifyContent: 'center', alignItems: 'center' },
  settingText: { flex: 1, fontSize: 15, fontWeight: '500', color: COLORS.textDark },
  passwordSection: { marginTop: 16, padding: 16, borderRadius: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: COLORS.borderLight, gap: 12 },
  passwordHint: { fontSize: 13, color: COLORS.textLight, lineHeight: 20 },
  passwordInput: { height: 44, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 8, paddingHorizontal: 12, fontSize: 14, color: COLORS.textDark, outlineStyle: 'none' },
  passwordError: { fontSize: 13, color: COLORS.danger, fontWeight: '600' },
  passwordMessage: { fontSize: 13, color: COLORS.success, fontWeight: '600' },
  passwordActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 4 },
  cancelPasswordBtn: { height: 42, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: COLORS.borderLight, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.white },
  cancelPasswordText: { fontSize: 14, fontWeight: '700', color: COLORS.textDark },
  savePasswordBtn: { height: 42, minWidth: 140, paddingHorizontal: 18, borderRadius: 8, backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center' },
  savePasswordText: { fontSize: 14, fontWeight: '700', color: COLORS.white },
  
  // Logout
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 'auto', paddingTop: 24, gap: 8, cursor: 'pointer' },
  logoutText: { fontSize: 16, fontWeight: 'bold', color: COLORS.danger }
});