---
name: Player market locks
description: Durable rules for player-to-player vehicle listings and cloud-save safety.
---

Player-to-player listings are separate from the local dealer/NPC listing system. A listed vehicle stays locked against driving, local resale, and modification until the player cancels the listing or it sells. Only inactive vehicles can be listed; the current vehicle is not switched automatically.

**Why:** The server must be the authority for ownership and balances, while offline saves and the game's driving state must not change a car that another player can buy.

**How to apply:** Keep listing state in the server-backed marketplace, preserve the local save journal, and reconcile a completed trade only when no local save operations are pending.
