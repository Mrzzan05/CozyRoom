# Cozy Room — 7-Point UI Moodboard Audit Checklist

Compare captured screenshots directly against `docs/ui-concepts/concept_a_field_sketchbook.jpg`
and `docs/ui-concepts/concept_b_walnut_clipboard.jpg`. Report each row honestly
as `PASS` or `FAIL (exact element + fix)`.

| # | Axis | Pass Standard | Automatic Reject Signals |
| :---: | --- | --- | --- |
| **1** | **Moodboard Material Fidelity** | Surfaces visibly read as warm carved walnut wood, antique brass inlays, cotton sketchbook paper, kraft backing, masking tape, and pressed wax seals. | Flat white rounded boxes, cool slate/gray chrome, generic SaaS button pills, sterile black modal backdrops, or unstyled HTML sliders/inputs. |
| **2** | **Diorama Breathing Room** | On `360×800`, the 3D room commands `~58%` of unobstructed vertical space between the single top rail and bottom tool tray. | Double-stacked header bars, oversized floating tips blocking furniture, or drawers that cover > 75% of screen height without scroll. |
| **3** | **Mobile Touch Targets & Thumb Zone** | Every clickable button, swatch, tab, and close icon measures `>= 48×48 CSS px` with comfortable spacing and `env(safe-area-inset-*)` padding. | Tiny `24–36px` icon buttons, crowded hit targets that mis-tap on a thumb, or content touching top notch / bottom Android gesture bar. |
| **4** | **Cross-Mood Contrast** | Text, badges, and progress grooves stay crisp (`>= 4.5:1` body, `>= 3:1` UI icons) over BOTH sunlit `morning` and dark indigo `rainy_night`. | Floating text directly over busy 3D wood without a paper/walnut container or warm scrim; washed-out brass text on light cream paper. |
| **5** | **Icon & Visual Consistency** | All icons come from `src/ui/NotebookIcons.tsx` (hand-inked weight & rounded caps); real Cycles WebP thumbnails load cleanly on Polaroid cards. | Mixed emoji + icon styles, broken thumbnail icons, harsh pure-white unframed cutouts, or inconsistent border radii on sibling cards. |
| **6** | **Bilingual EN (LTR) + Persian FA (RTL)** | Switching to `fa` renders `Vazirmatn` cleanly, uses Persian digits, mirrors horizontal rails/tabs/badges via logical `start`/`end`, with zero clipped labels. | Clipped Persian button titles at `360px` width, overlapping badges, LTR-only `left`/`right` tape/badge offsets breaking RTL symmetry, or fallback Arial/Tahoma font. |
| **7** | **Token & Runtime Hygiene** | `npm run check:ui-tokens -- --strict --file ...` passes (`0` findings), `0` console errors, `0` 404 font/thumbnail requests, blur `<= 4px`. | Console warnings/errors, missing `.woff2`/`.webp` assets, or hardcoded `#hex` / `backdrop-blur-xl` regressions. |
