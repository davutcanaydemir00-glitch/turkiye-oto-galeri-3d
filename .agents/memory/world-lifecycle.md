---
name: Driving world lifecycle
description: The relationship between traffic initialization, idle collision damage, derived vehicle stats and renderer stability.
---

Initialize all traffic transforms before the first player collision check. A stationary overlap must not repeatedly damage the vehicle; damage should correspond to a new, meaningful moving impact.

Keep live physics/stat updates separate from scene reconstruction. Actor identity, paint and actual visual upgrades may justify a new model; ordinary telemetry or crash-derived physics values should not restart the renderer.

**Why:** Traffic once remained at the default origin until after collision detection. This falsely hit the idle player, changed vehicle condition and effective stats, and caused scene recreation with another origin overlap. The resulting renderer churn complicated diagnosis of black views, failed previews and software-GPU instability.

**How to apply:** Check the warm-cache and first-frame paths, not only a scene after several frames. Verify no idle damage and that one collision cannot become a repeated callback/rebuild loop. Handle graphics-context loss explicitly, stop simulation on a lost view, and never cache a blank snapshot as a successfully rendered car.
