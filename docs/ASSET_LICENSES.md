# Cozy Room Asset, Package & Skill License Registry

Every external library, 3D model, texture, audio asset, font, and agent skill bundled or used in Cozy Room must be tracked here with its source and license.

## 1. Bundled 3D Models & Textures

| Asset Path | Origin | License | Notes |
| --- | --- | --- | --- |
| `public/models/armchair_mustard.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/armchair_mustard/`) | Project-owned (Proprietary/Original) | Phase 2 G2 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (98.9 KB, 1 draw call) |
| `public/models/books_stack.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset (`assets-src/books_stack/`) | Project-owned (Proprietary/Original) | Phase 4 P4-6b — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`1,630` tris, `44.3 KB`, `1` draw call, `1` UV channel, 4 staggered clothbound hardcovers + crimson ribbon + tucked slip & brass clip) |
| `public/models/bookshelf_tall.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/bookshelf_tall/`) | Project-owned (Proprietary/Original) | Phase 4 P4-1 v2 — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`6,802` tris, `98.4 KB`, `1` draw call, `1` UV channel, tapered legs + corbels + 7 story props aligned with `moodboard_04`) |
| `public/models/desk_oak.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/desk_oak/`) | Project-owned (Proprietary/Original) | Phase 2 G1 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (91.2 KB, 1 draw call) |
| `public/models/frame_art_large.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset w/ original numpy herbarium artwork (`assets-src/frame_art_large/`) | Project-owned (Proprietary/Original) | Phase 4 P4-4a — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`1,550` tris, `33.6 KB`, `1` draw call, `1` UV channel, stepped aged-oak frame + brass fillet & plaque + pressed-fern specimen plate + braided wire back) |
| `public/models/frame_photo_small.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset w/ original numpy dusk watercolor (`assets-src/frame_photo_small/`) | Project-owned (Proprietary/Original) | Phase 4 P4-4b — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`816` tris, `25.9 KB`, `1` draw call, `1` UV channel, honey-pine frame + masking-taped rooftop dusk postcard + rear easel leg & brass sawtooth) |
| `public/models/lamp_desk_warm.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/lamp_desk_warm/`) | Project-owned (Proprietary/Original) | Phase 2 G3 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal + `256×256` WebP Emissive (93.1 KB, 1 draw call) |
| `public/models/mug_ceramic.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset (`assets-src/mug_ceramic/`) | Project-owned (Proprietary/Original) | Phase 4 P4-6a — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`1,268` tris, `32.4 KB`, `1` draw call, `1` UV channel, speckled stoneware + dipped terracotta rim + glossy brew + hanging teabag tag) |
| `public/models/plant_monstera.glb` | Original Blender 5.3 sculpted & Cycles-baked hero asset (`assets-src/plant_monstera/`) | Project-owned (Proprietary/Original) | Phase 2 G4 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal (82.7 KB, 2 primitives sharing 1 ORM material for pot/foliage breeze sway) |
| `public/models/plant_pothos_small.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset (`assets-src/plant_pothos_small/`) | Project-owned (Proprietary/Original) | Phase 4 P4-5 — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`3,608` tris, `59.2 KB`, `2` primitives sharing `1` ORM material for pot/foliage sway, `1` UV channel, craquelure dipped clay pot + variegated trailing heart leaves + wooden stake) |
| `public/models/rug_woven_warm.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset (`assets-src/rug_woven_warm/`) | Project-owned (Proprietary/Original) | Phase 4 P4-2 — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor/Normal & `256×256` WebP ORM (`2,624` tris, `43.0 KB`, `1` draw call, `1` UV channel, kilim flatweave + curled corner + 36 hand-knotted tassels + maker's tag) |
| `public/models/side_table_round.glb` | Original Blender 5.3 sculpted & Cycles-baked secondary asset (`assets-src/side_table_round/`) | Project-owned (Proprietary/Original) | Phase 4 P4-3 — Draco glTF 2.0 + 2× SSAA `512×512` WebP BaseColor & `256×256` WebP ORM/Normal (`3,324` tris, `59.2 KB`, `1` draw call, `1` UV channel, satin beech + teacup ring + brass ferrules + woven rattan shelf + celadon coasters & folded linen) |
| `public/models/teapot_ceramic_set.glb` | Original procedural/Blender export for Cozy Room | Project-owned (Proprietary/Original) | Draco-compressed glTF 2.0 |
| `public/models/vinyl_player_retro.glb` | Original Blender 5.3 sculpted, rigged & Cycles-baked hero asset (`assets-src/vinyl_player_retro/`) | Project-owned (Proprietary/Original) | Phase 2 G5 — Draco glTF 2.0 + 2× supersampled `512×512` WebP BaseColor/ORM/Normal + `256×256` RGBA smoked-acrylic dust cover (`88.0 KB`, 2 primitives, 2-bone `PlatterSpin` rig, original procedural `"ATTIC SUNSET"` sleeve art) |
| `public/textures/lightmaps/room_01_attic_nook_ao.webp`, `room_01_attic_nook_morning.webp`, `room_01_attic_nook_golden_hour.webp`, `room_01_attic_nook_rainy_night.webp` | Original Blender 5.3 Cycles OPTIX baked 512×512 architectural AO & 3-mood indirect GI shell lightmaps (`assets-src/room_01_lightmaps/bake_room01_lightmaps.py`) | Project-owned (Proprietary/Original) | Phase 2 Golden Slice — `15.6 KB` total across all 4 atlases; composited with dynamic player wall paint via `uv1` |
| `public/textures/thumbnails/*.webp` (`22` items) | Original Blender 5.3 Cycles OPTIX transparent-alpha 224×224 catalog Polaroid thumbnails (`assets-src/catalog_thumbnails/render_catalog_thumbnails.py`) | Project-owned (Proprietary/Original) | Phase 3 Renovation Notebook — `198.3 KB` total across all 22 placeable catalog items (`0` extra runtime WebGL contexts) |
| `public/textures/vistas/vista_*.jpg` | Original generated window vistas for Cozy Room | Project-owned (Proprietary/Original) | Offline morning / golden hour / rainy night backdrops |
| `docs/moodboard/moodboard_*.jpg` | Original AI-assisted concept art direction plates generated for Phase 1 | Project-owned (Design reference only) | Stored under `docs/` only — never bundled into `dist/` or Android APK |
| `docs/ui-concepts/concept_*.jpg` | Original AI-assisted Phase 3 UI/UX concept comparison plates | Project-owned (Design reference only) | Stored under `docs/` only — never bundled into `dist/` or Android APK |
| `android/app/src/main/res/**/ic_launcher*.png`, `ic_splash_icon.png`, `splash.png` | Original generated Cozy Room diorama artwork | Project-owned (Proprietary/Original) | Custom Android launcher & splash assets |
| `public/draco/draco_decoder.wasm`, `draco_wasm_wrapper.js` | Google Draco via `three` (`node_modules/three/examples/jsm/libs/draco/gltf/`) | Apache-2.0 | Offline WASM Draco mesh decoder |

## 2. Audio & Fonts

| Resource | Origin | License | Notes |
| --- | --- | --- | --- |
| `public/audio/wood_01..03.ogg`, `pry_01..02.ogg`, `soft_01..03.ogg`, `ceramic_01..03.ogg`, `metal_01..02.ogg` | **Kenney — Impact Sounds** (`kenney.nl/assets/impact-sounds`, mirrored in `Robj1925/free-sfx-library`) | **CC0 1.0 Universal** (Public Domain) | 13 recorded multi-variant material placement & pry impact foley samples |
| `public/audio/creak_01..03.ogg`, `cloth_01..03.ogg`, `paper_01..02.ogg`, `book_place_01.ogg` | **Kenney — RPG Audio** (`kenney.nl/assets/rpg-audio`, mirrored in `Robj1925/free-sfx-library`) | **CC0 1.0 Universal** (Public Domain) | 9 recorded wood creak, cloth scrub/stash, and book/note foley samples |
| `public/audio/ui_click_01..02.ogg`, `ui_switch_01..02.ogg`, `pop_01..02.ogg`, `chime_01..02.ogg`, `error_01.ogg` | **Kenney — Interface Sounds** (`kenney.nl/assets/interface-sounds`, mirrored in `Robj1925/free-sfx-library`) | **CC0 1.0 Universal** (Public Domain) | 9 UI click, tool switch, trash pop, chime, and gentle invalid bump samples |
| `public/audio/rain_drops.ogg` | **garsipal — Red Eclipse Ambience** (`water_drops.ogg`, mirrored in `Robj1925/free-sfx-library`) | **CC0 1.0 Universal** (Public Domain) | Layered rainy-night ambient window water drops |
| Layered Ambient Music Bed & Procedural Audio Fallback (`src/platform/audio.ts`) | Original TypeScript WebAudio synthesis | Project-owned | 3-channel mixer (`Music`, `SFX`, `Ambience`) with progress-reactive mood chords and offline fallback |
| `public/fonts/Vazirmatn-Regular.woff2`, `Vazirmatn-SemiBold.woff2`, `Vazirmatn-Bold.woff2` | **Saber Rastikerdar — Vazirmatn v33.003** (`github.com/rastikerdar/vazirmatn`) | **SIL Open Font License 1.1 (OFL-1.1)** | Offline Persian (`fa` RTL) & Latin UI font weights (`152.7 KB` total WOFF2) |
| Latin Editorial Serif Fallback | OS built-in Georgia / Serif stack via Tailwind CSS | OS built-in | Paired with Vazirmatn for Renovation Notebook paper headings |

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
| 10 custom Cozy Room skills (`cozy-art-direction`, `blender-asset-pipeline`, `blender-visual-critique-loop`, `stylized-pbr-and-baking`, `moodboard-to-design-tokens`, `ui-moodboard-visual-audit`, `save-safety`, `android-device-qa`, `game-feel-audio`, `real-room-capture`) | Authored for Cozy Room (`.agents/skills/`) | Project-owned | Active (upgraded 3D + UI visual pipeline) |
