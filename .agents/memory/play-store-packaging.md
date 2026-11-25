---
name: Google Play packaging
description: How this web game ships to Google Play and what must stay in place for it.
---
The game ships to Google Play as a Trusted Web Activity (PWABuilder/Bubblewrap AAB pointing at the published URL); there is no native Android project in the repo.
**Why:** Replit has no Android SDK/signing; TWA lets web republishes update the Play app without new uploads.
**How to apply:** keep manifest PNG icons, fullscreen + landscape, public/privacy.html, and add public/.well-known/assetlinks.json (with Play App Signing SHA-256) once the user has a signing key. User guide is GOOGLE_PLAY.md in the artifact.
Touch driving uses an analog wheel + D/N/R selector; omitting `gear` in motion input keeps the old brake-then-reverse behaviour for callers that don't pass it.
