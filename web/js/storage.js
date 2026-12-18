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

export const VALID_SKINS = [
  { id: 'classic-2015-light', label: 'Classic 2015 Light' },
  { id: 'classic-2015-dark', label: 'Classic 2015 Dark' },
  { id: 'retro-2009', label: 'Retro 2009' }
];

const KEYS = {
  YEAR_RANGE: 'tubecapsule.yearRange',
  SKIN: 'tubecapsule.skin',
  CUSTOM_TOPICS: 'tubecapsule.customTopics',
  FAVORITES: 'tubecapsule.favorites',
  HISTORY: 'tubecapsule.history',
  WORKER_URL: 'tubecapsule.workerUrl'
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
    if (saved && VALID_SKINS.some((s) => s.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return VALID_SKINS.some((s) => s.id === cfg.DEFAULT_SKIN)
    ? cfg.DEFAULT_SKIN
    : 'classic-2015-light';
}

export function saveSkin(skinId) {
  const valid = VALID_SKINS.some((s) => s.id === skinId) ? skinId : 'classic-2015-light';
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
