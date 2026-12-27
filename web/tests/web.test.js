import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ERA_PRESETS,
  buildDateBounds,
  buildFilteredQuery,
  formatDuration,
  formatExactDate,
  formatRelativeDateFull,
  formatViewsUppercase,
  normalizeYearRange
} from '../js/date-utils.js';
import {
  buildFavoritesHash,
  buildHistoryHash,
  buildHomeHash,
  buildSearchHash,
  buildWatchHash,
  parseRoute
} from '../js/router.js';
import {
  fetchHomepageFeed,
  fetchRelatedVideos,
  fetchVideoById,
  filterRelevantVideos,
  isRelevantFeedVideo,
  searchVideos
} from '../js/api.js';
import { getDemoVideoById, searchDemoCatalog } from '../js/mock-data.js';
import {
  UI_ERAS,
  VALID_SKINS,
  buildSkinId,
  normalizeSkinId,
  parseSkinId
} from '../js/storage.js';

test('Classic uppercase view formatting matches YouTube style', () => {
  assert.equal(formatViewsUppercase(7900000), '7.9M views');
  assert.equal(formatViewsUppercase(1620000000), '1.6B views');
  assert.equal(formatViewsUppercase(420000), '420K views');
  assert.equal(formatViewsUppercase(1000), '1K views');
  assert.equal(formatViewsUppercase(845), '845 views');
  assert.equal(formatViewsUppercase(1), '1 view');
});

test('Full-word relative dates and exact dates format cleanly', () => {
  const fixedNow = new Date('2026-12-18T12:00:00Z');
  assert.equal(formatRelativeDateFull('2015-06-01T00:00:00Z', fixedNow), '11 years ago');
  assert.equal(formatRelativeDateFull('2025-11-01T00:00:00Z', fixedNow), '1 year ago');
  assert.equal(formatRelativeDateFull('2026-09-01T00:00:00Z', fixedNow), '3 months ago');
  assert.equal(formatRelativeDateFull('2026-12-16T12:00:00Z', fixedNow), '2 days ago');
  assert.equal(formatExactDate('2009-10-25T06:57:33Z'), 'Oct 25, 2009');
});

test('Year range presets and query formatting', () => {
  assert.equal(ERA_PRESETS.length, 4);
  assert.deepEqual(normalizeYearRange(2019, 2015, 2026), { startYear: 2015, endYear: 2019 });
  assert.equal(
    buildFilteredQuery('skyrim', 2010, 2014, 2026),
    'skyrim after:2010-01-01 before:2014-12-31'
  );
  assert.equal(buildDateBounds(2005, 2009, 2026).dateFilterClause, 'after:2005-01-01 before:2009-12-31');
  assert.equal(formatDuration(596), '9:56');
});

test('Hash router handles GitHub Pages subpath routes and ?v= fallback without 404s', () => {
  assert.deepEqual(parseRoute('', ''), { name: 'home' });
  assert.deepEqual(parseRoute(buildHomeHash(), ''), { name: 'home' });
  assert.deepEqual(parseRoute(buildWatchHash('jNQXAC9IVRw'), ''), {
    name: 'watch',
    videoId: 'jNQXAC9IVRw'
  });
  assert.deepEqual(parseRoute('#/watch?v=dQw4w9WgXcQ', ''), {
    name: 'watch',
    videoId: 'dQw4w9WgXcQ'
  });
  // Direct query fallback e.g. /TubeCapsule/?v=jNQXAC9IVRw
  assert.deepEqual(parseRoute('', '?v=jNQXAC9IVRw'), {
    name: 'watch',
    videoId: 'jNQXAC9IVRw'
  });
  assert.deepEqual(parseRoute('#/watch/notvalid', ''), {
    name: 'watch',
    videoId: 'notvalid',
    invalid: true
  });
  assert.deepEqual(parseRoute(buildSearchHash('minecraft', true), ''), {
    name: 'search',
    query: 'minecraft',
    shorts: true
  });
  assert.deepEqual(parseRoute(buildFavoritesHash(), ''), { name: 'favorites' });
  assert.deepEqual(parseRoute(buildHistoryHash(), ''), { name: 'history' });
});

test('Demo Mode catalog filters strictly by year range, topic, query, and shorts (<4 min)', () => {
  const early = searchDemoCatalog({ startYear: 2005, endYear: 2009, limit: 50 });
  assert.ok(early.videos.length > 0);
  for (const v of early.videos) {
    const yr = new Date(v.publishedAt).getUTCFullYear();
    assert.ok(yr >= 2005 && yr <= 2009, `Expected year in 2005-2009, got ${yr}`);
  }

  const shortsOnly = searchDemoCatalog({
    startYear: 2005,
    endYear: 2026,
    shorts: true,
    limit: 50
  });
  assert.ok(shortsOnly.videos.length > 0);
  for (const v of shortsOnly.videos) {
    assert.ok(v.durationSeconds < 240, `Expected < 240s, got ${v.durationSeconds}`);
  }

  const gaming = searchDemoCatalog({
    topic: 'Gaming',
    startYear: 2010,
    endYear: 2014,
    limit: 20
  });
  assert.ok(gaming.videos.length > 0);

  const page1 = searchDemoCatalog({ startYear: 2005, endYear: 2026, limit: 5, offset: 0 });
  assert.equal(page1.videos.length, 5);
  assert.equal(page1.continuation, '5');

  const zoo = getDemoVideoById('jNQXAC9IVRw');
  assert.equal(zoo?.title, 'Me at the zoo');
});

test('All 6 historical YouTube UI eras support both Light and Dark skins plus legacy migration', () => {
  assert.equal(UI_ERAS.length, 6);
  assert.equal(VALID_SKINS.length, 12);

  for (const era of UI_ERAS) {
    assert.equal(buildSkinId(era.id, 'light'), `${era.id}-light`);
    assert.equal(buildSkinId(era.id, 'dark'), `${era.id}-dark`);
    assert.deepEqual(parseSkinId(`${era.id}-dark`), {
      id: `${era.id}-dark`,
      era: era.id,
      mode: 'dark'
    });
  }

  assert.equal(normalizeSkinId('classic-2015-light'), 'era-2015-light');
  assert.equal(normalizeSkinId('classic-2015-dark'), 'era-2015-dark');
  assert.equal(normalizeSkinId('retro-2009'), 'era-2009-light');
  assert.equal(normalizeSkinId('unknown-skin'), 'era-2015-light');
});

test('Feed relevance filter removes non-English/regional spam unless explicitly searched', () => {
  const sample = [
    { id: '1', title: 'Crash of the Titans 100% Speedrun', channelTitle: 'PeteThePlayer' },
    { id: '2', title: 'Top Hits Official Video', channelTitle: 'T-Series' },
    { id: '3', title: 'Best Hindi Comedy Scene', channelTitle: 'Shemaroo Comedy' },
    { id: '4', title: 'बॉलीवुड सुपरहिट गाना', channelTitle: 'Zee Music Company' },
    { id: '5', title: 'Half-Life 2 Physics Showcase', channelTitle: 'ValveFan2007' }
  ];

  const filtered = filterRelevantVideos(sample, '');
  assert.deepEqual(
    filtered.map((v) => v.id),
    ['1', '5']
  );

  // Explicit regional/non-Latin searches are never blocked
  assert.equal(isRelevantFeedVideo(sample[2], 'bollywood comedy'), true);
  assert.equal(isRelevantFeedVideo(sample[3], 'बॉलीवुड'), true);
});

test('Worker outages fall back to the built-in archive instead of an empty page', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const requested = [];
  globalThis.window = {
    TUBECAPSULE_CONFIG: { WORKER_URL: 'https://worker.test', PAGE_SIZE: 4 },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(JSON.stringify({ error: 'Upstream YouTube request failed.' }), { status: 502 });
  };

  try {
    const range = { startYear: 2005, endYear: 2024 };
    const first = await fetchHomepageFeed(range);
    assert.equal(first.source, 'archive');
    assert.ok(first.notice);
    assert.equal(first.videos.length, 4);

    // Archive page tokens must be served locally and never repeat the previous page.
    const calls = requested.length;
    const second = await fetchHomepageFeed({ ...range, continuation: first.continuation });
    assert.equal(requested.length, calls);
    const firstIds = new Set(first.videos.map((v) => v.id));
    assert.ok(second.videos.length > 0 && second.videos.every((v) => !firstIds.has(v.id)));

    // A failed live "next page" is reported, not silently replaced by archive videos.
    await assert.rejects(fetchHomepageFeed({ ...range, continuation: 'live-token' }));
    // Searches the archive cannot answer still surface the real error.
    await assert.rejects(searchVideos({ ...range, query: 'zzzz-no-such-video' }));

    const known = { id: 'abcdefghijk', title: 'Tapped card' };
    assert.equal((await fetchVideoById('abcdefghijk', known)).video, known);
    assert.ok((await fetchRelatedVideos({ video: known, ...range, limit: 3 })).length === 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test("UI uses SVG icons, not symbols iOS renders as emoji", async () => {
  const { readFile } = await import("node:fs/promises");
  const { icon } = await import("../js/icons.js");
  for (const file of ["index.html", "js/app.js", "js/player.js"]) {
    const src = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /&#(?!39;)x?[0-9a-f]+;/i, file);
    const names = [...src.matchAll(/data-icon="(\w+)"|icon\((?:[^()]*\? )?'(\w+)'(?: : '(\w+)')?\)/g)];
    assert.ok(names.length > 0);
    for (const m of names) {
      for (const name of m.slice(1).filter(Boolean)) assert.doesNotMatch(icon(name), /undefined/, name);
    }
  }
});

test('Sleep timer expires once, survives late ticks, and can be replaced or cancelled', async () => {
  const { createSleepTimer } = await import('../js/sleep-timer.js');
  let time = 0;
  let expired = 0;
  const timer = createSleepTimer({ now: () => time, onExpire: () => (expired += 1) });

  timer.set(15);
  time += 60000;
  timer.tick();
  assert.equal(timer.remainingSeconds(), 14 * 60);
  assert.equal(expired, 0);

  timer.set(30);
  time += 20 * 60000;
  timer.tick();
  assert.equal(expired, 0, 'the replaced 15 minute timer must not fire');

  time += 60 * 60000; // e.g. the phone was asleep well past the deadline
  timer.tick();
  timer.tick();
  assert.equal(expired, 1);
  assert.equal(timer.minutes, 0);

  timer.set(15);
  timer.set(0);
  time += 60 * 60000;
  timer.tick();
  assert.equal(expired, 1);
});

test('Home feed mixes topics, limits repeats, and avoids watched or blocked videos', async () => {
  const { buildProfile, pickFeedQueries, rankFeed, topicSeeds } = await import('../js/recommend.js');
  const era = { startYear: 2005, endYear: 2009 };

  const queries = pickFeedQueries({ topic: 'All', ...era });
  assert.equal(new Set(queries).size, 4);
  const topics = ['Gaming', 'Music', 'Comedy', 'Tech', 'Trailers', 'Documentaries'];
  const topicOf = (q) => topics.find((t) => topicSeeds(t, 2005, 2009).includes(q));
  assert.equal(new Set(queries.map(topicOf)).size, 4, 'one search per topic');

  // Once enough searches are cached, a page spends at most two new searches.
  const cached = new Set(topics.flatMap((t) => topicSeeds(t, 2005, 2009).slice(0, 3)));
  const next = pickFeedQueries({ topic: 'All', ...era, isCached: (q) => cached.has(q) });
  assert.equal(next.length, 4);
  assert.ok(next.filter((q) => !cached.has(q)).length <= 2);

  // Paging never repeats a search and eventually ends.
  const used = [];
  for (let page = 0; page < 50; page += 1) {
    const picks = pickFeedQueries({ topic: 'Tech', ...era, used, slots: 3 });
    if (!picks.length) break;
    picks.forEach((q) => assert.ok(!used.includes(q)));
    used.push(...picks);
  }
  assert.equal(used.length, topicSeeds('Tech', 2005, 2009).length);

  const make = (prefix, n, channel) =>
    Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `${prefix} ${i}`, channelTitle: channel || `${prefix}${i}`, viewCount: 1e6 }));
  const lists = [make('spam', 25, 'One Channel'), make('a', 25), make('b', 25), make('c', 25)];
  const feed = rankFeed(lists, {
    profile: buildProfile([], [{ id: 'a0', title: 'a', channelTitle: 'x' }]),
    blocked: new Set(['b0']),
    limit: 20
  });
  assert.ok(feed.length >= 18);
  assert.ok(feed.filter((v) => v.channelTitle === 'One Channel').length <= 3);
  assert.ok(!feed.some((v) => v.id === 'a0' || v.id === 'b0'));
});

test('Up Next prefers genuinely similar videos over shared filler words', async () => {
  const { buildProfile, rankRelated, relatedQuery } = await import('../js/recommend.js');
  const video = { id: 'v', title: 'Portal 2 - Official Trailer', channelTitle: 'Valve', tags: ['portal', 'glados'] };
  assert.equal(relatedQuery(video), 'portal Valve');
  const ranked = rankRelated(video, {
    pool: [
      { id: 'x', title: 'Cooking pasta - Official Video', channelTitle: 'Chef', viewCount: 9e9 },
      { id: 'y', title: 'Portal glados song', channelTitle: 'Fan', viewCount: 1000 },
      { id: 'v', title: 'Portal 2', channelTitle: 'Valve' }
    ],
    profile: buildProfile()
  });
  assert.deepEqual(ranked.map((v) => v.id), ['y']);
});
