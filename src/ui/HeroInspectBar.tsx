import type { CatalogItem } from '../core';
import { useGameStore } from '../store/useGameStore';
import {
  getLocalizedHeroStory,
  getLocalizedItemName,
  getMoodLabel,
  getUiCopy,
} from './i18n';
import { ALL_MOOD_IDS, MOOD_ICONS } from './NotebookIcons';
import { PerfHudOverlay } from './PerfHudOverlay';

/**
 * Hybrid Walnut + Cream Paper Close-Up Hero Inspect overlay floating cleanly
 * over the single live WebGL canvas during 360° touch-drag inspection.
 */
export function HeroInspectBar({ item }: { readonly item: CatalogItem }) {
  const activeMood = useGameStore((s) => s.session.activeMood);
  const locale = useGameStore((s) => s.locale);
  const inspectAutoSpin = useGameStore((s) => s.inspectAutoSpin);
  const setMood = useGameStore((s) => s.setMood);
  const toggleInspectAutoSpin = useGameStore((s) => s.toggleInspectAutoSpin);
  const closeInspectMode = useGameStore((s) => s.closeInspectMode);

  const copy = getUiCopy(locale);
  const isHero = item.visual.modelUrl !== undefined;
  const itemName = getLocalizedItemName(item, locale);
  const storyNote = getLocalizedHeroStory(item.id, locale);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between pt-[max(0.625rem,env(safe-area-inset-top))] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Top Walnut Rail: Inspect badge + 3-Mood brass switcher */}
      <div className="flex flex-col items-start gap-1">
        <div className="flex w-full items-center justify-between gap-2">
          <div className="nb-wood-rail nb-anim-pop pointer-events-auto inline-flex min-h-12 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[var(--nb-brass-soft)]">
            <span aria-hidden="true">✦</span>
            <span>
              {isHero ? copy.inspectHeroBadge : copy.inspectCloseupBadge}
            </span>
          </div>

          <div
            role="group"
            aria-label={copy.moodGroupLabel}
            className="nb-wood-rail nb-anim-pop pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1 text-[var(--nb-ink-on-wood)]"
          >
            {ALL_MOOD_IDS.map((moodId) => {
              const active = activeMood === moodId;
              const moodLabel = getMoodLabel(moodId, locale);
              return (
                <button
                  key={moodId}
                  type="button"
                  onClick={() => setMood(moodId)}
                  aria-pressed={active}
                  aria-label={copy.moodCycleLabel(moodLabel)}
                  title={moodLabel}
                  className={`nb-tactile flex h-12 min-w-12 items-center justify-center rounded-xl border px-2 text-xs font-semibold ${
                    active
                      ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                      : 'border-transparent text-[var(--nb-ink-on-wood-soft)] hover:bg-[var(--nb-wood-btn-hover)]'
                  }`}
                >
                  {MOOD_ICONS[moodId]}
                </button>
              );
            })}
          </div>
        </div>
        <PerfHudOverlay />
      </div>

      {/* Bottom Taped Cream Sketchbook Craft Card */}
      <div className="nb-paper-sheet nb-anim-sheet-up pointer-events-auto relative mx-auto flex w-full max-w-md flex-col gap-2.5 rounded-3xl p-4 pt-5">
        <div
          aria-hidden="true"
          className="nb-washi-tape pointer-events-none absolute -top-2 inset-x-0 mx-auto h-3.5 w-20 -rotate-2 rounded-[2px]"
        />

        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-wide text-[var(--nb-ink)]">
              {itemName}
            </h2>
            <span className="rounded-full border border-[var(--nb-paper-border)] bg-[var(--nb-paper-pill)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--nb-ink-heading)]">
              {copy.inspectGestureHint}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--nb-ink-secondary)]">
            {storyNote}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={toggleInspectAutoSpin}
            aria-pressed={inspectAutoSpin}
            className={`nb-tactile flex min-h-12 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold ${
              inspectAutoSpin
                ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-brass-soft)]'
                : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover)]'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            <span>
              {inspectAutoSpin ? copy.inspectSpinning : copy.inspectAutoSpin}
            </span>
          </button>

          <button
            type="button"
            onClick={closeInspectMode}
            className="nb-brass-btn nb-tactile flex min-h-12 items-center rounded-xl px-4 text-xs font-bold"
          >
            {copy.inspectBackToRoom}
          </button>
        </div>
      </div>
    </div>
  );
}
