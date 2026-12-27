/**
 * TubeCapsule localStorage persistence layer:
 * year range, theme skin, custom topics, favorites, watch history, and Worker URL override.
 */

import { getMaxYear, normalizeYearRange } from './date-utils.js';

export const DEFAULT_TOPICS = [
  'All',
  'Gaming',
  'Music',
  'Comedy',
  'Tech',
  'Trailers',
  'Documentaries'
];

export const UI_ERAS = [
  { id: 'era-2005', label: '2005-2007 Classic', years: '2005-2007' },
  { id: 'era-2009', label: '2009-2011 Retro', years: '2009-2011' },
  { id: 'era-2012', label: '2012-2013 Cosmic', years: '2012-2013' },
  { id: 'era-2015', label: '2014-2017 Hitchhiker', years: '2014-2017' },
  { id: 'era-2018', label: '2018-2021 Polymer', years: '2018-2021' },
  { id: 'era-2022', label: '2022-Present Modern', years: '2022-Present' }
];

export const VALID_SKINS = UI_ERAS.flatMap((era) => [
  { id: `${era.id}-light`, era: era.id, mode: 'light', label: `${era.label} (Light)` },
  { id: `${era.id}-dark`, era: era.id, mode: 'dark', label: `${era.label} (Dark)` }
]);

const LEGACY_SKIN_MAP = {
  'classic-2015-light': 'era-2015-light',
  'classic-2015-dark': 'era-2015-dark',
  'retro-2009': 'era-2009-light'
};

export function normalizeSkinId(rawSkinId) {
  if (typeof rawSkinId !== 'string' || !rawSkinId) {
    return 'era-2015-light';
  }
  const mapped = LEGACY_SKIN_MAP[rawSkinId] || rawSkinId;
  return VALID_SKINS.some((s) => s.id === mapped) ? mapped : 'era-2015-light';
}

export function parseSkinId(skinId) {
  const normalized = normalizeSkinId(skinId);
  const match = VALID_SKINS.find((s) => s.id === normalized);
  return {
    id: normalized,
    era: match ? match.era : 'era-2015',
    mode: match ? match.mode : 'light'
  };
}

export function buildSkinId(eraId, mode) {
  const safeMode = mode === 'dark' ? 'dark' : 'light';
  return normalizeSkinId(`${eraId}-${safeMode}`);
}

const KEYS = {
  YEAR_RANGE: 'tubecapsule.yearRange',
  SKIN: 'tubecapsule.skin',
  CUSTOM_TOPICS: 'tubecapsule.customTopics',
  FAVORITES: 'tubecapsule.favorites',
  HISTORY: 'tubecapsule.history',
  WORKER_URL: 'tubecapsule.workerUrl',
  SEARCH_CACHE: 'tubecapsule.searchCache',
  SEEN: 'tubecapsule.seen',
  BLOCKED: 'tubecapsule.embedBlocked'
};

const MAX_HISTORY_ITEMS = 100;

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private-browsing storage errors
  }
}

export function getAppConfig() {
  const cfg = (typeof window !== 'undefined' && window.TUBECAPSULE_CONFIG) || {};
  return {
    WORKER_URL: typeof cfg.WORKER_URL === 'string' ? cfg.WORKER_URL.trim() : '',
    DEFAULT_START_YEAR: Number.isFinite(cfg.DEFAULT_START_YEAR) ? cfg.DEFAULT_START_YEAR : 2010,
    DEFAULT_END_YEAR: Number.isFinite(cfg.DEFAULT_END_YEAR) ? cfg.DEFAULT_END_YEAR : 2014,
    DEFAULT_SKIN: typeof cfg.DEFAULT_SKIN === 'string' ? cfg.DEFAULT_SKIN : 'classic-2015-light',
    PAGE_SIZE: Number.isFinite(cfg.PAGE_SIZE) ? cfg.PAGE_SIZE : 12
  };
}

export function loadYearRange() {
  const cfg = getAppConfig();
  const saved = readJson(KEYS.YEAR_RANGE, null);
  if (saved && typeof saved === 'object') {
    return normalizeYearRange(saved.startYear, saved.endYear, getMaxYear());
  }
  return normalizeYearRange(cfg.DEFAULT_START_YEAR, cfg.DEFAULT_END_YEAR, getMaxYear());
}

export function saveYearRange(startYear, endYear) {
  const normalized = normalizeYearRange(startYear, endYear, getMaxYear());
  writeJson(KEYS.YEAR_RANGE, normalized);
  return normalized;
}

export function loadSkin() {
  const cfg = getAppConfig();
  try {
    const saved = window.localStorage.getItem(KEYS.SKIN);
    if (saved) {
      return normalizeSkinId(saved);
    }
  } catch {
    // ignore
  }
  return normalizeSkinId(cfg.DEFAULT_SKIN);
}

export function saveSkin(skinId) {
  const valid = normalizeSkinId(skinId);
  try {
    window.localStorage.setItem(KEYS.SKIN, valid);
  } catch {
    // ignore
  }
  return valid;
}

export function loadCustomTopics() {
  const saved = readJson(KEYS.CUSTOM_TOPICS, []);
  if (!Array.isArray(saved)) return [];
  return saved
    .map((t) => String(t || '').trim())
    .filter(
      (t) =>
        t.length > 0 &&
        t.length <= 32 &&
        !DEFAULT_TOPICS.some((d) => d.toLowerCase() === t.toLowerCase())
    );
}

export function addCustomTopic(topic) {
  const clean = String(topic || '').trim().slice(0, 32);
  if (!clean) return loadCustomTopics();
  const existing = loadCustomTopics();
  const allLower = new Set([...DEFAULT_TOPICS, ...existing].map((t) => t.toLowerCase()));
  if (allLower.has(clean.toLowerCase())) {
    return existing;
  }
  const updated = [...existing, clean];
  writeJson(KEYS.CUSTOM_TOPICS, updated);
  return updated;
}

export function removeCustomTopic(topic) {
  const target = String(topic || '').toLowerCase();
  const updated = loadCustomTopics().filter((t) => t.toLowerCase() !== target);
  writeJson(KEYS.CUSTOM_TOPICS, updated);
  return updated;
}

export function getAllTopics() {
  return [...DEFAULT_TOPICS, ...loadCustomTopics()];
}

function sanitizeVideoSnapshot(video) {
  return {
    id: video.id,
    title: video.title || 'Untitled Video',
    channelTitle: video.channelTitle || 'Unknown Channel',
    publishedAt: video.publishedAt || '',
    thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
    durationSeconds: Number(video.durationSeconds) || 0,
    durationText: video.durationText || '',
    viewCount: Number(video.viewCount) || 0,
    description: video.description || '',
    topic: video.topic || '',
    tags: Array.isArray(video.tags) ? video.tags.slice(0, 8) : [],
    embeddable: video.embeddable !== false
  };
}

export function loadFavorites() {
  const saved = readJson(KEYS.FAVORITES, []);
  return Array.isArray(saved) ? saved.filter((v) => v && v.id) : [];
}

export function isFavorite(videoId) {
  return loadFavorites().some((v) => v.id === videoId);
}

export function toggleFavorite(video) {
  if (!video || !video.id) return { favorited: false, items: loadFavorites() };
  const current = loadFavorites();
  const exists = current.some((v) => v.id === video.id);
  let updated;
  if (exists) {
    updated = current.filter((v) => v.id !== video.id);
  } else {
    updated = [{ ...sanitizeVideoSnapshot(video), savedAt: new Date().toISOString() }, ...current];
  }
  writeJson(KEYS.FAVORITES, updated);
  return { favorited: !exists, items: updated };
}

export function loadHistory() {
  const saved = readJson(KEYS.HISTORY, []);
  return Array.isArray(saved) ? saved.filter((v) => v && v.id) : [];
}

export function recordWatchHistory(video) {
  if (!video || !video.id) return loadHistory();
  const current = loadHistory().filter((v) => v.id !== video.id);
  const entry = {
    ...sanitizeVideoSnapshot(video),
    watchedAt: new Date().toISOString()
  };
  const updated = [entry, ...current].slice(0, MAX_HISTORY_ITEMS);
  writeJson(KEYS.HISTORY, updated);
  return updated;
}

export function removeFromHistory(videoId) {
  const updated = loadHistory().filter((v) => v.id !== videoId);
  writeJson(KEYS.HISTORY, updated);
  return updated;
}

export function clearHistory() {
  writeJson(KEYS.HISTORY, []);
  return [];
}

export function getEffectiveWorkerUrl() {
  try {
    const override = window.localStorage.getItem(KEYS.WORKER_URL);
    if (override !== null) {
      return override.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }
  return getAppConfig().WORKER_URL.replace(/\/+$/, '');
}

export function saveWorkerUrlOverride(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (!clean) {
      window.localStorage.removeItem(KEYS.WORKER_URL);
    } else {
      window.localStorage.setItem(KEYS.WORKER_URL, clean);
    }
  } catch {
    // ignore
  }
  return getEffectiveWorkerUrl();
}

/* ---------- Recommendation data (kept on this device only) ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED_SEARCHES = 80;

const searchCacheKey = ({ query, startYear, endYear, shorts }) =>
  [String(query).toLowerCase(), startYear, endYear, shorts ? 1 : 0].join('|');

/** Past eras barely change, so their searches stay valid for a week; the current year for a day. */
function isFreshSearch(entry, now) {
  const ttl = entry.endYear >= new Date(now).getFullYear() ? DAY_MS : 7 * DAY_MS;
  return now - entry.savedAt < ttl;
}

export function loadSearchCache(now = Date.now()) {
  const saved = readJson(KEYS.SEARCH_CACHE, {});
  const entries = saved && typeof saved === 'object' ? Object.entries(saved) : [];
  const fresh = new Map(entries.filter(([, e]) => Array.isArray(e?.videos) && isFreshSearch(e, now)));
  return {
    get: (search) => fresh.get(searchCacheKey(search)) || null,
    /** Every cached video for an era, for "Up Next" suggestions that cost no search. */
    pool: ({ startYear, endYear }) =>
      [...fresh.values()]
        .filter((e) => e.startYear === startYear && e.endYear === endYear)
        .flatMap((e) => e.videos)
  };
}

export function saveSearchResult(search, result, now = Date.now()) {
  const saved = readJson(KEYS.SEARCH_CACHE, {});
  const entries = Object.entries(saved && typeof saved === 'object' ? saved : {}).filter(
    ([, e]) => Array.isArray(e?.videos) && isFreshSearch(e, now)
  );
  const next = new Map(entries.sort((a, b) => a[1].savedAt - b[1].savedAt).slice(1 - MAX_CACHED_SEARCHES));
  next.set(searchCacheKey(search), {
    savedAt: now,
    startYear: search.startYear,
    endYear: search.endYear,
    source: result.source,
    videos: result.videos.map((v) => {
      const snapshot = sanitizeVideoSnapshot(v);
      return {
        ...snapshot,
        publishedTimeText: v.publishedTimeText || '',
        description: snapshot.description.slice(0, 160)
      };
    })
  });
  writeJson(KEYS.SEARCH_CACHE, Object.fromEntries(next));
}

function loadIdSet(key) {
  const saved = readJson(key, []);
  return new Set(Array.isArray(saved) ? saved : []);
}

function addIds(key, ids, max) {
  const next = loadIdSet(key);
  for (const id of ids) {
    next.delete(id);
    next.add(id);
  }
  writeJson(key, [...next].slice(-max));
}

export const loadSeenIds = () => loadIdSet(KEYS.SEEN);
export const recordSeenIds = (ids) => addIds(KEYS.SEEN, ids, 300);
export const loadBlockedIds = () => loadIdSet(KEYS.BLOCKED);
export const recordBlockedId = (id) => addIds(KEYS.BLOCKED, [id], 300);
