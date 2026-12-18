/**
 * YouTube Data API v3 backend adapter for TubeCapsule Worker.
 */

import {
  SHORTS_MAX_SECONDS,
  buildDateBounds,
  formatDuration,
  parseIsoDurationToSeconds,
  stripDateFilters
} from './date-utils.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

function pickBestThumbnail(thumbnails, videoId) {
  return (
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  );
}

/**
 * Hydrates full video details (duration, views, description, embeddable) in a single batched call.
 *
 * @param {string[]} videoIds
 * @param {string} apiKey
 * @param {typeof fetch} [fetchImpl]
 */
async function fetchVideoDetailsBatch(videoIds, apiKey, fetchImpl = fetch) {
  if (!videoIds.length) return new Map();

  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set('part', 'snippet,contentDetails,statistics,status');
  url.searchParams.set('id', videoIds.join(','));
  url.searchParams.set('key', apiKey);

  const res = await fetchImpl(url.toString());
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`YouTube videos.list failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const map = new Map();
  for (const item of data.items || []) {
    const durationSeconds = parseIsoDurationToSeconds(item.contentDetails?.duration);
    map.set(item.id, {
      id: item.id,
      title: item.snippet?.title || 'Untitled Video',
      channelTitle: item.snippet?.channelTitle || 'Unknown Channel',
      channelId: item.snippet?.channelId || '',
      publishedAt: item.snippet?.publishedAt || '',
      description: item.snippet?.description || '',
      thumbnail: pickBestThumbnail(item.snippet?.thumbnails, item.id),
      durationSeconds,
      durationText: formatDuration(durationSeconds),
      viewCount: Number.parseInt(item.statistics?.viewCount || '0', 10) || 0,
      likeCount: Number.parseInt(item.statistics?.likeCount || '0', 10) || 0,
      embeddable: item.status?.embeddable !== false,
      tags: Array.isArray(item.snippet?.tags) ? item.snippet.tags.slice(0, 12) : []
    });
  }
  return map;
}

/**
 * Searches YouTube Data API v3 using `publishedAfter` / `publishedBefore` bounds.
 *
 * @param {object} options
 * @param {string} options.query
 * @param {number} options.startYear
 * @param {number} options.endYear
 * @param {boolean} options.shorts
 * @param {string} [options.continuation]
 * @param {number} [options.maxResults]
 * @param {string} options.apiKey
 * @param {typeof fetch} [options.fetchImpl]
 */
export async function searchYouTubeApi({
  query,
  startYear,
  endYear,
  shorts = false,
  continuation = '',
  maxResults = 16,
  apiKey,
  fetchImpl = fetch
}) {
  const bounds = buildDateBounds(startYear, endYear);
  const cleanQuery = stripDateFilters(query);

  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoEmbeddable', 'true');
  url.searchParams.set('safeSearch', 'moderate');
  url.searchParams.set('relevanceLanguage', 'en');
  url.searchParams.set('regionCode', 'US');
  url.searchParams.set('maxResults', String(Math.min(Math.max(maxResults, 1), 25)));
  url.searchParams.set('publishedAfter', bounds.publishedAfter);
  url.searchParams.set('publishedBefore', bounds.publishedBefore);
  url.searchParams.set('key', apiKey);

  if (cleanQuery) {
    url.searchParams.set('q', cleanQuery);
  }
  if (shorts) {
    url.searchParams.set('videoDuration', 'short');
  }
  if (continuation) {
    url.searchParams.set('pageToken', continuation);
  }

  const res = await fetchImpl(url.toString());
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`YouTube search.list failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawItems = (data.items || []).filter((item) => item.id?.videoId);
  const videoIds = rawItems.map((item) => item.id.videoId);
  const detailsMap = await fetchVideoDetailsBatch(videoIds, apiKey, fetchImpl);

  const videos = [];
  for (const item of rawItems) {
    const id = item.id.videoId;
    const detail = detailsMap.get(id);
    const merged = detail || {
      id,
      title: item.snippet?.title || 'Untitled Video',
      channelTitle: item.snippet?.channelTitle || 'Unknown Channel',
      channelId: item.snippet?.channelId || '',
      publishedAt: item.snippet?.publishedAt || '',
      description: item.snippet?.description || '',
      thumbnail: pickBestThumbnail(item.snippet?.thumbnails, id),
      durationSeconds: 0,
      durationText: '',
      viewCount: 0,
      likeCount: 0,
      embeddable: true,
      tags: []
    };

    if (shorts && merged.durationSeconds > 0 && merged.durationSeconds >= SHORTS_MAX_SECONDS) {
      continue;
    }

    videos.push(merged);
  }

  return {
    source: 'youtube_api',
    query: cleanQuery,
    dateFilter: bounds.dateFilterClause,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts: Boolean(shorts),
    continuation: data.nextPageToken || null,
    videos
  };
}

/**
 * Fetches full metadata for a single video via YouTube Data API v3.
 *
 * @param {object} options
 * @param {string} options.videoId
 * @param {string} options.apiKey
 * @param {typeof fetch} [options.fetchImpl]
 */
export async function getVideoYouTubeApi({ videoId, apiKey, fetchImpl = fetch }) {
  const detailsMap = await fetchVideoDetailsBatch([videoId], apiKey, fetchImpl);
  const video = detailsMap.get(videoId);
  if (!video) {
    return null;
  }
  return {
    source: 'youtube_api',
    video
  };
}
