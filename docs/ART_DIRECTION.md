# Cozy Room — Art Direction Bible & Visual Standards (Phase 1)

> **Status**: Phase 1 Approved Art Direction Contract (pending user review before Phase 2 Golden Slice)  
> **Companion Documents**: [ASSET_LIST.md](./ASSET_LIST.md) · [MODELS.md](./MODELS.md) · [ASSET_LICENSES.md](./ASSET_LICENSES.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) · [AGENTS.md](../AGENTS.md)  
> **Active Skills Governing Visuals**: `cozy-art-direction`, `blender-asset-pipeline`, `android-device-qa`

---

## 1. Core Identity & Visual Pillar

### Brand Differentiation (Original Identity — Zero Hozy Copy)
Cozy Room is **not** a generic pastel dollhouse or a clone of *Hozy*. Its signature emotional pillar is **restoring real, lived-in rooms and uncovering the personal memories tucked inside them** — from dusty attic nooks and sunlit botanical conservatories to future stylized reconstructions of real spaces submitted by players.

### Style Pillar: Stylized Realism ("واقع‌گرایی استیلیزه")
- **Believable Proportions**: Furniture heights, tabletop clearances, and doorway/window ratios follow human-scale architecture (`1 unit = 1m`, desk `0.75m`, coffee table `0.42m`, chair seat `~0.44m`, wall height `2.8m`).
- **Soft Bevels & Tactile Edges**: No razor-sharp `90°` CG boxes. Woodwork carries `4–12mm` chamfers/bevels that catch specular highlights; upholstery carries `15–30mm` soft roll edges and subtle seam piping; pottery carries hand-thrown lip thickness.
- **Mild Exaggeration for `360×800` Phone Readability**: Small knobs, brass pulls, mug handles, book spines, and leaf silhouettes are thickened ~10–15% relative to strict architectural drafting so every detail reads crisply at isometric portrait distance on a 6-inch phone screen.
- **Warm Tactile Palette**: Anchored in honey oak, walnut, hand-troweled lime plaster, terracotta clay, unbleached oat linen, ochre/mustard wool, antique brass, and deep botanical greens — never sterile cool gray or neon web-dashboard accents.
- **Never Photorealistic**: No noisy micro-grunge photo scans, no uncanny hyper-real reflections, and no heavy multi-pass raytracing tricks that melt mid-range Android GPUs.

---

## 2. Visual Moodboard Plates

All concept boards are original project-owned art stored in `docs/moodboard/` (excluded from `public/` so they add **0 bytes** to the Android APK):

| Plate | File | Purpose & Studio Critique Note |
| :---: | --- | --- |
| **Plate 1** | [moodboard_01_lighting_triptych.jpg](./moodboard/moodboard_01_lighting_triptych.jpg) | **3-Mood Cutaway Study** (Morning / Golden Hour / Rainy Night). *Honest critique*: the Rainy Night panel's outer studio backdrop drifted too warm-beige; in-engine `rainy_night` **must** preserve our deep cool twilight indigo backdrop (`#283859 → #0D1323`) for strong blue-vs-amber emotional contrast. |
| **Plate 2** | [moodboard_02_golden_slice_corner.jpg](./moodboard/moodboard_02_golden_slice_corner.jpg) | **Phase 2 Golden Slice Corner** — shows all 5 benchmark hero assets (`desk_oak`, `armchair_mustard`, `lamp_desk_warm`, `plant_monstera`, `vinyl_player_retro`) harmonizing in golden-hour light with soft contact shadows. *Note*: fine close-up wear marks (ink dot, brass patina, soil pebbles) are validated in Inspect Mode, not only from wide camera distance. |
| **Plate 3** | [moodboard_03_material_kit_and_distress.jpg](./moodboard/moodboard_03_material_kit_and_distress.jpg) | **6-Family Shared Material Kit + Wall/Floor Distress Reference** — defines exact satin/matte contrast across wood, woven fabrics, antique metals, stoneware/terracotta, kraft paper/books, botanical leaves, realistic peeling plaster/moisture tide-marks, and floor scrubbing transitions. |
| **Plate 4** | [moodboard_04_hero_props_silhouettes.jpg](./moodboard/moodboard_04_hero_props_silhouettes.jpg) | **Hero Props Silhouette & Storytelling Sheet** — confirms readable unique silhouettes and personal wear details for upcoming Room 01 & Room 02 hero assets (`sofa_boucle`, `bookshelf_tall`, `easel_artist_wood`, `teapot_ceramic_set`, `cat_bed_cozy`, `box_decor_small`). |

---

## 3. Mandatory Fix List (Eliminating Current Visual Flaws)

Every weakness found in the pre-Phase-1 review is explicitly targeted with an engineering + art fix:

| # | Current Flaw (Observed in Code / Screenshots) | Required Stylized-Realism Fix | Target Phase |
| :---: | --- | --- | :---: |
| **1** | **Disc-shaped procedural plants** (`plant_monstera`, `plant_pothos_small`) | Replace intersecting flat discs with curved multi-height arched petioles, fenestrated bent Monstera leaf blades, weathered terracotta pot rim + soil/pebble bed. | Phase 2 (G4) & Phase 4 |
| **2** | **Orange-ball cat / simplistic cat basket** (`cat_bed_cozy`) | Replace primitive spheres with a braided reed basket + sculpted folded oatmeal fleece liner + knitted yarn ball. Any sleeping organic cat requires a dedicated sculpt review or verified CC0 asset (never primitive balls). | Phase 4B (Room 02) |
| **3** | **Boxy sofa & armchair** (`armchair_mustard`, `sofa_boucle`) | Add contoured cushions, subtle central sitting sag, stitched piping seams, draped knit/woven throw blankets with natural folds, and tapered turned walnut legs. | Phase 2 (G2) & Phase 4B |
| **4** | **Empty frames & blank easel canvas** (`frame_art_large`, `frame_photo_small`, `easel_artist_wood`) | Author original cozy 256px/512px textures: pressed botanical study, watercolor attic rooftop postcard, and a half-painted botanical sunroom canvas with wooden paint palette & brush jar. | Phase 4 & 4B |
| **5** | **Cloudy fBm noise wall stains** (`SurfaceMaskOverlay.tsx`) | Replace uniform fractal clouds with layered architectural distress: window/ceiling moisture tide-marks, hairline plaster cracks, curled peeling paint revealing warm lime undercoat, and baseboard scuffs. | Phase 2 (Golden Slice) |
| **6** | **Sourceless light streaks on west wall** | Strictly audit and remove any decal/beam lacking a physical emitter. Every light shaft or wall glow must align geometrically with an open window, skylight, lamp shade, or candle. | Phase 2 |
| **7** | **Missing furniture contact shadows (especially Morning)** | Bake ambient occlusion (AO) into each `.glb` asset's texture + attach calibrated soft dark-warm contact shadow skirts underneath floor & tabletop props so nothing floats even in bright Morning light. | Phase 2 |
| **8** | **Repetitive books & shelves** (`bookshelf_tall`) | Break grid uniformity with varied book heights/thicknesses, leaning volumes, ribbon bookmarks, ceramic bookend, and personal attic props. | Phase 4 |
| **9** | **Sunroom doesn't look like a conservatory** (`room_02_sunroom_studio`) | Upgrade Room 02 *only after Room 01 reaches "Wow!"*: expand North & partial West openings into multi-pane tall arched conservatory glazing + pitched glass roof casting patterned muntin light. | Phase 4B |

---

## 4. Per-Object Craft Standards & 3-Tier Detail System

Per `cozy-art-direction`, **every placed object** must satisfy three non-negotiable art rules:
1. **Unique Silhouette**: Recognizable instantly as a dark cutout at `360×800` game camera distance.
2. **One Subtle Wear Mark**: A rubbed desk front edge, teacup ring on a side table, mineral salt line on terracotta, or thumb patina on a brass lamp switch.
3. **At Least One Story Detail**: A postcard peeking from an ajar drawer, a folded throw blanket, a teabag string tag over a mug rim, or a leaning illustrated vinyl sleeve.

### Close-Up Inspection ("Hold & Rotate / Inspect Mode")
Because a ceramic mug or brass desk lamp spans only `~30–60 CSS px` in the wide diorama view, **Hero-tier assets** support a dedicated **Pick Up & Inspect** close-up view (planned for Phase 2/3 interaction pass): tapping Inspect smoothly frames the object with touch-drag 360° rotation so players genuinely appreciate the baked bevels, stitch work, ceramic speckles, and memory notes without wasting polygons on distant filler.

### Anti-Repetition Law
No two adjacent repeated filler props (books, leaves, debris piles, floorboards, bricks, fairy bulbs) may share identical scale, hue, and rotation. Use deterministic seeded variation (`roomSeed`) on `InstancedMesh` transforms and subtle per-instance tint offsets (`±4%` hue/value).

---

## 5. Shared 6-Family Material Kit

To keep mobile VRAM under `< 64 MB`, prevent shader-program churn, and guarantee visual cohesion across all rooms, every Blender asset pulls from **6 shared PBR material families** (shared atlas / trim sheets `<= 1024×1024` + baked per-asset AO):

| # | Material Family | Base Swatches (sRGB) | Roughness | Metalness | Micro-Detail & Craft Notes |
| :---: | --- | --- | :---: | :---: | --- |
| **1** | **Wood** | Honey Oak `#B9824D`, Warm Walnut `#7A5132`, Aged Pine `#8C6A4A`, Satin Beech `#D4A373` | `0.42–0.65` | `0.00` | Grain runs strictly along longest board axis; softer satin polish on worn horizontal edges (`0.40`), rougher inside grooves (`0.84`). |
| **2** | **Fabric & Textiles** | Oat Bouclé `#EFE7DA`, Mustard Slub `#D9A441`, Terracotta Weave `#C97B63`, Cream Linen `#F6EFE2`, Knit Rust `#C97355` | `0.85–0.98` | `0.00` | Visible warp/weft bump, subtle velvet sheen on curved folds, stitched seam grooves darkened in baked AO. |
| **3** | **Metal** | Brushed Antique Brass `#C9A449`, Blackened Iron `#3B3836`, Tarnished Copper `#A56647`, Brushed Chrome `#B8BCC2` | `0.26–0.48` | `0.78–0.92` | Warm specular highlights; never pure chrome mirror (`roughness >= 0.25`) so it stays cozy and clean under 128px IBL. |
| **4** | **Ceramic & Clay** | Speckled Cream `#F2E8DC`, Celadon Matcha `#7A9A78`, Unglazed Terracotta `#C47555`, Glaze Trim `#A65D46` | Glazed `0.22–0.38` · Clay `0.78–0.90` | `0.00` | Subtle wheel-thrown horizontal ribs, dark iron-speckle dots, pale mineral efflorescence near terracotta rims. |
| **5** | **Paper & Cardboard** | Corrugated Kraft `#C29768`, Masking Tape `#E4D6B5`, Deckle Paper `#F6F0E4`, Cloth Book Spines `#4E6E75 / #9E4E45 / #C99746` | `0.80–0.95` | `0.00` | Soft fibrous tooth, slightly translucent tape edges, warm cream page blocks contrasting richly colored book cloths. |
| **6** | **Botanical / Foliage** | Deep Monstera `#3F6B43`, Pothos Sage `#648F5C`, Trailing Ivy `#4A7548`, Potting Soil `#47362A` | Leaf `0.42–0.58` · Soil `0.94` | `0.00` | Subtle warm yellow-green subsurface tint on sunlit leaf tips, curved midrib vein bump, never flat plastic matte. |

### Wall Paint Swatch Harmony (`src/content/palettes/paintSwatches.ts`)
All 8 existing player wall swatches (`Oat Cream #F3EAE0`, `Warm Sand #E5DEC9`, `Sage Mist #CFD9C8`, `Terracotta Blush #DFB39E`, `Butter Linen #EFE1BE`, `Morning Sky #C7D6DF`, `Lavender Fog #D8CFE0`, `Olive Clay #B7BEA4`) remain valid and harmonize with the 6-family kit. Each swatch uses matte lime-plaster roughness (`0.86–0.94`) with subtle hand-troweled variation so walls never look like flat hex fills.

---

## 6. Lighting, Atmosphere & Camera Architecture

### Current Code Audit (`src/renderer/LightingRig.tsx`)
Currently, `LightingRig.tsx` mounts **7 analytic Three.js lights simultaneously**:
- `1× HemisphereLight`
- `2× DirectionalLight` (Key + Fill)
- `4× PointLight` (Window Bounce + Room Bounce + 2 Practicals)

This conflicts with our mobile efficiency & art-direction goal (**max 3 live analytic lights** + baked static bounce lightmaps).

### Target Phase 2 Lighting System
1. **Baked Shell Lightmaps (3 Moods)**:
   - Bake soft global illumination (GI), corner ambient occlusion, rafter shadows, and indirect floor-to-wall warmth for the static room shell across `morning`, `golden_hour`, and `rainy_night` into lightweight `512×512` lightmap textures.
   - **Dynamic Paint Preservation**: When the player repaints a wall with any swatch from `paintSwatches.ts`, the wall material multiplies/composites the **dynamic painted albedo** against the **baked mood irradiance lightmap** (plus subtle live sun contribution). Result: fresh player paint immediately inherits authentic corner shadows, window falloff, and warm floor bounce!
2. **Strict `<= 3` Live Analytic Lights**:
   - **Light 1 — `HemisphereLight`**: Soft ambient sky/ground fill for dynamic movable furniture (no shadow cost).
   - **Light 2 — `DirectionalLight` (Single Shadow Caster)**: Physically aligned to the North window (or Conservatory roof in Room 02), `1024×1024` PCFSoft shadow map on Medium/High (`512×512` on Low). Eliminates the second fill directional light (replaced by static IBL + baked lightmap!).
   - **Light 3 — Single Pooled Dynamic Practical `PointLight`**: Assigned smoothly to the primary active lit lamp/candle (keeping `NUM_POINT_LIGHTS = 1` constant — zero shader recompiles!), while secondary lamps/candles/fairy bulbs contribute lush cozy glow via emissive shaders + additive halo sprites and baked night mood glow.
   *(Fallback note: If Phase 2 real-device testing shows `2` practical point lights runs comfortably at 60 FPS on mid-range, we can expose 2 practicals on High tier while keeping Low/Medium strictly at 1.)*
3. **Three Distinct Mood Signatures**:
   - **Morning (`morning`)**: Cool-white crisp skylight (`#F6FAFF`), warm oak bounce (`#DFBC96`), clear sunlight (`#FFF4DC`) at high-mid elevation (`~44°`), crisp warm-gray contact shadows so objects feel grounded, never washed out.
   - **Golden Hour (`golden_hour`)**: Low-angle (`~22°`) long diagonal honey-amber sunbeams (`#FFA94D`) stretching across the rug & chair, warm dust motes drifting inside the beam cone, rich apricot-rose exterior backdrop (`#F8CB92 → #77443B`).
   - **Rainy Night (`rainy_night`)**: Deep cool twilight indigo backdrop (`#283859 → #0D1323`), cool moonlit blue exterior through rain-streaked window (`#8AB2EE`), dramatically contrasted with warm `2600K` glowing desk/floor lamps, flickering beeswax candles, and breathing amber fairy lights.
4. **Dollhouse Plinth & Dedicated `360×800` Portrait Framing**:
   - Upgrade the cutaway base into a beveled warm-timber plinth with soft grounded shadow halo beneath it.
   - Tune `computeDioramaCameraFraming()` (`src/renderer/cameraRig.ts`) with dedicated portrait framing offsets (slight vertical bias accounting for top/bottom notebook HUD zones) so the diorama commands `~58%` of viewport height cleanly without floating tiny in the middle of the screen.

---

## 7. Performance Budgets & Quality Tiers (Honoring `AGENTS.md`)

> [!IMPORTANT]
> **Hard Policy**: Until Phase 2 real-device benchmarks are measured on your target low-end and mid-range Android devices and explicitly approved by you, **`AGENTS.md`'s existing limits (`<= 40,000` tris/room, `<= 50` draw calls/frame) remain the enforced production cap.** The elevated numbers below are **strictly experimental test hypotheses for the Phase 2 Golden Slice branch**.

| Metric | Current Enforced (`AGENTS.md`) | Phase 2 Experimental Test Target |
| --- | --- | --- |
| Room Visible Triangles | `<= 40,000` | `150,000 – 250,000` |
| Hero Asset Triangles | `<= 4,000` | `5,000 – 15,000` |
| Secondary Asset Triangles | `<= 1,200` | `1,000 – 4,000` |
| Draw Calls / Frame | `<= 50` | `< 100` |
| Target FPS (Low-End Phone) | — | **Stable `30 FPS`** (sustained 5 min, no thermal throttle) |
| Target FPS (Mid-Range Phone) | `60 FPS` | **Stable `60 FPS`** (sustained 5 min) |

### Planned Configurable Quality Tiers & Idle Render Throttling (Phase 2)
- **Quality Presets (`Low` / `Medium` / `High`)**:
  - `Low`: `dpr = 1.0`, `512px` shadow map, reduced dust/sparkle particles, no post-process bloom, `30 FPS` cap option.
  - `Medium` (default mobile): `dpr = 1.25–1.5`, `1024px` shadow map, standard particles, lightweight additive lamp halos (no multi-pass bloom).
  - `High`: `dpr = 1.75`, `1024px` PCFSoft shadow map, full particles, optional subtle single-pass emissive glow.
- **Idle Render Throttling**: When the user isn't orbiting, dragging, scrubbing, or mid-animation, lower render cadence / pause continuous full-rate updates (while keeping gentle ambient motion smooth and zero GPU work when backgrounded).

---

## 8. Phase 1 Review Checklist (Before Entering Phase 2)

- [x] Stylized-realism art direction codified (no photorealism, no Hozy asset/layout copy).
- [x] All 4 original visual moodboards generated, inspected, and honestly critiqued.
- [x] Every current visual flaw mapped to a concrete fix.
- [x] Shared 6-family material kit defined with sRGB palettes and roughness/metalness bounds.
- [x] Lighting audit completed (`7 → <= 3` live lights + 3-mood baked lightmaps compatible with dynamic wall painting).
- [x] All 29 existing catalog items + architectural elements + Phase 4 discovery items tiered & specified in [ASSET_LIST.md](./ASSET_LIST.md).
- [x] Phase 2 Golden Slice 5 hero assets (`desk_oak`, `armchair_mustard`, `lamp_desk_warm`, `plant_monstera`, `vinyl_player_retro`) locked for sequential 1-by-1 Blender production.
- [ ] **Awaiting User Input**: Confirm Phase 1 Art Direction & Moodboards + specify **Low-End** and **Mid-Range** target Android phone models before starting Phase 2.
