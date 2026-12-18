/**
 * Hash-based router designed for GitHub Pages subpath hosting (zero 404s).
 *
 * Supported routes:
 *   #/                     -> { name: 'home' }
 *   #/search?q=...&shorts= -> { name: 'search', query, shorts }
 *   #/watch/<videoId>      -> { name: 'watch', videoId }
 *   #/watch?v=<videoId>    -> { name: 'watch', videoId }
 *   #/favorites            -> { name: 'favorites' }
 *   #/history              -> { name: 'history' }
 *
 * Also supports direct query parameter fallback (?v=<videoId>) on initial load.
 */

import { isValidVideoId } from './date-utils.js';

export function parseRoute(hashString = '', searchString = '') {
  const rawHash = String(hashString || '').replace(/^#/, '');

  // Support fallback `?v=<id>` when arriving without a hash (e.g. /TubeCapsule/?v=jNQXAC9IVRw)
  if (!rawHash && searchString) {
    const pageParams = new URLSearchParams(searchString);
    const vParam = pageParams.get('v');
    if (isValidVideoId(vParam)) {
      return { name: 'watch', videoId: vParam };
    }
  }

  const normalized = rawHash.startsWith('/') ? rawHash : `/${rawHash}`;
  const [pathPart, queryPart = ''] = normalized.split('?');
  const params = new URLSearchParams(queryPart);

  // #/watch/<id> or #/watch?v=<id>
  const watchMatch = pathPart.match(/^\/watch(?:\/([^/]+))?\/?$/i);
  if (watchMatch) {
    const candidate = watchMatch[1] ? decodeURIComponent(watchMatch[1]) : params.get('v') || '';
    if (isValidVideoId(candidate)) {
      return { name: 'watch', videoId: candidate };
    }
    return { name: 'watch', videoId: candidate, invalid: true };
  }

  // #/search?q=...&shorts=1
  if (/^\/search\/?$/i.test(pathPart)) {
    return {
      name: 'search',
      query: (params.get('q') || '').trim(),
      shorts: params.get('shorts') === '1' || params.get('shorts') === 'true'
    };
  }

  if (/^\/favorites\/?$/i.test(pathPart)) {
    return { name: 'favorites' };
  }

  if (/^\/history\/?$/i.test(pathPart)) {
    return { name: 'history' };
  }

  return { name: 'home' };
}

export function buildHomeHash() {
  return '#/';
}

export function buildWatchHash(videoId) {
  return `#/watch/${encodeURIComponent(videoId)}`;
}

export function buildSearchHash(query, shorts = false) {
  const params = new URLSearchParams();
  if (query && query.trim()) params.set('q', query.trim());
  if (shorts) params.set('shorts', '1');
  const qs = params.toString();
  return qs ? `#/search?${qs}` : '#/search';
}

export function buildFavoritesHash() {
  return '#/favorites';
}

export function buildHistoryHash() {
  return '#/history';
}

export function navigateTo(hash) {
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  window.location.hash = hash;
}
