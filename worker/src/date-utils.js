/**
 * TubeCapsule date & query formatting utilities for Cloudflare Worker.
 * Mirrors the date-range query formatting conventions used across TubeCapsule.
 */

export const MIN_YEAR = 2005;
export const SHORTS_MAX_SECONDS = 240; // < 4 minutes

/**
 * Returns the maximum selectable year (current calendar year).
 * @param {Date} [now]
 * @returns {number}
 */
export function getMaxYear(now = new Date()) {
  return Math.max(MIN_YEAR, now.getUTCFullYear());
}

/**
 * Normalizes and validates a startYear / endYear pair.
 * Clamps both values to [MIN_YEAR, maxYear] and swaps if startYear > endYear.
 *
 * @param {number|string|null|undefined} rawStart
 * @param {number|string|null|undefined} rawEnd
 * @param {number} [maxYear]
 * @returns {{ startYear: number, endYear: number }}
 */
export function normalizeYearRange(rawStart, rawEnd, maxYear = getMaxYear()) {
  const parsedStart = Number.parseInt(String(rawStart ?? ''), 10);
  const parsedEnd = Number.parseInt(String(rawEnd ?? ''), 10);

  let startYear = Number.isFinite(parsedStart) ? parsedStart : MIN_YEAR;
  let endYear = Number.isFinite(parsedEnd) ? parsedEnd : maxYear;

  startYear = Math.min(Math.max(startYear, MIN_YEAR), maxYear);
  endYear = Math.min(Math.max(endYear, MIN_YEAR), maxYear);

  if (startYear > endYear) {
    [startYear, endYear] = [endYear, startYear];
  }

  return { startYear, endYear };
}

/**
 * Builds YouTube search date filter clauses and ISO-8601 API bounds.
 *
 * @param {number|string} rawStart
 * @param {number|string} rawEnd
 * @param {number} [maxYear]
 */
export function buildDateBounds(rawStart, rawEnd, maxYear = getMaxYear()) {
  const { startYear, endYear } = normalizeYearRange(rawStart, rawEnd, maxYear);
  const afterDate = `${startYear}-01-01`;
  const beforeDate = `${endYear}-12-31`;

  return {
    startYear,
    endYear,
    afterDate,
    beforeDate,
    publishedAfter: `${afterDate}T00:00:00Z`,
    publishedBefore: `${beforeDate}T23:59:59Z`,
    dateFilterClause: `after:${afterDate} before:${beforeDate}`
  };
}

/**
 * Strips any existing `after:YYYY...` or `before:YYYY...` tokens from a search string.
 *
 * @param {string} query
 * @returns {string}
 */
export function stripDateFilters(query = '') {
  return String(query)
    .replace(/\b(?:after|before):\d{4}(?:-\d{2}-\d{2})?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Appends normalized `after:YYYY-01-01 before:YYYY-12-31` tokens to a search query.
 *
 * @param {string} query
 * @param {number|string} startYear
 * @param {number|string} endYear
 * @param {number} [maxYear]
 * @returns {string}
 */
export function buildFilteredQuery(query, startYear, endYear, maxYear = getMaxYear()) {
  const cleanQuery = stripDateFilters(query);
  const { dateFilterClause } = buildDateBounds(startYear, endYear, maxYear);
  return cleanQuery ? `${cleanQuery} ${dateFilterClause}` : dateFilterClause;
}

/**
 * Parses an ISO-8601 YouTube duration (e.g. "PT1H2M35S") into seconds.
 *
 * @param {string} isoDuration
 * @returns {number}
 */
export function parseIsoDurationToSeconds(isoDuration) {
  if (!isoDuration || typeof isoDuration !== 'string') return 0;
  const match = isoDuration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number.parseInt(match[1] || '0', 10);
  const minutes = Number.parseInt(match[2] || '0', 10);
  const seconds = Number.parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Parses a human clock duration like "4:13" or "1:02:05" into seconds.
 *
 * @param {string} text
 * @returns {number}
 */
export function parseClockDurationToSeconds(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text.trim().split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Formats seconds as M:SS or H:MM:SS.
 *
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const remSeconds = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(remSeconds)}`;
  }
  return `${minutes}:${pad(remSeconds)}`;
}

/**
 * Validates a standard 11-character YouTube video ID.
 *
 * @param {string} videoId
 * @returns {boolean}
 */
export function isValidVideoId(videoId) {
  return typeof videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(videoId);
}

/**
 * Parses a loose view count string (e.g. "7,912,441 views" or "7.9M views") into a number.
 *
 * @param {string|number} raw
 * @returns {number}
 */
export function parseViewCount(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.floor(raw));
  }
  if (!raw || typeof raw !== 'string') return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const compactMatch = cleaned.match(/([\d.]+)\s*([KMB])/i);
  if (compactMatch) {
    const num = Number.parseFloat(compactMatch[1]);
    const suffix = compactMatch[2].toUpperCase();
    const mult = suffix === 'B' ? 1e9 : suffix === 'M' ? 1e6 : 1e3;
    return Number.isFinite(num) ? Math.round(num * mult) : 0;
  }
  const digits = cleaned.match(/\d+/);
  return digits ? Number.parseInt(digits[0], 10) : 0;
}
