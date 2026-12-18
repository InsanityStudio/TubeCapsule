'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

const {
  EMBED_CLEANER_CSS,
  STYLE_ID,
  WATCH_FALLBACK_CSS,
  buildFrameInjectionScript,
  isYouTubeEmbedUrl,
  isYouTubeWatchUrl
} = require('../embed-cleaner');
const {
  SESSION_PARTITION,
  buildCleanChromeUserAgent,
  buildSignInUserAgent,
  hasYouTubeAuthCookies,
  isGoogleOrYouTubeAuthDomain,
  isPostSignInYouTubeUrl
} = require('../auth-helpers');
const {
  resolveSafeFilePath,
  resolveWebDir,
  startStaticServer
} = require('../static-server');

test('isYouTubeEmbedUrl matches youtube.com and youtube-nocookie.com embed frames only', () => {
  assert.equal(isYouTubeEmbedUrl('https://www.youtube.com/embed/jNQXAC9IVRw?enablejsapi=1'), true);
  assert.equal(isYouTubeEmbedUrl('https://youtube.com/embed/dQw4w9WgXcQ'), true);
  assert.equal(isYouTubeEmbedUrl('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw'), true);
  assert.equal(isYouTubeEmbedUrl('https://youtube-nocookie.com/embed/jNQXAC9IVRw'), true);

  assert.equal(isYouTubeEmbedUrl('https://www.youtube.com/watch?v=jNQXAC9IVRw'), false);
  assert.equal(isYouTubeEmbedUrl('https://evil-youtube.com/embed/jNQXAC9IVRw'), false);
  assert.equal(isYouTubeEmbedUrl('https://accounts.google.com/ServiceLogin'), false);
  assert.equal(isYouTubeEmbedUrl('javascript:alert(1)'), false);
  assert.equal(isYouTubeEmbedUrl(''), false);

  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/watch?v=-rey3m8SWQI'), true);
  assert.equal(isYouTubeWatchUrl('https://youtube.com/watch?v=jNQXAC9IVRw'), true);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/embed/jNQXAC9IVRw'), false);
  assert.equal(isYouTubeWatchUrl('https://evil-youtube.com/watch?v=jNQXAC9IVRw'), false);
  assert.equal(isYouTubeWatchUrl('https://www.youtube.com/watch'), false);
  assert.ok(WATCH_FALLBACK_CSS.includes('#movie_player'));
  assert.ok(WATCH_FALLBACK_CSS.includes('#masthead-container'));
});

test('EMBED_CLEANER_CSS hides forced overlays without hiding Skip Ad controls', () => {
  const expectedSelectors = [
    '.ytp-chrome-top',
    '.ytp-watch-later-button',
    '.ytp-share-button',
    '.ytp-pause-overlay',
    '.ytp-watermark',
    '.ytp-ce-element',
    '.ytp-chrome-bottom'
  ];
  for (const selector of expectedSelectors) {
    assert.ok(EMBED_CLEANER_CSS.includes(selector), `Missing selector: ${selector}`);
  }

  // Must never hide ad skip controls
  assert.equal(EMBED_CLEANER_CSS.includes('skip-button'), false);
  assert.equal(EMBED_CLEANER_CSS.includes('skip-ad'), false);

  const script = buildFrameInjectionScript();
  assert.ok(script.includes(STYLE_ID));
  assert.ok(script.includes('TUBECAPSULE_CLEANER_ACTIVE'));
  // Ensure generated script has valid JavaScript syntax
  assert.doesNotThrow(() => new Function(script));
});

test('YouTube auth cookie and session helpers behave accurately', () => {
  assert.equal(SESSION_PARTITION, 'persist:tubecapsule');

  const now = 1_800_000_000;
  assert.equal(hasYouTubeAuthCookies([], now), false);
  assert.equal(
    hasYouTubeAuthCookies(
      [
        { name: 'VISITOR_INFO1_LIVE', value: 'abcdef123456', expirationDate: now + 3600 },
        { name: 'PREF', value: 'tz=UTC', expirationDate: now + 3600 }
      ],
      now
    ),
    false
  );
  assert.equal(
    hasYouTubeAuthCookies(
      [{ name: '__Secure-3PSID', value: 'expired_token_value', expirationDate: now - 10 }],
      now
    ),
    false
  );
  assert.equal(
    hasYouTubeAuthCookies(
      [{ name: '__Secure-3PSID', value: 'valid_token_123456', expirationDate: now + 3600 }],
      now
    ),
    true
  );

  assert.equal(isGoogleOrYouTubeAuthDomain('.youtube.com'), true);
  assert.equal(isGoogleOrYouTubeAuthDomain('accounts.google.com'), true);
  assert.equal(isGoogleOrYouTubeAuthDomain('127.0.0.1'), false);
  assert.equal(isGoogleOrYouTubeAuthDomain('localhost'), false);

  assert.equal(isPostSignInYouTubeUrl('https://www.youtube.com/'), true);
  assert.equal(isPostSignInYouTubeUrl('https://www.youtube.com/feed/subscriptions'), true);
  assert.equal(isPostSignInYouTubeUrl('https://www.youtube.com/signin?action_handle_signin=true'), false);
  assert.equal(isPostSignInYouTubeUrl('https://accounts.google.com/ServiceLogin'), false);

  const uaWin = buildCleanChromeUserAgent('win32', '135.0.0.0');
  const uaMac = buildCleanChromeUserAgent('darwin', '135.0.0.0');
  assert.equal(uaWin.includes('Electron'), false);
  assert.ok(uaWin.includes('Chrome/135.0.0.0'));
  assert.equal(uaMac.includes('Electron'), false);
  assert.ok(uaMac.includes('Macintosh'));

  const signInUa = buildSignInUserAgent('win32');
  assert.equal(signInUa.includes('Electron'), false);
  assert.equal(signInUa.includes('Chrome'), false);
  assert.ok(signInUa.includes('Firefox/'));
});

test('static-server blocks path traversal and serves web/ files over 127.0.0.1', async () => {
  const webDir = resolveWebDir({ isPackaged: false, baseDir: path.resolve(__dirname, '..') });
  assert.equal(resolveSafeFilePath(webDir, '/../desktop/main.js'), null);
  assert.equal(resolveSafeFilePath(webDir, '/%2e%2e/worker/wrangler.toml'), null);
  assert.ok(resolveSafeFilePath(webDir, '/').endsWith('index.html'));

  const serverInfo = await startStaticServer(webDir, [0]);
  try {
    const fetchLocal = (urlPath) =>
      new Promise((resolve, reject) => {
        http
          .get(`${serverInfo.origin}${urlPath}`, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              body += chunk;
            });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
          })
          .on('error', reject);
      });

    const home = await fetchLocal('/');
    assert.equal(home.status, 200);
    assert.ok(home.headers['content-type'].includes('text/html'));
    assert.ok(home.body.includes('TubeCapsule'));
    assert.ok(home.body.includes('desktop-auth-controls'));

    const cfg = await fetchLocal('/config.js');
    assert.equal(cfg.status, 200);
    assert.ok(cfg.headers['content-type'].includes('application/javascript'));
    assert.ok(cfg.body.includes('tubecapsule.a225tunc.workers.dev'));

    const missing = await fetchLocal('/does-not-exist.xyz');
    assert.equal(missing.status, 404);
  } finally {
    await serverInfo.close();
  }
});
