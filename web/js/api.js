/**
 * TubeCapsule unified API client.
 * Queries the Cloudflare Worker when WORKER_URL is configured;
 * automatically falls back to Demo Mode when no Worker URL is set.
 */

import { buildDateBounds, stripDateFilters } from './date-utils.js';
import { getDemoVideoById, searchDemoCatalog, shuffleArray } from './mock-data.js';
import { getAppConfig, getEffectiveWorkerUrl, loadFavorites, loadHistory } from './storage.js';

const TOPIC_QUERY_SEEDS = {
  All: [
    'pc gaming gameplay review',
    'retro video game walkthrough',
    'indie rock live performance',
    'stand up comedy special',
    'computer hardware review',
    'science history documentary',
    'movie trailer hd',
    'classic youtube viral funny',
    'speedrun commentary',
    'electronic music mix',
    'tech keynote unboxing',
    'animation short film'
  ],
  Gaming: [
    'gameplay commentary',
    'video game walkthrough',
    'game review ign',
    'lets play episode',
    'speedrun commentary',
    'pc gaming montage'
  ],
  Music: [
    'rock music video',
    'live concert performance',
    'acoustic studio session',
    'electronic music album',
    'hip hop classic track',
    'indie band live'
  ],
  Comedy: [
    'comedy sketch show',
    'stand up comedy special',
    'funny parody video',
    'improv comedy skit',
    'late night comedy monologue'
  ],
  Tech: [
    'tech product review',
    'pc hardware build',
    'programming tutorial',
    'smartphone unboxing review',
    'retro computer tech'
  ],
  Trailers: [
    'hollywood movie trailer',
    'video game official trailer',
    'sci fi teaser trailer',
    'animated film trailer',
    'e3 game trailer'
  ],
  Documentaries: [
    'science documentary full',
    'history documentary full',
    'space astronomy documentary',
    'nature wildlife documentary',
    'technology documentary'
  ]
};

// Non-Latin scripts (Devanagari/Hindi, Bengali, Punjabi, Gujarati, Tamil, Telugu,
// Kannada, Malayalam, Arabic, Cyrillic, Thai, CJK, Hangul) filtered out unless
// the user explicitly searches in a non-Latin script.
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

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'official',
  'video',
  'youtube',
  'archive',
  'part',
  'full',
  'live',
  'watch',
  'episode',
  'music'
]);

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

function extractSeedFromPersonalLibrary(favorites, history, shuffleSeed) {
  const pool = [...(Array.isArray(favorites) ? favorites : []), ...(Array.isArray(history) ? history : [])]
    .filter((v) => v && v.title && !String(v.title).startsWith('YouTube Video ('))
    .filter((v) => isRelevantFeedVideo(v));

  if (!pool.length) return '';

  const picked = pool[Math.abs(shuffleSeed) % pool.length];
  const words = stripDateFilters(picked.title)
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
    .slice(0, 3);

  return words.join(' ');
}

function pickTopicQuery(topic, shuffleSeed = 0) {
  const key = Object.keys(TOPIC_QUERY_SEEDS).find(
    (k) => k.toLowerCase() === String(topic || '').toLowerCase()
  );

  // On the "All" homepage feed, personalize half the shuffles using keywords from
  // the user's own Favorites & Watch History so the feed adapts to their taste.
  if (key === 'All' && Math.abs(shuffleSeed) % 2 === 1) {
    const personalSeed = extractSeedFromPersonalLibrary(loadFavorites(), loadHistory(), shuffleSeed);
    if (personalSeed) {
      return personalSeed;
    }
  }

  if (!key) {
    return String(topic || 'classic').trim();
  }
  const seeds = TOPIC_QUERY_SEEDS[key];
  const idx = Math.abs(shuffleSeed) % seeds.length;
  return seeds[idx];
}

const REQUEST_TIMEOUT_MS = 10000;
const ARCHIVE_TOKEN_PREFIX = 'archive:';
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
  shuffle = true,
  shuffleSeed = 0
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

  const query = pickTopicQuery(topic, shuffleSeed);
  let data;
  try {
    data = await fetchWorkerSearch({
      workerUrl,
      query,
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts,
      continuation,
      maxResults: Math.max(cfg.PAGE_SIZE || 12, 20)
    });
  } catch (err) {
    if (continuation) throw err;
    const archive = searchArchive(archiveOptions);
    if (!archive.videos.length) throw err;
    return archive;
  }

  if (Array.isArray(data.videos)) {
    const filtered = filterRelevantVideos(data.videos, topic === 'All' ? '' : topic);
    data.videos = filtered.length > 0 ? filtered : data.videos;
  }

  if (shuffle && !continuation && Array.isArray(data.videos)) {
    data.videos = shuffleArray(data.videos);
  }
  return data;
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

  // Extract concise keywords from the video title for related search in the same era
  const titleKeywords = stripDateFilters(video?.title || '')
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 4)
    .join(' ');

  let data;
  try {
    data = await fetchWorkerSearch({
      workerUrl,
      query: titleKeywords || 'retro gaming',
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts: false,
      continuation: '',
      maxResults: Math.max(limit + 6, 16)
    });
  } catch {
    return relatedFromArchive();
  }

  const relevant = filterRelevantVideos(data.videos || [], titleKeywords);
  const pool = relevant.length > 0 ? relevant : data.videos || [];
  return pool.filter((v) => v.id !== video?.id).slice(0, limit);
}
