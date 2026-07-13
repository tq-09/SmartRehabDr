import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Slot, usePathname, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProfileAvatar } from '../../components/ProfileAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { NotificationsProvider, useNotifications } from '../../contexts/NotificationsContext';
import { isFirebaseConfigured } from '../../lib/firebase/env';
import { COLORS } from '../../constants/theme';

function formatNotificationWhen(value) {
  if (!value || typeof value !== 'object' || typeof value.toDate !== 'function') return '';
  try {
    return value.toDate().toLocaleString('ar', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

function DashboardLayoutContent() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, profile, loading: authLoading } = useAuth();
  const { t, toggleLanguage } = useLanguage();
  const { notifications, unreadCount, markRead } = useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);
  const isProfileRoute = pathname?.includes('profile');
  const isInvitesRoute = pathname?.includes('invites');
  const isNotificationsRoute = pathname?.includes('notifications');
  const isPatientsRoute = !isProfileRoute && !isInvitesRoute && !isNotificationsRoute;

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    if (authLoading) return;
    if (!user) router.replace('/');
  }, [user, authLoading, router]);

  if (isFirebaseConfigured() && authLoading) {
    return (
      <View style={styles.bootWrap}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (isFirebaseConfigured() && !user) {
    return null;
  }

  const initials =
    profile?.fullName && typeof profile.fullName === 'string'
      ? profile.fullName
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : 'DR';

  return (
    <SafeAreaView style={styles.container}>
      {/* ========================================== */}
      {/* القائمة الجانبية (Sidebar) */}
      {/* ========================================== */}
      <View style={styles.sidebar}>
        
        {/* اللوقو */}
        <View style={styles.logoContainer}>
          <View style={styles.iconContainer}>
            <MaterialCommunityIcons name="heart-pulse" size={24} color={COLORS.primary} />
          </View>
          <Text style={styles.logoText}>{t('doctorPortal')}</Text>
        </View>

        {/* عناصر القائمة */}
        <View style={styles.navMenu}>
          
          {/* زر قائمة المرضى */}
          <TouchableOpacity 
            style={[styles.navItem, isPatientsRoute && styles.activeNavItem]}
            onPress={() => router.push('/dashboard')}
          >
            <Ionicons name="people" size={20} color={isPatientsRoute ? COLORS.white : 'rgba(255,255,255,0.7)'} />
            <Text style={isPatientsRoute ? styles.navTextActive : styles.navText}>{t('patientsList')}</Text>
          </TouchableOpacity>

          {/* زر أكواد الدعوة */}
          <TouchableOpacity
            style={[styles.navItem, isInvitesRoute && styles.activeNavItem]}
            onPress={() => router.push('/dashboard/invites')}
          >
            <Ionicons name="ticket" size={20} color={isInvitesRoute ? COLORS.white : 'rgba(255,255,255,0.7)'} />
            <Text style={isInvitesRoute ? styles.navTextActive : styles.navText}>{t('inviteCodes')}</Text>
          </TouchableOpacity>

          {/* زر البروفايل */}
          <TouchableOpacity 
            style={[styles.navItem, isProfileRoute && styles.activeNavItem]}
            onPress={() => router.push('/dashboard/profile')}
          >
            <Ionicons name="person-circle" size={20} color={isProfileRoute ? COLORS.white : 'rgba(255,255,255,0.7)'} />
            <Text style={isProfileRoute ? styles.navTextActive : styles.navText}>{t('myProfile')}</Text>
          </TouchableOpacity>
          
        </View>
      </View>

      {/* ========================================== */}
      {/* منطقة المحتوى الرئيسية */}
      {/* ========================================== */}
      <View style={styles.mainArea}>
        
        {/* الشريط العلوي (Top Bar) */}
        <View style={styles.topbar}>
          {/* تغيير العنوان ديناميكياً حسب الصفحة */}
          <Text style={styles.pageTitle}>
            {isProfileRoute
              ? t('myProfile')
              : isInvitesRoute
                ? t('patientInviteCodes')
                : isNotificationsRoute
                  ? t('notifications')
                  : t('patientsDashboard')}
          </Text>
          
          <View style={styles.topbarRight}>
            <TouchableOpacity style={styles.languageButton} onPress={toggleLanguage}>
              <Text style={styles.languageButtonText}>{t('languageToggle')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => setShowNotifications((visible) => !visible)}
            >
              <Ionicons name="notifications-outline" size={24} color={COLORS.textDark} />
              {unreadCount > 0 ? (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
            {showNotifications ? (
              <View style={styles.notificationsDropdown}>
                <View style={styles.notificationsDropdownHeader}>
                  <Text style={styles.notificationsTitle}>{t('notifications')}</Text>
                  <TouchableOpacity onPress={() => router.push('/dashboard/notifications')}>
                    <Text style={styles.viewAllNotifications}>{t('viewAll')}</Text>
                  </TouchableOpacity>
                </View>
                {notifications.length ? (
                  <ScrollView style={styles.notificationsList} nestedScrollEnabled>
                    {notifications.slice(0, 8).map((notification) => (
                      <TouchableOpacity
                        key={notification.id}
                        style={[styles.notificationItem, notification.read !== true && styles.notificationItemUnread]}
                        onPress={() => {
                          if (notification.read !== true) markRead(notification.id);
                        }}
                      >
                        <Text style={styles.notificationItemTitle}>
                          {typeof notification.title === 'string' ? notification.title : t('notifications')}
                        </Text>
                        <Text style={styles.notificationText}>
                          {typeof notification.body === 'string' ? notification.body : ''}
                        </Text>
                        <Text style={styles.notificationWhen}>{formatNotificationWhen(notification.createdAt)}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : (
                  <View style={styles.emptyNotifications}>
                    <Ionicons name="notifications-off-outline" size={22} color={COLORS.textLight} />
                    <Text style={styles.emptyNotificationsText}>{t('noNotifications')}</Text>
                  </View>
                )}
              </View>
            ) : null}
            <ProfileAvatar profile={profile} initials={initials} size={40} filled />
          </View>
        </View>

        {/* 🌟 هذا هو الـ Slot السحري الذي سيعرض (index.jsx) أو (profile.jsx) بداخله! */}
        <View style={styles.content}>
          <Slot />
        </View>
        
      </View>
    </SafeAreaView>
  );
}

export default function DashboardLayout() {
  return (
    <NotificationsProvider>
      <DashboardLayoutContent />
    </NotificationsProvider>
  );
}

// ==========================================
// التنسيقات (StyleSheet)
// ==========================================
const styles = StyleSheet.create({
  bootWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  container: { flex: 1, flexDirection: 'row', backgroundColor: COLORS.background, overflow: 'visible' },
  
  // Sidebar Styles
  sidebar: { width: 260, backgroundColor: COLORS.primary, paddingTop: Platform.OS === 'web' ? 30 : 50 },
  logoContainer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, marginBottom: 40 },
  iconContainer: { width: 40, height: 40, backgroundColor: '#E8EEF5', borderRadius: 8, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  logoText: { fontSize: 20, fontWeight: 'bold', color: COLORS.white },
  
  navMenu: { paddingHorizontal: 16, gap: 8 },
  navItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, gap: 12 },
  activeNavItem: { backgroundColor: 'rgba(255,255,255,0.1)' },
  navText: { color: 'rgba(255,255,255,0.7)', fontSize: 15, fontWeight: '500' },
  navTextActive: { color: COLORS.white, fontSize: 15, fontWeight: '700' },

  // Main Area Styles
  mainArea: { flex: 1, flexDirection: 'column', overflow: 'visible' },
  
  // Topbar Styles
  topbar: { height: 80, backgroundColor: COLORS.white, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 30, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight, position: 'relative', zIndex: 1000, elevation: 20, overflow: 'visible' },
  pageTitle: { fontSize: 22, fontWeight: 'bold', color: COLORS.textDark },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: 20, position: 'relative', zIndex: 1001, elevation: 21 },
  languageButton: { height: 36, minWidth: 44, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.borderLight },
  languageButtonText: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  notificationBadgeText: { color: COLORS.white, fontSize: 10, fontWeight: '800' },
  notificationsDropdown: {
    position: 'absolute',
    top: 52,
    right: 60,
    width: 280,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 16,
    zIndex: 9999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 30,
  },
  notificationsDropdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  notificationsTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textDark },
  viewAllNotifications: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  notificationsList: { maxHeight: 320 },
  notificationItem: {
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    borderRadius: 8,
  },
  notificationItemUnread: { backgroundColor: '#F0F7FF' },
  notificationItemTitle: { fontSize: 13, fontWeight: '800', color: COLORS.textDark, marginBottom: 4 },
  notificationText: { fontSize: 13, color: COLORS.textDark, lineHeight: 18 },
  notificationWhen: { fontSize: 11, color: COLORS.textLight, marginTop: 6 },
  emptyNotifications: { paddingVertical: 18, alignItems: 'center', gap: 8 },
  emptyNotificationsText: { fontSize: 14, color: COLORS.textLight, fontWeight: '600' },
  // Content Area
  content: { flex: 1, zIndex: 0 }
});