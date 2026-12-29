# Hybrid 3D Asset Sourcing Decision Matrix (Cozy Room)

Do not force every 3D object through hand-coded raw `bmesh` vertices when a
better hybrid workflow exists inside the Blender Lab MCP server. Pick the track
that achieves the highest stylized-realism craft within Cozy Room's Android
budgets (`<= 15k` Hero, `<= 4k` Secondary, `<= 1k` Filler, `<= 2` draw calls).

---

## 1. Track Routing by Asset Category

| Asset Type / Examples | Primary Track | Why | Mandatory Post-Process in Blender |
| --- | :---: | --- | --- |
| Architectural woodwork, cabinets, desks, bookshelves, tables, frames, shelving (`desk_oak`, `bookshelf_tall`, `coffee_table_walnut`, `shelf_wall_oak`, `easel_artist_wood`) | **Track A: Procedural `bpy` + `bmesh`** | Exact millimeter tolerances (`0.25 m` grid, exact `surfaceTopHeightMeters`), clean bevels, zero stray geometry, 100% reproducible scripts. | Apply 3-layer detail craft, `cozy_pbr_kit` 6-family shaders + edge wear, 2× SSAA Cycles ORM bake. |
| Precision hard-surface hero props (`lamp_desk_warm`, `lamp_floor_arc`, `vinyl_player_retro`, `radio_vintage_wood`, `globe_vintage_mini`) | **Track A: Procedural `bpy` + Lathe/Curve** | Clean spun profiles, exact mechanical proportions, minimal triangle waste, clean animation pivot/rig splits. | Keep `<= 2` primitives (body + glass/animated part), bake emissive map if lit. |
| Upholstered furniture, cushions, rugs, curtains, draped throws (`armchair_mustard`, `sofa_boucle`, `cushion_floor_pouf`, `rug_woven_warm`) | **Track B: `bpy` Frame + SubD / Cloth / Lattice Sculpt** | Natural seated sag, rolled piping seams, soft organic cloth folds impossible with rigid boxes. | Re-check floor contact (`Z=0`), verify zero self-intersections, bake cloth weave + warm fold AO. |
| Potted plants & trailing vines (`plant_monstera`, `plant_pothos_small`, botanical sprigs) | **Track B (`bpy` Curves + Curved Leaf Meshes)** or **Track C (Poly Haven CC0 leaves)** | Flat discs fail art direction; arched petioles + bent fenestrated/heart blades read cleanly at `360×800`. | Optional 2-primitive split (`Pot` + `Foliage` pivoted at crown for breeze sway), 1 shared ORM material. |
| Organic creatures, woven baskets, intricate ceramics, crumpled trash, complex heirlooms (`cat_bed_cozy` sleeping cat, ornate teapot, woven hampers, plush toys) | **Track D: `generate_3d` (AI-3D Sculpt)** OR **Track C: `search_assets` (CC0 Library)** | Hand-coding organic anatomy or braided wicker in raw `bmesh` yields robotic/primitive shapes ("orange-ball cat"). | **Mandatory Cleanup & Style-Lock Pipeline** below — NEVER ship raw AI/library meshes! |
| Surface PBR textures & studio HDRIs (wood grain reference, woven bouclé normal, terracotta clay bump, warm studio lighting) | **Track C: `search_assets(source="polyhaven", asset_type="textures"|"hdris")`** | All Poly Haven assets are **CC0 1.0 Public Domain**, zero licensing risk, fast download via `import_asset`. | Always tint & roughness-clamp into Cozy Room's 6-family sRGB/roughness ranges before Cycles baking into 1 ORM atlas. |

---

## 2. Using Blender MCP Sourcing Tools Safely

### A. Poly Haven / Poly Pizza / Sketchfab (`search_assets` → `import_asset`)
1. Search with `previews=4` first so you inspect thumbnails before importing:
   - **Poly Haven** (`source="polyhaven"`): 100% **CC0**. Prefer `resolution="1k"` or `"2k"` for baking inputs (final `.glb` still downsamples to `<= 512px` WebP!).
   - **Poly Pizza** (`source="polypizza"`): Pass `licence="CC0"` first (or `"CC-BY"` with mandatory credit in `docs/ASSET_LICENSES.md`). Good for stylized low-poly blockout/kitbash parts.
   - **Sketchfab** (`source="sketchfab"`): Check exact license & face count in search results before calling `import_asset`. Reject restrictive/non-commercial or ultra-dense scanned meshes unless cleanly retopologized and license-compatible.
2. Always pass `target_size` on `import_asset` matching the longest dimension in meters, then verify with `get_scene_info` and `look`.

### B. AI-3D Generation (`generate_3d`)
1. **Ask user before running** if the provider uses paid/Premium credits or takes 1–3 minutes, unless the user explicitly requested AI-3D generation.
2. Generate **one single object** per call — never a full room or multi-prop cluster.
3. Prompt template tuned for Cozy Room Stylized Realism:
   > `"Stylized cozy <object>, soft beveled hand-crafted edges, warm matte terracotta and oak tones, clean grounded base, charming indie diorama prop, no photorealistic grunge, no background"`
4. Prefer passing an **approved reference image path** (`image=r"E:\game\docs\moodboard\..."`) when available for tighter style fidelity.
5. Check `provider="auto"` (or `tripo` / `hunyuan3d` / `hyper3d` / `meshy` per `get_addon_status`). If `generate_3d` returns a `job` handle, resume with `generate_3d(job=..., name=...)` rather than starting a duplicate paid job.

---

## 3. Mandatory Cleanup & Style-Lock Pipeline (Tracks C & D)

Any imported or AI-generated mesh MUST pass through this Blender cleanup before
it is allowed into `public/models/`:

1. **Inspect Topology & Scale**: Run `get_scene_info` + `look(mode="angles", shading="wireframe")`. Raw AI meshes often have `50,000–300,000` messy triangles, arbitrary rotation, floating bottoms, and 4K noisy textures.
2. **Retopologize / Decimate to Tier Budget**:
   - Use Blender `DECIMATE` (Collapse / Planar with delimit `UV`/`SHARP`) or Quad/Voxel Remesh + `SMOOTH` to hit exact target budget (`5k–15k` Hero, `1k–4k` Secondary, `<= 1k` Filler).
   - Remove floating interior faces, non-manifold holes, and doubled vertices (`bmesh.ops.remove_doubles(..., dist=0.0005)`).
3. **Normalize Orientation, Scale & Pivot**:
   - Rotate front to **`-Y`** (Blender space → `+Z` in glTF).
   - Uniformly scale to exact catalog meter footprint (`widthCells * 0.25 m`, `depthCells * 0.25 m`, `heightMeters`).
   - Snap bottom to `Z = 0.000` (floor/tabletop) or back to `Y = 0.000` (wall) and apply transforms (`location=(0,0,0), rotation=(0,0,0), scale=(1,1,1)`).
4. **Add Cozy Room Craft Touches**:
   - Blend in at least 1 subtle wear mark and 1 story detail (`cozy-art-direction`) if the base mesh feels generic.
5. **Re-UV & Rebake Into Single Cozy ORM Material**:
   - Replace noisy/multi-slot AI materials with clean Smart UV Project (`island_margin=0.004`) and rebake color + warm Cycles AO + roughness + tangent normal into Cozy Room's unified `1`-material ORM pipeline (`stylized-pbr-and-baking`), clamping roughness and tinting shadows warm espresso so it blends seamlessly with `desk_oak` and `armchair_mustard`.
6. **Log Provenance**:
   - Record exact source, tool/provider or asset ID, author (if CC-BY), and license in `docs/ASSET_LICENSES.md`.
