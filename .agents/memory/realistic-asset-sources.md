---
name: Realistic asset sources
description: Which free model sources passed the user's realism bar for cars and people, and gotchas when adding new ones.
---

Cars: vinish.dev (CC BY 4.0) bodies replaced the boxy generic Innerscene shells for every non-Ferrari template; the Ferrari 458 stays. People: Innerscene "locomotion-collection" CC0 rigs (Sam, Maya, Jordan, Harper) share one 56-bone rig and identical clip names, so crowd clones can mix them freely. vinish.dev people were rejected as too low-detail.

**Why:** The user asked for all cars and characters to be realistic; boxy shells and recoloured Sam clones did not meet that.

**How to apply:** Keep credits in the in-game asset list in sync with the importer (CC BY requires attribution). After importing new asset ids, restart the API server — it reads the manifest at startup, so new ids return 404 until restart. Every crowd member uses a realistic body: full detail within ~28 m, a simplified "-far" copy of the same person beyond that. Primitive figures are only a loading/failure fallback.

Gotcha: when cloning a mesh material for crowd variation, keep a single material if the source was single. A one-item material array on a mesh without geometry groups renders nothing (and its skeleton never updates), so the people silently vanished. Check visibility in a real WebGL capture, not only scene-graph flags.
