---
name: Driving world lifecycle
description: The relationship between traffic initialization, idle collision damage, derived vehicle stats and renderer stability.
---

Initialize all traffic transforms before the first player collision check. A stationary overlap must not repeatedly damage the vehicle; damage should correspond to a new, meaningful moving impact.

Keep live physics/stat updates separate from scene reconstruction. Actor identity, paint and actual visual upgrades may justify a new model; ordinary telemetry or crash-derived physics values should not restart the renderer.

**Why:** Traffic once remained at the default origin until after collision detection. This falsely hit the idle player, changed vehicle condition and effective stats, and caused scene recreation with another origin overlap. The resulting renderer churn complicated diagnosis of black views, failed previews and software-GPU instability.

**How to apply:** Check the warm-cache and first-frame paths, not only a scene after several frames. Verify no idle damage and that one collision cannot become a repeated callback/rebuild loop. Handle graphics-context loss explicitly, stop simulation on a lost view, and never cache a blank snapshot as a successfully rendered car.

The visual day/night cycle is independent of the financial game day.

**Why:** A short animated lighting cycle must not unexpectedly advance the dealership ledger or charge rent and wages. Time-of-day atmosphere was requested, not faster financial progression.

**How to apply:** Keep lighting time separate from save-game day progression when adding weather, clocks or time controls.

When traffic stops for a signal or yields, pause its path progression rather than clamping its visible position while a global path clock continues.

**Why:** Clamping a globally timed trajectory made vehicles jump to stop lines and then jump past red lights. Constant wheel animation also made stationary cars look as if they were still driving.

**How to apply:** Retain per-vehicle path time through stops and resume continuously; derive wheel rotation from distance actually traveled. Keep the safe initial transforms and impact gating above.
