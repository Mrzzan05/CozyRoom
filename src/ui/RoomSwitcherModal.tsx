import { useCallback, useRef } from 'react';
import { ROOM_LIST } from '../content';
import { useGameStore } from '../store/useGameStore';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Mobile-friendly room selector modal allowing seamless switching across
 * handcrafted room packs while preserving each room's independent save state.
 */
export function RoomSwitcherModal() {
  const isOpen = useGameStore((s) => s.isRoomSwitcherOpen);
  const activeRoomId = useGameStore((s) => s.roomDef.id);
  const completionMap = useGameStore((s) => s.roomCompletionMap);
  const setRoomSwitcherOpen = useGameStore((s) => s.setRoomSwitcherOpen);
  const switchRoom = useGameStore((s) => s.switchRoom);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    setRoomSwitcherOpen(false);
  }, [setRoomSwitcherOpen]);

  useDialogAccessibility(isOpen, dialogRef, closeModal);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      onClick={closeModal}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-switcher-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 bg-stone-950/92 text-stone-100 shadow-2xl shadow-black/50 backdrop-blur-xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2
              id="room-switcher-title"
              className="text-sm font-semibold tracking-wide text-amber-100"
            >
              Cozy Rooms
            </h2>
            <p className="text-xs text-stone-300">
              Your restoration progress saves automatically per room.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close room picker"
            className="flex h-12 w-12 items-center justify-center rounded-xl text-stone-200 transition active:scale-95 hover:bg-white/10 hover:text-white"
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
                onClick={() => switchRoom(room.id)}
                className={`flex min-h-12 flex-col gap-2 rounded-2xl border p-4 text-left transition active:scale-[0.98] ${
                  isActive
                    ? 'border-amber-300/60 bg-amber-400/15'
                    : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-amber-200">
                      {index + 1}
                    </span>
                    <span className="text-sm font-semibold text-amber-50">
                      {room.name}
                    </span>
                  </div>
                  {isActive ? (
                    <span className="rounded-full bg-amber-300/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100">
                      Current
                    </span>
                  ) : isDone ? (
                    <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                      Restored
                    </span>
                  ) : null}
                </div>

                <p className="text-xs leading-relaxed text-stone-200">
                  {room.subtitle}
                </p>

                <div className="mt-1 flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isDone ? 'bg-emerald-300' : 'bg-amber-300'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="min-w-[2.5rem] text-right text-xs font-semibold tabular-nums text-stone-100">
                    {percent}%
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
