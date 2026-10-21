---
name: Vehicle catalogue growth
description: Honest body-sharing counts and safe catalogue expansion for existing game saves.
---

Vehicle catalogue entries may share an authored 3D source body, but the UI and delivery must distinguish vehicle/version counts from distinct source models. Prefer actual equipment geometry and handling differences over merely recoloring or renaming a car.

**Why:** The user's purpose is realistic cars, not a larger number displayed in the interface. The expansion uses shared high-detail assets and physical equipment profiles rather than a separate imported body for every catalogue entry.

**How to apply:** Keep the source-model count and shared-body descriptions honest when adding versions. Do not later describe all catalogue entries as unique imported 3D bodies.

Catalogue enrichment must run once for newly introduced stable identities, not restore every missing catalogue entry on every load. Preserve the existing save key and owned cars, money, listings, upgrades and history.

**Why:** Buying and selling deliberately remove stock. An unconditional merge against the full catalogue would resurrect those cars after reload and undo the player's progression.

**How to apply:** Version catalogue migrations and backfill only identities introduced by that migration, excluding already-owned or available stock. Verify a purchase followed by reload cannot re-add the purchased vehicle to the market.
