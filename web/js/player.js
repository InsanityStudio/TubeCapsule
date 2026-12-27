/**
 * Custom Retro YouTube Player powered by the YouTube IFrame Player API.
 * Features custom retro control chrome, buffer progress, hover seek tooltip,
 * playback speed, volume/mute, theater mode, fullscreen, keyboard shortcuts,
 * and clean fallback UI when embedding is disabled or blocked.
 */

import { formatDuration } from './date-utils.js';
import { icon } from './icons.js';

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window context'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error('Timed out loading YouTube IFrame Player API.'));
    }, 10000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // ignore
        }
      }
      resolve(window.YT);
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error('Failed to load YouTube IFrame Player API script.'));
      };
      document.head.appendChild(script);
    }
  }).catch((err) => {
    // Allow the next video to retry instead of caching a one-off network failure.
    ytApiPromise = null;
    document.querySelector('script[src*="youtube.com/iframe_api"]')?.remove();
    throw err;
  });

  return ytApiPromise;
}

const EMBED_ERROR_MESSAGES = {
  2: 'Invalid video ID parameter.',
  5: 'This video cannot be played in the HTML5 embedded player.',
  100: 'This video is private, removed, or unavailable on YouTube.',
  101: 'Embedding has been disabled by the video owner.',
  150: 'Embedding has been disabled by the video owner.'
};

export function createRetroPlayer({
  container,
  videoId,
  embeddable = true,
  fallbackDuration = 0,
  onEmbedBlocked = () => {},
  onToggleTheater = () => {}
}) {
  const youtubeWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  const CLEAN_VIEW_KEY = 'tubecapsule.cleanView';
  let cleanMode = true;
  try {
    const saved = window.localStorage.getItem(CLEAN_VIEW_KEY);
    if (saved !== null) cleanMode = saved === '1';
  } catch {
    // ignore storage errors
  }

  // Mobile browsers only start audible playback from a tap inside YouTube's own iframe,
  // so the Clean View shield must stay out of the way until the video has played once.
  const isTouch =
    !window.tubeCapsuleDesktop && Boolean(window.matchMedia?.('(hover: none) and (pointer: coarse)').matches);

  container.innerHTML = `
    <div class="retro-player ${cleanMode ? 'clean-mode' : ''} ${isTouch ? 'is-touch awaiting-first-tap' : ''}" id="retro-player-root" tabindex="0" aria-label="TubeCapsule retro video player">
      <div class="player-stage">
        <div class="player-iframe-host" id="yt-iframe-host"></div>
        <div
          class="player-clean-shield"
          id="player-clean-shield"
          title="Clean View active (click to play/pause, double-click for fullscreen; press C or toggle Clean off to click Skip Ad)"
        ></div>

        <div class="player-fallback-overlay" id="player-fallback-overlay" hidden>
          <h3 class="player-fallback-title" id="player-fallback-title">Embedded playback unavailable</h3>
          <p class="player-fallback-msg" id="player-fallback-msg">
            This video cannot be played inside an embedded player.
          </p>
          <a
            class="player-fallback-cta"
            href="${youtubeWatchUrl}"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open on YouTube ${icon('external')}
          </a>
        </div>
      </div>

      <div class="blackout-ui">
        <span class="blackout-status" id="blackout-status"></span>
        <button type="button" class="blackout-btn" id="blackout-play" aria-label="Play">${icon('play')}</button>
        <button type="button" class="blackout-btn" id="blackout-exit">Exit blackout</button>
      </div>

      <div class="player-tap-hint" role="status">Tap the video to start</div>

      <div class="retro-controls" id="retro-controls">
        <div
          class="scrubber-wrap"
          id="scrubber-wrap"
          role="slider"
          aria-label="Seek video"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="0"
          tabindex="0"
        >
          <div class="scrubber-tooltip" id="scrubber-tooltip">0:00</div>
          <div class="scrubber-track">
            <div class="scrubber-buffer" id="scrubber-buffer"></div>
            <div class="scrubber-played" id="scrubber-played"></div>
            <div class="scrubber-thumb" id="scrubber-thumb"></div>
          </div>
        </div>

        <div class="controls-row">
          <div class="controls-left">
            <button type="button" class="ctrl-btn" id="ctrl-play" title="Play / Pause (Space or K)" aria-label="Play">${icon('play')}</button>
            <div class="volume-group">
              <button type="button" class="ctrl-btn" id="ctrl-mute" title="Mute / Unmute (M)" aria-label="Mute">${icon('volume')}</button>
              <input
                type="range"
                class="volume-slider"
                id="ctrl-volume"
                min="0"
                max="100"
                value="100"
                aria-label="Volume"
              />
            </div>
            <span class="time-display" id="ctrl-time">0:00 / ${formatDuration(fallbackDuration)}</span>
          </div>

          <div class="controls-right">
            <button
              type="button"
              class="ctrl-btn ctrl-btn-pill ${cleanMode ? 'active' : ''}"
              id="ctrl-clean"
              aria-pressed="${cleanMode ? 'true' : 'false'}"
              title="Clean View (C): blocks YouTube hover overlays. Turn off to click Skip Ad."
            >
              Clean
            </button>
            <label for="ctrl-speed" class="sr-only">Playback speed</label>
            <select class="speed-select" id="ctrl-speed" title="Playback speed (< / >)">
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="0.75">0.75x</option>
              <option value="1" selected>1x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
              <option value="2">2x</option>
            </select>
            <button type="button" class="ctrl-btn" id="ctrl-theater" title="Theater mode (T)" aria-label="Toggle theater mode">${icon('theater')}</button>
            <button type="button" class="ctrl-btn" id="ctrl-fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">${icon('fullscreen')}</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const root = container.querySelector('#retro-player-root');
  const host = container.querySelector('#yt-iframe-host');
  const cleanShield = container.querySelector('#player-clean-shield');
  const fallbackOverlay = container.querySelector('#player-fallback-overlay');
  const fallbackTitle = container.querySelector('#player-fallback-title');
  const fallbackMsg = container.querySelector('#player-fallback-msg');

  const scrubberWrap = container.querySelector('#scrubber-wrap');
  const scrubberBuffer = container.querySelector('#scrubber-buffer');
  const scrubberPlayed = container.querySelector('#scrubber-played');
  const scrubberThumb = container.querySelector('#scrubber-thumb');
  const scrubberTooltip = container.querySelector('#scrubber-tooltip');

  const playBtn = container.querySelector('#ctrl-play');
  const muteBtn = container.querySelector('#ctrl-mute');
  const volumeSlider = container.querySelector('#ctrl-volume');
  const timeDisplay = container.querySelector('#ctrl-time');
  const cleanBtn = container.querySelector('#ctrl-clean');
  const speedSelect = container.querySelector('#ctrl-speed');
  const theaterBtn = container.querySelector('#ctrl-theater');
  const fullscreenBtn = container.querySelector('#ctrl-fullscreen');
  const blackoutStatus = container.querySelector('#blackout-status');
  const blackoutPlayBtn = container.querySelector('#blackout-play');
  const blackoutExitBtn = container.querySelector('#blackout-exit');

  let ytPlayer = null;
  let ready = false;
  let destroyed = false;
  let isPlaying = false;
  let isAdPlaying = false;
  let extCleanerActive = false;
  let cleanerSource = 'extension';
  let fallbackMode = false;
  let fallbackMuted = false;
  let fallbackSyncInFlight = false;
  let isDraggingScrubber = false;
  let duration = Number(fallbackDuration) || 0;
  let currentTime = 0;
  let progressTimer = null;
  let blackout = false;
  let blackoutUiTimer = null;
  let touchFullscreen = false;
  let controlsTimer = null;
  let wakeLock = null;
  let wakeLockPending = false;

  const desktopApi =
    typeof window !== 'undefined' &&
    window.tubeCapsuleDesktop &&
    window.tubeCapsuleDesktop.hasWatchFallback
      ? window.tubeCapsuleDesktop
      : null;

  function onCleanerMessage(e) {
    if (destroyed) return;
    if (e.data && e.data.type === 'TUBECAPSULE_CLEANER_ACTIVE') {
      extCleanerActive = true;
      cleanerSource =
        e.data.source ||
        (window.tubeCapsuleDesktop && window.tubeCapsuleDesktop.isDesktop ? 'desktop' : 'extension');
      root.classList.add('ext-cleaner-active');
      updateCleanButtonUi();
    }
  }
  window.addEventListener('message', onCleanerMessage);

  function detectAdPlaying() {
    if (!ytPlayer || !ready) return false;
    try {
      const state = ytPlayer.getPlayerState?.();
      // Only check when player is actively playing/buffering/paused (not unstarted/ended)
      if (state === -1 || state === 0 || state === 5) return false;

      const data = ytPlayer.getVideoData?.();
      if (data && typeof data.video_id === 'string' && data.video_id.length > 0) {
        if (data.video_id !== videoId) return true;
      }

      const url = ytPlayer.getVideoUrl?.();
      if (typeof url === 'string' && url.includes('v=') && !url.includes(videoId)) {
        return true;
      }
    } catch {
      // ignore transient YT API read errors
    }
    return false;
  }

  function updateCleanButtonUi() {
    if (extCleanerActive) {
      cleanBtn.classList.remove('active', 'ad-paused');
      cleanBtn.classList.add('ext-active');
      cleanBtn.setAttribute('aria-pressed', 'true');
      if (cleanerSource === 'watch-fallback') {
        cleanBtn.textContent = 'Watch Mode';
        cleanBtn.title =
          'Playing via TubeCapsule Desktop Watch Mode (embed-restricted video automatically unlocked)';
        return;
      }
      const isDesktopCleaner = cleanerSource === 'desktop';
      cleanBtn.textContent = isDesktopCleaner ? 'Native Clean' : 'Ext Clean';
      cleanBtn.title = isDesktopCleaner
        ? 'TubeCapsule Desktop is hiding YouTube overlays natively (Skip Ad stays clickable)'
        : 'TubeCapsule Embed Cleaner is hiding YouTube overlays natively';
      return;
    }
    cleanBtn.classList.remove('ext-active');
    cleanBtn.classList.toggle('active', cleanMode && !isAdPlaying);
    cleanBtn.classList.toggle('ad-paused', cleanMode && isAdPlaying);
    cleanBtn.setAttribute('aria-pressed', cleanMode ? 'true' : 'false');
    cleanBtn.textContent = cleanMode && isAdPlaying ? 'Ad' : 'Clean';
    cleanBtn.title =
      cleanMode && isAdPlaying
        ? 'Ad detected — Clean View temporarily paused so you can click Skip Ad'
        : 'Clean View (C): blocks YouTube hover overlays. Auto-pauses during ads.';
  }

  function updateAdState() {
    const adNow = detectAdPlaying();
    if (adNow !== isAdPlaying) {
      isAdPlaying = adNow;
      root.classList.toggle('ad-playing', isAdPlaying);
      updateCleanButtonUi();
    }
  }

  function showFallback(title, message) {
    setBlackout(false);
    fallbackTitle.textContent = title;
    fallbackMsg.textContent = message;
    fallbackOverlay.hidden = false;
    root.classList.remove('awaiting-first-tap');
  }

  function updatePlayIcons() {
    playBtn.innerHTML = icon(isPlaying ? 'pause' : 'play');
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    root.classList.toggle('is-playing', isPlaying);
    blackoutPlayBtn.innerHTML = playBtn.innerHTML;
    blackoutPlayBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    syncWakeLock();
    showTouchControls(true);
  }

  function updateVolumeIcons(muted, vol) {
    if (muted || vol === 0) {
      muteBtn.innerHTML = icon('volumeMuted');
      muteBtn.setAttribute('aria-label', 'Unmute');
    } else if (vol < 50) {
      muteBtn.innerHTML = icon('volumeLow');
      muteBtn.setAttribute('aria-label', 'Mute');
    } else {
      muteBtn.innerHTML = icon('volume');
      muteBtn.setAttribute('aria-label', 'Mute');
    }
  }

  function renderProgress(cur, dur, loadedFraction) {
    const safeDur = Math.max(0, Number(dur) || 0);
    const safeCur = Math.min(Math.max(0, Number(cur) || 0), safeDur || cur || 0);
    const pct = safeDur > 0 ? Math.min(100, (safeCur / safeDur) * 100) : 0;
    const bufPct = Math.min(100, Math.max(0, (Number(loadedFraction) || 0) * 100));

    scrubberPlayed.style.width = `${pct}%`;
    scrubberThumb.style.left = `${pct}%`;
    scrubberBuffer.style.width = `${bufPct}%`;
    scrubberWrap.setAttribute('aria-valuenow', String(Math.round(pct)));
    timeDisplay.textContent = `${formatDuration(safeCur)} / ${formatDuration(safeDur)}`;
  }

  function applyFallbackState(state) {
    if (!state || !state.ready || destroyed) return;
    if (Number.isFinite(state.duration) && state.duration > 0) {
      duration = state.duration;
    }
    if (!isDraggingScrubber && Number.isFinite(state.currentTime)) {
      currentTime = state.currentTime;
    }
    isPlaying = Boolean(state.playing);
    fallbackMuted = Boolean(state.muted);
    if (Number.isFinite(state.volume)) {
      volumeSlider.value = String(state.volume);
    }
    updatePlayIcons();
    updateVolumeIcons(fallbackMuted, Number(volumeSlider.value) || 0);
    renderProgress(currentTime, duration, state.loadedFraction || 0);
  }

  function activateDesktopWatchFallback() {
    if (!desktopApi || fallbackMode || destroyed) return false;
    fallbackMode = true;
    ready = true;
    extCleanerActive = true;
    cleanerSource = 'watch-fallback';
    fallbackOverlay.hidden = true;
    root.classList.add('ext-cleaner-active');
    updateCleanButtonUi();

    if (ytPlayer && typeof ytPlayer.destroy === 'function') {
      try {
        ytPlayer.destroy();
      } catch {
        // ignore
      }
    }
    ytPlayer = null;
    window.clearInterval(progressTimer);

    host.innerHTML = '';
    const webview = document.createElement('webview');
    webview.className = 'player-fallback-webview';
    webview.setAttribute('partition', 'persist:tubecapsule');
    webview.setAttribute('src', youtubeWatchUrl);
    host.appendChild(webview);

    progressTimer = window.setInterval(syncFromPlayer, 350);
    return true;
  }

  function syncFromPlayer() {
    if (destroyed) return;
    if (fallbackMode && desktopApi) {
      if (fallbackSyncInFlight) return;
      fallbackSyncInFlight = true;
      desktopApi
        .fallbackCommand('getState')
        .then(applyFallbackState)
        .catch(() => {})
        .finally(() => {
          fallbackSyncInFlight = false;
        });
      return;
    }
    if (!ytPlayer || !ready) return;
    updateAdState();
    try {
      const d = ytPlayer.getDuration();
      if (Number.isFinite(d) && d > 0) duration = d;
      if (!isDraggingScrubber) {
        const c = ytPlayer.getCurrentTime();
        if (Number.isFinite(c)) currentTime = c;
      }
      const loaded = ytPlayer.getVideoLoadedFraction ? ytPlayer.getVideoLoadedFraction() : 0;
      renderProgress(currentTime, duration, loaded);
    } catch {
      // ignore transient YT API read errors
    }
  }

  function togglePlayPause() {
    if (fallbackMode && desktopApi) {
      desktopApi.fallbackCommand('togglePlay').then(applyFallbackState).catch(() => {});
      return;
    }
    if (!ytPlayer || !ready) return;
    const state = ytPlayer.getPlayerState();
    if (state === window.YT.PlayerState.PLAYING) {
      ytPlayer.pauseVideo();
    } else {
      ytPlayer.playVideo();
    }
  }

  function seekTo(seconds) {
    const maxSec = duration > 0 ? duration : seconds;
    const clamped = Math.min(Math.max(0, seconds), maxSec);
    if (fallbackMode && desktopApi) {
      currentTime = clamped;
      renderProgress(clamped, duration, 0);
      desktopApi.fallbackCommand('seek', clamped).then(applyFallbackState).catch(() => {});
      return;
    }
    if (!ytPlayer || !ready) return;
    currentTime = clamped;
    ytPlayer.seekTo(clamped, true);
    renderProgress(clamped, duration, ytPlayer.getVideoLoadedFraction?.() || 0);
  }

  function toggleMute() {
    if (fallbackMode && desktopApi) {
      desktopApi
        .fallbackCommand(fallbackMuted ? 'unmute' : 'mute')
        .then(applyFallbackState)
        .catch(() => {});
      return;
    }
    if (!ytPlayer || !ready) return;
    if (ytPlayer.isMuted()) {
      ytPlayer.unMute();
      const vol = ytPlayer.getVolume();
      volumeSlider.value = String(vol);
      updateVolumeIcons(false, vol);
    } else {
      ytPlayer.mute();
      updateVolumeIcons(true, 0);
    }
  }

  function setVolume(vol) {
    const clamped = Math.min(100, Math.max(0, Math.round(vol)));
    if (fallbackMode && desktopApi) {
      volumeSlider.value = String(clamped);
      updateVolumeIcons(clamped === 0, clamped);
      desktopApi.fallbackCommand('setVolume', clamped).then(applyFallbackState).catch(() => {});
      return;
    }
    if (!ytPlayer || !ready) return;
    ytPlayer.setVolume(clamped);
    if (clamped > 0 && ytPlayer.isMuted()) {
      ytPlayer.unMute();
    }
    volumeSlider.value = String(clamped);
    updateVolumeIcons(clamped === 0, clamped);
  }

  function setPlaybackRate(rate) {
    const numeric = Number.parseFloat(rate);
    if (!Number.isFinite(numeric)) return;
    if (fallbackMode && desktopApi) {
      speedSelect.value = String(numeric);
      desktopApi.fallbackCommand('setRate', numeric).then(applyFallbackState).catch(() => {});
      return;
    }
    if (!ytPlayer || !ready) return;
    ytPlayer.setPlaybackRate(numeric);
    speedSelect.value = String(numeric);
  }

  // Matches the black page behind the player to the browser's own bars.
  function setThemeBlack(enabled) {
    document.querySelector('meta[name="theme-color"]')?.remove();
    if (!enabled) return;
    const themeColor = document.createElement('meta');
    themeColor.name = 'theme-color';
    themeColor.content = '#000000';
    document.head.appendChild(themeColor);
  }

  // In touch fullscreen the controls step aside while playing so the video gets the whole
  // screen. They sit beside the video rather than over it, as YouTube requires.
  function showTouchControls(visible) {
    window.clearTimeout(controlsTimer);
    const hide = touchFullscreen && isPlaying && !visible;
    root.classList.toggle('controls-hidden', hide);
    if (touchFullscreen && isPlaying && visible) {
      controlsTimer = window.setTimeout(() => showTouchControls(isDraggingScrubber), 3500);
    }
  }

  // Phones and tablets: fill the viewport with CSS, which turns the player sideways while the
  // device is upright (see styles.css). iPhone Safari has no fullscreen API for page elements;
  // where one exists it goes on the whole page, because browsers forbid rotating the
  // fullscreen element itself.
  function setTouchFullscreen(enabled) {
    if (touchFullscreen === enabled) return;
    touchFullscreen = enabled;
    const page = document.documentElement;
    root.classList.toggle('touch-fullscreen', enabled);
    page.classList.toggle('player-touch-fullscreen', enabled);
    setThemeBlack(enabled);
    if (enabled) {
      page.requestFullscreen?.()?.catch(() => {});
    } else if (document.fullscreenElement === page) {
      document.exitFullscreen?.()?.catch(() => {});
    }
    showTouchControls(true);
  }

  // Keeps the screen on only while a video plays in blackout mode, so that once the
  // sleep timer pauses it the phone can lock itself normally.
  async function syncWakeLock() {
    const wanted = () => blackout && isPlaying && !destroyed && document.visibilityState === 'visible';
    if (!wanted()) {
      const held = wakeLock;
      wakeLock = null;
      held?.release().catch(() => {});
      return;
    }
    if (wakeLock || wakeLockPending || !navigator.wakeLock) return;
    wakeLockPending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (wanted()) {
        wakeLock = lock;
        lock.addEventListener('release', () => {
          if (wakeLock === lock) wakeLock = null;
        });
      } else {
        lock.release().catch(() => {});
      }
    } catch {
      // Denied (for example in Low Power Mode): playback still works.
    } finally {
      wakeLockPending = false;
    }
  }

  function showBlackoutUi(visible) {
    window.clearTimeout(blackoutUiTimer);
    root.classList.toggle('blackout-ui-visible', visible);
    if (visible) blackoutUiTimer = window.setTimeout(() => showBlackoutUi(false), 5000);
  }

  function setBlackout(enabled) {
    if (blackout === enabled) return;
    blackout = enabled;
    setTouchFullscreen(false);
    root.classList.toggle('blackout', enabled);
    document.documentElement.classList.toggle('player-blackout', enabled);
    setThemeBlack(enabled);
    if (enabled) {
      root.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement === root) {
      document.exitFullscreen?.().catch(() => {});
    }
    showBlackoutUi(enabled);
    syncWakeLock();
  }

  function onFullscreenChange() {
    if (document.fullscreenElement) return;
    setBlackout(false);
    setTouchFullscreen(false);
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('visibilitychange', syncWakeLock);

  function toggleFullscreen() {
    if (blackout) {
      setBlackout(false);
      return;
    }
    if (isTouch) {
      setTouchFullscreen(!touchFullscreen);
      return;
    }
    if (document.fullscreenElement === root) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      root.requestFullscreen?.().catch(() => {});
    }
  }

  function stepSpeed(delta) {
    const options = Array.from(speedSelect.options).map((o) => Number.parseFloat(o.value));
    const currentIdx = options.indexOf(Number.parseFloat(speedSelect.value));
    const nextIdx = Math.min(options.length - 1, Math.max(0, currentIdx + delta));
    setPlaybackRate(options[nextIdx]);
  }

  function calcScrubberFraction({ clientX, clientY }) {
    const rect = scrubberWrap.getBoundingClientRect();
    // Turned sideways, the bar runs down the screen instead of across it.
    const sideways = touchFullscreen && window.matchMedia('(orientation: portrait)').matches;
    const length = sideways ? rect.height : rect.width;
    const offset = sideways ? clientY - rect.top : clientX - rect.left;
    return length > 0 ? Math.min(1, Math.max(0, offset / length)) : 0;
  }

  let clickTimeout = null;

  function setCleanMode(enabled) {
    cleanMode = Boolean(enabled);
    root.classList.toggle('clean-mode', cleanMode);
    updateCleanButtonUi();
    try {
      window.localStorage.setItem(CLEAN_VIEW_KEY, cleanMode ? '1' : '0');
    } catch {
      // ignore
    }
  }

  // In blackout mode a tap only reveals or hides the small menu, so a stray touch
  // in the dark never pauses the video.
  function onBlackoutTap(e) {
    if (!blackout || e.target.closest('.blackout-ui')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'click') showBlackoutUi(!root.classList.contains('blackout-ui-visible'));
  }
  root.addEventListener('click', onBlackoutTap, true);
  root.addEventListener('dblclick', onBlackoutTap, true);
  blackoutPlayBtn.addEventListener('click', () => {
    togglePlayPause();
    showBlackoutUi(true);
  });
  blackoutExitBtn.addEventListener('click', () => setBlackout(false));

  // Event bindings
  // Using any control restarts the countdown that hides them in touch fullscreen.
  for (const type of ['pointerdown', 'pointerup', 'change']) {
    container.querySelector('#retro-controls').addEventListener(type, () => showTouchControls(true));
  }

  playBtn.addEventListener('click', togglePlayPause);

  cleanBtn.addEventListener('click', () => {
    setCleanMode(!cleanMode);
  });

  cleanShield.addEventListener('click', () => {
    window.clearTimeout(clickTimeout);
    clickTimeout = window.setTimeout(() => {
      if (touchFullscreen && isPlaying) {
        showTouchControls(root.classList.contains('controls-hidden'));
        return;
      }
      togglePlayPause();
    }, 180);
  });

  cleanShield.addEventListener('dblclick', (e) => {
    e.preventDefault();
    window.clearTimeout(clickTimeout);
    toggleFullscreen();
  });

  muteBtn.addEventListener('click', toggleMute);

  volumeSlider.addEventListener('input', (e) => {
    setVolume(Number(e.target.value));
  });

  speedSelect.addEventListener('change', (e) => {
    setPlaybackRate(e.target.value);
  });

  theaterBtn.addEventListener('click', () => {
    const active = onToggleTheater();
    theaterBtn.classList.toggle('active', Boolean(active));
  });

  fullscreenBtn.addEventListener('click', toggleFullscreen);

  scrubberWrap.addEventListener('pointermove', (e) => {
    const frac = calcScrubberFraction(e);
    scrubberTooltip.style.left = `${frac * 100}%`;
    scrubberTooltip.textContent = formatDuration(frac * duration);
    if (isDraggingScrubber) {
      currentTime = frac * duration;
      renderProgress(currentTime, duration, ytPlayer?.getVideoLoadedFraction?.() || 0);
    }
  });

  scrubberWrap.addEventListener('pointerdown', (e) => {
    isDraggingScrubber = true;
    scrubberWrap.setPointerCapture?.(e.pointerId);
    const frac = calcScrubberFraction(e);
    currentTime = frac * duration;
    renderProgress(currentTime, duration, ytPlayer?.getVideoLoadedFraction?.() || 0);
  });

  scrubberWrap.addEventListener('pointerup', (e) => {
    if (!isDraggingScrubber) return;
    isDraggingScrubber = false;
    scrubberWrap.releasePointerCapture?.(e.pointerId);
    const frac = calcScrubberFraction(e);
    seekTo(frac * duration);
  });

  scrubberWrap.addEventListener('pointercancel', () => {
    isDraggingScrubber = false;
  });

  // Keyboard shortcuts handler (ignored inside text fields)
  function onKeyDown(e) {
    if (destroyed) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key;
    if (key === ' ' || key === 'k' || key === 'K') {
      e.preventDefault();
      togglePlayPause();
    } else if (key === 'c' || key === 'C') {
      e.preventDefault();
      setCleanMode(!cleanMode);
    } else if (key === 'j' || key === 'J') {
      e.preventDefault();
      seekTo(currentTime - 10);
    } else if (key === 'l' || key === 'L') {
      e.preventDefault();
      seekTo(currentTime + 10);
    } else if (key === 'ArrowLeft') {
      e.preventDefault();
      seekTo(currentTime - 5);
    } else if (key === 'ArrowRight') {
      e.preventDefault();
      seekTo(currentTime + 5);
    } else if (key === 'ArrowUp') {
      e.preventDefault();
      setVolume(Number(volumeSlider.value) + 5);
    } else if (key === 'ArrowDown') {
      e.preventDefault();
      setVolume(Number(volumeSlider.value) - 5);
    } else if (key === 'm' || key === 'M') {
      e.preventDefault();
      toggleMute();
    } else if (key === 'b' || key === 'B') {
      e.preventDefault();
      setBlackout(!blackout);
    } else if (key === 'Escape' && blackout) {
      setBlackout(false);
    } else if (key === 'f' || key === 'F') {
      e.preventDefault();
      toggleFullscreen();
    } else if (key === 't' || key === 'T') {
      e.preventDefault();
      const active = onToggleTheater();
      theaterBtn.classList.toggle('active', Boolean(active));
    } else if (key === '<') {
      e.preventDefault();
      stepSpeed(-1);
    } else if (key === '>') {
      e.preventDefault();
      stepSpeed(1);
    } else if (/^[0-9]$/.test(key) && duration > 0) {
      e.preventDefault();
      seekTo((Number(key) / 10) * duration);
    }
  }

  window.addEventListener('keydown', onKeyDown);

  // Always mount the YouTube IFrame Player in the user's browser and let YouTube's
  // onError callback (101/150/etc.) trigger the fallback if embedding is truly disabled.
  loadYouTubeIframeApi()
    .then((YT) => {
      if (destroyed) return;
      const playerVars = {
        autoplay: isTouch ? 0 : 1,
        controls: 0,
        rel: 0,
        modestbranding: 1,
        iv_load_policy: 3,
        playsinline: 1,
        disablekb: 1,
        enablejsapi: 1
      };
      if (window.location.origin && window.location.origin.startsWith('http')) {
        playerVars.origin = window.location.origin;
      }

      ytPlayer = new YT.Player(host, {
        videoId,
        playerVars,
        events: {
          onReady: (ev) => {
            if (destroyed) return;
            ready = true;
            const d = ev.target.getDuration?.();
            if (Number.isFinite(d) && d > 0) duration = d;
            const vol = ev.target.getVolume?.() ?? 100;
            volumeSlider.value = String(vol);
            updateVolumeIcons(ev.target.isMuted?.() || false, vol);
            renderProgress(0, duration, 0);
            progressTimer = window.setInterval(syncFromPlayer, 250);
            if (isTouch) return;
            try {
              ev.target.playVideo?.();
            } catch {
              // ignore autoplay restrictions on web browsers
            }
          },
          onStateChange: (ev) => {
            if (destroyed) return;
            const state = ev.data;
            isPlaying = state === YT.PlayerState.PLAYING;
            if (isPlaying) root.classList.remove('awaiting-first-tap');
            updatePlayIcons();
            syncFromPlayer();
          },
          onError: (ev) => {
            if (destroyed) return;
            // On TubeCapsule Desktop, automatically play embed-restricted videos
            // (error 101/150/5) inside the full-bleed native Watch Mode fallback.
            if ((ev.data === 101 || ev.data === 150 || ev.data === 5) && activateDesktopWatchFallback()) {
              return;
            }
            const msg =
              EMBED_ERROR_MESSAGES[ev.data] ||
              `Playback error (code ${ev.data}). This video may restrict embedded playback.`;
            if ([100, 101, 150].includes(ev.data)) onEmbedBlocked(videoId);
            showFallback('Cannot play video in embedded player', msg);
          }
        }
      });
    })
    .catch((err) => {
      if (destroyed) return;
      showFallback(
        'YouTube player could not load',
        err?.message || 'Unable to load the YouTube IFrame Player API. Open this video directly on YouTube.'
      );
    });

  return {
    seekTo,
    togglePlayPause,
    enterBlackout: () => setBlackout(true),
    setSleepStatus(text) {
      blackoutStatus.textContent = text;
    },
    pause() {
      if (fallbackMode && desktopApi) {
        if (isPlaying) togglePlayPause();
      } else if (ytPlayer && ready) {
        ytPlayer.pauseVideo();
      }
    },
    destroy() {
      destroyed = true;
      setTouchFullscreen(false);
      setBlackout(false);
      window.clearTimeout(blackoutUiTimer);
      window.clearTimeout(controlsTimer);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', syncWakeLock);
      window.clearInterval(progressTimer);
      window.clearTimeout(clickTimeout);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onCleanerMessage);
      if (ytPlayer && typeof ytPlayer.destroy === 'function') {
        try {
          ytPlayer.destroy();
        } catch {
          // ignore
        }
      }
      ytPlayer = null;
    }
  };
}
