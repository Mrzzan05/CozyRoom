---
name: cozy-art-direction
description: >-
  Executable unified 3D + UI Art Bible for Cozy Room. Use whenever designing,
  implementing, or reviewing any 3D prop, material, lighting mood, shader,
  screen composition, HUD layout, modal, icon, or moodboard in Cozy Room.
---

# Cozy Room — Unified 3D & UI Art Bible

Cozy Room has **one cohesive visual language** spanning both the 3D diorama
world and the Renovation Notebook («دفترچه‌ی بازسازی») HUD. The UI is NOT a
generic translucent web dashboard bolted onto a canvas — it is a tactile
craftsperson's **honey-walnut workbench rail + cotton sketchbook paper +
antique brass hardware** belonging to the exact same room the player restores.

### Canonical Reference Plates (Inspect Before Major Visual Decisions)
- **3D Moodboards**: `docs/moodboard/moodboard_01_lighting_triptych.jpg`,
  `moodboard_02_golden_slice_corner.jpg`, `moodboard_03_material_kit_and_distress.jpg`,
  `moodboard_04_hero_props_silhouettes.jpg`
- **UI Concept Boards**: `docs/ui-concepts/concept_a_field_sketchbook.jpg`
  (Sketchbook Paper, Washi Tape, Polaroid Cards, Persian RTL Hub) +
  `docs/ui-concepts/concept_b_walnut_clipboard.jpg` (Carved Walnut Rails,
  Antique Brass Inlays, Kraft Clipboard, Crimson Wax Seal Celebration)
- **Written Art Spec**: [docs/ART_DIRECTION.md](../../../docs/ART_DIRECTION.md)
- **Locked UI Tokens**: [docs/design-tokens.json](../../../docs/design-tokens.json)

---

## 1. Identity Pillar — Stylized Realism («واقع‌گرایی استیلیزه»)

- **Emotional Core**: Restoring real, lived-in rooms and uncovering quiet
  personal memories tucked inside them. Never sterile pastel dollhouse plastic,
  never uncanny photorealism, **never copy *Hozy* assets or layouts**.
- **Believable Human Proportions**: `1 unit = 1 m` (desk `0.75 m`, chair seat
  `0.44 m`, wall `2.8 m`), with subtle `+10–15%` silhouette thickening on small
  knobs, handles, leaves, and book spines so details read crisply on a `360×800`
  phone screen.
- **Soft Tactile Edges Everywhere**:
  - **3D**: `4–12 mm` wood chamfers, `15–30 mm` upholstery roll, hand-thrown
    ceramic lips — zero razor `90°` CG boxes.
  - **UI**: Warm beveled walnut rails, stitched/dot-grid cotton paper sheets,
    angled translucent masking tape, hand-inked rubber stamps, crimson wax
    seals — zero generic SaaS cards, zero sterile cool gray (`slate-*`/`gray-*`),
    zero pure black `#000000` shadows.

---

## 2. Unified 3D ↔ UI Color & Material Bridge

The 3D 6-Family Material Kit and the UI Renovation Notebook share the **exact
same warm earthy palette**:

| Visual Role | 3D World Material Family | UI Renovation Notebook Counterpart (`docs/design-tokens.json`) |
| --- | --- | --- |
| **Warm Timber Anchor** | Honey Oak `#B9824D`, Walnut `#7A5132`, Aged Pine `#8C6A4A` | Carved Walnut HUD Rails (`--nb-walnut-deep #342217` → `--nb-walnut-light #644530`) |
| **Tactile Hardware & Active Focus** | Brushed Antique Brass `#C9A449` (`rough 0.26–0.48`) | Brass Inlays, Active Tool Slot & Primary Highlight (`--nb-brass #d9a84e`, `--nb-brass-soft #f0cf89`) |
| **Lived-In Paper & Canvas** | Deckle Paper `#F6F0E4`, Kraft `#C29768`, Oat Linen `#EFE7DA` | Sketchbook Sheets & Polaroid Cards (`--nb-paper #f6efe2`, `--nb-paper-warm #efe4d0`, `--nb-kraft #cfa97c`) |
| **Warm Ink & Shadows** | Warm Espresso AO Crevices (never neutral gray) | Ink Text (`--nb-ink #2c1f16`, `--nb-ink-muted #675240`) & Warm Espresso Scrims (`rgba(28, 18, 11, ...)`) |
| **Story & Completion Accents** | Terracotta `#C47555`, Deep Monstera `#3F6B43` | Crimson-Terracotta Wax Seal (`--nb-terracotta #a94732`), Sage Restored Stamp (`--nb-sage #3f6647`) |

---

## 3. 3D Object & Lighting Standards

### Per Placed 3D Object
1. **Unique Silhouette**: Instantly recognizable as a dark cutout at `360×800`
   game camera distance.
2. **One Subtle Wear Mark**: Rubbed front edge, teacup ring, mineral rim salt,
   thumb patina on a brass switch, scuffed kickplate.
3. **At Least One Story Detail**: Postcard peeking from ajar drawer, draped
   knit throw, crimson ribbon bookmark, leaning vinyl sleeve, coiled cloth cord.
4. **Tier Discipline**:
   - **Hero** (`5k–15k` tris): Inspectable close-up in Hero Inspect Mode.
   - **Secondary** (`1k–4k` tris): Supporting furniture, frames, medium decor.
   - **Filler** (`<= 1k` tris, `InstancedMesh`): Trash, books, leaves, bulbs.
5. **Anti-Repetition Law**: Never place identical adjacent books, leaves,
   planks, or bricks — vary scale, tilt, and hue deterministically.

### Lighting & 3-Mood Harmony
- **Physical Emitter Rule**: Every visible beam, light shaft, or wall glow MUST
  align geometrically with a real window, skylight, lamp shade, or candle.
- **Grounded Grounding Rule**: Every floor and tabletop prop carries baked AO +
  a soft warm contact shadow so nothing floats — especially in bright Morning.
- **Three Distinct Moods** (baked `512×512` shell lightmaps + `<= 3` live lights):
  - **Morning (`morning`)**: Crisp skylight `#F6FAFF`, warm oak bounce `#DFBC96`,
    high-mid sun `#FFF4DC`, grounded warm shadows (never washed out).
  - **Golden Hour (`golden_hour`)**: Low-angle `~22°` honey-amber sunbeams
    `#FFA94D`, drifting dust motes, apricot-rose backdrop (`#F8CB92 → #77443B`).
  - **Rainy Night (`rainy_night`)**: Deep cool twilight indigo backdrop
    (`#283859 → #0D1323`) contrasting dramatically against warm `2600K` glowing
    lamps, candles, and fairy bulbs.

---

## 4. Mobile UI & Screen Composition Rules (`360×800` & `800×360`)

1. **Diorama Is the Hero (`~58–60%` Clear Viewport)**:
   - Top HUD MUST stay a single slim carved walnut rail (zero stacked double
     toolbars eating vertical height).
   - Bottom tool tray lives squarely in the **Thumb Zone** (`pb-[max(0.5rem,env(safe-area-inset-bottom))]`).
2. **Strict Touch Ergonomics**:
   - Minimum `48×48 CSS px` (`h-12` / `min-h-12 min-w-12`) on every interactive
     button, tab, swatch, and close control.
   - Safe-area inset padding on all 4 edges for Android cutouts & gesture bars.
3. **Cross-Mood Legibility Over Busy 3D**:
   - HUD controls sit inside opaque or high-opacity carved walnut / cotton paper
     surfaces with warm espresso drop shadows so buttons stay WCAG AA readable
     over both sunlit Morning floors and deep Rainy Night indigo.
   - Keep `backdrop-blur` light (`<= 4px`) so mid/low-end Android WebViews stay
     at 60/30 FPS.
4. **Bilingual English (LTR) + Persian `fa` (RTL) Equality**:
   - Offline bundled **`Vazirmatn`** handles crisp Persian RTL & Latin UI; pair
     with warm serif headings.
   - Always use logical CSS properties (`start`/`end`, `ps-`/`pe-`, `ms-`/`me-`)
     instead of hardcoded `left`/`right`, and format numbers/percentages via
     `formatNumber()` / `formatPercent()`.
5. **Mandatory Design Token Contract**:
   - Before modifying or designing any UI screen, load
     **`moodboard-to-design-tokens`** and lock values in `docs/design-tokens.json`.
   - After editing UI, run **`ui-moodboard-visual-audit`** to compare live
     `360×800` screenshots against `docs/ui-concepts/*.jpg`.

---

## 5. Honest Review & Anti-Self-Approval Rule

- Always inspect visuals at **game camera distance (`360×800` portrait)** first,
  then close-up (`Hero Inspect` / macro render) second, across **all three
  lighting moods** (`morning`, `golden_hour`, `rainy_night`).
- Explicitly report what still looks weak, flat, boxy, clipped, or off-moodboard.
  **Never self-approve** weak silhouettes or generic web UI — fix or escalate
  honestly to the user.
