# Game Specification — Cozy Room Diorama

## 1. Vision & Strategic Scope

Cozy Room is a tactile, stress-free 3D diorama room-cleaning and renovation game inspired by *Hozy*, built mobile-first for Android (via Capacitor) with a pure TypeScript deterministic core.

### Design Pillars
- **Tactile Restoration**: Every sweep, scrub, brush stroke, pried plank, and placed rug delivers immediate visual, audio, and haptic satisfaction.
- **Zero Stress, Zero Fail States**: No timers, no currency grindwall blocking cleaning, and generous `>= 95%` completion snaps that eliminate tedious pixel-hunting.
- **Diorama Clarity**: Crisp cutaway walls, warm stylized cozy lighting, and clear grid alignment make decorating effortless on phone touchscreens.

### Delivery Scope
- **Vertical Slice (Current Target)**: **1 complete, polished room** — **Room 01: Cozy Attic Nook** — implementing all 5 interactive tools, full cleaning/painting/renovation progression, free decorating, lighting mood presets, and persistent saves.
- **Future Scalability (Built Into Contracts From Day 0)**:
  - **Multi-Room Campaign**: Registry-driven room packs with varied footprints, wall configurations, and themed decor catalogs.
  - **Endless Contracts**: Deterministic `roomSeed`-driven procedural generator that composes room shells, dirt/stain placements, trash clusters, fixture repairs, and client style requests.
  - **Sandbox Mode**: Unrestricted free-build and decorating mode with full catalog access and custom room templates.

---

## 2. Vertical Slice: Room 01 — Cozy Attic Nook

### Spatial Specifications
| Property | Value | Notes |
| --- | --- | --- |
| Room ID | `room_01_attic_nook` | Registered in `src/content/` |
| Floor Dimensions | `4.0m × 4.0m` | `x ∈ [0.0, 4.0]`, `z ∈ [0.0, 4.0]`, `y = 0.0` |
| Wall Height | `2.8m` | `y ∈ [0.0, 2.8]` (North & West structural walls visible by default; South & East cutaway) |
| Placement Grid Cell | `0.25m × 0.25m` | `16 × 16` floor grid (`256` floor cells) |
| Wall Mount Grid | `0.25m × 0.25m` | `16 × 11` usable cells (`4.0m × 2.75m`) per mountable wall |
| Theme | Dusty forgotten attic nook | Warm timber beams, sunlit attic window, cozy reading/crafting sanctuary |

### Initial State (Before Restoration)
1. **Renovation Blockers**: Boarded wooden planks covering the North attic window and a broken/loose corner baseboard or damaged crate fixture requiring the `crowbar`.
2. **Scattered Trash & Debris**: Crumpled newspapers, empty cardboard scraps, dusty bottles, and cobweb clumps scattered on the floor and shelves requiring the `trash_bag`.
3. **Floor & Surface Stains**: Muddy boot tracks, spilled paint rings, and attic dust patches on the wooden floor and window sill requiring the `mop_sponge`.
4. **Peeling / Dingy Wall Zones**: Aged, water-stained plaster sections on the North and West walls requiring repainting with the `paint_roller`.
5. **Packed Moving Boxes**: Sealed cardboard boxes placed in the nook containing the room's core cozy furniture and decor (unpacked with the `hand` tool).

### Restoration Arc
The player transforms the neglected attic nook into a sunlit, personalized retreat: prying off the window boards lets natural light stream in, clearing trash opens floor space, scrubbing reveals warm wood grain, rolling fresh paint brightens the walls, and unpacking/arranging furniture brings the nook to life.

---

## 3. Core Interactive Tools (Vertical Slice)

In addition to a passive **`orbit`** inspection mode (camera rotation/zoom without modifying the room), the vertical slice defines exactly **5 interactive tools**:

| Tool ID | Name | Primary Target | Core Interaction | Feedback |
| --- | --- | --- | --- | --- |
| `hand` | Hand / Place | Furniture, decor, moving boxes | Tap to select or unpack boxes; drag along valid `0.25m` grid cells (`floor`, `wall_north`, `wall_west`, `surface_top`); tap rotate button (`90°` steps); confirm placement or stash to tray | Ghost preview (valid green / blocked red), crisp grid snap, soft wood/fabric placement thud |
| `trash_bag` | Trash Bag | Scattered trash & debris items | Tap individual trash items or swipe continuously across multiple debris items within pickup radius | Pop/vacuum shrink toward bag, bag fill progress increment, rustle sound + light haptic tap |
| `mop_sponge` | Mop / Sponge | Floor & horizontal surface stain zones | 1-finger drag continuously scrubs across a stainable surface, erasing grime via dynamic alpha-masking | Progressive wet-wipe reveal, suds/sparkle particles, auto-snap at `>= 95%` clean |
| `paint_roller` | Paint Roller | Peeling / dirty wall paint zones | Choose a cozy paint swatch; 1-finger drag coats wall sections via dynamic mask filling | Smooth roller coverage trail, swatch preview, auto-snap at `>= 95%` painted |
| `crowbar` | Crowbar | Boarded planks & broken fixtures | Tap (or multi-step pry) on highlighted removable structural blockers | Wood creak / nail pull stages, plank detachment & removal, lighting update (e.g., sunlight enters unboarded window) |

### Placement Rules (`hand` Tool)
- **Footprint Occupancy**: Every placeable item declares discrete grid dimensions (`widthCells`, `depthCells`, `heightCells`) and allowed `mountTypes` (`floor`, `wall_north`, `wall_west`, `surface_top`).
- **Rotation**: Floor and `surface_top` items rotate in `90°` increments (`0`, `90`, `180`, `270`), automatically transposing `widthCells` and `depthCells` at `90°` and `270°`.
- **Stacking (`surface_top`)**: Host furniture (desks, shelves, nightstands) may expose named top support surfaces with local `0.25m` sub-grids. Moving a host moves its stacked children together; removing a host returns children to the item tray.
- **Wall Clearance**: Wall-mounted items occupy their wall elevation grid independently of floor items unless an explicit height clearance overlap occurs.

---

## 4. Completion Rules & Progress Calculation

Room restoration progress is computed deterministically in `src/core/` as a weighted sum (`0.0` to `100.0`, rounded cleanly for display) across five task buckets.

### Default Vertical Slice Weights (Room 01)
| Category | Tool | Weight | Completion Rule |
| --- | --- | --- | --- |
| Renovation / Removal | `crowbar` | `15%` | Fraction of required removable blockers detached (`removed / total`). |
| Trash Removal | `trash_bag` | `20%` | Fraction of room trash items collected (`collected / total`). |
| Stain Scrubbing | `mop_sponge` | `30%` | Average effective coverage across all stain zones. **Snap Rule**: Once any individual stain zone reaches **`>= 95.0%`** cleaned, it immediately snaps to **`100.0%`**. |
| Wall Repainting | `paint_roller` | `25%` | Average effective coverage across all paintable wall zones. **Snap Rule**: Once any individual paint zone reaches **`>= 95.0%`** painted, it immediately snaps to **`100.0%`**. |
| Unpacking & Essentials | `hand` | `10%` | All sealed moving boxes unpacked and required essential items placed in valid slots. |

- Weights are data-driven per room definition (must sum to `1.0` / `100%`, validated by Zod). If a future room omits a category (e.g., no crowbar blockers), its room config redistributes weights so total weight always equals `1.0`.
- **Room Complete Trigger**: Reached when weighted restoration progress equals `100%` (all required tasks finished and all dynamic zones snapped to `100%`).

### Free Decorating
- Decorating beyond required essentials is **always optional and non-punitive**.
- Players may freely rearrange furniture, repaint already-completed walls with new swatches, switch lighting moods, and place extra decor both during restoration and after reaching `100%` completion.
- Completing a room unlocks a clean cozy showcase view (HUD hidden) for admiring or capturing the finished diorama.

---

## 5. Future-Proofing Hooks

All core data contracts and module boundaries include explicit extension points from Phase 0:

1. **Versioned Save Format**:
   - Every save payload carries `schemaVersion: number` (starting at `1`), `savedAtIso: string`, active room state, compact encoded surface masks, placed item instances, unlocked catalog IDs, and selected lighting mood.
   - Save deserialization runs through a deterministic migration registry before Zod validation.
2. **Deterministic `roomSeed` Support**:
   - Room instances carry an optional `roomSeed: number` used by a pure PRNG (`src/core/engine/`) so future Endless Contracts can procedurally generate repeatable trash scatter, stain masks, wall defects, and client briefs from a single integer seed.
3. **Multi-Room Registry**:
   - Rooms are loaded by `roomId` from a declarative registry (`src/content/`), decoupling room dimensions, wall segments, cutaway behavior, task weights, and initial props from engine code.
4. **Lighting Mood Presets**:
   - Every room supports switching seamlessly between three atmospheric lighting presets defined as serializable configuration objects:
     - `morning`: Crisp cool-white skylight, gentle morning sun angle, bright airy ambiance.
     - `golden_hour`: Low-angle warm amber directional sunlight, deep soft bounce, cozy sunset glow.
     - `rainy_night`: Cool desaturated twilight ambient exterior, soft rain window mood, warm glowing interior lamps (`emissive` / practical point lights).
