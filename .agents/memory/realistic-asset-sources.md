---
name: Realistic asset sources
description: Which free model sources passed the user's realism bar for cars and people, and gotchas when adding new ones.
---

Cars: vinish.dev (CC BY 4.0) bodies replaced the boxy generic Innerscene shells for every non-Ferrari template; the Ferrari 458 stays.

People: Microsoft Rocketbox (MIT, github.com/microsoft/Microsoft-Rocketbox) photo-textured adults are now the player, street and market people. They replaced the Innerscene MakeHuman rigs (Sam/Maya/Jordan/Harper), which the user still found not realistic enough. vinish.dev people were rejected as too low-detail. All Rocketbox avatars share an 81-bone "Bip01" rig, so the shared Rocketbox animation FBXs (idle_breathe_01, walk_neutral_01, run_neutral_01) work on every body.

**Why:** The user asked twice for all characters to be realistic; MakeHuman rigs and recoloured clones did not meet that.

**How to apply:**
- Conversion recipe (no Blender here): open a headless-Chromium page that uses three's FBXLoader. Register `TGALoader` via `manager.addHandler` or the textures load empty. Redirect `/Export/*.tga` to `/Textures/`, downsample, and export with GLTFExporter. Lock the Bip01 X/Z root motion so the clips play in place. Upload to `<public prefix>/android-street/assets/<sha>.glb` and add the asset to the manifest.
- Near and far copies are named `rb-<identity>-...`, so the identity matches between them.
- Keep the in-game credits in sync with the assets.
- After importing new asset ids, restart the API server. It reads the manifest at startup, so new ids return 404 until the restart.
- Every crowd member uses a realistic body: full detail within ~28 m, and a "-far" copy of the same person beyond that. Primitive figures are only a loading or failure fallback.

Gotcha: when cloning a mesh material for crowd variation, keep a single material if the source was single. A one-item material array on a mesh without geometry groups renders nothing, and its skeleton never updates, so the people silently vanished. Check visibility in a real WebGL capture, not only scene-graph flags.
