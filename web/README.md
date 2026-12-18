# TubeCapsule Web Frontend

Static GitHub Pages frontend for TubeCapsule — zero build step required, relative asset paths, hash-based routing (`#/watch/<id>`, `#/search?q=...`, `#/favorites`, `#/history`), and built-in **Demo Mode** when no Cloudflare Worker URL is set yet.

## Features

- **Year-Range Time Capsule (2005–present)** with quick era presets (`2005–2009`, `2010–2014`, `2015–2019`, `2020–2023`) persisted in `localStorage`.
- **Switchable Classic YouTube Skins**:
  - `Classic 2015 Light`
  - `Classic 2015 Dark`
  - `Retro 2009`
  - Sharp square thumbnails, 4-column desktop grid, 8px rounded-square genre chip bar, full-word relative dates (`"11 years ago"`), and uppercase views (`"7.9M views"`).
- **Homepage Shuffled Era Feed** across `All`, `Gaming`, `Music`, `Comedy`, `Tech`, `Trailers`, `Documentaries`, plus customizable user topics (`+ Add Topic`), **Shuffle Era**, and **Load More** pagination.
- **Search & Short-Video Mode**: Queries the Worker with `after:YYYY-01-01 before:YYYY-12-31` filtering and optional `< 4 min` Shorts filter (`shorts=1`).
- **Custom Retro Watch Page (`#/watch/<id>`)**:
  - YouTube IFrame Player API (`controls=0`, `rel=0`, `modestbranding=1`)
  - Custom retro player controls overlay (play/pause, seek scrubber with buffer bar & hover tooltip, time counter, volume slider/mute, playback speed, theater mode, fullscreen, keyboard shortcuts)
  - Clear fallback overlay + "Open on YouTube" button when embedding is disabled
  - Video metadata, exact publish date, views, expandable description with clickable timestamps, and an era-filtered related videos sidebar
- **Local Favorites & Watch History** stored in `localStorage`.

## Preview Locally (Demo Mode or Live Worker)

Serve `web/` with any static HTTP server:

```bash
python3 -m http.server 8080 --directory web
```

Open `http://localhost:8080`. With `WORKER_URL: ''` in `web/config.js`, TubeCapsule runs immediately in **Demo Mode**. To connect your deployed Cloudflare Worker, either edit `web/config.js` or click **Demo Mode** in the header to open the Settings modal.

## Deploying to GitHub Pages

1. Push to `main` (the included `.github/workflows/deploy-pages.yml` automatically deploys `web/`).
2. In your GitHub repository settings under **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Update `ALLOWED_ORIGINS` in `worker/wrangler.toml` with your GitHub Pages origin (e.g., `https://<username>.github.io`) and set `WORKER_URL` in `web/config.js`.
