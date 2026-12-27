/**
 * Recommendation logic: which searches to run for a feed, and how to rank what comes back.
 * Everything here is pure (randomness is injectable) so it can be tested without a network.
 */

const ERA_STARTS = [2005, 2010, 2015, 2020];

// What people were actually watching in each era, one list per ERA_STARTS entry.
const ERA_SEEDS = {
  Gaming: [
    ['avgn review', 'red vs blue halo machinima', 'halo 3 montage', 'world of warcraft machinima', 'super mario speedrun', 'guitar hero expert', 'call of duty 4 gameplay'],
    ['minecraft lets play', 'skyrim funny moments', 'game grumps', 'call of duty zombies', 'egoraptor sequelitis', 'happy wheels', 'portal 2 song', 'gta 5 funny moments'],
    ['undertale', 'overwatch animated short', 'dark souls lore', 'fortnite funny moments', 'game theory', 'breath of the wild', 'summoning salt speedrun history', 'dunkey'],
    ['minecraft speedrun dream', 'elden ring', 'among us', 'speedrun history', 'video game essay', 'minecraft hardcore', 'game awards trailer reaction']
  ],
  Music: [
    ['official music video 2000s rock', 'ok go', 'linkin park', 'chocolate rain', 'acoustic guitar cover', 'daft punk hands', 'gorillaz'],
    ['dubstep remix', 'daft punk', 'skrillex', 'pomplamoose cover', 'adele live', 'arctic monkeys', 'macklemore', 'lindsey stirling'],
    ['tiny desk concert', 'vaporwave', 'childish gambino', 'synthwave mix', 'tame impala', 'twenty one pilots', 'postmodern jukebox', 'lofi hip hop'],
    ['tiny desk concert', 'the weeknd', 'live session kexp', 'city pop', 'colors show', 'olivia rodrigo', 'lofi beats']
  ],
  Comedy: [
    ['smosh sketch', 'lonely island', 'charlie the unicorn', 'potter puppet pals', 'asdfmovie', 'dramatic chipmunk', 'evolution of dance', 'whitest kids u know'],
    ['epic rap battles of history', 'key and peele', 'how it should have ended', 'bad lip reading', 'nigahiga', 'asdfmovie', 'collegehumor', 'jenna marbles'],
    ['filthy frank', 'snl sketch', 'hot ones', 'bill wurtz', 'casually explained', 'vine compilation', 'cyanide and happiness', 'gus johnson'],
    ['snl sketch', 'ryan george pitch meeting', 'hot ones', 'dropout game changer', 'alasdair beckett king', 'internet historian', 'stand up comedy clip']
  ],
  Tech: [
    ['original iphone keynote', 'will it blend', 'windows vista', 'first android phone', 'ted talk technology', 'mythbusters', 'rubiks cube robot'],
    ['mkbhd review', 'google glass', 'linus tech tips', 'vsauce', 'boston dynamics', 'raspberry pi project', 'smartereveryday', 'iphone 5 review'],
    ['mkbhd', 'linus tech tips build', 'lgr oddware', 'the 8 bit guy', 'boston dynamics robot', 'techmoan', 'stuff made here', 'mark rober'],
    ['stuff made here', 'mark rober', 'apple silicon review', 'steam deck review', 'technology connections', 'framework laptop', 'ben eater']
  ],
  Trailers: [
    ['the dark knight trailer', 'transformers trailer', 'halo 3 believe', 'iron man trailer', 'watchmen trailer', 'gears of war mad world trailer', 'avatar trailer 2009'],
    ['inception trailer', 'the avengers trailer', 'skyrim trailer', 'dead island trailer', 'interstellar trailer', 'the last of us trailer', 'gta v trailer'],
    ['star wars force awakens trailer', 'mad max fury road trailer', 'avengers infinity war trailer', 'red dead redemption 2 trailer', 'blade runner 2049 trailer', 'cyberpunk 2077 trailer', 'e3 trailer'],
    ['dune trailer', 'elden ring trailer', 'spider-man no way home trailer', 'the batman trailer', 'oppenheimer trailer', 'gta vi trailer', 'zelda tears of the kingdom trailer']
  ],
  Documentaries: [
    ['planet earth bbc', 'carl sagan cosmos', 'space shuttle documentary', 'history channel documentary', 'national geographic documentary', 'internet history documentary'],
    ['vice documentary', 'crashcourse world history', 'kurzgesagt', 'minutephysics', 'cgp grey', 'veritasium', 'bbc nature documentary'],
    ['kurzgesagt', 'lemmino', 'wendover productions', 'vox borders', 'ahoy documentary', 'noclip documentary', 'primitive technology'],
    ['lemmino', 'johnny harris', 'fern documentary', 'veritasium', 'real engineering', 'noclip documentary', 'defunctland']
  ]
};

const STOP_WORDS = new Set(
  ('the and for with from this that are was you your our his her its has have not but all can how what when who why ' +
    'into out off over about official video youtube archive part full live watch episode music audio lyrics lyric ' +
    'feat remastered trailer review gameplay new best top hd')
    .split(' ')
);

const KIDS_RE = /\b(nursery rhymes?|kids songs?|songs for (kids|children)|for toddlers|cocomelon|super simple songs|baby shark|surprise eggs?|flashcards)\b/i;

function contentWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

const channelKey = (video) => String(video?.channelTitle || '').trim().toLowerCase();

function videoTerms(video) {
  return new Set(contentWords([video?.title, ...(video?.tags || [])].join(' ')));
}

function shuffled(items, random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Learns channel and subject preferences; favorites count more, older history counts less. */
export function buildProfile(favorites = [], history = []) {
  const channels = new Map();
  const terms = new Map();
  const add = (video, weight) => {
    const channel = channelKey(video);
    if (channel) channels.set(channel, (channels.get(channel) || 0) + weight);
    for (const term of videoTerms(video)) terms.set(term, (terms.get(term) || 0) + weight);
  };
  favorites.forEach((v) => add(v, 2));
  history.forEach((v, i) => add(v, 0.96 ** i));
  return { channels, terms, watched: new Set(history.map((v) => v.id)) };
}

/** Search phrase for "more like this video". */
export function relatedQuery(video) {
  const words = [...new Set(contentWords(video?.title))].slice(0, 4);
  if (words.length < 3 && video?.channelTitle && video.channelTitle !== 'YouTube Archive') {
    words.push(video.channelTitle);
  }
  return words.join(' ').trim();
}

export function topicSeeds(topic, startYear, endYear) {
  const key = Object.keys(ERA_SEEDS).find((k) => k.toLowerCase() === String(topic).toLowerCase());
  if (!key) return [];
  const seeds = ERA_SEEDS[key].flatMap((list, i) => {
    const eraEnd = (ERA_STARTS[i + 1] || Infinity) - 1;
    return ERA_STARTS[i] <= endYear && eraEnd >= startYear ? list : [];
  });
  return [...new Set(seeds)];
}

/**
 * Picks the searches that make up one feed page. "All" takes one per topic so no single
 * subject can take over. Cached searches are free, so once enough are cached a page only
 * spends two new searches, then one when the device has a good stock.
 */
export function pickFeedQueries({
  topic, startYear, endYear, used = [], isCached = () => false, library = [], slots = 4, random = Math.random
}) {
  const usedSet = new Set(used);
  const isAll = String(topic).toLowerCase() === 'all';
  const groups = (isAll ? Object.keys(ERA_SEEDS) : [topic]).map((t) =>
    shuffled(topicSeeds(t, startYear, endYear).filter((q) => !usedSet.has(q)), random)
  );

  const picks = [];
  if (isAll && library.length) {
    // Squaring favours the most recent entries.
    const source = library[Math.floor(random() ** 2 * library.length)];
    const personal = relatedQuery(source);
    if (personal && !usedSet.has(personal)) picks.push(personal);
  }

  const cachedCount = groups.flat().filter(isCached).length;
  let freshBudget = Math.max(cachedCount < slots * 2 ? 2 : 1, slots - picks.length - cachedCount);
  const take = (group) => {
    const cachedPick = group.find((q) => isCached(q) && !picks.includes(q));
    const freshPick = group.find((q) => !isCached(q) && !picks.includes(q));
    if (freshPick && freshBudget > 0) {
      freshBudget -= 1;
      return freshPick;
    }
    return cachedPick;
  };

  const order = shuffled(groups, random);
  for (let round = 0; round < slots && picks.length < slots; round += 1) {
    for (const group of order) {
      if (picks.length >= slots) break;
      const pick = take(group);
      if (pick) picks.push(pick);
    }
  }
  return picks;
}

function baseScore(video, { profile, seen }) {
  let score = Math.log10((Number(video.viewCount) || 0) + 1);
  if (KIDS_RE.test(`${video.title} ${video.channelTitle}`)) score -= 4;
  // Mostly foreign-language titles; one accented letter ("Beyoncé") is fine.
  if ((String(video.title).match(/[^\x00-\x7F]/g) || []).filter((c) => /\p{L}/u.test(c)).length > 1) score -= 2;
  if (profile.watched.has(video.id)) score -= 6;
  if (seen.has(video.id)) score -= 2.5;
  return score;
}

/** Takes the best videos while limiting repeats of a channel, a search, or a title word. */
function selectDiverse(scored, limit, { perChannel, perSource = Infinity, perWord = Infinity }) {
  const out = [];
  const channels = new Map();
  const sources = new Map();
  const words = new Map();
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    if (out.length >= limit) break;
    const channel = channelKey(item.video);
    if ((channels.get(channel) || 0) >= perChannel || (sources.get(item.source) || 0) >= perSource) continue;
    const titleWords = new Set(contentWords(item.video.title));
    if ([...titleWords].some((w) => (words.get(w) || 0) >= perWord)) continue;
    titleWords.forEach((w) => words.set(w, (words.get(w) || 0) + 1));
    channels.set(channel, (channels.get(channel) || 0) + 1);
    sources.set(item.source, (sources.get(item.source) || 0) + 1);
    out.push(item);
  }
  return out;
}

/** Merges several result lists into one varied feed page. `perWord` stops one subject repeating. */
export function rankFeed(
  lists,
  { profile, seen = new Set(), blocked = new Set(), limit = 20, perChannel = 3, perWord = Infinity, random = Math.random }
) {
  const ids = new Set();
  const scored = [];
  lists.forEach((videos, source) => {
    for (const video of videos) {
      if (ids.has(video.id) || blocked.has(video.id)) continue;
      ids.add(video.id);
      let interest = Math.min(2, (profile.channels.get(channelKey(video)) || 0) * 0.7);
      let termScore = 0;
      for (const term of videoTerms(video)) termScore += (profile.terms.get(term) || 0) * 0.15;
      interest += Math.min(1.5, termScore);
      scored.push({ video, source, score: baseScore(video, { profile, seen }) + interest + random() * 2 });
    }
  });
  const perSource = lists.length > 1 ? Math.ceil(limit / lists.length) + 1 : Infinity;
  const picked = selectDiverse(scored, limit, { perChannel, perSource, perWord }).map((item) => item.video);
  return shuffled(picked, random);
}

export function similarity(a, b) {
  const termsA = videoTerms(a);
  let shared = 0;
  for (const term of videoTerms(b)) if (termsA.has(term)) shared += 1;
  return Math.min(4, shared) + (channelKey(a) && channelKey(a) === channelKey(b) ? 2 : 0);
}

/** Ranks "Up Next": search hits are trusted, other cached videos must actually resemble the video. */
export function rankRelated(video, { searchResults = [], pool = [], profile, blocked = new Set(), limit = 10 }) {
  const ids = new Set([video?.id]);
  const scored = [];
  const consider = (candidate, bonus, minSimilarity) => {
    if (ids.has(candidate.id) || blocked.has(candidate.id)) return;
    const sim = similarity(video, candidate);
    if (sim < minSimilarity) return;
    ids.add(candidate.id);
    scored.push({
      video: candidate,
      source: 0,
      score: baseScore(candidate, { profile, seen: new Set() }) * 0.6 + sim * 1.2 + bonus
    });
  };
  searchResults.forEach((v, i) => consider(v, 1.5 - i * 0.05, 0));
  pool.forEach((v) => consider(v, 0, 2));
  return selectDiverse(scored, limit, { perChannel: 4 }).map((item) => item.video);
}
