---
name: WebGL preview fallback
description: Why the game keeps a 2D driving fallback alongside its Three.js renderer.
---

Keep the non-WebGL driving view when maintaining the Three.js scene. Replit's screenshot/browser runtime can lack WebGL even while the application is otherwise running.

**Why:** An uncaught WebGL context error replaced the full game interface with an error screen during preview.

**How to apply:** Catch renderer/context creation failures, explain the unavailable 3D support prominently, and retain the simple driving demo as an explicit opt-in. A fallback screenshot is not evidence that the Three.js rendering path was verified; the testing browser may also lack WebGL, including with software-rendering flags.
