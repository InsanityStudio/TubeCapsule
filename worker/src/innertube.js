/**
 * YouTube InnerTube (youtubei/v1) fallback backend adapter for TubeCapsule Worker.
 * Uses `after:YYYY-01-01 before:YYYY-12-31` search query filtering.
 */

import {
  SHORTS_MAX_SECONDS,
  buildDateBounds,
  buildFilteredQuery,
  formatDuration,
  parseClockDurationToSeconds,
  parseViewCount,
  stripDateFilters
} from './date-utils.js';

const INNERTUBE_BASE = 'https://www.youtube.com/youtubei/v1';

// Standard InnerTube web client context
const WEB_CLIENT_CONTEXT = {
  client: {
    clientName: 'WEB',
    clientVersion: '2.20250101.00.00',
    hl: 'en',
    gl: 'US'
  }
};

// Base64 protobuf filter for YouTube search: video type + duration < 4 minutes (EgIYAQ%3D%3D -> EgIYAQ==)
const INNERTUBE_SHORTS_PARAMS = 'EgIYAQ%3D%3D';
// Base64 protobuf filter for YouTube search: videos only (EgIQAQ%3D%3D)
const INNERTUBE_VIDEO_ONLY_PARAMS = 'EgIQAQ%3D%3D';

function readText(runsOrSimple) {
  if (!runsOrSimple) return '';
  if (typeof runsOrSimple.simpleText === 'string') return runsOrSimple.simpleText;
  if (Array.isArray(runsOrSimple.runs)) {
    return runsOrSimple.runs.map((r) => r.text || '').join('');
  }
  return '';
}

function estimatePublishedAtFromRelativeText(relativeText, fallbackYear) {
  const now = new Date();
  const match = String(relativeText || '').match(/(\d+)\s+(year|month|week|day|hour|minute)/i);
  if (match) {
    const amount = Number.parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    const dt = new Date(now.getTime());
    if (unit === 'year') dt.setUTCFullYear(dt.getUTCFullYear() - amount);
    else if (unit === 'month') dt.setUTCMonth(dt.getUTCMonth() - amount);
    else if (unit === 'week') dt.setUTCDate(dt.getUTCDate() - amount * 7);
    else if (unit === 'day') dt.setUTCDate(dt.getUTCDate() - amount);
    else if (unit === 'hour') dt.setUTCHours(dt.getUTCHours() - amount);
    else if (unit === 'minute') dt.setUTCMinutes(dt.getUTCMinutes() - amount);
    return dt.toISOString();
  }
  return `${fallbackYear}-06-15T12:00:00Z`;
}

function extractVideoFromRenderer(renderer, fallbackYear) {
  const id = renderer?.videoId;
  if (!id) return null;

  const title = readText(renderer.title) || 'Untitled Video';
  const channelTitle =
    readText(renderer.ownerText) ||
    readText(renderer.longBylineText) ||
    readText(renderer.shortBylineText) ||
    'Unknown Channel';

  const durationText = readText(renderer.lengthText);
  const durationSeconds = parseClockDurationToSeconds(durationText);
  const viewText = readText(renderer.viewCountText) || readText(renderer.shortViewCountText);
  const publishedTimeText = readText(renderer.publishedTimeText);
  const thumbs = renderer.thumbnail?.thumbnails || [];
  const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  return {
    id,
    title,
    channelTitle,
    channelId:
      renderer.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
    publishedAt: estimatePublishedAtFromRelativeText(publishedTimeText, fallbackYear),
    publishedTimeText,
    description: readText(renderer.detailedMetadataSnippets?.[0]?.snippetText) || '',
    thumbnail: bestThumb,
    durationSeconds,
    durationText: durationText || formatDuration(durationSeconds),
    viewCount: parseViewCount(viewText),
    likeCount: 0,
    embeddable: true,
    tags: []
  };
}

function collectInnerTubeSearchResults(payload, fallbackYear) {
  const videos = [];
  let continuation = null;

  const sections =
    payload?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents ||
    payload?.onResponseReceivedCommands?.[0]?.appendContinuationItemsAction?.continuationItems ||
    [];

  for (const section of sections) {
    if (section?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
      continuation =
        section.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
    }

    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      if (item?.videoRenderer) {
        const parsed = extractVideoFromRenderer(item.videoRenderer, fallbackYear);
        if (parsed) videos.push(parsed);
      }
      if (item?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
        continuation =
          item.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
      }
    }
  }

  return { videos, continuation };
}

/**
 * Searches YouTube via InnerTube `youtubei/v1/search`.
 */
export async function searchInnerTube({
  query,
  startYear,
  endYear,
  shorts = false,
  continuation = '',
  fetchImpl = fetch
}) {
  const bounds = buildDateBounds(startYear, endYear);
  const cleanQuery = stripDateFilters(query);
  const fullQuery = buildFilteredQuery(cleanQuery || 'video', bounds.startYear, bounds.endYear);

  const body = continuation
    ? {
        context: WEB_CLIENT_CONTEXT,
        continuation
      }
    : {
        context: WEB_CLIENT_CONTEXT,
        query: fullQuery,
        params: decodeURIComponent(shorts ? INNERTUBE_SHORTS_PARAMS : INNERTUBE_VIDEO_ONLY_PARAMS)
      };

  const res = await fetchImpl(`${INNERTUBE_BASE}/search?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': 'Mozilla/5.0 (compatible; TubeCapsule/1.0)'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`InnerTube search failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const payload = await res.json();
  const midpointYear = Math.floor((bounds.startYear + bounds.endYear) / 2);
  const extracted = collectInnerTubeSearchResults(payload, midpointYear);

  const filteredVideos = shorts
    ? extracted.videos.filter(
        (v) => v.durationSeconds === 0 || v.durationSeconds < SHORTS_MAX_SECONDS
      )
    : extracted.videos;

  return {
    source: 'innertube',
    query: cleanQuery,
    dateFilter: bounds.dateFilterClause,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts: Boolean(shorts),
    continuation: extracted.continuation,
    videos: filteredVideos
  };
}

/**
 * Fetches video metadata via InnerTube `youtubei/v1/player`.
 */
export async function getVideoInnerTube({ videoId, fetchImpl = fetch }) {
  const res = await fetchImpl(`${INNERTUBE_BASE}/player?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': 'Mozilla/5.0 (compatible; TubeCapsule/1.0)'
    },
    body: JSON.stringify({
      context: WEB_CLIENT_CONTEXT,
      videoId
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`InnerTube player failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const details = data?.videoDetails;
  if (!details?.videoId) {
    return null;
  }

  const micro = data?.microformat?.playerMicroformatRenderer || {};
  const durationSeconds = Number.parseInt(details.lengthSeconds || '0', 10) || 0;
  const thumbs = details.thumbnail?.thumbnails || [];
  const bestThumb =
    thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${details.videoId}/hqdefault.jpg`;

  // InnerTube often returns playabilityStatus.status = "LOGIN_REQUIRED" to datacenter IPs
  // even for normal public embeddable videos. Only treat a video as non-embeddable when
  // playableInEmbed is explicitly false.
  const embeddable = data?.playabilityStatus?.playableInEmbed !== false;

  return {
    source: 'innertube',
    video: {
      id: details.videoId,
      title: details.title || 'Untitled Video',
      channelTitle: details.author || micro.ownerChannelName || 'Unknown Channel',
      channelId: details.channelId || '',
      publishedAt: micro.publishDate || micro.uploadDate || '',
      description: details.shortDescription || '',
      thumbnail: bestThumb,
      durationSeconds,
      durationText: formatDuration(durationSeconds),
      viewCount: Number.parseInt(details.viewCount || '0', 10) || 0,
      likeCount: 0,
      embeddable,
      tags: Array.isArray(details.keywords) ? details.keywords.slice(0, 12) : []
    }
  };
}
