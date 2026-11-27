---
name: Dealership and city services
description: Rules for the walk-in showroom, car park bays, live fuel pumps and drive-in wash.
---

Owned cars always get a real bay: indoor showroom (8), forecourt vitrin either side of the entrance (4; replaced two decorative non-owned cars at the user’s request), then the open-air showroom across the street (24), then the side car park (12); the active car is never assigned. Gallery capacity is 36 + 4 per expansion level; the side car park must hold every expansion car.
Only append new bays, never reorder or move them: saved poses match bays by position. The user asked (2026-11-26) for the lot across the street to be part of the gallery and used as vitrin.
**Why:** the user asked for one main gallery with room for exactly 8 cars for trading, plus a car park.
**How to apply:** when changing capacity, slot geometry or the dealer plot, update the protected-place lists in both district files, the map pin and the dealership test together.

Fuel is still paid live in small chunks, but since 2026-11-27 the player does not hold a button: they order (full tank or a lira amount) and a pump attendant walks to the car and fills it; the pump display must show exactly what the save charged (whole lira per chunk). Driving away or "DUR" stops it. The wash only charges on completion; driving out cancels for free.
**Why:** the user asked for "canlı yakıt", then for staff at the station to do the filling.
The station shop is a walk-in market (cashier inside, purchases validated in one save update; no charge when an item would have no effect). The kerb in front of the gallery was removed at the user's request (2026-11-27) via a sidewalk-gap list shared by the street mesh and ground height.
Headless walking is ~20x slower than real time: reaching the shop door from the pumps takes ~2 minutes of held ArrowUp.

Headless WebGL checks run very slowly (low fps), so walking/filling distances in scripted tests are much shorter than on a phone; spawn close to the target via the saved worldParking pose of the active car.
