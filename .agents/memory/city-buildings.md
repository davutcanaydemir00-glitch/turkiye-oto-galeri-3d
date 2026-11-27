---
name: City building realism
description: How the procedural Istanbul parcel buildings get realistic detail and textures; constraints for future changes.
---
Procedural parcel buildings are one merged facade mesh (meter-scaled UVs + vertex-color tint) plus instanced window surrounds/sashes/glass, shutters, balconies, cumba bays and merged hip-roof tiles. Photographic CC0 ambientCG maps (Plaster001, RoofingTiles012A) are loaded by the game and attached by mesh name.
**Why:** user asked for "all buildings 3D and realistic"; stretched textures on instanced unit boxes looked flat.
**How to apply:** keep the parcel planner and collider boxes unchanged (tests rely on them); add new facade detail as instanced pieces, not per-building meshes, to stay within the mobile budget. User has not yet reacted to this pass.
