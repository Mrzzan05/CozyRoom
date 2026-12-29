---
name: stylized-pbr-and-baking
description: >-
  Stylized-realism PBR material recipes, warm cavity AO and curvature edge-wear
  shading, and Cycles OptiX 2x-supersampled ORM baking into single-draw-call
  Android `.glb` assets. Use whenever authoring materials, unwrapping UVs, or
  baking textures in Blender for Cozy Room.
---

# Cozy Room — Stylized PBR & Mobile Cycles Baking

Make low- and mid-poly Android props look deeply sculpted, tactile, and warm
without burning mobile GPU shader cycles by baking **warm Ambient Occlusion**,
**subtle edge-wear curvature**, **roughness variation**, and **tangent normals**
into a single glTF 2.0 ORM material (`1` draw call, `<= 512px` WebP).

Reuse [scripts/cozy_pbr_kit.py](./scripts/cozy_pbr_kit.py) directly from any
`assets-src/<catalog_id>/build_<catalog_id>.py` script instead of rewriting
shader and Cycles bake boilerplate.

```python
import os, sys
sys.path.insert(0, os.path.join(r"E:\game", ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
import cozy_pbr_kit as kit
```

---

## 1. The 6-Family Shared Material Contract (`docs/ART_DIRECTION.md`)

Every prop material MUST sit inside one of these 6 calibrated families so all
rooms share cohesive satin/matte contrast under Three.js's 128px IBL:

| Family | Anchor sRGB Swatches | Roughness | Metalness | Signature Craft Detail |
| --- | --- | :---: | :---: | --- |
| **1. Wood** | Honey Oak `#B9824D`, Walnut `#7A5132`, Aged Pine `#8C6A4A`, Satin Beech `#D4A373` | `0.42–0.65` | `0.00` | Grain runs along longest board axis; warm rubbed satin edge highlights (`Pointiness`/AO edge lift) |
| **2. Fabric** | Oat Bouclé `#EFE7DA`, Mustard `#D9A441`, Terracotta `#C97B63`, Cream Linen `#F6EFE2`, Knit Rust `#C97355` | `0.85–0.98` | `0.00` | Soft warp/weft bump, subtle velvet crease highlight, warm darkened seam piping |
| **3. Metal** | Antique Brass `#C9A449`, Blackened Iron `#3B3836`, Tarnished Copper `#A56647`, Brushed Chrome `#B8BCC2` | `0.26–0.48` | `0.78–0.92` | Never pure chrome (`roughness >= 0.25`); brushed grain + subtle thumb patina |
| **4. Ceramic & Clay** | Speckled Cream `#F2E8DC`, Celadon `#7A9A78`, Terracotta `#C47555`, Glaze Trim `#A65D46` | Glazed `0.22–0.38` · Clay `0.78–0.90` | `0.00` | Fine stoneware iron speckles, dipped unglazed clay foot, subtle mineral rim wear |
| **5. Paper & Books** | Kraft `#C29768`, Masking Tape `#E4D6B5`, Deckle `#F6F0E4`, Cloth Spines `#4E6E75 / #9E4E45 / #C99746` | `0.80–0.95` | `0.00` | Fibrous tooth, warm deckle page lines, crisp gold-foil spine bands via `LocalArt` UV |
| **6. Botanical** | Monstera `#3F6B43`, Pothos `#648F5C`, Ivy `#4A7548`, Soil `#47362A` | Leaf `0.42–0.58` · Soil `0.94` | `0.00` | Warm yellow-green sunlit leaf tip gradient, central midrib bump — never plastic flat |

For node graph patterns, wear marks, and 2-primitive Emissive/Glass splits, see
[references/material-recipes.md](./references/material-recipes.md).

---

## 2. Stylized Edge-Wear & Warm Cavity Baking Rules

1. **Warm-Tinted AO (Never Cold Gray/Black)**:
   When baking Cycles `AO` into BaseColor, multiply RGB asymmetrically so
   shadowed joints shift subtly toward rich espresso-amber instead of muddy
   gray:
   - `R_out = R * (0.65 + 0.35 * AO)`
   - `G_out = G * (0.60 + 0.40 * AO)`
   - `B_out = B * (0.56 + 0.44 * AO)`
2. **Subtle Edge Highlight (Curvature / Pointiness)**:
   Blend a gentle `6–14%` lighter, slightly warmer edge lift on convex beveled
   edges (`ShaderNodeNewGeometry` → `Pointiness` or local `ShaderNodeAmbientOcclusion(only_local=True)`
   inverted edge mask) on wood, ceramic rims, and painted props. This keeps
   chamfers crisp and readable even at `360×800` phone distance after WebP
   compression.
3. **Preserve `LocalArt` Across `join()`**:
   Before calling `bpy.ops.object.join()`, stamp normalized local UVs onto a
   dedicated `'LocalArt'` UV layer (`kit.stamp_local_art_uv(obj, mode)`) for
   any artwork (postcards, book spine bands, dipped ceramic foot, painted
   canvas). After Cycles baking completes, **delete `'LocalArt'`** so the
   exported `.glb` ships strictly **1 UV channel (`TEXCOORD_0`)** for maximum
   Draco savings.
4. **Prioritize Story Detail Texel Density**:
   Before final `bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.004)`,
   boost UV island scale (`1.5× – 2.2×`) on focal story elements (postcard,
   vinyl label, mug rim, dial face) using temporary vertex groups, then clear
   vertex groups before export.
5. **Localized Blender Node Safety**:
   Always look up shader nodes by `node.type` (e.g. `BSDF_PRINCIPLED`,
   `OUTPUT_MATERIAL`), never by English `.name` strings, so scripts run cleanly
   in any Blender UI language.

---

## 3. 2× Supersampled Cycles OptiX/CUDA ORM Bake Pipeline

Use `kit.bake_cozy_orm_maps(obj, asset_id, tex_dir, bake_res=1024)` to run the
proven Cozy Room bake sequence automatically:

1. **Supersample at `1024×1024`**:
   - `DIFFUSE` (`pass_filter={'COLOR'}`, `12` samples) → clean BaseColor
   - `AO` (`48` samples + Cycles denoising, `distance=0.42`) → silky contact/crevice shadows
   - `ROUGHNESS` (`8` samples) → tactile satin/matte variation
   - `NORMAL` (`TANGENT`, `8` samples) → crisp bevel & micro-grain normal map
   - `EMIT` override (`4` samples) → exact Metallic channel (and optional real Emissive map for lamps)
2. **Smart Anti-Aliased Downsample (Huge GLB Savings)**:
   - **BaseColor**: `2×2` box downsample (`1024 → 512×512` sRGB) with warm AO baked in.
   - **ORM (`R=AO, G=Roughness, B=Metallic`)**: `4×4` box downsample (`1024 → 256×256` Non-Color) for Hero props (`512×512` only if sharp metal/matte boundaries require it).
   - **Tangent Normal**: `4×4` (or `2×2`) box downsample + **unit-length vector renormalization** (`256×256` or `512×512` Non-Color).
3. **Single glTF 2.0 Material Binding (`1` Draw Call)**:
   Call `kit.assign_single_orm_material(obj, img_base, img_orm, img_norm, img_emissive=None)`
   which wires:
   - `BaseColor` → `Principled BSDF.Base Color`
   - `ORM` → `Separate Color`: `Green → Roughness`, `Blue → Metallic`, `Red → glTF Material Output.Occlusion` (required for Three.js `aoMap`!)
   - `Normal` → `Normal Map (Strength=0.55)` → `Principled BSDF.Normal`
4. **Adaptive WebP Budget Export**:
   Call `kit.export_budget_draco_glb(obj, glb_path, max_kb=98.0)` which loops
   WebP quality `(76, 68, 60, 48, 44)` with Draco level `10` until the `.glb`
   fits cleanly under budget.
