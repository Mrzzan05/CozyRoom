# Cozy Room Remediation Task List (`tasks/todo.md`)

---

## Phase 1: Core Gameplay Correctness & Data Integrity

### Task 1: Fix `rotateEntity` CCW/CW mismatch and multi-level `surface_top` recursion
**Description:** Fix the rotation direction mismatch between `stepRotation`, Three.js `+Y` rotation, and child grid coordinate transforms in `handTool.ts` (including non-square `rotatable: false` children), and make `getChildEntities` / move / rotate / stash recursive across multi-level `surface_top` chains.
**Acceptance criteria:**
- [x] Single 90° `'cw'` and `'ccw'` rotations move parent and stacked `surface_top` children in the exact same physical direction (verified visually and mathematically against `(0, rotY, 0)`).
- [x] Non-square `rotatable: false` children stay strictly within rotated parent bounds.
- [x] Moving, rotating, or stashing a base host cleanly handles depth-2+ stacked descendants with zero orphaned `parentInstanceId`s.
**Verification:**
- [x] Tests pass: `npx vitest run tests/core/roomEngine.test.ts tests/core/placement.test.ts`
- [x] Typecheck passes: `npm run typecheck`
**Dependencies:** None
**Files likely touched:** `src/core/tools/handTool.ts`, `src/core/engine/placement.ts`, `src/renderer/RoomEntities.tsx`, `tests/core/roomEngine.test.ts`
**Estimated scope:** Medium (4 files)

### Task 2: Harden placement validation, wall-vs-floor clearance, and auto-placement
**Description:** Reject `NaN`/non-integer coordinates, verify wall existence in `room.surfaces` and orthogonal wall coordinates, add vertical height-clearance checks between wall-mounted items and adjacent floor furniture (fixing Box 2's `frame_art_large` spawning inside bookshelves in both rooms), allow 90° fallback rotation in floor auto-placement, reject `consumeFromStash: true` when absent from stash, prevent duplicate IDs against removed/opened entities, and guard empty boxes.
**Acceptance criteria:**
- [x] Unpacking all boxes in Room 01 and Room 02 never places wall frames overlapping `bookshelf_west` or `bookshelf_studio`; `NO_SPACE_FOR_UNPACK` safely falls back to `stashedCatalogIds` (preventing room soft-lock) or emits a clear structured result.
- [x] `validateEntityPlacement` rejects `NaN`, `Infinity`, non-integer `gridX`/`gridZ`, missing wall surfaces, and misaligned wall orthogonal coords.
- [x] Spot finders build occupancy once instead of reallocating `Set`s per candidate cell, and floor auto-placement tries both `0°` and `90°`.
**Verification:**
- [x] Tests pass: `npx vitest run tests/core/placement.test.ts tests/core/roomEngine.test.ts tests/core/newFeaturesAndRoom02.test.ts tests/core/room01Playthrough.test.ts`
- [x] Typecheck passes: `npm run typecheck`
**Dependencies:** Task 1
**Files likely touched:** `src/core/engine/placement.ts`, `src/core/tools/handTool.ts`, `tests/core/placement.test.ts`, `tests/core/roomEngine.test.ts`
**Estimated scope:** Medium (4 files)

### Task 3: Fix `validateRoomIntegrity`, content polish, and `tsconfig.core.json`
**Description:** Fix `wall_west`/`wall_east` axis bounds in `validateRoomIntegrity` and add all 8 missing structural/referential checks (`mountType` compatibility, wall overlaps, wall ortho alignment, child containment/overlaps, parenting cycles, `SecretNote.targetId`, `wallOpenings` validity, `progressWeights` consistency). Polish catalog/room content (`shelf_wall_oak` stackable, `trash_dust_bunny` `blocksPlacement: true`, remove duplicate `secretNoteId`, deep-freeze content objects) and include `src/content` in `tsconfig.core.json`.
**Acceptance criteria:**
- [x] `validateRoomIntegrity` catches out-of-bounds `wall_west` items, accepts valid `wall_east` items, and catches all 8 newly added error classes.
- [x] Both `ROOM_01_ATTIC_NOOK` and `ROOM_02_SUNROOM_STUDIO` pass full strict integrity validation and are deeply frozen.
- [x] `tsc -p tsconfig.core.json --noEmit` enforces pure-core rules across both `src/core` and `src/content`.
**Verification:**
- [x] Tests pass: `npx vitest run tests/core/room01Integrity.test.ts`
- [x] Typecheck passes: `npm run typecheck`
**Dependencies:** Task 2
**Files likely touched:** `src/core/schemas/integrity.ts`, `src/content/catalog/baseCatalog.ts`, `src/content/rooms/room01AtticNook.ts`, `src/content/rooms/room02SunroomStudio.ts`, `tsconfig.core.json`, `tests/core/room01Integrity.test.ts`
**Estimated scope:** Medium (5 files)

### Task 4: Move crowbar multi-step prying into core; harden `progress.ts` and `save.ts` migration
**Description:** Move deterministic multi-step crowbar prying (`pryHitsRequired`, `pryProgressByEntityId`, `fixture_pried` event, Undo/Redo & save persistence) into `src/core/`. Harden `upgradeSaveV1ToV2` to reject corrupted `rooms` instead of wiping them, enforce strict `MaskSnapshotSchema.data` validation, validate `rooms[key].roomId === key` and ISO timezone offsets, reconcile saved `removedEntityIds`/`openedBoxIds` with `entities` in `restoreRoomSession`, fix `progress.ts` 0-task weight handling, clean unused `GridCoordSchema`, and add comprehensive `tests/core/progress.test.ts` + schema migration tests.
**Acceptance criteria:**
- [x] Crowbar prying requires 3 deterministic core steps, persists in saves, and participates cleanly in Undo/Redo.
- [x] Corrupted v1 `rooms` or malformed `rle_hex`/`bitpack_b64` snapshots throw cleanly during validation instead of wiping progress; `schemas.test.ts` uses valid `rle_hex` round-trip.
- [x] Dedicated `tests/core/progress.test.ts` verifies weighted progress, 99% cap, 0-task redistribution, and save reconciliation.
**Verification:**
- [x] Tests pass: `npm test`
- [x] Typecheck passes: `npm run typecheck`
**Dependencies:** Task 3
**Files likely touched:** `src/core/tools/removalTools.ts`, `src/core/engine/roomState.ts`, `src/core/engine/progress.ts`, `src/core/schemas/save.ts`, `src/core/schemas/common.ts`, `src/store/useGameStore.ts`, `tests/core/schemas.test.ts`, `tests/core/progress.test.ts`
**Estimated scope:** Medium (split internally: core schema/crowbar/progress first, then store wiring + tests)

### Checkpoint 1: Core Engine Complete
- [x] `npm run typecheck` passes (0 errors)
- [x] `npm test` passes (70/70 tests, 10 files)
- [x] `npm run build` passes cleanly

---

## Phase 2: Dynamic Masking & Scrubbing/Painting Engine

### Task 5: Fix brush aspect distortion, completed-wall window hit, mid-paint swatch switch & mask allocations
**Description:** Pass physical/aspect-aware `(radiusU, radiusV)` into mask stamping so brushes are true circles in world meters (eliminating 48%–82% horizontal oval distortion) with matching AABB culling and segment clipping; verify `mask.target` before repainting completed walls (no repainting by tapping window glass); allow smooth mid-paint swatch transitions; add `revision` & cumulative `dirtyRect` to `ZoneMask`; remove per-cell `expandRect` and per-dab `.slice()` / undo-entity-clone allocations; guard empty-target zones and base64 padding.
**Acceptance criteria:**
- [x] Brushes stamp equal physical world-meter radii horizontally and vertically on non-square floors and walls.
- [x] Tapping inside a window opening on a completed wall does not repaint the wall.
- [x] Hot-path mask stamping produces zero per-cell object allocations and clips out-of-bounds strokes.
**Verification:**
- [x] Tests pass: `npx vitest run tests/core/mask.test.ts tests/core/roomEngine.test.ts`
- [x] Typecheck passes: `npm run typecheck`
**Dependencies:** Task 4
**Files likely touched:** `src/core/engine/mask.ts`, `src/core/engine/roomState.ts`, `tests/core/mask.test.ts`, `tests/core/roomEngine.test.ts`
**Estimated scope:** Medium (4 files)

### Task 6: Incremental `dirtyRect` projection in `SurfaceMaskOverlay` + unified `wallOpenings`
**Description:** Replace full-canvas CPU `fbm2d` + multi-pass `ctx.filter = blur(...)` redraws in `SurfaceMaskOverlay.tsx` with pre-baked static grain/feathered patterns and incremental `dirtyRect` updates. Unmount/skip completed `dirt_stain` quads, avoid double PBR wall overdraw, and unify `window`/`doorway`/`archway` cutout handling between `windowLayout.ts` and `SurfaceMaskOverlay.tsx`.
**Acceptance criteria:**
- [x] Zero `ctx.filter = 'blur(...)'` calls during brush strokes; strokes repaint only the dirty mask region.
- [x] Completed `dirt_stain` zones draw 0 quads.
- [x] All `wallOpenings` kinds (`window`, `doorway`, `archway`) consistently cut out wall paint overlays.
**Verification:**
- [x] Tests pass: `npm test`
- [x] Build succeeds: `npm run build`
**Dependencies:** Task 5
**Files likely touched:** `src/renderer/SurfaceMaskOverlay.tsx`, `src/renderer/windowLayout.ts`, `src/renderer/RoomShell.tsx`
**Estimated scope:** Medium (3 files)

### Task 7: Fix `SurfaceBrushLayer` surface flags, hint expiration & touch reticle cleanup
**Description:** Route `mop_sponge` / `paint_roller` using `surface.cleanable` and `surface.paintable` data flags instead of hardcoded floor/wall checks; expire `hintActiveUntilMs` cleanly (stopping permanent 16,384-cell re-scans); hide the 3D brush reticle on touch `pointerup`; and only intercept pointer-down over active dirty/paintable regions (letting clean areas and windows fall through to camera orbit).
**Acceptance criteria:**
- [x] After the 4.5s hint window expires, `hintActiveUntilMs` resets to `0` and `findRemainingMaskCentroid` stops running on brush strokes.
- [x] Lifting a finger immediately hides the 3D mop/roller reticle.
- [x] Dragging on a clean floor or window glass smoothly orbits the camera.
**Verification:**
- [x] Typecheck & build succeed: `npm run typecheck && npm run build`
**Dependencies:** Task 6
**Files likely touched:** `src/renderer/SurfaceBrushLayer.tsx`, `src/store/useGameStore.ts`
**Estimated scope:** Small (2 files)

### Checkpoint 2: Mask & Brush Pipeline Complete
- [x] `npm run typecheck && npm test && npm run build` pass cleanly (75/75 tests, 11 files)

---

## Phase 3: 3D Renderer Performance, Lighting & Visual Polish

### Task 8: Eliminate re-render storm & cubemap re-bake; data-driven lighting presets; smooth lerps
**Description:** Remove `masks`/`maskVersions` subscriptions from root `DioramaScene`, wrap scene children in `React.memo`, memoize static `<Environment>` so IBL cubemap bakes once (never during brush strokes), move `MOOD_LIGHTING_PRESETS` to Zod-validated `src/core/schemas/lighting.ts` + `src/content/palettes/lightingPresets.ts`, pre-allocate preset `THREE.Color`s (zero `useFrame` allocations), and remove live target JSX props that overwrite `useFrame` lerps across `LightingRig`, `WindowVistaLayer`, `ProceduralItemMesh`, `CozyRoomDetails`, and `RoomShell`.
**Acceptance criteria:**
- [x] Brush strokes re-render only `SurfaceMaskOverlay` (not `LightingRig`, `RoomShell`, `RoomEntities`, or `Environment`).
- [x] `LightingRig` and `RoomShell` perform zero heap allocations in `useFrame`, and mood transitions crossfade smoothly without strobing when windows are boarded.
- [x] Lighting presets are Zod-validated data in `src/content/`.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 7
**Files likely touched:** `src/core/schemas/lighting.ts`, `src/content/palettes/lightingPresets.ts`, `src/renderer/DioramaCanvas.tsx`, `src/renderer/LightingRig.tsx`, `src/renderer/WindowVistaLayer.tsx`
**Estimated scope:** Medium (5 files)

### Task 9: Bring Android draw calls `<= 50` and pool dynamic lights
**Description:** Batch repeated trash items with `InstancedMesh`, merge static parts of lamps/candles/brush reticles, replace per-entity `<pointLight>`s with a fixed pooled set of 2 practical point lights in `LightingRig` (eliminating `NUM_POINT_LIGHTS` shader recompiles), disable `ParticleFxLayer` mesh when idle (`visible = false`), fix `useRef(initializer())` render-time allocations, and gate idle per-entity `useFrame` loops + fix crowbar pry-jolt scale reset.
**Acceptance criteria:**
- [x] Main-pass draw calls stay `<= 50` at startup in both Room 01 and Room 02.
- [x] Placing/removing lamps or candles triggers zero Three.js shader recompiles.
- [x] Zero render-time allocations via `useRef(fn())` in `ParticleFxLayer`, `RoomShell`, and `DioramaCanvas`.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 8
**Files likely touched:** `src/renderer/RoomEntities.tsx`, `src/renderer/ProceduralItemMesh.tsx`, `src/renderer/ParticleFxLayer.tsx`, `src/renderer/LightingRig.tsx`, `src/renderer/SurfaceBrushLayer.tsx`
**Estimated scope:** Medium (5 files)

### Task 10: Fix Z-fighting, cutaway/curtain/ivy/rug visual bugs, PBR caching & hardcoded catalog IDs
**Description:** Offset plinth top (`y = -0.003`) to eliminate floor Z-fighting, fix corner baseboard/casing/beam overlaps & North wall gap, add `frustumCulled={false}` on `ExteriorCornerIvy`, separate North/West visibility in `SunroomConservatoryRoof`, center `SheerWindowCurtains` pivot locally, elevate selection/ghost/reticle/shadow layers above rug top (`y = 0.026m`), fix East-wall joist `roomDepth` bug, cache shared PBR textures/materials across room switches, replace unnecessary `MeshPhysicalMaterial` with `MeshStandardMaterial`, dispose fallback vista textures once JPGs load, remove hardcoded catalog IDs (`broken_window_planks`, `plant_monstera`, etc.) via catalog tags/metadata, and optimize canvas backing store disposal.
**Acceptance criteria:**
- [x] Zero Z-fighting on parquet floor, baseboards, window casing, or sunroom beams.
- [x] Rugs never hide selection rings, contact shadows, drag ghosts, or brush reticles.
- [x] Switching rooms reuses cached PBR maps without 300–700ms freeze; `ExteriorCornerIvy`, `SunroomConservatoryRoof`, and `SheerWindowCurtains` behave cleanly at all angles.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 9
**Files likely touched:** `src/renderer/RoomShell.tsx`, `src/renderer/CozyRoomDetails.tsx`, `src/renderer/pbrMaterials.ts`, `src/renderer/WindowVistaLayer.tsx`, `src/renderer/ProceduralItemMesh.tsx`
**Estimated scope:** Medium (5 files)

### Task 11: WebGL context-loss recovery, true background pause, GLB/Draco hardening & renderer unit tests
**Description:** Switch `Canvas` to `frameloop={isAppActive ? 'always' : 'never'}` with `webglcontextlost`/`webglcontextrestored` handling and fallback notice; harden `ModelAssetMesh` & `GhostItemSilhouette` (relative URLs, `updateMatrixWorld(true)`, `box.isEmpty()` guard, rug `castShadow`, `isGhost` suppression of lights/spinning vinyl, async ghost material application); sculpt & export 3 Draco-compressed `.glb` hero models via Blender 5.3.1; make `geometryBatch.ts` exception-safe; remove unused `RENDERER_READY`; and add unit tests for `surfaceCoords`, `windowLayout`, `geometryBatch`, `ModelAssetMesh`, and Draco `.glb` integrity.
**Acceptance criteria:**
- [x] Backgrounding halts all R3F rendering (`frameloop="never"`); WebGL context loss prevents default and recovers cleanly.
- [x] `ModelAssetMesh` handles empty/nested GLBs, ghost mode, and relative paths cleanly; 3 Blender Draco `.glb` hero props wired into catalog and verified.
- [x] New renderer utility tests pass under `tests/renderer/`.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 10
**Files likely touched:** `src/renderer/DioramaCanvas.tsx`, `src/renderer/ModelAssetMesh.tsx`, `src/renderer/geometryBatch.ts`, `src/renderer/index.ts`, `tests/renderer/rendererUtils.test.ts`, `public/models/*.glb`
**Estimated scope:** Medium (5 files + 3 Blender GLB hero models)

### Checkpoint 3: Renderer & WebGL Complete
- [x] `npm run typecheck && npm test && npm run build` pass (82/82 tests, 12 files)
- [x] Blender renders & Draco GLB binary integrity verified (note: Chrome remote debugging was not active for live browser attach)

---

## Phase 4: Multi-Touch Arbitration & Diorama Camera

### Task 12: Synchronous multi-touch arbitration, tap/drag disambiguation & touch trash-sweep
**Description:** Centralize capture-phase pointer tracking on the canvas container so Finger #2 always cancels active strokes/drags immediately and synchronously toggles `OrbitControls.enabled` (eliminating async React lock races and dropped Finger #2 pinches). Add tap/gesture disambiguation so starting a 2-finger pinch over a wall/trash/box never mutates state. Prevent `hand` orbit drags from deselecting furniture, enable `trash_bag` touch sweep from anywhere on the floor, fix `raycast={() => false}` on non-interactive groups, and throttle `setDragPreview` to cell/validity changes only.
**Acceptance criteria:**
- [x] 2-finger pinch/pan immediately overrides any 1-finger tool stroke/drag without camera jump or accidental edits.
- [x] Dragging furniture only re-renders `RoomEntities` when target grid cell, mount, or validity changes.
- [x] `trash_bag` 1-finger swipe collects debris smoothly on touchscreens.
**Verification:**
- [x] Typecheck & build pass: `npm run typecheck && npm run build`
**Dependencies:** Task 11
**Files likely touched:** `src/renderer/touchArbitration.ts`, `src/renderer/DioramaCanvas.tsx`, `src/renderer/SurfaceBrushLayer.tsx`, `src/renderer/RoomEntities.tsx`
**Estimated scope:** Medium (4 files)

### Task 13: Preserve two-finger pan target, fix cutaway `P_wall` sightline & orientation framing
**Description:** Memoize/imperatively manage `OrbitControls.target` (never passing fresh `[centerX, 1.0, centerZ]` literals on re-render), run clamp logic in sync with camera position offset, enforce `[25°, 75°]` polar angle limits per `ARCHITECTURE.md`, fix `cutawayContext.tsx` to test `normalize(cameraPosition - P_wall)` per wall instead of room center, and add a resize/orientation listener + store-driven "Recenter Camera" trigger so Portrait ↔ Landscape rotation reframes smoothly.
**Acceptance criteria:**
- [x] Two-finger panning to a corner persists cleanly when scrubbing, painting, tapping trash, or selecting furniture.
- [x] Zooming/panning into a corner never cuts away the walls the camera is facing.
- [x] Rotating between portrait and landscape dynamically adjusts FOV/framing without horizontal clipping.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 12
**Files likely touched:** `src/renderer/cameraRig.ts`, `src/renderer/DioramaCanvas.tsx`, `src/renderer/cutawayContext.tsx`, `src/store/useGameStore.ts`, `tests/renderer/touchAndCamera.test.ts`
**Estimated scope:** Medium (5 files)

### Checkpoint 4: Touch & Camera Complete
- [x] `npm run typecheck && npm test && npm run build` pass (91/91 tests, 13 files)
- [x] Browser verification confirms smooth orbit, cutaway transitions, Hand selection persistence during orbit, portrait/landscape framing, and 0 console errors

---

## Phase 5: Fault-Tolerant Persistence, Audio, Haptics & Lifecycle

### Task 14: Fault-tolerant per-room save system, native Android storage & clean background lifecycle
**Description:** Refactor `storage.ts` to validate/recover rooms individually (backing up corrupted raw JSON without wiping healthy rooms, surfacing storage quota warnings), integrate `@capacitor/preferences` (when installed) with seamless `localStorage` fallback & migration, fix `setAppActive(false)` to commit `pendingStroke` back into store + unlock orbit + deduplicate `visibilitychange`/`appStateChange` + subscribe to `pause`/`pagehide`, stop mid-stroke autosaves during active drag, coalesce `placeFromCatalog` / `switchRoom` save passes, prune `recentlySpawnedIds`, and make store initialization testable.
**Acceptance criteria:**
- [x] Corrupting Room 01's saved JSON never erases Room 02's saved progress.
- [x] Backgrounding mid-stroke commits cleanly to store, unlocks orbit, and writes once (never twice).
- [x] `recentlySpawnedIds` is pruned automatically; `switchRoom` does at most 1 save write without triple-parsing.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 13
**Files likely touched:** `src/platform/storage.ts`, `src/platform/lifecycle.ts`, `src/store/useGameStore.ts`, `src/App.tsx`, `package.json`
**Estimated scope:** Medium (5 files)

### Task 15: Harden WebAudio engine, gentle haptics & official Capacitor plugin imports
**Description:** Switch `haptics.ts` and `lifecycle.ts` to import `@capacitor/haptics` and `@capacitor/app` directly. Fix `audio.ts` to resume newly created `AudioContext`, suspend `AudioContext` + stop rain interval when muted (freeing Android audio focus so background music/podcasts keep playing!), add a `DynamicsCompressorNode`, throttle `trash_pop`, `.disconnect()` ended nodes, smoothly ramp gain before pause, and handle `'interrupted'` state. Switch continuous brush haptics to gentle `selectionChanged()`, throttle trash-sweep haptics, and add persisted haptics & volume toggles.
**Acceptance criteria:**
- [x] Muting suspends `AudioContext`, clears timers, and releases OS audio focus.
- [x] Rapid trash sweeps never clip audio or flood native haptic bridge calls.
- [x] Users can independently toggle haptics and audio mute (persisted cleanly).
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 14
**Files likely touched:** `src/platform/audio.ts`, `src/platform/haptics.ts`, `src/platform/lifecycle.ts`, `src/store/useGameStore.ts`
**Estimated scope:** Medium (4 files)

### Task 16: Add store & platform unit tests
**Description:** Add deterministic Vitest test suites covering `useGameStore` actions (crowbar 3-step prying, undo/redo clearing banners/notes, background stroke commit, room switching, Android back stack), per-room save corruption recovery, and haptics/audio mute state persistence.
**Acceptance criteria:**
- [x] New tests under `tests/store/` and `tests/platform/` run purely in Node via Vitest and pass reliably.
**Verification:**
- [x] Tests pass: `npm test`
**Dependencies:** Task 15
**Files likely touched:** `tests/store/useGameStore.test.ts`, `tests/platform/storage.test.ts`, `tests/platform/audioHapticsLifecycle.test.ts`
**Estimated scope:** Small (3 files)

### Checkpoint 5: Store & Platform Complete
- [x] `npm run typecheck && npm test && npm run build` pass cleanly (109/109 tests, 16 files)

---

## Phase 6: Mobile UI/UX, Accessibility & Hozy Gameplay Polish

### Task 17: Fix mobile portrait/landscape layouts, safe areas, touch targets & ARIA
**Description:** Fit bottom tool dock cleanly on 360dp portrait phones (compact padding + horizontal scroll indicator if needed), position Checklist popover `absolute top-full left-0`, add `max-h-[90dvh] overflow-y-auto` on `RoomSwitcherModal` and `SecretNoteModal`, remove overly broad `touch-none` from `<body>` (keep on `DioramaCanvas`, add `touch-pan-y`/`touch-pan-x` to scrollable UI containers), fix `env(safe-area-inset-*)` across HUD/Showcase/modals, enforce `>= 44px` (`min-h-11 min-w-11`) & `aria-label` on Mood buttons, filter pills, and Hint button, hide 0-task checklist rows, and add ARIA dialog/tablist/live-region/focus-visible & contrast improvements.
**Acceptance criteria:**
- [x] At 360×800 (portrait) and 800×360 (landscape), zero HUD controls clip off-screen and opening the Checklist never shifts top-right controls.
- [x] Every interactive button meets `>= 44×44px` and has an accessible name.
**Verification:**
- [x] Typecheck & build pass: `npm run typecheck && npm run build`
**Dependencies:** Task 16
**Files likely touched:** `index.html`, `src/index.css`, `src/ui/useDialogAccessibility.ts`, `src/ui/GameHud.tsx`, `src/ui/DecorDrawer.tsx`, `src/ui/RoomSwitcherModal.tsx`, `src/ui/SecretNoteModal.tsx`, `src/ui/ResetConfirmModal.tsx`
**Estimated scope:** Medium (8 files)

### Task 18: Unify modal exclusivity, Android Back stack & tactile error feedback
**Description:** Move `showChecklist` into `useGameStore`, enforce strict modal exclusivity (including sequencing Room 02's completion banner and `on_room_complete` secret note so they never stack), add backdrop click + `Escape` dismissal to all modals & `DecorDrawer`, clear stale `statusMessage` on drawer close, clear `showCompletionBanner`/`activeNoteId` on `undo()`, add double-back/active-gesture guard before `minimizeApp()`, and fire `invalid_bump` SFX + warning haptic + non-intrusive HUD toast on blocked drag drops, `NO_SPACE_FOR_UNPACK`, and wrong-tool entity taps.
**Acceptance criteria:**
- [x] Android Back closes every open overlay (`showChecklist`, modals, drawer, showcase, selection) cleanly before asking/minimizing.
- [x] Dropping furniture on a blocked cell, tapping an item with the wrong tool, or hitting a full room displays a helpful cozy toast + tactile bump.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 17
**Files likely touched:** `src/store/useGameStore.ts`, `src/ui/GameHud.tsx`, `src/ui/DecorDrawer.tsx`, `src/ui/RoomSwitcherModal.tsx`, `src/renderer/RoomEntities.tsx`
**Estimated scope:** Medium (5 files)

### Task 19: Hozy QoL polish — multi-note journal, batch trash Undo, interactive checklist, settings & Photo Mode snapshot
**Description:** Upgrade `SecretNoteModal` to browse all unlocked notes in the room (fixing unreachable Room 02 `note_sunroom_tea`), add batch Undo for `trash_bag` swipes + subtle bag counter feedback, make Checklist rows tappable shortcuts to their corresponding tool, add a compact Settings popover (Audio Mute, Haptics Toggle, Recenter Camera), upgrade Photo Mode with mood switcher + PNG snapshot capture, add a dismissible 1-line cozy contextual tool tip, and drive `DecorDrawer` from store `catalog` & `unlockedCatalogIds`.
**Acceptance criteria:**
- [x] Players can read every unlocked note in Room 02 at any time.
- [x] Swiping 3 trash items in one drag undoes cleanly as a single Undo step.
- [x] Photo Mode lets players switch lighting mood and capture a clean screenshot; Settings lets players toggle haptics/audio and recenter the camera.
**Verification:**
- [x] Tests & build pass: `npm run typecheck && npm test && npm run build`
**Dependencies:** Task 18
**Files likely touched:** `src/ui/SecretNoteModal.tsx`, `src/ui/GameHud.tsx`, `src/ui/DecorDrawer.tsx`, `src/store/useGameStore.ts`, `src/core/tools/removalTools.ts`, `src/platform/snapshot.ts`, `src/renderer/DioramaCanvas.tsx`
**Estimated scope:** Medium (7 files)

### Checkpoint 6: UI/UX & Hozy Polish Complete
- [x] `npm run typecheck && npm test && npm run build` pass (112/112 tests, 16 files)
- [x] Browser visual check at 360×800 portrait and 800×360 landscape confirms zero overlap, crisp readability, and zero console errors

---

## Phase 7: Build Optimization, Android Native Config & Release Sync

### Task 20: Vite code splitting, public asset hygiene & architecture lint check
**Description:** Configure `codeSplitting` (Rolldown's `manualChunks` equivalent) in `vite.config.ts` to split `three`, `r3f-drei`, and `vendor` cleanly out of the 1.68 MB main chunk into a strictly acyclic chunk graph; move `public/models/README.md` to `docs/MODELS.md` so dev docs don't ship inside the APK; trim unused 512 KB `public/draco/draco_decoder.js` asm.js fallback while keeping WASM Draco decoders (`draco_decoder.wasm` + `draco_wasm_wrapper.js`) for the 3 active Draco `.glb` models and updating `prepare:draco`; and add `npm run check:layers` (`scripts/check-layers.mjs`) enforcing `AGENTS.md` layer & TypeScript rules.
**Acceptance criteria:**
- [x] `npm run build` outputs strictly acyclic split chunks (`index` 291 kB, `r3f-drei` 312 kB, `vendor` 326 kB, `three` 759 kB) with zero warnings and no `README.md` or legacy `draco_decoder.js` inside `dist/`.
- [x] `npm run check:layers` verifies zero forbidden cross-layer imports, Pure Core globals/nondeterminism, or `@ts-ignore`/`any` escapes across all 64 source files.
**Verification:**
- [x] Checks pass: `npm run check:layers && npm run typecheck && npm test && npm run build`
**Dependencies:** Task 19
**Files likely touched:** `vite.config.ts`, `package.json`, `docs/MODELS.md`, `scripts/check-layers.mjs`, `tests/renderer/rendererUtils.test.ts`
**Estimated scope:** Small (5 files)

### Task 21: Android native fixes, custom cozy icon/splash & `cap sync android`
**Description:** Generate custom Cozy Room diorama app icon & splash screen assets and wire Android mipmaps + Android 12+ Splash theme (`styles.xml` + `colors.xml` in `#1C1917`/amber). Fix `MainActivity.java` (`SplashScreen.installSplashScreen(this)` + `EdgeToEdge.enable(this, ...)` before `super.onCreate`), configure `plugins.SystemBars` in `capacitor.config.ts`, add `targetSdkVersion` + `shrinkResources true` + synced `versionName "0.1.0"` in `android/app/build.gradle`, declare `<uses-feature android:glEsVersion="0x00030000" android:required="true" />` in `AndroidManifest.xml`, remove dead `activity_main.xml` & default Android robot foreground, fix `ExampleInstrumentedTest.java` under `com.cozyroom.diorama`, update `.gitignore` to preserve custom Android files, and run `npm run android:sync`.
**Acceptance criteria:**
- [x] `android/app/src/main/assets/public/` matches latest `dist/` including split chunks, 3 Draco `.glb` models, WASM Draco decoders, and `textures/vistas/`.
- [x] Android icons, splash screen, `SystemBars` status-bar icon contrast (`DARK`), `EdgeToEdge` order, `targetSdkVersion`, `shrinkResources`, OpenGL ES 3.0 manifest feature, and `ExampleInstrumentedTest.java` are all fixed, and `@capacitor/preferences` is registered in `capacitor.plugins.json`.
- [x] Final verification gate passes with 0 errors.
**Verification:**
- [x] Commands pass: `npm run check:layers && npm run typecheck && npm test && npm run android:sync`
**Dependencies:** Task 20
**Files likely touched:** `capacitor.config.ts`, `android/app/build.gradle`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/com/cozyroom/diorama/MainActivity.java`, `android/app/src/main/res/values/styles.xml`, `android/app/src/main/res/values/colors.xml`, `android/app/src/androidTest/java/com/cozyroom/diorama/ExampleInstrumentedTest.java`, `.gitignore`
**Estimated scope:** Medium (Android config & assets)

### Checkpoint 7: Final Release Gate
- [x] `npm run check:layers` (64 files, 0 violations)
- [x] `npm run typecheck` (0 errors)
- [x] `npm test` (113/113 passed, 16 test files)
- [x] `npm run build` (clean, strictly acyclic split chunks, 0 warnings)
- [x] `npm run android:sync` (all dist chunks, 3 plugins, 3 Draco `.glb` models, WASM Draco decoders, and 3 vista textures verified in Android assets)
