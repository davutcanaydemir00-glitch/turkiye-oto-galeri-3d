---
name: Fleet rendering budget
description: Why licensed, detailed source models still need a game-specific material and runtime budget.
---

Do not assume a detailed, correctly licensed GLB is already suitable for a moving traffic fleet. Preserve its authored geometry and reflections, but review high-transmission glazing and lamp covers before using the source materials unchanged.

**Why:** Native software-rendered driving screenshots succeeded, but a later whole-fleet/reload interaction test became unresponsive during loading. The imported architectural models also contained nearly full optical transmission on windows and light covers, adding expensive full-scene refraction rendering that geometry batching alone does not remove. This was a concrete material-budget issue, not proof that every browser/device would fail.

**How to apply:** Favor reflective tinted alpha glazing for the fleet and avoid optical transmission on every traffic window/light cover. Keep shared buffers and textures, and test the full driving scene plus a preview-to-drive round trip. An isolated source image, CPU geometry check, or software-rendered still does not establish interactive real-device performance.

When replacing optical transmission with alpha glazing, recalibrate its base tint as well as opacity.

**Why:** Source glass designed for transmission can have a near-white base; disabling refraction alone made the game's windows look like white panels in actual driving views.

**How to apply:** Keep the original surface geometry and maps, but use a dark automotive tint with controlled reflection and verify both the exterior and cockpit rather than relying on geometry tests.

Budget decoded image memory separately from GLB file size. A small GLB can contain many highly compressed 2048-square, almost uniform textures that still allocate large GPU images.

**Why:** The imported sports car's twelve 2048-square maps were inexpensive compressed files but an unnecessary mobile texture-memory cost. Architectural imports likewise combined modest geometry with large texture sets.

**How to apply:** Preserve detailed geometry, UVs, normal/roughness maps and material assignments while capping real-detail images for mobile. Reduce genuinely constant maps further, but do not mistake two-color foliage/alpha masks for uniform color. Load the selected vehicle and nearby scenery first instead of eagerly parsing the whole catalogue.
