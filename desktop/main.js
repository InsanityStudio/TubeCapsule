/**
 * TubeCapsule Desktop - Electron Main Process
 *
 * Features:
 * 1. Serves the existing web/ frontend over a local 127.0.0.1 HTTP server
 *    reusing the live Cloudflare Worker (web/config.js).
 * 2. Automatically injects overlay-hiding CSS into every youtube.com/embed/*
 *    and youtube-nocookie.com/embed/* subframe and notifies the retro player
 *    with TUBECAPSULE_CLEANER_ACTIVE (keeping Skip Ad clickable).
 * 3. Built-in YouTube Premium sign-in using a shared persistent session
 *    (persist:tubecapsule) with third-party cookies allowed for YouTube embeds,
 *    plus Sign Out that preserves TubeCapsule localStorage (Favorites & History).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, Menu, session, shell, webFrameMain } = require('electron');

const {
  SESSION_PARTITION,
  YOUTUBE_SIGNIN_URL,
  buildCleanChromeUserAgent,
  buildSignInUserAgent,
  hasYouTubeAuthCookies,
  isGoogleOrYouTubeAuthDomain,
  isPostSignInYouTubeUrl
} = require('./auth-helpers');
const {
  WATCH_FALLBACK_CSS,
  buildFrameInjectionScript,
  isYouTubeEmbedUrl,
  isYouTubeWatchUrl
} = require('./embed-cleaner');
const { resolveWebDir, startStaticServer } = require('./static-server');

// Allow YouTube/Google session cookies inside cross-site youtube.com/embed/* iframes
// so a signed-in YouTube Premium account plays embedded videos ad-free.
app.commandLine.appendSwitch(
  'disable-features',
  'ThirdPartyStoragePartitioning,TrackingProtection3pcd,SameSiteByDefaultCookies,CookiesWithoutSameSiteMustBeSecure'
);

// Allow videos to autostart immediately with sound when opening a watch page
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const ALLOWED_WORKER_PORTS = new Set([4173, 5173, 8080]);
const FRAME_INJECTION_SCRIPT = buildFrameInjectionScript();
const CLEAN_USER_AGENT = buildCleanChromeUserAgent();
const SIGNIN_USER_AGENT = buildSignInUserAgent();

app.userAgentFallback = CLEAN_USER_AGENT;

let mainWindow = null;
let loginWindow = null;
let loginWebContentsId = null;
let activeFallbackWebContents = null;
let localServer = null;
let activeSession = null;

function getAppIconPath() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  return fs.existsSync(iconPath) ? iconPath : undefined;
}

function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function getAuthStatus() {
  if (!activeSession) {
    return { signedIn: false };
  }
  try {
    const ytCookies = await activeSession.cookies.get({ domain: 'youtube.com' });
    const googleCookies = await activeSession.cookies.get({ domain: 'google.com' });
    const signedIn =
      hasYouTubeAuthCookies(ytCookies) || hasYouTubeAuthCookies(googleCookies);
    return { signedIn };
  } catch {
    return { signedIn: false };
  }
}

function broadcastAuthStatus(status) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:auth-changed', status);
  }
}

async function clearYouTubeAuthSession() {
  if (!activeSession) {
    return { signedIn: false };
  }

  const allCookies = await activeSession.cookies.get({});
  const removals = [];

  for (const cookie of allCookies) {
    if (!isGoogleOrYouTubeAuthDomain(cookie.domain)) {
      continue;
    }
    const cleanDomain = String(cookie.domain || '').replace(/^\./, '');
    const protocol = cookie.secure ? 'https' : 'http';
    const cookiePath = cookie.path || '/';
    const cookieUrl = `${protocol}://${cleanDomain}${cookiePath}`;
    removals.push(
      activeSession.cookies.remove(cookieUrl, cookie.name).catch(() => {})
    );
  }

  await Promise.all(removals);
  await activeSession.cookies.flushStore().catch(() => {});

  const status = await getAuthStatus();
  broadcastAuthStatus(status);
  return status;
}

function openYouTubeSignInWindow() {
  return new Promise((resolve) => {
    if (loginWindow && !loginWindow.isDestroyed()) {
      loginWindow.focus();
      loginWindow.once('closed', async () => {
        const status = await getAuthStatus();
        broadcastAuthStatus(status);
        resolve(status);
      });
      return;
    }

    const win = new BrowserWindow({
      width: 520,
      height: 700,
      minWidth: 420,
      minHeight: 540,
      parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      title: 'Sign in to YouTube - TubeCapsule',
      icon: getAppIconPath(),
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: SESSION_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    loginWindow = win;
    loginWebContentsId = win.webContents.id;
    win.removeMenu();
    win.webContents.setUserAgent(SIGNIN_USER_AGENT);

    let closingAfterLogin = false;

    async function checkLoginCompletion(url) {
      if (closingAfterLogin || win.isDestroyed()) return;
      if (!isPostSignInYouTubeUrl(url)) return;

      const status = await getAuthStatus();
      if (status.signedIn) {
        closingAfterLogin = true;
        await activeSession.cookies.flushStore().catch(() => {});
        broadcastAuthStatus(status);
        if (!win.isDestroyed()) {
          win.close();
        }
      }
    }

    win.webContents.on('did-navigate', (_event, url) => {
      checkLoginCompletion(url);
    });

    win.webContents.on('did-navigate-in-page', (_event, url) => {
      checkLoginCompletion(url);
    });

    win.on('closed', async () => {
      if (loginWindow === win) {
        loginWindow = null;
        loginWebContentsId = null;
      }
      const status = await getAuthStatus();
      broadcastAuthStatus(status);
      resolve(status);
    });

    win.loadURL(YOUTUBE_SIGNIN_URL, { userAgent: SIGNIN_USER_AGENT });
  });
}

function configureSession(ses, serverOrigin, serverPort) {
  ses.setUserAgent(CLEAN_USER_AGENT);

  const needsWorkerCorsBridge = !ALLOWED_WORKER_PORTS.has(serverPort);

  // Single onBeforeSendHeaders handler so login-window header normalization
  // and Worker CORS bridging never overwrite each other.
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...details.requestHeaders };

    // Inside the dedicated Sign-In window, use a clean Firefox UA and remove
    // Chromium Sec-CH-UA client hint headers so Google Sign-In does not block
    // authentication with "This browser or app may not be secure".
    if (loginWebContentsId !== null && details.webContentsId === loginWebContentsId) {
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (lower.startsWith('sec-ch-ua')) {
          delete headers[key];
        } else if (lower === 'user-agent') {
          headers[key] = SIGNIN_USER_AGENT;
        }
      }
    }

    // If all preferred Worker-allowlisted ports (4173, 5173, 8080) were busy and
    // we fell back to an ephemeral port, bridge CORS cleanly for Worker API calls.
    if (needsWorkerCorsBridge && details.url.includes('.workers.dev/')) {
      if (headers.Origin === serverOrigin) {
        headers.Origin = 'http://127.0.0.1:4173';
      } else if (headers.origin === serverOrigin) {
        headers.origin = 'http://127.0.0.1:4173';
      }
    }

    callback({ requestHeaders: headers });
  });

  if (needsWorkerCorsBridge) {
    const workerFilter = { urls: ['https://*.workers.dev/*'] };
    ses.webRequest.onHeadersReceived(workerFilter, (details, callback) => {
      const responseHeaders = { ...details.responseHeaders };
      const existingKey = Object.keys(responseHeaders).find(
        (k) => k.toLowerCase() === 'access-control-allow-origin'
      );
      if (existingKey) {
        responseHeaders[existingKey] = [serverOrigin];
      }
      callback({ responseHeaders });
    });
  }
}

function attachEmbedCleaner(webContents) {
  function injectIntoFrame(frame) {
    if (!frame || frame.isDestroyed()) return;
    if (!isYouTubeEmbedUrl(frame.url)) return;

    frame.executeJavaScript(FRAME_INJECTION_SCRIPT).catch(() => {
      // Frame may have navigated or been torn down before injection completed
    });
  }

  webContents.on(
    'did-frame-navigate',
    (_event, _url, _httpCode, _httpText, isMainFrame, frameProcessId, frameRoutingId) => {
      if (isMainFrame) return;
      const frame = webFrameMain.fromId(frameProcessId, frameRoutingId);
      injectIntoFrame(frame);
    }
  );

  webContents.on(
    'did-frame-finish-load',
    (_event, isMainFrame, frameProcessId, frameRoutingId) => {
      if (isMainFrame) return;
      const frame = webFrameMain.fromId(frameProcessId, frameRoutingId);
      injectIntoFrame(frame);
    }
  );
}

function buildAppMenu() {
  // Disable the application menu bar completely on Windows/Linux so pressing
  // Alt never pops open a File/Edit/View menu bar.
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }

  const template = [
    { role: 'appMenu' },
    { role: 'editMenu' },
    { role: 'windowMenu' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const webDir = resolveWebDir({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    baseDir: __dirname
  });

  localServer = await startStaticServer(webDir);
  activeSession = session.fromPartition(SESSION_PARTITION);
  configureSession(activeSession, localServer.origin, localServer.port);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'TubeCapsule Desktop',
    icon: getAppIconPath(),
    autoHideMenuBar: true,
    backgroundColor: '#111111',
    webPreferences: {
      partition: SESSION_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true
    }
  });

  mainWindow.removeMenu();
  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setUserAgent(CLEAN_USER_AGENT);
  attachEmbedCleaner(mainWindow.webContents);

  // Keep useful shortcuts (Ctrl+R / F5 reload, F11 fullscreen, F12 / Ctrl+Shift+I DevTools)
  // working even with the Alt menu bar completely disabled.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = (input.key || '').toLowerCase();
    if ((input.control || input.meta) && !input.alt && key === 'r') {
      event.preventDefault();
      if (input.shift) {
        mainWindow.webContents.reloadIgnoringCache();
      } else {
        mainWindow.webContents.reload();
      }
    } else if (key === 'f5') {
      event.preventDefault();
      mainWindow.webContents.reload();
    } else if (key === 'f11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (key === 'f12' || ((input.control || input.meta) && input.shift && key === 'i')) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    }
  });

  // Strictly lock <webview> attachments to YouTube watch URLs using our shared session
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    if (!isYouTubeWatchUrl(params.src)) {
      event.preventDefault();
      return;
    }
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.partition = SESSION_PARTITION;
  });

  // Open target="_blank" links (such as "Open on YouTube") in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(localServer.origin);
}

async function runFallbackVideoCommand(cmd, value) {
  if (!activeFallbackWebContents || activeFallbackWebContents.isDestroyed()) {
    return { ready: false };
  }
  const safeCmd = String(cmd || 'getState');
  const safeVal = Number.isFinite(Number(value)) ? Number(value) : 0;

  const script = `(function () {
    var v = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (!v) return { ready: false };
    var cmd = ${JSON.stringify(safeCmd)};
    var val = ${JSON.stringify(safeVal)};

    if (cmd === 'play') {
      v.play().catch(function () {});
    } else if (cmd === 'pause') {
      v.pause();
    } else if (cmd === 'togglePlay') {
      if (v.paused) { v.play().catch(function () {}); } else { v.pause(); }
    } else if (cmd === 'seek') {
      var dur = Number.isFinite(v.duration) ? v.duration : val;
      v.currentTime = Math.min(Math.max(0, val), dur || val);
    } else if (cmd === 'setVolume') {
      var norm = Math.min(1, Math.max(0, val / 100));
      v.volume = norm;
      if (norm > 0 && v.muted) v.muted = false;
    } else if (cmd === 'mute') {
      v.muted = true;
    } else if (cmd === 'unmute') {
      v.muted = false;
    } else if (cmd === 'setRate') {
      if (val >= 0.25 && val <= 4) v.playbackRate = val;
    }

    var duration = Number.isFinite(v.duration) ? v.duration : 0;
    var currentTime = Number.isFinite(v.currentTime) ? v.currentTime : 0;
    var loadedFraction = 0;
    try {
      if (duration > 0 && v.buffered && v.buffered.length > 0) {
        loadedFraction = Math.min(1, v.buffered.end(v.buffered.length - 1) / duration);
      }
    } catch (_) {}

    var playerEl = document.querySelector('#movie_player, .html5-video-player');
    var isAd = Boolean(playerEl && playerEl.classList.contains('ad-showing'));

    return {
      ready: true,
      playing: !v.paused && !v.ended,
      currentTime: currentTime,
      duration: duration,
      volume: Math.round((Number.isFinite(v.volume) ? v.volume : 1) * 100),
      muted: Boolean(v.muted),
      loadedFraction: loadedFraction,
      isAd: isAd
    };
  })();`;

  try {
    return await activeFallbackWebContents.executeJavaScript(script, true);
  } catch {
    return { ready: false };
  }
}

function attachWatchFallbackLifecycle() {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;

    activeFallbackWebContents = contents;
    contents.setUserAgent(CLEAN_USER_AGENT);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));

    function cleanWatchView() {
      if (contents.isDestroyed()) return;
      if (!isYouTubeWatchUrl(contents.getURL())) return;
      contents.insertCSS(WATCH_FALLBACK_CSS).catch(() => {});
      contents
        .executeJavaScript(
          `(function () {
            window.dispatchEvent(new Event('resize'));
            var v = document.querySelector('video.html5-main-video') || document.querySelector('video');
            if (v) {
              v.style.setProperty('width', '100%', 'important');
              v.style.setProperty('height', '100%', 'important');
              v.style.setProperty('left', '0px', 'important');
              v.style.setProperty('top', '0px', 'important');
              if (v.paused) { v.play().catch(function () {}); }
            }
          })();`,
          true
        )
        .catch(() => {});
    }

    contents.on('dom-ready', cleanWatchView);
    contents.on('did-navigate', cleanWatchView);
    contents.on('did-finish-load', cleanWatchView);
    contents.on('destroyed', () => {
      if (activeFallbackWebContents === contents) {
        activeFallbackWebContents = null;
      }
    });
  });
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-auth-status', async () => getAuthStatus());

  ipcMain.handle('desktop:sign-in', async () => openYouTubeSignInWindow());

  ipcMain.handle('desktop:sign-out', async () => clearYouTubeAuthSession());

  ipcMain.handle('desktop:fallback-cmd', async (_event, payload) => {
    const cmd = payload && typeof payload === 'object' ? payload.cmd : 'getState';
    const value = payload && typeof payload === 'object' ? payload.value : 0;
    return runFallbackVideoCommand(cmd, value);
  });

  ipcMain.handle('desktop:open-external', async (_event, url) => {
    if (isSafeExternalUrl(url)) {
      await shell.openExternal(url);
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildAppMenu();
    attachWatchFallbackLifecycle();
    registerIpcHandlers();
    await createMainWindow();

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (localServer) {
      localServer.close().catch(() => {});
      localServer = null;
    }
  });
}
