---
name: WebGL preview fallback
description: Why the game keeps a 2D driving fallback alongside its Three.js renderer.
---

Keep the non-WebGL driving view when maintaining the Three.js scene. Replit's screenshot/browser runtime can lack WebGL even while the application is otherwise running.

**Why:** An uncaught WebGL context error replaced the full game interface with an error screen during preview.

**How to apply:** Catch renderer/context creation failures, explain the unavailable 3D support prominently, and retain the simple driving demo as an explicit opt-in. A fallback screenshot is not evidence that the Three.js rendering path was verified; the testing browser may also lack WebGL, including with software-rendering flags.

## Native graphics verification

The default capture browser and SwiftShader are not the only available verification paths. A local headless Chromium WebGL 2 context worked with ANGLE's native Vulkan backend using Mesa Lavapipe.

**Why:** SwiftShader GPU processes crashed, while Mesa's OpenGL backend could not initialize GLX without a suitable display. These environment failures were not evidence of an application geometry bug.

**How to apply:** Discover the currently installed Chromium and Mesa `lvp_icd` manifest rather than keeping a Nix store hash. A temporary diagnostic browser can select that manifest through `VK_DRIVER_FILES`, with `--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --use-vulkan=native --disable-vulkan-surface --ozone-platform=headless` and the usual WebGL/sandbox flags. Confirm an actual WebGL 2 context first, then capture the application's real rendering through that browser's debugging connection. These are verification settings, not application configuration or proof of real-device frame rate.

An available context is not a stability guarantee: this native software GPU also lost its context during full-scene/reload testing. Keep verification bounded, distinguish a failed driver from a JavaScript/model error, reject blank captures, and stop the temporary browser when verification is finished.

For bounded native diagnostics, `LP_NUM_THREADS=4` and CDP `Page.captureScreenshot` with `fromSurface: false` produced an actual 915×412 game capture after prior software-rendering/capture hangs.

**Why:** Unbounded software rasterizer threading and surface capture were unreliable in this container. This does not establish Android hardware performance or guarantee that a long browser journey will succeed.

**How to apply:** Prefer this bounded native setup when the normal capture browser cannot render WebGL. Use the local artifact proxy for internal diagnostics to avoid the external development-warning banner covering the game's top controls; still present the normal artifact to the user.
