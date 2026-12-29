import { useEffect, useState } from 'react';
import { PAINT_SWATCHES } from '../content';
import { useGameStore } from '../store/useGameStore';
import { ChecklistPopover } from './ChecklistPopover';
import { CompletionCelebrationModal } from './CompletionCelebrationModal';
import { DecorDrawer } from './DecorDrawer';
import { HeroInspectBar } from './HeroInspectBar';
import { getContextualToolTip } from './hudHelpers';
import {
  formatNumber,
  formatPercent,
  getLocalizedItemName,
  getLocalizedRoomName,
  getLocalizedSwatchName,
  getMoodLabel,
  getToolLabel,
  getUiCopy,
} from './i18n';
import { NeighborhoodScreen } from './NeighborhoodScreen';
import {
  ALL_MOOD_IDS,
  ALL_TOOL_IDS,
  CameraIcon,
  ChecklistIcon,
  DecorBoxIcon,
  EnvelopeIcon,
  GearIcon,
  HomeIcon,
  MOOD_ICONS,
  RedoIcon,
  TOOL_ICONS,
  UndoIcon,
} from './NotebookIcons';
import { OnboardingGuide } from './OnboardingGuide';
import { PerfHudOverlay } from './PerfHudOverlay';
import { PhotoModeOverlay } from './PhotoModeOverlay';
import { ResetConfirmModal } from './ResetConfirmModal';
import { RoomSwitcherModal } from './RoomSwitcherModal';
import { SecretNoteModal } from './SecretNoteModal';
import { SettingsSheet } from './SettingsSheet';
import { SplashScreen } from './SplashScreen';

/**
 * Hybrid Renovation Notebook HUD («دفترچه‌ی بازسازی»):
 * - Top & bottom rails: slim carved honey-walnut wood + antique brass inlays
 *   (zero stacked double bars, >= 48x48px CSS touch targets, ~60% clear diorama).
 * - Sheets, drawers, swatches & onboarding: warm cotton sketchbook paper,
 *   angled masking tape, crimson wax seals, and full bilingual EN + FA (RTL).
 */
export function GameHud() {
  const appScreen = useGameStore((s) => s.appScreen);
  const locale = useGameStore((s) => s.locale);
  const roomDef = useGameStore((s) => s.roomDef);
  const catalog = useGameStore((s) => s.catalog);
  const activeTool = useGameStore((s) => s.session.activeTool);
  const activeMood = useGameStore((s) => s.session.activeMood);
  const activePaintColor = useGameStore((s) => s.session.activePaintColor);
  const stashedCount = useGameStore((s) => s.session.stashedCatalogIds.length);
  const progress = useGameStore((s) => s.session.progress);
  const entities = useGameStore((s) => s.session.entities);
  const unlockedNoteIds = useGameStore((s) => s.session.unlockedNoteIds);
  const canUndo = useGameStore((s) => s.session.undoStack.length > 0);
  const canRedo = useGameStore((s) => s.session.redoStack.length > 0);
  const selectedEntityId = useGameStore((s) => s.selectedEntityId);
  const inspectedEntityId = useGameStore((s) => s.inspectedEntityId);
  const showCompletionBanner = useGameStore((s) => s.showCompletionBanner);
  const isChecklistOpen = useGameStore((s) => s.isChecklistOpen);
  const isSettingsOpen = useGameStore((s) => s.isSettingsOpen);
  const isShowcaseMode = useGameStore((s) => s.isShowcaseMode);
  const isDecorDrawerOpen = useGameStore((s) => s.isDecorDrawerOpen);
  const onboardingDismissed = useGameStore((s) => s.onboardingDismissed);
  const toolTipDismissed = useGameStore((s) => s.toolTipDismissed);
  const toast = useGameStore((s) => s.toast);
  const storageWarning = useGameStore((s) => s.storageWarning);

  const selectTool = useGameStore((s) => s.selectTool);
  const setMood = useGameStore((s) => s.setMood);
  const setPaintColor = useGameStore((s) => s.setPaintColor);
  const undo = useGameStore((s) => s.undo);
  const redo = useGameStore((s) => s.redo);
  const setChecklistOpen = useGameStore((s) => s.setChecklistOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const triggerSurfaceHint = useGameStore((s) => s.triggerSurfaceHint);
  const rotateSelectedEntity = useGameStore((s) => s.rotateSelectedEntity);
  const stashSelectedEntity = useGameStore((s) => s.stashSelectedEntity);
  const selectEntity = useGameStore((s) => s.selectEntity);
  const openInspectMode = useGameStore((s) => s.openInspectMode);
  const closeInspectMode = useGameStore((s) => s.closeInspectMode);
  const openNote = useGameStore((s) => s.openNote);
  const setDecorDrawerOpen = useGameStore((s) => s.setDecorDrawerOpen);
  const openNeighborhood = useGameStore((s) => s.openNeighborhood);
  const setShowcaseMode = useGameStore((s) => s.setShowcaseMode);
  const dismissToolTip = useGameStore((s) => s.dismissToolTip);
  const dismissToast = useGameStore((s) => s.dismissToast);
  const dismissStorageWarning = useGameStore((s) => s.dismissStorageWarning);

  const [isMoodPickerOpen, setIsMoodPickerOpen] = useState(false);

  // Close popovers or Inspect Mode cleanly on Escape key.
  useEffect(() => {
    if (
      !isChecklistOpen &&
      !isMoodPickerOpen &&
      inspectedEntityId === null
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectedEntityId !== null) closeInspectMode();
        if (isChecklistOpen) setChecklistOpen(false);
        if (isMoodPickerOpen) setIsMoodPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isChecklistOpen,
    isMoodPickerOpen,
    inspectedEntityId,
    setChecklistOpen,
    closeInspectMode,
  ]);

  // Dismiss mood picker whenever modals open or screen changes.
  useEffect(() => {
    if (isChecklistOpen || isSettingsOpen || isDecorDrawerOpen || appScreen !== 'playing') {
      setIsMoodPickerOpen(false);
    }
  }, [isChecklistOpen, isSettingsOpen, isDecorDrawerOpen, appScreen]);

  const copy = getUiCopy(locale);

  // Screen 1: Splash / Renovation Notebook Cover
  if (appScreen === 'splash') {
    return (
      <>
        <SplashScreen />
        <SettingsSheet />
        <SecretNoteModal />
      </>
    );
  }

  // Screens 2 & 3: Neighborhood Hub & Room Selector
  if (appScreen === 'neighborhood') {
    return (
      <>
        <NeighborhoodScreen />
        <SettingsSheet />
        <ResetConfirmModal />
        <SecretNoteModal />
      </>
    );
  }

  const inspectedEntity =
    inspectedEntityId !== null
      ? entities.find((e) => e.instanceId === inspectedEntityId)
      : undefined;
  const inspectedItem = inspectedEntity
    ? catalog[inspectedEntity.catalogItemId]
    : undefined;

  if (inspectedItem) {
    return <HeroInspectBar item={inspectedItem} />;
  }

  if (isShowcaseMode) {
    return <PhotoModeOverlay />;
  }

  const selectedEntity =
    selectedEntityId !== null
      ? entities.find((e) => e.instanceId === selectedEntityId)
      : undefined;
  const selectedItem = selectedEntity
    ? catalog[selectedEntity.catalogItemId]
    : undefined;
  const canStashSelected =
    selectedItem !== undefined &&
    selectedItem.movable &&
    selectedItem.category !== 'box' &&
    selectedItem.removableWith === null;

  const localizedRoomName = getLocalizedRoomName(roomDef, locale);
  const activeSwatch = PAINT_SWATCHES.find(
    (s) => s.color.toLowerCase() === activePaintColor.toLowerCase(),
  );
  const activeToolTip = getContextualToolTip(activeTool, progress, locale);

  const handleOpenJournal = () => {
    const latest = unlockedNoteIds[unlockedNoteIds.length - 1];
    if (latest) {
      openNote(latest);
    }
  };

  const showOnboarding =
    !onboardingDismissed &&
    !progress.isRoomComplete &&
    !toast &&
    !showCompletionBanner &&
    !isSettingsOpen &&
    !isChecklistOpen &&
    selectedItem === undefined &&
    activeTool !== 'paint_roller';

  const showContextualTip =
    !showOnboarding &&
    !toolTipDismissed &&
    !toast &&
    !showCompletionBanner &&
    !isSettingsOpen &&
    !isChecklistOpen &&
    selectedItem === undefined &&
    activeTool !== 'paint_roller';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pl-[max(0.75rem,env(safe-area-inset-left))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Click-away backdrop for floating Checklist / Mood popovers */}
      {(isChecklistOpen || isMoodPickerOpen) && (
        <div
          aria-hidden="true"
          onClick={() => {
            if (isChecklistOpen) setChecklistOpen(false);
            if (isMoodPickerOpen) setIsMoodPickerOpen(false);
          }}
          className="pointer-events-auto fixed inset-0 z-10"
        />
      )}

      {/* --- TOP CHROME: Single Slim Carved Walnut Rail + Corner Hanging Tabs --- */}
      <header className="relative z-20 flex flex-col gap-1">
        {/* Row 1: Single Sleek Walnut Rail (fits 360px cleanly with >=48x48px targets) */}
        <div className="nb-wood-rail pointer-events-auto mx-auto flex w-full max-w-2xl items-center gap-0.5 rounded-2xl p-1 text-[var(--nb-ink-on-wood)]">
          <button
            type="button"
            onClick={openNeighborhood}
            aria-label={copy.switchRoomLabel}
            title={copy.switchRoomLabel}
            className="nb-tactile flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border border-[var(--nb-wood-subtle-border)] bg-[var(--nb-wood-btn-bg)] text-[var(--nb-brass-soft)] hover:bg-[var(--nb-wood-btn-hover)]"
          >
            <HomeIcon className="h-4 w-4" />
          </button>

          {/* Room Title & Brass Progress Groove (tapping opens Checklist) */}
          <button
            type="button"
            onClick={() => {
              setIsMoodPickerOpen(false);
              setChecklistOpen(!isChecklistOpen);
            }}
            aria-expanded={isChecklistOpen}
            aria-label={`${copy.checklistTitle}, ${formatPercent(progress.completionPercent, locale)}`}
            className="nb-tactile flex min-h-[48px] min-w-0 flex-1 flex-col justify-center gap-1 rounded-xl px-1.5 py-1 text-start hover:bg-[var(--nb-wood-btn-bg)]"
          >
            <span className="text-[11px] font-bold leading-tight text-[var(--nb-ink-on-wood-bright)] sm:text-xs">
              {localizedRoomName}
            </span>
            <div className="flex items-center gap-1.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--nb-wood-track)]">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    progress.isRoomComplete
                      ? 'bg-[var(--nb-sage-bright)]'
                      : 'bg-[var(--nb-brass-btn-top)]'
                  }`}
                  style={{ width: `${progress.completionPercent}%` }}
                />
              </div>
              <span className="shrink-0 text-[11px] font-bold tabular-nums text-[var(--nb-brass-soft)]">
                {formatPercent(progress.completionPercent, locale)}
              </span>
            </div>
          </button>

          {/* Compact Mood Brass Stamp (opens 3-mood popover cleanly!) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setChecklistOpen(false);
                setIsMoodPickerOpen((prev) => !prev);
              }}
              aria-expanded={isMoodPickerOpen}
              aria-label={copy.moodCycleLabel(getMoodLabel(activeMood, locale))}
              title={getMoodLabel(activeMood, locale)}
              className={`nb-tactile flex h-[48px] w-[48px] items-center justify-center rounded-xl border ${
                isMoodPickerOpen
                  ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                  : 'border-transparent text-[var(--nb-brass-soft)] hover:bg-[var(--nb-wood-btn-hover)]'
              }`}
            >
              {MOOD_ICONS[activeMood]}
            </button>

            {isMoodPickerOpen && (
              <div
                role="group"
                aria-label={copy.moodGroupLabel}
                className="nb-wood-rail nb-anim-pop pointer-events-auto absolute top-full end-0 z-40 mt-2 flex items-center gap-1 rounded-2xl p-1 shadow-2xl"
              >
                {ALL_MOOD_IDS.map((moodId) => {
                  const active = activeMood === moodId;
                  const moodName = getMoodLabel(moodId, locale);
                  return (
                    <button
                      key={moodId}
                      type="button"
                      onClick={() => {
                        setMood(moodId);
                        setIsMoodPickerOpen(false);
                      }}
                      aria-pressed={active}
                      aria-label={copy.moodCycleLabel(moodName)}
                      className={`nb-tactile flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-xl border px-2 text-[10px] font-bold ${
                        active
                          ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                          : 'border-transparent text-[var(--nb-ink-on-wood-soft)] hover:bg-[var(--nb-wood-btn-hover)]'
                      }`}
                    >
                      {MOOD_ICONS[moodId]}
                      <span className="leading-none">{moodName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowcaseMode(true)}
            aria-label={copy.photoModeLabel}
            title={copy.photoModeLabel}
            className="nb-tactile flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl text-[var(--nb-ink-on-wood)] hover:bg-[var(--nb-wood-btn-hover)] hover:text-[var(--nb-brass-soft)]"
          >
            <CameraIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(!isSettingsOpen)}
            aria-expanded={isSettingsOpen}
            aria-label={copy.settingsTitle}
            title={copy.settingsTitle}
            className={`nb-tactile flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border ${
              isSettingsOpen
                ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                : 'border-transparent text-[var(--nb-ink-on-wood)] hover:bg-[var(--nb-wood-btn-hover)] hover:text-[var(--nb-brass-soft)]'
            }`}
          >
            <GearIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Row 2: Lightweight Corner Hanging Tabs (entire middle stays 100% open!) */}
        <div className="mx-auto flex w-full max-w-2xl items-start justify-between gap-2">
          {/* Start Corner: Cream Checklist Bookmark Tab + Discovered Note Wax Envelope */}
          <div className="relative flex flex-col items-start">
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsMoodPickerOpen(false);
                  setChecklistOpen(!isChecklistOpen);
                }}
                aria-expanded={isChecklistOpen}
                className="nb-paper-card nb-tactile flex min-h-12 items-center gap-1.5 rounded-2xl px-3 text-xs font-bold text-[var(--nb-ink)] hover:bg-[var(--nb-paper-highlight)]"
              >
                <ChecklistIcon className="h-4 w-4 text-[var(--nb-terracotta)]" />
                <span>{copy.checklistShort}</span>
              </button>

              {unlockedNoteIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenJournal}
                  aria-label={copy.noteJournalButton(
                    formatNumber(unlockedNoteIds.length, locale),
                  )}
                  title={copy.neighborhoodMemoryJournal}
                  className="nb-paper-card nb-tactile relative flex h-12 w-12 items-center justify-center rounded-2xl text-[var(--nb-ink-copper)] hover:bg-[var(--nb-paper-highlight)]"
                >
                  <EnvelopeIcon className="h-4 w-4" />
                  <span className="nb-wax-seal absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-[var(--nb-ink-on-seal)]">
                    {formatNumber(unlockedNoteIds.length, locale)}
                  </span>
                </button>
              )}
            </div>

            <ChecklistPopover />
          </div>

          {/* End Corner: Compact Walnut Undo / Redo Capsule */}
          <div className="nb-wood-rail pointer-events-auto flex items-center rounded-2xl p-0.5 text-[var(--nb-ink-on-wood)]">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label={copy.undo}
              title={copy.undo}
              className="nb-tactile flex h-12 w-12 items-center justify-center rounded-xl enabled:hover:bg-[var(--nb-wood-btn-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <UndoIcon className="h-4 w-4" />
            </button>
            <div
              className="h-5 w-px bg-[var(--nb-brass-line)]"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              aria-label={copy.redo}
              title={copy.redo}
              className="nb-tactile flex h-12 w-12 items-center justify-center rounded-xl enabled:hover:bg-[var(--nb-wood-btn-hover)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <RedoIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Optional Live Perf Telemetry Badge */}
        <div className="mx-auto flex w-full max-w-2xl justify-start">
          <PerfHudOverlay />
        </div>
      </header>

      {/* --- CENTER STORAGE WARNING (if quota/recovery occurred) --- */}
      {storageWarning && (
        <div className="flex justify-center px-2">
          <div
            role="alert"
            className="nb-paper-sheet nb-anim-pop pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl border-[var(--nb-terracotta-border)] px-3.5 py-2 text-xs font-semibold text-[var(--nb-terracotta-ink)]"
          >
            <span className="flex-1 leading-snug">{storageWarning}</span>
            <button
              type="button"
              onClick={dismissStorageWarning}
              aria-label={copy.dismissStorageWarning}
              className="nb-tactile flex h-12 min-w-12 items-center justify-center rounded-xl text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover)]"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* --- BOTTOM CHROME: Cream Contextual Strips + Carved Walnut Tool Rail --- */}
      <div className="relative z-20 flex flex-col items-center gap-1.5">
        {/* Live Toast Feedback */}
        {toast && (
          <button
            type="button"
            onClick={dismissToast}
            role="status"
            aria-live="polite"
            className={`nb-paper-card nb-anim-pop nb-tactile pointer-events-auto min-h-12 max-w-sm rounded-2xl px-4 py-2 text-xs font-bold leading-snug ${
              toast.tone === 'warning'
                ? 'border-[var(--nb-terracotta-border)] text-[var(--nb-terracotta-ink)]'
                : 'border-[var(--nb-brass-border-soft)] text-[var(--nb-ink)]'
            }`}
          >
            {toast.text}
          </button>
        )}

        {/* Diegetic 1-line Onboarding Sticky-Tab (zero walls of text) */}
        {showOnboarding && <OnboardingGuide />}

        {/* Dismissible room-state-aware contextual tip */}
        {showContextualTip && (
          <div className="nb-paper-card nb-anim-pop pointer-events-auto flex max-w-[21.5rem] items-center gap-1 rounded-2xl ps-3.5 pe-0.5 py-0.5 text-[11px] font-semibold leading-snug text-[var(--nb-ink)] sm:max-w-md">
            <span className="py-1.5 text-start">{activeToolTip}</span>
            <button
              type="button"
              onClick={dismissToolTip}
              aria-label={copy.dismissTip}
              className="nb-tactile flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[var(--nb-ink-muted)] hover:bg-[var(--nb-ink-hover)]"
            >
              ✕
            </button>
          </div>
        )}

        {/* Trash Bag Counter Stamp */}
        {activeTool === 'trash_bag' && progress.trash.total > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="nb-paper-card nb-anim-pop pointer-events-none flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-bold text-[var(--nb-ink)]"
          >
            <span
              className={
                progress.trash.completed >= progress.trash.total
                  ? 'text-[var(--nb-sage)]'
                  : 'text-[var(--nb-terracotta)]'
              }
              aria-hidden="true"
            >
              {progress.trash.completed >= progress.trash.total ? '✓' : '●'}
            </span>
            <span className="tabular-nums">
              {progress.trash.completed >= progress.trash.total
                ? copy.trashAllCleared
                : copy.trashCounter(
                    formatNumber(progress.trash.completed, locale),
                    formatNumber(progress.trash.total, locale),
                  )}
            </span>
          </div>
        )}

        {/* Gentle Spot-Finder Button when Mop is active */}
        {activeTool === 'mop_sponge' &&
          progress.cleaning.completed < progress.cleaning.total && (
            <button
              type="button"
              onClick={triggerSurfaceHint}
              className="nb-brass-btn nb-anim-pop nb-tactile pointer-events-auto flex min-h-12 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold"
            >
              <span aria-hidden="true">✦</span>
              <span>{copy.findRemainingStain}</span>
            </button>
          )}

        {/* Taped Cream Paint Swatch Strip when Roller is active */}
        {activeTool === 'paint_roller' && (
          <div
            role="group"
            aria-label={copy.paintSwatchesLabel}
            className="nb-paper-card nb-anim-pop no-scrollbar pointer-events-auto relative flex max-w-full items-center gap-1 overflow-x-auto touch-pan-x rounded-2xl px-2 py-1"
          >
            <span className="hidden shrink-0 px-1 text-xs font-bold text-[var(--nb-ink-secondary)] sm:inline">
              {activeSwatch ? getLocalizedSwatchName(activeSwatch, locale) : ''}
            </span>
            <div className="flex items-center gap-0.5">
              {PAINT_SWATCHES.map((swatch) => {
                const isSelected =
                  swatch.color.toLowerCase() === activePaintColor.toLowerCase();
                const swatchLabel = getLocalizedSwatchName(swatch, locale);
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setPaintColor(swatch.color)}
                    aria-label={swatchLabel}
                    aria-pressed={isSelected}
                    title={swatchLabel}
                    className={`nb-tactile flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                      isSelected
                        ? 'bg-[var(--nb-wood-tint-soft)] ring-2 ring-[var(--nb-terracotta)]'
                        : 'hover:bg-[var(--nb-ink-hover)]'
                    }`}
                  >
                    <span
                      className="h-7 w-7 rounded-full border border-[var(--nb-ink-ring)] shadow-inner"
                      style={{ backgroundColor: swatch.color }}
                    />
                  </button>
                );
              })}
            </div>
            {progress.painting.completed < progress.painting.total && (
              <>
                <div
                  className="h-6 w-px shrink-0 bg-[var(--nb-paper-border)]"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={triggerSurfaceHint}
                  aria-label={copy.findUnpaintedSpot}
                  title={copy.findUnpaintedSpot}
                  className="nb-brass-btn nb-tactile flex h-12 min-w-12 shrink-0 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-bold"
                >
                  <span aria-hidden="true">✦</span>
                  <span className="hidden sm:inline">
                    {copy.findUnpaintedSpot}
                  </span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Cream Paper Selected Furniture Bar when Hand selects a movable piece */}
        {activeTool === 'hand' && selectedEntity && selectedItem && (
          <div className="nb-paper-card nb-anim-pop pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl px-2.5 py-1.5 text-[var(--nb-ink)]">
            <span className="px-1.5 text-xs font-bold text-[var(--nb-ink)]">
              {getLocalizedItemName(selectedItem, locale)}
            </span>
            <div
              className="h-5 w-px bg-[var(--nb-paper-border)]"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => openInspectMode(selectedEntity.instanceId)}
              className="nb-brass-btn nb-tactile flex min-h-12 items-center gap-1 rounded-xl px-2.5 text-xs font-bold"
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
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <span>{copy.selectedInspect}</span>
            </button>
            <button
              type="button"
              onClick={() => rotateSelectedEntity('cw')}
              disabled={!selectedItem.rotatable}
              className="nb-tactile flex min-h-12 items-center gap-1 rounded-xl border border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] px-2.5 text-xs font-bold text-[var(--nb-ink)] enabled:hover:bg-[var(--nb-paper-highlight)] disabled:cursor-not-allowed disabled:opacity-35"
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
              <span>{copy.selectedRotate}</span>
            </button>
            <button
              type="button"
              onClick={stashSelectedEntity}
              disabled={!canStashSelected}
              className="nb-tactile flex min-h-12 items-center gap-1 rounded-xl border border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] px-2.5 text-xs font-bold text-[var(--nb-ink)] enabled:hover:bg-[var(--nb-paper-highlight)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {copy.selectedStash}
            </button>
            <button
              type="button"
              onClick={() => selectEntity(null)}
              className="nb-wood-rail nb-tactile min-h-12 rounded-xl px-3 text-xs font-bold text-[var(--nb-ink-on-wood)]"
            >
              {copy.done}
            </button>
          </div>
        )}

        {/* Primary Carved Walnut Tool Rail (fits ALL 7 chunky >=48x48px targets cleanly at 360px even under 115%/130% text scaling!) */}
        <nav
          aria-label={copy.toolsNavLabel}
          className="flex max-w-full justify-center"
        >
          <div className="nb-wood-rail no-scrollbar pointer-events-auto flex items-center gap-0 overflow-x-auto touch-pan-x rounded-2xl p-0.5 text-[var(--nb-ink-on-wood)] sm:gap-1 sm:p-1.5">
            {ALL_TOOL_IDS.map((toolId) => {
              const isActive = activeTool === toolId;
              return (
                <button
                  key={toolId}
                  type="button"
                  onClick={() => selectTool(toolId)}
                  aria-pressed={isActive}
                  className={`nb-tactile flex min-h-[48px] min-w-[48px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 sm:min-w-[56px] sm:px-2 sm:py-1.5 ${
                    isActive
                      ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                      : 'border-transparent text-[var(--nb-ink-on-wood-soft)] hover:bg-[var(--nb-wood-btn-hover)]'
                  }`}
                >
                  {TOOL_ICONS[toolId]}
                  <span className="text-[10px] font-semibold leading-none tracking-tight">
                    {getToolLabel(toolId, locale)}
                  </span>
                </button>
              );
            })}

            <div
              className="mx-0.5 h-7 w-px shrink-0 bg-[var(--nb-brass-line)]"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => setDecorDrawerOpen(!isDecorDrawerOpen)}
              aria-pressed={isDecorDrawerOpen}
              className={`nb-tactile relative flex min-h-[48px] min-w-[48px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 sm:min-w-[56px] sm:px-2 sm:py-1.5 ${
                isDecorDrawerOpen
                  ? 'nb-wood-slot-active text-[var(--nb-brass-bright)]'
                  : 'border-transparent text-[var(--nb-brass-soft)] hover:bg-[var(--nb-wood-btn-hover)]'
              }`}
            >
              <DecorBoxIcon className="h-5 w-5" />
              <span className="text-[10px] font-semibold leading-none tracking-tight">
                {copy.decorDockLabel}
              </span>
              {stashedCount > 0 && (
                <span className="nb-wax-seal absolute top-0.5 end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-[var(--nb-ink-on-seal)]">
                  {formatNumber(stashedCount, locale)}
                </span>
              )}
            </button>
          </div>
        </nav>
      </div>

      {/* --- Modals, Drawers & Celebration Folio --- */}
      <DecorDrawer />
      <SettingsSheet />
      <RoomSwitcherModal />
      <ResetConfirmModal />
      <SecretNoteModal />
      <CompletionCelebrationModal />
    </div>
  );
}
