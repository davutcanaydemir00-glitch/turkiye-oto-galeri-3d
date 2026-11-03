---
name: Large canvas render budget
description: Why Android game rendering must also handle oversized Design Canvas iframes.
---

The selected game iframe on the Design Canvas has reached 7,778×5,294 CSS pixels. Do not assume that an Android-targeted game is always rendered inside a phone-sized viewport.

**Why:** That surface is over 41 million pixels before device-pixel scaling. A DPR ceiling alone cannot keep its framebuffer allocation or fill rate reasonable.

**How to apply:** Keep a quality-specific total render-pixel ceiling independent of CSS size, while preserving camera aspect ratio and full-size UI layout. Apply it during initial sizing and every resize; do not remove it when improving graphical detail.
