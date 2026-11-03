---
name: Owned asset cancellation safety
description: Why project-owned model downloads must not forward browser cancellation into the storage SDK's lazy stream.
---

Keep approved model downloads independent of a particular browser response, with bounded concurrency, deduplicated reads, and a bounded byte cache.

**Why:** With Google Cloud Storage SDK 8 and Node 24, destroying a newly created storage read stream on a browser disconnect caused an uncaught `ERR_STREAM_UNABLE_TO_PIPE` inside the SDK's later response callback. Routine Vite reloads could crash the entire API, not merely cancel one model request.

**How to apply:** For these allowlisted, size-limited assets, finish the shared storage download and validate its bytes before responding. Skip sending if that client has disconnected. Do not restore direct cancellation of the SDK's lazy stream without an explicit abort-race regression check.
