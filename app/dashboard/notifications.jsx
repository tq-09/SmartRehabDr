import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNotifications } from '../../contexts/NotificationsContext';
import { COLORS, SHADOWS } from '../../constants/theme';
import { useLanguage } from '../../contexts/LanguageContext';

function formatNotificationWhen(value) {
  if (!value || typeof value !== 'object' || typeof value.toDate !== 'function') return '';
  try {
    return value.toDate().toLocaleString('ar', {
      weekday: 'short',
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

export default function NotificationsScreen() {
  const { t } = useLanguage();
  const { notifications, unreadCount, loading, markRead, markAllRead } = useNotifications();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.iconWrap}>
            <Ionicons name="notifications-outline" size={26} color={COLORS.primary} />
          </View>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>{t('notifications')}</Text>
            <Text style={styles.subtitle}>{t('notificationsSubtitle')}</Text>
          </View>
          {unreadCount > 0 ? (
            <TouchableOpacity style={styles.markAllBtn} onPress={markAllRead}>
              <Text style={styles.markAllText}>{t('markAllRead')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        ) : notifications.length ? (
          notifications.map((notification) => (
            <TouchableOpacity
              key={notification.id}
              style={[styles.notificationItem, notification.read !== true && styles.notificationItemUnread]}
              onPress={() => {
                if (notification.read !== true) markRead(notification.id);
              }}
            >
              <View style={styles.notificationTopRow}>
                <Text style={styles.notificationTitle}>
                  {typeof notification.title === 'string' ? notification.title : t('notifications')}
                </Text>
                {notification.read !== true ? <View style={styles.unreadDot} /> : null}
              </View>
              <Text style={styles.notificationBody}>
                {typeof notification.body === 'string' ? notification.body : ''}
              </Text>
              <Text style={styles.notificationWhen}>{formatNotificationWhen(notification.createdAt)}</Text>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="notifications-off-outline" size={44} color={COLORS.textLight} />
            <Text style={styles.emptyTitle}>{t('noNotifications')}</Text>
            <Text style={styles.emptyText}>{t('noNotificationsHint')}</Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  contentContainer: { padding: 24 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 24,
    minHeight: 420,
    ...SHADOWS.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 24 },
  headerTextWrap: { flex: 1 },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#F0F4F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.textDark },
  subtitle: { marginTop: 4, fontSize: 14, color: COLORS.textLight },
  markAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F0F4F8',
  },
  markAllText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  loadingWrap: { minHeight: 220, justifyContent: 'center', alignItems: 'center' },
  notificationItem: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    borderRadius: 10,
  },
  notificationItemUnread: { backgroundColor: '#F8FBFF' },
  notificationTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
  notificationTitle: { fontSize: 15, fontWeight: '700', color: COLORS.textDark, marginBottom: 4, flex: 1 },
  notificationBody: { fontSize: 14, color: COLORS.textDark, lineHeight: 22 },
  notificationWhen: { fontSize: 12, color: COLORS.textLight, marginTop: 8 },
  emptyState: { flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: COLORS.textDark },
  emptyText: { fontSize: 14, color: COLORS.textLight, textAlign: 'center' },
});
