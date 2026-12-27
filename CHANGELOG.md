# Changelog

All notable user-facing changes to **Cozy Room** are documented in this file.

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
