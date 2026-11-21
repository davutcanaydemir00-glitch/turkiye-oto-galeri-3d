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

The user explicitly corrected the target: “Oyun Android mobil cihazlar için geliştiriliyor. Bilgisayar oyunu tasarlama.” Use a landscape phone layout and real touch driving; keyboard input is only for testing.

**Why:** The prior desktop-oriented presentation and low-poly city did not solve their request.

The current quality gate is: “Önce tek bir gerçekçi araba ve gerçekçi şehir sahnesi oluştur. Bu kalite sağlandıktan sonra diğer araçları ekle.” Obtain actual free, appropriately licensed GLB/GLTF files and integrate them into the project; do not declare completion with sample loaders or missing model files.

**How to apply:** Verify the actual car and streetscape at road level in landscape mobile dimensions before adding catalogue variety. Preserve the existing driving system, and do not count menu/color changes as the requested graphical improvement.

The user repeated their dissatisfaction and specified: “şehir istambul olsun büyük bir şehir yap açık oto pazarı yap sürücü arabadan inip binsin”. Their newer references show dense Turkish urban streets, a coastal road, glazed dealerships, workshop/car-wash/fuel settings, detailed glossy cars, and landscape mobile driving controls.

**Why:** A sparse generic town with improved menus still did not meet their intended Istanbul automotive game.

**How to apply:** Treat Istanbul identity, an actually explorable larger road network, a walkable outdoor car market, and real driver exit/walk/re-entry as product requirements. Judge the actual street-level world and those interactions, not only names, minimap artwork, source thumbnails, or static showroom images.

Inspect an asset's actual rendered shape before accepting it. Labels such as “detailed”, “realistic” and “game-ready”, file size, and high polygon counts are not evidence that a vehicle looks realistic.

**Why:** Some downloadable procedural vehicles advertised as realistic still had toy-like bodies; importing more of them did not meet the user's reference.

**How to apply:** Reject unsuitable silhouettes before integration, and verify accepted models again in the actual street scene. A polished source render does not establish that the game's materials, lighting, or surrounding architecture work correctly.
