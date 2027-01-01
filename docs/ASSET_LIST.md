# Cozy Room — Tiered Asset Registry & Specification Sheet (Phase 1)

> **Status**: Phase 1 Art Direction & Asset Planning Contract  
> **Companion Documents**: [ART_DIRECTION.md](./ART_DIRECTION.md) · [MODELS.md](./MODELS.md) · [ASSET_LICENSES.md](./ASSET_LICENSES.md) · [AGENTS.md](../AGENTS.md)  
> **Source of Truth for IDs & Footprints**: [baseCatalog.ts](../src/content/catalog/baseCatalog.ts), [room01AtticNook.ts](../src/content/rooms/room01AtticNook.ts), [room02SunroomStudio.ts](../src/content/rooms/room02SunroomStudio.ts)

---

## 1. Conventions & Budget Contract

- **World Scale**: `1.0 unit = 1.0 meter`, right-handed **Y-up**, grid cell `= 0.25m × 0.25m`.
- **Pivot Standard** (per `blender-asset-pipeline`):
  - `floor` & `surface_top` items: pivot at **bottom-center** (`y = 0`, centered in `X/Z` footprint).
  - `wall_north` / `wall_west` items: pivot at **back-center** (`z = 0` flush against wall plane, centered vertically/horizontally).
  - **Front orientation**: every asset faces **`+Z`** in local space, transforms applied (`Scale = 1,1,1`, `Rotation = 0,0,0`), clean outward normals.
- **Export Target**: `public/models/<catalog_id>.glb` (glTF 2.0 + Draco compression; KTX2 textures deferred until an offline KTX2 loader is integrated). Source `.blend` and `bpy` generator scripts live under `assets-src/<catalog_id>/`.
- **Budget Policy**:
  - **Active Enforced Cap (`AGENTS.md`)**: `<= 40,000` visible tris/room, `<= 50` draw calls/frame, Hero `<= 4,000` tris, Small props `<= 1,200` tris.
  - **Phase 2 Experimental Target (Golden Slice Only)**: Test `150k–250k` visible tris/room (`Hero 5k–15k`, `Secondary 1k–4k`, `Filler 100–600` instanced, `< 100` draw calls) on target low-end (`30 FPS`) and mid-range (`60 FPS`) Android phones. `AGENTS.md` and `docs/ARCHITECTURE.md` will **only** be updated after real-device benchmarks pass and the user approves.

### Tier Definitions

| Tier | Role | Inspectable Close-Up? | Enforced Cap (`AGENTS.md`) | Experimental Phase 2 Test Target | Primitives / Draw Calls |
| --- | --- | :---: | --- | --- | --- |
| **Hero** | Focal furniture, story anchors, player-collected keepsakes | **Yes** (Hold & Rotate Inspect Mode) | `<= 4,000` tris | `5,000–15,000` tris | `<= 2–3` |
| **Secondary** | Supporting furniture, wall frames, medium lamps, potted tabletop plants | Optional (medium detail) | `<= 1,200–2,000` tris | `1,000–4,000` tris | `<= 2` |
| **Filler** | Trash debris, individual books, foliage sprigs, nails/planks, fairy bulbs | No (`InstancedMesh`) | `<= 300–500` tris | `100–600` tris (batched) | `1` shared instanced call |

---

## 2. Phase 2 Golden Slice — The 5 Benchmark Hero Assets

Phase 2 builds **one sunlit corner** of **Room 01 (Cozy Attic Nook)** using these **5 Hero assets** (1-by-1 through the 9-step Blender pipeline, pausing for approval after each), plus baked 3-mood corner shell lighting, upgraded `mop_sponge` feel, and licensed sound effects, then measures real FPS & thermals on target Android hardware.

| # | `catalog_id` | Display Name | Size `(W×D×H m)` | Grid Cells | Material Kit | Unique Silhouette & Wear Mark | Story Detail | States / Anim / Audio | Current Status |
| :---: | --- | --- | :---: | :---: | --- | --- | --- | --- | --- |
| **G1** | `desk_oak` | Warm Oak Writing Desk | `1.25 × 0.75 × 0.75` | `5×3` (`floor`, stackable `y=0.75`) | Wood (Honey Oak), Metal (Antique Brass), Paper | Gently overhanging beveled tabletop, tapered flared legs, recessed knee-hole, subtle nib-ink stain & rubbed front edge | Slightly ajar right drawer with a tucked postcard corner & brass cup pull | Static host surface; warm wood thud on drop; soft drawer rattle on pickup | **Approved & Shipped** (`9,116` tris, `1` draw call, `91.2 KB` Draco+WebP, verified on S24 Ultra) |
| **G2** | `armchair_mustard` | Mustard Reading Armchair | `0.75 × 0.75 × 0.88` | `3×3` (`floor`) | Fabric (Mustard Slub Weave + Cream Knit), Wood (Walnut) | Curved low-slung wingback arms, plump stitched seat cushion with central sitting crease, piping trim | Folded cream cable-knit throw blanket draped asymmetrically over left arm | Springy landing squash on place; soft upholstered thump + cushion rustle | **Approved & Shipped** (`13,812` tris, `1` draw call, `98.9 KB` Draco+WebP, verified on S24 Ultra) |
| **G3** | `lamp_desk_warm` | Brass Desk Lamp | `0.25 × 0.25 × 0.42` | `1×1` (`surface_top`) | Metal (Brushed Antique Brass + Cloth Cord), Ceramic/Glass bulb | Goose-neck / articulated elbow stem with fluted domed shade & heavy weighted saucer base, subtle thumb-patina on toggle switch | Braided terracotta fabric power cord coiled neatly behind base | Mood-reactive warm emissive shade + halo sprite; crisp brass click on inspect/toggle | **Approved & Shipped** (`10,482` tris, `1` draw call, `93.1 KB` Draco+WebP + baked Emissive, verified on S24 Ultra) |
| **G4** | `plant_monstera` | Potted Monstera | `0.50 × 0.50 × 0.95` | `2×2` (`floor`) | Botanical (Deep Monstera Viridian), Ceramic (Weathered Terracotta), Soil/Moss | Asymmetrical multi-height arched petioles with genuinely curved split fenestrated leaves (NO flat discs!), mineral salt ring on pot rim | Tiny wooden plant stake with twine tie + clay watering saucer with damp pebble bed | Gentle ambient breeze sway on leaves (vertex/group pivot); ceramic set-down clink + leaf rustle | **Approved & Shipped** (`14,990` tris, `2` primitives / `1` shared ORM material, `82.7 KB` Draco+WebP, browser `360×800` verified; batched for Golden Slice APK) |
| **G5** | `vinyl_player_retro` | Retro Vinyl Turntable | `0.50 × 0.50 × 0.22` | `2×2` (`surface_top`) | Wood (Warm Walnut), Metal (Brushed Chrome/Aluminum), Vinyl/Paper | Rounded walnut plinth, tiered matte platter, curved S-tonearm, tilted clear-smoke hinged dust cover, slight dust sheen on lid corner | Hand-illustrated terracotta record sleeve leaning gently against plinth + spinning center label | Continuous platter spin (`~33⅓ RPM` stylized) + subtle vinyl crackle/warm tone when inspected or placed | **Approved & Shipped** (`6,684` tris, `2` primitives: skinned ORM deck + smoked-acrylic lid, `88.0 KB` Draco+WebP, browser `360×800` verified) |

> **Honest Feasibility Note (Blender Pipeline)**:
> - **G1 (`desk_oak`), G3 (`lamp_desk_warm`), G5 (`vinyl_player_retro`)**: Hard-surface + soft-bevel craftsmanship — ideal for reproducible `bpy` scripts + bevel/subsurf + baked AO/textures in Blender 5.3.
> - **G2 (`armchair_mustard`) & G4 (`plant_monstera`)**: Semi-organic / soft-cloth & botanical forms. Built via Blender `Subdivision + Sculpt/Cloth drape` (for the throw blanket & seat crease) and curved `Bezier + Lattice` leaf cards/meshes with painted alpha/albedo veins. We will verify silhouettes and close-ups at step 8 before approving; if organic cloth folds or fenestrated fronds need refinement, we iterate sculpts or blend CC0-verified botanical alpha maps (strictly logged in `ASSET_LICENSES.md`).

---

## 3. Complete Catalog Asset Registry (All 29 Existing IDs)

### 3A. Furniture & Rugs (Room 01 + Room 02)

| `catalog_id` | Name | Tier | Mount & Footprint `(cells / m)` | Materials | Wear Mark & Story Detail | States / Anim / SFX | Build Phase | Method & Risk |
| --- | --- | :---: | --- | --- | --- | --- | :---: | --- |
| `desk_oak` | Warm Oak Writing Desk | **Hero** | `floor` · `5×3` (`1.25×0.75×0.75m`, top `0.75m`) | Honey Oak, Antique Brass, Paper | Rubbed front edge + tiny ink spot; slightly ajar drawer w/ tucked postcard | Surface host; wood thud | **Phase 2 (G1)** | `bpy` + baked AO (Low risk) |
| `armchair_mustard` | Mustard Reading Armchair | **Hero** | `floor` · `3×3` (`0.75×0.75×0.88m`) | Mustard Slub Fabric, Cream Knit, Walnut | Seated cushion indentation + seam piping; draped cream knit throw | Spring landing; soft fabric thump | **Phase 2 (G2)** | Blender SubD + cloth drape (Medium risk) |
| `bookshelf_tall` | Tall Timber Bookshelf | **Hero** | `floor` · `4×2` (`1.00×0.50×1.85m`, top `1.85m`) | Chestnut Walnut, Honey-Oak Beadboard, Stoneware Ceramic, Antique Brass, Woven Reed, Cloth/Leather Books | Rubbed bullnose shelf lips & scuffed tapered legs; carved corbels, arched aprons, 9-plank beadboard back w/ brass corner brackets, sculpted speckled stoneware songbird, framed sunlit-meadow watercolor, walnut-brass hourglass, dipped bud vase w/ cascading leaves, brass magnifier, 2 draped silk ribbons, woven keepsake basket | Heavy wood thump; static host top (`y=1.85m`) | **Phase 4 (P4-1 v2 — Approved & Shipped)** | `6,802` tris, `1` draw call, `1` UV channel, `98.4 KB` Draco+WebP |
| `rug_woven_warm` | Warm Woven Rug | **Secondary** | `floor` · `7×5` (`1.75×1.25×0.02m`, non-blocking) | Hand-Knotted Madder Terracotta, Midnight Indigo, Antique Gold & Ivory Wool | Ornate 16-scallop Persian Toranj medallion + twin finials + 4 corner spandrels + undulating botanical ivory vine border + sunlit patina + curled corner + linen atelier tag + 40 hand-knotted tassels | Soft fabric flop; subtle muffled footsteps | **Phase 4 (P4-2 v3 — Heirloom Redesign)** | `2,756` tris, `1` draw call, `1` UV channel, `60.3 KB` Draco+WebP (`512px` BaseColor `q=72`, `256px` ORM & Normal) |
| `side_table_round` | Round Beech Side Table | **Secondary** | `floor` · `2×2` (`0.50×0.50×0.55m`, top `0.55m`) | Satin Beech, Woven Rattan, Antique Brass, Celadon Ceramic | Faint teacup ring patina on tabletop + mortised under-apron + brass leg ferrules & shelf studs + woven rattan lower shelf w/ celadon-cork coasters & folded linen | Surface host (`y=0.55m`); light wood tap | **Phase 4 (P4-3 — Approved & Shipped)** | `3,324` tris, `1` draw call, `1` UV channel, `59.2 KB` Draco+WebP |
| `sofa_boucle` | Cream Bouclé Loveseat | **Hero** | `floor` · `6×3` (`1.50×0.75×0.84m`) | Oatmeal Bouclé, Terracotta Throw, Walnut | Soft central cushion sag + piped welting; two asymmetrically angled throw pillows + folded terracotta blanket | Heavy plush bounce; deep fabric thud | **Phase 4B (Room 02)** | Blender SubD + cloth sim cushions (Medium risk) |
| `coffee_table_walnut` | Low Walnut Coffee Table | **Secondary** | `floor` · `4×2` (`1.00×0.50×0.42m`, top `0.42m`) | Warm Walnut, Cane weave lower tray | Rounded chamfer wear on corners; slatted lower magazine shelf with tucked art journal | Surface host; solid wood knock | **Phase 4B (Room 02)** | `bpy` beveled woodwork (Low risk) |
| `cushion_floor_pouf` | Knitted Floor Pouf | **Secondary** | `floor` · `2×2` (`0.50×0.50×0.36m`) | Terracotta Chunky Knit Wool | Natural slouch asymmetry + braided seam rib; small leather maker's tag stitched at side | Squishy spring bounce; muted wool thump | **Phase 4B (Room 02)** | Blender SubD + knit bump/normal (Low-Med risk) |

### 3B. Lighting Fixtures

| `catalog_id` | Name | Tier | Mount & Footprint `(cells / m)` | Materials | Wear Mark & Story Detail | States / Anim / SFX | Build Phase | Method & Risk |
| --- | --- | :---: | --- | --- | --- | --- | :---: | --- |
| `lamp_desk_warm` | Brass Desk Lamp | **Hero** | `surface_top` · `1×1` (`0.25×0.25×0.42m`) | Brushed Antique Brass, Fabric Cord | Thumb patina on toggle switch; neatly coiled cloth cord | Emissive mood glow + halo; brass click | **Phase 2 (G3)** | `bpy` spun shade & articulated arm (Low risk) |
| `lamp_floor_arc` | Linen Shade Floor Lamp | **Hero** | `floor` · `2×2` (`0.50×0.50×1.58m`) | Antique Brass, Warm Slub Linen, Marble base | Subtle brass joint wear; delicate brass pull-chain with ceramic bead hanging below shade | Emissive mood glow + warm halo; soft metal clink | **Phase 4B (Room 02)** | `bpy` sweeping arc + pleated linen texture (Low risk) |
| `candle_cluster_amber` | Amber Beeswax Candles | **Secondary** | `surface_top` · `1×1` (`0.25×0.25×0.18m`) | Beeswax, Speckled Ceramic Tray | Three uneven melted heights with frozen wax drips on stoneware saucer + spent matchstick beside tray | Animated instanced flame + soft crackle/flicker | **Phase 4B (Room 02)** | Blender sculpt drips + baked SSS look (Low risk) |

### 3C. Plants & Botanicals

| `catalog_id` | Name | Tier | Mount & Footprint `(cells / m)` | Materials | Wear Mark & Story Detail | States / Anim / SFX | Build Phase | Method & Risk |
| --- | --- | :---: | --- | --- | --- | --- | :---: | --- |
| `plant_monstera` | Potted Monstera | **Hero** | `floor` · `2×2` (`0.50×0.50×0.95m`) | Deep Monstera Viridian, Terracotta, Soil | White mineral salt line on weathered terracotta pot; bamboo stake + twine tie + saucer pebbles | Subtle breeze sway; ceramic clink + leaf rustle | **Phase 2 (G4)** | Blender curved fenestrated fronds (Med-High — review carefully!) |
| `plant_pothos_small` | Small Trailing Pothos | **Secondary** | `surface_top` · `1×1` (`0.25×0.25×0.30m`) | Variegated Golden Pothos, Craquelure Cream Stoneware, Unglazed Terracotta | Craquelure glaze & mineral rim patina on hand-thrown dipped clay pot + birch plant marker stake; lush rim-hugging crown + 3 Catmull-Rom cascading heart-leaf vines | Live ambient foliage sway (`PothosFoliage` split); light ceramic tap | **Phase 4 (P4-5 — Built & Audited)** | `3,608` tris, `2` primitives (`1` ORM material), `1` UV channel, `59.2 KB` Draco+WebP |

### 3D. Hero Decor, Collectibles & Wall Art

| `catalog_id` | Name | Tier | Mount & Footprint `(cells / m)` | Materials | Wear Mark & Story Detail | States / Anim / SFX | Build Phase | Method & Risk |
| --- | --- | :---: | --- | --- | --- | --- | :---: | --- |
| `vinyl_player_retro` | Retro Vinyl Turntable | **Hero** | `surface_top` · `2×2` (`0.50×0.50×0.22m`) | Walnut, Brushed Chrome, Smoked Acrylic, Paper | Slight lid dust sheen; leaning illustrated album sleeve + warm terracotta label | Spinning disc + subtle vinyl crackle | **Phase 2 (G5)** | `bpy` precision hard-surface (Low risk) |
| `teapot_ceramic_set` | Matcha Teapot & Cup | **Hero** | `surface_top` · `1×1` (`0.25×0.25×0.16m`) | Celadon Matcha Ceramic, Bent Bamboo, Cork | Faint tea stain near spout lip; tiny gold kintsugi hairline repair on saucer + bamboo handle | Steam wisps (optional); delicate ceramic clink | **Phase 4B (Room 02)** | Rebuild existing untextured `.glb` w/ UV + glaze maps (Low risk) |
| `mug_ceramic` | Speckled Ceramic Mug | **Secondary** | `surface_top` · `1×1` (`0.25×0.25×0.12m`) | Speckled Cream Stoneware, Dipped Terracotta Lip, Unglazed Clay Foot | Potter's wheel ribs + dipped terracotta rim + thumb-dimpled ear handle; rich glossy brew with crema foam ring + draped cotton teabag string & folded paper tag | Light ceramic set-down clink | **Phase 4 (P4-6a — Built & Audited)** | `1,268` tris, `1` draw call, `1` UV channel, `32.4 KB` Draco+WebP |
| `books_stack` | Cozy Hardcover Stack | **Secondary** | `surface_top` · `1×1` (`0.25×0.25×0.18m`) | Buckram Bookcloth (Teal, Terracotta, Ochre, Sage), Deckle Paper, Antique Brass | 4 organically staggered hardcovers w/ rounded spines, raised hubs, gold-foil bands & embossed sage top cover; draped crimson silk ribbon bookmark, tucked cream reading slip & miniature brass paperclip | Soft paper/board thump | **Phase 4 (P4-6b — Built & Audited)** | `1,630` tris, `1` draw call, `1` UV channel, `44.3 KB` Draco+WebP |
| `frame_art_large` | Botanical Wall Print | **Hero** | `wall_west` · `3×1` (`0.75×0.25×0.75m`) | Aged Oak, Antique Brass Fillet, Cotton Passepartout, Archival Kraft | Stepped mitered oak moulding + antique-brass inner fillet & bottom exhibition plaque + 360° braided wire & label back; original pressed-fern & wildflower botanical specimen plate with herbarium mounting strips | Crisp wall hang knock | **Phase 4 (P4-4a — Built & Audited)** | `1,550` tris, `1` draw call, `1` UV channel, `33.6 KB` Draco+WebP |
| `frame_photo_small` | Small Attic Postcard Frame | **Secondary** | `wall_north` · `2×1` (`0.50×0.25×0.45m`) | Honey Pine, Oatmeal Linen, Masking Tape, Walnut Hardboard | Rubbed honey-pine moulding + 360° folded easel leg & brass sawtooth hanger back; slightly tilted watercolor attic rooftop dusk postcard (glowing dormer window, crescent moon, chimney cat) taped with angled masking tape | Soft wooden click | **Phase 4 (P4-4b — Built & Audited)** | `816` tris, `1` draw call, `1` UV channel, `25.9 KB` Draco+WebP |
| `shelf_wall_oak` | Floating Oak Wall Shelf | **Secondary** | `wall_north` · `4×1` (`1.00×0.25×0.28m`) | Honey Oak, Brass Brackets, Mini Ceramic/Herb Pots | Subtle wood knots; curated asymmetric mini vignette (tiny terracotta bud vase, leaning sketchbook, brass pebble) | Solid wood tap | **Phase 4B (Room 02)** | `bpy` shelf + merged mini props (Low risk) |
| `cat_bed_cozy` | Woven Cat Basket | **Hero** | `floor` · `2×2` (`0.50×0.50×0.24m`) | Braided Reed/Wicker, Oatmeal Fleece, Yarn | Slightly flattened entry dip where a cat hops in; folded blanket + stray knitted yarn ball (replaces "orange ball cat"!) | Cozy soft thump; gentle purr/rustle if occupied | **Phase 4B (Room 02)** | Woven basket `bpy` + sculpted fleece; **organic sleeping cat flagged for artist/CC0-licensed sculpt review** (High risk for procedural!) |
| `easel_artist_wood` | Timber Painting Easel | **Hero** | `floor` · `2×2` (`0.50×0.50×1.48m`) | Stained Pine, Linen Canvas, Wood Palette | Paint smudges along wooden ledge & A-frame legs; **half-painted warm botanical sunroom canvas** + palette & jar of brushes (replaces blank canvas!) | Wooden creak/set-down sound | **Phase 4B (Room 02)** | `bpy` A-frame + original painted 512px canvas texture (Low risk) |

### 3E. Interactive Restoration Props (Boxes, Broken Fixtures, Trash)

| `catalog_id` | Name | Tier | Mount & Footprint `(cells / m)` | Materials | Wear Mark & Story Detail | States / Anim / SFX | Build Phase | Method & Risk |
| --- | --- | :---: | --- | --- | --- | --- | :---: | --- |
| `box_decor_small` | Small Keepsake Box | **Secondary** | `floor` · `2×2` (`0.50×0.50×0.40m`) | Corrugated Kraft, Paper Tape, Printed Shipping Label | Bowed corrugated carton + slightly parted flaps + peeled/curled front packing tape tab + original stamped "FRAGILE" teacup shipping label | Tap with Hand to unpack keepsakes; cardboard crinkle SFX | **Phase 4 (P4-7a — Built & Audited)** | `838` tris, `1` draw call, `1` UV channel, `22.3 KB` Draco+WebP |
| `box_books_medium` | Medium Book Box | **Secondary** | `floor` · `2×2` (`0.50×0.50×0.50m`) | Heavy Kraft Cardboard, Reinforced H-Tape, Braided Jute Twine | Weight-bowed heavy carton + scuffed bottom skirt + reinforced H-tape + taut braided jute twine tied in a top bow + stenciled "ATTIC BOOKS" label | Tap with Hand to unpack keepsakes; heavier cardboard thump | **Phase 4 (P4-7a — Built & Audited)** | `1,536` tris, `1` draw call, `1` UV channel, `36.7 KB` Draco+WebP |
| `broken_window_planks` | Boarded Window Planks | **Secondary** | `wall_north` · `4×1` (`1.00×0.25×1.00m`) | Splintered Weathered Attic Pine, Forged Rusty Iron Nails | 3 crooked horizontal slats + angled diagonal cross-brace w/ jagged splintered ends, attic dust top weathering & 10 embedded rusty iron nails (2 slightly loosened) | 3-hit crowbar pry jolt + creak/crack; unlocks sunlit window! | **Phase 4 (P4-7a — Built & Audited)** | `2,404` tris, `1` draw call, `1` UV channel, `27.2 KB` Draco+WebP |
| `broken_loose_floorboard` | Loose Cracked Floorboard | **Secondary** | `floor` · `3×1` (`0.75×0.25×0.08m`) | Aged Dark Oak, Fresh Splinter Wood, Rusty Nails | Jagged diagonal fracture splitting board into seated half + warped lifted half (`~8.2°`), detached wood splinter shard & 4 crooked rusty floor nails | 3-hit crowbar pry jolt + creak/crack + wood splinter burst | **Phase 4 (P4-7a — Built & Audited)** | `1,276` tris, `1` draw call, `1` UV channel, `17.9 KB` Draco+WebP |
| `trash_paper_pile` | Crumpled Newspapers | **Filler** | `floor` · `1×1` (`0.25×0.25×0.18m`) | Aged Yellowed Newsprint | 3 sharply-creased crumpled attic newspaper wads resting on a curled half-folded vintage broadsheet with printed columns & halftone photo | Swept cleanly by 3D animated broom + paper pop burst | **Phase 4 (P4-7a — Built & Audited)** | `320` tris, `1` draw call, `1` UV channel, `25.0 KB` Draco+WebP |
| `trash_soda_cans` | Empty Soda Cans | **Filler** | `floor` · `1×1` (`0.25×0.25×0.14m`) | Painted Brushed Aluminum | Pair of retro dented soda cans (tilted coral-red upright + deeply pinched sideways sage-mint) with cream wrap bands, recessed lids & lifted pull-tabs | Swept cleanly by 3D animated broom + pop burst | **Phase 4 (P4-7a — Built & Audited)** | `424` tris, `1` draw call, `1` UV channel, `10.4 KB` Draco+WebP |
| `trash_dust_bunny` | Attic Dust Bunny | **Filler** | `floor` · `1×1` (`0.25×0.25×0.10m`) | Soft Wool Lint, Rust Yarn, Dry Leaf | Organic 4-lobe fluffy taupe lint cluster with a stray coiled terracotta yarn curl & tiny dry autumn leaf fleck tucked inside | Swept cleanly by 3D animated broom + dust puff burst | **Phase 4 (P4-7a — Built & Audited)** | `500` tris, `1` draw call, `1` UV channel, `21.9 KB` Draco+WebP |

---

## 4. Architectural Shell & Atmospheric Props (Non-Catalog)

These elements live in `RoomShell.tsx` / `CozyRoomDetails.tsx` and are equally critical to stylized-realism credibility:

| Element | Room(s) | Current Flaw | Phase Upgrade Plan | Tier / Draw Calls |
| --- | --- | --- | --- | --- |
| **Dollhouse Plinth & Ground Shadow** | All | Simple chamfer box + faint radial disc | Beveled solid-walnut cutaway diorama plinth with brass corner inlay & crisp multi-tier soft ambient ground shadow | Shell (`1` merged + `1` shadow) |
| **North Recessed Arched Window + Sash** | Room 01 | Basic boxed reveal + thin muntins | Deep plaster splay, weathered timber sill with faint rain wear, subtle beveled mullions, realistic condensation/raindrop shader in `rainy_night` | Shell (`2` calls) |
| **Attic Timber Rafters & Eaves** | Room 01 | Simple rectangular beams | Hand-hewn chamfered rafters with subtle peg joinery, angled warm shadow falloff baked into shell lightmap | Shell (merged) |
| **Sheer Linen Curtains & Brass Rod** | Room 01, 02 | Pleated sine plane | Softer hem weight, realistic fabric tie-back cord, gentle breeze response strictly when window is unboarded | Shell (`2` calls) |
| **Fairy Lights Catenary Strand** | Room 01, 02 | Hard octahedron bulbs | Warm glass teardrop bulbs with brass socket collars + soft halo bloom in Golden Hour / Rainy Night | Filler (`2` calls: wire + `InstancedMesh`) |
| **Sunroom Conservatory Glass Walls & Roof** | Room 02 | Single small North window (doesn't read as a conservatory!) | **Phase 4B overhaul**: Multi-bay tall arched conservatory glazing on North & partial West wall, pitched iron/timber glass roof casting patterned muntin sunlight across floor | Shell (Phase 4B — after Room 01 reaches "Wow!") |
| **Surface Distress Overlays (Walls & Floor)** | All | Cloudy fBm noise stains | Replace fBm clouds with authored distressed layers: ceiling/window water tide-marks, hairline plaster cracks, peeled paint flecks, muddy boot tracks, dried paint rings | Overlay (`1` per zone, `<= 512px`) |

---

## 5. Planned Room 01 Discovery & Storytelling Additions (Phase 4)

To fix the gameplay loop critique ("only 2 boxes in Room 01, too much pre-placed furniture, weak discovery loop"), Phase 4 will expand Room 01 (`version: 2`, safely migrated via Phase 0's `v3` save-merge system!) to **6–8 layered moving boxes** with personal attic keepsakes:

| Proposed `catalog_id` (`[NEW - Phase 4]`) | Display Name | Tier | Mount / Cells | Story Role (Memory Discovery) |
| --- | --- | :---: | --- | --- |
| `box_memories_keepsake` | Ribbon-Tied Keepsake Box | Secondary | `floor` `2×2` | Unpacks personal attic heirloom props & triggers handwritten memory note |
| `radio_vintage_wood` | Vintage Tabletop Radio | **Hero** | `surface_top` `2×1` | Tactile warm dial glow; toggles cozy lo-fi / acoustic room ambience |
| `lamp_string_jar` | Firefly Mason Jar Lamp | Secondary | `surface_top` `1×1` | Cozy movable nightlight for shelves or floor corners |
| `cushion_reading_floor` | Patchwork Floor Cushion | Secondary | `floor` `2×2` | Deepens reading nook layering beside armchair & rug |
| `letter_holder_brass` | Brass Postcard & Letter Rack | Secondary | `surface_top` `1×1` | Holds miniature readable attic postcards linking to the Memory Journal |
| `globe_vintage_mini` | Aged Brass Desk Globe | **Hero** | `surface_top` `1×1` | Spins gently when tapped/inspected; distinct silhouette on desk or bookshelf |

---

## 6. Production Order & Verification Gate

1. **Phase 2 (Golden Slice)**: Model & approve **G1 → G2 → G3 → G4 → G5** one by one in Blender (each stopping for 4-angle render + in-game screenshot review), compose the sunlit Attic Nook corner with baked 3-mood shell lightmaps (`<= 3` live lights), upgrade `mop_sponge` feel & licensed SFX, build APK, and benchmark real FPS/heat on target devices.
2. **Phase 3 (Notebook UI Redesign)**: Present **2 distinct 360×800 UI concepts** ("Renovation Notebook" tactile paper/tape/wood/stamp aesthetic, bilingual EN + FA/RTL, real asset thumbnails rendered directly from our Blender `.glb`s!) and build after selection.
3. **Phase 4 (Full Room 01 — Cozy Attic Nook)**: Complete remaining Room 01 assets, 6–8 layered boxes, celebration before/after showcase, and real-device verification until Room 01 truly feels "Wow!". Only then upgrade Room 02 Conservatory & build Phase 5 Real-Room Capture.
