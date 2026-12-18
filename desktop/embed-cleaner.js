/**
 * TubeCapsule Desktop Embed Cleaner
 *
 * Reuses the exact overlay-hiding CSS rules for YouTube embed iframes
 * (youtube.com/embed/* and youtube-nocookie.com/embed/*) while keeping
 * native playback and Skip Ad buttons completely untouched and clickable.
 */

'use strict';

const STYLE_ID = 'tubecapsule-embed-cleaner-css';

const EMBED_CLEANER_CSS = `
/* Hide forced top bar (video title, channel avatar, Watch Later, Share) */
.ytp-chrome-top,
.ytp-chrome-top-buttons,
.ytp-gradient-top,
.ytp-title,
.ytp-title-text,
.ytp-title-link,
.ytp-title-channel,
.ytp-title-channel-logo,
.ytp-title-channel-name,
.ytp-watch-later-button,
.ytp-share-button,
.ytp-copylink-button,
.ytp-show-cards-title,
button[aria-label*="Watch later" i],
button[aria-label*="Share" i],
button[title*="Watch later" i],
button[title*="Share" i] {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Hide forced "More videos" shelf when paused and endscreen recommendations */
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-scroll-min,
.ytp-endscreen-content,
.html5-endscreen {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Hide YouTube watermark, branding logo, info cards, and end-screen cards */
.ytp-watermark,
.ytp-youtube-button,
.branding-img-container,
.iv-branding,
.ytp-cards-teaser,
.ytp-ce-element,
.ytp-suggested-action {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Hide bottom "Watch on YouTube" / share / overflow pills in newer embed chrome */
.ytp-impression-link,
.ytp-impression-link-content,
.ytp-share-panel,
.ytp-overflow-button,
a.ytp-impression-link,
a[aria-label*="Watch on YouTube" i],
.html5-video-player a[href*="youtube.com/watch"] {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Hide YouTube's built-in bottom control chrome (TubeCapsule provides its own retro bar) */
.ytp-chrome-bottom,
.ytp-gradient-bottom {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const ALLOWED_EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com'
]);

/**
 * Checks whether a frame URL is a YouTube embed iframe.
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isYouTubeEmbedUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_EMBED_HOSTS.has(host) && parsed.pathname.startsWith('/embed/');
  } catch {
    return false;
  }
}

/**
 * Builds the JavaScript payload injected into YouTube embed subframes via
 * Electron's WebFrameMain.executeJavaScript.
 *
 * Injects the overlay-hiding stylesheet and notifies the parent TubeCapsule
 * window with TUBECAPSULE_CLEANER_ACTIVE so the retro player enters clean
 * native mode without blocking Skip Ad buttons.
 *
 * @returns {string}
 */
function buildFrameInjectionScript() {
  const styleIdJson = JSON.stringify(STYLE_ID);
  const cssJson = JSON.stringify(EMBED_CLEANER_CSS);

  return `(function () {
  var STYLE_ID = ${styleIdJson};
  var CSS_RULES = ${cssJson};

  function findPageNonce() {
    try {
      var el = document.querySelector('style[nonce], script[nonce]');
      return el ? (el.nonce || el.getAttribute('nonce') || '') : '';
    } catch (_) {
      return '';
    }
  }

  function injectAdoptedSheet() {
    try {
      if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in document) {
        if (!window.__tubecapsuleCleanerSheet) {
          var sheet = new CSSStyleSheet();
          sheet.replaceSync(CSS_RULES);
          window.__tubecapsuleCleanerSheet = sheet;
          document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
        }
      }
    } catch (_) {
      // ignore if adoptedStyleSheets is restricted
    }
  }

  function injectStyle() {
    injectAdoptedSheet();

    var existing = document.getElementById(STYLE_ID);
    if (existing) {
      if (existing.textContent !== CSS_RULES) {
        existing.textContent = CSS_RULES;
      }
      return;
    }
    var style = document.createElement('style');
    style.id = STYLE_ID;
    var nonce = findPageNonce();
    if (nonce) {
      style.setAttribute('nonce', nonce);
    }
    style.textContent = CSS_RULES;
    (document.head || document.documentElement).appendChild(style);
  }

  function notifyParent() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'TUBECAPSULE_CLEANER_ACTIVE', source: 'desktop' }, '*');
      }
    } catch (_) {
      // ignore cross-origin postMessage errors
    }
  }

  injectStyle();
  notifyParent();

  if (!window.__tubecapsuleCleanerObserver && typeof MutationObserver === 'function') {
    try {
      window.__tubecapsuleCleanerObserver = new MutationObserver(function () {
        if (!document.getElementById(STYLE_ID)) {
          injectStyle();
        }
      });
      window.__tubecapsuleCleanerObserver.observe(document.documentElement, {
        childList: true,
        subtree: true
      });
    } catch (_) {
      // ignore observer errors
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      injectStyle();
      notifyParent();
    }, { once: true });
  }

  window.addEventListener('load', function () {
    injectStyle();
    notifyParent();
  }, { once: true });

  return true;
})();`;
}

const ALLOWED_WATCH_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com'
]);

/**
 * Checks whether a URL is a YouTube watch page (used for the desktop fallback
 * webview when a video owner disables /embed/ playback with error 101/150).
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isYouTubeWatchUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_WATCH_HOSTS.has(host) && parsed.pathname === '/watch' && parsed.searchParams.has('v');
  } catch {
    return false;
  }
}

/**
 * CSS injected into the desktop fallback youtube.com/watch webview via
 * webContents.insertCSS. Hides all YouTube page chrome and stretches the
 * video player full-bleed inside TubeCapsule's 16:9 stage while keeping
 * Skip Ad buttons clickable.
 */
const WATCH_FALLBACK_CSS = `
html,
body {
  overflow: hidden !important;
  background: #000000 !important;
  margin: 0 !important;
  padding: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
}

#masthead-container,
ytd-masthead,
#secondary,
#below,
#comments,
#guide,
tp-yt-app-drawer,
ytd-mini-guide-renderer,
ytd-popup-container,
ytd-merch-shelf-renderer,
#chat-container,
#panels,
#related {
  display: none !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Clear transform/contain on ancestors so #movie_player can cleanly fill 100vw x 100vh */
ytd-app,
#content,
#page-manager,
ytd-watch-flexy,
#columns,
#primary,
#primary-inner,
#player,
#player-container-outer,
#player-container-inner,
#player-container,
#ytd-player,
#container.ytd-player {
  transform: none !important;
  contain: none !important;
  overflow: visible !important;
  background: transparent !important;
}

/* Single fixed full-bleed player container */
#movie_player,
.html5-video-player {
  position: fixed !important;
  inset: 0 !important;
  top: 0 !important;
  left: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  min-width: 100vw !important;
  min-height: 100vh !important;
  max-width: 100vw !important;
  max-height: 100vh !important;
  margin: 0 !important;
  padding: 0 !important;
  z-index: 2147483640 !important;
  background: #000000 !important;
}

.html5-video-container {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  background: transparent !important;
}

video.html5-main-video {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  min-width: 100% !important;
  min-height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  left: 0 !important;
  top: 0 !important;
  transform: none !important;
  object-fit: contain !important;
}

${EMBED_CLEANER_CSS}
`;

module.exports = {
  STYLE_ID,
  EMBED_CLEANER_CSS,
  WATCH_FALLBACK_CSS,
  ALLOWED_EMBED_HOSTS,
  ALLOWED_WATCH_HOSTS,
  isYouTubeEmbedUrl,
  isYouTubeWatchUrl,
  buildFrameInjectionScript
};
