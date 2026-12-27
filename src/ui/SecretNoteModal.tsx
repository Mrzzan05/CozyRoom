import { useCallback, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Tactile warm stationery/parchment journal modal displaying all discovered
 * SecretNotes in the active room with direct note tabs, prev/next steppers,
 * landscape-safe scrolling, and full keyboard/focus-trap accessibility.
 */
export function SecretNoteModal() {
  const activeNoteId = useGameStore((s) => s.activeNoteId);
  const secretNotes = useGameStore((s) => s.roomDef.secretNotes);
  const unlockedNoteIds = useGameStore((s) => s.session.unlockedNoteIds);
  const openNote = useGameStore((s) => s.openNote);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    openNote(null);
  }, [openNote]);

  useDialogAccessibility(activeNoteId !== null, dialogRef, closeModal);

  if (activeNoteId === null) {
    return null;
  }

  const note = secretNotes.find((n) => n.id === activeNoteId);
  if (!note) {
    return null;
  }

  const unlockedNotes = secretNotes.filter((n) =>
    unlockedNoteIds.includes(n.id),
  );
  const currentIndex = unlockedNotes.findIndex((n) => n.id === activeNoteId);
  const hasMultiple = unlockedNotes.length > 1 && currentIndex >= 0;

  const stepNote = (delta: number) => {
    if (!hasMultiple) {
      return;
    }
    const nextIdx =
      (currentIndex + delta + unlockedNotes.length) % unlockedNotes.length;
    const nextNote = unlockedNotes[nextIdx];
    if (nextNote) {
      openNote(nextNote.id);
    }
  };

  return (
    <div
      onClick={closeModal}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-stone-950/55 pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="secret-note-title"
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90dvh] w-full max-w-sm flex-col overflow-y-auto touch-pan-y rounded-3xl border border-amber-900/20 bg-[#FBF5E8] p-6 text-stone-800 shadow-2xl shadow-black/40"
      >
        {/* Subtle top stationery tape accent */}
        <div
          className="mx-auto mb-3 h-3.5 w-20 shrink-0 rounded-sm border border-amber-800/15 bg-amber-200/80 shadow-xs"
          aria-hidden="true"
        />

        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase text-amber-900">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
            Found Note
          </span>

          {hasMultiple && (
            <span className="text-xs font-semibold tabular-nums text-stone-700">
              {currentIndex + 1} / {unlockedNotes.length}
            </span>
          )}
        </div>

        {/* Direct journal tabs so every unlocked note in the room is 1 tap away */}
        {hasMultiple && (
          <div
            role="tablist"
            aria-label="Discovered notes in this room"
            className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto touch-pan-x pb-0.5"
          >
            {unlockedNotes.map((entry, idx) => {
              const selected = entry.id === activeNoteId;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => openNote(entry.id)}
                  className={`min-h-12 shrink-0 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 ${
                    selected
                      ? 'border-amber-800/40 bg-amber-800 text-amber-50'
                      : 'border-amber-900/20 bg-amber-950/5 text-stone-800 hover:bg-amber-950/10'
                  }`}
                >
                  Note {idx + 1}
                </button>
              );
            })}
          </div>
        )}

        <h2
          id="secret-note-title"
          className="mb-3 font-serif text-lg font-semibold leading-snug text-stone-900"
        >
          {note.title}
        </h2>

        <p className="mb-5 whitespace-pre-line font-serif text-sm leading-relaxed text-stone-800">
          {note.body}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {hasMultiple ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepNote(-1)}
                aria-label="Previous note"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-900/20 bg-amber-950/5 text-base font-semibold text-stone-800 transition active:scale-95 hover:bg-amber-950/10"
              >
                &lsaquo;
              </button>
              <button
                type="button"
                onClick={() => stepNote(1)}
                aria-label="Next note"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-900/20 bg-amber-950/5 text-base font-semibold text-stone-800 transition active:scale-95 hover:bg-amber-950/10"
              >
                &rsaquo;
              </button>
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={closeModal}
            className="min-h-12 rounded-xl bg-amber-800 px-6 text-sm font-semibold text-amber-50 shadow-md shadow-amber-950/20 transition active:scale-95 hover:bg-amber-700"
          >
            Keep
          </button>
        </div>
      </div>
    </div>
  );
}
