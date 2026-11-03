---
name: World visibility
description: Keep the city visually complete without loading every detailed asset on mobile.
---

Streaming should change architectural detail, not whether a reserved city site exists. Preserve inexpensive distant silhouettes until the detailed model is active, including while loading or after a failed download.

**Why:** The user reported that most things on the map were invisible. Empty reservations combined with short model-loading radii left whole areas blank; separately, source towers had been placed directly over mosque landmarks. Loading all detailed architecture at once would ignore the Android fleet and texture budget.

**How to apply:** Keep source-detail and distant representations mutually exclusive and restore the distant version when source detail unloads. Drain deferred model requests even while the player stands still. Protect landmark and service footprints independently of nearby tower placement, and derive map pins from actual scene coordinates.
