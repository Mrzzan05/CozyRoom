# Stylized PBR & Baking Recipes (Cozy Room)

## 1. Wear-Mark Recipes (Zero Extra Textures)

- **Hand-rubbed front shelf / desk lip**: Use `Texture Coordinate (Object)` →
  `Separate XYZ (Y)` → `Map Range` along front edge `-Y` to blend a `30–40%`
  warmer honey-oak tint (`#B88450`) and lower roughness by `-0.08`.
- **Lower kickplate / leg scuff**: Use `Separate XYZ (Z)` → `Map Range(0.01..0.08)`
  to gently desaturate/lighten the bottom wood strip where shoes/mops brush.
- **Terracotta mineral efflorescence rim**: Use `LocalArt` UV `V` around
  `0.78..0.88` multiplied with high-frequency `Noise` (`Scale=26`) to mix chalky
  oat-cream `#E9DFCF` with roughness `0.95`.
- **Teacup ring on wood table**: Compute radial distance from an off-center
  `(x0, y0)` point on top face (`Z == topZ`) and blend a faint `~8%` pale milky
  ring of radius `0.042 m` (`thickness ~0.004 m`).

## 2. Two-Primitive Splits (Only When Functionally Required)

Default to **1 single mesh + 1 ORM material (`1` draw call)**. Split into **2
primitives max** ONLY for:
1. **Smoked acrylic / glass lid** (`vinyl_player_retro`): opaque ORM deck +
   second translucent `BLEND` material (`256×256` RGBA).
2. **Independent animation group** (`plant_monstera` foliage sway): static pot +
   foliage mesh pivoted at soil crown, **sharing the exact same 1 ORM material**
   (baked as ONE joined UV atlas before splitting by vertex group so zero UV
   cross-bleed occurs!).
3. **Emissive lamp shade** (`lamp_desk_warm`): stays **1 single primitive** by
   wiring an extra `256×256` WebP Emissive texture into the same Principled BSDF.

## 3. Common Bake Pitfalls & Fixes

| Symptom | Root Cause | Fix |
| --- | --- | --- |
| Black triangles / dark seams on baked edges | Overlapping UV islands or tight margin | Re-run `pack_islands(rotate=True, scale=True, margin=0.004)` + `bake.margin = 5` |
| Postcard / book spine artwork smears after `join()` | Shader relied on `Object` or `Generated` coordinates | Stamp `kit.stamp_local_art_uv(obj, mode)` BEFORE joining, read `LocalArt` UV in shader, strip `LocalArt` after bake |
| Muddy lifeless gray shadows in crevices | Linear `albedo * ao` without warm bias | Use warm asymmetric AO tint (`R*0.65+0.35`, `G*0.60+0.40`, `B*0.56+0.44`) from `bake_cozy_orm_maps` |
| `.glb` exceeds `100 KB` despite `512px` BaseColor | High-frequency noise in ORM/Normal defeats WebP compression | Downsample ORM & Normal to `256×256` (4× SSAA), keep roughness bands clean, strip extra UV layers |
| Script fails on non-English Blender UI | Hardcoded `nt.nodes["Principled BSDF"]` | Always use `next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")` |
