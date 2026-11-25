---
name: Dealership and city services
description: Rules for the walk-in showroom, car park bays, live fuel pumps and drive-in wash.
---

Owned cars always get a real bay: 8 showroom slots first, then the car-park bays; the active car is never assigned. Gallery capacity is 8 + 4 per expansion level, and the car park must hold every expansion car.
Car-park bay order is side lot (12) then the annex across the street beside the fuel station (24); only append new bays, never reorder, because saved poses match bays by position.
**Why:** the user asked for one main gallery with room for exactly 8 cars for trading, plus a car park.
**How to apply:** when changing capacity, slot geometry or the dealer plot, update the protected-place lists in both district files, the map pin and the dealership test together.

Fuel is bought live in small chunks while a button is held; the pump display must show exactly what the save charged (whole lira per chunk). The wash only charges on completion; driving out cancels for free.
**Why:** the user asked for "canlı yakıt" and a wash that runs when the car drives in.

Headless WebGL checks run very slowly (low fps), so walking/filling distances in scripted tests are much shorter than on a phone; spawn close to the target via the saved worldParking pose of the active car.
