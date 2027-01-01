# Cozy Room

An **offline-first 3D diorama room-cleaning and renovation game** built for **Android (Capacitor)** and mobile web with a strict, deterministic TypeScript architecture and stylized-realism art direction.

> Restore dusty, lived-in rooms — sweep away clutter, pry loose boards, scrub stains, roll fresh lime-plaster paint, unpack forgotten moving boxes, and arrange tactile handcrafted furniture under Morning, Golden Hour, and Rainy Night lighting.

![Cozy Room — Phase 2 Golden Slice Corner Moodboard](docs/moodboard/moodboard_02_golden_slice_corner.jpg)

---

## Highlights & Current Progress

- **Offline-First Android Shell**: Runs 100% offline inside Capacitor 9 WebView with bundled WASM Draco decoders, native `@capacitor/preferences` persistence, `@capacitor/haptics`, and `@capacitor/filesystem` + `@capacitor/share` photo export.
- **Deterministic Pure-Core Engine (`src/core/`)**: Zero React, Three.js, DOM, or browser globals inside simulation code; versioned `v3` Zod save schema with lossless `rle_u8` surface mask persistence and room-version entity merge.
- **100% Sculpted Room 01 (*Cozy Attic Nook* v2) & 3D Sweeping Broom (Phase 4 Room 01 Complete)**: Every single Room 01 item (`20/20` catalog pieces — all 5 Hero assets `G1`–`G5`, redesigned heirloom walnut `bookshelf_tall`, redesigned Persian Toranj medallion `rug_woven_warm`, `side_table_round`, framed botanical & dusk-rooftop wall art, trailing pothos w/ breeze sway, stoneware mug, hardcover stack, 2 moving boxes, boarded window planks, cracked loose floorboard, crumpled newspapers, crushed vintage cans, and attic dust bunnies) is a handcrafted, Cycles-baked Draco+WebP `.glb` (`21` total models in `public/models/`), paired with an animated single-draw-call 3D cottage sweeping broom during trash cleanup and a `v1 → v2` save-safe 3rd keepsake box + 2nd memory note.
- **Stylized-Realism Golden Slice & Renovation Notebook UI (Phases 2 & 3 Complete)**: 3-mood Cycles-baked shell lightmaps (`<= 3` live analytic lights), realistic architectural distress, floor+tabletop contact shadows, beveled walnut dollhouse plinth, 32 verified CC0 audio samples with a 3-channel Music/SFX/Ambience mixer, tactile wet-trail mop feel, configurable `Low/Medium/High` Quality Tiers with idle render throttling, toggleable live Perf HUD, in-canvas 360° Hero Close-Up Inspect Mode, locked `docs/design-tokens.json` (`0` drift violations), and the bilingual **EN + Persian (`فارسی` RTL)** Hybrid **"Renovation Notebook"** UI across all 10 screens with 22 real Cycles-rendered transparent 3D catalog thumbnails and offline **Vazirmatn** typography.
- **3-Device Real Android Verification**: Verified on **Samsung Galaxy A7 (2017)** (`LOW 1.00×`), **Xiaomi Redmi 10A** (`MED 1.50×`), and **Samsung Galaxy S24 Ultra** (`HIGH 1.75×`, `97–120 FPS` active).
- **Mobile-First Touch Controls**: Designed for `360×800` portrait and landscape touchscreens with `>= 48×48px` CSS touch targets, safe-area padding, and dedicated touch arbitration so 2-finger pinch/orbit never fights 1-finger scrubbing/painting.

### Phase 2 Golden Slice — Hero Assets (`G1`–`G5`)

| Asset | Catalog ID | Triangles | Primitives | GLB Size (Draco+WebP) | Interactive & Craft Features |
| :---: | --- | ---: | :---: | ---: | --- |
| **G1** | `desk_oak` | `9,116` | `1` | `91.2 KB` | Warm honey-oak tabletop (`y = 0.75m` flush stackable surface), ink stain & rubbed front edge, ajar drawer with tucked postcard & pencil |
| **G2** | `armchair_mustard` | `13,812` | `1` | `98.9 KB` | Contoured mustard slub upholstery, seated cushion crease, flush BVH-projected piping, splayed walnut legs with brass caps, draped cream cable-knit throw blanket |
| **G3** | `lamp_desk_warm` | `10,482` | `1` | `93.1 KB` | Brushed antique brass articulated arm, fluted vented bell dome, toggle switch thumb patina, coiled terracotta fabric cord + bakelite plug, mood-reactive baked emissive glow |
| **G4** | `plant_monstera` | `14,990` | `2` | `82.7 KB` | 13 sculpted 3D split/fenestrated emerald leaves (zero flat discs), weathered Tuscan terracotta pot with mineral salt ring, saucer river pebbles, bamboo stake + twine, whisper-soft foliage breeze sway |
| **G5** | `vinyl_player_retro` | `6,684` | `2` | `88.0 KB` | Mitered walnut plinth, curved chrome S-tonearm, open smoked-acrylic dust cover with corner dust sheen, 2-bone `PlatterSpin` continuous 33⅓ RPM LP rotation, walnut/brass "Now Playing" stand with original `"ATTIC SUNSET"` sleeve art |

---

## Architecture (Pure Core Law)

The codebase enforces strict, unidirectional layer boundaries verified automatically by `npm run check:layers`:

```text
src/core/      -> 100% pure, deterministic TypeScript engine (ES2022 + Zod only; ZERO DOM/React/Three/Capacitor)
src/content/   -> Data-driven room definitions, catalogs, paint palettes (imports types/schemas from src/core/)
src/renderer/  -> React Three Fiber / Three.js 3D diorama scene, shaders, masks, camera rig
src/ui/        -> Mobile-first touch HUD, decor drawer, modals (zero Three.js imports)
src/platform/  -> Capacitor adapters for native storage, photo export/share, haptics, audio, app lifecycle
src/store/     -> Thin Zustand state bridge connecting core commands to renderer & UI
```

---

## Tech Stack

- **Core & Language**: TypeScript 7 (`strict: true`, `noUncheckedIndexedAccess: true`), Zod 4, Vitest 5
- **3D Rendering**: Three.js `r188`, React 19, `@react-three/fiber`, `@react-three/drei`, offline WASM Draco decoding (`public/draco/`)
- **UI & Styling**: Tailwind CSS 4, mobile-first touch HUD
- **Android Packaging**: Capacitor 9 (`@capacitor/android`, `app`, `filesystem`, `haptics`, `preferences`, `share`), Gradle 9 / JDK 21
- **3D Asset Pipeline**: Reproducible Blender 5.3 `bpy` scripts (`assets-src/<catalog_id>/`), Cycles OptiX baking, glTF 2.0 + Draco + WebP

---

## Quick Start

### Prerequisites
- **Node.js 24+** (required by Capacitor 9 CLI)
- **JDK 21** & **Android SDK** (only needed for local Android APK builds)

### Install & Develop
```bash
npm install
npm run dev
```

### Mandatory Verification Gates
Run before committing any change:
```bash
npm run check:layers             # Verifies strict layer boundaries (0 violations)
npm run check:ui-tokens -- --strict # Verifies locked design-tokens.json parity (0 drift)
npm run typecheck                # Strict tsc --noEmit across app + pure core
npm test                         # Runs Vitest suite (21 files, 151 tests)
npm run build                    # Builds production web bundle (Vite 8)
```

### Android Sync & Debug APK Build
```bash
npm run android:sync         # Builds web bundle & syncs Capacitor Android assets/plugins
npm run android:apk          # Syncs & builds local Debug APK into releases/
npm run android:open         # Opens android/ project in Android Studio
```

Tagged releases (`v*`) automatically run all quality gates, build the Android Debug APK via [`.github/workflows/android-ci.yml`](.github/workflows/android-ci.yml), and publish the APK directly to **GitHub Releases**.

---

## Project Documentation

- [`AGENTS.md`](AGENTS.md) — Engineering rules, layer boundaries, rendering budgets, and verification gates
- [`CHANGELOG.md`](CHANGELOG.md) — Curated human-readable release history
- [`docs/SPEC.md`](docs/SPEC.md) — Gameplay & restoration loop specification
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Coordinate system, touch arbitration protocol, and engine design
- [`docs/ART_DIRECTION.md`](docs/ART_DIRECTION.md) — Stylized-realism art bible, 6-family material kit, and lighting standards
- [`docs/ASSET_LIST.md`](docs/ASSET_LIST.md) — Complete tiered catalog & room asset specification registry
- [`docs/MODELS.md`](docs/MODELS.md) — Offline Draco `.glb` asset workflow and budgets
- [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md) — Attribution and license ledger for all bundled models, libraries, and skills

---

## Roadmap

- [x] **Phase 0**: Core save/mask/placement stability fixes, native Android photo export, `360×800` touch accessibility (`>= 48px`)
- [x] **Phase 1**: Art Direction Bible, 4 visual moodboards, tiered asset registry, GitHub Actions CI & APK pipeline
- [x] **Phase 2 (Part 1)**: All 5 Golden Slice Hero Blender assets (`G1`–`G5`) sculpted, baked, integrated, and verified
- [x] **Phase 2 (Part 2)**: 3-mood Cycles-baked shell lightmaps (`<= 3` live lights), realistic architectural distress, wet-trail mop feel & CC0 3-channel audio mixer, Quality Tiers (`Low/Medium/High`) + idle throttling, live Perf HUD, and 360° Close-Up Hero Inspect Mode
- [x] **Phase 3**: "Renovation Notebook" Hybrid UI/UX redesign (all 10 screens, bilingual EN + FA/RTL with offline Vazirmatn, 22 real Cycles-rendered 3D catalog thumbnails, 3-device Android QA)
- [x] **Phase 4 (Room 01 Complete)**: 100% sculpted *Cozy Attic Nook* (`20/20` custom `.glb` props incl. heirloom Persian medallion rug, boxes, broken fixtures & trash), animated 3D sweeping broom, Room 01 `v2` save-safe discovery upgrade, locked UI design-token gate (`0` drift), and shadow-pass budget optimization (`DC 67–76`, `142k–163k tris`)
- [ ] **Phase 4B (Room 02)**: *Botanical Sunroom Studio* conservatory glazing overhaul & Room 02 sculpted furniture pack (`sofa_boucle`, `coffee_table_walnut`, `lamp_floor_arc`, `cat_bed_cozy`, `easel_artist_wood`, etc.)
- [ ] **Phase 5–6**: Real-Room Capture pipeline & scalable room packs
