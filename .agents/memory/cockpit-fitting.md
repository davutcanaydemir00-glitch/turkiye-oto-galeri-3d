---
name: Cockpit fitting and visual verification
description: Why imported vehicle interiors require source-specific cabin envelopes and real exterior/cockpit checks.
---

Fit supplemental interiors to the actual glazing and seating envelope, not to the whole vehicle's bounding box. A long hood and rear engine compartment are not cabin space. Two-seat cars must not receive a generic rear bench.

**Why:** A generic cabin passed the existing CPU fleet checks but a real WebGL view showed the steering wheel on the hood, seat/door blocks through the boot and a mirror above the roof. Correct overall vehicle dimensions do not establish that an interior fits.

**How to apply:** Use authored anchors or per-source cabin profiles, preserve existing authored interiors, and verify both the exterior silhouette and the driver's view. Bound supplemental detail to the selected player car for the fleet's render budget.

Rotate steering rims and instrument needles around local hub pivots, not around a group whose children contain absolute cabin offsets.

**Why:** A correctly shaped wheel still moves unrealistically if its group rotates around the cabin origin instead of its own hub.

**How to apply:** Use local centered geometry and position the pivot group at the hub; check that steering moves the rim without orbiting the dashboard.

A camera inside the cabin bounds is not necessarily a usable driver's camera. Its eyes belong at the seat behind the wheel, and instruments must face the driver rather than the forward face of the dashboard.

**Why:** Bounds-only assertions also accepted a camera ahead of the wheel and instruments hidden behind the dashboard. A forward-facing screenshot exposed both errors.

**How to apply:** Assert the relative eye/wheel/dashboard order and check the actual view frustum, not an absolute longitudinal coordinate.

Inspect opaque source geometry with rays before repeatedly moving the camera to compensate for it. Imported architectural models may contain non-physical light-blocking shells.

**Why:** An authored material named “blockers” concealed the windshield even after the camera and cabin were fitted correctly. Removing that shell required a real cabin floor and low firewall so exterior wheels and the road did not become visible through the cockpit.

**How to apply:** Distinguish lighting helpers from physical bodywork, identify glazing by the source's actual names, and replace helpers with bounded physical interior surfaces where necessary. Do not remove arbitrary meshes merely because their names contain “block”.
