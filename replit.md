# TURBORA (eski adı: Drivex / Türkiye Oto Galeri 3D)

Turkish car-dealer and driving simulator with local, offline-first game saves. Game rules and saves run in the web artifact without a database. The API server supplies licensed vehicle models and source preview images; their first download needs a network connection, and the browser caches them for reuse.

## Run & Operate

- `pnpm --filter @workspace/turkiye-oto-galeri-3d run dev` — start the game preview
- Start the managed `artifacts/api-server: API Server` workflow too: `/api/vehicle-assets/:id/model` and `/preview` serve the fixed allowlist of licensed vehicle files. Public sources lack browser CORS support; do not replace these URLs with direct Innerscene fetches.
- `pnpm --filter @workspace/turkiye-oto-galeri-3d run typecheck` — check the game TypeScript
- Save data lives in browser `localStorage`; clearing browser data removes the local save.
- The PWA service worker is registered for production builds. An Android APK/AAB has not been generated.
- Seven licensed base models cover the fleet; some fictional classes deliberately share a base body and say so. The player, traffic, parked/showroom cars and rendered previews use the same templates. Vehicle files pass through the API; HDR sky and photographed road textures use their licensed source CDNs. Files are cached after the first download, and network failures are shown separately from WebGL support failures.

## Stack

- pnpm workspace, React, Vite, TypeScript, Three.js
- Direct Three.js scene with a graphics diagnostic when WebGL 2 is unavailable; the animated 2D demo is explicitly opt-in
- No server-side game state, accounts, database, or online multiplayer

## Where things live

- `artifacts/turkiye-oto-galeri-3d/src/game/types.ts` — vehicle catalog, save validation, prices, parts and business rules
- `artifacts/turkiye-oto-galeri-3d/src/game/GameWorld.tsx` — driving scene, keyboard/touch input, traffic, physics and renderer fallback
- `artifacts/turkiye-oto-galeri-3d/src/App.tsx` — local save and game transactions
- `artifacts/turkiye-oto-galeri-3d/src/components/GameHud.tsx` — menus, market, garage, service, parts store and business screens
- `artifacts/turkiye-oto-galeri-3d/public/manifest.webmanifest` and `service-worker.js` — PWA setup

## Product constraints

- Keep the player-facing interface in Turkish.
- Keep fictional vehicle identities. Licensed third-party 3D assets are allowed with attribution; remove trademark artwork and never imply manufacturer affiliation.
- Be explicit that saves are local to the device and are not synced.
- Do not present simulated local systems as online multiplayer.
- Do not claim an APK/AAB or Google Play release exists unless one has actually been produced.

## Verification

- Run the game typecheck after TypeScript changes.
- Check the running preview and browser console after UI/rendering changes.
- The Replit screenshot browser can lack WebGL; a fallback scene is expected there and does not verify the Three.js renderer.

## Pointers

- See the `pnpm-workspace` and `react-vite` skills for workspace and frontend conventions.
