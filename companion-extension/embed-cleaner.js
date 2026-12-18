/**
 * TubeCapsule Embed Cleaner — Companion Content Script
 *
 * Runs inside YouTube embed iframes ONLY when embedded by TubeCapsule
 * (insanitystudio.github.io or localhost/127.0.0.1 for local dev).
 *
 * Hides forced YouTube embed overlays (top title bar, Share/Watch Later pills,
 * "More videos" pause shelf, watermark, info cards) while leaving playback and
 * Skip Ad buttons completely untouched and clickable.
 */
(function () {
  if (window.top === window) return;

  function isTubeCapsuleParent() {
    const allowedHosts = ['insanitystudio.github.io', 'localhost', '127.0.0.1'];
    const sources = [];

    if (document.referrer) {
      sources.push(document.referrer);
    }
    try {
      const originParam = new URLSearchParams(window.location.search).get('origin');
      if (originParam) sources.push(originParam);
    } catch {
      // ignore
    }

    for (const src of sources) {
      try {
        const host = new URL(src).hostname.toLowerCase();
        if (allowedHosts.includes(host)) {
          return true;
        }
      } catch {
        // ignore invalid URL
      }
    }
    return false;
  }

  if (!isTubeCapsuleParent()) return;

  const STYLE_ID = 'tubecapsule-embed-cleaner-css';
  const CSS_RULES = `
    /* Hide forced top bar (video title, channel avatar, Watch Later, Share) */
    .ytp-chrome-top,
    .ytp-gradient-top,
    .ytp-title,
    .ytp-title-channel,
    .ytp-watch-later-button,
    .ytp-share-button,
    .ytp-copylink-button,
    .ytp-show-cards-title {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    /* Hide forced "More videos" shelf when paused */
    .ytp-pause-overlay,
    .ytp-pause-overlay-container,
    .ytp-scroll-min {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    /* Hide YouTube watermark, branding logo, and end-screen cards */
    .ytp-watermark,
    .ytp-youtube-button,
    .branding-img-container,
    .iv-branding,
    .ytp-cards-teaser,
    .ytp-ce-element {
      display: none !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }

    /* Hide bottom-left "Watch on YouTube" / share pills in newer embed chrome */
    .ytp-impression-link,
    .ytp-share-panel,
    .ytp-overflow-button {
      display: none !important;
    }

    /* Hide YouTube's built-in bottom control chrome (TubeCapsule provides its own retro bar) */
    .ytp-chrome-bottom,
    .ytp-gradient-bottom {
      display: none !important;
    }
  `;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS_RULES;
    (document.head || document.documentElement).appendChild(style);
  }

  injectStyle();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
  }

  // Notify the parent TubeCapsule page that native embed cleaning is active
  function notifyParent() {
    try {
      window.parent.postMessage({ type: 'TUBECAPSULE_CLEANER_ACTIVE' }, '*');
    } catch {
      // ignore
    }
  }

  notifyParent();
  window.addEventListener('load', notifyParent, { once: true });
})();
