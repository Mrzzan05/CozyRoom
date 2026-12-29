---
name: blender-asset-pipeline
description: >-
  End-to-end 3D asset production pipeline for Cozy Room using Blender 5.3+ and
  the Blender Lab MCP server. Use whenever creating, sourcing, sculpting,
  retopologizing, baking, validating, or exporting a 3D prop or furniture `.glb`
  asset for `public/models/`.
---

# Cozy Room — Blender 3D Asset Pipeline (Android Stylized Realism)

Produce **one asset at a time** and stop for explicit user approval after each
asset. Every exported `.glb` must feel crafted by an indie studio (warm bevels,
readable silhouette, wear mark + story detail) while hitting calibrated Android
performance budgets.

Companion skills — load as needed during the workflow:
- **`cozy-art-direction`**: Unified 3D + UI Art Bible, style rules, wear & story craft.
- **`stylized-pbr-and-baking`**: 6-family PBR materials, curvature/edge wear, Cycles OptiX 2× SSAA ORM baking (`scripts/cozy_pbr_kit.py`).
- **`blender-visual-critique-loop`**: Mandatory 4-angle + close-up + silhouette render review loop before export handoff (`scripts/render_turntable_audit.py`).

---

## Hard Non-Negotiable Rules

1. **Never unload the Blender MCP add-on**: NEVER call
   `bpy.ops.wm.read_factory_settings()` in any script or `execute_blender_code`
   call. Clear scenes via `cozy_pbr_kit.clear_scene()` (removing data-blocks
   explicitly).
2. **Never use raw primitives**: Un-beveled cubes, bare cylinders, raw UV
   spheres, or intersecting flat discs are **automatic rejections**. Every
   hard edge needs a controlled bevel (`4–12 mm` woodwork, `15–30 mm`
   upholstery roll), angle-smoothed or weighted normals, and micro-asymmetry
   so forms feel handmade, not CAD-generated.
3. **3-Layer Form Architecture (Mandatory on every Hero & Secondary prop)**:
   - **Layer 1 — Primary Silhouette**: Believable human scale (`1 unit = 1 m`),
     tapered/curved proportions, unmistakable dark cutout at `360×800` portrait
     camera distance.
   - **Layer 2 — Secondary Craft & Joinery**: Recessed panels, turned/tapered
     legs, rolled cushion piping, brass pulls/rivets, lip rims, beadboard backs
     (back faces MUST be modeled — cutaway cameras orbit 360°).
   - **Layer 3 — Micro Details, Wear & Story**: At least **one subtle wear
     mark** (rubbed lip, mineral rim salt, scuffed kickplate, patina) and **one
     story detail** (tucked postcard, draped throw, ribbon bookmark, coiled
     cord, leaning sleeve). Vary every repeated element (books, leaves, slats,
     pebbles) in height, tilt, and hue.
4. **Coordinate, Pivot & Scale Contract (`docs/ARCHITECTURE.md` & `docs/MODELS.md`)**:
   - **Blender space**: Z-up, front of furniture facing **`-Y`**. Exporting with
     `export_yup=True` maps automatically to Three.js Y-up, front **`+Z`**.
   - **Applied transforms**: Object `scale == (1, 1, 1)`, `rotation == (0, 0, 0)`.
   - **Floor & `surface_top` pivot**: Exact bottom-center at `Z_min = 0.000`,
     centered in `X`/`Y` inside `widthCells * 0.25 m × depthCells * 0.25 m`
     (leave `~1–3 cm` breathing clearance inside the grid footprint to prevent
     adjacent-cell clipping).
   - **Wall (`wall_north` / `wall_west`) pivot**: Flush back-center at
     `Y_max = 0.000` in Blender (maps to `Z_min = 0.000` in glTF), centered in
     `X` and `Z`.
   - **Host surfaces**: If the item supports `surface_top` stacking (desk,
     bookshelf, side table), its flat top plane MUST sit at exact
     `surfaceTopHeightMeters` so `ModelAssetMesh` computes `uniformScale ≈ 1.0`.
5. **Android Performance & File Budgets (`AGENTS.md`)**:

| Asset Tier | Triangles | Primitives / Draw Calls | Max `.glb` Size | Baked Textures (WebP inside `.glb`) |
| --- | :---: | :---: | :---: | --- |
| **Hero** (inspectable close-up) | `5,000 – 15,000` | `1` (max `2` for animated/glass split) | `<= 100 KB` | `512×512` BaseColor; `256–512` ORM & Normal |
| **Secondary** | `1,000 – 4,000` | `1` (max `2`) | `<= 65 KB` | `512×512` BaseColor; `256` ORM & Normal |
| **Filler** (instanced debris/props) | `<= 1,000` (`100–600` target) | `1` | `<= 30 KB` | `256×256` BaseColor & ORM |

   - Room-wide envelope: `<= 180,000` visible tris, `<= 90` draw calls,
     `< 64 MB` VRAM. Ask the user before exceeding any tier cap.
   - Export with **Draco mesh compression** + **embedded WebP textures** +
     **exactly 1 UV channel** (`TEXCOORD_0`). Do not ship KTX2 until an offline
     KTX2 loader is integrated into `src/renderer/`.
   - **Zero untracked assets**: Every external texture or mesh imported via
     Poly Haven / Sketchfab / Poly Pizza or generated via `generate_3d` MUST be
     logged with source and license in [docs/ASSET_LICENSES.md](../../../docs/ASSET_LICENSES.md).

---

## Hybrid Asset Sourcing (Stop Brute-Forcing Everything in Raw `bpy`)

Before writing modeling code, consult
[references/sourcing-decision-matrix.md](./references/sourcing-decision-matrix.md)
and choose the right production track for the asset's geometry class:

- **Track A — Procedural `bpy` + `bmesh` Craft** (best for architectural
  woodwork, desks, bookshelves, tables, frames, turned lamps, turntables,
  boxes): 100% reproducible script under `assets-src/<catalog_id>/build_<catalog_id>.py`.
- **Track B — Blender SubD + Sculpt / Cloth Drape** (best for upholstered
  chairs, sofas, cushions, rugs, draped blankets, curved botanicals): combine
  procedural frame with smooth SubD/cloth/lattice deformation.
- **Track C — Library Kitbash / PBR via Blender MCP `search_assets` + `import_asset`**
  (Poly Haven CC0 textures/models, Poly Pizza CC0, verified CC0/CC-BY Sketchfab):
  always check `previews` first, verify license, normalize scale & pivot,
  retopo/decimate into tier budget, and **rebake** into Cozy Room's 6-family
  stylized ORM material so it matches surrounding props seamlessly.
- **Track D — AI-3D Base Sculpt via Blender MCP `generate_3d`** (Tripo,
  Hunyuan3D, Hyper3D Rodin, Meshy — best for tricky organic forms like the
  sleeping cat in `cat_bed_cozy`, woven baskets, ornate pottery, organic plush):
  ask user before spending paid credits if needed; generate ONE single object
  from reference/prompt, then **retopologize/decimate to tier budget, fix
  pivot & scale, clean UVs, and rebake** through `stylized-pbr-and-baking` so
  triangle count, draw calls, and warm stylized shading match the Cozy Room
  kit. Never ship raw uncleaned AI-3D meshes directly to `public/models/`.

---

## 9-Step Production Procedure

### Step 1 — Lock Specification
Read `src/content/catalog/baseCatalog.ts` and `docs/ASSET_LIST.md` for the
target `catalog_id`. Confirm:
- `catalog_id`, Tier (`Hero` / `Secondary` / `Filler`), `mountType`
- Exact grid footprint (`widthCells × depthCells × 0.25 m`) & `heightMeters`
  / `surfaceTopHeightMeters`
- Material families (from the 6-family kit), 1 wear mark, >= 1 story detail
- Required animation/transparency split (keep strictly `<= 2` primitives;
  default `1`)
- Selected sourcing track (`Track A/B/C/D`).

### Step 2 — Check Blender Connection & Workspace
Call Blender MCP `get_addon_status` (if unavailable, follow the `blender` skill
and inform the user plainly — never fabricate an asset). Keep all working files
under `assets-src/<catalog_id>/`:
```text
assets-src/<catalog_id>/
  build_<catalog_id>.py       # Reproducible builder / cleanup & bake script
  <catalog_id>.blend          # Saved Blender 5.3+ source file
  textures/                   # Baked PNGs (basecolor, orm, normal[, emissive])
  renders/                    # 4-angle turnaround + closeup + silhouette PNGs
```

### Step 3 — Silhouette Blockout & Scale Check
Build or import the primary silhouette at exact meter dimensions, inspect with
Blender MCP `look(mode="angles", shading="solid", max_size=512)` to verify
proportions and `0.25 m` footprint clearance before investing in micro-details.

### Step 4 — Detail Craft (3-Layer Geometry)
Add bevels, joinery, contours, soft upholstery creases, wear geometry, and
story details. Preserve any local art mapping (postcards, book spine foil,
painted canvas, dipped glaze foot) using `stamp_local_art_uv()` **before**
joining parts into a single mesh (or max 2 meshes for rigged/transparent splits).

### Step 5 — UV Unwrap & Stylized PBR + Cycles ORM Bake
Follow **`stylized-pbr-and-baking`**:
- Author procedural/kit materials using `.agents/skills/stylized-pbr-and-baking/scripts/cozy_pbr_kit.py`
  (adding warm curvature edge highlights + local AO cavity contrast).
- Unwrap cleanly (prioritizing texel density for story details via UV island
  boost before `pack_islands(margin=0.004)`).
- Bake `1024×1024` 2× SSAA Cycles OptiX maps → downsample to `512×512`
  BaseColor (warm-tinted AO multiplied in) + `256×256` or `512×512` ORM &
  Tangent Normal.
- Remove auxiliary `LocalArt` UV layer so only 1 UV channel ships, and assign
  the single baked glTF ORM material (`1` draw call).

### Step 6 — Draco + WebP Export
Export `public/models/<catalog_id>.glb` via `cozy_pbr_kit.export_budget_draco_glb()`
(Draco level 10 + adaptive WebP quality targeting `< 100 KB` Hero / `< 65 KB`
Secondary). Save `assets-src/<catalog_id>/<catalog_id>.blend`.

### Step 7 — Automated Budget & Hygiene Validation (Hard Gate)
Run the validator **both inside Blender** (mesh topology/normals/transforms)
and **on the exported `.glb`** from the terminal:

```powershell
python .agents/skills/blender-asset-pipeline/scripts/validate_asset.py `
  --glb public/models/<catalog_id>.glb `
  --tier hero `
  --cells 4x2 `
  --height 1.85 `
  --mount floor
```

Fix every `[FAIL]` before proceeding. Do not waive budget failures without
explicit user approval.

### Step 8 — Mandatory Visual Critique Loop
Execute **`blender-visual-critique-loop`**:
1. Render 4 studio angles + silhouette mask using
   `.agents/skills/blender-visual-critique-loop/scripts/render_turntable_audit.py`.
2. Open every rendered PNG via `read_file` and score honestly against the
   8-point critique rubric.
3. Fix any clipping, flat faces, weak silhouette, missing rear craft, or
   muddy bake — re-bake, re-export, and re-render until all checks pass.

### Step 9 — Wire Into Game, Update Catalog & Present Evidence
1. Set `visual.modelUrl: './models/<catalog_id>.glb'` in
   `src/content/catalog/baseCatalog.ts`.
2. Re-render its Polaroid catalog thumbnail via
   `assets-src/catalog_thumbnails/render_catalog_thumbnails.py` so the Decor
   Drawer shows the real 3D model.
3. Update [docs/MODELS.md](../../../docs/MODELS.md),
   [docs/ASSET_LIST.md](../../../docs/ASSET_LIST.md), and
   [docs/ASSET_LICENSES.md](../../../docs/ASSET_LICENSES.md).
4. Run `npm run typecheck`, `npm test`, and `npm run build`.
5. Capture an in-game `360×800` portrait screenshot (including Hero Inspect
   Mode if Hero tier) and present complete evidence to the user:
   - Triangle count, primitive/draw-call count, `.glb` size (`KB`) & WebP quality
   - Validator output summary
   - Links to all 4 studio renders + in-game screenshot
   - Honest note on any remaining imperfection — **wait for user approval**
     before starting the next asset.
