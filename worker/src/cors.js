/**
 * Strict CORS allowlist helper for TubeCapsule Cloudflare Worker.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
];

/**
 * Parses comma-separated ALLOWED_ORIGINS into a normalized Set.
 *
 * @param {string|undefined} allowedOriginsEnv
 * @returns {Set<string>}
 */
export function parseAllowedOrigins(allowedOriginsEnv) {
  const source =
    typeof allowedOriginsEnv === 'string' && allowedOriginsEnv.trim().length > 0
      ? allowedOriginsEnv.split(',')
      : DEFAULT_ALLOWED_ORIGINS;

  const normalized = new Set();
  for (const item of source) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (trimmed) {
      normalized.add(trimmed);
    }
  }
  return normalized;
}

/**
 * Checks whether a request Origin header is explicitly allowed.
 * Requests without an Origin header (e.g. curl, server health checks) are permitted.
 *
 * @param {string|null} origin
 * @param {string|undefined} allowedOriginsEnv
 * @returns {{ allowed: boolean, allowOriginHeader: string|null }}
 */
export function evaluateCorsOrigin(origin, allowedOriginsEnv) {
  if (!origin) {
    return { allowed: true, allowOriginHeader: null };
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  const allowlist = parseAllowedOrigins(allowedOriginsEnv);

  if (allowlist.has(normalizedOrigin)) {
    return { allowed: true, allowOriginHeader: normalizedOrigin };
  }

  return { allowed: false, allowOriginHeader: null };
}

/**
 * Builds CORS response headers for an allowed origin.
 *
 * @param {string|null} allowOriginHeader
 * @returns {Record<string, string>}
 */
export function buildCorsHeaders(allowOriginHeader) {
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400'
  };

  if (allowOriginHeader) {
    headers['Access-Control-Allow-Origin'] = allowOriginHeader;
  }

  return headers;
}

/**
 * Applies CORS headers onto a cloned Response so cached responses can be served
 * safely to multiple distinct allowed origins without header poisoning.
 *
 * @param {Response} response
 * @param {string|null} allowOriginHeader
 * @param {string} [cacheStatus]
 * @returns {Response}
 */
export function withCors(response, allowOriginHeader, cacheStatus) {
  const nextHeaders = new Headers(response.headers);
  const corsHeaders = buildCorsHeaders(allowOriginHeader);
  for (const [key, value] of Object.entries(corsHeaders)) {
    nextHeaders.set(key, value);
  }
  if (cacheStatus) {
    nextHeaders.set('X-TubeCapsule-Cache', cacheStatus);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: nextHeaders
  });
}
