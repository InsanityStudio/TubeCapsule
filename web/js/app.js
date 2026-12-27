/**
 * TubeCapsule Web SPA Controller
 * Coordinates year-range time capsule filtering, classic YouTube skins,
 * homepage shuffled era feed, topic chips, search + Shorts mode, custom watch page,
 * favorites & watch history, and Worker configuration modal.
 */

import { icon, mountIcons } from './icons.js';
import { SLEEP_OPTIONS_MINUTES, createSleepTimer } from './sleep-timer.js';
import {
  checkWorkerHealth,
  fetchHomepageFeed,
  fetchRelatedVideos,
  fetchVideoById,
  isDemoMode,
  searchVideos
} from './api.js';
import {
  ERA_PRESETS,
  MIN_YEAR,
  buildDateBounds,
  formatDuration,
  formatExactDate,
  formatExactViews,
  formatRelativeDateFull,
  formatViewsUppercase,
  getMaxYear,
  getPublishYear
} from './date-utils.js';
import { createRetroPlayer } from './player.js';
import {
  buildFavoritesHash,
  buildHistoryHash,
  buildHomeHash,
  buildSearchHash,
  buildWatchHash,
  navigateTo,
  parseRoute
} from './router.js';
import {
  DEFAULT_TOPICS,
  addCustomTopic,
  buildSkinId,
  clearHistory,
  getAllTopics,
  getEffectiveWorkerUrl,
  isFavorite,
  loadFavorites,
  loadHistory,
  loadSkin,
  loadYearRange,
  parseSkinId,
  recordBlockedId,
  recordWatchHistory,
  removeCustomTopic,
  removeFromHistory,
  saveSkin,
  saveWorkerUrlOverride,
  saveYearRange,
  toggleFavorite
} from './storage.js';

const appState = {
  yearRange: loadYearRange(),
  skin: loadSkin(),
  activeTopic: 'All',
  shortsOnly: false,
  addingTopic: false,
  demoBannerDismissed: false,
  theaterMode: false,

  // Feed pagination state
  videos: [],
  continuation: null,
  loading: false,
  loadingMore: false,
  error: null,
  notice: '',
  lastSource: 'demo',

  // Active watch player instance
  activePlayer: null,
  currentVideo: null,
  relatedVideos: [],
  route: { name: 'home' },
  desktopSignedIn: null
};

const sleepTimer = createSleepTimer({
  onChange: syncSleepUi,
  onExpire: () => {
    appState.activePlayer?.pause();
    appState.activePlayer?.setSleepStatus('Paused by sleep timer');
  }
});

// DOM references
const dom = {
  root: document.getElementById('app-root'),
  pageShell: document.getElementById('page-shell'),
  guideSidebar: document.getElementById('guide-sidebar'),
  guideHome: document.getElementById('guide-home'),
  guideFavorites: document.getElementById('guide-favorites'),
  guideHistory: document.getElementById('guide-history'),
  guideFavCount: document.getElementById('guide-fav-count'),
  guideHistoryCount: document.getElementById('guide-history-count'),
  guideTopics: document.getElementById('guide-topics'),
  brandTag: document.getElementById('brand-tag'),
  footerBrandNote: document.getElementById('footer-brand-note'),
  desktopAuthControls: document.getElementById('desktop-auth-controls'),
  ytSigninBtn: document.getElementById('yt-signin-btn'),
  ytAuthDot: document.getElementById('yt-auth-dot'),
  ytAuthLabel: document.getElementById('yt-auth-label'),
  ytSignoutBtn: document.getElementById('yt-signout-btn'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  shortsToggleBtn: document.getElementById('shorts-toggle-btn'),
  navHome: document.getElementById('nav-home'),
  navFavorites: document.getElementById('nav-favorites'),
  navHistory: document.getElementById('nav-history'),
  favCount: document.getElementById('fav-count'),
  historyCount: document.getElementById('history-count'),
  skinSelect: document.getElementById('skin-select'),
  themeModeBtn: document.getElementById('theme-mode-btn'),
  themeModeIcon: document.getElementById('theme-mode-icon'),
  themeModeLabel: document.getElementById('theme-mode-label'),
  startYearSelect: document.getElementById('start-year-select'),
  endYearSelect: document.getElementById('end-year-select'),
  eraPresets: document.getElementById('era-presets'),
  dateClausePill: document.getElementById('date-clause-pill'),
  shuffleBtn: document.getElementById('shuffle-btn'),
  demoBanner: document.getElementById('demo-banner'),
  bannerSettingsBtn: document.getElementById('banner-settings-btn'),
  bannerDismissBtn: document.getElementById('banner-dismiss-btn'),
  openSettingsBtn: document.getElementById('open-settings-btn'),
  workerStatusDot: document.getElementById('worker-status-dot'),
  workerStatusLabel: document.getElementById('worker-status-label'),
  settingsModal: document.getElementById('settings-modal'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  settingsForm: document.getElementById('settings-form'),
  workerUrlInput: document.getElementById('worker-url-input'),
  settingsStatus: document.getElementById('settings-status'),
  testWorkerBtn: document.getElementById('test-worker-btn'),
  resetDemoBtn: document.getElementById('reset-demo-btn')
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createThumbFallbackDataUri(title) {
  const safe = escapeHtml((title || 'TubeCapsule').slice(0, 28));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270"><rect width="480" height="270" fill="#181818"/><rect x="206" y="106" width="68" height="48" rx="8" fill="#cc181e"/><polygon points="232,118 232,142 252,130" fill="#ffffff"/><text x="240" y="186" text-anchor="middle" fill="#cccccc" font-family="Arial,sans-serif" font-size="14">${safe}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function destroyActivePlayer() {
  if (appState.activePlayer) {
    appState.activePlayer.destroy();
    appState.activePlayer = null;
  }
}

/* ---------- Header & Chrome Sync ---------- */

function applySkin(skinId) {
  appState.skin = saveSkin(skinId);
  const { era, mode } = parseSkinId(appState.skin);
  document.documentElement.setAttribute('data-skin', appState.skin);
  document.documentElement.setAttribute('data-era', era);
  document.documentElement.setAttribute('data-mode', mode);
  dom.skinSelect.value = era;
  if (dom.themeModeBtn) {
    const isDark = mode === 'dark';
    dom.themeModeBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    dom.themeModeBtn.title = isDark
      ? 'Switch this era UI to Light mode'
      : 'Switch this era UI to Dark mode';
    if (dom.themeModeIcon) {
      dom.themeModeIcon.innerHTML = icon(isDark ? 'moon' : 'sun');
    }
    if (dom.themeModeLabel) {
      dom.themeModeLabel.textContent = isDark ? 'Dark' : 'Light';
    }
  }
}

function populateYearSelectors() {
  const maxYear = getMaxYear();
  let optionsHtml = '';
  for (let y = MIN_YEAR; y <= maxYear; y += 1) {
    optionsHtml += `<option value="${y}">${y}</option>`;
  }
  dom.startYearSelect.innerHTML = optionsHtml;
  dom.endYearSelect.innerHTML = optionsHtml;
}

function renderEraPresets() {
  const { startYear, endYear } = appState.yearRange;
  dom.eraPresets.innerHTML = ERA_PRESETS.map((preset) => {
    const active = startYear === preset.startYear && endYear === preset.endYear;
    return `
      <button
        type="button"
        class="era-preset-btn ${active ? 'active' : ''}"
        data-start="${preset.startYear}"
        data-end="${preset.endYear}"
        title="${escapeHtml(preset.subtitle)}"
      >
        ${escapeHtml(preset.label)}
      </button>
    `;
  }).join('');
}

function syncYearRangeUi() {
  const { startYear, endYear } = appState.yearRange;
  const bounds = buildDateBounds(startYear, endYear);
  dom.startYearSelect.value = String(startYear);
  dom.endYearSelect.value = String(endYear);
  dom.dateClausePill.textContent = bounds.dateFilterClause;
  renderEraPresets();
}

function syncLibraryCounts() {
  const favLen = String(loadFavorites().length);
  const histLen = String(loadHistory().length);
  dom.favCount.textContent = favLen;
  dom.historyCount.textContent = histLen;
  if (dom.guideFavCount) dom.guideFavCount.textContent = favLen;
  if (dom.guideHistoryCount) dom.guideHistoryCount.textContent = histLen;
}

function renderGuideTopics() {
  if (!dom.guideTopics) return;
  const topics = getAllTopics();
  dom.guideTopics.innerHTML = topics
    .map((topic) => {
      const active =
        appState.route.name === 'home' &&
        appState.activeTopic.toLowerCase() === topic.toLowerCase();
      return `
        <button
          type="button"
          class="guide-item guide-topic-btn ${active ? 'active' : ''}"
          data-guide-topic="${escapeHtml(topic)}"
        >
          <span class="guide-icon" aria-hidden="true">${icon('caret')}</span>
          <span>${escapeHtml(topic)}</span>
        </button>
      `;
    })
    .join('');
}

function syncWorkerChrome() {
  const demo = isDemoMode();
  dom.workerStatusDot.style.color = demo ? '#d98a00' : '#1c9c4a';
  dom.workerStatusLabel.textContent = demo ? 'Demo Mode' : 'Worker Live';
  dom.demoBanner.hidden = !demo || appState.demoBannerDismissed;
}

function syncNavActive(routeName) {
  dom.navHome.classList.toggle('active', routeName === 'home');
  dom.navFavorites.classList.toggle('active', routeName === 'favorites');
  dom.navHistory.classList.toggle('active', routeName === 'history');
  if (dom.guideHome) dom.guideHome.classList.toggle('active', routeName === 'home');
  if (dom.guideFavorites) dom.guideFavorites.classList.toggle('active', routeName === 'favorites');
  if (dom.guideHistory) dom.guideHistory.classList.toggle('active', routeName === 'history');
  if (dom.pageShell) {
    dom.pageShell.classList.toggle('is-watch-page', routeName === 'watch');
  }
  renderGuideTopics();
}

function syncShortsButton() {
  dom.shortsToggleBtn.setAttribute('aria-pressed', appState.shortsOnly ? 'true' : 'false');
}

function getDesktopApi() {
  return window.tubeCapsuleDesktop && window.tubeCapsuleDesktop.isDesktop
    ? window.tubeCapsuleDesktop
    : null;
}

function syncDesktopAuthUi(status) {
  const signedIn = Boolean(status && status.signedIn);
  const prevSignedIn = appState.desktopSignedIn;
  appState.desktopSignedIn = signedIn;

  if (!dom.desktopAuthControls) return;

  dom.ytSigninBtn.classList.toggle('signed-in', signedIn);
  dom.ytAuthLabel.textContent = signedIn ? 'YouTube Signed In' : 'Sign in to YouTube';
  dom.ytSigninBtn.title = signedIn
    ? 'Signed in to YouTube (click to open YouTube account window)'
    : 'Sign in with your YouTube Premium account for ad-free playback';
  dom.ytSignoutBtn.hidden = !signedIn;

  // If auth state changed while watching a video, reload the watch player so
  // the embed iframe immediately uses the updated YouTube session cookies.
  if (
    prevSignedIn !== null &&
    prevSignedIn !== signedIn &&
    appState.route.name === 'watch' &&
    appState.route.videoId &&
    !appState.route.invalid
  ) {
    loadWatchView(appState.route.videoId, false);
  }
}

function initDesktopBridge() {
  const desktopApi = getDesktopApi();
  if (!desktopApi || !dom.desktopAuthControls) return;

  if (dom.brandTag) {
    dom.brandTag.textContent = 'DESKTOP';
  }
  if (dom.footerBrandNote) {
    dom.footerBrandNote.textContent =
      'TubeCapsule Desktop - Native Electron app + Cloudflare Worker proxy';
  }

  dom.desktopAuthControls.hidden = false;

  desktopApi
    .getAuthStatus()
    .then((status) => syncDesktopAuthUi(status))
    .catch(() => syncDesktopAuthUi({ signedIn: false }));

  desktopApi.onAuthChanged((status) => {
    syncDesktopAuthUi(status);
  });

  dom.ytSigninBtn.addEventListener('click', async () => {
    dom.ytSigninBtn.disabled = true;
    try {
      const status = await desktopApi.signIn();
      syncDesktopAuthUi(status);
    } finally {
      dom.ytSigninBtn.disabled = false;
    }
  });

  dom.ytSignoutBtn.addEventListener('click', async () => {
    dom.ytSignoutBtn.disabled = true;
    try {
      const status = await desktopApi.signOut();
      syncDesktopAuthUi(status);
    } finally {
      dom.ytSignoutBtn.disabled = false;
    }
  });
}

/* ---------- Reusable Video Card Renderer ---------- */

function renderVideoCard(video, { showRemoveHistory = false, showRemoveFav = false } = {}) {
  const watchHref = buildWatchHash(video.id);
  const favorited = isFavorite(video.id);
  const year = getPublishYear(video.publishedAt);
  const relativeDate = formatRelativeDateFull(video.publishedAt) || video.publishedTimeText || '';
  const viewsText = video.viewCount ? formatViewsUppercase(video.viewCount) : '';
  const durationLabel = video.durationText || (video.durationSeconds ? formatDuration(video.durationSeconds) : '');
  const fallbackImg = createThumbFallbackDataUri(video.title);
  const channelInitial = escapeHtml((video.channelTitle || 'Y').trim().charAt(0).toUpperCase() || 'Y');

  return `
    <article class="video-card" data-video-id="${escapeHtml(video.id)}">
      <a class="thumb-link" href="${watchHref}">
        <img
          class="thumb-img"
          src="${escapeHtml(video.thumbnail)}"
          alt="${escapeHtml(video.title)}"
          loading="lazy"
          onerror="this.onerror=null;this.src='${fallbackImg}'"
        />
        ${year ? `<span class="thumb-year-tag">${year}</span>` : ''}
        ${durationLabel ? `<span class="thumb-duration">${escapeHtml(durationLabel)}</span>` : ''}
      </a>
      <button
        type="button"
        class="card-fav-btn ${favorited ? 'is-favorited' : ''}"
        data-action="toggle-fav"
        data-video-id="${escapeHtml(video.id)}"
        title="${favorited ? 'Remove from Favorites' : 'Save to Favorites'}"
        aria-label="${favorited ? 'Remove from Favorites' : 'Save to Favorites'}"
      >
        ${icon(favorited ? 'star' : 'starOutline')}
      </button>
      <div class="card-body">
        <div class="card-avatar" aria-hidden="true">${channelInitial}</div>
        <div class="card-body-text">
          <h3 class="card-title">
            <a href="${watchHref}" title="${escapeHtml(video.title)}">${escapeHtml(video.title)}</a>
          </h3>
          <div class="card-channel" title="${escapeHtml(video.channelTitle)}">${escapeHtml(video.channelTitle)}</div>
          <div class="card-meta">
            ${viewsText ? `<span>${escapeHtml(viewsText)}</span>` : ''}
            ${viewsText && relativeDate ? `<span class="card-meta-dot">&bull;</span>` : ''}
            ${relativeDate ? `<span title="${escapeHtml(formatExactDate(video.publishedAt))}">${escapeHtml(relativeDate)}</span>` : ''}
          </div>
          ${
            showRemoveHistory
              ? `<button type="button" class="card-remove-link" data-action="remove-history" data-video-id="${escapeHtml(video.id)}">Remove from history</button>`
              : ''
          }
          ${
            showRemoveFav
              ? `<button type="button" class="card-remove-link" data-action="remove-fav" data-video-id="${escapeHtml(video.id)}">Remove from favorites</button>`
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

function renderFeedNotice() {
  if (!appState.notice || appState.loading || appState.error) return '';
  return `
    <div class="feed-notice" role="status">
      <span>${escapeHtml(appState.notice)}</span>
      <button type="button" class="icon-action-btn" id="retry-feed-btn">Try Again</button>
    </div>
  `;
}

function renderSkeletonGrid(count = 8) {
  let cards = '';
  for (let i = 0; i < count; i += 1) {
    cards += `
      <div class="video-card">
        <div class="skeleton-thumb"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;
  }
  return `<div class="video-shelf"><div class="video-grid">${cards}</div></div>`;
}

/* ---------- Topic Bar Renderer ---------- */

function renderTopicBar() {
  const topics = getAllTopics();
  const chipsHtml = topics
    .map((topic) => {
      const isDefault = DEFAULT_TOPICS.some((d) => d.toLowerCase() === topic.toLowerCase());
      const active = appState.activeTopic.toLowerCase() === topic.toLowerCase();
      return `
        <button
          type="button"
          class="topic-chip ${active ? 'active' : ''}"
          data-topic="${escapeHtml(topic)}"
        >
          <span>${escapeHtml(topic)}</span>
          ${
            !isDefault
              ? `<span class="topic-chip-remove" data-remove-topic="${escapeHtml(topic)}" title="Remove custom topic" role="button" aria-label="Remove ${escapeHtml(topic)}">&times;</span>`
              : ''
          }
        </button>
      `;
    })
    .join('');

  const addControl = appState.addingTopic
    ? `
      <form id="topic-add-form" class="topic-add-form">
        <label for="topic-add-input" class="sr-only">Custom topic name</label>
        <input id="topic-add-input" class="topic-add-input" type="text" maxlength="32" placeholder="e.g. Retro Tech" autofocus />
        <button type="submit" class="icon-action-btn">Add</button>
        <button type="button" id="topic-cancel-btn" class="icon-action-btn">Cancel</button>
      </form>
    `
    : `<button type="button" id="topic-add-btn" class="topic-add-btn">+ Add Topic</button>`;

  return `<nav class="topic-bar" aria-label="Topic filters">${chipsHtml}${addControl}</nav>`;
}

/* ---------- Home & Search Views ---------- */

async function loadHomeView({ append = false } = {}) {
  destroyActivePlayer();
  const { startYear, endYear } = appState.yearRange;
  document.title = `TubeCapsule (${startYear}–${endYear}) — Classic YouTube Archive`;

  const request = {};
  appState.feedRequest = request;
  const isStale = () => appState.feedRequest !== request;

  if (!append) {
    appState.loading = true;
    appState.error = null;
    appState.notice = '';
    appState.videos = [];
    appState.continuation = null;
    renderHomeView();
  } else {
    appState.loadingMore = true;
    renderHomeView();
  }

  try {
    const res = await fetchHomepageFeed({
      topic: appState.activeTopic,
      startYear,
      endYear,
      shorts: appState.shortsOnly,
      continuation: append ? appState.continuation || '' : '',
      shuffle: true
    });

    if (isStale()) return;
    appState.lastSource = res.source || 'demo';
    appState.continuation = res.continuation || null;
    appState.notice = res.notice || '';
    if (append) {
      const seen = new Set(appState.videos.map((v) => v.id));
      for (const v of res.videos || []) {
        if (!seen.has(v.id)) {
          appState.videos.push(v);
          seen.add(v.id);
        }
      }
    } else {
      appState.videos = res.videos || [];
    }
  } catch (err) {
    if (isStale()) return;
    if (append) {
      // Keep the videos already on screen when only the next page fails.
      appState.notice = 'Could not load more videos right now.';
    } else {
      appState.error = err instanceof Error ? err.message : 'Failed to load era feed.';
    }
  } finally {
    if (!isStale()) {
      appState.loading = false;
      appState.loadingMore = false;
      renderHomeView();
    }
  }
}

function renderHomeView() {
  renderGuideTopics();
  const { startYear, endYear } = appState.yearRange;
  const topicLabel = appState.activeTopic === 'All' ? 'Shuffled Era Mix' : appState.activeTopic;
  const shortsBadge = appState.shortsOnly ? ' • Under 4 min' : '';

  let contentHtml = '';
  if (appState.loading) {
    contentHtml = renderSkeletonGrid(8);
  } else if (appState.error) {
    contentHtml = `
      <div class="status-box">
        <h2>Could not load videos</h2>
        <p>${escapeHtml(appState.error)}</p>
        <button type="button" class="shuffle-btn" id="retry-feed-btn">Try Again</button>
      </div>
    `;
  } else if (!appState.videos.length) {
    contentHtml = `
      <div class="status-box">
        <h2>No videos matched ${startYear}&ndash;${endYear} for &ldquo;${escapeHtml(appState.activeTopic)}&rdquo;</h2>
        <p>Try widening your year range, switching back to &ldquo;All&rdquo;, or toggling off the &lt; 4 min filter.</p>
        <button type="button" class="icon-action-btn" id="reset-topic-btn">Reset to All Topics</button>
      </div>
    `;
  } else {
    const cardsHtml = appState.videos.map((v) => renderVideoCard(v)).join('');
    contentHtml = `
      <section class="video-shelf" aria-label="Era video feed">
        <div class="video-grid">${cardsHtml}</div>
        ${
          appState.continuation
            ? `
              <div class="load-more-wrap">
                <button type="button" id="load-more-btn" class="load-more-btn" ${appState.loadingMore ? 'disabled' : ''}>
                  ${appState.loadingMore ? 'Loading more...' : 'Load More Videos'}
                </button>
              </div>
            `
            : ''
        }
      </section>
    `;
  }

  dom.root.innerHTML = `
    ${renderTopicBar()}
    <div class="feed-header">
      <h1 class="feed-title">
        <span>${escapeHtml(topicLabel)} (${startYear}&ndash;${endYear})</span>
        <span class="feed-subtitle">${escapeHtml(shortsBadge)}</span>
      </h1>
      <div class="feed-header-actions">
        <span class="feed-subtitle">${appState.videos.length} shown &bull; source: ${escapeHtml(appState.lastSource)}</span>
      </div>
    </div>
    ${renderFeedNotice()}
    ${contentHtml}
  `;

  bindTopicBarEvents();
  bindFeedCommonEvents(() => loadHomeView({ append: true }), () => loadHomeView({ append: false }));
}

async function loadSearchView({ query, shorts, append = false }) {
  destroyActivePlayer();
  const { startYear, endYear } = appState.yearRange;
  appState.shortsOnly = Boolean(shorts);
  dom.searchInput.value = query;
  syncShortsButton();
  document.title = query
    ? `${query} (${startYear}–${endYear}) — TubeCapsule`
    : `Search (${startYear}–${endYear}) — TubeCapsule`;

  const request = {};
  appState.feedRequest = request;
  const isStale = () => appState.feedRequest !== request;

  if (!append) {
    appState.loading = true;
    appState.error = null;
    appState.notice = '';
    appState.videos = [];
    appState.continuation = null;
    renderSearchView(query);
  } else {
    appState.loadingMore = true;
    renderSearchView(query);
  }

  try {
    const res = await searchVideos({
      query,
      startYear,
      endYear,
      shorts: appState.shortsOnly,
      continuation: append ? appState.continuation || '' : ''
    });

    if (isStale()) return;
    appState.lastSource = res.source || 'demo';
    appState.continuation = res.continuation || null;
    appState.notice = res.notice || '';
    if (append) {
      const seen = new Set(appState.videos.map((v) => v.id));
      for (const v of res.videos || []) {
        if (!seen.has(v.id)) {
          appState.videos.push(v);
          seen.add(v.id);
        }
      }
    } else {
      appState.videos = res.videos || [];
    }
  } catch (err) {
    if (isStale()) return;
    if (append) {
      // Keep the videos already on screen when only the next page fails.
      appState.notice = 'Could not load more videos right now.';
    } else {
      appState.error = err instanceof Error ? err.message : 'Search failed.';
    }
  } finally {
    if (!isStale()) {
      appState.loading = false;
      appState.loadingMore = false;
      renderSearchView(query);
    }
  }
}

function renderSearchView(query) {
  const { startYear, endYear } = appState.yearRange;
  const bounds = buildDateBounds(startYear, endYear);
  const effectiveQuery = query ? `${query} ${bounds.dateFilterClause}` : bounds.dateFilterClause;

  let contentHtml = '';
  if (appState.loading) {
    contentHtml = renderSkeletonGrid(8);
  } else if (appState.error) {
    contentHtml = `
      <div class="status-box">
        <h2>Search error</h2>
        <p>${escapeHtml(appState.error)}</p>
        <button type="button" class="shuffle-btn" id="retry-feed-btn">Retry Search</button>
      </div>
    `;
  } else if (!appState.videos.length) {
    contentHtml = `
      <div class="status-box">
        <h2>No results for &ldquo;${escapeHtml(query || 'your filter')}&rdquo; in ${startYear}&ndash;${endYear}</h2>
        <p>Filter applied: <code>${escapeHtml(effectiveQuery)}</code>${appState.shortsOnly ? ' (short videos &lt; 4 min)' : ''}</p>
        <a class="icon-action-btn" href="${buildHomeHash()}">Back to Homepage Feed</a>
      </div>
    `;
  } else {
    const cardsHtml = appState.videos.map((v) => renderVideoCard(v)).join('');
    contentHtml = `
      <section class="video-shelf" aria-label="Search results">
        <div class="video-grid">${cardsHtml}</div>
        ${
          appState.continuation
            ? `
              <div class="load-more-wrap">
                <button type="button" id="load-more-btn" class="load-more-btn" ${appState.loadingMore ? 'disabled' : ''}>
                  ${appState.loadingMore ? 'Loading more...' : 'Load More Results'}
                </button>
              </div>
            `
            : ''
        }
      </section>
    `;
  }

  dom.root.innerHTML = `
    <div class="feed-header">
      <h1 class="feed-title">
        <span>Search${query ? `: "${escapeHtml(query)}"` : ''}</span>
        <span class="feed-subtitle">${appState.shortsOnly ? 'Short videos (&lt; 4 min)' : 'All lengths'}</span>
      </h1>
      <div class="feed-header-actions">
        <code class="date-clause-pill">${escapeHtml(effectiveQuery)}</code>
        <a class="icon-action-btn" href="${buildHomeHash()}">Clear Search</a>
      </div>
    </div>
    ${renderFeedNotice()}
    ${contentHtml}
  `;

  bindFeedCommonEvents(
    () => loadSearchView({ query, shorts: appState.shortsOnly, append: true }),
    () => loadSearchView({ query, shorts: appState.shortsOnly, append: false })
  );
}

/* ---------- Favorites & History Views ---------- */

function renderFavoritesView() {
  destroyActivePlayer();
  document.title = 'Favorites — TubeCapsule';
  const items = loadFavorites();
  appState.videos = items;

  const contentHtml = items.length
    ? `<section class="video-shelf"><div class="video-grid">${items
        .map((v) => renderVideoCard(v, { showRemoveFav: true }))
        .join('')}</div></section>`
    : `
      <div class="status-box">
        <h2>No saved favorites yet</h2>
        <p>Click the star icon on any video card or the Save button on the watch page to build your personal time-capsule collection.</p>
        <a class="shuffle-btn" href="${buildHomeHash()}">Explore Era Feed</a>
      </div>
    `;

  dom.root.innerHTML = `
    <div class="feed-header">
      <h1 class="feed-title">Saved Favorites <span class="feed-subtitle">(${items.length})</span></h1>
      <div class="feed-header-actions">
        <a class="icon-action-btn" href="${buildHomeHash()}">Back to Home</a>
      </div>
    </div>
    ${contentHtml}
  `;

  bindFeedCommonEvents(null, null);
}

function renderHistoryView() {
  destroyActivePlayer();
  document.title = 'Watch History — TubeCapsule';
  const items = loadHistory();
  appState.videos = items;

  const contentHtml = items.length
    ? `<section class="video-shelf"><div class="video-grid">${items
        .map((v) => renderVideoCard(v, { showRemoveHistory: true }))
        .join('')}</div></section>`
    : `
      <div class="status-box">
        <h2>Watch history is empty</h2>
        <p>Videos you watch on TubeCapsule are stored locally in your browser.</p>
        <a class="shuffle-btn" href="${buildHomeHash()}">Browse Videos</a>
      </div>
    `;

  dom.root.innerHTML = `
    <div class="feed-header">
      <h1 class="feed-title">Watch History <span class="feed-subtitle">(${items.length})</span></h1>
      <div class="feed-header-actions">
        ${
          items.length
            ? `<button type="button" id="clear-history-btn" class="icon-action-btn">Clear All History</button>`
            : ''
        }
        <a class="icon-action-btn" href="${buildHomeHash()}">Back to Home</a>
      </div>
    </div>
    ${contentHtml}
  `;

  document.getElementById('clear-history-btn')?.addEventListener('click', () => {
    clearHistory();
    syncLibraryCounts();
    renderHistoryView();
  });

  bindFeedCommonEvents(null, null);
}

/* ---------- Custom Watch Page ---------- */

function formatDescriptionWithTimestamps(rawText) {
  const escaped = escapeHtml(rawText || 'No description provided.');
  return escaped.replace(/\b(?:(\d+):)?([0-5]?\d):([0-5]\d)\b/g, (match, h, m, s) => {
    const seconds = (Number(h || 0) * 3600) + (Number(m) * 60) + Number(s);
    return `<button type="button" class="description-timestamp" data-seek-seconds="${seconds}">${match}</button>`;
  });
}

function renderRelatedSidebarHtml(relatedVideos, startYear, endYear) {
  if (!relatedVideos.length) {
    return `<p class="feed-subtitle">No related videos found for ${startYear}&ndash;${endYear}.</p>`;
  }

  return `
    <div class="related-list">
      ${relatedVideos
        .map((vid) => {
          const href = buildWatchHash(vid.id);
          const views = vid.viewCount ? formatViewsUppercase(vid.viewCount) : '';
          const relDate = formatRelativeDateFull(vid.publishedAt) || vid.publishedTimeText || '';
          const dur = vid.durationText || (vid.durationSeconds ? formatDuration(vid.durationSeconds) : '');
          const fallbackImg = createThumbFallbackDataUri(vid.title);
          return `
            <article class="related-item">
              <a class="related-thumb" href="${href}">
                <img
                  src="${escapeHtml(vid.thumbnail)}"
                  alt="${escapeHtml(vid.title)}"
                  loading="lazy"
                  onerror="this.onerror=null;this.src='${fallbackImg}'"
                />
                ${dur ? `<span class="thumb-duration">${escapeHtml(dur)}</span>` : ''}
              </a>
              <div class="related-info">
                <h3 class="related-title">
                  <a href="${href}" title="${escapeHtml(vid.title)}">${escapeHtml(vid.title)}</a>
                </h3>
                <div class="related-channel">${escapeHtml(vid.channelTitle)}</div>
                <div class="related-meta">
                  ${escapeHtml([views, relDate].filter(Boolean).join(' • '))}
                </div>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

async function loadWatchView(videoId, invalid = false) {
  destroyActivePlayer();
  const route = appState.route;
  const isStale = () => appState.route !== route;
  const { startYear, endYear } = appState.yearRange;

  if (invalid || !videoId) {
    dom.root.innerHTML = `
      <div class="status-box">
        <h2>Invalid YouTube video ID</h2>
        <p>Expected an 11-character YouTube video ID (e.g. <code>#/watch/jNQXAC9IVRw</code>).</p>
        <a class="shuffle-btn" href="${buildHomeHash()}">Return to Home</a>
      </div>
    `;
    return;
  }

  dom.root.innerHTML = `
    <div class="status-box">
      <h2>Loading time capsule video...</h2>
      <p>Preparing custom retro player.</p>
    </div>
  `;

  try {
    const knownVideo = [...appState.videos, ...appState.relatedVideos].find((v) => v.id === videoId);
    const { video } = await fetchVideoById(videoId, knownVideo);
    if (isStale()) return;
    appState.currentVideo = video;
    recordWatchHistory(video);
    syncLibraryCounts();

    document.title = `${video.title} — TubeCapsule`;

    // Mount the player first: related videos must never delay or block playback.
    renderWatchPage(video);

    const related = await fetchRelatedVideos({ video, startYear, endYear, limit: 10 }).catch(() => []);
    if (isStale()) return;
    appState.relatedVideos = related;
    const relatedMount = document.getElementById('related-mount');
    if (relatedMount) {
      relatedMount.innerHTML = renderRelatedSidebarHtml(related, startYear, endYear);
    }
  } catch (err) {
    if (isStale()) return;
    dom.root.innerHTML = `
      <div class="status-box">
        <h2>Failed to load video</h2>
        <p>${escapeHtml(err instanceof Error ? err.message : 'Unexpected error')}</p>
        <a class="shuffle-btn" href="${buildHomeHash()}">Back to Home</a>
      </div>
    `;
  }
}

function syncSleepUi() {
  appState.activePlayer?.setSleepStatus(
    sleepTimer.minutes > 0 ? `Sleep ${formatDuration(sleepTimer.remainingSeconds())}` : 'No sleep timer set'
  );
  const control = document.getElementById('sleep-control');
  if (!control) return;
  const active = sleepTimer.minutes > 0;
  control.classList.toggle('is-active', active);
  control.querySelector('.sleep-label').textContent = active
    ? `Sleep ${formatDuration(sleepTimer.remainingSeconds())}`
    : 'Sleep timer';
  const select = control.querySelector('select');
  // Only write on change so an open picker is not disturbed every second.
  if (select.value !== String(sleepTimer.minutes)) select.value = String(sleepTimer.minutes);
}

function renderSleepControl() {
  const options = SLEEP_OPTIONS_MINUTES.map((m) => `<option value="${m}">${m} minutes</option>`).join('');
  return `
    <label id="sleep-control" class="watch-action-btn sleep-control" title="Pause playback after a set time">
      ${icon('moon')}
      <span class="sleep-label">Sleep timer</span>
      <select aria-label="Sleep timer"><option value="0">Off</option>${options}</select>
    </label>
  `;
}

function renderWatchPage(video) {
  const { startYear, endYear } = appState.yearRange;
  const favorited = isFavorite(video.id);
  const avatarLetter = (video.channelTitle || 'T').trim().charAt(0).toUpperCase();
  const exactDate = formatExactDate(video.publishedAt);
  const relativeDate = formatRelativeDateFull(video.publishedAt);
  const viewsUppercase = video.viewCount ? formatViewsUppercase(video.viewCount) : 'YouTube Video';
  const exactViews = video.viewCount ? formatExactViews(video.viewCount) : '';
  const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
  const descriptionHtml = formatDescriptionWithTimestamps(video.description);

  const metadataCardHtml = `
    <section class="watch-card" aria-label="Video details">
      <h1 class="watch-title">${escapeHtml(video.title)}</h1>
      <div class="watch-meta-row">
        <div class="channel-block">
          <div class="channel-avatar" aria-hidden="true">${escapeHtml(avatarLetter)}</div>
          <div>
            <div class="channel-name">${escapeHtml(video.channelTitle)}</div>
            <div class="channel-date">
              Published on ${escapeHtml(exactDate)}${relativeDate ? ` (${escapeHtml(relativeDate)})` : ''}
            </div>
          </div>
        </div>

        <div class="watch-stats-actions">
          <span class="watch-views" title="${escapeHtml(exactViews)}">${escapeHtml(viewsUppercase)}</span>
          <button
            type="button"
            id="watch-fav-btn"
            class="watch-action-btn ${favorited ? 'is-favorited' : ''}"
          >
            <span>${icon(favorited ? 'star' : 'starOutline')}</span>
            <span>${favorited ? 'Saved' : 'Favorite'}</span>
          </button>
          ${renderSleepControl()}
          <button type="button" id="watch-blackout-btn" class="watch-action-btn" title="Black out the page while you listen (B)">
            Blackout
          </button>
          <button type="button" id="watch-share-btn" class="watch-action-btn">Share Link</button>
          <a class="watch-action-btn" href="${youtubeUrl}" target="_blank" rel="noopener noreferrer">
            Open on YouTube ${icon('external')}
          </a>
        </div>
      </div>

      <div class="description-box">
        <div class="description-published">
          Published ${escapeHtml(exactDate)}${exactViews ? ` &bull; ${escapeHtml(exactViews)}` : ''}
        </div>
        <div id="description-text" class="description-text">${descriptionHtml}</div>
        <button type="button" id="description-toggle-btn" class="description-toggle-btn">
          Show more
        </button>
        <div class="shortcuts-hint">
          Shortcuts: <strong>Space/K</strong> Play &bull; <strong>J/L</strong> &plusmn;10s &bull; <strong>&larr;/&rarr;</strong> &plusmn;5s &bull; <strong>M</strong> Mute &bull; <strong>C</strong> Clean View &bull; <strong>B</strong> Blackout &bull; <strong>T</strong> Theater &bull; <strong>F</strong> Fullscreen &bull; <strong>0&ndash;9</strong> Seek
        </div>
      </div>
    </section>
  `;

  const sidebarHtml = `
    <aside class="watch-sidebar" aria-label="Related videos from ${startYear} to ${endYear}">
      <h2 class="sidebar-heading">
        <span>Up Next (Same Era)</span>
        <span class="sidebar-era-badge">${startYear}&ndash;${endYear}</span>
      </h2>
      <div id="related-mount"><p class="feed-subtitle">Loading related videos...</p></div>
    </aside>
  `;

  dom.root.innerHTML = `
    <div id="watch-layout" class="watch-layout ${appState.theaterMode ? 'theater-mode' : ''}">
      <div class="watch-player-area">
        <div id="player-mount"></div>
      </div>
      <div class="watch-meta-area">
        ${metadataCardHtml}
      </div>
      ${sidebarHtml}
    </div>
  `;

  const playerMount = document.getElementById('player-mount');
  appState.activePlayer = createRetroPlayer({
    container: playerMount,
    videoId: video.id,
    embeddable: video.embeddable !== false,
    fallbackDuration: video.durationSeconds || 0,
    onEmbedBlocked: recordBlockedId,
    onToggleTheater: () => {
      appState.theaterMode = !appState.theaterMode;
      const layout = document.getElementById('watch-layout');
      if (layout) {
        layout.classList.toggle('theater-mode', appState.theaterMode);
      }
      return appState.theaterMode;
    }
  });

  // Favorite button
  const favBtn = document.getElementById('watch-fav-btn');
  favBtn?.addEventListener('click', () => {
    const res = toggleFavorite(video);
    favBtn.classList.toggle('is-favorited', res.favorited);
    favBtn.innerHTML = `<span>${icon(res.favorited ? 'star' : 'starOutline')}</span><span>${res.favorited ? 'Saved' : 'Favorite'}</span>`;
    syncLibraryCounts();
  });

  document.querySelector('#sleep-control select')?.addEventListener('change', (e) => {
    sleepTimer.set(Number(e.target.value));
  });
  syncSleepUi();

  document.getElementById('watch-blackout-btn')?.addEventListener('click', () => {
    appState.activePlayer?.enterBlackout();
  });

  // Share button
  const shareBtn = document.getElementById('watch-share-btn');
  shareBtn?.addEventListener('click', async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}${buildWatchHash(video.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      shareBtn.textContent = 'Copied!';
      window.setTimeout(() => {
        shareBtn.textContent = 'Share Link';
      }, 1800);
    } catch {
      window.prompt('Copy TubeCapsule watch link:', shareUrl);
    }
  });

  // Description expand/collapse
  const descEl = document.getElementById('description-text');
  const descToggleBtn = document.getElementById('description-toggle-btn');
  descToggleBtn?.addEventListener('click', () => {
    const expanded = descEl.classList.toggle('expanded');
    descToggleBtn.textContent = expanded ? 'Show less' : 'Show more';
  });

  // Clickable timestamps in description
  descEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-seek-seconds]');
    if (!btn) return;
    const secs = Number(btn.getAttribute('data-seek-seconds'));
    if (Number.isFinite(secs)) {
      appState.activePlayer?.seekTo(secs);
    }
  });
}

/* ---------- Event Binding Helpers ---------- */

function bindTopicBarEvents() {
  dom.root.querySelectorAll('.topic-chip').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      const removeEl = e.target.closest('[data-remove-topic]');
      if (removeEl) {
        e.stopPropagation();
        const topicToRemove = removeEl.getAttribute('data-remove-topic');
        removeCustomTopic(topicToRemove);
        if (appState.activeTopic.toLowerCase() === topicToRemove.toLowerCase()) {
          appState.activeTopic = 'All';
        }
        loadHomeView({ append: false });
        return;
      }

      const selected = chip.getAttribute('data-topic');
      if (selected && selected !== appState.activeTopic) {
        appState.activeTopic = selected;
        loadHomeView({ append: false });
      }
    });
  });

  document.getElementById('topic-add-btn')?.addEventListener('click', () => {
    appState.addingTopic = true;
    renderHomeView();
    document.getElementById('topic-add-input')?.focus();
  });

  document.getElementById('topic-cancel-btn')?.addEventListener('click', () => {
    appState.addingTopic = false;
    renderHomeView();
  });

  document.getElementById('topic-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('topic-add-input');
    const newTopic = input?.value?.trim();
    appState.addingTopic = false;
    if (newTopic) {
      addCustomTopic(newTopic);
      appState.activeTopic = newTopic;
      loadHomeView({ append: false });
    } else {
      renderHomeView();
    }
  });
}

function bindFeedCommonEvents(onLoadMore, onRetry) {
  document.getElementById('load-more-btn')?.addEventListener('click', () => {
    if (typeof onLoadMore === 'function') onLoadMore();
  });

  document.getElementById('retry-feed-btn')?.addEventListener('click', () => {
    if (typeof onRetry === 'function') onRetry();
  });

  document.getElementById('reset-topic-btn')?.addEventListener('click', () => {
    appState.activeTopic = 'All';
    appState.shortsOnly = false;
    syncShortsButton();
    loadHomeView({ append: false });
  });

  // Delegate favorite & remove buttons on video cards
  dom.root.querySelectorAll('[data-action="toggle-fav"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = btn.getAttribute('data-video-id');
      const video = appState.videos.find((v) => v.id === id);
      if (!video) return;
      const res = toggleFavorite(video);
      btn.classList.toggle('is-favorited', res.favorited);
      btn.innerHTML = icon(res.favorited ? 'star' : 'starOutline');
      syncLibraryCounts();
      if (appState.route.name === 'favorites') {
        renderFavoritesView();
      }
    });
  });

  dom.root.querySelectorAll('[data-action="remove-fav"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-video-id');
      const video = loadFavorites().find((v) => v.id === id);
      if (video) toggleFavorite(video);
      syncLibraryCounts();
      renderFavoritesView();
    });
  });

  dom.root.querySelectorAll('[data-action="remove-history"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-video-id');
      removeFromHistory(id);
      syncLibraryCounts();
      renderHistoryView();
    });
  });
}

/* ---------- Routing Dispatcher ---------- */

function handleRouteChange() {
  const route = parseRoute(window.location.hash, window.location.search);
  appState.route = route;
  appState.feedRequest = null;
  syncNavActive(route.name);
  window.scrollTo(0, 0);

  // Normalize `?v=<id>` into clean `#/watch/<id>` hash URL
  if (!window.location.hash && route.name === 'watch' && route.videoId) {
    window.history.replaceState(null, '', `${window.location.pathname}${buildWatchHash(route.videoId)}`);
  }

  if (route.name === 'watch') {
    loadWatchView(route.videoId, route.invalid);
  } else if (route.name === 'search') {
    loadSearchView({ query: route.query, shorts: route.shorts, append: false });
  } else if (route.name === 'favorites') {
    renderFavoritesView();
  } else if (route.name === 'history') {
    renderHistoryView();
  } else {
    loadHomeView({ append: false });
  }
}

/* ---------- Global Control Handlers ---------- */

function onYearRangeUpdated(newStart, newEnd) {
  appState.yearRange = saveYearRange(newStart, newEnd);
  syncYearRangeUi();

  if (appState.route.name === 'watch' && appState.currentVideo) {
    // Refresh related videos sidebar strictly for the new era without interrupting playback
    fetchRelatedVideos({
      video: appState.currentVideo,
      startYear: appState.yearRange.startYear,
      endYear: appState.yearRange.endYear,
      limit: 10
    }).then((related) => {
      appState.relatedVideos = related;
      const sidebar = dom.root.querySelector('.watch-sidebar');
      if (sidebar) {
        sidebar.innerHTML = `
          <h2 class="sidebar-heading">
            <span>Up Next (Same Era)</span>
            <span class="sidebar-era-badge">${appState.yearRange.startYear}&ndash;${appState.yearRange.endYear}</span>
          </h2>
          ${renderRelatedSidebarHtml(related, appState.yearRange.startYear, appState.yearRange.endYear)}
        `;
      }
    });
  } else if (appState.route.name === 'search') {
    loadSearchView({ query: appState.route.query, shorts: appState.shortsOnly, append: false });
  } else if (appState.route.name === 'home') {
    loadHomeView({ append: false });
  }
}

function openSettingsModal() {
  dom.workerUrlInput.value = getEffectiveWorkerUrl();
  dom.settingsStatus.hidden = true;
  dom.settingsModal.hidden = false;
  dom.workerUrlInput.focus();
}

function closeSettingsModal() {
  dom.settingsModal.hidden = true;
}

function bindGlobalEvents() {
  // Search submit
  dom.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = dom.searchInput.value.trim();
    if (!q && !appState.shortsOnly) {
      navigateTo(buildHomeHash());
      return;
    }
    navigateTo(buildSearchHash(q, appState.shortsOnly));
  });

  // Shorts (<4 min) toggle
  dom.shortsToggleBtn.addEventListener('click', () => {
    appState.shortsOnly = !appState.shortsOnly;
    syncShortsButton();
    if (appState.route.name === 'search') {
      navigateTo(buildSearchHash(dom.searchInput.value.trim(), appState.shortsOnly));
    } else if (appState.route.name === 'home') {
      loadHomeView({ append: false });
    }
  });

  // Era UI skin switcher (preserves current Light / Dark mode)
  dom.skinSelect.addEventListener('change', (e) => {
    const { mode } = parseSkinId(appState.skin);
    applySkin(buildSkinId(e.target.value, mode));
  });

  // Light / Dark mode toggle (preserves current YouTube UI era)
  dom.themeModeBtn?.addEventListener('click', () => {
    const { era, mode } = parseSkinId(appState.skin);
    applySkin(buildSkinId(era, mode === 'dark' ? 'light' : 'dark'));
  });

  // Year selectors
  dom.startYearSelect.addEventListener('change', () => {
    onYearRangeUpdated(dom.startYearSelect.value, dom.endYearSelect.value);
  });
  dom.endYearSelect.addEventListener('change', () => {
    onYearRangeUpdated(dom.startYearSelect.value, dom.endYearSelect.value);
  });

  // Era presets
  dom.eraPresets.addEventListener('click', (e) => {
    const btn = e.target.closest('.era-preset-btn');
    if (!btn) return;
    onYearRangeUpdated(btn.getAttribute('data-start'), btn.getAttribute('data-end'));
  });

  // Shuffle Era button
  dom.shuffleBtn.addEventListener('click', () => {
    if (appState.route.name !== 'home') {
      navigateTo(buildHomeHash());
    } else {
      loadHomeView({ append: false });
    }
  });

  // Demo banner buttons
  dom.bannerSettingsBtn.addEventListener('click', openSettingsModal);
  dom.bannerDismissBtn.addEventListener('click', () => {
    appState.demoBannerDismissed = true;
    dom.demoBanner.hidden = true;
  });

  // Settings modal
  dom.openSettingsBtn.addEventListener('click', openSettingsModal);
  dom.closeSettingsBtn.addEventListener('click', closeSettingsModal);
  dom.settingsModal.addEventListener('click', (e) => {
    if (e.target === dom.settingsModal) closeSettingsModal();
  });

  dom.testWorkerBtn.addEventListener('click', async () => {
    const url = dom.workerUrlInput.value.trim();
    dom.settingsStatus.hidden = false;
    dom.settingsStatus.className = 'modal-status';
    dom.settingsStatus.textContent = 'Checking /api/health...';
    try {
      const health = await checkWorkerHealth(url);
      if (health.ok) {
        dom.settingsStatus.className = 'modal-status ok';
        dom.settingsStatus.textContent = `Connected! Mode: ${health.mode} (API key: ${health.apiKeyConfigured ? 'set' : 'not set'})`;
      } else {
        dom.settingsStatus.className = 'modal-status err';
        dom.settingsStatus.textContent = health.message || 'Worker health check returned non-ok.';
      }
    } catch (err) {
      dom.settingsStatus.className = 'modal-status err';
      dom.settingsStatus.textContent = err instanceof Error ? err.message : 'Failed to reach Worker.';
    }
  });

  dom.resetDemoBtn.addEventListener('click', () => {
    dom.workerUrlInput.value = '';
    saveWorkerUrlOverride('');
    syncWorkerChrome();
    closeSettingsModal();
    handleRouteChange();
  });

  dom.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveWorkerUrlOverride(dom.workerUrlInput.value.trim());
    syncWorkerChrome();
    closeSettingsModal();
    handleRouteChange();
  });

  // Guide sidebar topic clicks
  dom.guideTopics?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-guide-topic]');
    if (!btn) return;
    const selected = btn.getAttribute('data-guide-topic');
    if (!selected) return;
    appState.activeTopic = selected;
    if (appState.route.name !== 'home') {
      navigateTo(buildHomeHash());
    } else {
      loadHomeView({ append: false });
    }
  });

  // Hash navigation
  window.addEventListener('hashchange', handleRouteChange);
}

/* ---------- Boot ---------- */

function syncMastheadHeight() {
  const masthead = document.querySelector('.masthead');
  if (!masthead) return;
  const h = Math.ceil(masthead.getBoundingClientRect().height);
  if (h > 0) {
    document.documentElement.style.setProperty('--masthead-height', `${h}px`);
  }
}

function initMastheadObserver() {
  syncMastheadHeight();
  const masthead = document.querySelector('.masthead');
  if (masthead && typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(syncMastheadHeight);
    observer.observe(masthead);
  }
  window.addEventListener('resize', syncMastheadHeight);
}

function init() {
  mountIcons();
  populateYearSelectors();
  applySkin(appState.skin);
  syncYearRangeUi();
  syncLibraryCounts();
  syncWorkerChrome();
  syncShortsButton();
  initDesktopBridge();
  initMastheadObserver();
  bindGlobalEvents();
  handleRouteChange();
}

init();
