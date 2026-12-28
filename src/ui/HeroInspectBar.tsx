import type { ReactNode } from 'react';
import type { CatalogItem, LightingMood } from '../core';
import { useGameStore } from '../store/useGameStore';
import { PerfHudOverlay } from './PerfHudOverlay';

const HERO_CRAFT_NOTES: Readonly<Record<string, string>> = {
  desk_oak:
    'Warm honey-oak writing desk with rubbed front patina, subtle ink drop, and a postcard peeking from the ajar drawer.',
  armchair_mustard:
    'Contoured mustard slub-wool cushions, stitched seam piping, walnut legs with brass caps, and a folded knit throw.',
  lamp_desk_warm:
    'Articulated brushed antique brass arm, fluted vented shade, thumb-worn toggle switch, and braided terracotta cord.',
  plant_monstera:
    'Sculpted fenestrated Monstera leaves, weathered Tuscan clay pot with mineral salt rim, bamboo stake, and unfurling shoot.',
  vinyl_player_retro:
    'Mitered walnut plinth, chrome S-tonearm, smoked-acrylic dust cover, spinning 33⅓ RPM platter, and "ATTIC SUNSET" sleeve.',
  teapot_ceramic_set:
    'Hand-thrown speckled stoneware teapot and matching teacups resting on a warm oiled oak serving tray.',
};

interface MoodOption {
  readonly id: LightingMood;
  readonly label: string;
  readonly icon: ReactNode;
}

const INSPECT_MOODS: readonly MoodOption[] = [
  {
    id: 'morning',
    label: 'Morning',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="m4.93 4.93 1.41 1.41" />
        <path d="m17.66 17.66 1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
      </svg>
    ),
  },
  {
    id: 'golden_hour',
    label: 'Golden',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M12 10V4" />
        <path d="M2 18h20" />
        <path d="M16 18a4 4 0 0 0-8 0" />
      </svg>
    ),
  },
  {
    id: 'rainy_night',
    label: 'Night',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    ),
  },
];

/**
 * Clean 360x800 portrait-safe Close-Up Hero Inspect overlay floating over the
 * single live WebGL canvas while OrbitControls focuses 360° around the object.
 */
export function HeroInspectBar({ item }: { readonly item: CatalogItem }) {
  const activeMood = useGameStore((s) => s.session.activeMood);
  const inspectAutoSpin = useGameStore((s) => s.inspectAutoSpin);
  const setMood = useGameStore((s) => s.setMood);
  const toggleInspectAutoSpin = useGameStore((s) => s.toggleInspectAutoSpin);
  const closeInspectMode = useGameStore((s) => s.closeInspectMode);

  const isHero = item.visual.modelUrl !== undefined;
  const storyNote =
    HERO_CRAFT_NOTES[item.id] ??
    'Drag with one finger to rotate 360° or pinch to inspect the details up close.';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between pt-[max(0.625rem,env(safe-area-inset-top))] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Top Bar: Mood switcher + optional Perf HUD */}
      <div className="flex flex-col items-end gap-1">
        <div className="flex w-full items-start justify-between gap-2">
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-2xl border border-amber-300/35 bg-stone-950/75 px-3 py-2 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md">
            <span aria-hidden="true">✦</span>
            <span>{isHero ? 'Hero Inspect' : 'Close-Up Inspect'}</span>
          </div>

          <div
            role="group"
            aria-label="Inspect lighting mood"
            className="pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-white/15 bg-stone-950/70 p-1 text-stone-100 shadow-lg backdrop-blur-md"
          >
            {INSPECT_MOODS.map((mood) => {
              const isActive = activeMood === mood.id;
              return (
                <button
                  key={mood.id}
                  type="button"
                  onClick={() => setMood(mood.id)}
                  aria-pressed={isActive}
                  aria-label={`${mood.label} lighting`}
                  title={`${mood.label} lighting`}
                  className={`flex h-12 min-w-12 items-center justify-center rounded-xl border px-2 text-xs font-medium transition active:scale-95 ${
                    isActive
                      ? 'border-amber-300/60 bg-amber-400/25 text-amber-100'
                      : 'border-transparent text-stone-200 hover:bg-white/10'
                  }`}
                >
                  {mood.icon}
                </button>
              );
            })}
          </div>
        </div>
        <PerfHudOverlay />
      </div>

      {/* Bottom Craft Card & 360° Controls */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-md flex-col gap-2 rounded-3xl border border-white/15 bg-stone-950/80 p-3.5 text-stone-100 shadow-2xl shadow-black/45 backdrop-blur-xl">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-amber-100">
              {item.name}
            </h2>
            <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-stone-200">
              Drag 360° · Pinch Zoom
            </span>
          </div>
          <p className="text-xs leading-relaxed text-stone-200">{storyNote}</p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={toggleInspectAutoSpin}
            aria-pressed={inspectAutoSpin}
            className={`flex min-h-12 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition active:scale-95 ${
              inspectAutoSpin
                ? 'border-amber-300/60 bg-amber-400/25 text-amber-100'
                : 'border-white/15 bg-white/10 text-stone-100 hover:bg-white/20'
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
            <span>{inspectAutoSpin ? 'Spinning' : 'Auto-Spin'}</span>
          </button>

          <button
            type="button"
            onClick={closeInspectMode}
            className="flex min-h-12 items-center rounded-xl border border-amber-300/50 bg-amber-400/25 px-4 text-xs font-semibold text-amber-100 transition active:scale-95 hover:bg-amber-400/35"
          >
            Back to Room
          </button>
        </div>
      </div>
    </div>
  );
}
