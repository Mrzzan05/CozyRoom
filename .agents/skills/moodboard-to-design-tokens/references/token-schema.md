# Design Token Mapping Guide (`docs/design-tokens.json` → `src/index.css` → `src/ui/`)

## 1. CSS Variable & Tailwind v4 Usage Pattern

Every color in `docs/design-tokens.json` declares a canonical `cssVar` defined
under `:root` in `src/index.css`:

```tsx
// GOOD — locked to design-tokens.json via CSS custom properties & surface classes
<div className="nb-paper-sheet text-[var(--nb-ink)]">
  <h2 className="font-serif text-xl font-bold text-[var(--nb-ink)]">
    {title}
  </h2>
  <p className="text-xs text-[var(--nb-ink-muted)]">
    {subtitle}
  </p>
  <button
    type="button"
    className="nb-brass-btn min-h-12 rounded-xl px-4 text-xs font-bold"
  >
    {cta}
  </button>
</div>

// BAD — fails `npm run check:ui-tokens -- --strict`
<div className="bg-[#f6efe2] text-[#2c1f16] shadow-black/40 backdrop-blur-xl">
  <button className="h-8 bg-blue-600 text-white">Click</button>
</div>
```

## 2. Tactile Surface Craft Without Heavy Assets

To capture the hand-crafted Notebook feel of `concept_a_field_sketchbook.jpg`
and `concept_b_walnut_clipboard.jpg` while keeping APK size and Android GPU
overhead tiny:

- **Warm Shadows Only**: Always use warm espresso RGBA (`rgba(20, 11, 6, ...)` or
  `rgba(28, 17, 10, ...)`), never cold neutral black (`rgba(0, 0, 0, ...)`).
- **Double-Rim Depth**: Combine an `inset 0 1px 0` warm specular highlight with
  a subtle dark bottom inset and soft outer drop shadow so walnut rails and
  brass pills feel physically carved.
- **Paper Texture**: Prefer crisp repeating CSS dot-grid (`.nb-dot-grid`),
  subtle warm corner radial glow, or an inline data-URI SVG `feTurbulence`
  grain overlay at `opacity <= 0.04` (never large PNG paper backgrounds).
- **Washi Tape & Wax Seals**: Keep decorative (`aria-hidden="true"`,
  `pointer-events-none`) so they enrich silhouette without stealing touch hits
  or confusing screen readers.
- **Spring Motion + Reduced Motion**: Use `motion.springSettle` for drawers and
  Polaroid pop-ins, and ensure `.nb-reduced-motion` + `prefers-reduced-motion`
  disable transitions cleanly.
