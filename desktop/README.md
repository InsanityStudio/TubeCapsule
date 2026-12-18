# TubeCapsule Desktop

Cross-platform Electron desktop app for **TubeCapsule** that reuses the `web/` classic YouTube frontend and live Cloudflare Worker (`web/config.js`), while adding native YouTube embed overlay cleaning and built-in YouTube Premium sign-in.

## Features

- **100% Classic YouTube UI**: Reuses `web/` directly (Classic 2015 Light/Dark & Retro 2009 skins, 2005-present year-range selector + era presets, shuffled topic feed, search + `< 4 min` filter, custom retro player controls, Favorites & Watch History).
- **Zero Forced YouTube Embed Overlays**: Automatically injects overlay-hiding CSS into every `youtube.com/embed/*` and `youtube-nocookie.com/embed/*` subframe via Electron's `WebFrameMain`, removing YouTube's top title bar, channel avatar, Share/Watch Later pills, paused "More videos" shelf, watermark, and end-screen cards while keeping native playback and Skip Ad buttons clickable.
- **Built-in YouTube Premium Sign-In**:
  - Click **Sign in to YouTube** in the header to open a dedicated Electron sign-in window sharing the persistent `persist:tubecapsule` session.
  - Third-party cookies are enabled for `youtube.com` / `google.com` embed iframes so a signed-in YouTube Premium account plays embedded videos ad-free.
  - Click **Sign Out** anytime to clear Google/YouTube auth cookies without losing your TubeCapsule Favorites, Watch History, Skin, or Year Range.

## Local Development

```bash
cd desktop
npm install
npm start
```

## Testing & Syntax Checks

```bash
cd desktop
npm run check
npm test
```

## Building Installers

Build Windows `.exe` (NSIS installer + portable executable):

```bash
cd desktop
npm run build:win
```

Output artifacts are written to `desktop/dist/`.

For macOS or Linux builds:

```bash
npm run build:mac
npm run build:linux
```
