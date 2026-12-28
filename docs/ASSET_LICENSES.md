# Cozy Room Asset, Package & Skill License Registry

Every external library, 3D model, texture, audio asset, font, and agent skill bundled or used in Cozy Room must be tracked here with its source and license.

## 1. Bundled 3D Models & Textures

| Asset Path | Origin | License | Notes |
| --- | --- | --- | --- |
| `public/models/armchair_mustard.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/armchair_mustard/`) | Project-owned (Proprietary/Original) | Phase 2 G2 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (98.9 KB, 1 draw call) |
| `public/models/desk_oak.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/desk_oak/`) | Project-owned (Proprietary/Original) | Phase 2 G1 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (91.2 KB, 1 draw call) |
| `public/models/lamp_desk_warm.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/lamp_desk_warm/`) | Project-owned (Proprietary/Original) | Phase 2 G3 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal + `256×256` WebP Emissive (93.1 KB, 1 draw call) |
| `public/models/plant_monstera.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/plant_monstera/`) | Project-owned (Proprietary/Original) | Phase 2 G4 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (82.7 KB, 2 primitives sharing 1 ORM material for pot/foliage breeze sway) |
| `public/models/teapot_ceramic_set.glb` | Original procedural/Blender export for Cozy Room | Project-owned (Proprietary/Original) | Draco-compressed glTF 2.0 |
| `public/models/vinyl_player_retro.glb` | Original Blender 5.3 sculpted, rigged & Cycles-baked hero asset (`assets-src/vinyl_player_retro/`) | Project-owned (Proprietary/Original) | Phase 2 G5 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal + `256×256` RGBA smoked-acrylic dust cover (`88.0 KB`, 2 primitives, 2-bone `PlatterSpin` rig, original procedural `"ATTIC SUNSET"` sleeve art) |
| `public/textures/vistas/vista_*.jpg` | Original generated window vistas for Cozy Room | Project-owned (Proprietary/Original) | Offline morning / golden hour / rainy night backdrops |
| `docs/moodboard/moodboard_*.jpg` | Original AI-assisted concept art direction plates generated for Phase 1 | Project-owned (Design reference only) | Stored under `docs/` only — never bundled into `dist/` or Android APK |
| `android/app/src/main/res/**/ic_launcher*.png`, `ic_splash_icon.png`, `splash.png` | Original generated Cozy Room diorama artwork | Project-owned (Proprietary/Original) | Custom Android launcher & splash assets |
| `public/draco/draco_decoder.wasm`, `draco_wasm_wrapper.js` | Google Draco via `three` (`node_modules/three/examples/jsm/libs/draco/gltf/`) | Apache-2.0 | Offline WASM Draco mesh decoder |

## 2. Audio & Fonts

| Resource | Origin | License | Notes |
| --- | --- | --- | --- |
| Procedural WebAudio SFX & Ambience (`src/platform/audio.ts`) | Original TypeScript WebAudio synthesis | Project-owned | Planned replacement with licensed recorded audio in later phase |
| UI Typography | System UI / Serif stacks via Tailwind CSS | OS built-in | Zero third-party font files bundled |

## 3. Runtime Packages (Key Dependencies)

| Package | License | Purpose |
| --- | --- | --- |
| `react`, `react-dom` | MIT | UI runtime |
| `three`, `@react-three/fiber`, `@react-three/drei` | MIT | 3D WebGL diorama renderer |
| `zustand`, `zod` | MIT | State bridge & schema validation |
| `@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`, `@capacitor/preferences`, `@capacitor/filesystem`, `@capacitor/share` | MIT | Offline Android native shell, haptics, storage & photo export/share |

## 4. Workspace Agent Skills (`.agents/skills/`)

| Skill Group | Source | License | Status |
| --- | --- | --- | --- |
| 26 general engineering skills (`test-driven-development`, `debugging-and-error-recovery`, etc.) | `addyosmani/agent-skills` (`skills-lock.json`) | MIT | Installed |
| 6 custom Cozy Room skills (`cozy-art-direction`, `blender-asset-pipeline`, `save-safety`, `android-device-qa`, `game-feel-audio`, `real-room-capture`) | Authored for Cozy Room (`cozyroom-skills.zip`) | Project-owned | Installed after audit |
