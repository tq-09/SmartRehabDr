/**
 * إعدادات الاتصال بالخادم / قاعدة البيانات (عبر REST API).
 * أنشئ ملف `.env` في جذر المشروع وحدّد المتغيرات التالية (تُحمّل تلقائياً مع `expo start`):
 *   EXPO_PUBLIC_API_URL=https://your-server.com/api
 *   EXPO_PUBLIC_API_TOKEN=اختياري
 */
export function getApiBaseUrl() {
  const raw = process.env.EXPO_PUBLIC_API_URL;
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

export function getApiToken() {
  const t = process.env.EXPO_PUBLIC_API_TOKEN;
  return t && typeof t === 'string' ? t.trim() : '';
}

export function isApiConfigured() {
  return getApiBaseUrl().length > 0;
}
