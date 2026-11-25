---
name: Realistic asset sources
description: Which free model sources passed the user's realism bar for cars and people, and gotchas when adding new ones.
---

Cars: vinish.dev (CC BY 4.0) bodies replaced the boxy generic Innerscene shells for every non-Ferrari template; the Ferrari 458 stays. People: Innerscene "locomotion-collection" CC0 rigs (Sam, Maya, Jordan, Harper) share one 56-bone rig and identical clip names, so crowd clones can mix them freely. vinish.dev people were rejected as too low-detail.

**Why:** The user asked for all cars and characters to be realistic; boxy shells and recoloured Sam clones did not meet that.

**How to apply:** Keep credits in the in-game asset list in sync with the importer (CC BY requires attribution). After importing new asset ids, restart the API server — it reads the manifest at startup, so new ids return 404 until restart. Detailed people only swap in within ~28 m; farther crowd members are still primitive figures by design.
