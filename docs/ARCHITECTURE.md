# Technical Architecture — Cozy Room Diorama

## 1. Layered Architecture & Unidirectional Data Flow

The application is strictly divided into four architectural layers plus a data content layer, connected via a thin reactive Zustand bridge.

```mermaid
flowchart TD
    UI["src/ui/<br/>Mobile Touch HUD & Drawers"]
    RND["src/renderer/<br/>R3F 3D Diorama, Shaders, Camera"]
    PLT["src/platform/<br/>Capacitor Storage, Haptics, Audio"]
    BRG["Zustand State Bridge<br/>(Selectors + Action Dispatch)"]
    CORE["src/core/<br/>100% Pure TypeScript Engine<br/>(Schemas, Grid, Tools, Masks, Progress)"]
    CNT["src/content/<br/>Zod-Validated Rooms & Catalogs"]

    UI -->|Dispatch Commands| BRG
    RND -->|Raycast Tool Inputs| BRG
    BRG -->|Pure State Transitions| CORE
    CNT -->|Data Definitions| CORE
    CNT -->|Visual/Audio Metadata| RND
    CNT -->|Icons/Labels/Swatches| UI
    CORE -->|Next State + Domain Events| BRG
    BRG -->|Subscribed Slices| RND
    BRG -->|Subscribed Slices| UI
    BRG -->|Event Effects: Save/Haptic/SFX| PLT
```

### Layer Responsibilities & Hard Boundaries
| Layer | Path | Responsibilities | Forbidden Dependencies |
| --- | --- | --- | --- |
| **Core Engine** | `src/core/` | Zod schemas (`schemas/`), immutable/deterministic state & reducers (`engine/`), tool solvers, grid occupancy, dynamic mask coverage math, progress & snap rules (`tools/`). | `react`, `three`, `@react-three/*`, `zustand`, `@capacitor/*`, `window`, `document`, `Math.random`, `Date.now`. |
| **Content** | `src/content/` | Declarative Room 01 blueprint, furniture/decor catalog, paint swatches, lighting preset data. Validated against `src/core/schemas/`. | `react`, `three`, `@react-three/*`, `@capacitor/*`, DOM APIs. |
| **Renderer** | `src/renderer/` | R3F `<Canvas>`, diorama geometry/GLB loader, dynamic `CanvasTexture` mask updater, custom shaders, cutaway wall visibility, camera rig, raycast-to-command translation. | `src/ui/` components, direct Capacitor native calls. |
| **UI** | `src/ui/` | Mobile-first Tailwind touch HUD, tool switcher, paint swatch picker, furniture drawer, room progress indicator, lighting mood toggle. | `three`, `@react-three/*`, direct WebGL/canvas manipulation. |
| **Platform** | `src/platform/` | Capacitor adapters for persistent saves, tactile haptics, SFX/ambient audio playback, Android back button & app pause/resume lifecycle. | `three`, `@react-three/*`, `src/ui/`. |

### Unidirectional Data Flow
1. **Input**: User touches the 3D canvas (`renderer`) or a HUD button (`ui`).
2. **Command**: The input layer translates pointer/screen coordinates into a serializable core command (e.g., `ApplyBrushStroke`, `CollectTrash`, `PlaceItem`, `PryFixture`, `SetLightingMood`).
3. **Pure Transition**: `src/core/engine/` validates and executes the command deterministically, returning `{ state, events }`.
4. **Projection**: Zustand publishes minimal state slices to `renderer` and `ui`.
5. **Side Effects**: `platform` consumes domain events (e.g., `ZoneSnappedComplete` -> success haptic + chime + debounced save) without mutating core logic.

---

## 2. Coordinate & Grid System

### World Coordinate Standard
- **Handedness & Up Axis**: Right-handed **Y-up** (Three.js standard).
- **Unit Scale**: **`1.0` world unit = `1.0` meter**.
- **Floor Elevation**: Floor surface sits exactly at **`y = 0.0`**.
- **Room Origin & Bounds**:
  - Floor spans `x ∈ [0, roomWidth]` and `z ∈ [0, roomDepth]` so all grid indices are non-negative integers.
  - For **Room 01 (Cozy Attic Nook)**: `roomWidth = 4.0m`, `roomDepth = 4.0m`, `wallHeight = 2.8m`.
  - Diorama orbit pivot sits at `(roomWidth / 2, 1.0, roomDepth / 2)` = `(2.0, 1.0, 2.0)`.

### Grid Geometry (`CELL_SIZE = 0.25m`)
- **Floor Grid**: `16 × 16` cells for Room 01 (`gx ∈ [0..15]`, `gz ∈ [0..15]`).
  - Cell `(gx, gz)` center in world space:
    - `worldX = (gx + 0.5) * 0.25`
    - `worldZ = (gz + 0.5) * 0.25`
  - World coordinate to grid index:
    - `gx = Math.floor(worldX / 0.25)`
    - `gz = Math.floor(worldZ / 0.25)`
- **Item Rotation**: Discrete quarter-turns `0 | 90 | 180 | 270` degrees counter-clockwise around `+Y`. At `90°` and `270°`, footprint `(widthCells, depthCells)` swaps to `(depthCells, widthCells)`.

### Structural Walls & Inward Normals
| Wall ID | Plane | Span (Room 01) | Inward Normal (`n_in`) | Default Diorama Visibility |
| --- | --- | --- | --- | --- |
| `wall_north` | `z = 0.0` | `x ∈ [0, 4.0]`, `y ∈ [0, 2.8]` | `(0, 0, +1)` | Visible from default `(+X, +Y, +Z)` camera |
| `wall_west` | `x = 0.0` | `z ∈ [0, 4.0]`, `y ∈ [0, 2.8]` | `(+1, 0, 0)` | Visible from default `(+X, +Y, +Z)` camera |
| `wall_south` | `z = 4.0` | `x ∈ [0, 4.0]`, `y ∈ [0, 2.8]` | `(0, 0, -1)` | Cutaway (auto-hidden when facing away) |
| `wall_east` | `x = 4.0` | `z ∈ [0, 4.0]`, `y ∈ [0, 2.8]` | `(-1, 0, 0)` | Cutaway (auto-hidden when facing away) |

### Surface Mounting Types (`MountType`)
1. `floor`: Placed on `y = 0`, validated against the room's 2D floor occupancy grid and wall bounds.
2. `wall_north`: Mounted flush against `z = 0` facing `+Z`, validated against North wall elevation grid `(gx, gy)` and architectural cutouts (e.g., windows).
3. `wall_west`: Mounted flush against `x = 0` facing `+X`, validated against West wall elevation grid `(gz, gy)`.
4. `surface_top`: Mounted atop a parent furniture item that defines a `supportSurface` region (`parentInstanceId`, `surfaceId`, local `(sx, sz)` sub-grid at parent `topY`).

---

## 3. Touch Control Protocol & Cutaway Walls

Mobile diorama games fail when camera orbit fights tool scrubbing. Cozy Room enforces a deterministic multi-touch gesture arbitration state machine in `src/renderer/`.

### Gesture Arbitration Rules
```text
Priority 1 (Highest): 2+ Active Pointers  -> Camera Pinch-Zoom & Two-Finger Pan
Priority 2:           1 Pointer + Orbit Mode Selected -> Camera Orbit
Priority 3:           1 Pointer Down on Valid Active-Tool Target -> Active Tool Gesture
Priority 4:           1 Pointer Down on Empty Space / Non-Target -> Camera Orbit
```

#### Detailed Gesture Behavior
- **Two-Finger Pinch / Drag (Always Camera)**:
  - Placing a second finger down immediately enters `camera_pinch_pan`, cleanly canceling any uncommitted single-finger drag or brush stroke.
  - Pinch distance delta adjusts camera zoom (clamped to comfortable min/max diorama bounds); two-finger midpoint delta pans the orbit target within the room bounding box.
- **Single-Finger Interaction by Active Tool**:
  - `mop_sponge` / `paint_roller`: Pointer-down raycasts against surfaces eligible for the active tool (dirty stain zones for `mop_sponge`, paintable wall zones for `paint_roller`). If a matching surface is hit, pointer capture locks into `tool_stroke` and streams surface UV hits to `core` while suppressing camera orbit until pointer-up. If pointer-down misses valid target surfaces (hits void or non-matching geometry), it falls through to `camera_orbit`.
  - `trash_bag`: Tap immediately collects a hit trash item; 1-finger drag over trash items sweeps/collects items along the pointer path. Dragging from empty space orbits the camera.
  - `crowbar`: Tap (or short press-and-pry) on a removable blocker triggers pry progression; dragging on non-blockers orbits the camera.
  - `hand`: Tap selects an object or unpacks a moving box. Dragging a selected object moves its grid ghost across compatible surfaces; dragging outside the selected item orbits the camera.
  - `orbit` (Dedicated Camera Toggle): Locks all 1-finger drags exclusively to smooth diorama camera orbit, guaranteeing players can always inspect tight corners without accidental edits.
- **Camera Constraints**:
  - Polar angle clamped to `[25°, 75°]` above horizontal so the camera never clips below the floor slab.
  - Smooth velocity damping tuned for 60Hz/120Hz Android touchscreens.

### Automatic Cutaway Wall Rule
- Each room wall has an inward unit normal `n_in` and center point `P_wall`.
- Whenever the camera moves, compute `v = normalize(cameraPosition - P_wall)`.
- If `dot(n_in, v) > +0.08`, the wall (and its mounted decor/paint layers) is **visible**.
- If `dot(n_in, v) < -0.02`, the wall is **hidden** (raycasting disabled so tools interact cleanly with the interior instead of hitting backfaces).
- The `0.10` hysteresis deadband (`-0.02` to `+0.08`) prevents flickering when orbiting near grazing angles.

---

## 4. Dynamic Masking Architecture (Scrubbing & Painting)

Scrubbing floor stains and rolling paint onto walls must feel silky-smooth on mobile while remaining **100% deterministic, serializable, and testable inside `src/core/`**.

### Core Representation (`src/core/`)
- Each cleanable stain zone (`mop_sponge`) or paintable wall surface (`paint_roller`) has a fixed-resolution logical mask stored in core state:
  - Default resolution: **`64 × 64`** (`4,096` cells per surface), configurable up to **`128 × 128`** for large hero walls.
  - Stored as a compact `Uint8Array` where each byte represents cell coverage (`0` = untouched, `255` = fully scrubbed/painted; threshold `>= 128` counts as covered for coverage math).
- **Pure Brush Solver (`src/core/tools/`)**:
  - Renderer raycasts the mesh surface and forwards normalized `(u, v)` coordinates plus previous `(prevU, prevV)` capsule segment to `core`.
  - `core` rasterizes a soft circular/capsule brush stamp across the logical grid cells in pure TypeScript, returning:
    - Updated `Uint8Array` (or mutated working buffer with bumped `revision: number`),
    - `dirtyRect: { minX, minY, maxX, maxY }` in mask coordinates,
    - `coverageRatio: number` (`0.0` to `1.0`),
    - `snapped: boolean` (`true` when crossing `>= 0.95`, at which point `core` fills all cells to `255` and reports `coverageRatio = 1.0`).
- **Save Serialization**:
  - Masks serialize cleanly to compact run-length encoded (RLE) or bit-packed Base64 strings validated by Zod schemas (`< 1 KB` per surface typically).

### Renderer Projection (`src/renderer/`)
- Each maskable surface creates one offscreen `HTMLCanvasElement` + `THREE.CanvasTexture` (typically `256×256` or `512×512`, strictly `<= 512×512`, `LinearFilter`, `generateMipmaps = false`).
- **On-Demand Updates Only**: The renderer watches `mask.revision`. Only when `revision` increments does it paint the updated capsule/dirty region onto the offscreen canvas and flag `canvasTexture.needsUpdate = true`. Idle frames perform zero canvas/GPU upload work.
- **Shader / Material Application**:
  - **Stain Scrubbing (`mop_sponge`)**: Floor/surface grime renders either via a dedicated lightweight decal mesh using `alphaMap = stainMaskTexture` (inverted so `255` = transparent/clean) or a custom fragment blend on the surface material.
  - **Wall Painting (`paint_roller`)**: Wall material blends between `undercoatTexture` (peeling/dingy plaster) and `freshPaintColor / paintTexture` driven by `paintMaskTexture` (`mix(oldWall, newPaint, mask)`), allowing instant swatch changes and smooth anti-aliased roller edges.
- **Lifecycle**: Every `CanvasTexture` is explicitly `.dispose()`d on room teardown.

---

## 5. Android Performance Budgets & Optimization Rules

Target baseline: **60 FPS** (`<= 16.6ms`) on mid-range Android and **stable 30 FPS** on low-end Android inside Capacitor Android WebView. Real-device telemetry verified across **3 Android phones**:
- **Samsung Galaxy S24 Ultra** (`HIGH 1.75×`): `97–120 FPS` (`8.3–10.3ms`, `58–70 DC`, `101.5k–104.2k` tris) active in Hero Inspect / Golden Slice; `32 FPS IDLE` (`118 DC`, `156.1k` tris) in a heavily player-decorated 100% room.
- **Xiaomi Redmi 10A** (`MED 1.50×`, Rainy Night): `15 FPS IDLE` (`68.2ms`, `78 DC`, `132.6k` tris) with clean UI & rendering.
- **Samsung Galaxy A7 (2017)** (`LOW 1.00×`, Reduced Motion On): `7 FPS IDLE` (`133.5ms`, `68 DC`, `120.1k` tris — tracking the `8 FPS` reduced-motion idle throttle target).

*(Note: Phase 4 assets prioritize strict `1`-draw-call baked `.glb` replacements so heavily player-decorated rooms drop well below `90 DC`.)*

| Budget Category | Hard Limit | Implementation Strategy |
| --- | --- | --- |
| **Frame Rate & Idle Throttling** | `60 FPS` mid-range / `30 FPS` low-end target | Configurable Quality Tiers (`Low`: `1.0× dpr`, `512px` shadows; `Med`: `1.35× dpr`, `1024px`; `High`: `1.75× dpr`, `1024px`). Demand-driven `AdaptiveRenderLoop` throttles static scenes to `15 / 20 / 24 FPS` (`8 FPS` on Reduced Motion) and `0%` GPU work when backgrounded. |
| **Visible Triangles** | **`<= 180,000` tris / room** | Stylized-realism 3-tier craft budget: Hero `5k–15k`, Secondary `1k–4k`, Filler `<= 1k` instanced. Target `120k–160k` per complete room to preserve user-decor headroom. |
| **Draw Calls** | **`<= 90` calls / frame** | Merge static architectural geometry sharing materials; batch repeated debris, floorboards, contact shadows, wet trails, and foliage with `THREE.InstancedMesh`; share 6-family PBR materials. |
| **Texture Resolution** | **`<= 1024×1024`** base/atlas; **`<= 512×512`** dynamic masks & lightmaps | Baked `512×512` WebP Cycles lightmaps (`~15.6 KB` for 4 maps) + `512×512` WebP asset ORM/BaseColor/Normal maps; keep total GPU texture RAM `< 64 MB` per room. |
| **External 3D Assets** | Draco-compressed `.glb` (`<= 2` primitives) | Require glTF 2.0 `.glb` with Draco mesh compression and WebP textures; bundle offline WASM Draco decoder in `public/draco/`. |
| **Lighting & Shadows** | Strictly `<= 3` live analytic lights (`1 Hemi + 1 Dir + 1 pooled Point`) | Pair with 3-mood Cycles baked shell lightmaps (`uv1`, composited with dynamic wall paint) + instanced floor/tabletop contact shadows. Avoid multi-pass post-processing on mobile. |
| **JS Heap & GC** | Zero per-frame allocations in `useFrame` | Pre-allocate scratch `Vector3`, `Matrix4`, `Raycaster`, and typed arrays; dispose all GPU resources deterministically on unmount/room switch. |
