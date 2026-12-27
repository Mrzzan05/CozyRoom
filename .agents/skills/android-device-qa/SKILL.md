---
name: android-device-qa
description: Use before calling any Cozy Room change done that touches Android, rendering, UI, storage or export.
---

# Android device QA
1. npm run typecheck && npm test && npm run build
2. npm run android:sync (Node 24+). Confirm capacitor.plugins.json lists every plugin and assets contain models and textures.
3. On a real device: install, cold start time, FPS in busiest room for 5 minutes, heat, back button, pause/resume, save survives force stop, photo export lands in gallery or share sheet.
4. Portrait 360x800: no clipped text, targets >= 48 CSS px, safe areas.
Report each item as passed, failed or NOT TESTED. A browser run is not a device run.
