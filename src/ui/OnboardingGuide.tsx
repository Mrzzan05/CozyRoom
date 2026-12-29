import { useGameStore } from '../store/useGameStore';
import { getNextOnboardingHint } from './hudHelpers';
import { formatNumber, getUiCopy } from './i18n';

/**
 * Diegetic 1-line taped cream sticky-note onboarding cue — zero walls of text.
 * Advances organically as the player unpacks, sweeps, pries, scrubs, and paints;
 * tapping the sticky note immediately selects the matching tool.
 */
export function OnboardingGuide() {
  const onboardingDismissed = useGameStore((s) => s.onboardingDismissed);
  const progress = useGameStore((s) => s.session.progress);
  const activeTool = useGameStore((s) => s.session.activeTool);
  const locale = useGameStore((s) => s.locale);
  const selectTool = useGameStore((s) => s.selectTool);
  const dismissOnboarding = useGameStore((s) => s.dismissOnboarding);

  if (onboardingDismissed || progress.isRoomComplete) {
    return null;
  }

  const hint = getNextOnboardingHint(progress, locale);
  if (!hint) {
    return null;
  }

  const copy = getUiCopy(locale);
  const isToolReady = activeTool === hint.suggestedTool;

  return (
    <div className="nb-paper-card nb-anim-pop pointer-events-auto relative flex w-full max-w-[21.5rem] items-center gap-1 rounded-2xl ps-3 pe-0.5 py-0.5 shadow-md sm:max-w-md">
      {/* Tiny corner washi tape */}
      <div
        aria-hidden="true"
        className="nb-washi-tape pointer-events-none absolute -top-1.5 start-5 h-2.5 w-10 -rotate-3 rounded-[1px]"
      />

      <button
        type="button"
        onClick={() => selectTool(hint.suggestedTool)}
        className="nb-tactile flex min-h-12 min-w-0 flex-1 items-center gap-2 py-1 text-start"
      >
        <span
          className={`shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
            isToolReady
              ? 'bg-[var(--nb-sage)] text-[var(--nb-ink-on-wood)]'
              : 'bg-[var(--nb-terracotta)] text-[var(--nb-ink-on-seal)]'
          }`}
        >
          {formatNumber(hint.stepNumber, locale)}/
          {formatNumber(hint.totalSteps, locale)}
        </span>
        <span className="min-w-0 text-[11px] font-semibold leading-snug text-[var(--nb-ink)]">
          {hint.text}
        </span>
      </button>

      <button
        type="button"
        onClick={dismissOnboarding}
        aria-label={copy.onboardingDismiss}
        className="nb-tactile flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-[var(--nb-ink-muted)] hover:bg-[var(--nb-ink-hover)]"
      >
        ✕
      </button>
    </div>
  );
}
