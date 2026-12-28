import { useEffect, useState, type ReactNode } from 'react';
import { PAINT_SWATCHES, ROOM_LIST } from '../content';
import type { LightingMood, ToolId } from '../core';
import type { QualityTier } from '../platform';
import { useGameStore } from '../store/useGameStore';
import { DecorDrawer } from './DecorDrawer';
import { HeroInspectBar } from './HeroInspectBar';
import { getContextualToolTip } from './hudHelpers';
import { PerfHudOverlay } from './PerfHudOverlay';
import { ResetConfirmModal } from './ResetConfirmModal';
import { RoomSwitcherModal } from './RoomSwitcherModal';
import { SecretNoteModal } from './SecretNoteModal';

interface ToolButtonDef {
  readonly id: ToolId;
  readonly label: string;
  readonly icon: ReactNode;
}

interface MoodButtonDef {
  readonly id: LightingMood;
  readonly label: string;
  readonly icon: ReactNode;
}

const TOOL_BUTTONS: readonly ToolButtonDef[] = [
  {
    id: 'orbit',
    label: 'Orbit',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M21 12a9 9 0 0 0-9-9" />
        <path d="M3 12a9 9 0 0 0 9 9" />
        <path d="m19 9 2 3-3 1" />
        <path d="m5 15-2-3 3-1" />
      </svg>
    ),
  },
  {
    id: 'hand',
    label: 'Hand',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M18 11V6a2 2 0 0 0-4 0v4" />
        <path d="M14 10V4a2 2 0 0 0-4 0v6" />
        <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
        <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2a8 8 0 0 1-7-4l-2.3-4.1a2 2 0 0 1 3.3-2.2L6 14" />
      </svg>
    ),
  },
  {
    id: 'trash_bag',
    label: 'Trash',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M3 6h18" />
        <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
      </svg>
    ),
  },
  {
    id: 'mop_sponge',
    label: 'Mop',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M12 3v9" />
        <path d="M7 12h10l2 7H5l2-7Z" />
        <path d="M9 15.5V19" />
        <path d="M12 15.5V19" />
        <path d="M15 15.5V19" />
      </svg>
    ),
  },
  {
    id: 'paint_roller',
    label: 'Roller',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="15" height="6" rx="2" />
        <path d="M18 7h2a1 1 0 0 1 1 1v3a2 2 0 0 1-2 2h-6a1 1 0 0 0-1 1v2" />
        <rect x="10" y="16" width="4" height="5" rx="1" />
      </svg>
    ),
  },
  {
    id: 'crowbar',
    label: 'Crowbar',
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M19 5a3 3 0 0 0-4.24 0L5 14.76V19h4.24L19 9.24a3 3 0 0 0 0-4.24Z" />
        <path d="M14 6l4 4" />
        <path d="M4 20l2-2" />
      </svg>
    ),
  },
];

const MOOD_BUTTONS: readonly MoodButtonDef[] = [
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
        <path d="m6.34 17.66-1.41 1.41" />
        <path d="m19.07 4.93-1.41 1.41" />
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
        <path d="m4.93 10.93 1.41 1.41" />
        <path d="M2 18h20" />
        <path d="m19.07 10.93-1.41 1.41" />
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

interface ChecklistRowDef {
  readonly label: string;
  readonly value: string;
  readonly total: number;
  readonly done: boolean;
  readonly tool: ToolId;
}

/**
 * Mobile-first translucent frosted-glass HUD floating cleanly over the 3D diorama:
 * fits 360dp portrait & landscape viewports without clipping, enforces >=44px touch
 * targets & WCAG 2.2 AA accessibility, and offers Hozy-inspired QoL shortcuts.
 */
export function GameHud() {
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
  const audioMuted = useGameStore((s) => s.audioMuted);
  const audioMix = useGameStore((s) => s.audioMix);
  const hapticsEnabled = useGameStore((s) => s.hapticsEnabled);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const showPerfHud = useGameStore((s) => s.showPerfHud);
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
  const setResetConfirmOpen = useGameStore((s) => s.setResetConfirmOpen);
  const triggerSurfaceHint = useGameStore((s) => s.triggerSurfaceHint);
  const rotateSelectedEntity = useGameStore((s) => s.rotateSelectedEntity);
  const stashSelectedEntity = useGameStore((s) => s.stashSelectedEntity);
  const selectEntity = useGameStore((s) => s.selectEntity);
  const openInspectMode = useGameStore((s) => s.openInspectMode);
  const closeInspectMode = useGameStore((s) => s.closeInspectMode);
  const openNote = useGameStore((s) => s.openNote);
  const dismissCompletionBanner = useGameStore(
    (s) => s.dismissCompletionBanner,
  );
  const setDecorDrawerOpen = useGameStore((s) => s.setDecorDrawerOpen);
  const setRoomSwitcherOpen = useGameStore((s) => s.setRoomSwitcherOpen);
  const setShowcaseMode = useGameStore((s) => s.setShowcaseMode);
  const toggleAudioMuted = useGameStore((s) => s.toggleAudioMuted);
  const setAudioMixVolume = useGameStore((s) => s.setAudioMixVolume);
  const toggleHapticsEnabled = useGameStore((s) => s.toggleHapticsEnabled);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const toggleReducedMotion = useGameStore((s) => s.toggleReducedMotion);
  const togglePerfHud = useGameStore((s) => s.togglePerfHud);
  const recenterCamera = useGameStore((s) => s.recenterCamera);
  const capturePhotoSnapshot = useGameStore((s) => s.capturePhotoSnapshot);
  const dismissToolTip = useGameStore((s) => s.dismissToolTip);
  const dismissToast = useGameStore((s) => s.dismissToast);
  const dismissStorageWarning = useGameStore((s) => s.dismissStorageWarning);
  const switchRoom = useGameStore((s) => s.switchRoom);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);

  // Close Checklist / Settings popovers or Close-Up Inspect Mode cleanly on Escape key.
  useEffect(() => {
    if (!isChecklistOpen && !isSettingsOpen && inspectedEntityId === null) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectedEntityId !== null) closeInspectMode();
        if (isChecklistOpen) setChecklistOpen(false);
        if (isSettingsOpen) setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isChecklistOpen,
    isSettingsOpen,
    inspectedEntityId,
    setChecklistOpen,
    setSettingsOpen,
    closeInspectMode,
  ]);

  const selectedEntity =
    selectedEntityId !== null
      ? entities.find((e) => e.instanceId === selectedEntityId)
      : undefined;
  const selectedItem = selectedEntity
    ? catalog[selectedEntity.catalogItemId]
    : undefined;
  const inspectedEntity =
    inspectedEntityId !== null
      ? entities.find((e) => e.instanceId === inspectedEntityId)
      : undefined;
  const inspectedItem = inspectedEntity
    ? catalog[inspectedEntity.catalogItemId]
    : undefined;
  const canStashSelected =
    selectedItem !== undefined &&
    selectedItem.movable &&
    selectedItem.category !== 'box' &&
    selectedItem.removableWith === null;

  const activeSwatch = PAINT_SWATCHES.find(
    (s) => s.color.toLowerCase() === activePaintColor.toLowerCase(),
  );
  const activeToolTip = getContextualToolTip(activeTool, progress);
  const nextRoom = ROOM_LIST.find((r) => r.id !== roomDef.id);

  const allChecklistRows: readonly ChecklistRowDef[] = [
    {
      label: 'Trash',
      value: `${progress.trash.completed}/${progress.trash.total}`,
      total: progress.trash.total,
      done: progress.trash.completed >= progress.trash.total,
      tool: 'trash_bag',
    },
    {
      label: 'Repairs',
      value: `${progress.fixtures.completed}/${progress.fixtures.total}`,
      total: progress.fixtures.total,
      done: progress.fixtures.completed >= progress.fixtures.total,
      tool: 'crowbar',
    },
    {
      label: 'Boxes',
      value: `${progress.unpacking.completed}/${progress.unpacking.total}`,
      total: progress.unpacking.total,
      done: progress.unpacking.completed >= progress.unpacking.total,
      tool: 'hand',
    },
    {
      label: 'Floor Cleaning',
      value: `${Math.round(progress.cleaning.ratio * 100)}%`,
      total: progress.cleaning.total,
      done: progress.cleaning.completed >= progress.cleaning.total,
      tool: 'mop_sponge',
    },
    {
      label: 'Wall Painting',
      value: `${Math.round(progress.painting.ratio * 100)}%`,
      total: progress.painting.total,
      done: progress.painting.completed >= progress.painting.total,
      tool: 'paint_roller',
    },
  ];
  const checklistRows = allChecklistRows.filter((row) => row.total > 0);

  const handleOpenJournal = () => {
    const latest = unlockedNoteIds[unlockedNoteIds.length - 1];
    if (latest) {
      openNote(latest);
    }
  };

  const handleCapturePhoto = async () => {
    if (isSavingPhoto) return;
    setIsSavingPhoto(true);
    try {
      await capturePhotoSnapshot();
    } finally {
      setIsSavingPhoto(false);
    }
  };

  if (inspectedItem) {
    return <HeroInspectBar item={inspectedItem} />;
  }

  if (isShowcaseMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col items-end justify-end gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto rounded-2xl border border-amber-300/40 bg-stone-950/80 px-4 py-2 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md"
          >
            {toast.text}
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 rounded-2xl border border-white/15 bg-stone-950/65 p-1.5 text-stone-100 shadow-xl backdrop-blur-md">
          <div
            role="group"
            aria-label="Photo lighting mood"
            className="flex items-center gap-1"
          >
            {MOOD_BUTTONS.map((mood) => {
              const isActive = activeMood === mood.id;
              return (
                <button
                  key={mood.id}
                  type="button"
                  onClick={() => setMood(mood.id)}
                  aria-pressed={isActive}
                  aria-label={`${mood.label} lighting`}
                  title={`${mood.label} lighting`}
                  className={`flex h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition active:scale-95 ${
                    isActive
                      ? 'border-amber-300/60 bg-amber-400/25 text-amber-100'
                      : 'border-transparent text-stone-200 hover:bg-white/10'
                  }`}
                >
                  {mood.icon}
                  <span className="hidden sm:inline">{mood.label}</span>
                </button>
              );
            })}
          </div>

          <div className="h-6 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            disabled={isSavingPhoto}
            onClick={() => void handleCapturePhoto()}
            aria-label="Save or share photo"
            className="flex min-h-12 items-center gap-1.5 rounded-xl border border-amber-300/50 bg-amber-400/20 px-3.5 text-xs font-semibold text-amber-100 transition active:scale-95 enabled:hover:bg-amber-400/30 disabled:opacity-60"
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
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
            <span>{isSavingPhoto ? 'Saving…' : 'Save Photo'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowcaseMode(false)}
            className="flex min-h-12 items-center rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-stone-100 transition active:scale-95 hover:bg-white/20"
          >
            Exit Photo
          </button>
        </div>
      </div>
    );
  }

  const showQuickTip =
    !toolTipDismissed &&
    !toast &&
    !showCompletionBanner &&
    !isSettingsOpen &&
    !isChecklistOpen &&
    selectedItem === undefined &&
    activeTool !== 'paint_roller';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pl-[max(0.75rem,env(safe-area-inset-left))] sm:pr-[max(0.75rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Invisible click-away backdrop for floating Checklist / Settings popovers */}
      {(isChecklistOpen || isSettingsOpen) && (
        <div
          aria-hidden="true"
          onClick={() => {
            if (isChecklistOpen) setChecklistOpen(false);
            if (isSettingsOpen) setSettingsOpen(false);
          }}
          className="pointer-events-auto fixed inset-0 z-10"
        />
      )}

      {/* --- Top Bar (clean wrap on 360dp portrait, single row on wider viewports, >=48px touch targets) --- */}
      <header className="relative z-20 flex flex-wrap items-start justify-between gap-1.5">
        {/* Left cluster: Room switcher, Progress/Checklist button, Undo/Redo, Journal notes */}
        <div className="relative flex w-full flex-col items-start sm:w-auto">
          <div className="pointer-events-auto flex w-full items-center gap-0.5 rounded-2xl border border-white/15 bg-stone-950/60 px-1 py-1 text-stone-100 shadow-lg shadow-black/25 backdrop-blur-md sm:w-auto">
            <button
              type="button"
              onClick={() => setRoomSwitcherOpen(true)}
              aria-label="Switch room"
              title="Switch room"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-amber-200 transition active:scale-95 hover:bg-white/15"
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
                <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setChecklistOpen(!isChecklistOpen)}
              aria-expanded={isChecklistOpen}
              aria-label={`Toggle task checklist, ${progress.completionPercent}% complete`}
              className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-1 rounded-xl px-1.5 py-1 text-left transition active:scale-[0.98] hover:bg-white/10 sm:flex-initial sm:px-2"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[11px] font-semibold leading-tight tracking-wide text-amber-100 sm:text-xs">
                  {roomDef.name}
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 min-w-[2.5rem] flex-1 overflow-hidden rounded-full bg-white/15 sm:w-20 sm:flex-initial">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        progress.isRoomComplete
                          ? 'bg-emerald-300'
                          : 'bg-amber-300'
                      }`}
                      style={{ width: `${progress.completionPercent}%` }}
                    />
                  </div>
                  <span className="shrink-0 text-right text-[11px] font-semibold tabular-nums text-stone-100">
                    {progress.completionPercent}%
                  </span>
                </div>
              </div>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`h-3.5 w-3.5 shrink-0 text-stone-200 transition-transform duration-200 ${
                  isChecklistOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <div className="h-6 w-px shrink-0 bg-white/15" aria-hidden="true" />

            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo"
                className="flex h-12 w-12 items-center justify-center rounded-xl text-stone-100 transition active:scale-95 enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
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
                  <path d="M9 14 4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
              </button>

              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo"
                className="flex h-12 w-12 items-center justify-center rounded-xl text-stone-100 transition active:scale-95 enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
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
                  <path d="m15 14 5-5-5-5" />
                  <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
                </svg>
              </button>

              {unlockedNoteIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenJournal}
                  aria-label={`Read ${unlockedNoteIds.length} discovered ${
                    unlockedNoteIds.length === 1 ? 'note' : 'notes'
                  }`}
                  title="Read discovered notes"
                  className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-amber-300/40 bg-amber-400/20 text-amber-100 transition active:scale-95 hover:bg-amber-400/30"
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
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-300 px-1 text-[10px] font-bold text-stone-950">
                    {unlockedNoteIds.length}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Floating Interactive Checklist Popover (positioned absolute so it NEVER shifts the header!) */}
          {isChecklistOpen && (
            <div
              role="region"
              aria-label="Restoration checklist"
              className="pointer-events-auto absolute top-full left-0 z-30 mt-2 max-h-[65dvh] w-64 overflow-y-auto touch-pan-y rounded-2xl border border-white/15 bg-stone-950/90 p-3 text-stone-100 shadow-2xl shadow-black/40 backdrop-blur-xl"
            >
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-amber-200">
                  Restoration Checklist
                </span>
                <span className="text-xs font-semibold tabular-nums text-stone-200">
                  {progress.completionPercent}%
                </span>
              </div>
              <ul className="space-y-1">
                {checklistRows.map((row) => (
                  <li key={row.label}>
                    <button
                      type="button"
                      onClick={() => {
                        selectTool(row.tool);
                        setChecklistOpen(false);
                      }}
                      className="flex min-h-12 w-full items-center justify-between rounded-xl px-2 text-left text-xs transition active:scale-[0.98] hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2 text-stone-100">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                            row.done
                              ? 'bg-emerald-400/25 text-emerald-300'
                              : 'bg-white/10 text-amber-200'
                          }`}
                          aria-hidden="true"
                        >
                          {row.done ? '✓' : '•'}
                        </span>
                        <span
                          className={
                            row.done ? 'text-stone-300 line-through' : ''
                          }
                        >
                          {row.label}
                        </span>
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          row.done ? 'text-emerald-300' : 'text-amber-100'
                        }`}
                      >
                        {row.value}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {(progress.cleaning.completed < progress.cleaning.total ||
                progress.painting.completed < progress.painting.total) && (
                <button
                  type="button"
                  onClick={() => {
                    triggerSurfaceHint();
                    setChecklistOpen(false);
                  }}
                  className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 text-xs font-semibold text-amber-100 transition active:scale-95 hover:bg-amber-400/25"
                >
                  <span aria-hidden="true">✦</span>
                  <span>Highlight Remaining Spots</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right cluster: Lighting Moods + Photo Mode + Settings Popover */}
        <div className="relative flex flex-col items-end">
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-white/15 bg-stone-950/60 p-1 text-stone-100 shadow-lg shadow-black/25 backdrop-blur-md">
            <div
              role="group"
              aria-label="Lighting mood"
              className="flex items-center gap-0.5"
            >
              {MOOD_BUTTONS.map((mood) => {
                const isActive = activeMood === mood.id;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => setMood(mood.id)}
                    aria-pressed={isActive}
                    aria-label={`${mood.label} lighting`}
                    title={`${mood.label} lighting`}
                    className={`flex h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition active:scale-95 ${
                      isActive
                        ? 'border-amber-300/60 bg-amber-400/25 text-amber-100 shadow-inner'
                        : 'border-transparent text-stone-200 hover:bg-white/10'
                    }`}
                  >
                    {mood.icon}
                    <span className="hidden lg:inline">{mood.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mx-0.5 h-6 w-px bg-white/15" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setShowcaseMode(true)}
              aria-label="Photo showcase view"
              title="Photo showcase view"
              className="flex h-12 w-12 items-center justify-center rounded-xl text-stone-100 transition active:scale-95 hover:bg-white/10 hover:text-amber-100"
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
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(!isSettingsOpen)}
              aria-expanded={isSettingsOpen}
              aria-label="Settings"
              title="Settings"
              className={`flex h-12 w-12 items-center justify-center rounded-xl border transition active:scale-95 ${
                isSettingsOpen
                  ? 'border-amber-300/50 bg-amber-400/20 text-amber-100'
                  : 'border-transparent text-stone-100 hover:bg-white/10 hover:text-amber-100'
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
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>

          {/* Floating Settings Popover (Audio Mix, Quality Tier, Haptics, Reduced Motion, Perf HUD) */}
          {isSettingsOpen && (
            <div
              role="region"
              aria-label="Game settings"
              className="pointer-events-auto absolute top-full right-0 z-30 mt-2 max-h-[calc(100dvh-13.5rem)] w-68 overflow-y-auto touch-pan-y rounded-2xl border border-white/15 bg-stone-950/92 p-2.5 text-stone-100 shadow-2xl shadow-black/45 backdrop-blur-xl"
            >
              <div className="mb-1 px-2 text-[11px] font-semibold tracking-wider uppercase text-amber-200">
                Settings
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={toggleAudioMuted}
                  aria-pressed={!audioMuted}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-medium text-stone-100 transition active:scale-[0.98] hover:bg-white/10"
                >
                  <span>Master Audio</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      audioMuted
                        ? 'bg-white/10 text-stone-300'
                        : 'bg-emerald-400/20 text-emerald-200'
                    }`}
                  >
                    {audioMuted ? 'Muted' : 'On'}
                  </span>
                </button>

                {/* Separate Music / SFX / Ambience Volume Sliders */}
                <div
                  className={`space-y-1.5 rounded-xl bg-white/5 px-2.5 py-2 ${
                    audioMuted ? 'opacity-50' : ''
                  }`}
                >
                  {(
                    [
                      ['musicVolume', 'Music'],
                      ['sfxVolume', 'SFX'],
                      ['ambienceVolume', 'Ambience'],
                    ] as const
                  ).map(([key, label]) => {
                    const pct = Math.round(audioMix[key] * 100);
                    return (
                      <label
                        key={key}
                        className="flex items-center justify-between gap-2 text-[11px] text-stone-200"
                      >
                        <span className="w-16 shrink-0 font-medium">
                          {label}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={pct}
                          aria-label={`${label} volume`}
                          onChange={(e) =>
                            setAudioMixVolume(
                              key,
                              Number(e.currentTarget.value) / 100,
                            )
                          }
                          className="h-7 flex-1 cursor-pointer accent-amber-300"
                        />
                        <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-stone-300">
                          {pct}%
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Configurable Quality Tiers: Low / Med / High */}
                <div className="mt-0.5 rounded-xl bg-white/5 p-1.5">
                  <div className="mb-1 px-1 text-[10px] font-semibold tracking-wider uppercase text-stone-300">
                    Graphics Quality
                  </div>
                  <div
                    role="group"
                    aria-label="Graphics quality tier"
                    className="grid grid-cols-3 gap-1"
                  >
                    {(
                      [
                        ['low', 'Low'],
                        ['medium', 'Med'],
                        ['high', 'High'],
                      ] as readonly (readonly [QualityTier, string])[]
                    ).map(([tier, label]) => {
                      const active = qualityTier === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setQualityTier(tier)}
                          aria-pressed={active}
                          className={`min-h-12 rounded-lg border text-xs font-semibold transition active:scale-95 ${
                            active
                              ? 'border-amber-300/60 bg-amber-400/25 text-amber-100'
                              : 'border-white/10 bg-white/5 text-stone-200 hover:bg-white/10'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleHapticsEnabled}
                  aria-pressed={hapticsEnabled}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-medium text-stone-100 transition active:scale-[0.98] hover:bg-white/10"
                >
                  <span>Haptic Feedback</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      hapticsEnabled
                        ? 'bg-emerald-400/20 text-emerald-200'
                        : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {hapticsEnabled ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleReducedMotion}
                  aria-pressed={reducedMotion}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-medium text-stone-100 transition active:scale-[0.98] hover:bg-white/10"
                >
                  <span>Reduced Motion</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      reducedMotion
                        ? 'bg-amber-400/25 text-amber-100'
                        : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {reducedMotion ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={togglePerfHud}
                  aria-pressed={showPerfHud}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-medium text-stone-100 transition active:scale-[0.98] hover:bg-white/10"
                >
                  <span>Performance HUD</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      showPerfHud
                        ? 'bg-emerald-400/20 text-emerald-200'
                        : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {showPerfHud ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    recenterCamera();
                    setSettingsOpen(false);
                  }}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-medium text-stone-100 transition active:scale-[0.98] hover:bg-white/10"
                >
                  <span>Recenter Camera</span>
                  <span className="text-amber-200" aria-hidden="true">
                    ⌖
                  </span>
                </button>

                <div className="my-0.5 h-px bg-white/10" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  className="flex min-h-12 w-full items-center justify-between rounded-xl px-2.5 text-xs font-semibold text-rose-200 transition active:scale-[0.98] hover:bg-rose-500/20"
                >
                  <span>Reset Current Room</span>
                  <span aria-hidden="true">↺</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Optional live Performance Telemetry HUD pill */}
        <div className="flex w-full justify-start">
          <PerfHudOverlay />
        </div>
      </header>

      {/* --- Center Notifications (Storage Warning / Completion Celebration Banner) --- */}
      <div className="flex flex-col items-center gap-2 px-2">
        {storageWarning && (
          <div
            role="alert"
            className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-amber-300/45 bg-stone-950/88 px-3.5 py-2 text-xs text-amber-100 shadow-xl backdrop-blur-md"
          >
            <span className="flex-1 leading-snug">{storageWarning}</span>
            <button
              type="button"
              onClick={dismissStorageWarning}
              aria-label="Dismiss storage warning"
              className="flex h-12 min-w-12 items-center justify-center rounded-xl text-stone-200 hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        )}

        {showCompletionBanner && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex max-w-md flex-col items-center gap-2 rounded-3xl border border-amber-300/40 bg-stone-950/85 px-5 py-3.5 text-center text-stone-100 shadow-2xl shadow-black/40 backdrop-blur-md"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-400/20 px-3 py-0.5 text-[11px] font-semibold tracking-wider uppercase text-emerald-200">
              ✦ 100% Restored
            </span>
            <h2 className="text-base font-semibold tracking-wide text-amber-100">
              {roomDef.name} Restored
            </h2>
            <p className="text-xs leading-relaxed text-stone-200">
              Every plank, smudge, and wall is glowing again. Repaint walls,
              redecorate freely, or admire it in Photo Mode.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={dismissCompletionBanner}
                className="min-h-12 rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-semibold text-stone-100 transition active:scale-95 hover:bg-white/20"
              >
                Keep Decorating
              </button>
              <button
                type="button"
                onClick={() => setShowcaseMode(true)}
                className="min-h-12 rounded-xl border border-amber-300/50 bg-amber-400/25 px-4 text-xs font-semibold text-amber-100 transition active:scale-95 hover:bg-amber-400/35"
              >
                Photo View
              </button>
              {nextRoom && (
                <button
                  type="button"
                  onClick={() => switchRoom(nextRoom.id)}
                  className="min-h-12 rounded-xl border border-emerald-300/45 bg-emerald-400/20 px-4 text-xs font-semibold text-emerald-100 transition active:scale-95 hover:bg-emerald-400/30"
                >
                  Next Room →
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* --- Bottom Controls (Toast / Contextual Hint / Trash Counter / Paint Picker / Selected Bar + Tool Dock) --- */}
      <div className="relative z-20 flex flex-col items-center gap-1.5">
        {/* Live Toast Feedback (blocked placement, wrong tool hint, back guard, photo saved) */}
        {toast && (
          <button
            type="button"
            onClick={dismissToast}
            role="status"
            aria-live="polite"
            className={`pointer-events-auto min-h-12 max-w-sm rounded-2xl border px-4 py-2 text-xs font-medium leading-snug shadow-lg backdrop-blur-md transition active:scale-95 ${
              toast.tone === 'warning'
                ? 'border-rose-300/45 bg-stone-950/88 text-rose-100'
                : 'border-amber-300/40 bg-stone-950/85 text-amber-100'
            }`}
          >
            {toast.text}
          </button>
        )}

        {/* Dismissible room-state-aware cozy onboarding tip (wraps cleanly without ellipsis cutoff!) */}
        {showQuickTip && (
          <div className="pointer-events-auto flex max-w-[21.5rem] items-center gap-1 rounded-2xl border border-white/15 bg-stone-950/75 pl-3.5 pr-0.5 py-0.5 text-[11px] font-medium leading-snug text-stone-100 shadow-md backdrop-blur-md sm:max-w-md">
            <span className="py-1.5 text-left">{activeToolTip}</span>
            <button
              type="button"
              onClick={dismissToolTip}
              aria-label="Dismiss tip"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-stone-200 hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        )}

        {/* Subtle Trash Bag Progress Counter Pill */}
        {activeTool === 'trash_bag' && progress.trash.total > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none flex items-center gap-1.5 rounded-2xl border border-white/15 bg-stone-950/70 px-3 py-1.5 text-xs font-medium text-stone-100 shadow-md backdrop-blur-md"
          >
            <span
              className={
                progress.trash.completed >= progress.trash.total
                  ? 'text-emerald-300'
                  : 'text-amber-200'
              }
              aria-hidden="true"
            >
              {progress.trash.completed >= progress.trash.total ? '✓' : '●'}
            </span>
            <span className="tabular-nums">
              {progress.trash.completed >= progress.trash.total
                ? 'All debris cleared!'
                : `Trash Bag: ${progress.trash.completed} / ${progress.trash.total}`}
            </span>
          </div>
        )}

        {/* Gentle Spot-Finder Hint Pill when scrubbing unfinished floor stains */}
        {activeTool === 'mop_sponge' &&
          progress.cleaning.completed < progress.cleaning.total && (
            <button
              type="button"
              onClick={triggerSurfaceHint}
              className="pointer-events-auto flex min-h-12 items-center gap-1.5 rounded-2xl border border-amber-300/40 bg-stone-950/75 px-4 text-xs font-semibold text-amber-100 shadow-lg shadow-black/25 backdrop-blur-md transition active:scale-95 hover:bg-stone-950/90"
            >
              <span aria-hidden="true">✦</span>
              <span>Find Remaining Stain</span>
            </button>
          )}

        {/* Paint Swatch Picker + Optional Spot Hint when Roller tool is active */}
        {activeTool === 'paint_roller' && (
          <div
            role="group"
            aria-label="Wall paint swatches"
            className="no-scrollbar pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto touch-pan-x rounded-2xl border border-white/15 bg-stone-950/75 px-2 py-1 text-stone-100 shadow-lg shadow-black/30 backdrop-blur-md"
          >
            <span className="hidden shrink-0 text-xs font-medium text-amber-100 sm:inline">
              {activeSwatch?.name ?? 'Paint'}
            </span>
            <div className="flex items-center gap-0.5">
              {PAINT_SWATCHES.map((swatch) => {
                const isSelected =
                  swatch.color.toLowerCase() === activePaintColor.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setPaintColor(swatch.color)}
                    aria-label={`Paint swatch ${swatch.name}`}
                    aria-pressed={isSelected}
                    title={swatch.name}
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition active:scale-95 ${
                      isSelected
                        ? 'bg-white/20 ring-2 ring-amber-300'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span
                      className="h-7 w-7 rounded-full border border-black/25 shadow-inner"
                      style={{ backgroundColor: swatch.color }}
                    />
                  </button>
                );
              })}
            </div>
            {progress.painting.completed < progress.painting.total && (
              <>
                <div
                  className="h-6 w-px shrink-0 bg-white/15"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={triggerSurfaceHint}
                  aria-label="Find unpainted wall spots"
                  title="Find unpainted wall spots"
                  className="flex h-12 min-w-12 shrink-0 items-center justify-center gap-1 rounded-xl border border-amber-300/35 bg-amber-400/15 px-2.5 text-xs font-medium text-amber-100 transition active:scale-95 hover:bg-amber-400/25"
                >
                  <span aria-hidden="true">✦</span>
                  <span className="hidden sm:inline">Find Spot</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Selected Item Action Bar when Hand tool selects a movable item */}
        {activeTool === 'hand' && selectedEntity && selectedItem && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/15 bg-stone-950/78 px-2.5 py-1.5 text-stone-100 shadow-lg shadow-black/30 backdrop-blur-md">
            <span className="px-1 text-xs font-semibold text-amber-100">
              {selectedItem.name}
            </span>
            <div className="h-5 w-px bg-white/15" aria-hidden="true" />
            <button
              type="button"
              onClick={() => openInspectMode(selectedEntity.instanceId)}
              aria-label={`Inspect ${selectedItem.name} up close`}
              className="flex min-h-12 items-center gap-1 rounded-xl border border-amber-300/35 bg-amber-400/15 px-2.5 text-xs font-medium text-amber-100 transition active:scale-95 hover:bg-amber-400/25"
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
              Inspect
            </button>
            <button
              type="button"
              onClick={() => rotateSelectedEntity('cw')}
              disabled={!selectedItem.rotatable}
              className="flex min-h-12 items-center gap-1 rounded-xl border border-white/10 bg-white/10 px-2.5 text-xs font-medium text-stone-100 transition active:scale-95 enabled:hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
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
              Rotate
            </button>
            <button
              type="button"
              onClick={stashSelectedEntity}
              disabled={!canStashSelected}
              className="flex min-h-12 items-center gap-1 rounded-xl border border-white/10 bg-white/10 px-2.5 text-xs font-medium text-stone-100 transition active:scale-95 enabled:hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
            >
              Stash
            </button>
            <button
              type="button"
              onClick={() => selectEntity(null)}
              className="min-h-12 rounded-xl border border-amber-300/45 bg-amber-400/20 px-3 text-xs font-semibold text-amber-100 transition active:scale-95 hover:bg-amber-400/30"
            >
              Done
            </button>
          </div>
        )}

        {/* Primary Mobile Tool Dock (fits all 7 buttons cleanly at 360dp width with >=48x48px CSS touch targets) */}
        <nav
          aria-label="Interactive tools"
          className="flex max-w-full justify-center"
        >
          <div className="no-scrollbar pointer-events-auto flex items-center gap-0 overflow-x-auto touch-pan-x rounded-2xl border border-white/15 bg-stone-950/70 p-0.5 text-stone-100 shadow-xl shadow-black/30 backdrop-blur-md sm:gap-1 sm:p-1.5">
            {TOOL_BUTTONS.map((tool) => {
              const isActive = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => selectTool(tool.id)}
                  aria-pressed={isActive}
                  className={`flex min-h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 transition active:scale-95 sm:min-w-14 sm:px-2 sm:py-1.5 ${
                    isActive
                      ? 'border-amber-300/65 bg-amber-400/25 text-amber-100 shadow-inner'
                      : 'border-transparent text-stone-200 hover:bg-white/10'
                  }`}
                >
                  {tool.icon}
                  <span className="text-[10px] font-medium leading-none tracking-tight">
                    {tool.label}
                  </span>
                </button>
              );
            })}

            <div
              className="mx-0.5 h-7 w-px shrink-0 bg-white/15"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => setDecorDrawerOpen(!isDecorDrawerOpen)}
              aria-pressed={isDecorDrawerOpen}
              className={`relative flex min-h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1 transition active:scale-95 sm:min-w-14 sm:px-2 sm:py-1.5 ${
                isDecorDrawerOpen
                  ? 'border-emerald-300/65 bg-emerald-400/25 text-emerald-100 shadow-inner'
                  : 'border-transparent text-amber-100 hover:bg-white/10'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
              <span className="text-[10px] font-medium leading-none tracking-tight">
                Decor
              </span>
              {stashedCount > 0 && (
                <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-300 px-1 text-[9px] font-bold text-stone-950">
                  {stashedCount}
                </span>
              )}
            </button>
          </div>
        </nav>
      </div>

      {/* --- Modals & Drawers --- */}
      <DecorDrawer />
      <RoomSwitcherModal />
      <ResetConfirmModal />
      <SecretNoteModal />
    </div>
  );
}
