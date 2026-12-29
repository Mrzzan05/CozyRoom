import { useCallback, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { getLocalizedRoomName, getUiCopy } from './i18n';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Accessible cream-paper confirmation dialog preventing accidental one-tap room
 * resets on mobile. Auto-focuses the safe Keep Progress action.
 */
export function ResetConfirmModal() {
  const isOpen = useGameStore((s) => s.isResetConfirmOpen);
  const roomDef = useGameStore((s) => s.roomDef);
  const locale = useGameStore((s) => s.locale);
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

  const copy = getUiCopy(locale);
  const localizedRoomName = getLocalizedRoomName(roomDef, locale);

  return (
    <div
      onClick={closeModal}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[var(--nb-scrim-modal-strong)] pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-confirm-title"
        aria-describedby="reset-confirm-desc"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-pop flex max-h-[88dvh] w-full max-w-sm flex-col gap-4 overflow-y-auto touch-pan-y rounded-3xl p-5"
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--nb-terracotta-border)] bg-[var(--nb-terracotta-soft)] text-[var(--nb-terracotta-ink)]"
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
              className="font-serif text-base font-bold text-[var(--nb-ink)]"
            >
              {copy.resetTitle(localizedRoomName)}
            </h2>
            <p
              id="reset-confirm-desc"
              className="text-xs leading-relaxed text-[var(--nb-ink-muted)]"
            >
              {copy.resetBody(localizedRoomName)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={closeModal}
            className="nb-paper-card nb-tactile min-h-12 rounded-xl px-4 text-xs font-bold text-[var(--nb-ink)]"
          >
            {copy.resetKeepProgress}
          </button>
          <button
            type="button"
            onClick={resetRoom}
            className="nb-tactile min-h-12 rounded-xl border border-[var(--nb-terracotta-deep)] bg-[var(--nb-terracotta)] px-4 text-xs font-bold text-[var(--nb-ink-on-seal)] hover:bg-[var(--nb-terracotta-hover)]"
          >
            {copy.resetConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
