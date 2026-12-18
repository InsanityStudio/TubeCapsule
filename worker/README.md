# TubeCapsule Cloudflare Worker

Cloudflare Worker backend proxy for the TubeCapsule web app (`web/`). It handles YouTube search and video metadata requests with date-range filtering (`publishedAfter`/`publishedBefore` or `after:YYYY-01-01 before:YYYY-12-31`), edge caching (`caches.default` + `Cache-Control`), and a strict CORS allowlist.

## Endpoints

| Endpoint | Query Parameters | Description |
| --- | --- | --- |
| `GET /api/health` | *(none)* | Returns Worker status, active backend mode (`youtube_api` or `innertube`), and whether `YOUTUBE_API_KEY` is configured. |
| `GET /api/search` | `q`, `startYear`, `endYear`, `shorts=0\|1`, `continuation`, `maxResults` | Searches YouTube videos filtered to `[startYear-01-01, endYear-12-31]`, optionally restricting to short videos under 4 minutes (`shorts=1`). |
| `GET /api/video` | `id=<11-char-video-id>` | Returns video metadata (title, channel, exact publish date, views, duration, description, embeddable flag). |

## Backend Modes (`API_MODE` in `wrangler.toml`)

- **`auto` (default)**: Uses **YouTube Data API v3** when the `YOUTUBE_API_KEY` secret is set, and automatically falls back to **InnerTube** (`youtubei/v1/search` & `youtubei/v1/player`) if no API key is set or if Data API quota is exceeded.
- **`youtube_api`**: Strictly uses YouTube Data API v3 (`search.list` + batched `videos.list`).
- **`innertube`**: Strictly uses YouTube InnerTube with `after:YYYY-01-01 before:YYYY-12-31` search filtering.

## Local Development

```bash
cd worker
npm install
npm run dev
```

Your Worker will be available at `http://localhost:8787`.

Run unit tests and syntax checks:

```bash
npm run check
npm test
```

## Deploying with Wrangler

1. **Authenticate Wrangler** (one-time):
   ```bash
   cd worker
   npx wrangler login
   ```

2. **Configure `ALLOWED_ORIGINS` in `worker/wrangler.toml`**:
   Include your GitHub Pages origin (without a trailing slash or subpath), for example:
   ```toml
   [vars]
   ALLOWED_ORIGINS = "https://insanitystudio.github.io,http://localhost:8080,http://127.0.0.1:8080"
   ```

3. **(Recommended) Add your YouTube Data API v3 secret**:
   ```bash
   npx wrangler secret put YOUTUBE_API_KEY
   ```
   *(If you omit this secret while `API_MODE = "auto"`, the Worker falls back to InnerTube.)*

4. **Deploy the Worker**:
   ```bash
   npx wrangler deploy
   ```
   Copy the deployed URL printed by Wrangler (e.g. `https://tubecapsule-worker.<your-subdomain>.workers.dev`).

5. **Point `web/config.js` at your Worker URL**:
   Edit `web/config.js`:
   ```js
   window.TUBECAPSULE_CONFIG = {
     WORKER_URL: 'https://tubecapsule-worker.<your-subdomain>.workers.dev',
     DEFAULT_START_YEAR: 2010,
     DEFAULT_END_YEAR: 2014,
     DEFAULT_SKIN: 'classic-2015-light',
     PAGE_SIZE: 12
   };
   ```
   Or paste the URL directly into the **Connect Worker** settings modal in the web app UI to test immediately without committing changes.

## Edge Caching & CORS

- Search responses are cached at the Cloudflare edge (`CACHE_TTL_SEARCH`, default `900s`) and video metadata responses are cached for `CACHE_TTL_VIDEO` (default `3600s`).
- CORS headers (`Access-Control-Allow-Origin`, `Vary: Origin`) are attached **after** cache lookup so multiple allowed origins (e.g., `localhost` and GitHub Pages) never poison each other's cached response headers.
- Every response includes `X-TubeCapsule-Cache: HIT | MISS | BYPASS`.
