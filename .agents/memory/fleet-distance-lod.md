---
name: Fleet distance LOD
description: How non-player cars stay cheap on phones; tiers by distance plus a separate far GLB per vinish body.
---
Non-player cars use distance tiers: hide tiny/small parts first, then swap to a separate `vehicle-<id>-far` GLB collapsed at load into ~3 meshes (paint, glass, vertex-colour-baked rest). The player car never gets the far copy.

**Why:** each vinish car is ~90 meshes; ~9 cars in the market caused ~1100 draw calls and the stutter on mobile. With tiers + far LOD the same scene measured ~710.

**How to apply:** when adding a new vinish body, also import its `-far` entry (importer adds it automatically; ratio 0.1, error 0.04, lockBorder false, 256px textures) and restart the API. The Ferrari ("sport") has no far model; the client falls back to full detail on 404.
