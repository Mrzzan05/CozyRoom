import { useCallback, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Accessible confirmation dialog preventing accidental one-tap room resets on mobile.
 * Auto-focuses the safe Cancel action and respects Escape / backdrop tap / Tab focus trap / Android Back.
 */
export function ResetConfirmModal() {
  const isOpen = useGameStore((s) => s.isResetConfirmOpen);
  const roomName = useGameStore((s) => s.roomDef.name);
  const setResetConfirmOpen = useGameStore((s) => s.setResetConfirmOpen);
  const resetRoom = useGameStore((s) => s.resetRoom);

  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const closeModal = useCallback(() => {
    setResetConfirmOpen(false);
  }, [setResetConfirmOpen]);

  useDialogAccessibility(isOpen, dialogRef, closeModal, cancelButtonRef);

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
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-confirm-title"
        aria-describedby="reset-confirm-desc"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-sm flex-col gap-4 overflow-y-auto touch-pan-y rounded-3xl border border-white/15 bg-stone-950/92 p-5 text-stone-100 shadow-2xl shadow-black/50 backdrop-blur-xl"
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-300/35 bg-amber-400/15 text-amber-200"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </div>
          <div className="flex flex-col gap-1">
            <h2
              id="reset-confirm-title"
              className="text-sm font-semibold tracking-wide text-amber-100"
            >
              Reset {roomName}?
            </h2>
            <p
              id="reset-confirm-desc"
              className="text-xs leading-relaxed text-stone-200"
            >
              This restores <strong>{roomName}</strong> back to its dusty
              starting state. Your progress in other rooms stays safely saved.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={closeModal}
            className="min-h-12 rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-semibold text-stone-100 transition active:scale-95 hover:bg-white/20"
          >
            Keep Progress
          </button>
          <button
            type="button"
            onClick={resetRoom}
            className="min-h-12 rounded-xl border border-rose-400/45 bg-rose-500/25 px-4 text-xs font-semibold text-rose-100 transition active:scale-95 hover:bg-rose-500/35"
          >
            Reset Room
          </button>
        </div>
      </div>
    </div>
  );
}
