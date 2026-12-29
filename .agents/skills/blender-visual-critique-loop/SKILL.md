---
name: blender-visual-critique-loop
description: >-
  Mandatory visual self-critique and turnaround rendering loop for Blender 3D
  assets in Cozy Room. Use after modeling or baking any 3D asset (and before
  declaring it ready or presenting it for user approval) to render 4 studio
  angles plus silhouette check, inspect every image, and fix defects iteratively.
---

# Cozy Room — Blender Visual Critique Loop

Never export a Blender asset blind and never present an uninspected render to
the user. Every 3D prop MUST pass a **Render → Inspect → Critique → Fix** loop
before final handoff.

---

## When to Run

- **Stage 1 (Blockout Check)**: Fast multi-angle check with Blender MCP
  `look(mode="angles", shading="solid", max_size=512)` to confirm proportions
  and silhouette BEFORE spending time on micro-details or baking.
- **Stage 2 (Post-Bake Studio Audit — Mandatory Gate)**: After Cycles ORM
  baking and single-material assignment, run
  [scripts/render_turntable_audit.py](./scripts/render_turntable_audit.py) to
  save 4 studio renders + 1 silhouette-readability check under
  `assets-src/<catalog_id>/renders/`.
- **Stage 3 (In-Game Diorama Audit)**: After wiring `modelUrl` into
  `baseCatalog.ts`, capture an in-game `360×800` portrait screenshot (and Hero
  Inspect close-up for Hero assets) to confirm scale, grounding shadow, and
  lighting harmony next to neighboring room furniture.

---

## Step-by-Step Visual Critique Protocol

### 1. Render the Studio Audit Pack
Inside Blender (via `execute_blender_code` or imported at the end of
`build_<catalog_id>.py`):

```python
import os, sys
sys.path.insert(0, os.path.join(r"E:\game", ".agents", "skills", "blender-visual-critique-loop", "scripts"))
import render_turntable_audit as audit

paths = audit.render_audit_views(
    target_objects=[asset_obj],
    render_dir=os.path.join(r"E:\game", "assets-src", ASSET_ID, "renders"),
    engine="CYCLES",          # or "EEVEE" for ultra-fast blockout iteration
    samples=32,
    resolution=768,
    include_silhouette=True,
)
```

This auto-frames the object's real bounding box and produces:
1. `01_front_three_quarter.png` — primary diorama hero angle
2. `02_back_three_quarter.png` — catches unmodeled rear panels & flipped faces
3. `03_side_profile.png` — verifies depth footprint, overhang, lean & `Z=0` contact
4. `04_closeup_detail.png` — Hero Inspect macro view of wear mark & story detail
5. `05_silhouette_check.png` — pure dark cutout against warm cream background

### 2. Inspect EVERY Rendered Image Visually
Call `read_file` on **all** generated PNGs (`01` through `05`) — never rely on
print logs alone.

### 3. Score Honestly Against the 8-Point Rubric
Evaluate each image strictly against
[references/critique-rubric.md](./references/critique-rubric.md):
1. **Silhouette Readability** (`05_silhouette_check.png`)
2. **Proportions & Grounding at `Z = 0`** (`03_side_profile.png`)
3. **Bevel Craft & Smooth Normals** (no razor boxes, no faceted curves)
4. **Zero Clipping, Floating Parts, or Z-Fighting**
5. **Material Separation & Warm Stylized Palette** (6-family satin vs matte contrast)
6. **Wear Mark & Story Detail Presence** (`04_closeup_detail.png`)
7. **360° Rear & Underside Completeness** (`02_back_three_quarter.png`)
8. **Bake Cleanliness** (no black UV seams, no blown-out AO, no smeared artwork)

### 4. Fix → Re-Bake → Re-Render (Max 3 Autonomous Iterations)
- If **any** rubric item fails, list the exact defect(s) explicitly, modify the
  builder script (`build_<catalog_id>.py`), re-bake/re-export, and re-run the
  audit renders.
- Never silently "rationalize away" a visible defect (such as floating books,
  boxy cushions, clipped ribbons, flat discs, or muddy dark textures).
- If a defect remains stubborn after 3 targeted iterations (e.g. an organic sculpt
  needs Track C/D sourcing or manual artist touch), stop and report honestly
  with the renders so the user can decide next steps.
- Only when all 8 rubric checks pass (AND `validate_asset.py` passes) present
  the renders + metrics to the user and **wait for explicit user approval**.
