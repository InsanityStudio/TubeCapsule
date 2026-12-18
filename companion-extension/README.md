# TubeCapsule Embed Cleaner (Companion Extension)

A tiny, zero-bloat companion extension for **TubeCapsule Web** (`https://insanitystudio.github.io/TubeCapsule/`).

It runs **only** inside YouTube embed iframes opened on TubeCapsule and removes YouTube's forced overlays:
- Top video title bar & channel avatar
- Share / Watch Later buttons
- Paused **"More videos"** overlay shelf
- YouTube logo watermark & end-screen cards
- Leaves playback and **Skip Ad** buttons 100% clickable

When installed, TubeCapsule Web automatically detects it and switches the player bar pill to **`Ext Clean`**.

---

## Install in Firefox (30 seconds)

1. Pull or download this repo so you have the `companion-extension/` folder.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…**
4. Select `companion-extension/manifest.json`.
5. Refresh `https://insanitystudio.github.io/TubeCapsule/` — you should see **`Ext Clean`** in green on the watch player bar.

*(Tip: To also let your YouTube Premium account remove ads in embedded videos on Firefox, click the **shield icon** in Firefox's address bar on `insanitystudio.github.io` and toggle **Enhanced Tracking Protection** off for the site.)*

## Install in Chrome / Edge / Brave

1. Open `chrome://extensions` and enable **Developer mode** (top right).
2. Click **Load unpacked** and select the `companion-extension/` folder.
3. Refresh `https://insanitystudio.github.io/TubeCapsule/`.
