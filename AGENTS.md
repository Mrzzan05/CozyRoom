# AGENTS.md — Cozy Room Engineering Rules

This repository implements a cozy 3D diorama room-cleaning and renovation game targeting Android (via Capacitor) with a strict code-first TypeScript architecture. All human contributors and AI coding agents **must** obey the rules in this document without exception.

---

## 1. Strict Architectural Layer Separation (Pure Core Law)

The codebase is organized into strict, unidirectional layers:

```text
src/core/      -> 100% pure, deterministic TypeScript game engine (NO external UI/3D/DOM/Platform deps)
src/content/   -> Data-driven room definitions, catalogs, palettes (imports schemas/types from src/core/)
src/renderer/  -> React Three Fiber 3D scene, shaders, masks, camera rig (reads core state, emits commands)
src/ui/        -> Mobile-first touch HUD, drawers, overlays (reads core state, emits commands)
src/platform/  -> Capacitor adapters for storage, haptics, audio, app lifecycle
```

### Hard Rules for `src/core/`
- **ZERO** imports from `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `@capacitor/*`, `src/renderer/`, `src/ui/`, or `src/platform/`.
- **ZERO** references to browser/DOM/WebGL globals: `window`, `document`, `navigator`, `localStorage`, `sessionStorage`, `HTMLCanvasElement`, `OffscreenCanvas`, `requestAnimationFrame`, `performance`.
- **Determinism mandatory**: Never call `Math.random()` or `Date.now()` directly inside core simulation logic. Always accept an injected seeded PRNG or explicit timestamp/delta parameter so replays, tests, and procedural Endless Contracts remain 100% reproducible.
- Permitted dependencies inside `src/core/`: TypeScript standard library (`ES2022`) and `zod` for runtime/compile-time schema contracts.

### Layer Dependency Direction
- `src/core/` imports **only** from `src/core/` and `zod`.
- `src/content/` imports **only** from `src/core/` (schemas and types) and `src/content/`.
- `src/renderer/`, `src/ui/`, and `src/platform/` may import from `src/core/` and `src/content/`, plus their own layer.
- `src/renderer/` must **not** import from `src/ui/`, and `src/ui/` must **not** import Three.js or `@react-three/*`. State flows through a thin Zustand bridge.

---

## 2. Data-Driven Design

- Rooms, floor/wall dimensions, placement grids, stain zones, paintable wall zones, removable fixtures, trash items, furniture/decor catalog entries, lighting presets, and save files **must** be defined as serializable, JSON-compatible data structures validated by Zod schemas in `src/core/schemas/`.
- **Never** hardcode room layouts, item footprints, task completion weights, or item metadata inside React or React Three Fiber components.
- All persistent saves must include an explicit `schemaVersion` field and decode through a versioned Zod migration path.
- Design every schema to support multi-room packs, deterministic `roomSeed` generation (Endless Contracts), and Sandbox mode without breaking Room 01.

---

## 3. Test-Driven Core Engine

- Every state transition, command handler, grid bounds/occupancy check, placement/rotation/stacking rule, stain/paint brush mask calculation, `>= 95%` completion snap threshold, weighted room progress calculation, and save serialization/migration in `src/core/` **must** have deterministic unit tests under `tests/core/`.
- When fixing any bug in `src/core/`, write a failing Vitest test reproducing the bug before applying the fix.
- Tests in `tests/core/` must execute purely in Node via Vitest with no DOM or WebGL mocking required.

---

## 4. Mobile-First & Android Performance Constraints

- **Touch Ergonomics**:
  - Design exclusively for touchscreens first (Android portrait and landscape). Never rely on mouse hover states or right-click interactions.
  - Maintain minimum `48×48dp` (`48×48px` CSS) touch targets with safe-area padding for display cutouts and gesture bars.
  - Obey the Touch Control Protocol in `docs/ARCHITECTURE.md` so 2-finger pinch/pan never fights 1-finger scrubbing/painting.
- **Zero GPU / Memory Leaks**:
  - Every manually instantiated Three.js `BufferGeometry`, `Material`, `Texture`, `CanvasTexture`, or `WebGLRenderTarget` **must** be explicitly `.dispose()`d on unmount or room unload.
  - Never allocate `THREE.Vector3`, `THREE.Quaternion`, geometries, materials, or closures inside `useFrame` hot loops. Reuse module/ref-scoped scratch objects.
- **Hard Android Rendering Budgets** (calibrated and verified across 3 real Android phones — **Samsung Galaxy A7 (2017)** on `LOW 1.00×`, **Xiaomi Redmi 10A** on `MED 1.50×`, and **Samsung Galaxy S24 Ultra** on `HIGH 1.75×` at `97–120 FPS` active):
  - Visible triangles per room: **`<= 180,000`** (target `120,000–160,000`; Hero `5k–15k`, Secondary `1k–4k`, Filler `<= 1k` instanced)
  - Draw calls per frame: **`<= 90`** baseline room (use `InstancedMesh`, Cycles lightmaps, and `1`-primitive baked `.glb` assets; Room 01 baseline runs at `68–78 DC`)
  - Texture resolution cap: **`<= 1024×1024`** for base/atlas textures; **`<= 512×512`** for dynamic mask & baked lightmap textures
  - External 3D assets (when added): Draco-compressed `.glb` + WebP textures only
  - Mandatory configurable Quality Tiers (`Low / Medium / High`), idle render throttling (`IDLE`) when untouched, and `0%` background GPU work when the Capacitor app enters the background.

---

## 5. TypeScript Strictness & Code Hygiene

- `tsconfig.json` enforces `"strict": true` and `"noUncheckedIndexedAccess": true`. Do not weaken compiler flags.
- Do not use `any`, `@ts-ignore`, or `@ts-expect-error` to silence type errors. Use `unknown` plus Zod validation or proper type narrowing.
- Respect the repository coordinate system documented in `docs/ARCHITECTURE.md`: right-handed Y-up, `1 unit = 1 meter`, floor at `y = 0`, grid cell `= 0.25m`.

---

## 6. Mandatory Verification Gate

Before marking **any** task, PR, or implementation step complete, you **must** run and verify zero errors for:

```bash
npm run typecheck
npm test
```

Whenever configuration, dependencies, renderer code, or UI code is modified, also run:

```bash
npm run build
```

Never claim completion if any check fails or was skipped.
