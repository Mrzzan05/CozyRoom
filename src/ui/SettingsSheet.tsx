import { useCallback, useRef } from 'react';
import type { LocaleCode, QualityTier, TextScale } from '../platform';
import { useGameStore } from '../store/useGameStore';
import {
  formatPercent,
  getQualityLabel,
  getTextScaleLabel,
  getUiCopy,
} from './i18n';
import { GearIcon } from './NotebookIcons';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Tactile cream cotton-paper Renovation Notebook Settings sheet covering
 * Language (EN / FA RTL), Text Scaling, Graphics Tiers, 3-bus Audio Mixer,
 * Haptics, Reduced Motion, Perf HUD, Onboarding Replay, and Room Reset.
 */
export function SettingsSheet() {
  const isOpen = useGameStore((s) => s.isSettingsOpen);
  const locale = useGameStore((s) => s.locale);
  const textScale = useGameStore((s) => s.textScale);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const audioMix = useGameStore((s) => s.audioMix);
  const hapticsEnabled = useGameStore((s) => s.hapticsEnabled);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const showPerfHud = useGameStore((s) => s.showPerfHud);

  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setLocale = useGameStore((s) => s.setLocale);
  const setTextScale = useGameStore((s) => s.setTextScale);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const setAudioMixVolume = useGameStore((s) => s.setAudioMixVolume);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const toggleHapticsEnabled = useGameStore((s) => s.toggleHapticsEnabled);
  const toggleReducedMotion = useGameStore((s) => s.toggleReducedMotion);
  const togglePerfHud = useGameStore((s) => s.togglePerfHud);
  const recenterCamera = useGameStore((s) => s.recenterCamera);
  const resetOnboarding = useGameStore((s) => s.resetOnboarding);
  const setResetConfirmOpen = useGameStore((s) => s.setResetConfirmOpen);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeSheet = useCallback(() => {
    setSettingsOpen(false);
  }, [setSettingsOpen]);

  useDialogAccessibility(isOpen, dialogRef, closeSheet);

  if (!isOpen) {
    return null;
  }

  const copy = getUiCopy(locale);

  return (
    <div
      onClick={closeSheet}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-40 flex items-end justify-center bg-[var(--nb-scrim-modal)] pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notebook-settings-title"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-sheet-up flex max-h-[84dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl"
      >
        {/* Warm kraft header bar */}
        <div className="nb-kraft-strip flex shrink-0 items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--nb-walnut-dark)] text-[var(--nb-brass-soft)]"
            >
              <GearIcon className="h-4 w-4" />
            </span>
            <h2
              id="notebook-settings-title"
              className="text-sm font-bold tracking-wide text-[var(--nb-ink)]"
            >
              {copy.settingsTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={closeSheet}
            aria-label={copy.close}
            className="nb-tactile flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover-strong)]"
          >
            ✕
          </button>
        </div>

        <div className="no-scrollbar flex flex-col gap-3 overflow-x-hidden overflow-y-auto touch-pan-y p-4">
          {/* Language Toggle: English / فارسی */}
          <section className="nb-paper-card rounded-2xl p-3">
            <div className="mb-2 text-xs font-bold text-[var(--nb-ink-heading)]">
              {copy.settingsLanguage}
            </div>
            <div
              role="group"
              aria-label={copy.settingsLanguage}
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  ['en', copy.languageEnglish],
                  ['fa', copy.languagePersian],
                ] as readonly (readonly [LocaleCode, string])[]
              ).map(([code, label]) => {
                const active = locale === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLocale(code)}
                    aria-pressed={active}
                    className={`nb-tactile min-h-12 rounded-xl border text-xs font-bold ${
                      active
                        ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-ink-on-wood)] shadow-sm'
                        : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Accessible Text Size: 100% / 115% / 130% */}
          <section className="nb-paper-card rounded-2xl p-3">
            <div className="mb-2 text-xs font-bold text-[var(--nb-ink-heading)]">
              {copy.settingsTextSize}
            </div>
            <div
              role="group"
              aria-label={copy.settingsTextSize}
              className="grid grid-cols-3 gap-1.5"
            >
              {(['normal', 'large', 'xlarge'] as readonly TextScale[]).map(
                (scale) => {
                  const active = textScale === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => setTextScale(scale)}
                      aria-pressed={active}
                      className={`nb-tactile min-h-12 rounded-xl border text-xs font-bold ${
                        active
                          ? 'border-[var(--nb-ink-copper)] bg-[var(--nb-terracotta)] text-[var(--nb-ink-on-seal)]'
                          : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover)]'
                      }`}
                    >
                      {getTextScaleLabel(scale, locale)}
                    </button>
                  );
                },
              )}
            </div>
          </section>

          {/* 3-Bus Audio Mixer */}
          <section className="nb-paper-card rounded-2xl p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--nb-ink-heading)]">
                {copy.settingsAudio}
              </span>
              <button
                type="button"
                onClick={toggleAudioMuted}
                aria-pressed={!audioMuted}
                className={`nb-tactile min-h-12 rounded-xl border px-3.5 text-xs font-bold ${
                  audioMuted
                    ? 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-recessed)] text-[var(--nb-ink-muted)]'
                    : 'border-[var(--nb-sage-border)] bg-[var(--nb-sage-soft)] text-[var(--nb-sage-ink)]'
                }`}
              >
                {copy.settingsMasterAudio}:{' '}
                {audioMuted ? copy.settingsMuted : copy.settingsOn}
              </button>
            </div>

            <div
              className={`mt-2 space-y-2 ${audioMuted ? 'opacity-50' : ''}`}
            >
              {(
                [
                  ['musicVolume', copy.settingsMusic],
                  ['sfxVolume', copy.settingsSfx],
                  ['ambienceVolume', copy.settingsAmbience],
                ] as const
              ).map(([key, label]) => {
                const pct = Math.round(audioMix[key] * 100);
                return (
                  <label
                    key={key}
                    className="flex min-w-0 items-center justify-between gap-2 text-xs text-[var(--nb-ink)]"
                  >
                    <span className="w-16 shrink-0 font-semibold">{label}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={pct}
                      aria-label={label}
                      onChange={(e) =>
                        setAudioMixVolume(
                          key,
                          Number(e.currentTarget.value) / 100,
                        )
                      }
                      className="nb-range-slider h-8 min-w-0 flex-1 cursor-pointer"
                    />
                    <span className="w-9 shrink-0 text-end text-xs font-bold tabular-nums text-[var(--nb-ink-heading)]">
                      {formatPercent(pct, locale)}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Graphics Quality Tiers: Low / Med / High */}
          <section className="nb-paper-card rounded-2xl p-3">
            <div className="mb-2 text-xs font-bold text-[var(--nb-ink-heading)]">
              {copy.settingsQuality}
            </div>
            <div
              role="group"
              aria-label={copy.settingsQuality}
              className="grid grid-cols-3 gap-1.5"
            >
              {(['low', 'medium', 'high'] as readonly QualityTier[]).map(
                (tier) => {
                  const active = qualityTier === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setQualityTier(tier)}
                      aria-pressed={active}
                      className={`nb-tactile min-h-12 rounded-xl border text-xs font-bold ${
                        active
                          ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-brass-soft)]'
                          : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover)]'
                      }`}
                    >
                      {getQualityLabel(tier, locale)}
                    </button>
                  );
                },
              )}
            </div>
          </section>

          {/* Tactile Toggles & Utilities */}
          <section className="nb-paper-card divide-y divide-[var(--nb-paper-border-subtle)] rounded-2xl px-2 py-1">
            <button
              type="button"
              onClick={toggleHapticsEnabled}
              aria-pressed={hapticsEnabled}
              className="nb-tactile flex min-h-12 w-full items-center justify-between px-2 text-xs font-semibold text-[var(--nb-ink)]"
            >
              <span>{copy.settingsHaptics}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  hapticsEnabled
                    ? 'bg-[var(--nb-sage-soft)] text-[var(--nb-sage-ink)]'
                    : 'bg-[var(--nb-ink-hover)] text-[var(--nb-ink-muted)]'
                }`}
              >
                {hapticsEnabled ? copy.settingsOn : copy.settingsOff}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleReducedMotion}
              aria-pressed={reducedMotion}
              className="nb-tactile flex min-h-12 w-full items-center justify-between px-2 text-xs font-semibold text-[var(--nb-ink)]"
            >
              <span>{copy.settingsReducedMotion}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  reducedMotion
                    ? 'bg-[var(--nb-terracotta-soft)] text-[var(--nb-terracotta-ink)]'
                    : 'bg-[var(--nb-ink-hover)] text-[var(--nb-ink-muted)]'
                }`}
              >
                {reducedMotion ? copy.settingsOn : copy.settingsOff}
              </span>
            </button>

            <button
              type="button"
              onClick={togglePerfHud}
              aria-pressed={showPerfHud}
              className="nb-tactile flex min-h-12 w-full items-center justify-between px-2 text-xs font-semibold text-[var(--nb-ink)]"
            >
              <span>{copy.settingsPerfHud}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  showPerfHud
                    ? 'bg-[var(--nb-sage-soft)] text-[var(--nb-sage-ink)]'
                    : 'bg-[var(--nb-ink-hover)] text-[var(--nb-ink-muted)]'
                }`}
              >
                {showPerfHud ? copy.settingsOn : copy.settingsOff}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                recenterCamera();
                setSettingsOpen(false);
              }}
              className="nb-tactile flex min-h-12 w-full items-center justify-between px-2 text-xs font-semibold text-[var(--nb-ink)]"
            >
              <span>{copy.settingsRecenterCamera}</span>
              <span
                aria-hidden="true"
                className="text-base text-[var(--nb-ink-warm-accent)]"
              >
                ⌖
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetOnboarding();
                setSettingsOpen(false);
              }}
              className="nb-tactile flex min-h-12 w-full items-center justify-between px-2 text-xs font-semibold text-[var(--nb-ink)]"
            >
              <span>{copy.settingsReplayGuide}</span>
              <span
                aria-hidden="true"
                className="text-sm text-[var(--nb-ink-warm-accent)]"
              >
                ✦
              </span>
            </button>
          </section>

          {/* Danger Zone: Reset Current Room */}
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            className="nb-tactile flex min-h-12 w-full items-center justify-between rounded-2xl border border-[var(--nb-terracotta-border)] bg-[var(--nb-terracotta-soft)] px-4 text-xs font-bold text-[var(--nb-terracotta-ink)] hover:bg-[var(--nb-terracotta-soft-hover)]"
          >
            <span>{copy.settingsResetRoom}</span>
            <span aria-hidden="true">↺</span>
          </button>
        </div>
      </div>
    </div>
  );
}
