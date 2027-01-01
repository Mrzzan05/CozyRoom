# Changelog

All notable user-facing changes to **Cozy Room** are documented in this file.

## [0.4.0-phase4-room01] - 2027-01-02 (Phase 4 Room 01 Complete — 100% Sculpted Attic Nook, Persian Heirloom Rug & 3D Sweeping Broom)

### Added
- **100% Sculpted Room 01 (`Cozy Attic Nook`) — 15 New Phase 4 Blender 5.3 Draco+WebP `.glb` Assets (`21` total in `public/models/`)**:
  - **Furniture & Heirloom Rug**: Redesigned `bookshelf_tall` v2 (`6,802` tris, `98.4 KB`, tapered legs, carved corbels, beadboard back & 7 curated story props), redesigned heirloom Persian/Anatolian `rug_woven_warm` v3 (`2,756` tris, `60.3 KB`, 16-scallop Toranj central medallion, twin spearhead finials, 4 corner spandrels, botanical ivory vine border, sunlit patina & 40 knotted tassels), and `side_table_round` (`3,324` tris, `59.2 KB`, satin beech, teacup ring patina, brass ferrules, rattan lower shelf & celadon coasters).
  - **Wall Art, Botanicals & Tabletop Keepsakes**: `frame_art_large` (`33.6 KB`, pressed woodland fern botanical specimen plate + aged oak & brass fillet), `frame_photo_small` (`25.9 KB`, tilted attic rooftop dusk watercolor postcard taped to oatmeal linen), `plant_pothos_small` (`59.2 KB`, craquelure dipped stoneware pot + 3 cascading golden pothos vines w/ live breeze sway), `mug_ceramic` (`32.4 KB`, speckled stoneware + dipped terracotta lip + brew crema & hanging teabag tag), and `books_stack` (`44.3 KB`, 4 staggered clothbound hardcovers + crimson silk ribbon & brass clip).
  - **Interactive Restoration Props (`P4-7a`)**: `box_decor_small` (`22.3 KB`, corrugated carton w/ curled peeling tape tab & `"FRAGILE"` stamp label), `box_books_medium` (`36.7 KB`, weight-bowed book carton w/ H-tape, taut braided jute twine bow & `"ATTIC BOOKS"` label), `broken_window_planks` (`27.2 KB`, 3 splintered attic-pine boards + diagonal brace & 10 embedded rusty iron nails), `broken_loose_floorboard` (`17.9 KB`, jagged split dark-oak board w/ warped lifted half, splinter shard & 4 bent nails), `trash_paper_pile` (`25.0 KB`, 3 creased attic newsprint wads on folded broadsheet), `trash_soda_cans` (`10.4 KB`, dented vintage coral & crushed sideways sage-mint cans w/ pull-tabs), and `trash_dust_bunny` (`21.9 KB`, organic multi-lobe lint cluster w/ stray coiled terracotta yarn & dry leaf fleck).
- **Animated 3D Sweeping Broom (`sweepingBroom.ts`)**: Selecting **Trash Bag** and dragging or tapping to clear debris now summons a tactile single-draw-call 3D wooden cottage parlour broom (`0` draw calls when hidden) that tracks swipe direction, sweeps with rhythmic bristle oscillation and single-tap whisk bursts, plays velocity-mapped `broom_swish` CC0 foley + soft haptics, emits warm `broom_dust` motes, and respects `Reduced Motion` and mute settings.
- **Room 01 `version: 1 → 2` Discovery Upgrade (`save-safety`)**: Added a 3rd keepsake moving box (`box_memories_01`) resting at the corner of Grandmother's heirloom rug, unlocking a 2nd bilingual (EN + FA) Secret Memory Note (*"About the Woven Rug"* / *«درمورد فرش دست‌بافت»*), safely merged into existing `v1` player saves via `knownInitialEntityIds` without disturbing moved/stashed furniture.
- **Locked UI Design Tokens & 3D/UI Pipeline Automation**: Added locked `docs/design-tokens.json`, `npm run check:ui-tokens -- --strict` (`341 → 0` UI token drift violations), subtle SVG cotton-paper grain & spring drawer/modal polish, plus reusable Blender PBR baking (`cozy_pbr_kit.py`), 5-view studio critique (`render_turntable_audit.py`), and GLB budget validator (`validate_asset.py`).

### Changed
- **Mobile Shadow-Pass Performance Optimization (`ModelAssetMesh.tsx`)**: Major furniture, boxes, broken fixtures, and larger tabletop pieces keep crisp directional shadows while flat rugs, flush wall art, floor trash, and `1×1` tabletop filler props rely on their baked Cycles AO + single batched contact shadow layer — dropping Room 01 draw calls by `~18–22` DC and `~35k` triangles so both initial (`DC 67`, `142.0k tris`) and fully unpacked (`DC 76`, `163.1k tris`) states stay comfortably inside Android budgets (`<= 90 DC`, `<= 180k tris`).
- **Wall Art Curtain Breathing Margin (`handTool.ts`)**: Auto-placed wall art now prefers a 1-cell visual breathing margin around windows so unpacked frames hang cleanly clear of sheer curtains.

### Verified
- **Automated Gates**: `npm run check:layers` (`81` files, `0` violations), `npm run check:ui-tokens -- --strict` (`15` UI files, `0` violations), `npm run typecheck` (`0` errors), `npm test` (`21` files, **`151/151` tests**), `npm run build`, `npx cap sync android` (all 5 plugins + all 21 Draco `.glb`s + offline WASM Draco decoders synced), and Gradle `assembleDebug` (`CozyRoom-v0.4.0-phase4-room01-debug.apk`, `9.30 MB`).
- **Live `360×800` Browser QA (EN LTR + FA RTL across Morning / Golden Hour / Rainy Night)**: `0` console/network errors; initial Room 01 `DC 67 / 142.0k tris`; unpacked Room 01 `DC 76 / 163.1k tris`; 3D sweeping broom & Hero Inspect on heirloom Persian rug verified live.
- **Real Android Device Run**: `NOT TESTED` yet on physical hardware for `v0.4.0-phase4-room01` (APK packaged and attached to GitHub Release for on-device QA).

## [0.3.0-phase3-notebook-ui] - 2026-12-29 (Phase 3 "Renovation Notebook" UI/UX & 3-Device Android QA)

### Added
- **Hybrid "Renovation Notebook" UI/UX Redesign (All 10 Screens)**: Warm oiled-walnut & antique-brass HUD rails paired with tactile cream cotton-paper sheets, dot-grid pages, angled washi tape, crimson wax seals, and tilted Polaroid frames across Splash, Neighborhood Map, In-Room HUD, Collapsible Checklist Popover, 2-Column Decor Catalog & Item Tray, Notebook Settings, 5-Step Organic Onboarding Strip, Photo Mode Postcard Frame, 360° Hero Inspect Bar, and Before/After Completion Celebration Modal with interactive slider.
- **Full Bilingual English (LTR) & Persian (`فارسی`, RTL) Support**: 100% localized UI copy, room names, 29 catalog items, 8 paint swatches, secret memory notes, hero craft notes, Persian numerals, RTL layout mirroring, and bundled offline **Vazirmatn v33.003** (`Regular / SemiBold / Bold`, SIL OFL 1.1, `152.7 KB`).
- **22 Real Cycles-Rendered 3D Catalog Thumbnails**: Replaced colored placeholder dots in the Decor Catalog and Neighborhood previews with crisp transparent-alpha WebP 3D renders (`198.3 KB` total, `0` extra runtime WebGL contexts) generated directly from our sculpted Blender `.blend` assets and studio props.
- **Accessible Text Scaling & Android Navigation Stack**: Added `100% / 115% / 130%` text scaling (`normal / large / xlarge`) with fixed `48×48px` touch targets, `Reduced Motion` overrides, and clean Android Back button unwinding (overlays → room → Neighborhood → double-back exit).
- **Postcard Snapshot Framing & Before/After Memory Capture**: Automatically captures a dusty "Before" room preview and renders an interactive Before/After wipe slider + optional Polaroid postcard frame on room completion and photo export.

### Changed
- **Approved Stylized-Realism Mobile Budgets**: Updated `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/MODELS.md` to `<= 180,000` visible triangles/room (Hero `5k–15k`, Secondary `1k–4k`, Filler `<= 1k`), `<= 90` baseline draw calls, and mandatory `Low / Med / High` Quality Tiers + idle throttling.
- **Immediate Resize / Room-Entry Canvas Wakeup**: `DioramaCanvas` now wakes `AdaptiveRenderLoop` immediately on viewport resize, orientation flip, and screen transition so `IDLE` throttling never leaves a blank frame.

### Fixed
- Replaced Unicode gear glyph in `SettingsSheet` header with a crisp monochrome SVG `<GearIcon />` so legacy Android WebViews (Android 8 / Galaxy A7 2017) never render a colored system emoji.
- Prevented horizontal overflow at `115%` Persian RTL in `SettingsSheet` sliders, `ChecklistPopover` layout, and the 7-tool bottom dock on `360×800` portrait screens.

### Verified
- **Automated Gates**: `npm run check:layers` (80 files, 0 violations), `npm run typecheck` (0 errors), `npm test` (20 files, 145 tests), `npm run build`, `npm run android:sync` (all 5 Capacitor plugins, 6 GLBs, 4 lightmaps, 22 WebP thumbnails, 3 Vazirmatn fonts, 32 CC0 OGGs synced).
- **Live `360×800` Browser QA (EN LTR + FA RTL at 115%)**: `0` console/network errors, `0` touch targets `< 48×48px`.
- **Real 3-Device Android QA (Tested & Approved)**:
  - **Samsung Galaxy A7 (2017)** (`LOW 1.00×`, Reduced Motion On): `7 FPS IDLE` (`133.5ms`, `68 DC`, `120.1k` tris) — smooth & legible on legacy hardware.
  - **Xiaomi Redmi 10A** (`MED 1.50×`, Rainy Night): `15 FPS IDLE` (`68.2ms`, `78 DC`, `132.6k` tris) — clean rendering & controls.
  - **Samsung Galaxy S24 Ultra** (`HIGH 1.75×`, 100% decorated): `32 FPS IDLE` (`30.9ms`, `118 DC`, `156.1k` tris; `97–120 FPS` active) — crisp & responsive.

## [0.2.0-phase2-golden-slice] - 2026-12-28 (Phase 2 Golden Slice Complete)

### Added
- **3-Mood Cycles-Baked Shell Lightmaps & Architectural AO**: Baked compact `512×512` WebP irradiance atlases (`15.6 KB` total) for Room 01 across Morning, Golden Hour, and Rainy Night (plus deterministic architectural fallback for Room 02 & future rooms), composited seamlessly via `uv1` with dynamic player wall paint so fresh paint inherits corner occlusion, eaves shadows, warm floor bounce, and cozy fairy-light glow.
- **32 Verified CC0 Recorded Foley Samples & 3-Channel Audio Mixer**: Bundled `379 KB` of verified CC0 1.0 multi-variant `.ogg` samples (wood, fabric, ceramic, metal, paper, wood creak, cloth scrub, UI feedback, and rain drops) with independent **Music**, **SFX**, and **Ambience** volume sliders, progress-reactive layered cozy ambient chords, material-aware placement foley, and background pause.
- **Upgraded Tactile Mop Feel (`mop_sponge`)**: Smooth directional rotation aligned to drag heading, velocity-proportional tilt & contact squash, single-draw-call glistening wet floor trail fading softly over `2.6s`, floating soap suds particles, fine paint-roller splatter, and velocity-mapped scrubbing audio pitch.
- **Configurable Quality Tiers (`Low / Med / High`) & Adaptive Idle Render Throttling**: Per-tier DPR, shadow map resolution (`512px` / `1024px`), particle/mote density, wet-trail pool size, Reduced Motion support, and automatic demand-driven idle throttling (`15–24 FPS` static, `0%` GPU work when backgrounded).
- **Optional Live Performance HUD**: Toggleable telemetry overlay in Settings displaying real-time FPS, frame time (`ms`), draw calls (`DC`), visible triangles, DPR, active quality tier, and `IDLE` throttling indicator for real Android device benchmarking.
- **In-Canvas 360° Hero Close-Up Inspect Mode**: Tap **Inspect** on any selected item to smoothly fly in and rotate `360°` / pinch-zoom with optional Auto-Spin, quick 3-mood lighting toggle, story craft notes, and full Android Back support (zero extra WebGL contexts).

### Changed
- **Strict `<= 3` Live Analytic Lights**: Cut `LightingRig` from `7` live lights down to `3` (`1 HemisphereLight + 1 shadow-casting DirectionalLight + 1 pooled practical PointLight`) paired with Cycles baked lightmaps and static studio IBL.
- **Realistic Architectural Surface Distress**: Replaced cloudy fBm noise wall stains with jagged flaky peeling lime plaster, hairline settling cracks, eaves & under-window moisture tide-marks, capillary dried spill rings, wispy corner dust, and muddy boot prints.
- **Grounded Contact Shadows, Beveled Dollhouse Plinth & `360×800` Framing**: Extended single-draw-call contact shadows to cover both floor furniture and `surface_top` tabletop props (`vinyl_player_retro`, `lamp_desk_warm`, mugs), upgraded the cutaway base to a 3-tier beveled walnut dollhouse plinth with soft radial shadow, eliminated the sourceless attic skylight wall streak, and tuned `360×800` portrait framing.

### Verified
- `npm run check:layers` (70 files, 0 violations), `npm run typecheck` (0 errors), `npm test` (19 files, 139 tests), `npm run build`, `npm run android:sync` (all 5 Capacitor plugins, 6 GLBs, 4 lightmaps, 32 CC0 OGGs synced), and live `360×800` portrait browser QA across all 3 moods, Settings, Perf HUD (`69–71` draw calls, `121k` tris, active vs `18 FPS IDLE`), Mop scrubbing, Wall painting, and Hero Inspect Mode (`0` console/network errors).

## [0.2.0-phase2-heroes] - 2026-12-28 (Phase 2 Golden Slice — All 5 Hero Blender Assets)

### Added
- **G1 `desk_oak`** (`9,116` tris, `1` draw call, `91.2 KB` Draco+WebP): Handcrafted warm honey-oak writing desk (`y = 0.75m` flush stackable surface), ink-nib wear mark & rubbed front edge, ajar right drawer revealing a tucked postcard and pencil.
- **G2 `armchair_mustard`** (`13,812` tris, `1` draw call, `98.9 KB` Draco+WebP): Contoured mustard slub reading armchair with seated cushion indentation, flush piping trim, splayed walnut legs with brass ferrules, and draped cream cable-knit throw blanket.
- **G3 `lamp_desk_warm`** (`10,482` tris, `1` draw call, `93.1 KB` Draco+WebP + baked Emissive): Articulated brushed antique-brass desk lamp with fluted vented bell dome, toggle switch thumb patina, coiled braided terracotta power cord + vintage bakelite plug, and smooth mood-reactive emissive glow across Morning, Golden Hour, and Rainy Night.
- **G4 `plant_monstera`** (`14,990` tris, `2` primitives sharing `1` ORM material, `82.7 KB` Draco+WebP): Lush staked Monstera deliciosa replacing the legacy procedural disc mesh with 13 sculpted 3D split/fenestrated emerald leaves, weathered Tuscan terracotta pot with mineral salt efflorescence ring, saucer river pebbles, bamboo stake with knotted jute twine, unfurling baby shoot, and gentle ambient foliage breeze sway.
- **G5 `vinyl_player_retro`** (`6,684` tris, `2` primitives, `88.0 KB` Draco+WebP): Mitered warm-walnut audiophile turntable with curved chrome S-tonearm, open smoked-acrylic dust cover with corner dust-sheen patina, 2-bone `PlatterSpin` continuous 33⅓ RPM clockwise LP rotation, and matching walnut/brass "Now Playing" stand showcasing original `"ATTIC SUNSET"` 7-inch vinyl sleeve art.
- **`ModelAssetMesh` Enhancements**: Mood-reactive lighting emissive modulation, zero-allocation botanical `*Foliage` breeze sway, continuous skinned `PlatterSpin` turntable animation, and clean translucent acrylic shadow/depth handling with full GPU material disposal on unmount.
- Project `README.md` with architecture overview, Hero asset specifications, build/test instructions, and roadmap.

### Verified
- `npm run check:layers` (65 files, 0 violations), `npm run typecheck` (0 errors), `npm test` (18 files, 131 tests), `npm run build`, and `360×800` live browser inspection across all three lighting moods.

## [0.1.0] - 2026-12-28 (Phase 0 Stability + Phase 1 Art Direction & CI)

### Added
- Native Android photo capture & share sheet integration (`@capacitor/filesystem` and `@capacitor/share`), reporting success only after a real export/share completes.
- Versioned save schema `v3` (`roomVersion` + `knownInitialEntityIds`) to safely merge newly added room items into existing saves without duplicating stashed furniture or overlapping moved furniture.
- Lossless `rle_u8` surface mask serialization so partially scrubbed stains and painted walls survive save/reload cleanly, alongside persisted paint-roller swatch selection (`activePaintColor`).
- Phase 1 Art Direction Bible (`docs/ART_DIRECTION.md`), 4 visual stylized-realism moodboard plates (`docs/moodboard/`), and complete tiered 29-item + architectural Asset Registry (`docs/ASSET_LIST.md`).
- Automated GitHub Actions workflow (`.github/workflows/android-ci.yml`) running layer checks, strict TypeScript typecheck, unit tests, production Vite build, Capacitor Android sync, Debug APK build, and tagged GitHub Releases, plus local `npm run android:apk` script.

### Fixed
- Prevented rugs from overlapping each other during placement and auto-spawn while keeping furniture placement on top of rugs intact.
- Fixed native/local save reconciliation to resolve conflicts per room by `updatedAtIso` rather than total room count, backing up unreadable/incompatible saves before overwriting.
- Removed lighting mood toggles from the Undo/Redo history stack and verified single-stroke batch Undo for sweeping trash.
- Replaced raw technical placement error strings (`surface_top`, internal catalog IDs) with friendly player-facing messages.
- Fixed clipped text on `360×800` portrait screens in the Decor Catalog, Room 02 header title, and contextual bottom hints; raised all HUD touch targets to `>= 48px` CSS.
