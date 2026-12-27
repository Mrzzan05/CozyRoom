# Implementation Plan: Cozy Room Full Quality & Gameplay Remediation

Source audit: `audit_report.md` (83 verified findings across Core, Content, Renderer, Touch/Camera, Store/Platform, UI/UX, Android/Build, and Tests)  
Source specs: `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `AGENTS.md`

## Overview

Systematically resolve all 83 identified bugs, performance bottlenecks, touch/camera conflicts, persistence hazards, UI/accessibility issues, Android native misconfigurations, and Hozy-inspired gameplay gaps. Work is organized bottom-up into **7 phases (21 focused S/M tasks)** following strict TDD (`tests/core/` + new store/platform/renderer tests) and incremental verifiable slices so the game compiles and passes all tests after every single task.

## Architecture Decisions

1. **Pure Core Law Enforced Everywhere**: Multi-step crowbar prying, lighting preset schemas, and all placement/progress/save rules belong in `src/core/` and `src/content/`. `tsconfig.core.json` will also cover `src/content/`.
2. **Zero-Stutter Android 60 FPS Pipeline**:
   - Decouple high-frequency brush updates (`masks`, `maskVersions`) from scene-root re-renders; isolate static `<Environment>` so IBL cubemaps bake once per room.
   - Replace per-frame CPU `fbm2d` + `ctx.filter = blur(...)` mask rebuilds with incremental `dirtyRect` updates and pre-baked brush stamps/grain.
   - Keep main-pass draw calls `<= 50` via `InstancedMesh` for repeated trash, merged lamp/candle/reticle parts, unmounted completed stains, and idle-hidden `ParticleFxLayer`.
   - Use fixed pooled practical lights (no runtime `NUM_POINT_LIGHTS` shader recompilation when placing/removing lamps).
3. **Synchronous Touch Arbitration Before OrbitControls**: Track active pointers in capture phase on the canvas container, toggle `OrbitControls.enabled` synchronously (not via async React state), and require tap/movement disambiguation before firing destructive single-finger actions so 2-finger pinch/pan never fights tools.
4. **Fault-Tolerant Android Persistence**: Isolate per-room save deserialization (one corrupted room never wipes others), keep raw corrupt backup, eliminate mid-stroke synchronous saves, and bridge to native Android storage (`@capacitor/preferences`) when approved with seamless `localStorage` fallback/migration.
5. **Mobile-First Hozy Feel**: Responsive 360dp portrait + landscape HUD, `>= 44px` touch targets with full ARIA labels, unified Android Back stack, readable multi-note journal, tactile error feedback on blocked actions, interactive checklist, settings popover, and Photo Mode snapshot capture.

## Dependency Graph

```text
Phase 1: Core Engine, Placement, Integrity, Crowbar & Save Migration (Tasks 1–4)
   │
   ├──▶ Phase 2: Mask Math, Dirty-Rect Renderer & Surface Brush (Tasks 5–7)
   │       │
   │       ├──▶ Phase 3: 3D Renderer Perf, Lighting, Draw Calls & GLB (Tasks 8–11)
   │       │       │
   │       │       └──▶ Phase 4: Multi-Touch Arbitration & Camera Rig (Tasks 12–13)
   │       │
   └──▶ Phase 5: Fault-Tolerant Persistence, Audio, Haptics & Lifecycle (Tasks 14–16)
           │
           └──▶ Phase 6: Mobile UI/UX, Accessibility & Hozy Polish (Tasks 17–19)
                   │
                   └──▶ Phase 7: Build Optimization, Android Native, Icons & Sync (Tasks 20–21)
```

## Phase & Task Index

### Phase 1: Core Gameplay Correctness & Data Integrity
- [x] Task 1: Fix `rotateEntity` CCW/CW mismatch and multi-level `surface_top` recursion (`#1, #11`)
- [x] Task 2: Harden placement validation, wall-vs-floor clearance, and auto-placement (`#2, #4, #6, #12, #13, #14, #15, #16`)
- [x] Task 3: Fix `validateRoomIntegrity`, content polish, and `tsconfig.core.json` coverage (`#3, #9, #18, #20, #76, #79`)
- [x] Task 4: Move crowbar prying to core, harden `progress.ts` & `save.ts` migration + tests (`#5, #10, #17, #19, #76, #77, #82`)
- **Checkpoint 1**: [x] `npm run typecheck && npm test && npm run build` passed (70/70 tests).

### Phase 2: Dynamic Masking & Scrubbing/Painting Engine
- [x] Task 5: Fix brush aspect distortion, completed-wall window hit, mid-paint swatch switch & mask allocations (`#7, #8, #16, #79`)
- [x] Task 6: Incremental `dirtyRect` canvas projection in `SurfaceMaskOverlay` + unified `wallOpenings` (`#10, #22, #35`)
- [x] Task 7: Fix `SurfaceBrushLayer` surface-flag routing, hint expiration & touch reticle cleanup (`#28, #47, #79`)
- **Checkpoint 2**: [x] `npm run typecheck && npm test && npm run build` passed (75/75 tests).

### Phase 3: 3D Renderer Performance, Lighting & Visual Polish
- [x] Task 8: Eliminate scene re-render storm & cubemap re-bake; move lighting presets to core/content; fix smooth lerps (`#21, #29, #31, #42, #76`)
- [x] Task 9: Bring draw calls `<= 50` and pool dynamic lights to stop WebGL shader stalls (`#23, #25, #29, #37, #41`)
- [x] Task 10: Fix floor Z-fighting, cutaway/curtain/ivy/rug-layer visual bugs, PBR caching & multi-room geometry (`#24, #30, #33, #34, #35, #38, #39, #40, #43, #76`)
- [x] Task 11: Add WebGL context-loss recovery, true background pause (`frameloop="never"`), GLB/Draco hardening, 3 Blender Draco hero `.glb` props & renderer unit tests (`#26, #31, #44, #81`)
- **Checkpoint 3**: [x] `npm run typecheck && npm test && npm run build` passed (82/82 tests, 12 files) + Blender visual renders verified (Chrome DevTools remote debugging unavailable for live browser attach).

### Phase 4: Multi-Touch Arbitration & Diorama Camera
- [x] Task 12: Synchronous multi-touch arbitration, tap/drag disambiguation, trash-sweep fix & drag preview throttling (`#32, #36, #46, #47, #50`)
- [x] Task 13: Preserve two-finger pan target, fix clamp priority/polar bounds, fix `P_wall` cutaway & orientation resize framing (`#27, #45, #48, #49`)
- **Checkpoint 4**: [x] `npm run typecheck && npm test && npm run build` passed (91/91 tests, 13 files) + live browser verification (orbit, cutaway, hand selection persistence during orbit, 360×800 portrait & 800×360 landscape framing, 0 console errors).

### Phase 5: Fault-Tolerant Persistence, Audio, Haptics & Lifecycle
- [x] Task 14: Per-room fault-tolerant save system, native Android storage adapter & clean background lifecycle (`#51, #52, #53, #54, #57, #58, #59`)
- [x] Task 15: Harden WebAudio engine, gentle selection haptics, official Capacitor imports & user audio/haptics settings (`#55, #56`)
- [x] Task 16: Add unit tests for store, persistence recovery, audio/haptics & lifecycle (`#81`)
- **Checkpoint 5**: [x] `npm run typecheck && npm test && npm run build` passed (109/109 tests, 16 files).

### Phase 6: Mobile UI/UX, Accessibility & Hozy Gameplay Polish
- [x] Task 17: Fix 360dp portrait/landscape HUD & modal layouts, safe areas, scroll `touch-action`, `>= 44px` targets & ARIA (`#60, #61, #64, #65`)
- [x] Task 18: Unify modal exclusivity, Android Back stack, undo banner/note cleanup & tactile error feedback toasts (`#6, #62, #63, #80`)
- [x] Task 19: Hozy QoL polish — multi-note journal, batch trash Undo, interactive checklist, settings popover, Photo Mode snapshot & onboarding hint (`#76, #78, #79, #80`)
- **Checkpoint 6**: [x] `npm run typecheck && npm test && npm run build` passed (112/112 tests, 16 files) + live mobile browser verification at `360×800` portrait and `800×360` landscape (0 console errors).

### Phase 7: Build Optimization, Android Native Config & Release Sync
- [x] Task 20: Vite `manualChunks` / `codeSplitting` bundle split, move dev docs out of `public/` (`docs/MODELS.md`), Draco WASM-only asset hygiene & `npm run check:layers` (`#69, #83`)
- [x] Task 21: Android native fixes (`MainActivity`, `SystemBars`, `AndroidManifest`, `build.gradle`, custom Cozy Room app icon/splash & Android 12+ Splash theme, `.gitignore`, `ExampleInstrumentedTest`) & `npm run android:sync` (`#66, #67, #68, #70, #71, #72, #73, #74, #75`)
- **Checkpoint 7 (Release Ready)**: [x] `npm run check:layers && npm run typecheck && npm test && npm run android:sync` passed (113/113 tests, 16 files, 0 warnings, strictly acyclic chunks synced to Android with all 3 Capacitor plugins, `.glb` models, WASM Draco decoders, and vista textures).

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Changing `rotateEntity` direction/math breaks existing saves or expectations | High | Keep CCW `+Y` standard consistent with `ARCHITECTURE.md` and Three.js; fix child transform to match exact parent rotation; add single-step 90° CW/CCW tests. |
| Replacing `ctx.filter = blur` alters visual softness of dirt/paint edges | Medium | Pre-bake radial feathered Gaussian stamp onto offscreen brush sprite so soft edges look identical (or better) at 10× speed across all Android WebViews. |
| Pooled dynamic lights change room ambiance in Room 02 | Medium | Reserve 2 pooled practical point lights assigned dynamically to the nearest lit lamps/candles, keeping visual warmth while fixing `NUM_POINT_LIGHTS` constant. |
| Installing `@capacitor/preferences` requires `cap sync android` | Low | Keep storage adapter asynchronous/cached with immediate sync mirror so both web dev and Android Capacitor work seamlessly. |

## Open Questions (To Align Before Coding)

1. **Scrubbing feel & Room 01 boxes**: Keep Room 01's current starter layout (cozy pre-placed furniture + 3 boxes) or pack more furniture into boxes? And prefer Hozy-style gradual 2-pass soft scrubbing (`0..255`) or crisp 1-pass feathered wipe?
2. **Android native extras**: Install `@capacitor/preferences` for durable Android saves and generate custom Cozy Room Android app icon + splash artwork to replace Capacitor defaults?
3. **Checkpoint cadence**: Pause after each phase for review, or run through phases continuously and report at key milestones?
