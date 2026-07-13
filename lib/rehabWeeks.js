const DAY_MS = 24 * 60 * 60 * 1000;
export const REHAB_WEEK_MS = 7 * DAY_MS;

/** @param {number} ms */
export function startOfDayMs(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * @param {import('firebase/firestore').Timestamp | Date | undefined | null} ts
 */
export function timestampToMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  return 0;
}

/**
 * @param {number | undefined | null} patientCreatedAtMs
 * @param {number | undefined | null} firstSessionMs
 */
export function getRehabAnchorMs(patientCreatedAtMs, firstSessionMs) {
  const candidates = [patientCreatedAtMs, firstSessionMs].filter((v) => typeof v === 'number' && v > 0);
  if (!candidates.length) return startOfDayMs(Date.now());
  return startOfDayMs(Math.min(...candidates));
}

/**
 * @param {number} anchorMs
 * @param {number} [nowMs]
 */
export function getCurrentWeekIndex(anchorMs, nowMs = Date.now()) {
  const anchor = startOfDayMs(anchorMs);
  const today = startOfDayMs(nowMs);
  const diff = Math.max(0, today - anchor);
  return Math.floor(diff / REHAB_WEEK_MS);
}

/**
 * @param {number} weekIndex
 * @param {number} anchorMs
 */
export function getWeekBounds(weekIndex, anchorMs) {
  const anchor = startOfDayMs(anchorMs);
  const start = anchor + weekIndex * REHAB_WEEK_MS;
  return { start, endExclusive: start + REHAB_WEEK_MS };
}

/**
 * @param {import('firebase/firestore').Timestamp | Date | undefined | null} ts
 * @param {number} weekIndex
 * @param {number} anchorMs
 */
export function isTimestampInWeek(ts, weekIndex, anchorMs) {
  const ms = timestampToMs(ts);
  if (!ms) return false;
  const { start, endExclusive } = getWeekBounds(weekIndex, anchorMs);
  return ms >= start && ms < endExclusive;
}

/**
 * @param {Array<{ date?: unknown }>} sessions
 * @param {number} weekIndex
 * @param {number} anchorMs
 */
export function filterSessionsByWeek(sessions, weekIndex, anchorMs) {
  return sessions.filter((session) => isTimestampInWeek(session.date, weekIndex, anchorMs));
}

/**
 * @param {number} startMs
 * @param {number} endExclusiveMs
 * @param {'ar' | 'tr'} language
 */
export function formatWeekRange(startMs, endExclusiveMs, language = 'ar') {
  const endMs = endExclusiveMs - 1;
  const locale = language === 'tr' ? 'tr-TR' : 'ar';
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  return `${fmt.format(new Date(startMs))} – ${fmt.format(new Date(endMs))}`;
}

/**
 * @param {number} anchorMs
 * @param {(key: string, params?: Record<string, string | number>) => string} t
 * @param {'ar' | 'tr'} language
 * @param {number} [nowMs]
 */
export function buildWeekOptions(anchorMs, t, language = 'ar', nowMs = Date.now()) {
  const currentIndex = getCurrentWeekIndex(anchorMs, nowMs);
  const seen = new Set();
  /** @type {Array<{ key: string, weekIndex: number, label: string, rangeLabel: string, start: number, endExclusive: number }>} */
  const options = [];

  const pushOption = (key, weekIndex, labelKey, labelParams) => {
    if (seen.has(weekIndex)) return;
    seen.add(weekIndex);
    const { start, endExclusive } = getWeekBounds(weekIndex, anchorMs);
    const label = labelParams ? t(labelKey, labelParams) : t(labelKey);
    options.push({
      key,
      weekIndex,
      label,
      rangeLabel: formatWeekRange(start, endExclusive, language),
      start,
      endExclusive,
    });
  };

  pushOption('current', currentIndex, 'currentWeek');
  if (currentIndex > 0) {
    pushOption('last', currentIndex - 1, 'lastWeek');
  }

  for (let weekIndex = currentIndex; weekIndex >= 0; weekIndex -= 1) {
    pushOption(`week-${weekIndex}`, weekIndex, 'weekNumber', { n: weekIndex + 1 });
  }

  return options;
}
