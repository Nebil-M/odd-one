# Odd One

Odd One is a small, mobile-first trivia game about finding a valid answer that most people would not think of first. It is inspired by rarity-based trivia, with its own prompt set, scoring model, and visual identity.

## How the game works

Choose a mode and one or more topics, then answer each prompt with the least obvious valid response you can think of. The game accepts curated answers and aliases for six categories: geography, science, nature, history, culture, and language. Give your topic selection a name and save it as a reusable focus. You can save up to 12 named focuses in your browser.

Each accepted answer has a handcrafted rarity estimate from 1–100. Lower rarity means the answer is intended to be harder or less commonly recalled. That estimate feeds a 0–100 game score. These values are editorial game data, not live survey results, search statistics, or measurements of what players are currently submitting.

Daily mode uses the Eastern calendar date to produce a stable daily set. Focus mode uses the selected categories, and Free mode is for open-ended replay.

## Visual identity

The look is built on an archery range. The only saturated colours in the app are the five zones of a World Archery target face (gold, red, blue, black, white), and they always mean the same thing: how rare an answer was. When you lock in an answer, the archer looses an arrow that lands in the zone matching its curated rarity (gold for deep cuts, white for crowd picks), the oddness meter reads out the same zone, and an unlisted answer misses the face. Type is Big Shoulders (display), Instrument Sans (body) and Martian Mono (numbers), all self-hosted through Fontsource so the app stays offline-capable. Shot placement lives in `src/lib/shot.ts`; the scene and target are plain SVG in `src/components/`.

## Install and offline play

Odd One is a Progressive Web App. Production builds publish to **https://nebil-m.github.io/odd-one/** through GitHub Pages after a push to `main`. On desktop Chrome or Edge, open the deployed site and use the browser’s **Install app** action. On an iPhone, open the HTTPS link in Safari, tap **Share → Add to Home Screen**. On Android, use the browser menu's **Install app** or **Add to Home Screen** action.

The service worker is registered only in production builds. After the first successful production visit finishes caching the current shell and assets, the installed app can reopen without a network connection. Navigation uses the network when available and falls back to the cached game or a small offline page. When the service-worker cache version changes, its activation clears older Odd One caches; update `CACHE_NAME` in `public/sw.js` when shipping a new cache generation.

## Persistence and privacy scope

Odd One has no account system, backend, or cloud sync. Any progress, preferences, or game state that the UI persists is confined to that browser profile on that device. Browser site-data controls can remove it. The PWA cache is also local to the browser and exists only to support loading and offline play.

Because the rarity values are bundled curated estimates, the app does not need a network request to fetch live popularity data and does not imply that a score is globally ranked against other players.

## Local development

Requires a current Node.js release and npm.

```bash
npm install
npm run dev
```

Useful checks:

```bash
npm test
npm run build
npm run build:pages
npm run test:e2e
npm run test:pwa
npm run test:pwa:pages
npm run test:live
npm run preview
```

`npm run dev` intentionally does not register the service worker, which avoids a development cache hiding source changes. `npm run test:e2e` tests desktop and mobile-sized Chrome interactions. `npm run test:pwa` builds and tests a production service worker at `/`, including disabling the network after caching and successfully answering a prompt while offline. `npm run test:pwa:pages` repeats that production offline test at the GitHub Pages `/odd-one/` deployment path. These browser tests require Chrome installed locally, or Playwright Chromium in CI.

`npm run test:live` tests the real hosted site over HTTPS in a fresh mobile-sized Chrome browser, including its install manifest, production service worker, and offline play after reloading.

## Current limitations

- The answer and rarity dataset is deliberately finite and editorial; a plausible answer outside the curated list may not be recognized.
- Rarity is a game-design estimate and is not recalculated from player submissions.
- There is no cross-device history, login, leaderboard, multiplayer session, or online synchronization.
- Offline play requires at least one successful production visit first. A browser may evict site storage under device pressure.

## Acceptance checklist

- [x] `npm test` passes (23 tests).
- [x] `npm run build` completes with strict TypeScript checks.
- [x] HTTPS production exposes an install manifest, icons, and a standalone start URL.
- [x] Both the root and GitHub Pages project path reload and play offline after caching; the real HTTPS site passes `npm run test:live`.
- [x] Service-worker version upgrades clear earlier Odd One cache generations at activation (reviewed in source).
- [x] Curated rarity estimates are described as handcrafted game data anywhere scoring provenance is explained.
- [x] No UI claims account sync, cloud persistence, live rarity, or a global leaderboard.

The app is tested in mobile-sized Chromium. Physical iOS and Android installation still depends on each device's supported browser and has not been tested on a physical phone.
