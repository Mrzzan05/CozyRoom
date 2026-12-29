---
name: ui-moodboard-visual-audit
description: >-
  Visual comparison and mobile ergonomics audit for Cozy Room UI screens
  against approved Mood Boards (`docs/ui-concepts/*.jpg`) and design tokens
  (`docs/design-tokens.json`). Use after creating or modifying any component in
  `src/ui/` or `src/index.css` to capture real Android-sized screenshots (EN LTR
  and Persian FA RTL across lighting moods) and fix drift before completion.
---

# Cozy Room — UI vs Moodboard Visual Audit

Never judge game UI from TSX code alone. Every visual change in `src/ui/` or
`src/index.css` MUST be verified visually at real Android phone dimensions
side-by-side against the project's UI Concept Boards.

---

## Mandatory Audit Matrix

Capture screenshots on the live Vite app (`npm run dev`) using either Chrome
DevTools MCP (`browser-testing-with-devtools`) or Antigravity's `browser`
subagent across this matrix:

| Pass | Viewport | Locale / Dir | Moods to Check | What It Proves |
| :---: | :---: | :---: | --- | --- |
| **1. Core HUD Portrait (EN)** | `360×800` | `en` (`ltr`) | `morning`, `golden_hour`, `rainy_night` | Single slim walnut rail, `~58–60%` unobstructed diorama, cross-mood legibility |
| **2. Core HUD Portrait (FA RTL)** | `360×800` | `fa` (`rtl`) | `golden_hour` | `Vazirmatn` crisp rendering, zero clipped Persian glyphs, logical `start`/`end` mirroring, Persian numerals |
| **3. Active Edited Screen / Modal** | `360×800` | `en` & `fa` | Active mood | Splash / Neighborhood / Decor Drawer / Checklist / Settings / Celebration folio layout |
| **4. Landscape Sanity** | `800×360` | `en` | `golden_hour` | No overlap between top rail, bottom tool tray, or dialogs on short-height landscape phones |

---

## Step-by-Step Audit Procedure

### Step 1 — Run the Automated Token Gate First
Before opening a browser, confirm zero token drift in every file you touched:

```powershell
npm run check:ui-tokens -- --strict --file src/ui/<EditedFile>.tsx
npm run typecheck
npm run build
```

Fix any hardcoded hexes, pure black shadows, generic Tailwind palettes, or
heavy blurs immediately.

### Step 2 — Load the Reference Concept Boards
Read the approved UI reference plates so they are directly in visual context
for side-by-side comparison:
- `docs/ui-concepts/concept_a_field_sketchbook.jpg`
- `docs/ui-concepts/concept_b_walnut_clipboard.jpg`

### Step 3 — Capture Live Browser Screenshots & Console Logs
Start the local Vite dev server (remembering Windows sandbox networking rules
if probing locally, or delegate live UI interaction/screenshots to the
`browser` subagent / Chrome DevTools MCP) and capture:
- Full screenshots for the audit matrix above
- Zero uncaught console errors or failed font/thumbnail network requests (`public/fonts/Vazirmatn-*.woff2`, `public/textures/thumbnails/*.webp`)

### Step 4 — Score Honestly Against the 7-Point Checklist
Review every screenshot directly against
[references/audit-checklist.md](./references/audit-checklist.md):

1. **Moodboard Material Fidelity** (carved walnut + antique brass + cotton paper + washi tape + crimson wax seal — rejects "generic Tailwind web app" feel)
2. **Diorama Breathing Room** (`>= 55%` clear central viewport; no double-stacked top bars)
3. **Touch Ergonomics** (every tap target `>= 48×48 CSS px`; thumb-zone alignment; safe-area insets respected)
4. **Cross-Mood Contrast** (WCAG AA legibility over both bright Morning and dark Rainy Night 3D canvas)
5. **Icon & Stroke Consistency** (all icons from `src/ui/NotebookIcons.tsx`, harmonious warm color & stroke weight)
6. **Persian RTL (`fa`) & English LTR (`en`) Craft** (zero text truncation/overflow, no unflipped arrows or broken tape/badge alignment)
7. **Motion & Performance Safety** (light blur `<= 4px`, `.nb-reduced-motion` works cleanly, zero layout shift)

### Step 5 — Fix & Re-Capture Before Reporting
- If any check fails, list the concrete visual flaw, fix the CSS/TSX (keeping
  `docs/design-tokens.json` & `src/index.css` as single source of truth), and
  re-capture the affected viewport to confirm the fix.
- Remember `android-device-qa`: a desktop browser run validates layout and
  tokens, **not** real Android WebView FPS/thermals — clearly mark real-device
  checks as `NOT TESTED` until verified on hardware.
