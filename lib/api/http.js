import { getApiBaseUrl, getApiToken } from '../config';

export class ApiError extends Error {
  /** @param {string} message */
  /** @param {number} status */
  /** @param {unknown} body */
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/**
 * @param {string} path مسار نسبي يبدأ بـ / (مثلاً `/patients`)
 * @param {RequestInit} [options]
 */
export async function apiRequest(path, options = {}) {
  const base = getApiBaseUrl();
  if (!base) {
    throw new ApiError('لم يُضبط EXPO_PUBLIC_API_URL', 0, null);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${base}${normalizedPath}`;

  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/json',
    ...(options.headers && typeof options.headers === 'object' ? /** @type {Record<string, string>} */ (options.headers) : {}),
  };

  const body = options.body;
  if (body !== undefined && body !== null && typeof body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const token = getApiToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  /** @type {unknown} */
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string'
        ? data.message
        : res.statusText || 'فشل الطلب';
    throw new ApiError(msg, res.status, data);
  }

  return data;
}
