---
name: Visual realism expectation
description: The user's repeated request concerns the actual driving graphics, not just UI polish.
---

The user repeated: “hala gerçekçi yap yüzde yüz gerçekçi olsun”.

The user also specified: “oyundaki tüm araçları bunun gibi gerçekçi yap”, with a glossy white hypercar reference featuring curved panels, detailed wheels, dark glass, sharp headlights and aero parts. This applies to the whole fleet, not just the selected player vehicle.

**Why:** Prior procedural-scene improvements did not meet their visual expectations, while preview captures still displayed the simple 2D fallback.

Passing geometry/build checks is not evidence of visual quality. Actual mesh inspection exposed inflated capsule-like bodies and glazing detached from body panels even after those checks passed.

**How to verify:** Inspect rendered silhouettes and panel connections across several classes, not just polygon counts. If WebGL is unavailable, an actual-mesh CPU projection can diagnose geometry placement, but cannot verify physical materials, reflections, or the in-game WebGL appearance.

**How to apply:** Prioritize detailed, licensed 3D geometry, realistic materials and lighting in the actual driving view, including traffic and parked vehicles. Vehicle previews must also reflect vehicle class and paint rather than a generic car icon. Do not substitute management UI restyling for this request. Make renderer and asset failures explicit; never describe the 2D fallback as the improved realistic game, and do not promise literal 100% realism.
