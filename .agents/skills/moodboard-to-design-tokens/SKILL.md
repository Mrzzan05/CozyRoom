---
name: moodboard-to-design-tokens
description: >-
  Mandatory contract bridging visual Mood Boards / UI Concept Boards to locked
  numeric tokens (`docs/design-tokens.json`) and CSS custom properties
  (`src/index.css`) before writing any UI component code in `src/ui/`. Use
  whenever designing a new UI screen, updating themes, or refactoring UI styles.
---

# Moodboard → Design Tokens Bridge (Quality Gate)

Generic AI-looking UI happens when an agent goes directly from a concept image
to inline Tailwind hex classes (`bg-[#...]`, `text-slate-600`, `bg-black/50`).
In Cozy Room, **every visual decision MUST pass through `docs/design-tokens.json`
before touching any `.tsx` file**.

---

## Mandatory 5-Step Procedure

### Step 1 — Inspect the Mood Board & Existing Tokens
1. View the relevant UI concept plate(s) via `read_file`:
   - `docs/ui-concepts/concept_a_field_sketchbook.jpg`
   - `docs/ui-concepts/concept_b_walnut_clipboard.jpg`
2. Read [docs/design-tokens.json](../../../docs/design-tokens.json) and
   [src/index.css](../../../src/index.css).
3. See [references/token-schema.md](./references/token-schema.md) for how each
   token section maps to CSS custom properties and Tailwind v4 arbitrary vars.

### Step 2 — Lock Any New Visual Values in `docs/design-tokens.json` First
Before writing a single line of `.tsx`:
- Add or refine palette colors (wood, brass, paper, ink, accents, warm scrims —
  **never** `#000000` or cool neutral grays).
- Lock typography roles (`Vazirmatn` offline WOFF2 + serif display fallback).
- Lock surface materials (wood rail bevels, cotton paper sheen, kraft strip,
  washi tape, crimson wax seal, rubber stamp, optional lightweight SVG paper
  grain `<= 5%` opacity).
- Lock mobile constraints: `touchTargetMinPx: 48`, `maxBackdropBlurPx: 4`,
  `springSettle` easing + `.nb-reduced-motion` compliance.

### Step 3 — Sync CSS Variables & Surface Primitives in `src/index.css`
Translate every token from `docs/design-tokens.json` into:
- `:root { --nb-...: ...; }` custom properties, AND
- Reusable `.nb-*` surface classes (`.nb-wood-rail`, `.nb-paper-sheet`,
  `.nb-paper-card`, `.nb-kraft-strip`, `.nb-washi-tape`, `.nb-wax-seal`,
  `.nb-brass-btn`, `.nb-rubber-stamp`).

Keep tactile material depth (warm wood bevel highlights, recessed brass slots,
paper dot-grid, dashed tape borders, pressed wax seals) inside `src/index.css`
so components stay semantic and clean.

### Step 4 — Author `src/ui/` Using ONLY Semantic Tokens & `.nb-*` Primitives
- **Allowed**:
  - `.nb-*` surface classes (`nb-wood-rail`, `nb-paper-sheet`, `nb-paper-card`, etc.)
  - CSS variables (`text-[var(--nb-ink)]`, `bg-[var(--nb-paper-warm)]`, `border-[var(--nb-paper-edge)]`)
  - Warm transparent tints derived via `color-mix(in srgb, var(--nb-walnut-deep) 56%, transparent)` or dedicated scrim tokens
- **Forbidden (Quality Gate Failures)**:
  - Raw hex literals (`#2c1f16`, `#f0cf89`, etc.) inside new/edited `src/ui/*.tsx`
  - Pure black (`#000`, `bg-black`, `text-black`, `rgba(0, 0, 0, ...)`)
  - Default web/SaaS Tailwind palettes (`slate-*`, `gray-*`, `zinc-*`, `blue-*`, `indigo-*`, `purple-*`)
  - Heavy WebView blurs (`backdrop-blur-lg`, `backdrop-blur-xl`, `backdrop-blur-2xl`, `backdrop-blur-3xl`)
  - Undersized touch controls (`< 48px` height/width on interactive `<button>` elements)

### Step 5 — Run the Automated Token Gate Before Finishing
Run the token checker against every UI file you created or modified:

```powershell
# Strict gate on edited files (MUST exit 0)
npm run check:ui-tokens -- --strict --file src/ui/MyComponent.tsx

# Full-repo drift report (shows remaining legacy hex debt across src/ui/)
npm run check:ui-tokens
```

After passing `check:ui-tokens`, proceed directly to
**`ui-moodboard-visual-audit`** to visually verify screenshots at `360×800`
(EN + FA RTL) against the concept plates.
