---
name: Fleet rendering budget
description: Why licensed, detailed source models still need a game-specific material and runtime budget.
---

Do not assume a detailed, correctly licensed GLB is already suitable for a moving traffic fleet. Preserve its authored geometry and reflections, but review high-transmission glazing and lamp covers before using the source materials unchanged.

**Why:** Native software-rendered driving screenshots succeeded, but a later whole-fleet/reload interaction test became unresponsive during loading. The imported architectural models also contained nearly full optical transmission on windows and light covers, adding expensive full-scene refraction rendering that geometry batching alone does not remove. This was a concrete material-budget issue, not proof that every browser/device would fail.

**How to apply:** Favor reflective tinted alpha glazing for the fleet and avoid optical transmission on every traffic window/light cover. Keep shared buffers and textures, and test the full driving scene plus a preview-to-drive round trip. An isolated source image, CPU geometry check, or software-rendered still does not establish interactive real-device performance.
