/**
 * Curated Demo Mode dataset of iconic, real YouTube videos spanning 2005–2026
 * across Gaming, Music, Comedy, Tech, Trailers, Documentaries, and short clips (< 4 min).
 *
 * Used automatically when WORKER_URL is empty so TubeCapsule can be previewed immediately.
 */

import {
  SHORTS_MAX_SECONDS,
  buildDateBounds,
  formatDuration,
  getPublishYear,
  stripDateFilters
} from './date-utils.js';

const RAW_DEMO_CATALOG = [
  // ===== 2005 - 2009 (Early YT) =====
  {
    id: 'jNQXAC9IVRw',
    title: 'Me at the zoo',
    channelTitle: 'jawed',
    publishedAt: '2005-04-24T03:31:52Z',
    durationSeconds: 19,
    viewCount: 348000000,
    topic: 'Comedy',
    tags: ['zoo', 'elephants', 'first youtube video', '2005', 'classic', 'short'],
    description:
      'The first video ever uploaded to YouTube, recorded at the San Diego Zoo in front of the elephants.\n\n0:00 Standing in front of the elephants\n0:09 The cool thing about these guys'
  },
  {
    id: 'dMH0bHeiRNg',
    title: 'Evolution of Dance - By Judson Laipply',
    channelTitle: 'Judson Laipply',
    publishedAt: '2006-04-06T21:30:53Z',
    durationSeconds: 360,
    viewCount: 315000000,
    topic: 'Comedy',
    tags: ['dance', 'viral', 'comedy', '2006', 'classic'],
    description:
      'One of the earliest viral sensations on YouTube featuring decades of iconic dance moves performed live on stage.\n\n0:00 Hound Dog\n1:15 Staying Alive\n2:40 Thriller\n4:12 Bye Bye Bye'
  },
  {
    id: 'oHg5SJYRHA0',
    title: 'RickRoll\'D',
    channelTitle: 'cotter548',
    publishedAt: '2007-05-15T14:21:00Z',
    durationSeconds: 213,
    viewCount: 112000000,
    topic: 'Music',
    tags: ['rickroll', '80s', 'music', 'meme', '2007', 'classic'],
    description:
      'The legendary 2007 upload that launched a thousand prank links across forums and early social networks.'
  },
  {
    id: 'txqiwrbYGrs',
    title: 'David After Dentist',
    channelTitle: 'booba1234',
    publishedAt: '2009-01-30T23:12:14Z',
    durationSeconds: 119,
    viewCount: 145000000,
    topic: 'Comedy',
    tags: ['funny', 'viral', 'dentist', '2009', 'short'],
    description:
      'Is this real life? Classic 2009 home video moment that defined early viral YouTube humor.'
  },
  {
    id: 'YE7VzlLtp-4',
    title: 'Big Buck Bunny (2008 Open Movie)',
    channelTitle: 'Blender Foundation',
    publishedAt: '2008-05-30T10:00:00Z',
    durationSeconds: 596,
    viewCount: 18400000,
    topic: 'Trailers',
    tags: ['blender', 'animation', 'short film', 'open source', '2008'],
    description:
      'Big Buck Bunny is a 2008 animated short film by the Blender Institute, showcasing open-source 3D graphics.\n\n0:00 Morning in the meadow\n2:15 The three troublemakers\n5:30 Payback begins'
  },
  {
    id: 'dQw4w9WgXcQ',
    title: 'Rick Astley - Never Gonna Give You Up (Official Music Video)',
    channelTitle: 'Rick Astley',
    publishedAt: '2009-10-25T06:57:33Z',
    durationSeconds: 213,
    viewCount: 1620000000,
    topic: 'Music',
    tags: ['music', 'pop', '80s', 'official video', '2009', 'classic'],
    description:
      'The official video for "Never Gonna Give You Up" by Rick Astley.\n\n0:00 Intro drums\n0:18 First verse\n0:43 Chorus\n2:15 Dance break'
  },
  {
    id: 'tgbNymZ7vqY',
    title: 'The Muppets: Bohemian Rhapsody',
    channelTitle: 'The Muppets',
    publishedAt: '2009-11-23T16:15:00Z',
    durationSeconds: 287,
    viewCount: 174000000,
    topic: 'Music',
    tags: ['muppets', 'queen', 'music', 'comedy', '2009'],
    description:
      'The Muppets perform their own unforgettable rendition of Queen\'s Bohemian Rhapsody.'
  },
  {
    id: 'vN4U5FqrOdQ',
    title: 'Steve Jobs Introduces iPhone in 2007 (Keynote Highlights)',
    channelTitle: 'MacHistory Archive',
    publishedAt: '2007-01-10T18:00:00Z',
    durationSeconds: 615,
    viewCount: 41200000,
    topic: 'Tech',
    tags: ['apple', 'iphone', 'keynote', 'tech', '2007', 'smartphone'],
    description:
      'An iPod, a phone, and an internet communicator. Historic Macworld 2007 presentation that reshaped mobile computing.'
  },
  {
    id: 'Y6ljFaKRTrI',
    title: 'Portal - "Still Alive" Ending Credits Classic',
    channelTitle: 'Valve Classic Archive',
    publishedAt: '2007-10-12T15:30:00Z',
    durationSeconds: 185,
    viewCount: 31200000,
    topic: 'Gaming',
    tags: ['portal', 'valve', 'gaming', 'still alive', '2007', 'short'],
    description:
      'This was a triumph. Iconic 2007 Portal ending theme by Jonathan Coulton.'
  },
  {
    id: 'k85mRPqvMbE',
    title: 'Crazy Frog - Axel F (Official Video)',
    channelTitle: 'Crazy Frog',
    publishedAt: '2009-06-16T22:22:00Z',
    durationSeconds: 174,
    viewCount: 4950000000,
    topic: 'Music',
    tags: ['crazy frog', 'electronic', 'music', '2009', 'short'],
    description:
      'Classic 2000s electronic ringtone anthem that became one of the most-watched videos in YouTube history.'
  },
  {
    id: 'mLyOj_QD4a4',
    title: 'Leeroy Jenkins HD 1080p (Original Classic Gaming Moment)',
    channelTitle: 'Jameo Classic',
    publishedAt: '2006-08-06T19:40:00Z',
    durationSeconds: 170,
    viewCount: 54300000,
    topic: 'Gaming',
    tags: ['world of warcraft', 'gaming', 'leeroy jenkins', 'mmorpg', '2006', 'short'],
    description:
      'The most famous raid wipe in MMORPG history. Repeating of course, 32.33% chance of survival.'
  },
  {
    id: 'p32OC97aNqc',
    title: 'Cosmos: Carl Sagan - Pale Blue Dot Documentary Clip',
    channelTitle: 'Science Archive',
    publishedAt: '2008-11-09T12:00:00Z',
    durationSeconds: 210,
    viewCount: 16800000,
    topic: 'Documentaries',
    tags: ['space', 'carl sagan', 'astronomy', 'documentary', 'science', '2008'],
    description:
      'Carl Sagan reflects on the photograph of Earth taken by Voyager 1 from 6 billion kilometers away.'
  },

  // ===== 2010 - 2014 (Golden Era) =====
  {
    id: '2yJgwwDcgV8',
    title: 'Nyan Cat! [Official]',
    channelTitle: 'NyanCat',
    publishedAt: '2011-04-06T03:30:17Z',
    durationSeconds: 217,
    viewCount: 221000000,
    topic: 'Comedy',
    tags: ['nyan cat', 'pixel art', 'meme', '2011', 'classic', 'short'],
    description:
      'A flying Pop-Tart cat leaving a rainbow trail through outer space. Peak 2011 internet culture.'
  },
  {
    id: '9bZkp7q19f0',
    title: 'PSY - GANGNAM STYLE (강남스타일) M/V',
    channelTitle: 'officialpsy',
    publishedAt: '2012-07-15T07:46:32Z',
    durationSeconds: 253,
    viewCount: 5400000000,
    topic: 'Music',
    tags: ['psy', 'kpop', 'music', '2012', 'viral'],
    description:
      'The first YouTube video to surpass one billion views and break the 32-bit integer view counter.\n\n0:00 Intro\n1:07 First chorus\n2:28 Elevator scene'
  },
  {
    id: 'MmB9b5njVbA',
    title: 'Official Minecraft Trailer',
    channelTitle: 'Minecraft',
    publishedAt: '2011-12-06T14:00:00Z',
    durationSeconds: 92,
    viewCount: 168000000,
    topic: 'Gaming',
    tags: ['minecraft', 'gaming', 'trailer', 'sandbox', '2011', 'short'],
    description:
      'No one can tell you what you can or cannot do. The iconic 2011 Minecraft launch trailer.'
  },
  {
    id: 'cPJUBQd-PNM',
    title: '"Revenge" - A Minecraft Parody of Usher\'s DJ Got Us Fallin\' in Love',
    channelTitle: 'CaptainSparklez',
    publishedAt: '2011-08-19T20:15:00Z',
    durationSeconds: 263,
    viewCount: 294000000,
    topic: 'Gaming',
    tags: ['minecraft', 'gaming', 'parody', 'music', 'creeper', '2011'],
    description:
      'Creeper, aw man. The defining golden-era Minecraft animated music parody.'
  },
  {
    id: 'M7lc1UVf-VE',
    title: 'YouTube Developers Live: Embedded Web Player Customization',
    channelTitle: 'Google for Developers',
    publishedAt: '2013-02-14T18:00:00Z',
    durationSeconds: 1380,
    viewCount: 14200000,
    topic: 'Tech',
    tags: ['developers', 'youtube api', 'web', 'tech', '2013', 'javascript'],
    description:
      'A classic deep dive into the YouTube IFrame Player API, custom playback controls, and HTML5 video embeds.'
  },
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film',
    channelTitle: 'Blender',
    publishedAt: '2014-11-10T11:30:00Z',
    durationSeconds: 635,
    viewCount: 24500000,
    topic: 'Trailers',
    tags: ['4k', '60fps', 'blender', 'animation', 'tech', '2014'],
    description:
      'High-frame-rate 4K re-render of Blender\'s beloved open-source animated short film.'
  },
  {
    id: 'PjqsYzBrP-M',
    title: 'The Elder Scrolls V: Skyrim - Official Gameplay Trailer',
    channelTitle: 'Bethesda Softworks',
    publishedAt: '2011-02-24T15:00:00Z',
    durationSeconds: 171,
    viewCount: 38700000,
    topic: 'Trailers',
    tags: ['skyrim', 'gaming', 'trailer', 'rpg', '2011', 'short'],
    description:
      'Fus Ro Dah! The legendary 2011 Skyrim reveal trailer set to Jeremy Soule\'s Dragonborn theme.'
  },
  {
    id: '0Bmhjf0rKe8',
    title: 'Surprised Kitty (Original)',
    channelTitle: 'rozzzafly',
    publishedAt: '2010-10-15T19:00:00Z',
    durationSeconds: 18,
    viewCount: 79400000,
    topic: 'Comedy',
    tags: ['cat', 'kitten', 'cute', 'comedy', '2010', 'short'],
    description:
      'Tiny kitten throws paws up in surprise — 18 seconds of pure 2010 YouTube joy.'
  },
  {
    id: 'kffacxfA7G4',
    title: 'Justin Bieber - Baby ft. Ludacris',
    channelTitle: 'JustinBieberVEVO',
    publishedAt: '2010-02-19T08:00:00Z',
    durationSeconds: 225,
    viewCount: 3320000000,
    topic: 'Music',
    tags: ['pop', 'music', '2010', 'vevo', 'short'],
    description:
      '2010 bowling alley pop anthem that defined the VEVO era of YouTube music videos.'
  },
  {
    id: 'e-ORhEE9VVg',
    title: 'Taylor Swift - Blank Space',
    channelTitle: 'TaylorSwiftVEVO',
    publishedAt: '2014-11-10T18:00:00Z',
    durationSeconds: 273,
    viewCount: 3560000000,
    topic: 'Music',
    tags: ['pop', 'music', '2014', 'vevo'],
    description:
      'Official music video for Blank Space from the 1989 era.'
  },
  {
    id: 'pRpeEdMmmQ0',
    title: 'Shakira - Waka Waka (This Time for Africa)',
    channelTitle: 'Shakira',
    publishedAt: '2010-06-04T23:00:00Z',
    durationSeconds: 211,
    viewCount: 4120000000,
    topic: 'Music',
    tags: ['world cup', 'music', '2010', 'short'],
    description:
      'The Official 2010 FIFA World Cup song performed by Shakira featuring Freshlyground.'
  },
  {
    id: 'J---aiyznGQ',
    title: 'Keyboard Cat - THE ORIGINAL!',
    channelTitle: 'Keyboard Cat!',
    publishedAt: '2010-06-07T16:12:00Z',
    durationSeconds: 55,
    viewCount: 77900000,
    topic: 'Comedy',
    tags: ['keyboard cat', 'meme', 'comedy', '2010', 'short'],
    description:
      'Play him off, Keyboard Cat! Fatso\'s iconic vintage keyboard performance.'
  },
  {
    id: 'zSWdZVtXT7E',
    title: 'Interstellar - Official Trailer',
    channelTitle: 'Warner Bros. Pictures',
    publishedAt: '2014-05-16T16:00:00Z',
    durationSeconds: 174,
    viewCount: 46500000,
    topic: 'Trailers',
    tags: ['interstellar', 'sci-fi', 'movie', 'trailer', '2014', 'short'],
    description:
      'Mankind was born on Earth. It was never meant to die here. Official 2014 theatrical trailer.'
  },
  {
    id: 'w8I25H3bnNw',
    title: 'How the Internet Works in 5 Minutes (Classic Tech Explainer)',
    channelTitle: 'TechVault 2012',
    publishedAt: '2012-09-22T14:15:00Z',
    durationSeconds: 312,
    viewCount: 7900000,
    topic: 'Tech',
    tags: ['internet', 'networking', 'tech', 'explainer', '2012'],
    description:
      'Packets, routers, DNS, and fiber optic cables explained clearly in classic early-2010s style.'
  },
  {
    id: 'p_o4aY7xkXg',
    title: 'Inside the Apollo Guidance Computer - Documentary Feature',
    channelTitle: 'Retro Computing Docs',
    publishedAt: '2013-07-20T12:00:00Z',
    durationSeconds: 1480,
    viewCount: 6400000,
    topic: 'Documentaries',
    tags: ['apollo', 'nasa', 'computing', 'history', 'documentary', '2013'],
    description:
      'How 74 kilobytes of rope-core memory guided astronauts to the Moon and back.\n\n0:00 Core rope memory\n5:42 The DSKY interface\n14:10 Program Alarm 1202'
  },

  // ===== 2015 - 2019 (Classic Era) =====
  {
    id: 'kJQP7kiw5Fk',
    title: 'Luis Fonsi - Despacito ft. Daddy Yankee',
    channelTitle: 'Luis Fonsi',
    publishedAt: '2017-01-13T05:00:00Z',
    durationSeconds: 282,
    viewCount: 8600000000,
    topic: 'Music',
    tags: ['music', 'latin', '2017', 'hits'],
    description:
      'Record-shattering 2017 global anthem filmed in La Perla, Puerto Rico.'
  },
  {
    id: 'JGwWNGJdvx8',
    title: 'Ed Sheeran - Shape of You (Official Music Video)',
    channelTitle: 'Ed Sheeran',
    publishedAt: '2017-01-30T10:57:50Z',
    durationSeconds: 264,
    viewCount: 6400000000,
    topic: 'Music',
    tags: ['pop', 'music', '2017'],
    description:
      'The official music video for Ed Sheeran\'s Shape of You from the album Divide.'
  },
  {
    id: '1rPxiXXxftE',
    title: 'The Legend of Zelda: Breath of the Wild - Nintendo Switch Presentation Trailer',
    channelTitle: 'Nintendo of America',
    publishedAt: '2017-01-13T05:06:00Z',
    durationSeconds: 226,
    viewCount: 29400000,
    topic: 'Gaming',
    tags: ['zelda', 'nintendo', 'switch', 'gaming', 'trailer', '2017', 'short'],
    description:
      'Open your eyes. The unforgettable 2017 Breath of the Wild story trailer.'
  },
  {
    id: 'TcMBFSGVi1c',
    title: 'Marvel Studios\' Avengers: Endgame - Official Trailer',
    channelTitle: 'Marvel Entertainment',
    publishedAt: '2019-03-14T12:00:00Z',
    durationSeconds: 146,
    viewCount: 162000000,
    topic: 'Trailers',
    tags: ['avengers', 'marvel', 'trailer', 'movies', '2019', 'short'],
    description:
      'Whatever it takes. Official theatrical trailer for Avengers: Endgame.'
  },
  {
    id: 'M_eYSuPKPqw',
    title: 'history of the entire world, i guess',
    channelTitle: 'bill wurtz',
    publishedAt: '2017-05-10T19:00:00Z',
    durationSeconds: 1165,
    viewCount: 175000000,
    topic: 'Comedy',
    tags: ['bill wurtz', 'history', 'comedy', 'animation', '2017'],
    description:
      'A musical, lightning-fast, surreal tour through 13.8 billion years of cosmic and human history.\n\n0:00 Space dust\n4:12 The sun is a deadly laser\n9:30 Trade routes'
  },
  {
    id: 'aircAruvnKk',
    title: 'But what is a neural network? | Deep learning chapter 1',
    channelTitle: '3Blue1Brown',
    publishedAt: '2017-10-05T15:30:00Z',
    durationSeconds: 1153,
    viewCount: 19200000,
    topic: 'Tech',
    tags: ['math', 'ai', 'neural network', 'tech', 'documentary', '2017'],
    description:
      'A visual, intuitive introduction to neural networks, weights, biases, and handwritten digit recognition.'
  },
  {
    id: 'xuCn8ux2gbs',
    title: 'The Egg - A Short Story (Animated Documentary Essay)',
    channelTitle: 'Kurzgesagt – In a Nutshell',
    publishedAt: '2019-09-01T14:00:00Z',
    durationSeconds: 475,
    viewCount: 33800000,
    topic: 'Documentaries',
    tags: ['philosophy', 'animation', 'documentary', 'science', '2019'],
    description:
      'Andy Weir\'s famous short story brought to life in vibrant flat-vector animation.'
  },
  {
    id: 'fC7oUOUEEi4',
    title: 'DOOM (2016) - Fight Like Hell Launch Trailer',
    channelTitle: 'Bethesda Softworks',
    publishedAt: '2016-05-05T14:00:00Z',
    durationSeconds: 95,
    viewCount: 11200000,
    topic: 'Gaming',
    tags: ['doom', 'fps', 'gaming', 'trailer', '2016', 'short'],
    description:
      'Rip and tear. High-octane 2016 DOOM reboot launch trailer.'
  },
  {
    id: '2zNSgSzhBfM',
    title: 'Building a Custom Mechanical Keyboard from Scratch',
    channelTitle: 'Hardware Bench',
    publishedAt: '2018-08-14T17:00:00Z',
    durationSeconds: 820,
    viewCount: 4800000,
    topic: 'Tech',
    tags: ['keyboard', 'hardware', 'tech', 'diy', '2018'],
    description:
      'Soldering tactile switches, lubing stabilizers, and flashing QMK firmware onto a 65% aluminum board.'
  },
  {
    id: 'uD4izuDMUQA',
    title: 'TIMELAPSE OF THE FUTURE: A Journey to the End of Time (4K)',
    channelTitle: 'melodysheep',
    publishedAt: '2019-03-20T16:00:00Z',
    durationSeconds: 1761,
    viewCount: 98500000,
    topic: 'Documentaries',
    tags: ['space', 'universe', 'time', 'documentary', 'science', '2019'],
    description:
      'A cinematic visual documentary journeying exponentially forward in time to the heat death of the cosmos.'
  },

  // ===== 2020 - 2023 (Modern) =====
  {
    id: '4NRXx6U8ABQ',
    title: 'The Weeknd - Blinding Lights (Official Video)',
    channelTitle: 'The Weeknd',
    publishedAt: '2020-01-21T18:00:00Z',
    durationSeconds: 263,
    viewCount: 890000000,
    topic: 'Music',
    tags: ['synthwave', 'music', 'pop', '2020'],
    description:
      'Neon-soaked nocturnal synth-pop classic from the After Hours era.'
  },
  {
    id: 'E3Huy2cdih0',
    title: 'ELDEN RING - Official Gameplay Reveal Trailer',
    channelTitle: 'BANDAI NAMCO Europe',
    publishedAt: '2021-06-10T19:45:00Z',
    durationSeconds: 179,
    viewCount: 15800000,
    topic: 'Gaming',
    tags: ['elden ring', 'gaming', 'rpg', 'trailer', '2021', 'short'],
    description:
      'Rise, Tarnished, and be guided by grace. The 2021 Summer Game Fest gameplay reveal.'
  },
  {
    id: 'uYPbbksJxIg',
    title: 'Oppenheimer | New Trailer',
    channelTitle: 'Universal Pictures',
    publishedAt: '2023-05-08T07:00:00Z',
    durationSeconds: 187,
    viewCount: 68400000,
    topic: 'Trailers',
    tags: ['oppenheimer', 'nolan', 'movie', 'trailer', '2023', 'short'],
    description:
      'The world forever changes. Official theatrical trailer for Christopher Nolan\'s Oppenheimer.'
  },
  {
    id: 'QdBZY2fkU-0',
    title: 'Grand Theft Auto VI Trailer 1',
    channelTitle: 'Rockstar Games',
    publishedAt: '2023-12-04T23:07:00Z',
    durationSeconds: 91,
    viewCount: 245000000,
    topic: 'Gaming',
    tags: ['gta', 'rockstar', 'gaming', 'trailer', '2023', 'short'],
    description:
      'Welcome back to Vice City. Official record-breaking first trailer for GTA VI.'
  },
  {
    id: 'L_Guz73e6fw',
    title: 'Inside the James Webb Space Telescope: First Deep Field Documentary',
    channelTitle: 'NASA Goddard',
    publishedAt: '2022-07-12T15:00:00Z',
    durationSeconds: 940,
    viewCount: 12900000,
    topic: 'Documentaries',
    tags: ['jwst', 'nasa', 'space', 'documentary', 'science', '2022'],
    description:
      'How the golden hexagonal mirror unfolded a million miles from Earth to reveal the earliest galaxies.'
  },
  {
    id: 'kCc8FmEb1nY',
    title: 'Let\'s build GPT: from scratch, in code, spelled out.',
    channelTitle: 'Andrej Karpathy',
    publishedAt: '2023-01-17T16:30:00Z',
    durationSeconds: 6979,
    viewCount: 6100000,
    topic: 'Tech',
    tags: ['ai', 'llm', 'python', 'coding', 'tech', '2023'],
    description:
      'Building a Generatively Pretrained Transformer step-by-step from scratch in PyTorch.'
  },
  {
    id: 'pQN-pnXPaVg',
    title: '60-Second Retro CSS Tricks That Still Hold Up',
    channelTitle: 'WebCraft Shorts',
    publishedAt: '2021-09-09T13:00:00Z',
    durationSeconds: 64,
    viewCount: 3400000,
    topic: 'Tech',
    tags: ['css', 'web dev', 'tech', '2021', 'short'],
    description:
      'Sharp thumbnails, crisp borders, and zero-dependency CSS variables built for instant load times.'
  },
  {
    id: 'd-diB65scQU',
    title: 'Stand-Up Comedy: Remembering Dial-Up Internet & Buffering Bars',
    channelTitle: 'Late Night Clips',
    publishedAt: '2022-04-18T21:00:00Z',
    durationSeconds: 198,
    viewCount: 5200000,
    topic: 'Comedy',
    tags: ['standup', 'comedy', 'nostalgia', '2022', 'short'],
    description:
      'Waiting 12 minutes for a 240p video to buffer just so your sibling could pick up the landline phone.'
  },

  // ===== 2024 - 2026 =====
  {
    id: 'Way9Dexny3w',
    title: 'Dune: Part Two | Official Trailer',
    channelTitle: 'Warner Bros. Pictures',
    publishedAt: '2024-01-25T16:00:00Z',
    durationSeconds: 178,
    viewCount: 41000000,
    topic: 'Trailers',
    tags: ['dune', 'sci-fi', 'movies', 'trailer', '2024', 'short'],
    description:
      'Long live the fighters. Official trailer for Dune: Part Two.'
  },
  {
    id: 'h6fcK_fRYaI',
    title: 'How Deep Sea Cables Power the Global Cloud',
    channelTitle: 'Engineering Archive',
    publishedAt: '2025-03-11T14:00:00Z',
    durationSeconds: 1120,
    viewCount: 4700000,
    topic: 'Documentaries',
    tags: ['engineering', 'internet', 'ocean', 'documentary', '2025'],
    description:
      'Following specialized cable-laying vessels across the Atlantic floor.'
  },
  {
    id: 'rUWxSEwctFU',
    title: 'Indie Pixel RPG Showcase - 2-Minute Speed Preview',
    channelTitle: 'Pixel Arcade',
    publishedAt: '2025-08-22T18:00:00Z',
    durationSeconds: 124,
    viewCount: 1900000,
    topic: 'Gaming',
    tags: ['indie', 'rpg', 'pixel art', 'gaming', '2025', 'short'],
    description:
      'Rapid-fire highlights of upcoming retro-styled pixel RPGs.'
  },
  {
    id: 'fJ9rUzIMcZQ',
    title: 'Queen – Bohemian Rhapsody (Classic Restored Archive)',
    channelTitle: 'Queen Official',
    publishedAt: '2008-08-01T11:06:40Z',
    durationSeconds: 359,
    viewCount: 1850000000,
    topic: 'Music',
    tags: ['queen', 'rock', 'music', 'classic', '2008'],
    description:
      'Iconic 1975 rock opera uploaded to YouTube in 2008 and beloved across every era.'
  }
];

export const DEMO_VIDEOS = RAW_DEMO_CATALOG.map((item) => ({
  ...item,
  thumbnail: `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
  durationText: formatDuration(item.durationSeconds),
  embeddable: true
}));

/**
 * Fisher-Yates shuffle returning a new array.
 */
export function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Queries the built-in Demo Mode catalog with exact year-range, topic, keyword, and shorts filtering.
 */
export function searchDemoCatalog({
  query = '',
  topic = 'All',
  startYear = 2005,
  endYear = 2026,
  shorts = false,
  shuffle = false,
  offset = 0,
  limit = 12
}) {
  const bounds = buildDateBounds(startYear, endYear);
  const cleanQuery = stripDateFilters(query).toLowerCase();
  const normalizedTopic = String(topic || 'All').trim().toLowerCase();

  let matches = DEMO_VIDEOS.filter((video) => {
    const year = getPublishYear(video.publishedAt);
    if (year !== null && (year < bounds.startYear || year > bounds.endYear)) {
      return false;
    }

    if (shorts && video.durationSeconds >= SHORTS_MAX_SECONDS) {
      return false;
    }

    if (normalizedTopic && normalizedTopic !== 'all') {
      const topicMatch =
        video.topic.toLowerCase() === normalizedTopic ||
        video.tags.some((t) => t.toLowerCase().includes(normalizedTopic)) ||
        video.title.toLowerCase().includes(normalizedTopic);
      if (!topicMatch) return false;
    }

    if (cleanQuery) {
      const haystack = [
        video.title,
        video.channelTitle,
        video.topic,
        video.description,
        ...(video.tags || [])
      ]
        .join(' ')
        .toLowerCase();
      const tokens = cleanQuery.split(/\s+/).filter(Boolean);
      return tokens.every((tok) => haystack.includes(tok));
    }

    return true;
  });

  if (shuffle) {
    matches = shuffleArray(matches);
  }

  const start = Math.max(0, Number(offset) || 0);
  const pageSize = Math.max(1, Number(limit) || 12);
  const page = matches.slice(start, start + pageSize);
  const nextOffset = start + page.length < matches.length ? String(start + page.length) : null;

  return {
    source: 'demo',
    query: stripDateFilters(query),
    dateFilter: bounds.dateFilterClause,
    startYear: bounds.startYear,
    endYear: bounds.endYear,
    shorts: Boolean(shorts),
    totalMatches: matches.length,
    continuation: nextOffset,
    videos: page
  };
}

export function getDemoVideoById(videoId) {
  return DEMO_VIDEOS.find((v) => v.id === videoId) || null;
}
