/**
 * TubeCapsule unified API client.
 * Queries the Cloudflare Worker when WORKER_URL is configured;
 * automatically falls back to Demo Mode when no Worker URL is set.
 */

import { buildDateBounds, stripDateFilters } from './date-utils.js';
import { getDemoVideoById, searchDemoCatalog } from './mock-data.js';
import { buildProfile, pickFeedQueries, rankFeed, rankRelated, relatedQuery, similarity, topicSeeds } from './recommend.js';
import {
  getAppConfig,
  getEffectiveWorkerUrl,
  loadBlockedIds,
  loadFavorites,
  loadHistory,
  loadSearchCache,
  loadSeenIds,
  recordSeenIds,
  saveSearchResult
} from './storage.js';

const NON_LATIN_SCRIPT_RE =
  /[\u0400-\u04FF\u0600-\u06FF\u0900-\u0D7F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

// Regional / Bollywood / TV-serial spam terms that frequently hijack generic
// English search terms on YouTube. Ignored if the user explicitly searches for them.
const IRRELEVANT_REGIONAL_TERMS = [
  'bollywood',
  'hindi',
  'punjabi',
  'bhojpuri',
  'tamil',
  'telugu',
  'malayalam',
  'kannada',
  'marathi',
  'gujarati',
  'urdu',
  'haryanvi',
  'bengali',
  't-series',
  'tseries',
  'zee music',
  'zee tv',
  'sony music india',
  'set india',
  'sab tv',
  'colors tv',
  'shemaroo',
  'goldmines',
  'tips official',
  'tips music',
  'speed records',
  'saregama',
  'eros now',
  'yrf',
  'yash raj',
  'dharma productions',
  'pen movies',
  'venus movies',
  'ultra bollywood',
  'rajshri',
  'kapil sharma',
  'taarak mehta',
  'cid full episode',
  'crime patrol',
  'bhakti',
  'bhajan',
  'aarti',
  'qawwali',
  'ghazal',
  'natok',
  'full movie dubbed',
  'south indian'
];

const IRRELEVANT_REGIONAL_RE = new RegExp(
  `\\b(${IRRELEVANT_REGIONAL_TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'i'
);

/**
 * Checks whether a video is relevant to an English-language feed.
 * If the user explicitly searches with non-Latin characters or a regional term,
 * the filter steps aside so explicit searches always work.
 */
export function isRelevantFeedVideo(video, userQuery = '') {
  if (!video || !video.id) return false;
  const q = String(userQuery || '');
  if (NON_LATIN_SCRIPT_RE.test(q) || IRRELEVANT_REGIONAL_RE.test(q)) {
    return true;
  }

  const haystack = `${video.title || ''} ${video.channelTitle || ''}`;
  if (NON_LATIN_SCRIPT_RE.test(haystack)) {
    return false;
  }
  if (IRRELEVANT_REGIONAL_RE.test(haystack)) {
    return false;
  }
  return true;
}

export function filterRelevantVideos(videos, userQuery = '') {
  if (!Array.isArray(videos)) return [];
  return videos.filter((v) => isRelevantFeedVideo(v, userQuery));
}

const REQUEST_TIMEOUT_MS = 10000;
const ARCHIVE_TOKEN_PREFIX = 'archive:';
const MIX_TOKEN_PREFIX = 'mix:';
const FULL_PAGE = 25; // the Worker's maximum; a search costs the same quota at any size
const ARCHIVE_NOTICE =
  "Live YouTube search isn't responding right now, so these videos come from the built-in archive.";

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    // Read the body inside the timeout so a stalled response cannot hang the page.
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('The video service took too long to respond.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Serves built-in archive videos when the Worker is configured but failing.
 * Page tokens are prefixed so they are never sent to the Worker as continuations.
 */
function searchArchive(options, continuation = '') {
  const offset = Number.parseInt(continuation.slice(ARCHIVE_TOKEN_PREFIX.length), 10) || 0;
  const res = searchDemoCatalog({ ...options, shuffle: false, offset });
  return {
    ...res,
    source: 'archive',
    notice: ARCHIVE_NOTICE,
    continuation: res.continuation ? `${ARCHIVE_TOKEN_PREFIX}${res.continuation}` : null
  };
}

export function isDemoMode() {
  return !getEffectiveWorkerUrl();
}

export async function checkWorkerHealth(customUrl) {
  const baseUrl = String(customUrl ?? getEffectiveWorkerUrl()).trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return { ok: false, mode: 'demo', message: 'No Worker URL configured (running in Demo Mode).' };
  }

  const res = await fetch(`${baseUrl}/api/health`, {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!res.ok) {
    throw new Error(`Worker health check failed with HTTP ${res.status}`);
  }

  const data = await res.json();
  return { ok: data.status === 'ok', ...data };
}

/**
 * Fetches homepage era feed (shuffled across topics or filtered to a specific topic).
 */
export async function fetchHomepageFeed({
  topic = 'All',
  startYear,
  endYear,
  shorts = false,
  continuation = '',
  shuffle = true
}) {
  const cfg = getAppConfig();
  const workerUrl = getEffectiveWorkerUrl();
  const bounds = buildDateBounds(startYear, endYear);

  if (!workerUrl) {
    const offset = continuation ? Number.parseInt(continuation, 10) || 0 : 0;
    return searchDemoCatalog({
      topic,
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts,
      shuffle: shuffle && offset === 0,
      offset,
      limit: cfg.PAGE_SIZE
    });
  }

  const archiveOptions = {
    topic,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts,
    limit: cfg.PAGE_SIZE
  };
  if (continuation.startsWith(ARCHIVE_TOKEN_PREFIX)) {
    return searchArchive(archiveOptions, continuation);
  }

  const era = { startYear: bounds.startYear, endYear: bounds.endYear };
  const favorites = loadFavorites();
  const history = loadHistory();
  const cache = loadSearchCache();
  const isMix = topic === 'All' || topicSeeds(topic, era.startYear, era.endYear).length > 0;

  let lists;
  let source;
  let nextToken;
  try {
    if (isMix && (!continuation || continuation.startsWith(MIX_TOKEN_PREFIX))) {
      const used = continuation ? JSON.parse(continuation.slice(MIX_TOKEN_PREFIX.length)) : [];
      const pickOptions = {
        topic,
        ...era,
        isCached: (query) => Boolean(cache.get({ query, ...era, shorts })),
        library: [...favorites, ...history].filter((v) => isRelevantFeedVideo(v)),
        slots: topic === 'All' ? 6 : 4
      };
      const queries = pickFeedQueries({ ...pickOptions, used });
      const settled = await Promise.allSettled(
        queries.map((query) => cachedSearch({ workerUrl, query, ...era, shorts }, cache))
      );
      const loaded = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!loaded.length) {
        throw settled[0]?.reason || new Error('No more videos for this era.');
      }
      lists = loaded.map((r) => r.videos);
      // Blend in the hand-picked classics for this era; they cost no search quota.
      lists.push(searchDemoCatalog({ ...archiveOptions, limit: 100 }).videos);
      source = loaded[0].source;
      const nextUsed = [...used, ...queries];
      const hasMore = pickFeedQueries({ ...pickOptions, library: [], used: nextUsed }).length > 0;
      nextToken = hasMore ? `${MIX_TOKEN_PREFIX}${JSON.stringify(nextUsed)}` : null;
    } else {
      // Custom topics are a single search, paged by YouTube itself.
      const data = await fetchWorkerSearch({
        workerUrl,
        query: topic,
        ...era,
        shorts,
        continuation,
        maxResults: FULL_PAGE
      });
      lists = [data.videos || []];
      source = data.source;
      nextToken = data.continuation || null;
    }
  } catch (err) {
    if (continuation) throw err;
    const archive = searchArchive(archiveOptions);
    if (!archive.videos.length) throw err;
    return archive;
  }

  const videos = rankFeed(
    lists.map((list) => filterRelevantVideos(list, isMix ? '' : topic)),
    {
      profile: buildProfile(favorites, history),
      seen: loadSeenIds(),
      blocked: loadBlockedIds(),
      limit: isMix ? Math.max(cfg.PAGE_SIZE, 20) : FULL_PAGE,
      ...(isMix ? { perChannel: 2, perWord: topic === 'All' ? 3 : 6 } : { perChannel: 5 })
    }
  );
  recordSeenIds(videos.map((v) => v.id));
  return { source, videos, continuation: nextToken };
}

/** Runs a first-page search, reusing a recent identical one from this device when possible. */
async function cachedSearch(search, cache = loadSearchCache()) {
  const hit = cache.get(search);
  if (hit) return hit;
  const data = await fetchWorkerSearch({ ...search, continuation: '', maxResults: FULL_PAGE });
  const result = { source: data.source, videos: data.videos || [] };
  if (result.videos.length) saveSearchResult(search, result);
  return result;
}

/**
 * Searches videos with `after:YYYY-01-01 before:YYYY-12-31` filtering and optional Shorts mode.
 */
export async function searchVideos({
  query = '',
  startYear,
  endYear,
  shorts = false,
  continuation = ''
}) {
  const cfg = getAppConfig();
  const workerUrl = getEffectiveWorkerUrl();
  const bounds = buildDateBounds(startYear, endYear);
  const cleanQuery = stripDateFilters(query);

  if (!workerUrl) {
    const offset = continuation ? Number.parseInt(continuation, 10) || 0 : 0;
    return searchDemoCatalog({
      query: cleanQuery,
      topic: 'All',
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts,
      shuffle: false,
      offset,
      limit: cfg.PAGE_SIZE
    });
  }

  const archiveOptions = {
    query: cleanQuery,
    topic: 'All',
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts,
    limit: cfg.PAGE_SIZE
  };
  if (continuation.startsWith(ARCHIVE_TOKEN_PREFIX)) {
    return searchArchive(archiveOptions, continuation);
  }

  let data;
  try {
    data = await fetchWorkerSearch({
      workerUrl,
      query: cleanQuery,
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts,
      continuation,
      maxResults: cfg.PAGE_SIZE
    });
  } catch (err) {
    if (continuation) throw err;
    const archive = searchArchive(archiveOptions);
    if (!archive.videos.length) throw err;
    return archive;
  }

  if (Array.isArray(data.videos)) {
    const filtered = filterRelevantVideos(data.videos, cleanQuery);
    if (filtered.length > 0) {
      data.videos = filtered;
    }
  }
  return data;
}

async function fetchWorkerSearch({
  workerUrl,
  query,
  startYear,
  endYear,
  shorts,
  continuation,
  maxResults
}) {
  const url = new URL(`${workerUrl}/api/search`);
  if (query) url.searchParams.set('q', query);
  url.searchParams.set('startYear', String(startYear));
  url.searchParams.set('endYear', String(endYear));
  url.searchParams.set('shorts', shorts ? '1' : '0');
  url.searchParams.set('maxResults', String(maxResults || 12));
  if (continuation) {
    url.searchParams.set('continuation', continuation);
  }

  const res = await fetchWithTimeout(url.toString());
  if (!res.ok || !res.data) {
    throw new Error(res.data?.error || `Search request failed (${res.status})`);
  }
  return res.data;
}

/**
 * Fetches metadata for a single video by ID.
 * Checks Worker first if configured, then `knownVideo` (the card that was tapped),
 * Demo catalog, Favorites, and History snapshots.
 */
export async function fetchVideoById(videoId, knownVideo = null) {
  const workerUrl = getEffectiveWorkerUrl();

  if (workerUrl) {
    const url = new URL(`${workerUrl}/api/video`);
    url.searchParams.set('id', videoId);
    try {
      const { ok, data } = await fetchWithTimeout(url.toString());
      if (ok && data?.video) {
        return { source: data.source || 'worker', video: data.video };
      }
    } catch {
      // Metadata is optional: fall through so the video can still play.
    }
  }

  if (knownVideo && knownVideo.id === videoId) {
    return { source: 'local', video: knownVideo };
  }

  const demoMatch = getDemoVideoById(videoId);
  if (demoMatch) {
    return { source: 'demo', video: demoMatch };
  }

  const localMatch =
    loadFavorites().find((v) => v.id === videoId) || loadHistory().find((v) => v.id === videoId);
  if (localMatch) {
    return { source: 'local', video: localMatch };
  }

  // Allow watching any arbitrary valid 11-char YouTube ID even in Demo Mode
  return {
    source: 'direct',
    video: {
      id: videoId,
      title: `YouTube Video (${videoId})`,
      channelTitle: 'YouTube Archive',
      publishedAt: '',
      description:
        'Playing direct YouTube video ID. Configure a TubeCapsule Cloudflare Worker URL in Settings to load full live metadata.',
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSeconds: 0,
      durationText: '',
      viewCount: 0,
      embeddable: true,
      topic: 'All'
    }
  };
}

/**
 * Fetches related videos filtered strictly to the user's selected year range.
 */
export async function fetchRelatedVideos({ video, startYear, endYear, limit = 10 }) {
  const bounds = buildDateBounds(startYear, endYear);
  const workerUrl = getEffectiveWorkerUrl();

  const relatedFromArchive = () => {
    const primary = searchDemoCatalog({
      topic: video?.topic || 'All',
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shuffle: true,
      limit: limit + 4
    });

    let related = primary.videos.filter((v) => v.id !== video?.id);
    if (related.length < limit) {
      const broader = searchDemoCatalog({
        topic: 'All',
        startYear: bounds.startYear,
        endYear: bounds.endYear,
        shuffle: true,
        limit: limit + 8
      });
      const seen = new Set([video?.id, ...related.map((v) => v.id)]);
      for (const item of broader.videos) {
        if (!seen.has(item.id)) {
          related.push(item);
          seen.add(item.id);
        }
      }
    }
    return related.slice(0, limit);
  };

  if (!workerUrl) return relatedFromArchive();

  const era = { startYear: bounds.startYear, endYear: bounds.endYear };
  const cache = loadSearchCache();
  const pool = filterRelevantVideos(cache.pool(era), video?.title);
  const options = {
    pool,
    profile: buildProfile(loadFavorites(), loadHistory()),
    blocked: loadBlockedIds(),
    limit
  };

  // Skip the search when this device already holds plenty of close matches.
  const closeMatches = new Set(pool.filter((v) => v.id !== video?.id && similarity(video, v) >= 3).map((v) => v.id));
  let searchResults = [];
  if (closeMatches.size < limit) {
    try {
      const query = relatedQuery(video) || 'classic youtube';
      const result = await cachedSearch({ workerUrl, query, ...era, shorts: false }, cache);
      searchResults = filterRelevantVideos(result.videos, video?.title);
    } catch {
      // Fall through to whatever is cached, then to the built-in archive.
    }
  }

  const related = rankRelated(video, { ...options, searchResults });
  return related.length ? related : relatedFromArchive();
}
