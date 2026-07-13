import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isFirebaseConfigured } from '../lib/firebase/env';
import {
  markNotificationRead,
  subscribeNotificationsForRecipient,
} from '../lib/firebase/NotificationService';
import { useAuth } from './AuthContext';

const NotificationsContext = createContext(
  /** @type {{
   *   notifications: Array<Record<string, unknown> & { id: string }>,
   *   unreadCount: number,
   *   loading: boolean,
   *   markRead: (notificationId: string) => Promise<void>,
   *   markAllRead: () => Promise<void>,
   * }} */ (null)
);

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState(/** @type {Array<Record<string, unknown> & { id: string }>} */ ([]));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured() || !user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeNotificationsForRecipient(
      user.uid,
      (rows) => {
        setNotifications(rows);
        setLoading(false);
      },
      () => {
        setNotifications([]);
        setLoading(false);
      }
    );

    return unsub;
  }, [user?.uid]);

  const markRead = useCallback(async (notificationId) => {
    await markNotificationRead(notificationId);
    setNotifications((prev) =>
      prev.map((item) => (item.id === notificationId ? { ...item, read: true } : item))
    );
  }, []);

  const markAllRead = useCallback(async () => {
    const unread = notifications.filter((item) => !item.read);
    await Promise.all(unread.map((item) => markNotificationRead(item.id)));
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, [notifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => item.read !== true).length,
    [notifications]
  );

  const value = useMemo(
    () => ({ notifications, unreadCount, loading, markRead, markAllRead }),
    [notifications, unreadCount, loading, markRead, markAllRead]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationsProvider');
  }
  return ctx;
}
