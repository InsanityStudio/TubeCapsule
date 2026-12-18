/**
 * TubeCapsule Web date, query, and display formatting utilities.
 * Consistent with TubeCapsule's `after:YYYY-01-01 before:YYYY-12-31` formatting.
 */

export const MIN_YEAR = 2005;
export const SHORTS_MAX_SECONDS = 240; // < 4 minutes

export const ERA_PRESETS = [
  { id: '2005-2009', label: '2005–2009', subtitle: 'Early YT', startYear: 2005, endYear: 2009 },
  { id: '2010-2014', label: '2010–2014', subtitle: 'Golden Era', startYear: 2010, endYear: 2014 },
  { id: '2015-2019', label: '2015–2019', subtitle: 'Classic Era', startYear: 2015, endYear: 2019 },
  { id: '2020-2023', label: '2020–2023', subtitle: 'Modern', startYear: 2020, endYear: 2023 }
];

export function getMaxYear(now = new Date()) {
  return Math.max(MIN_YEAR, now.getFullYear());
}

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

export function stripDateFilters(query = '') {
  return String(query)
    .replace(/\b(?:after|before):\d{4}(?:-\d{2}-\d{2})?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildFilteredQuery(query, startYear, endYear, maxYear = getMaxYear()) {
  const cleanQuery = stripDateFilters(query);
  const { dateFilterClause } = buildDateBounds(startYear, endYear, maxYear);
  return cleanQuery ? `${cleanQuery} ${dateFilterClause}` : dateFilterClause;
}

export function isValidVideoId(videoId) {
  return typeof videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(videoId);
}

/**
 * Formats seconds as M:SS or H:MM:SS.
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
 * Formats views in classic YouTube uppercase compact notation: e.g. "7.9M views", "420K views".
 */
export function formatViewsUppercase(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 1) return '1 view';
  if (n < 1000) return `${n} views`;

  const units = [
    { value: 1e9, suffix: 'B' },
    { value: 1e6, suffix: 'M' },
    { value: 1e3, suffix: 'K' }
  ];

  for (const unit of units) {
    if (n >= unit.value) {
      const scaled = n / unit.value;
      const formatted =
        scaled >= 100 ? Math.round(scaled).toString() : scaled.toFixed(1).replace(/\.0$/, '');
      return `${formatted}${unit.suffix} views`;
    }
  }
  return `${n} views`;
}

/**
 * Formats an exact comma-separated count, e.g. "7,912,441 views".
 */
export function formatExactViews(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const formatted = n.toLocaleString('en-US');
  return n === 1 ? '1 view' : `${formatted} views`;
}

/**
 * Formats full-word relative dates like "11 years ago", "1 year ago", "5 months ago".
 */
export function formatRelativeDateFull(isoOrDate, now = new Date()) {
  if (!isoOrDate) return '';
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return String(isoOrDate);

  const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Just now';

  const intervals = [
    { seconds: 31536000, singular: 'year', plural: 'years' },
    { seconds: 2592000, singular: 'month', plural: 'months' },
    { seconds: 604800, singular: 'week', plural: 'weeks' },
    { seconds: 86400, singular: 'day', plural: 'days' },
    { seconds: 3600, singular: 'hour', plural: 'hours' },
    { seconds: 60, singular: 'minute', plural: 'minutes' }
  ];

  for (const interval of intervals) {
    const count = Math.floor(diffSeconds / interval.seconds);
    if (count >= 1) {
      return `${count} ${count === 1 ? interval.singular : interval.plural} ago`;
    }
  }
  return 'Just now';
}

/**
 * Formats an exact human publish date like "Oct 24, 2009".
 */
export function formatExactDate(isoOrDate) {
  if (!isoOrDate) return 'Unknown date';
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return String(isoOrDate);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

/**
 * Returns the 4-digit UTC publish year or null if invalid.
 */
export function getPublishYear(isoOrDate) {
  if (!isoOrDate) return null;
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return null;
  return date.getUTCFullYear();
}
