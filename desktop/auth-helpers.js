/**
 * YouTube Premium / Google account session helpers for TubeCapsule Desktop.
 */

'use strict';

const SESSION_PARTITION = 'persist:tubecapsule';

const YOUTUBE_SIGNIN_URL =
  'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=' +
  encodeURIComponent(
    'https://www.youtube.com/signin?action_handle_signin=true&app=desktop&next=https%3A%2F%2Fwww.youtube.com%2F'
  );

// Authenticated Google/YouTube session cookies (not set for logged-out visitors)
const AUTH_COOKIE_NAMES = new Set([
  'SAPISID',
  '__Secure-3PAPISID',
  '__Secure-3PSID',
  '__Secure-1PSID',
  'SID'
]);

const AUTH_DOMAIN_SUFFIXES = [
  'youtube.com',
  'google.com',
  'googleapis.com',
  'gstatic.com'
];

/**
 * Checks whether a list of Electron cookies indicates an active signed-in
 * YouTube / Google session.
 *
 * @param {Array<{ name?: string, value?: string, expirationDate?: number }>} cookies
 * @param {number} [nowEpochSeconds]
 * @returns {boolean}
 */
function hasYouTubeAuthCookies(cookies, nowEpochSeconds = Date.now() / 1000) {
  if (!Array.isArray(cookies) || cookies.length === 0) return false;

  return cookies.some((cookie) => {
    if (!cookie || !AUTH_COOKIE_NAMES.has(cookie.name)) return false;
    if (typeof cookie.value !== 'string' || cookie.value.trim().length < 6) return false;
    if (typeof cookie.expirationDate === 'number' && cookie.expirationDate < nowEpochSeconds) {
      return false;
    }
    return true;
  });
}

/**
 * Checks whether a cookie domain belongs to Google or YouTube auth domains
 * so Sign Out clears only Google/YouTube cookies and preserves TubeCapsule's
 * localStorage (Favorites, Watch History, Skin, Year Range).
 *
 * @param {string} domain
 * @returns {boolean}
 */
function isGoogleOrYouTubeAuthDomain(domain) {
  if (typeof domain !== 'string' || !domain) return false;
  const cleaned = domain.toLowerCase().replace(/^\./, '');
  return AUTH_DOMAIN_SUFFIXES.some(
    (suffix) => cleaned === suffix || cleaned.endsWith('.' + suffix)
  );
}

/**
 * Checks whether the login window has landed back on YouTube after sign-in.
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isPostSignInYouTubeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'www.youtube.com' && host !== 'youtube.com' && host !== 'm.youtube.com') {
      return false;
    }
    const lowerPath = parsed.pathname.toLowerCase();
    if (lowerPath.startsWith('/signin') || lowerPath.startsWith('/logout')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds a clean standard Chrome User-Agent (without "Electron/") so Google
 * Sign-In does not block authentication inside the dedicated login window.
 *
 * @param {string} [platform]
 * @param {string} [chromeVersion]
 * @returns {string}
 */
function buildCleanChromeUserAgent(
  platform = process.platform,
  chromeVersion = process.versions.chrome || '132.0.0.0'
) {
  if (platform === 'darwin') {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
  }
  if (platform === 'linux') {
    return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
  }
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
}

/**
 * Builds a clean Firefox User-Agent specifically for the dedicated Google
 * Sign-In window. Google rejects Chromium-based embedded browsers (Electron)
 * that claim to be Chrome without Google Chrome's proprietary Client Hints,
 * whereas a standard Firefox UA (with Sec-CH-UA headers stripped) signs in
 * cleanly.
 *
 * @param {string} [platform]
 * @returns {string}
 */
function buildSignInUserAgent(platform = process.platform) {
  if (platform === 'darwin') {
    return 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0';
  }
  if (platform === 'linux') {
    return 'Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0';
  }
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0';
}

module.exports = {
  SESSION_PARTITION,
  YOUTUBE_SIGNIN_URL,
  AUTH_COOKIE_NAMES,
  hasYouTubeAuthCookies,
  isGoogleOrYouTubeAuthDomain,
  isPostSignInYouTubeUrl,
  buildCleanChromeUserAgent,
  buildSignInUserAgent
};
