/**
 * TubeCapsule unified API client.
 * Queries the Cloudflare Worker when WORKER_URL is configured;
 * automatically falls back to Demo Mode when no Worker URL is set.
 */

import { buildDateBounds, stripDateFilters } from './date-utils.js';
import { getDemoVideoById, searchDemoCatalog, shuffleArray } from './mock-data.js';
import { getAppConfig, getEffectiveWorkerUrl, loadFavorites, loadHistory } from './storage.js';

const TOPIC_QUERY_SEEDS = {
  All: ['highlights', 'classic', 'official', 'gameplay', 'music video', 'documentary', 'comedy'],
  Gaming: ['gameplay', 'walkthrough', 'gaming trailer', 'lets play', 'speedrun'],
  Music: ['official music video', 'live performance', 'album track', 'acoustic session'],
  Comedy: ['comedy sketch', 'funny classic', 'stand up', 'parody'],
  Tech: ['tech review', 'computer hardware', 'programming', 'gadget keynote'],
  Trailers: ['official trailer', 'teaser trailer', 'movie trailer', 'game trailer'],
  Documentaries: ['documentary', 'history documentary', 'science documentary', 'space']
};

function pickTopicQuery(topic, shuffleSeed = 0) {
  const key = Object.keys(TOPIC_QUERY_SEEDS).find(
    (k) => k.toLowerCase() === String(topic || '').toLowerCase()
  );
  if (!key) {
    return String(topic || 'classic').trim();
  }
  const seeds = TOPIC_QUERY_SEEDS[key];
  const idx = Math.abs(shuffleSeed) % seeds.length;
  return seeds[idx];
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

  const query = pickTopicQuery(topic, shuffleSeed);
  const data = await fetchWorkerSearch({
    workerUrl,
    query,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts,
    continuation,
    maxResults: cfg.PAGE_SIZE
  });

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

  return fetchWorkerSearch({
    workerUrl,
    query: cleanQuery,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts,
    continuation,
    maxResults: cfg.PAGE_SIZE
  });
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

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Search request failed (${res.status})`);
  }

  return res.json();
}

/**
 * Fetches metadata for a single video by ID.
 * Checks Worker first if configured, then Demo catalog, Favorites, and History snapshots.
 */
export async function fetchVideoById(videoId) {
  const workerUrl = getEffectiveWorkerUrl();

  if (workerUrl) {
    const url = new URL(`${workerUrl}/api/video`);
    url.searchParams.set('id', videoId);
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.video) {
        return { source: data.source || 'worker', video: data.video };
      }
    }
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

  if (!workerUrl) {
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
  }

  // Extract concise keywords from the video title for related search in the same era
  const titleKeywords = stripDateFilters(video?.title || '')
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 4)
    .join(' ');

  const data = await fetchWorkerSearch({
    workerUrl,
    query: titleKeywords || 'classic',
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts: false,
    continuation: '',
    maxResults: limit + 2
  });

  return (data.videos || []).filter((v) => v.id !== video?.id).slice(0, limit);
}
