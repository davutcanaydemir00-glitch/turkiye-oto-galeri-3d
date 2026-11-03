---
name: Large binary asset reads
description: Distinguish successful HTTP transport from Chromium Blob conversion failures before changing source models.
---

Treat full-byte download and Blob conversion as separate failure points. Do not reduce model geometry just because a browser reports `Failed to fetch` after HTTP 200.

**Why:** Native Chromium repeatedly failed `Response.blob()` for an intact roughly 10.75 MB character GLB, while the same URL's `arrayBuffer()` completed and a Blob constructed from those bytes could be fetched intact. This happened before GLTF parsing, not during rendering. It is an observed browser-path failure, not proof of a universal file-size limit or an Android hardware limitation.

**How to apply:** For large binary assets, verify full response bytes and object-URL readability independently. Preserve the binary contents when constructing Blobs, including reads from CacheStorage. Keep large-payload regression coverage instead of degrading a valid source model to hide a transport/conversion failure.
