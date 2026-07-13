import React, { useState } from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView, Platform, SafeAreaView,
    ScrollView,
    StyleSheet,
    Text, TextInput, TouchableOpacity,
    View
} from 'react-native';
// نستخدم الأيقونات الجاهزة في إكسبو بدلاً من تحميل صور خارجية
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { isFirebaseConfigured } from '../lib/firebase/env';
import { COLORS, SHADOWS } from '../constants/theme'; // مسار ملف الألوان

export default function LoginPage() {
  const router = useRouter();
  const { signIn, requestDoctorAccount } = useAuth();
  const { t, toggleLanguage } = useLanguage();
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [hospital, setHospital] = useState('');
  const [phone, setPhone] = useState('');
  const [license, setLicense] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(/** @type {string | null} */ (null));
  const [success, setSuccess] = useState(/** @type {string | null} */ (null));

  const handleSubmit = async () => {
    setError(null);
    setSuccess(null);
    if (isFirebaseConfigured()) {
      setBusy(true);
      try {
        if (isSignUp) {
          if (password.length < 6) {
            throw new Error('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
          }
          await requestDoctorAccount({ email, password, fullName, specialty, hospital, phone, license });
          setSuccess('تم إرسال طلب إنشاء الحساب. الحساب الآن بانتظار موافقة الأدمن.');
          setIsSignUp(false);
          setPassword('');
          return;
        }

        await signIn(email, password);
        router.replace('/dashboard');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذرت العملية');
      } finally {
        setBusy(false);
      }
      return;
    }
    router.replace('/dashboard');
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* KeyboardAvoidingView لمنع الكيبورد من تغطية المدخلات */}
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
        style={styles.keyboardView}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.card}>
          <TouchableOpacity style={styles.languageButton} onPress={toggleLanguage}>
            <Text style={styles.languageButtonText}>{t('languageToggle')}</Text>
          </TouchableOpacity>
          
          {/* 1. اللوقو والعنوان */}
          <View style={styles.headerContainer}>
            <View style={styles.iconContainer}>
              <MaterialCommunityIcons name="heart-pulse" size={32} color={COLORS.primary} />
            </View>
            <Text style={styles.title}>{t('doctorPortal')}</Text>
          </View>

          {/* 2. المدخلات (Inputs) */}
          <View style={styles.formContainer}>
            {isSignUp ? (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>{t('doctorFullName')}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Dr. Tariq Hatemi"
                  placeholderTextColor={COLORS.textLight}
                  value={fullName}
                  onChangeText={setFullName}
                />
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('emailAddress')}</Text>
              <TextInput
                style={styles.input}
                placeholder="doctor@hospital.com"
                placeholderTextColor={COLORS.textLight}
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('password')}</Text>
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor={COLORS.textLight}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </View>

            {isSignUp ? (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>{t('specialty')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Orthopedic & Rehabilitation Specialist"
                    placeholderTextColor={COLORS.textLight}
                    value={specialty}
                    onChangeText={setSpecialty}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.label}>{t('hospitalClinic')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="SmartRehab Clinic"
                    placeholderTextColor={COLORS.textLight}
                    value={hospital}
                    onChangeText={setHospital}
                  />
                </View>

                <View style={styles.inlineFields}>
                  <View style={[styles.inputGroup, styles.inlineField]}>
                    <Text style={styles.label}>{t('phone')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="+90 555 000 0000"
                      placeholderTextColor={COLORS.textLight}
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                    />
                  </View>

                  <View style={[styles.inputGroup, styles.inlineField]}>
                    <Text style={styles.label}>{t('licenseNo')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="MED-2026-0001"
                      placeholderTextColor={COLORS.textLight}
                      value={license}
                      onChangeText={setLicense}
                    />
                  </View>
                </View>
              </>
            ) : null}

            {/* نسيت كلمة المرور */}
            {!isSignUp ? (
              <TouchableOpacity style={styles.forgotPassword}>
              <Text style={styles.forgotPasswordText}>{t('forgotPassword')}</Text>
            </TouchableOpacity>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            {success ? <Text style={styles.successText}>{success}</Text> : null}
            {!isFirebaseConfigured() ? (
              <Text style={styles.hintText}>{t('devMode')}</Text>
            ) : null}

            {/* 3. زر Login */}
            <TouchableOpacity
              style={[styles.loginButton, busy && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.loginButtonText}>{isSignUp ? t('requestDoctorAccount') : t('login')}</Text>
              )}
            </TouchableOpacity>

            {/* فاصل */}
            <View style={styles.dividerContainer}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{isSignUp ? t('alreadyApproved') : t('newDoctor')}</Text>
              <View style={styles.dividerLine} />
            </View>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => {
                setError(null);
                setSuccess(null);
                setIsSignUp((value) => !value);
              }}
            >
              <Text style={styles.secondaryButtonText}>
                {isSignUp ? t('backToLogin') : t('requestAccountApproval')}
              </Text>
            </TouchableOpacity>

            <Text style={styles.accessHint}>
              {t('accessHint')}
            </Text>

          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ==========================================
// التنسيقات (Design System)
// ==========================================
const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: COLORS.background 
  },
  keyboardView: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center', 
    padding: 20 
  },
  scroll: {
    width: '100%'
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: { 
    width: '100%', 
    maxWidth: 460, 
    backgroundColor: COLORS.white, 
    borderRadius: 12, 
    padding: 24, 
    position: 'relative',
    ...SHADOWS.card 
  },
  languageButton: { position: 'absolute', top: 14, right: 14, height: 34, minWidth: 44, paddingHorizontal: 10, borderRadius: 17, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center' },
  languageButtonText: { color: COLORS.primary, fontSize: 12, fontWeight: '800' },
  headerContainer: { 
    alignItems: 'center', 
    marginBottom: 30 
  },
  iconContainer: { 
    width: 56, 
    height: 56, 
    backgroundColor: '#E8EEF5', 
    borderRadius: 28, 
    justifyContent: 'center', 
    alignItems: 'center', 
    marginBottom: 12 
  },
  title: { 
    fontSize: 24, 
    fontWeight: '700', 
    color: COLORS.primary 
  },
  formContainer: { 
    width: '100%' 
  },
  inputGroup: { 
    marginBottom: 16 
  },
  inlineFields: {
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    gap: 12,
  },
  inlineField: {
    flex: 1,
  },
  label: { 
    fontSize: 14, 
    fontWeight: '600', 
    color: COLORS.textDark, 
    marginBottom: 8 
  },
  input: { 
    height: 44, 
    borderWidth: 1, 
    borderColor: COLORS.borderLight, 
    borderRadius: 8, 
    paddingHorizontal: 12, 
    fontSize: 16, 
    color: COLORS.textDark 
  },
  forgotPassword: { 
    alignSelf: 'flex-end', 
    marginBottom: 20 
  },
  forgotPasswordText: { 
    fontSize: 12, 
    color: COLORS.textLight,
    fontWeight: '500'
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  successText: {
    color: COLORS.success,
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  hintText: {
    color: COLORS.textLight,
    fontSize: 12,
    marginBottom: 12,
    textAlign: 'center',
  },
  loginButton: { 
    height: 44, 
    backgroundColor: COLORS.primary, 
    borderRadius: 8, 
    justifyContent: 'center', 
    alignItems: 'center' 
  },
  loginButtonText: { 
    color: COLORS.white, 
    fontSize: 16, 
    fontWeight: 'bold' 
  },
  dividerContainer: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    marginVertical: 20 
  },
  dividerLine: { 
    flex: 1, 
    height: 1, 
    backgroundColor: COLORS.borderLight 
  },
  dividerText: { 
    marginHorizontal: 10, 
    fontSize: 12, 
    color: COLORS.textLight, 
    fontWeight: '600' 
  },
  secondaryButton: { 
    height: 44, 
    backgroundColor: COLORS.white, 
    borderWidth: 1, 
    borderColor: COLORS.borderLight, 
    borderRadius: 8, 
    flexDirection: 'row', 
    justifyContent: 'center', 
    alignItems: 'center' 
  },
  secondaryButtonText: { 
    color: COLORS.textDark, 
    fontSize: 16, 
    fontWeight: '600' 
  },
  accessHint: {
    color: COLORS.textLight,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
    textAlign: 'center',
  }
});