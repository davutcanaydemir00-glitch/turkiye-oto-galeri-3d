---
name: Cloud save trust and offline progress
description: Legacy-save trust boundary, ordered offline actions, and preserving cloud progress during a local restart.
---

Existing offline progress is a one-time legacy migration, not cryptographically verified earnings. Preserve the user's 50M test funds; do not silently remove them.

**Why:** The approved account task explicitly requires preserving existing progress and excludes removing the test-money top-up. A pre-account local save has no trustworthy historical ledger.

**How to apply:** Keep legacy imports distinct from verified purchase receipts. Payment and player-trading work must not assume imported funds or cars prove a real-money entitlement.

Offline money and ownership changes must retain their order; do not collapse a purchase, listing, and sale into a single final snapshot.

**Why:** A server validating a final snapshot cannot reconstruct an intervening sale listing or reliably charge the right transaction twice after a lost response.

**How to apply:** Persist an ordered journal with stable operation ids, acknowledge only committed heads, and stop on revision conflicts rather than overwriting either copy. Restore the existing account journal without waiting for profile or cloud requests; those requests cannot gate recording offline actions.

Once transmission has been attempted, an operation's payload and expected revision must remain immutable across timeouts and reloads, not merely while a request is in flight.

**Why:** A lost response does not mean the server rejected the request. Reusing its id with newly merged driving data conflicts with the server's payload-bound idempotency.

**How to apply:** Durably freeze an attempted head before transmission, append later actions separately, and retain that frozen request until its acknowledgement is durably stored.

A new local game must not erase or reset an established account's cloud balance.

**Why:** Repeating an offline reset would otherwise grant test funds again or destroy the established cloud garage.

**How to apply:** Treat local restarts as explicitly offline until the player reloads the account's cloud save; preserve a local backup before replacing progress.
