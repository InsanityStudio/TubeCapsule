/**
 * TubeCapsule Cloudflare Worker
 * Proxies and caches YouTube search & video metadata requests with strict CORS allowlisting.
 *
 * Endpoints:
 *   GET /api/search?q=<query>&startYear=YYYY&endYear=YYYY&shorts=0|1&continuation=<token>
 *   GET /api/video?id=<videoId>
 *   GET /api/health
 */

import { buildCorsHeaders, evaluateCorsOrigin, withCors } from './cors.js';
import { buildDateBounds, isValidVideoId } from './date-utils.js';
import { getVideoInnerTube, searchInnerTube } from './innertube.js';
import { getVideoYouTubeApi, searchYouTubeApi } from './youtube-api.js';

const WORKER_VERSION = '1.0.0';

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

function parseTtl(raw, fallback) {
  const n = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function resolveApiMode(env) {
  const configured = String(env?.API_MODE || 'auto').toLowerCase().trim();
  const hasKey = Boolean(env?.YOUTUBE_API_KEY && String(env.YOUTUBE_API_KEY).trim().length > 0);

  if (configured === 'youtube_api') {
    return { mode: 'youtube_api', hasKey };
  }
  if (configured === 'innertube') {
    return { mode: 'innertube', hasKey };
  }
  return { mode: hasKey ? 'youtube_api' : 'innertube', hasKey };
}

function getEdgeCache() {
  if (typeof caches !== 'undefined' && caches && caches.default) {
    return caches.default;
  }
  return null;
}

function buildNormalizedCacheKey(requestUrl, canonicalParams) {
  const url = new URL(requestUrl.origin + requestUrl.pathname);
  const keys = Object.keys(canonicalParams).sort();
  for (const key of keys) {
    const val = canonicalParams[key];
    if (val !== undefined && val !== null && val !== '') {
      url.searchParams.set(key, String(val));
    }
  }
  return new Request(url.toString(), { method: 'GET' });
}

async function handleHealth(env) {
  const { mode, hasKey } = resolveApiMode(env);
  return jsonResponse(
    {
      status: 'ok',
      service: 'tubecapsule-worker',
      version: WORKER_VERSION,
      mode,
      apiKeyConfigured: hasKey,
      timestamp: new Date().toISOString()
    },
    200,
    { 'Cache-Control': 'no-store' }
  );
}

async function handleSearch(request, url, env, ctx, fetchImpl = fetch) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
  const rawStart = url.searchParams.get('startYear');
  const rawEnd = url.searchParams.get('endYear');
  const shorts = url.searchParams.get('shorts') === '1' || url.searchParams.get('shorts') === 'true';
  const continuation = (url.searchParams.get('continuation') || '').trim();
  const maxResults = Math.min(
    Math.max(Number.parseInt(url.searchParams.get('maxResults') || '16', 10) || 16, 1),
    25
  );

  const bounds = buildDateBounds(rawStart, rawEnd);
  const { mode, hasKey } = resolveApiMode(env);
  const cacheTtl = parseTtl(env?.CACHE_TTL_SEARCH, 900);

  const cache = getEdgeCache();
  const cacheKey = buildNormalizedCacheKey(url, {
    q: q.toLowerCase(),
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts: shorts ? '1' : '0',
    continuation,
    maxResults,
    mode
  });

  if (cache && cacheTtl > 0) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return { response: cached, cacheStatus: 'HIT' };
    }
  }

  let data;
  if (mode === 'youtube_api') {
    if (!hasKey) {
      return {
        response: jsonResponse(
          {
            error: 'YOUTUBE_API_KEY is not configured while API_MODE is set to youtube_api.'
          },
          503,
          { 'Cache-Control': 'no-store' }
        ),
        cacheStatus: 'BYPASS'
      };
    }

    try {
      data = await searchYouTubeApi({
        query: q,
        startYear: bounds.startYear,
        endYear: bounds.endYear,
        shorts,
        continuation,
        maxResults,
        apiKey: env.YOUTUBE_API_KEY,
        fetchImpl
      });
    } catch (err) {
      // In auto mode, gracefully fall back to InnerTube if Data API quota is exceeded or fails
      if (String(env?.API_MODE || 'auto').toLowerCase() === 'auto') {
        data = await searchInnerTube({
          query: q,
          startYear: bounds.startYear,
          endYear: bounds.endYear,
          shorts,
          continuation,
          fetchImpl
        });
        data.fallbackFrom = 'youtube_api';
      } else {
        throw err;
      }
    }
  } else {
    data = await searchInnerTube({
      query: q,
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      shorts,
      continuation,
      fetchImpl
    });
  }

  const cacheControl =
    cacheTtl > 0 ? `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}` : 'no-store';
  const response = jsonResponse(data, 200, { 'Cache-Control': cacheControl });

  if (cache && cacheTtl > 0) {
    const toStore = response.clone();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(cache.put(cacheKey, toStore));
    } else {
      await cache.put(cacheKey, toStore);
    }
  }

  return { response, cacheStatus: cache ? 'MISS' : 'BYPASS' };
}

async function handleVideo(request, url, env, ctx, fetchImpl = fetch) {
  const videoId = (url.searchParams.get('id') || '').trim();
  if (!isValidVideoId(videoId)) {
    return {
      response: jsonResponse(
        { error: 'Invalid or missing YouTube video id (expected 11 characters).' },
        400,
        { 'Cache-Control': 'no-store' }
      ),
      cacheStatus: 'BYPASS'
    };
  }

  const { mode, hasKey } = resolveApiMode(env);
  const cacheTtl = parseTtl(env?.CACHE_TTL_VIDEO, 3600);
  const cache = getEdgeCache();
  const cacheKey = buildNormalizedCacheKey(url, { id: videoId, mode });

  if (cache && cacheTtl > 0) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return { response: cached, cacheStatus: 'HIT' };
    }
  }

  let data = null;
  if (mode === 'youtube_api') {
    if (!hasKey) {
      return {
        response: jsonResponse(
          {
            error: 'YOUTUBE_API_KEY is not configured while API_MODE is set to youtube_api.'
          },
          503,
          { 'Cache-Control': 'no-store' }
        ),
        cacheStatus: 'BYPASS'
      };
    }

    try {
      data = await getVideoYouTubeApi({ videoId, apiKey: env.YOUTUBE_API_KEY, fetchImpl });
    } catch (err) {
      if (String(env?.API_MODE || 'auto').toLowerCase() === 'auto') {
        data = await getVideoInnerTube({ videoId, fetchImpl });
        if (data) data.fallbackFrom = 'youtube_api';
      } else {
        throw err;
      }
    }
  } else {
    data = await getVideoInnerTube({ videoId, fetchImpl });
  }

  if (!data) {
    return {
      response: jsonResponse({ error: 'Video not found.' }, 404, { 'Cache-Control': 'no-store' }),
      cacheStatus: 'BYPASS'
    };
  }

  const cacheControl =
    cacheTtl > 0 ? `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}` : 'no-store';
  const response = jsonResponse(data, 200, { 'Cache-Control': cacheControl });

  if (cache && cacheTtl > 0) {
    const toStore = response.clone();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(cache.put(cacheKey, toStore));
    } else {
      await cache.put(cacheKey, toStore);
    }
  }

  return { response, cacheStatus: cache ? 'MISS' : 'BYPASS' };
}

/**
 * Factory for creating the Worker fetch handler (also allows injecting fetch in unit tests).
 */
export function createWorkerHandler({ fetchImpl = fetch } = {}) {
  return {
    async fetch(request, env = {}, ctx = null) {
      const origin = request.headers.get('Origin');
      const { allowed, allowOriginHeader } = evaluateCorsOrigin(origin, env?.ALLOWED_ORIGINS);

      if (request.method === 'OPTIONS') {
        if (!allowed) {
          return jsonResponse({ error: 'Origin not allowed by CORS policy.' }, 403, {
            Vary: 'Origin'
          });
        }
        return new Response(null, {
          status: 204,
          headers: buildCorsHeaders(allowOriginHeader)
        });
      }

      if (!allowed) {
        return jsonResponse({ error: 'Origin not allowed by CORS policy.' }, 403, {
          Vary: 'Origin'
        });
      }

      if (request.method !== 'GET') {
        return withCors(
          jsonResponse({ error: 'Method not allowed. Only GET is supported.' }, 405, {
            Allow: 'GET, OPTIONS'
          }),
          allowOriginHeader
        );
      }

      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, '') || '/';

      try {
        if (path === '/api/health') {
          const resp = await handleHealth(env);
          return withCors(resp, allowOriginHeader, 'BYPASS');
        }

        if (path === '/api/search') {
          const { response, cacheStatus } = await handleSearch(request, url, env, ctx, fetchImpl);
          return withCors(response, allowOriginHeader, cacheStatus);
        }

        if (path === '/api/video') {
          const { response, cacheStatus } = await handleVideo(request, url, env, ctx, fetchImpl);
          return withCors(response, allowOriginHeader, cacheStatus);
        }

        return withCors(
          jsonResponse(
            {
              error: 'Not found.',
              endpoints: ['/api/health', '/api/search', '/api/video']
            },
            404
          ),
          allowOriginHeader
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unexpected upstream error';
        return withCors(
          jsonResponse({ error: 'Upstream YouTube request failed.', details: message }, 502, {
            'Cache-Control': 'no-store'
          }),
          allowOriginHeader,
          'BYPASS'
        );
      }
    }
  };
}

export default createWorkerHandler();
