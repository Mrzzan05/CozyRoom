# Cozy Room 3D Model Assets (`public/models/`)

Drop sculpted, Draco-compressed `.glb` (glTF 2.0) furniture and decor assets into `public/models/` to upgrade any catalog item from its procedural mesh to a custom 3D model — with **zero gameplay or renderer code changes**.

> Note: This guide lives under `docs/MODELS.md` (not `public/models/`) so developer documentation is never bundled into `dist/` or the Android APK.

## 1. Active & Planned Naming Convention

Match the catalog item's `id` in `src/content/catalog/baseCatalog.ts`:

```text
public/models/
  armchair_mustard.glb        # Active (Phase 2 G2 — Draco glTF 2.0 + WebP)
  books_stack.glb             # Active (Phase 4 P4-6b — Draco glTF 2.0 + WebP, 1,630 tris, 1 draw call, 1 UV, 44.3 KB)
  bookshelf_tall.glb          # Active (Phase 4 P4-1 v2 — Draco glTF 2.0 + WebP, 6,802 tris, 1 draw call, 1 UV, 98.4 KB)
  box_books_medium.glb        # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 1,536 tris, 1 draw call, 1 UV, 36.7 KB)
  box_decor_small.glb         # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 838 tris, 1 draw call, 1 UV, 22.3 KB)
  broken_loose_floorboard.glb # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 1,276 tris, 1 draw call, 1 UV, 17.9 KB)
  broken_window_planks.glb    # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 2,404 tris, 1 draw call, 1 UV, 27.2 KB)
  desk_oak.glb                # Active (Phase 2 G1 — Draco glTF 2.0 + WebP)
  frame_art_large.glb         # Active (Phase 4 P4-4a — Draco glTF 2.0 + WebP, 1,550 tris, 1 draw call, 1 UV, 33.6 KB)
  frame_photo_small.glb       # Active (Phase 4 P4-4b — Draco glTF 2.0 + WebP, 816 tris, 1 draw call, 1 UV, 25.9 KB)
  lamp_desk_warm.glb          # Active (Phase 2 G3 — Draco glTF 2.0 + WebP + Emissive)
  mug_ceramic.glb             # Active (Phase 4 P4-6a — Draco glTF 2.0 + WebP, 1,268 tris, 1 draw call, 1 UV, 32.4 KB)
  plant_monstera.glb          # Active (Phase 2 G4 — Draco glTF 2.0 + WebP, 2 primitives w/ foliage sway)
  plant_pothos_small.glb      # Active (Phase 4 P4-5 — Draco glTF 2.0 + WebP, 3,608 tris, 2 primitives w/ foliage sway, 1 UV, 59.2 KB)
  rug_woven_warm.glb          # Active (Phase 4 P4-2 v3 Heirloom Persian Medallion — Draco glTF 2.0 + WebP, 2,756 tris, 1 draw call, 1 UV, 60.3 KB)
  side_table_round.glb        # Active (Phase 4 P4-3 — Draco glTF 2.0 + WebP, 3,324 tris, 1 draw call, 1 UV, 59.2 KB)
  teapot_ceramic_set.glb      # Active (Draco glTF 2.0)
  trash_dust_bunny.glb        # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 500 tris, 1 draw call, 1 UV, 21.9 KB)
  trash_paper_pile.glb        # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 320 tris, 1 draw call, 1 UV, 25.0 KB)
  trash_soda_cans.glb         # Active (Phase 4 P4-7a — Draco glTF 2.0 + WebP, 424 tris, 1 draw call, 1 UV, 10.4 KB)
  vinyl_player_retro.glb      # Active (Phase 2 G5 — Draco glTF 2.0 + WebP, 2 primitives w/ PlatterSpin rig & smoked-acrylic lid)
```

## 2. Mobile Android Budgets (`docs/ARCHITECTURE.md` & `AGENTS.md`)

- **Hero inspectable assets (`desk_oak`, `armchair_mustard`, `lamp_desk_warm`, `plant_monstera`, `vinyl_player_retro`)**: **`5,000–15,000`** triangles per model (`<= 100 KB` Draco + WebP `.glb`)
- **Secondary assets (`bookshelf_tall`, `side_table_round`, `coffee_table_walnut`, etc.)**: **`1,000–4,000`** triangles per model
- **Filler props (`mug_ceramic`, `books_stack`, debris, instanced items)**: **`<= 1,000`** triangles per model
- **Primitives per `.glb`**: `<= 2` draw-call primitives per model
- **Room total visible budget**: **`<= 180,000`** triangles and **`<= 90`** baseline draw calls across the entire room (verified on **Samsung Galaxy A7 (2017)** `LOW 1.00×`, **Xiaomi Redmi 10A** `MED 1.50×`, and **Samsung Galaxy S24 Ultra** `HIGH 1.75×` at `97–120 FPS` active; protected via `Low/Med/High` Quality Tiers + idle throttling)
- **Textures**: max `512×512` (or `1024×1024` for shared atlases), WebP embedded in the `.glb`
- **Orientation**: right-handed Y-up, front of furniture facing **`+Z`** (for wall items, back facing `-Z` / front facing `+Z`). `ModelAssetMesh` automatically normalizes uniform scale and aligns the bottom (`y = 0`) for floor/tabletop items or back (`z = 0`) for wall items to the item's grid footprint.

## 3. Draco Compression (Required for Offline Android Builds)

Compress `.glb` exports using `@gltf-transform/cli` before dropping them into `public/models/`:

```bash
npx @gltf-transform/cli optimize input.glb public/models/desk_oak.glb --compress draco --texture-compress webp --texture-size 512
```

Offline WASM Draco decoders (`draco_decoder.wasm` + `draco_wasm_wrapper.js`, ~251 KB total) are bundled in `public/draco/` (refreshed anytime via `npm run prepare:draco`) so models decode 100% offline inside Capacitor Android WebView (API 26+ / WebAssembly). The legacy 512 KB `draco_decoder.js` asm.js fallback is intentionally omitted to keep APK size lean.

## 4. Wiring `modelUrl` in `src/content/catalog/baseCatalog.ts`

Add a relative `modelUrl` to any item's `visual` object:

```ts
visual: {
  shape: 'desk',
  primaryColor: '#B9824D',
  accentColor: '#855832',
  modelUrl: './models/desk_oak.glb',
},
```

While loading — or if a `.glb` file is missing or fails to decode — `ModelAssetMesh` automatically falls back to `ProceduralItemMesh` without crashing.
