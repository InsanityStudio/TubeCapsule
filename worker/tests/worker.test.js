import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDateBounds,
  buildFilteredQuery,
  formatDuration,
  isValidVideoId,
  normalizeYearRange,
  parseClockDurationToSeconds,
  parseIsoDurationToSeconds,
  parseViewCount,
  stripDateFilters
} from '../src/date-utils.js';
import { evaluateCorsOrigin } from '../src/cors.js';
import { createWorkerHandler } from '../src/index.js';

test('normalizeYearRange clamps and swaps out-of-order bounds', () => {
  assert.deepEqual(normalizeYearRange(2014, 2010, 2026), { startYear: 2010, endYear: 2014 });
  assert.deepEqual(normalizeYearRange(1999, 2099, 2026), { startYear: 2005, endYear: 2026 });
  assert.deepEqual(normalizeYearRange(null, undefined, 2026), { startYear: 2005, endYear: 2026 });
});

test('buildDateBounds and buildFilteredQuery format YouTube date filters cleanly', () => {
  const bounds = buildDateBounds(2005, 2009, 2026);
  assert.equal(bounds.publishedAfter, '2005-01-01T00:00:00Z');
  assert.equal(bounds.publishedBefore, '2009-12-31T23:59:59Z');
  assert.equal(bounds.dateFilterClause, 'after:2005-01-01 before:2009-12-31');

  assert.equal(
    buildFilteredQuery('minecraft after:2020-01-01 before:2022', 2010, 2014, 2026),
    'minecraft after:2010-01-01 before:2014-12-31'
  );
  assert.equal(stripDateFilters('halo after:2007-01-01'), 'halo');
});

test('duration, view count, and videoId helpers parse correctly', () => {
  assert.equal(parseIsoDurationToSeconds('PT1H2M35S'), 3755);
  assert.equal(parseIsoDurationToSeconds('PT3M33S'), 213);
  assert.equal(parseClockDurationToSeconds('4:13'), 253);
  assert.equal(parseClockDurationToSeconds('1:02:05'), 3725);
  assert.equal(formatDuration(213), '3:33');
  assert.equal(formatDuration(3725), '1:02:05');
  assert.equal(parseViewCount('7.9M views'), 7900000);
  assert.equal(parseViewCount('420K views'), 420000);
  assert.equal(parseViewCount('1,234 views'), 1234);
  assert.equal(isValidVideoId('jNQXAC9IVRw'), true);
  assert.equal(isValidVideoId('short'), false);
});

test('evaluateCorsOrigin enforces strict ALLOWED_ORIGINS allowlist', () => {
  const envOrigins = 'https://insanitystudio.github.io, http://localhost:8080/';
  assert.deepEqual(evaluateCorsOrigin('https://insanitystudio.github.io', envOrigins), {
    allowed: true,
    allowOriginHeader: 'https://insanitystudio.github.io'
  });
  assert.deepEqual(evaluateCorsOrigin('http://localhost:8080', envOrigins), {
    allowed: true,
    allowOriginHeader: 'http://localhost:8080'
  });
  assert.deepEqual(evaluateCorsOrigin('https://evil.example.com', envOrigins), {
    allowed: false,
    allowOriginHeader: null
  });
  assert.deepEqual(evaluateCorsOrigin(null, envOrigins), {
    allowed: true,
    allowOriginHeader: null
  });
});

test('Worker /api/health, OPTIONS preflight, and strict CORS rejection', async () => {
  const worker = createWorkerHandler();
  const env = {
    ALLOWED_ORIGINS: 'https://insanitystudio.github.io,http://localhost:8080',
    API_MODE: 'auto'
  };

  // Preflight allowed
  const preflightOk = await worker.fetch(
    new Request('https://worker.example/api/search', {
      method: 'OPTIONS',
      headers: { Origin: 'https://insanitystudio.github.io' }
    }),
    env
  );
  assert.equal(preflightOk.status, 204);
  assert.equal(
    preflightOk.headers.get('Access-Control-Allow-Origin'),
    'https://insanitystudio.github.io'
  );

  // Blocked origin
  const blocked = await worker.fetch(
    new Request('https://worker.example/api/health', {
      headers: { Origin: 'https://unauthorized.example' }
    }),
    env
  );
  assert.equal(blocked.status, 403);

  // Health endpoint
  const healthRes = await worker.fetch(
    new Request('https://worker.example/api/health', {
      headers: { Origin: 'http://localhost:8080' }
    }),
    env
  );
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8080');
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, 'ok');
  assert.equal(healthBody.mode, 'innertube');
  assert.equal(healthBody.apiKeyConfigured, false);
});

test('Worker /api/search uses YouTube Data API v3 when YOUTUBE_API_KEY is configured', async () => {
  const capturedUrls = [];
  const mockFetch = async (url) => {
    capturedUrls.push(String(url));
    if (String(url).includes('/search?')) {
      return new Response(
        JSON.stringify({
          nextPageToken: 'NEXT_PAGE_123',
          items: [
            {
              id: { videoId: 'jNQXAC9IVRw' },
              snippet: { title: 'Me at the zoo', channelTitle: 'jawed' }
            },
            {
              id: { videoId: 'dMH0bHeiRNg' },
              snippet: { title: 'Evolution of Dance', channelTitle: 'Judson Laipply' }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        items: [
          {
            id: 'jNQXAC9IVRw',
            snippet: {
              title: 'Me at the zoo',
              channelTitle: 'jawed',
              publishedAt: '2005-04-24T03:31:52Z',
              description: 'First video'
            },
            contentDetails: { duration: 'PT19S' },
            statistics: { viewCount: '348000000' },
            status: { embeddable: true }
          },
          {
            id: 'dMH0bHeiRNg',
            snippet: {
              title: 'Evolution of Dance',
              channelTitle: 'Judson Laipply',
              publishedAt: '2006-04-06T21:30:53Z',
              description: 'Longer dance video'
            },
            contentDetails: { duration: 'PT6M0S' },
            statistics: { viewCount: '315000000' },
            status: { embeddable: true }
          }
        ]
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const worker = createWorkerHandler({ fetchImpl: mockFetch });
  const env = {
    ALLOWED_ORIGINS: 'https://insanitystudio.github.io',
    YOUTUBE_API_KEY: 'test-key-123',
    API_MODE: 'auto'
  };

  const res = await worker.fetch(
    new Request(
      'https://worker.example/api/search?q=zoo&startYear=2005&endYear=2009&shorts=1',
      { headers: { Origin: 'https://insanitystudio.github.io' } }
    ),
    env
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.source, 'youtube_api');
  assert.equal(body.continuation, 'NEXT_PAGE_123');
  assert.equal(body.dateFilter, 'after:2005-01-01 before:2009-12-31');
  // Shorts filter (< 240s) should exclude the 6-minute video
  assert.equal(body.videos.length, 1);
  assert.equal(body.videos[0].id, 'jNQXAC9IVRw');
  assert.equal(body.videos[0].durationText, '0:19');

  assert.ok(capturedUrls[0].includes('publishedAfter=2005-01-01T00%3A00%3A00Z'));
  assert.ok(capturedUrls[0].includes('publishedBefore=2009-12-31T23%3A59%3A59Z'));
  assert.ok(capturedUrls[0].includes('videoDuration=short'));
});

test('Worker /api/video validates ID and returns metadata', async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        videoDetails: {
          videoId: 'jNQXAC9IVRw',
          title: 'Me at the zoo',
          author: 'jawed',
          lengthSeconds: '19',
          viewCount: '348000000',
          shortDescription: 'San Diego Zoo'
        },
        microformat: {
          playerMicroformatRenderer: {
            publishDate: '2005-04-24'
          }
        },
        playabilityStatus: {
          status: 'OK',
          playableInEmbed: true
        }
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const worker = createWorkerHandler({ fetchImpl: mockFetch });
  const env = {
    ALLOWED_ORIGINS: 'http://localhost:8080',
    API_MODE: 'innertube'
  };

  const invalidRes = await worker.fetch(
    new Request('https://worker.example/api/video?id=bad'),
    env
  );
  assert.equal(invalidRes.status, 400);

  const okRes = await worker.fetch(
    new Request('https://worker.example/api/video?id=jNQXAC9IVRw', {
      headers: { Origin: 'http://localhost:8080' }
    }),
    env
  );
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.source, 'innertube');
  assert.equal(body.video.id, 'jNQXAC9IVRw');
  assert.equal(body.video.embeddable, true);
});

test('Worker edge cache caches search responses and preserves per-origin CORS headers', async () => {
  const store = new Map();
  const prevCaches = globalThis.caches;
  globalThis.caches = {
    default: {
      async match(req) {
        const hit = store.get(req.url);
        return hit ? hit.clone() : undefined;
      },
      async put(req, res) {
        store.set(req.url, res.clone());
      }
    }
  };

  let fetchCalls = 0;
  const mockFetch = async () => {
    fetchCalls += 1;
    return new Response(
      JSON.stringify({
        contents: {
          twoColumnSearchResultsRenderer: {
            primaryContents: {
              sectionListRenderer: {
                contents: [
                  {
                    itemSectionRenderer: {
                      contents: [
                        {
                          videoRenderer: {
                            videoId: 'jNQXAC9IVRw',
                            title: { simpleText: 'Me at the zoo' },
                            ownerText: { runs: [{ text: 'jawed' }] },
                            lengthText: { simpleText: '0:19' },
                            viewCountText: { simpleText: '348M views' },
                            publishedTimeText: { simpleText: '21 years ago' }
                          }
                        }
                      ]
                    }
                  }
                ]
              }
            }
          }
        }
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const worker = createWorkerHandler({ fetchImpl: mockFetch });
    const env = {
      ALLOWED_ORIGINS: 'https://insanitystudio.github.io,http://localhost:8080',
      API_MODE: 'innertube',
      CACHE_TTL_SEARCH: '600'
    };

    const res1 = await worker.fetch(
      new Request('https://worker.example/api/search?q=Zoo&startYear=2005&endYear=2009', {
        headers: { Origin: 'https://insanitystudio.github.io' }
      }),
      env
    );
    assert.equal(res1.status, 200);
    assert.equal(res1.headers.get('X-TubeCapsule-Cache'), 'MISS');
    assert.equal(
      res1.headers.get('Access-Control-Allow-Origin'),
      'https://insanitystudio.github.io'
    );
    assert.equal(fetchCalls, 1);

    // Second request from a different allowed origin with lowercase q should HIT cache and get its own CORS origin
    const res2 = await worker.fetch(
      new Request('https://worker.example/api/search?q=zoo&startYear=2005&endYear=2009', {
        headers: { Origin: 'http://localhost:8080' }
      }),
      env
    );
    assert.equal(res2.status, 200);
    assert.equal(res2.headers.get('X-TubeCapsule-Cache'), 'HIT');
    assert.equal(res2.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8080');
    assert.equal(fetchCalls, 1);
  } finally {
    globalThis.caches = prevCaches;
  }
});
