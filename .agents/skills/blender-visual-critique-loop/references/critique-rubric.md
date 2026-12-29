# Cozy Room — 8-Point Visual Critique Rubric (3D Assets)

Every asset MUST pass all 8 gates before being wired or presented for approval.
Write an explicit `PASS` or `FAIL (reason + fix)` for each row after viewing
the rendered PNGs via `read_file`.

| # | Gate | What to Inspect | Automatic Fail Triggers |
| :---: | --- | --- | --- |
| **1** | **Silhouette Readability** | `05_silhouette_check.png` + `01_front_three_quarter.png` | Looks like a plain rectangular box/cylinder blob; cannot identify the object instantly as a small dark cutout on a 6-inch phone screen. |
| **2** | **Proportions & Grounding** | `03_side_profile.png` + validator bbox | Feet/base hover above floor plane or sink below `Z=0`; awkwardly skinny/thick limbs compared to human-scale furniture (`desk 0.75m`, `chair seat 0.44m`); exceeds `0.25m` cell footprint. |
| **3** | **Edge Craft & Smooth Shading** | `01`, `03`, `04_closeup_detail.png` | Razor-sharp un-beveled `90°` CG edges, visible faceting on curved upholstery/pots/shades, dark shading pinch artifacts on poles or N-gons. |
| **4** | **Zero Clipping / Z-Fighting / Floating** | All 4 turnaround views | Books/cushions/handles hovering in air, leaves stabbing through pot walls, throw blanket intersecting armrest mesh, coplanar flickering faces. |
| **5** | **Material Separation & Warmth** | `01` & `04_closeup_detail.png` | Everything looks equally plastic/matte; cold sterile gray shadows instead of warm espresso AO; metallic chrome mirror (`roughness < 0.25`); off-palette neon tones. |
| **6** | **Wear Mark & Story Detail** | `04_closeup_detail.png` | Missing either a subtle wear mark (rubbed edge, salt line, scuff, patina) OR a recognizable story detail; identical repeated books/leaves with zero variation. |
| **7** | **360° Rear & Underside Integrity** | `02_back_three_quarter.png` | Missing back panel, hollow gaping hole, untextured flat slab on the back, or inverted normals visible when camera orbits. |
| **8** | **Bake & Texture Sharpness** | `04_closeup_detail.png` | Blurry/smeared artwork (postcard, book spine, label), visible black UV seam lines, strong WebP blocking artifacts, or blown-out over-darkened crevices. |
