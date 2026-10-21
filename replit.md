# Türkiye Oto Galeri 3D

Offline-first Turkish car-dealer and driving simulator. The game runs in the web artifact; it does not require the API server or a database.

## Run & Operate

- `pnpm --filter @workspace/turkiye-oto-galeri-3d run dev` — start the game preview
- `pnpm --filter @workspace/turkiye-oto-galeri-3d run typecheck` — check the game TypeScript
- Save data lives in browser `localStorage`; clearing browser data removes the local save.
- The PWA service worker is registered for production builds. An Android APK/AAB has not been generated.

## Stack

- pnpm workspace, React, Vite, TypeScript, Three.js
- Direct Three.js scene with an animated 2D driving fallback when WebGL is unavailable
- No server-side game state, accounts, database, or online multiplayer

## Where things live

- `artifacts/turkiye-oto-galeri-3d/src/game/types.ts` — vehicle catalog, save validation, prices, parts and business rules
- `artifacts/turkiye-oto-galeri-3d/src/game/GameWorld.tsx` — driving scene, keyboard/touch input, traffic, physics and renderer fallback
- `artifacts/turkiye-oto-galeri-3d/src/App.tsx` — local save and game transactions
- `artifacts/turkiye-oto-galeri-3d/src/components/GameHud.tsx` — menus, market, garage, service, parts store and business screens
- `artifacts/turkiye-oto-galeri-3d/public/manifest.webmanifest` and `service-worker.js` — PWA setup

## Product constraints

- Keep the player-facing interface in Turkish.
- Use fictional vehicle names and original, code-generated car designs; do not add unlicensed car logos or models.
- Be explicit that saves are local to the device and are not synced.
- Do not present simulated local systems as online multiplayer.
- Do not claim an APK/AAB or Google Play release exists unless one has actually been produced.

## Verification

- Run the game typecheck after TypeScript changes.
- Check the running preview and browser console after UI/rendering changes.
- The Replit screenshot browser can lack WebGL; a fallback scene is expected there and does not verify the Three.js renderer.

## Pointers

- See the `pnpm-workspace` and `react-vite` skills for workspace and frontend conventions.
