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
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#1c120b]/55 pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-switcher-title"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl"
      >
        <div className="nb-kraft-strip flex shrink-0 items-center justify-between px-4 py-3">
          <div>
            <h2
              id="room-switcher-title"
              className="font-serif text-base font-bold text-[#2c1f16]"
            >
              {copy.neighborhoodTitle}
            </h2>
            <p className="text-xs text-[#4a3423]">{copy.roomAutoSaveHint}</p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label={copy.close}
            className="flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[#2c1f16] transition active:scale-95 hover:bg-black/10"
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
                className={`nb-paper-card flex min-h-12 flex-col gap-2 rounded-2xl p-4 text-start transition active:scale-[0.98] ${
                  isActive ? 'ring-2 ring-[#a94732]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="nb-wood-rail flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-[#f0cf89]">
                      {formatNumber(index + 1, locale)}
                    </span>
                    <span className="text-sm font-bold text-[#2c1f16]">
                      {getLocalizedRoomName(room, locale)}
                    </span>
                  </div>
                  {isActive ? (
                    <span className="rounded-full bg-[#3d281b] px-2.5 py-0.5 text-[10px] font-bold text-[#f0cf89]">
                      {copy.roomStatusCurrent}
                    </span>
                  ) : isDone ? (
                    <span className="nb-rubber-stamp rounded-md px-2 py-0.5 text-[10px] font-bold text-[#2e5735]">
                      {copy.roomStatusRestored}
                    </span>
                  ) : null}
                </div>

                <p className="text-xs leading-relaxed text-[#5c4736]">
                  {getLocalizedRoomSubtitle(room, locale)}
                </p>

                <div className="mt-1 flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#dfd2be]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isDone ? 'bg-[#3f6647]' : 'bg-[#c5843b]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="min-w-[2.5rem] text-end text-xs font-bold tabular-nums text-[#3d281b]">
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
