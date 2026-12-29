import { useCallback, useRef } from 'react';
import { ROOM_LIST } from '../content';
import { useGameStore } from '../store/useGameStore';
import {
  formatNumber,
  formatPercent,
  getLocalizedRoomName,
  getLocalizedRoomSubtitle,
  getUiCopy,
} from './i18n';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Cream Renovation Notebook room switcher modal (preserved for direct quick-switch
 * accessibility alongside the full NeighborhoodScreen notebook hub).
 */
export function RoomSwitcherModal() {
  const isOpen = useGameStore((s) => s.isRoomSwitcherOpen);
  const activeRoomId = useGameStore((s) => s.roomDef.id);
  const completionMap = useGameStore((s) => s.roomCompletionMap);
  const locale = useGameStore((s) => s.locale);
  const setRoomSwitcherOpen = useGameStore((s) => s.setRoomSwitcherOpen);
  const enterRoom = useGameStore((s) => s.enterRoom);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    setRoomSwitcherOpen(false);
  }, [setRoomSwitcherOpen]);

  useDialogAccessibility(isOpen, dialogRef, closeModal);

  if (!isOpen) {
    return null;
  }

  const copy = getUiCopy(locale);

  return (
    <div
      onClick={closeModal}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[var(--nb-scrim-modal)] pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-switcher-title"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-pop flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl"
      >
        <div className="nb-kraft-strip flex shrink-0 items-center justify-between px-4 py-3">
          <div>
            <h2
              id="room-switcher-title"
              className="font-serif text-base font-bold text-[var(--nb-ink)]"
            >
              {copy.neighborhoodTitle}
            </h2>
            <p className="text-xs text-[var(--nb-ink-secondary)]">
              {copy.roomAutoSaveHint}
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label={copy.close}
            className="nb-tactile flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[var(--nb-ink)] hover:bg-[var(--nb-ink-hover-strong)]"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-2.5 overflow-y-auto touch-pan-y p-4">
          {ROOM_LIST.map((room, index) => {
            const isActive = room.id === activeRoomId;
            const percent = Math.round(completionMap[room.id] ?? 0);
            const isDone = percent >= 100;

            return (
              <button
                key={room.id}
                type="button"
                onClick={() => enterRoom(room.id)}
                className={`nb-paper-card nb-tactile flex min-h-12 flex-col gap-2 rounded-2xl p-4 text-start ${
                  isActive ? 'ring-2 ring-[var(--nb-terracotta)]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="nb-wood-rail flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-[var(--nb-brass-soft)]">
                      {formatNumber(index + 1, locale)}
                    </span>
                    <span className="text-sm font-bold text-[var(--nb-ink)]">
                      {getLocalizedRoomName(room, locale)}
                    </span>
                  </div>
                  {isActive ? (
                    <span className="rounded-full bg-[var(--nb-walnut-dark)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--nb-brass-soft)]">
                      {copy.roomStatusCurrent}
                    </span>
                  ) : isDone ? (
                    <span className="nb-rubber-stamp rounded-md px-2 py-0.5 text-[10px] font-bold text-[var(--nb-sage-ink)]">
                      {copy.roomStatusRestored}
                    </span>
                  ) : null}
                </div>

                <p className="text-xs leading-relaxed text-[var(--nb-ink-muted)]">
                  {getLocalizedRoomSubtitle(room, locale)}
                </p>

                <div className="mt-1 flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--nb-paper-track)]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isDone
                          ? 'bg-[var(--nb-sage)]'
                          : 'bg-[var(--nb-brass-progress)]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="min-w-[2.5rem] text-end text-xs font-bold tabular-nums text-[var(--nb-walnut-dark)]">
                    {formatPercent(percent, locale)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
