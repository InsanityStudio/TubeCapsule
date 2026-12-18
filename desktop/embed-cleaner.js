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

module.exports = {
  STYLE_ID,
  EMBED_CLEANER_CSS,
  ALLOWED_EMBED_HOSTS,
  isYouTubeEmbedUrl,
  buildFrameInjectionScript
};
