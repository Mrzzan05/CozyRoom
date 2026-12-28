# Changelog

All notable user-facing changes to **Cozy Room** are documented in this file.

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
